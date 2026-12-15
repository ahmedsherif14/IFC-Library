'use strict';
/* sheets/snap.js: snapping to sheet lines */

/* ---------- snapping to the sheet's own lines: endpoints, midpoints, intersections, circle centres, nearest on a line ----------
   The page's vector paths are read once from PDF.js's operator list, put through the current transform matrix and the
   page viewport (so they are in sheet points, y down, like every other sheet coordinate), split into straight pieces
   (curves are flattened) and kept in a uniform grid. Intersections are worked out near the cursor only, so a sheet with
   hundreds of thousands of lines stays quick. Text is not read: glyphs are not lines you would align on. */
const SNAP_MAX = 600000;

 // straight pieces kept per page
function sheetGeomFrom(ol, OPS, vt) {
  const mul = (m, n) => [m[0]*n[0] + m[2]*n[1], m[1]*n[0] + m[3]*n[1], m[0]*n[2] + m[2]*n[3], m[1]*n[2] + m[3]*n[3], m[0]*n[4] + m[2]*n[5] + m[4], m[1]*n[4] + m[3]*n[5] + m[5]];
  let ctm = vt.slice(); const stack = [];
  const seg = [], pts = [], ctr = [], segOc = [], mc = []; let full = false, curOc = null;
  const ocTop = () => { for (let i = mc.length - 1; i >= 0; i--) if (mc[i]) return mc[i]; return null; };
  const P = (x, y) => [ctm[0]*x + ctm[2]*y + ctm[4], ctm[1]*x + ctm[3]*y + ctm[5]];
  const addSeg = (a, b, straight) => { if (seg.length >= SNAP_MAX*5) { full = true; return; } if (Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]) < 1e-4) return; seg.push(a[0], a[1], b[0], b[1], straight ? 1 : 0); segOc.push(curOc); };
  const fn = ol.fnArray, ar = ol.argsArray, n = fn.length;
  for (let i = 0; i < n && !full; i++) {
    const f = fn[i], a = ar[i];
    if (f === OPS.save) stack.push(ctm);
    else if (f === OPS.restore) { if (stack.length) ctm = stack.pop(); }
    else if (f === OPS.transform) ctm = mul(ctm, a);
    else if (f === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(a?.[0]) || ArrayBuffer.isView(a?.[0])) ctm = mul(ctm, Array.from(a[0])); }
    else if (f === OPS.paintFormXObjectEnd) { if (stack.length) ctm = stack.pop(); }
    else if (f === OPS.beginMarkedContentProps) { const pr = a?.[1]; mc.push(a?.[0] === 'OC' && pr ? (pr.id || (Array.isArray(pr.ids) ? pr.ids[0] : null) || null) : null); curOc = ocTop(); }
    else if (f === OPS.beginMarkedContent) { mc.push(null); }
    else if (f === OPS.endMarkedContent) { mc.pop(); curOc = ocTop(); }
    else if (f === OPS.constructPath) {
      if (a[0] === OPS.endPath) continue;          // a clip or an unpainted path: not something on the drawing
      const d = a[1]?.[0]; if (!d) continue;
      let k = 0, cur = null, start = null, sub = null;
      const endSub = () => { if (sub && sub.curves >= 2 && sub.lines === 0 && start && cur && Math.hypot(cur[0]-start[0], cur[1]-start[1]) < 0.05 * sub.r + 1e-3) {
          const cx = (sub.x0 + sub.x1)/2, cy = (sub.y0 + sub.y1)/2, w = sub.x1 - sub.x0, h = sub.y1 - sub.y0;
          if (w > 0.5 && h > 0.5 && Math.abs(w - h) < 0.08 * Math.max(w, h)) ctr.push(cx, cy);
        } sub = null; };
      const grow = q => { if (!sub) return; sub.x0 = Math.min(sub.x0, q[0]); sub.x1 = Math.max(sub.x1, q[0]); sub.y0 = Math.min(sub.y0, q[1]); sub.y1 = Math.max(sub.y1, q[1]); sub.r = Math.max(sub.x1-sub.x0, sub.y1-sub.y0); };
      while (k < d.length) {
        const op = d[k++];
        if (op === 0) { endSub(); cur = start = P(d[k], d[k+1]); k += 2; pts.push(cur[0], cur[1]); sub = {x0:cur[0], x1:cur[0], y0:cur[1], y1:cur[1], r:0, curves:0, lines:0}; }
        else if (op === 1) { const q = P(d[k], d[k+1]); k += 2; if (cur) { addSeg(cur, q, true); if (sub) sub.lines++; } cur = q; pts.push(q[0], q[1]); grow(q); if (!start) start = q; }
        else if (op === 2 || op === 3) {
          const c1 = P(d[k], d[k+1]), c2 = op === 2 ? P(d[k+2], d[k+3]) : null, q = op === 2 ? P(d[k+4], d[k+5]) : P(d[k+2], d[k+3]); k += op === 2 ? 6 : 4;
          if (cur) {
            const len = Math.hypot(c1[0]-cur[0], c1[1]-cur[1]) + (c2 ? Math.hypot(c2[0]-c1[0], c2[1]-c1[1]) + Math.hypot(q[0]-c2[0], q[1]-c2[1]) : Math.hypot(q[0]-c1[0], q[1]-c1[1]));
            const m = Math.max(2, Math.min(24, Math.ceil(len / 3))); let prev = cur;
            for (let j = 1; j <= m; j++) {
              const t = j/m, u = 1 - t;
              const p = c2 ? [u*u*u*cur[0] + 3*u*u*t*c1[0] + 3*u*t*t*c2[0] + t*t*t*q[0], u*u*u*cur[1] + 3*u*u*t*c1[1] + 3*u*t*t*c2[1] + t*t*t*q[1]]
                           : [u*u*cur[0] + 2*u*t*c1[0] + t*t*q[0], u*u*cur[1] + 2*u*t*c1[1] + t*t*q[1]];
              if (j === m) { p[0] = q[0]; p[1] = q[1]; }
              addSeg(prev, p, false); grow(p); prev = p;
            }
            if (sub) sub.curves++;
          }
          cur = q; pts.push(q[0], q[1]); if (!start) start = q;
        } else if (op === 4) { if (cur && start) { addSeg(cur, start, true); if (sub && Math.hypot(cur[0]-start[0], cur[1]-start[1]) > 1e-3) sub.lines++; } endSub(); cur = start; }
        else break; // unknown drawing op: stop reading this path rather than misread it
      }
      endSub();
    }
  }
  const gi = sheetGeomIndex(new Float64Array(seg), new Float64Array(pts), new Float64Array(ctr), full); gi.oc = segOc; return gi;
}

function sheetGeomIndex(S, Pt, C, full) {
  const ns = S.length / 5;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < S.length; i += 5) { x0 = Math.min(x0, S[i], S[i+2]); x1 = Math.max(x1, S[i], S[i+2]); y0 = Math.min(y0, S[i+1], S[i+3]); y1 = Math.max(y1, S[i+1], S[i+3]); }
  for (let i = 0; i < Pt.length; i += 2) { x0 = Math.min(x0, Pt[i]); x1 = Math.max(x1, Pt[i]); y0 = Math.min(y0, Pt[i+1]); y1 = Math.max(y1, Pt[i+1]); }
  if (!(x1 >= x0)) return {ns:0, np:0, nc:0, full};
  const span = Math.max(x1 - x0, y1 - y0, 1), G = Math.max(16, Math.min(512, Math.round(Math.sqrt(ns + Pt.length/2) * 1.5))), cs = span / G;
  const gx = Math.max(1, Math.ceil((x1 - x0) / cs) + 1), gy = Math.max(1, Math.ceil((y1 - y0) / cs) + 1);
  const cellOf = (x, y) => Math.min(gy-1, Math.max(0, Math.floor((y - y0)/cs))) * gx + Math.min(gx-1, Math.max(0, Math.floor((x - x0)/cs)));
  const segCells = new Map(), push = (m, c, v) => { const l = m.get(c); if (l) l.push(v); else m.set(c, [v]); };
  for (let s = 0; s < ns; s++) {
    const i = s*5; let ax = (S[i] - x0)/cs, ay = (S[i+1] - y0)/cs; const bx = (S[i+2] - x0)/cs, by = (S[i+3] - y0)/cs;
    let cx = Math.floor(ax), cy = Math.floor(ay); const ex = Math.floor(bx), ey = Math.floor(by);
    const dx = bx - ax, dy = by - ay, sx = Math.sign(dx), sy = Math.sign(dy);
    let tMaxX = sx ? ((sx > 0 ? cx + 1 : cx) - ax) / dx : Infinity, tMaxY = sy ? ((sy > 0 ? cy + 1 : cy) - ay) / dy : Infinity;
    const tdx = sx ? Math.abs(1/dx) : Infinity, tdy = sy ? Math.abs(1/dy) : Infinity;
    for (let guard = 0; guard < 4*G + 8; guard++) {
      if (cx >= 0 && cy >= 0 && cx < gx && cy < gy) push(segCells, cy*gx + cx, s);
      if (cx === ex && cy === ey) break;
      if (tMaxX < tMaxY) { tMaxX += tdx; cx += sx; } else { tMaxY += tdy; cy += sy; }
    }
  }
  const ptCells = new Map();
  for (let p = 0; p < Pt.length/2; p++) push(ptCells, cellOf(Pt[2*p], Pt[2*p+1]), p);
  const ctrCells = new Map();
  for (let p = 0; p < C.length/2; p++) push(ctrCells, cellOf(C[2*p], C[2*p+1]), p);
  return {S, Pt, C, ns, np:Pt.length/2, nc:C.length/2, x0, y0, cs, gx, gy, segCells, ptCells, ctrCells, full};
}

/* the best snap within tol sheet points of (x, y): {p:[x,y], kind, segs:[segment ids]} or null.
   Endpoints, intersections and centres win over midpoints, and any of those over a plain point on a line. */
const SNAP_NAME = {end:'Endpoint', int:'Intersection', mid:'Midpoint', ctr:'Centre', near:'On line'};

function sheetSnap(g, x, y, tol) {
  if (!g || !g.ns && !g.np) return null;
  const c0x = Math.max(0, Math.floor((x - tol - g.x0)/g.cs)), c1x = Math.min(g.gx-1, Math.floor((x + tol - g.x0)/g.cs));
  const c0y = Math.max(0, Math.floor((y - tol - g.y0)/g.cs)), c1y = Math.min(g.gy-1, Math.floor((y + tol - g.y0)/g.cs));
  if (c1x < c0x || c1y < c0y) return null;
  const S = g.S, seen = new Set(), near = [];
  let best = null;
  const offer = (px, py, kind, w, segs) => { const d = Math.hypot(px - x, py - y); if (d > tol) return; const sc = d * w; if (!best || sc < best.sc - 1e-9) best = {p:[px, py], kind, segs, sc, d}; };
  for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) {
    const c = cy*g.gx + cx;
    for (const p of g.ptCells.get(c) || []) offer(g.Pt[2*p], g.Pt[2*p+1], 'end', 1, []);
    for (const p of g.ctrCells.get(c) || []) offer(g.C[2*p], g.C[2*p+1], 'ctr', 1, []);
    for (const s of g.segCells.get(c) || []) {
      if (seen.has(s)) continue; seen.add(s);
      const i = s*5, ax = S[i], ay = S[i+1], dx = S[i+2] - ax, dy = S[i+3] - ay, L2 = dx*dx + dy*dy;
      const t = Math.max(0, Math.min(1, ((x - ax)*dx + (y - ay)*dy) / L2)), qx = ax + t*dx, qy = ay + t*dy, d = Math.hypot(qx - x, qy - y);
      if (d <= tol) near.push({s, d, qx, qy});
    }
  }
  near.sort((a, b) => a.d - b.d); const N = near.slice(0, 48);
  for (const n of N) { const i = n.s*5; if (S[i+4]) offer((S[i] + S[i+2])/2, (S[i+1] + S[i+3])/2, 'mid', 1.35, [n.s]); }
  for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
    const q = segX(S, N[a].s, N[b].s); if (q) offer(q[0], q[1], 'int', 1, [N[a].s, N[b].s]);
  }
  if (best) {
    // an intersection that sits on a path vertex reads better as the endpoint (a corner); keep its lines for the highlight
    if (best.kind === 'int') { const e = nearestPt(g, best.p, Math.max(0.02, tol*0.02)); if (e) best = {...best, p:e, kind:'end'}; }
    if (best.kind === 'end' && !best.segs.length) best.segs = segsAt(g, best.p, near);
    return {p:best.p, kind:best.kind, segs:best.segs};
  }
  if (N.length && N[0].d <= tol * 0.75) return {p:[N[0].qx, N[0].qy], kind:'near', segs:[N[0].s]};
  return null;
}

function segX(S, s1, s2) {
  const i = s1*5, j = s2*5, ax = S[i], ay = S[i+1], rx = S[i+2] - ax, ry = S[i+3] - ay, bx = S[j], by = S[j+1], sx = S[j+2] - bx, sy = S[j+3] - by;
  const den = rx*sy - ry*sx, L = Math.hypot(rx, ry) * Math.hypot(sx, sy);
  if (Math.abs(den) < 1e-9 * L || L === 0) return null;              // parallel or overlapping
  const t = ((bx - ax)*sy - (by - ay)*sx) / den, u = ((bx - ax)*ry - (by - ay)*rx) / den, e = 1e-6;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  // pieces of one flattened curve meet at their shared ends: that is not an intersection worth snapping to
  if ((!S[i+4] || !S[j+4]) && (t < 1e-4 || t > 1 - 1e-4) && (u < 1e-4 || u > 1 - 1e-4)) return null;
  return [ax + t*rx, ay + t*ry];
}

function nearestPt(g, p, r) {
  const cx = Math.floor((p[0] - g.x0)/g.cs), cy = Math.floor((p[1] - g.y0)/g.cs); let best = null, bd = r;
  for (let y = cy-1; y <= cy+1; y++) for (let x = cx-1; x <= cx+1; x++) {
    if (x < 0 || y < 0 || x >= g.gx || y >= g.gy) continue;
    for (const k of g.ptCells.get(y*g.gx + x) || []) { const d = Math.hypot(g.Pt[2*k] - p[0], g.Pt[2*k+1] - p[1]); if (d <= bd) { bd = d; best = [g.Pt[2*k], g.Pt[2*k+1]]; } }
  }
  return best;
}

function segsAt(g, p, near) { // straight pieces that pass within a hair of p, for the highlight
  const S = g.S, out = [];
  for (const n of near) { const i = n.s*5, dx = S[i+2]-S[i], dy = S[i+3]-S[i+1], L2 = dx*dx + dy*dy, t = Math.max(0, Math.min(1, ((p[0]-S[i])*dx + (p[1]-S[i+1])*dy)/L2)); if (Math.hypot(S[i] + t*dx - p[0], S[i+1] + t*dy - p[1]) < 0.05) out.push(n.s); if (out.length >= 4) break; }
  return out;
}

const geomCache = new Map();

function sheetGeom(assetId, pageNo) {
  const k = assetId + '#' + (pageNo || 1);
  if (geomCache.has(k)) { const g = geomCache.get(k); geomCache.delete(k); geomCache.set(k, g); return g; }
  const g = (async () => { const lib = await pdfLib(), pdf = await pdfDoc(assetId), page = await pdf.getPage(Math.min(Math.max(1, pageNo || 1), pdf.numPages)); const ol = await page.getOperatorList({annotationMode:lib.AnnotationMode.DISABLE}); return sheetGeomFrom(ol, lib.OPS, page.getViewport({scale:1}).transform); })().catch(e => { geomCache.delete(k); throw e; });
  geomCache.set(k, g); while (geomCache.size > 4) geomCache.delete(geomCache.keys().next().value);
  return g;
}

let snapOn;

function wire_sheets_snap() {
  snapOn = store.get('shsnap', true) !== false;
}

const SNAP_PX = 12, SNAP_PX_TOUCH = 22, SNAP_COL = '#00b37a';

function setSnap(on) { snapOn = !!on; store.set('shsnap', snapOn); algSnapUI(); algHover(); }

function wire_sheets_snap_2() {
  $('algsnap').onchange = e => setSnap(e.target.checked);
  addEventListener('keydown', e => {
    if (!ALG.s) return;
    if (e.key === 'F3') { e.preventDefault(); setSnap(!snapOn); toast(snapOn ? 'Snap on' : 'Snap off'); }
    else if (e.key === 'Shift' && ALG.mxy && !ALG.mxy.shift) { ALG.mxy.shift = true; algHover(); }
  });
}

function segNearest(g, x, y, tol) {
  if (!g || !g.ns) return -1;
  const c0x = Math.max(0, Math.floor((x - tol - g.x0)/g.cs)), c1x = Math.min(g.gx-1, Math.floor((x + tol - g.x0)/g.cs));
  const c0y = Math.max(0, Math.floor((y - tol - g.y0)/g.cs)), c1y = Math.min(g.gy-1, Math.floor((y + tol - g.y0)/g.cs));
  let best = -1, bs = Infinity; const S = g.S;
  for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) for (const s of g.segCells.get(cy*g.gx + cx) || []) {
    const i = s*5, ax = S[i], ay = S[i+1], dx = S[i+2] - ax, dy = S[i+3] - ay, L2 = dx*dx + dy*dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax)*dx + (y - ay)*dy) / L2)), d = Math.hypot(ax + t*dx - x, ay + t*dy - y);
    if (d > tol) continue; const sc = d * (g.oc?.[s] ? 1 : 1.6); if (sc < bs) { bs = sc; best = s; }
  }
  return best;
}
