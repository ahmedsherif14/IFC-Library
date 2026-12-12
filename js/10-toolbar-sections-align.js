'use strict';
/* IFC Library, part 10-toolbar-sections-align.js: round 2: toolbar strip, section handles + box, sheet line snapping, split-screen alignment, project folders, side tabs.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 2: toolbar strip, section handles, split-screen sheet alignment, project folders, tab groups =================
   View-side only. The library is written only where a button says so: saving an alignment, renaming, moving. */

/* ---------- toolbar strip at the very top: the canvas starts under it ---------- */
const barEl = $('bar');
function barH() { const h = barEl.hidden ? 0 : barEl.offsetHeight; stage.style.setProperty('--barh', h + 'px'); }
new ResizeObserver(barH).observe(barEl);
new MutationObserver(barH).observe(barEl, {attributes:true, attributeFilter:['hidden']});
ro.observe(cv); barH();

/* ---------- sections like ACC / Forma: handles in the model, section box ---------- */
const secHG = new THREE.Group(); scene.add(secHG);
let secHandles = [], secDrag = null;
const _rescale0 = rescaleSprites;
rescaleSprites = () => { _rescale0(); secHG.traverse(o => { if (o.isSprite) spriteScale(o); }); };
const secSize = () => sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 10;
function secCenter(s) { const c = sceneBox && !sceneBox.isEmpty() ? sceneBox.getCenter(new THREE.Vector3()) : new THREE.Vector3(); return c.addScaledVector(s.n, s.d - s.n.dot(c)); }
function makeSec(kind, n, d, name, extra) {
  const s = {id:++secSeq, kind, name, n:new THREE.Vector3(...n).normalize(), d, on:true, plane:new THREE.Plane(), helper:null, ...(extra || {})};
  sections.push(s); return s;
}
const _addSec0 = addSection;
addSection = (kind, n, d, name, extra) => {
  if (!extra?.box) return _addSec0(kind, n, d, name);
  makeSec(kind, n, d, name, {box:extra.box, axis:extra.axis}); applyPlanes(); $('secpanel').classList.add('open');
};
const _planeGizmo0 = planeGizmo;
planeGizmo = s => { if (!s.box) return _planeGizmo0(s); const g = new THREE.Group(); scene.add(g); return g; };
const boxFaces = id => sections.filter(s => s.box === id);
/* a box's axes, from its six faces: +face keeps e·p ≥ lo, −face keeps −e·p ≥ −hi */
function boxGeom(id) {
  const ax = {};
  for (const s of boxFaces(id)) { const a = s.axis[0], o = (ax[a] ||= {}); if (s.axis[1] === '+') { o.e = s.n.clone(); o.lo = s.d; o.pf = s; } else { o.hi = -s.d; o.mf = s; o.e ||= s.n.clone().negate(); } }
  const keys = Object.keys(ax); if (keys.length !== 3 || keys.some(k => ax[k].lo == null || ax[k].hi == null)) return null;
  const C = new THREE.Vector3(); for (const k of keys) C.addScaledVector(ax[k].e, (ax[k].lo + ax[k].hi)/2);
  return {ax, keys, C};
}
function boxBounds(keys) { // world box around the selection (visible) or everything, along the working axes
  let b = sel.size ? boxOf([...sel].filter(k => meshByKey.get(k)?.visible)) : null;
  if (!b || b.isEmpty()) b = sceneBox; if (!b || b.isEmpty()) return null;
  const E = {x:new THREE.Vector3(1,0,0).applyQuaternion(FQ), y:new THREE.Vector3(0,1,0).applyQuaternion(FQ), z:new THREE.Vector3(0,0,1).applyQuaternion(FQ)}, out = {}, c = new THREE.Vector3();
  const pad = Math.max(b.getSize(new THREE.Vector3()).length() * 0.01, 0.01);
  for (const k of keys) { let lo = Infinity, hi = -Infinity; for (let i = 0; i < 8; i++) { c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); const d = E[k].dot(c); lo = Math.min(lo, d); hi = Math.max(hi, d); } out[k] = {e:E[k], lo:lo - pad, hi:hi + pad}; }
  return out;
}
function addSectionBox() {
  if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first');
  for (const s of sections.filter(x => x.box)) if (s.helper) scene.remove(s.helper);
  sections = sections.filter(x => !x.box);
  const B = boxBounds(['x','y','z']), id = uid('b-'), name = sel.size ? 'Box around selection' : 'Section box';
  for (const k of ['x','y','z']) { makeSec('box', B[k].e.toArray(), B[k].lo, name, {box:id, axis:k + '+'}); makeSec('box', B[k].e.clone().negate().toArray(), -B[k].hi, name, {box:id, axis:k + '-'}); }
  applyPlanes(); $('secpanel').classList.add('open');
  toast('Section box placed — drag the dots on its faces to resize it');
}
function fitSecBox(id) {
  const fs = boxFaces(id), B = boxBounds(['x','y','z']); if (!fs.length || !B) return;
  for (const s of fs) { const k = s.axis[0]; s.n.copy(s.axis[1] === '+' ? B[k].e : B[k].e.clone().negate()); s.d = s.axis[1] === '+' ? B[k].lo : -B[k].hi; }
  applyPlanes();
}
const hLine = new THREE.LineBasicMaterial({color:0xff2e7e, transparent:true, opacity:0.9, depthTest:false});
function drawSecHandles() {
  clearGroup(secHG); secHandles = [];
  const any = sections.some(s => s.box); $('sx-box')?.classList.toggle('on', any);
  if (!showPlanes || !sceneBox || sceneBox.isEmpty()) return redraw();
  const L = secSize() * 0.06, seen = new Set();
  for (const s of sections) {
    if (!s.on) continue;
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box);
      const G = boxGeom(s.box); if (!G) continue;
      const {ax, keys, C} = G, cs = [];
      for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(); keys.forEach((k, j) => p.addScaledVector(ax[k].e, (i >> j) & 1 ? ax[k].hi : ax[k].lo)); cs.push(p); }
      const E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]], pts = []; E.forEach(([a, b]) => pts.push(cs[a], cs[b]));
      const box = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), hLine); box.renderOrder = 1001; secHG.add(box);
      for (const k of keys) for (const f of [ax[k].pf, ax[k].mf]) {
        if (!f.on) continue;
        const p = C.clone().addScaledVector(ax[k].e, (f === ax[k].pf ? ax[k].lo : ax[k].hi) - (ax[k].lo + ax[k].hi)/2);
        secHG.add(dot(p, dotTex, 9)); secHandles.push({s:f, kind:'move', p});
      }
      continue;
    }
    const c = secCenter(s), tip = c.clone().addScaledVector(s.n, L);
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([c, tip]), hLine); ln.renderOrder = 1001; secHG.add(ln);
    secHG.add(dot(c, dotTex, 7), dot(tip, dotTex, 10)); secHandles.push({s, kind:'move', p:tip}, {s, kind:'move', p:c});
    if (Math.abs(s.n.y) < 0.9) { const u = UP.clone().cross(s.n).normalize(), r = c.clone().addScaledVector(u, secSize() * 0.12); const l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([c, r]), hLine); l2.renderOrder = 1001; secHG.add(l2, dot(r, ringTex, 13)); secHandles.push({s, kind:'rot', p:r, c}); }
  }
  redraw();
}
const _applyPlanes0 = applyPlanes;
applyPlanes = () => { _applyPlanes0(); drawSecHandles(); };
function toScreen(p) { const r = cv.getBoundingClientRect(), v = p.clone().project(camera); return v.z > 1 ? null : [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; }
function handleAt(x, y) { let best = null; for (const h of secHandles) { const q = toScreen(h.p); if (!q) continue; const d = Math.hypot(q[0]-x, q[1]-y); if (d < 14 && (!best || d < best.d)) best = {...h, d}; } return best; }
function rayAt(x, y) { const r = cv.getBoundingClientRect(); castRay(new THREE.Vector2((x-r.left)/r.width*2-1, -(y-r.top)/r.height*2+1)); return ray.ray; }
function lineParam(R, c, n) { // closest point on the line c + n·t to the ray
  const w0 = c.clone().sub(R.origin), b = n.dot(R.direction), dd = n.dot(w0), e = R.direction.dot(w0), den = 1 - b*b;
  return Math.abs(den) < 1e-6 ? null : (b*e - dd) / den;
}
const secBusy = () => sheetPick || measureMode || framePick || pickFace || walk;
stage.addEventListener('pointerdown', e => {
  if (e.target !== cv || e.button !== 0 || !secHandles.length || secBusy()) return;
  const h = handleAt(e.clientX, e.clientY); if (!h) return;
  e.stopPropagation(); e.preventDefault(); tween = null;
  const R = rayAt(e.clientX, e.clientY), s = h.s;
  if (h.kind === 'move') { const t0 = lineParam(R, h.p, s.n); if (t0 == null) return toast('Turn the view a little to drag this handle'); secDrag = {h, id:e.pointerId, t0, d0:s.d, n:s.n.clone(), p:h.p.clone()}; }
  else { const c = h.c.clone(), v = R.direction.y ? R.origin.clone().addScaledVector(R.direction, (c.y - R.origin.y) / R.direction.y).sub(c) : null; if (!v) return; secDrag = {h, id:e.pointerId, c, n0:s.n.clone(), a0:Math.atan2(-v.z, v.x)}; }
  controls.enabled = false; cv.style.cursor = 'grabbing'; try { cv.setPointerCapture(e.pointerId); } catch {}
}, true);
addEventListener('pointermove', e => {
  if (secDrag && e.pointerId === secDrag.id) {
    const g = secDrag, s = g.h.s, R = rayAt(e.clientX, e.clientY);
    if (g.h.kind === 'move') {
      const t = lineParam(R, g.p, g.n); if (t == null) return;
      let d = g.d0 + (t - g.t0);
      if (s.box) { const o = boxFaces(s.box).find(f => f !== s && f.axis[0] === s.axis[0]); if (o) d = Math.min(d, -o.d - 0.02); }
      s.d = d;
    } else {
      if (!R.direction.y) return;
      const v = R.origin.clone().addScaledVector(R.direction, (g.c.y - R.origin.y) / R.direction.y).sub(g.c);
      let n = g.n0.clone().applyAxisAngle(UP, Math.atan2(-v.z, v.x) - g.a0);
      if (e.shiftKey) { const a = Math.round(Math.atan2(-n.z, n.x) / (Math.PI/36)) * Math.PI/36; n = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)); }
      s.n.copy(n.normalize()); s.d = s.n.dot(g.c);
    }
    s.plane.normal.copy(s.n); s.plane.constant = -s.d;
    if (s.helper && !s.box) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; }
    drawSecHandles(); computeAnchors(); redraw(); return;
  }
  if (e.target !== cv || e.buttons || !secHandles.length || secBusy()) return;
  const h = handleAt(e.clientX, e.clientY); cv.style.cursor = h ? 'grab' : '';
});
const endSecDrag = e => { if (!secDrag || e.pointerId !== secDrag.id) return; secDrag = null; controls.enabled = true; cv.style.cursor = ''; applyPlanes(); };
addEventListener('pointerup', endSecDrag, true); addEventListener('pointercancel', endSecDrag, true);
renderSections = function () {
  const on = sections.filter(s => s.on).length, seen = new Set(), rows = [];
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ')' : '');
  for (const s of sections) {
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box); const fs = boxFaces(s.box);
      rows.push('<div class="secrow secboxrow" data-box="' + esc(s.box) + '"><input type="checkbox" data-bx="on"' + (fs.every(f => f.on) ? ' checked' : '') + ' aria-label="Section box on"><input class="sn" data-bx="name" value="' + esc(s.name || 'Section box') + '" aria-label="Box name"><span class="mute" style="font-size:12px">Box · drag the dots on its faces</span><button data-bx="fit" title="Fit the box around the selection, or everything">Fit</button><button data-bx="rm" title="Delete the box" class="danger">✕</button></div>');
      continue;
    }
    const [lo, hi] = secRange(s.n), v = hi > lo ? Math.round((s.d - lo)/(hi - lo)*1000) : 0;
    rows.push('<div class="secrow" data-s="' + s.id + '"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name"><input type="range" min="0" max="1000" value="' + v + '" data-sa="pos" aria-label="Section position"><button data-sa="flip" title="Flip which side is kept">⇄</button><button data-sa="rm" title="Delete section" class="danger">✕</button></div>');
  }
  $('seclist').innerHTML = rows.join('') || '<p class="mute" style="margin:4px 0">No sections yet. Use Plane or Box in the toolbar, then drag the handles in the model.</p>';
  $('secshow').checked = showPlanes;
};
$('secpanel').addEventListener('click', e => {
  const t = e.target, row = t.closest('[data-box]'), a = t.dataset.bx; if (!row || !a) return;
  const id = row.dataset.box;
  if (a === 'fit') fitSecBox(id);
  else if (a === 'rm') { for (const s of boxFaces(id)) if (s.helper) scene.remove(s.helper); sections = sections.filter(s => s.box !== id); applyPlanes(); }
});
$('secpanel').addEventListener('change', e => { const row = e.target.closest('[data-box]'); if (row && e.target.dataset.bx === 'on') { boxFaces(row.dataset.box).forEach(s => s.on = e.target.checked); applyPlanes(); } });
$('secpanel').addEventListener('input', e => {
  const row = e.target.closest('[data-box]'); if (row && e.target.dataset.bx === 'name') { boxFaces(row.dataset.box).forEach(s => s.name = e.target.value); return; }
  if (e.target.dataset.sa === 'pos') drawSecHandles();
});
$('sx-plane').onclick = () => { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); setMeasure(null); pickFace = true; cv.classList.add('picking'); toast('Click a face in the model: the section plane goes on it. Then drag its arrow to move it, or the ring to turn it'); };
$('sx-box').onclick = () => { if (sections.some(s => s.box)) { for (const s of sections.filter(x => x.box)) if (s.helper) scene.remove(s.helper); sections = sections.filter(x => !x.box); applyPlanes(); toast('Section box removed'); } else addSectionBox(); };
$('sx-list').onclick = () => { $('secpanel').classList.toggle('open'); };

/* ---------- snapping to the sheet's own lines: endpoints, midpoints, intersections, circle centres, nearest on a line ----------
   The page's vector paths are read once from PDF.js's operator list, put through the current transform matrix and the
   page viewport (so they are in sheet points, y down, like every other sheet coordinate), split into straight pieces
   (curves are flattened) and kept in a uniform grid. Intersections are worked out near the cursor only, so a sheet with
   hundreds of thousands of lines stays quick. Text is not read: glyphs are not lines you would align on. */
const SNAP_MAX = 600000; // straight pieces kept per page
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
let snapOn = store.get('shsnap', true) !== false;
const SNAP_PX = 12, SNAP_PX_TOUCH = 22, SNAP_COL = '#00b37a';
/* ---------- split-screen sheet alignment: three point pairs, any order, re-pick, scale and distortion check ---------- */
const ALG = {s:null, slots:[{}, {}, {}], act:0, base:null, patch:null, z:1, ox:0, oy:0, drag:null, job:0, orig:null, res:null, err:'', hiT:0, geom:null, geomState:'', hover:null, mxy:null, hovT:0};
const algc = $('algcv'), algx = algc.getContext('2d');
const algPairs = () => ALG.slots.map((sl, i) => ({...sl, i})).filter(sl => sl.s && sl.m);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
/* sPts: sheet points [x, y]; mPts / nrm: model points and face normals (or null) in model coordinates; R: known scale 1:R or null; fix: stretch to fit */
function solveAlignN(kind, sPts, mPts, nrm, R, fix) {
  const n = mPts.length; let O, U, Vv, N;
  if (kind === 'plan') { O = new THREE.Vector3(0, mean(mPts.map(p => p.y)), 0); U = new THREE.Vector3(1,0,0); Vv = new THREE.Vector3(0,0,-1); N = new THREE.Vector3(0,1,0); }
  else {
    Vv = new THREE.Vector3(0,1,0);
    const mx = mean(mPts.map(p => p.x)), mz = mean(mPts.map(p => p.z)); let sxx = 0, sxz = 0, szz = 0;
    for (const p of mPts) { const a = p.x - mx, b = p.z - mz; sxx += a*a; sxz += a*b; szz += b*b; }
    const th = 0.5 * Math.atan2(2*sxz, sxx - szz), dir = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
    const spread = Math.sqrt(mean(mPts.map(p => ((p.x - mx)*dir.x + (p.z - mz)*dir.z) ** 2))), hgt = Math.max(...mPts.map(p => p.y)) - Math.min(...mPts.map(p => p.y));
    if (n > 1 && spread > Math.max(0.02, 0.05 * (hgt + spread))) {
      U = dir; const sx = sPts.map(p => p[0]), ms = mean(sx); let cor = 0;
      mPts.forEach((p, i) => cor += (sx[i] - ms) * ((p.x - mx)*U.x + (p.z - mz)*U.z));
      if (cor < 0) U.negate();
    } else {
      const f = nrm.find(v => v && Math.hypot(v.x, v.z) > 0.3); if (!f) throw new Error('Click on a vertical face of the model, or pick points side by side');
      U = Vv.clone().cross(f.clone().setY(0).normalize());
    }
    N = U.clone().cross(Vv).normalize(); O = new THREE.Vector3(mx, 0, mz);
  }
  const w = mPts.map(P => { const q = P.clone().sub(O); return [q.dot(U), q.dot(Vv)]; }), z = sPts.map(([x, y]) => [x, -y]);
  const zb = [mean(z.map(p => p[0])), mean(z.map(p => p[1]))], wb = [mean(w.map(p => p[0])), mean(w.map(p => p[1]))];
  const zc = z.map(p => cSub(p, zb)), wc = w.map(p => cSub(p, wb)), sz = zc.reduce((a, p) => a + p[0]*p[0] + p[1]*p[1], 0);
  let re = 0, im = 0; zc.forEach((p, i) => { re += p[0]*wc[i][0] + p[1]*wc[i][1]; im += p[0]*wc[i][1] - p[1]*wc[i][0]; });
  let c;
  if (R) { const k = R * PT_M, m = Math.hypot(re, im); c = kind === 'vert' || n < 2 || !m ? [k, 0] : [k*re/m, k*im/m]; }
  else {
    if (n < 2 || sz < 1e-9) throw new Error('The sheet points are on top of each other — pick points far apart');
    c = kind === 'vert' ? [re/sz, 0] : [re/sz, im/sz];
    if (Math.hypot(...c) < 1e-9) throw new Error('The model points are on top of each other — pick points far apart');
  }
  if (c[0] <= 0 && kind === 'vert') throw new Error('Those points run opposite ways on the sheet and the model — check the order');
  let t = cSub(wb, cMul(c, zb)), A = null, aff = null;
  if (n >= 3) { // least-squares affine fit: how far the sheet is from a true scaled drawing
    let a11 = 0, a12 = 0, a22 = 0, b11 = 0, b12 = 0, b21 = 0, b22 = 0;
    zc.forEach((p, i) => { a11 += p[0]*p[0]; a12 += p[0]*p[1]; a22 += p[1]*p[1]; b11 += wc[i][0]*p[0]; b12 += wc[i][0]*p[1]; b21 += wc[i][1]*p[0]; b22 += wc[i][1]*p[1]; });
    const det = a11*a22 - a12*a12;
    if (det > 1e-6 * sz * sz) {
      const i11 = a22/det, i12 = -a12/det, i22 = a11/det, M = [b11*i11 + b12*i12, b11*i12 + b12*i22, b21*i11 + b22*i12, b21*i12 + b22*i22];
      const E = (M[0] + M[3])/2, F = (M[0] - M[3])/2, G = (M[2] + M[1])/2, H = (M[2] - M[1])/2, Q = Math.hypot(E, H), Rr = Math.hypot(F, G), s1 = Q + Rr, s2 = Math.abs(Q - Rr);
      const ex = [M[0], M[2]], ey = [M[1], M[3]], sx = Math.hypot(...ex), sy = Math.hypot(...ey);
      aff = {sx, sy, aniso: s2 > 1e-12 ? s1/s2 - 1 : Infinity, mirror: M[0]*M[3] - M[1]*M[2] < 0, shear: Math.abs(90 - Math.acos(Math.max(-1, Math.min(1, (ex[0]*ey[0] + ex[1]*ey[1]) / (sx*sy || 1)))) * 180/Math.PI)};
      if (fix && !aff.mirror) { A = M; t = [wb[0] - (M[0]*zb[0] + M[1]*zb[1]), wb[1] - (M[2]*zb[0] + M[3]*zb[1])]; }
    }
  }
  const map = p => A ? [A[0]*p[0] + A[1]*p[1] + t[0], A[2]*p[0] + A[3]*p[1] + t[1]] : cSub(cMul(c, p), [-t[0], -t[1]]);
  const res = z.map((p, i) => Math.hypot(...cSub(map(p), w[i])));
  return {kind, O:O.toArray(), U:U.toArray(), V:Vv.toArray(), N:N.toArray(), c, t, err:Math.max(0, ...res), res, aff, ...(A ? {A} : {})};
}
/* a stretched sheet: sheet (x, −y) → U·(A z) + V·(A z) */
const _sheetMatrix0 = sheetMatrix;
sheetMatrix = (al, lift = 0) => {
  if (!al?.A) return _sheetMatrix0(al, lift);
  const U = V(al.U), Vv = V(al.V), N = V(al.N), [a, b, c, d] = al.A, [tx, ty] = al.t, k = Math.sqrt(Math.abs(a*d - b*c));
  return new THREE.Matrix4().makeBasis(U.clone().multiplyScalar(a).addScaledVector(Vv, c), U.clone().multiplyScalar(b).addScaledVector(Vv, d), N.clone().multiplyScalar(k)).setPosition(V(al.O).addScaledVector(U, tx).addScaledVector(Vv, ty).addScaledVector(N, lift));
};
/* model point → where the current fit puts it on the sheet */
function algToSheet(r, P) {
  const q = toIfc(P).sub(V(r.O)), w = [q.dot(V(r.U)) - r.t[0], q.dot(V(r.V)) - r.t[1]];
  let z; if (r.A) { const [a, b, c, d] = r.A, det = a*d - b*c; if (!det) return null; z = [(d*w[0] - b*w[1])/det, (a*w[1] - c*w[0])/det]; } else z = cDiv(w, r.c);
  return [z[0], -z[1]];
}
function algAlignObj(r, P) {
  return {kind:r.kind, O:r.O, U:r.U, V:r.V, N:r.N, c:r.c, t:r.t, err:r.err, s:P.map(p => [+p.s[0].toFixed(3), +p.s[1].toFixed(3)]), m:P.map(p => toIfc(p.m).toArray()),
    ref:active?.doc.id || null, at:nowISO(), ...(r.A ? {A:r.A} : {}), ...(r.aff ? {fit:{sx:r.aff.sx, sy:r.aff.sy, aniso:r.aff.aniso, mirror:r.aff.mirror}} : {})};
}
async function openAlign(s) {
  const v = sheetVer(s); if (!v) return toast('This sheet has no file');
  if (!views.length || !anchor) return toast('Open the model this sheet belongs to first, then align it');
  if (ALG.s) closeAlign(false);
  if ($('shdlg').open) $('shdlg').close();
  if (!$('sbs').hidden) sbOpen(false);
  const al = s.align, toW = m => V(m).applyMatrix4(anchor);
  Object.assign(ALG, {s, orig:{align:s.align, on:sheetsOn.has(s.id)}, base:null, patch:null, res:null, err:'', drag:null, geom:null, geomState:'', hover:null, mxy:null});
  ALG.slots = [0, 1, 2].map(i => ({s:al?.s?.[i] ? [...al.s[i]] : null, m:al?.m?.[i] ? toW(al.m[i]) : null, n:null}));
  ALG.act = Math.max(0, ALG.slots.findIndex(x => !x.s || !x.m));
  $('algname').textContent = sheetLabel(s) + ' · V' + v.n; $('algkind').value = al?.kind || 'plan'; $('algscale').value = s.alignScale || (s.calib?.k ? '1:' + +(s.calib.k / PT_M).toFixed(2) : ''); $('algscalefix').checked = !!s.alignScale; $('algfix').checked = !!al?.A && !s.alignScale; algFixUI();
  $('alg').hidden = false; $('app').classList.add('alg-on'); resize();
  startSheetPick({s, need:Infinity, alg:true, done(){}, cancel:() => closeAlign(false)});
  algUpdate(); algSize(); algMsg('Loading the sheet…');
  try { const base = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines}); if (ALG.s !== s) return; ALG.base = base; algFit(); algMsg(''); algLoadGeom(s, v); }
  catch (err) { algMsg('Could not open the PDF: ' + err.message); }
}
function closeAlign(keep) {
  const s = ALG.s; if (!s) return;
  if (!keep && ALG.orig) { s.align = ALG.orig.align; if (!ALG.orig.on) sheetsOn.delete(s.id); sheets3D(); }
  Object.assign(ALG, {s:null, base:null, patch:null, orig:null, res:null, geom:null, hover:null, mxy:null}); ALG.job++;
  if (sheetPick?.alg) { sheetPick.cancel = null; stopSheetPick(); }
  $('alg').hidden = true; $('app').classList.remove('alg-on'); resize(); renderSheets();
}
function algSolve() {
  ALG.res = null; ALG.err = '';
  const P = algPairs(), R = $('algscalefix').checked ? parseScale($('algscale').value) : null;
  if (anchor && P.length >= (R ? 1 : 2)) {
    try { ALG.res = solveAlignN($('algkind').value, P.map(p => p.s), P.map(p => toIfc(p.m)), P.map(p => p.n ? dirToIfc(p.n) : null), R, $('algfix').checked); }
    catch (err) { ALG.err = err.message; }
  }
  const s = ALG.s; if (!s) return;
  if (ALG.res) { s.align = {...algAlignObj(ALG.res, P)}; sheetsOn.add(s.id); }
  else { s.align = ALG.orig?.align; if (!ALG.orig?.on) sheetsOn.delete(s.id); }
  sheets3D();
}
function algAdvance() {
  const sl = ALG.slots[ALG.act]; if (!sl.s || !sl.m) return;
  for (let k = 1; k <= 3; k++) { const i = (ALG.act + k) % 3; if (!ALG.slots[i].s || !ALG.slots[i].m) { ALG.act = i; return; } }
}
const fmtOff = m => m < 0.0005 ? 'exact' : fmtLen(m);
function algRender() {
  const r = ALG.res, P = algPairs(), span = P.length > 1 ? Math.max(...P.map(a => Math.max(...P.map(b => a.m.distanceTo(b.m))))) : 0, bad = m => m > Math.max(0.025, span * 0.004);
  $('algpts').innerHTML = '<table class="aptab"><tr><th></th><th>On the sheet</th><th>In the model</th><th>Off by</th></tr>' + ALG.slots.map((sl, i) => {
    const pi = P.findIndex(p => p.i === i), off = r && pi >= 0 ? r.res[pi] : null;
    return '<tr data-ai="' + i + '"' + (i === ALG.act ? ' class="act"' : '') + '><td><button class="no" data-ap="act" title="Work on point ' + (i+1) + '">' + (i+1) + '</button></td>' +
      '<td>' + (sl.s ? '<span class="ok">✓</span> <button data-ap="s" title="Clear and click it again on the sheet">Re-pick</button>' : '<span class="need">' + (i === ALG.act ? 'Click it on the sheet' : 'Not set') + '</span>') + '</td>' +
      '<td>' + (sl.m ? '<span class="ok">✓</span> <button data-ap="m" title="Clear and click it again in the model">Re-pick</button>' : '<span class="need">' + (i === ALG.act ? 'Click it in the model' : 'Not set') + '</span>') + '</td>' +
      '<td' + (off != null && bad(off) ? ' class="bad"' : '') + '>' + (off == null ? '' : esc(fmtOff(off))) + '</td></tr>';
  }).join('') + '</table>';
  const need = 3 - P.length, lines = [];
  if (ALG.err) lines.push('<b class="bad">' + esc(ALG.err) + '</b>');
  if (r) {
    lines.push('Scale ' + esc(scaleText(Math.hypot(...r.c))) + (P.length > 1 ? ' · worst point off by ' + esc(fmtOff(r.err)) : ''));
    if (r.aff) {
      const pct = r.aff.aniso * 100, sx = scaleText(r.aff.sx).split(' ')[0], sy = scaleText(r.aff.sy).split(' ')[0];
      if (r.aff.mirror) lines.push('<b class="bad">The three points come out mirrored — two of them are probably swapped between the sheet and the model.</b>');
      else lines.push((pct > 1 || r.aff.shear > 1 ? '<b class="bad">Scale distortion ' + pct.toFixed(1) + '%</b>' : 'Scale distortion ' + pct.toFixed(2) + '%') + ' · across ' + esc(sx) + ', up the sheet ' + esc(sy) + (r.aff.shear > 0.2 ? ' · skew ' + r.aff.shear.toFixed(1) + '°' : '') + (r.A ? ' · stretched to fit' : pct > 1 ? ' — check the points, or tick Stretch if the sheet is a scan' : ''));
    }
  }
  if (need > 0) lines.push('Set ' + need + ' more point' + (need > 1 ? 's' : '') + ' — all 3 are needed to confirm. Click a point on the sheet and the same spot in the model, in any order.');
  else if (r && !ALG.err) lines.push('The sheet is shown over the model as a preview. Check it, then confirm.');
  $('algstat').innerHTML = lines.join('<br>');
  $('algok').disabled = !(r && P.length === 3 && !ALG.err && !r.aff?.mirror);
}
function algUpdate() { algSolve(); algRender(); algDraw(); if (sheetPick?.alg) { sheetPickBanner(); sheetPickPreview(null); } }
function algMsg(t) { $('algmsg').textContent = t || ''; $('algmsg').hidden = !t; }
function algSize() { const r = $('algwrap').getBoundingClientRect(), d = devicePixelRatio || 1; algc.width = Math.max(1, Math.round(r.width*d)); algc.height = Math.max(1, Math.round(r.height*d)); algc.style.width = r.width + 'px'; algc.style.height = r.height + 'px'; algDraw(); }
function algFit() { if (!ALG.base) return; const r = $('algwrap').getBoundingClientRect(); ALG.z = Math.min(r.width/ALG.base.w, r.height/ALG.base.h) * 0.96; ALG.ox = (r.width - ALG.base.w*ALG.z)/2; ALG.oy = (r.height - ALG.base.h*ALG.z)/2; ALG.patch = null; algDraw(); }
const algToPt = (cx, cy) => { const r = algc.getBoundingClientRect(); return [(cx - r.left - ALG.ox)/ALG.z, (cy - r.top - ALG.oy)/ALG.z]; };
const algToPx = ([x, y]) => [x*ALG.z + ALG.ox, y*ALG.z + ALG.oy];
function algDraw(noHi) {
  const x = algx; if (!x?.setTransform) return; const d = devicePixelRatio || 1;
  x.setTransform(1,0,0,1,0,0); x.clearRect(0, 0, algc.width, algc.height); if (!ALG.base) return;
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.setTransform(d*ALG.z/ALG.base.scale, 0, 0, d*ALG.z/ALG.base.scale, d*ALG.ox, d*ALG.oy); x.drawImage(ALG.base.canvas, 0, 0);
  const P = ALG.patch; if (P && P.z === ALG.z) { x.setTransform(d*ALG.z/P.scale, 0, 0, d*ALG.z/P.scale, d*(ALG.ox + P.r[0]*ALG.z), d*(ALG.oy + P.r[1]*ALG.z)); x.drawImage(P.canvas, 0, 0); }
  x.setTransform(d, 0, 0, d, 0, 0);
  const r = ALG.res;
  ALG.slots.forEach((sl, i) => {
    const act = i === ALG.act, col = act ? '#ff2e7e' : '#06222e';
    if (r && sl.m) { // where the model point lands on the sheet with the current fit
      const q = algToSheet(r, sl.m); if (q) { const [px, py] = algToPx(q); x.strokeStyle = '#2563eb'; x.lineWidth = 2; x.setLineDash([4, 3]); x.beginPath(); x.arc(px, py, 9, 0, 7); x.stroke();
        if (sl.s) { const [sx, sy] = algToPx(sl.s); x.beginPath(); x.moveTo(sx, sy); x.lineTo(px, py); x.stroke(); } x.setLineDash([]); }
    }
    if (!sl.s) return;
    const [px, py] = algToPx(sl.s); x.strokeStyle = col; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px-14, py); x.lineTo(px-4, py); x.moveTo(px+4, py); x.lineTo(px+14, py); x.moveTo(px, py-14); x.lineTo(px, py-4); x.moveTo(px, py+4); x.lineTo(px, py+14); x.stroke();
    x.beginPath(); x.arc(px, py, 6, 0, 7); x.stroke();
    x.fillStyle = col; x.beginPath(); x.roundRect(px+8, py-28, 22, 20, 6); x.fill(); x.fillStyle = '#fff'; x.font = '600 12px Inter, sans-serif'; x.fillText(String(i+1), px+15, py-14);
  });
  algDrawSnap(x);
  if (!noHi) { clearTimeout(ALG.hiT); ALG.hiT = setTimeout(algHiRes, 220); }
}
async function algHiRes() {
  if (!ALG.base || !ALG.s) return;
  const d = devicePixelRatio || 1, need = ALG.z*d; if (need <= ALG.base.scale*1.05) { ALG.patch = null; return; }
  const r = algc.getBoundingClientRect(), a = algToPt(r.left, r.top), b = algToPt(r.right, r.bottom);
  const rect = [Math.max(0, a[0]), Math.max(0, a[1]), Math.min(ALG.base.w, b[0]), Math.min(ALG.base.h, b[1])]; if (rect[2] <= rect[0] || rect[3] <= rect[1]) return;
  const job = ++ALG.job, z = ALG.z, v = sheetVer(ALG.s);
  try { const out = await renderPdf(v.assetId, v.page, rect, {scale:need, thin:thinLines}); if (job === ALG.job && z === ALG.z) { ALG.patch = {canvas:out.canvas, scale:out.scale, r:rect, z}; algDraw(true); } } catch {}
}
algc.addEventListener('wheel', e => {
  e.preventDefault(); if (!ALG.base) return;
  const r = algc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaY;
  const f = Math.exp(-Math.max(-300, Math.min(300, px)) * 0.0022), z = Math.max(0.05, Math.min(ALG.z*f, 400));
  ALG.ox = mx - (mx - ALG.ox) * z/ALG.z; ALG.oy = my - (my - ALG.oy) * z/ALG.z; ALG.z = z; ALG.hover = null; algDraw(); algHover();
}, {passive:false});
algc.addEventListener('contextmenu', e => e.preventDefault());
algc.addEventListener('pointerdown', e => { if (!ALG.base) return; try { algc.setPointerCapture(e.pointerId); } catch {} ALG.drag = {x:e.clientX, y:e.clientY, ox:ALG.ox, oy:ALG.oy, moved:false, btn:e.button}; });
algc.addEventListener('pointermove', e => { const g = ALG.drag; if (!g) { if (e.pointerType !== 'touch') { ALG.mxy = {x:e.clientX, y:e.clientY, shift:e.shiftKey}; algHover(); } return; } if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4) g.moved = true; if (!g.moved) return; ALG.ox = g.ox + e.clientX - g.x; ALG.oy = g.oy + e.clientY - g.y; ALG.hover = null; algDraw(); });
algc.addEventListener('pointerleave', () => { ALG.mxy = null; algHover(); });
algc.addEventListener('pointerup', e => {
  const g = ALG.drag; ALG.drag = null; if (!g || !ALG.s) return;
  if (e.pointerType !== 'touch') ALG.mxy = {x:e.clientX, y:e.clientY, shift:e.shiftKey};
  if (g.moved || g.btn !== 0) { algDraw(); return algHover(); }
  if (PM.pane === 'alg') { pmClick(algSnap(e.clientX, e.clientY, e.shiftKey, e.pointerType === 'touch').p); return algHover(); }
  ALG.slots[ALG.act].s = algSnap(e.clientX, e.clientY, e.shiftKey, e.pointerType === 'touch').p; algAdvance(); algUpdate(); algHover();
});
new ResizeObserver(() => { if (ALG.s) algSize(); }).observe($('algwrap'));
$('algpts').addEventListener('click', e => {
  const b = e.target.closest('button'), tr = e.target.closest('tr[data-ai]'); if (!tr) return;
  const i = +tr.dataset.ai; ALG.act = i;
  if (b?.dataset.ap === 's') ALG.slots[i].s = null;
  if (b?.dataset.ap === 'm') { ALG.slots[i].m = null; ALG.slots[i].n = null; }
  algUpdate();
});
$('algkind').onchange = algUpdate; $('algscale').oninput = () => { const t = $('algscale').value.trim(); $('algscale').classList.toggle('bad', !!t && !parseScale(t)); $('algscalefix').checked = !!t; algFixUI(); algUpdate(); };
$('algscalefix').onchange = () => { algFixUI(); algUpdate(); };
function algFixUI() { const f = $('algscalefix').checked; if (f) $('algfix').checked = false; $('algfix').disabled = f; $('algfix').parentElement.title = f ? 'Off while the scale is fixed' : ''; }
$('algfix').onchange = algUpdate; $('algfit').onclick = algFit;
/* snapping on the sheet side: on by default, the box or F3 turns it off, Shift clicks freely */
function algSnapUI() {
  const c = $('algsnap'); if (!c) return; c.checked = snapOn;
  $('algsnapst').textContent = !snapOn ? '' : ALG.geomState === 'loading' ? '(reading lines…)' : ALG.geomState === 'none' ? '(no lines in this PDF)' : ALG.geomState === 'err' ? '(could not read lines)' : '';
}
function algLoadGeom(s, v) {
  ALG.geom = null; ALG.geomState = 'loading'; algSnapUI();
  sheetGeom(v.assetId, v.page).then(g => { if (ALG.s !== s) return; ALG.geom = g; ALG.geomState = g.ns || g.np ? 'ok' : 'none'; algSnapUI(); algHover(); })
    .catch(() => { if (ALG.s === s) { ALG.geomState = 'err'; algSnapUI(); } });
}
/* where a click at screen (cx, cy) lands on the sheet: snapped unless snapping is off, the lines are not read yet, or Shift is held */
function algSnap(cx, cy, free, touch) {
  const p = algToPt(cx, cy);
  if (free || !snapOn || !ALG.geom) return {p, kind:null, segs:[]};
  return sheetSnap(ALG.geom, p[0], p[1], (touch ? SNAP_PX_TOUCH : SNAP_PX) / ALG.z) || {p, kind:null, segs:[]};
}
function algHover() {
  cancelAnimationFrame(ALG.hovT); const m = ALG.mxy;
  if (!m || !ALG.base || ALG.drag) { if (ALG.hover) { ALG.hover = null; algDraw(true); } return; }
  ALG.hovT = requestAnimationFrame(() => { ALG.hover = algSnap(m.x, m.y, m.shift); algDraw(true); });
}
function algDrawSnap(x) {
  const h = ALG.hover; if (!h || !h.kind) return;
  const S = ALG.geom?.S;
  if (S && h.segs?.length) { x.strokeStyle = 'rgba(0,179,122,.75)'; x.lineWidth = 3; x.beginPath(); for (const k of h.segs) { const a = algToPx([S[k*5], S[k*5+1]]), b = algToPx([S[k*5+2], S[k*5+3]]); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); } x.stroke(); }
  const [px, py] = algToPx(h.p), r = 7;
  const shape = () => {
    x.beginPath();
    if (h.kind === 'end') x.rect(px - r, py - r, 2*r, 2*r);
    else if (h.kind === 'mid') { x.moveTo(px, py - r - 1); x.lineTo(px + r + 1, py + r); x.lineTo(px - r - 1, py + r); x.closePath(); }
    else if (h.kind === 'int') { x.moveTo(px - r, py - r); x.lineTo(px + r, py + r); x.moveTo(px + r, py - r); x.lineTo(px - r, py + r); }
    else if (h.kind === 'ctr') { x.arc(px, py, r, 0, 7); x.moveTo(px - r - 3, py); x.lineTo(px + r + 3, py); x.moveTo(px, py - r - 3); x.lineTo(px, py + r + 3); }
    else { x.moveTo(px - r, py - r); x.lineTo(px + r, py - r); x.lineTo(px - r, py + r); x.lineTo(px + r, py + r); x.closePath(); }
  };
  x.lineWidth = 4; x.strokeStyle = '#fff'; shape(); x.stroke(); x.lineWidth = 2; x.strokeStyle = SNAP_COL; shape(); x.stroke();
  const t = SNAP_NAME[h.kind]; x.font = '600 12px Inter, sans-serif'; const w = x.measureText(t).width + 12;
  x.fillStyle = SNAP_COL; x.beginPath(); x.roundRect(px + 12, py + 10, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(t, px + 18, py + 24);
}
function setSnap(on) { snapOn = !!on; store.set('shsnap', snapOn); algSnapUI(); algHover(); }
$('algsnap').checked = snapOn; $('algsnap').onchange = e => setSnap(e.target.checked);
addEventListener('keydown', e => {
  if (!ALG.s) return;
  if (e.key === 'F3') { e.preventDefault(); setSnap(!snapOn); toast(snapOn ? 'Snap on' : 'Snap off'); }
  else if (e.key === 'Shift' && ALG.mxy && !ALG.mxy.shift) { ALG.mxy.shift = true; algHover(); }
});
addEventListener('keyup', e => { if (e.key === 'Shift' && ALG.s && ALG.mxy) { ALG.mxy.shift = false; algHover(); } });
$('algclr').onclick = () => { ALG.slots = [{}, {}, {}].map(() => ({s:null, m:null, n:null})); ALG.act = 0; algUpdate(); };
$('algx').onclick = () => stopSheetPick(true);
$('algok').onclick = () => {
  const s = ALG.s, r = ALG.res, P = algPairs(); if (!s || !r || P.length < 3) return toast('Set all 3 points on the sheet and in the model first');
  const align = algAlignObj(r, P), scaleTxt = $('algscalefix').checked ? $('algscale').value.trim() : '';
  const note = 'Aligned at ' + scaleText(Math.hypot(...r.c)) + (r.err > 0.0005 ? ' · worst point off by ' + fmtLen(r.err) : '') + (r.aff && !r.A && r.aff.aniso > 0.01 ? ' · scale distortion ' + (r.aff.aniso*100).toFixed(1) + '%' : '');
  ALG.orig = null; closeAlign(true);
  s.align = align; sheetsOn.add(s.id); saveSheetsOn(); sheetOpen = s.id;
  saveSheet(s, {align, alignScale:scaleTxt || null}).then(() => toast(note));
  sheets3D(); goToSheet(s); tab('sheets');
};
/* the model side reuses the sheet point picker, so orbit, pan and zoom keep working between clicks */
const _sheetPickClick0 = sheetPickClick;
sheetPickClick = (x, y) => {
  if (!sheetPick?.alg) return _sheetPickClick0(x, y);
  const sn = snapAt(x, y); if (!sn) return toast('Click on the model');
  const sl = ALG.slots[ALG.act]; sl.m = sn.p.clone(); sl.n = sn.n.clone(); algAdvance(); algUpdate();
};
const _sheetPickBanner0 = sheetPickBanner;
sheetPickBanner = () => {
  if (!sheetPick?.alg) return _sheetPickBanner0();
  const b = $('shpick'), sl = ALG.slots[ALG.act]; b.hidden = false;
  b.innerHTML = '<span>Point <b>' + (ALG.act + 1) + '</b>: ' + (sl.m ? 'set in the model' + (sl.s ? '' : ' — now click it on the sheet') : 'click it in the model' + (sl.s ? '' : ' or on the sheet')) + '. Drag to orbit, right-drag to pan, scroll to zoom.</span><button id="shpickx">Cancel</button>';
  $('shpickx').onclick = () => stopSheetPick(true);
};
const _sheetPickPreview0 = sheetPickPreview;
sheetPickPreview = sn => {
  if (!sheetPick?.alg) return _sheetPickPreview0(sn);
  clearGroup(tmpGroup);
  ALG.slots.forEach((sl, i) => { if (!sl.m) return; tmpGroup.add(dot(sl.m)); const L = labelSprite(String(i + 1), false, i === ALG.act ? '#ff2e7e' : '#06222e'); L.position.copy(sl.m); L.center?.set(-0.15, -0.35); tmpGroup.add(L); });
  if (sn) tmpGroup.add(dot(sn.p, sn.kind === 'face' ? ringTex : dotTex, sn.kind === 'vertex' ? 9 : 7));
  redraw();
};
const _openSheetDlg0 = openSheetDlg;
openSheetDlg = (s, mode) => mode === 'align' ? openAlign(s) : _openSheetDlg0(s, mode);
$('sh-al').onclick = () => { const s = SD.s; $('shdlg').close(); if (s) openAlign(s); };

/* ---------- the library as project folders: models, sheets, views and comments per project ---------- */
let libProj = store.get('libProj', null), shAll = store.get('shAll', false), svAll = store.get('svAll', false);
const curProj = () => libProj || active?.doc.project || null;
const FOLDERI = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
const inProj = p => x => (x.project || UNSORTED) === p;
const libNames = () => [...new Set([...projectNames(), ...sheetDocs.map(s => s.project || UNSORTED), ...savedViews.map(v => v.project || UNSORTED)])].sort((a, b) => a.localeCompare(b));
function projStats(p) {
  const f = inProj(p), cs = allCmts.filter(f);
  return {ms:docs.filter(f), ss:sheetDocs.filter(f), vs:savedViews.filter(f), open:cs.filter(c => statusOf(c) === 'open').length, rev:cs.filter(c => statusOf(c) === 'review').length};
}
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
function setLibProj(p) { libProj = p; store.set('libProj', p); editing = null; $('q').value = ''; renderList(); renderSheets(); renderView(); }
function modelRow(d, names) {
  const vs = versionsOf(d), tip = vs[vs.length-1];
  return '<div class="item' + (active?.doc.id === d.id ? ' cur' : '') + '" draggable="true" data-id="' + esc(d.id) + '"><button class="op" data-open><b>' + esc(d.name || tip?.fileName) + '<span class="ver">V' + (tip?.n || 1) + '</span></b><span>' + esc([libProj ? '' : d.project || UNSORTED, fmtDate(tip?.addedAt), fmtSize(tip?.sizeBytes), vs.length > 1 ? vs.length + ' versions' : ''].filter(Boolean).join(' · ')) + '</span></button>' +
    '<button class="ic" data-add title="Add to the current view">' + (inView(d.id) ? '✓' : '＋') + '</button><button class="ic" data-medit title="Versions, edit, move or delete">⋯</button></div>' + (editing === 'm:' + d.id ? editForm(d, names) : '');
}
function projEdit(p, total) {
  return '<div class="edit"><label for="pn">Project name</label><input id="pn" value="' + esc(p) + '"><div class="row"><button data-psave>Save</button>' + (total ? '' : '<button class="danger" data-pdel>Delete project</button>') + '<button data-cancel>Cancel</button></div>' + (total ? '<span class="mute">Move or delete its models to be able to delete it.</span>' : '') + '</div>';
}
renderList = function () {
  const list = $('list'); if (!list) return;
  if (list.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'file') return;
  const q = $('q').value.trim().toLowerCase(), names = libNames(), mnames = projectNames();
  if (libProj && !names.includes(libProj)) { libProj = null; store.set('libProj', null); }
  const tgt = libProj || $('uptarget').value || store.get('uptarget', ''), upNames = mnames.includes(libProj) || !libProj ? mnames : [...mnames, libProj];
  $('uptarget').innerHTML = (upNames.length ? upNames : [UNSORTED]).map(n => '<option' + (n === tgt ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  $('count').textContent = plural(names.length, 'project') + ' · ' + plural(docs.length, 'model') + ' · ' + plural(sheetDocs.length, 'sheet');
  $('newproj').hidden = !!libProj;
  const match = d => !q || [d.name, d.project, d.description, ...versionsOf(d).map(v => v.fileName + ' ' + (v.source || ''))].join(' ').toLowerCase().includes(q);
  let h = '';
  if (!libProj) {
    if (q) {
      const ps = names.filter(p => p.toLowerCase().includes(q)), ms = docs.filter(match);
      const cs = coordDocs.filter(c => (c.name || '').toLowerCase().includes(q));
      h += ps.map(p => '<div class="grp fold" data-p="' + esc(p) + '"><button class="fop" data-enter>' + FOLDERI + '<span class="fn"><b>' + esc(p) + '</b><span>Project</span></span></button></div>').join('');
      h += libFiltHtml(cs.length, ms.length);
      if (libFilt.co && cs.length) h += '<h3 class="fh">Coordination models <em>' + cs.length + '</em></h3>' + cs.map(coRow).join('');
      if (libFilt.m && ms.length) h += (cs.length && libFilt.co ? '<h3 class="fh">Models <em>' + ms.length + '</em></h3>' : '') + ms.map(d => modelRow(d, mnames)).join('');
      if (!ps.length && !ms.length && !cs.length) h = '<p class="mute">Nothing matches.</p>';
    } else {
      for (const p of names) {
        const st = projStats(p), total = st.ms.length, bits = [plural(st.ms.length, 'model'), st.ss.length ? plural(st.ss.length, 'sheet') : '', coordDocs.filter(inProj(p)).length ? plural(coordDocs.filter(inProj(p)).length, 'coordination model') : '', st.open ? st.open + ' open' : ''].filter(Boolean).join(' · ');
        h += '<div class="grp fold' + (active?.doc.project === p ? ' cur' : '') + '" data-p="' + esc(p) + '"><button class="fop" data-enter title="Open the project">' + FOLDERI + '<span class="fn"><b>' + esc(p) + '</b><span>' + esc(bits) + '</span></span></button><button class="ic" data-pedit title="Rename or delete project">⋯</button></div>';
        if (editing === 'p:' + p) h += projEdit(p, total);
      }
      if (!names.length) h = '<p class="mute">No projects yet. Make one with + Project, or ask Claude in any chat to “add this IFC to my IFC Library”.</p>';
      else h = '<p class="mute" style="margin:2px 0 6px">Each project holds its models and coordination models (sets of models you open together). Drag a model onto a project to move it.</p>' + h;
    }
  } else {
    const p = libProj, st = projStats(p), ms = st.ms.filter(match);
    h += '<div class="crumb grp" data-p="' + esc(p) + '"><button class="ic" data-up title="Back to all projects">‹ Projects</button><span class="mute">/</span><b class="nm">' + esc(p) + '</b><button class="ic" data-pedit title="Rename or delete project">⋯</button></div>';
    if (editing === 'p:' + p) h += projEdit(p, st.ms.length);
    const cosAll = coordDocs.filter(inProj(p)), cos = cosAll.filter(c => !q || (c.name || '').toLowerCase().includes(q));
    h += libFiltHtml(cosAll.length, st.ms.length);
    if (libFilt.co) h += '<h3 class="fh">Coordination models <em>' + cosAll.length + '</em></h3>' + (cos.map(coRow).join('') || '<p class="mute">' + (q && cosAll.length ? 'No coordination models match.' : 'None yet. Open a model, add others in the Models tab, then save them as a coordination model.') + '</p>');
    if (!libFilt.co && !libFilt.m) h += '<p class="mute">Both lists are turned off. Click a chip above to show it.</p>';
    if (libFilt.m) h += '<h3 class="fh">Models <em>' + st.ms.length + '</em></h3>' + (ms.map(d => modelRow(d, mnames)).join('') || '<p class="mute">' + (q ? 'No models match.' : 'No models yet. Drop an .ifc above to add one to this project.') + '</p>');
  }
  list.innerHTML = h;
};
$('list').addEventListener('click', e => {
  const t = e.target, b = t.closest('button'); if (!b) return;
  const grp = t.closest('[data-p]'), fr = t.closest('[data-sheet]'), sv = t.closest('[data-v]');
  const stop = () => { e.stopPropagation(); e.preventDefault(); };
  if (b.dataset.enter != null && grp) { stop(); return setLibProj(grp.dataset.p); }
  if (b.dataset.up != null) { stop(); return setLibProj(null); }
  if (b.dataset.gosheet != null && fr) { stop(); sheetOpen = fr.dataset.sheet; tab('sheets'); setTimeout(() => $('p-sheets').querySelector('.shrow.cur')?.scrollIntoView({block:'nearest'}), 0); return; }
  if (b.dataset.salign != null && fr) { stop(); const s = sheetDocs.find(x => x.id === fr.dataset.sheet); if (s) openAlign(s); return; }
  if (b.dataset.addsheet != null) { stop(); store.set('shtarget', libProj); $('shtarget')?.remove(); tab('sheets'); toast('Drop a PDF here, or use “choose a file”'); return; }
  if (b.dataset.svsave != null) { stop(); return openSavePanel(); }
  if (b.dataset.vopen3 != null && sv) { stop(); const id = sv.dataset.v; if (location.hash.slice(1) === id) route(true); else location.hash = id; return; }
  if (b.dataset.gocmts != null) { stop(); dash.project = libProj; dash.model = ''; store.set('dash', dash); return tab('more:dash'); }
}, true);
const _renameProject0 = renameProject;
renameProject = async (old, nn) => { await _renameProject0(old, nn); if (libProj === old) { libProj = projectNames().find(p => p.toLowerCase() === nn.toLowerCase()) || nn; store.set('libProj', libProj); renderList(); } };
/* Sheets tab and saved views follow the open project, with a switch to see every project */
const _renderSheets0 = renderSheets;
renderSheets = function () {
  const p = $('p-sheets'); if (!p || p.hidden) return;
  if (document.activeElement?.closest?.('#p-sheets .shctl input[type=text], #p-sheets .edit')) return;
  const cp = curProj(), all = sheetDocs, mine = cp ? all.filter(inProj(cp)) : all, filt = cp && !shAll && mine.length < all.length;
  if (filt) sheetDocs = mine;
  try { _renderSheets0(); } finally { sheetDocs = all; }
  if (cp && mine.length < all.length) p.insertAdjacentHTML('afterbegin', '<div class="scopebar">' + (shAll ? 'Sheets from all projects' : 'Sheets in <b>' + esc(cp) + '</b>') + '<button class="ic" data-scope="sh">' + (shAll ? 'Only this project' : 'Show all projects') + '</button></div>');
};
const _svh0 = savedViewsHtml;
savedViewsHtml = function () {
  const cp = curProj(), all = savedViews, mine = cp ? all.filter(inProj(cp)) : all, filt = cp && !svAll && mine.length < all.length;
  if (filt) savedViews = mine;
  let h; try { h = _svh0(); } finally { savedViews = all; }
  if (cp && mine.length < all.length) h = h.replace('</h3>', '</h3><div class="scopebar">' + (svAll ? 'Views from all projects' : 'Views in <b>' + esc(cp) + '</b>') + '<button class="ic" data-scope="sv">' + (svAll ? 'Only this project' : 'Show all projects') + '</button></div>');
  return h;
};
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-scope]'); if (!b) return;
  if (b.dataset.scope === 'sh') { shAll = !shAll; store.set('shAll', shAll); renderSheets(); }
  else { svAll = !svAll; store.set('svAll', svAll); renderView(); }
});
$('phonechk').onchange = e => setPhone(e.target.checked);
$('phonechk').checked = document.body.classList.contains('phone');

/* ---------- side tabs: Library · Models · Viewpoints · Tree · Sheets (Search, Review and Analyse are on the toolbar) ---------- */
const GRP = [['projects', [['models', 'Library']]], ['view', [['view', 'Models']]], ['vp', [['viewpoints', 'Viewpoints']]], ['tree', [['tree', 'Tree']]], ['sheets', [['sheets', 'Sheets']]], ['find', [['find', 'Search']]], ['cmts', [['cmts', 'Comments']]], ['look', [['look', 'Colours']]], ['more', [['more', 'Analyse']]]];
let gLast = store.get('gLast', {});
const _tab0 = tab;
tab = function (n) {
  if (n === 'more') n = 'more:' + moreSec;
  if (n.startsWith('more:')) { moreSec = n.slice(5); store.set('moreSec', moreSec); }
  const g = GRP.find(x => x[1].some(y => y[0] === n || (y[0] === 'more' && n.startsWith('more')))) || GRP[0];
  gLast[g[0]] = n; store.set('gLast', gLast);
  _tab0(n.startsWith('more:') ? 'more' : n);
  GRP.forEach(x => $('g-' + x[0]).classList.toggle('on', x === g));
  const st = $('subtabs'); st.hidden = g[1].length < 2;
  st.innerHTML = g[1].map(([k, l]) => '<button data-sub="' + k + '"' + (k === n ? ' class="on"' : '') + '>' + l + '</button>').join('');
};
GRP.forEach(([id, subs]) => { $('g-' + id).onclick = () => tab(gLast[id] && subs.some(s => s[0] === gLast[id]) ? gLast[id] : subs[0][0]); });
$('subtabs').addEventListener('click', e => { const b = e.target.closest('[data-sub]'); if (b) tab(b.dataset.sub); });
tab('models');

let rbHost;

