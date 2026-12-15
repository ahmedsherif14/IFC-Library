'use strict';
/* measure/snapping.js: snapping to corners, real edges, centres, grid lines */

function snapAt_0(x, y) {
  const h = pick(x, y); if (!h) return null;
  const r = cv.getBoundingClientRect(), m = h.object, pos = m.geometry.attributes.position;
  const P = [h.face.a, h.face.b, h.face.c].map(i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  const S = P.map(p => { const v = p.clone().project(camera); return [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; });
  let best = null;
  P.forEach((p, i) => { const d = Math.hypot(S[i][0]-x, S[i][1]-y); if (d < 12 && (!best || d < best.d)) best = {p:p.clone(), d, kind:'vertex'}; });
  if (!best) for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i+1)%3], dx = b[0]-a[0], dy = b[1]-a[1], L2 = dx*dx + dy*dy; if (!L2) continue; const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (y-a[1])*dy)/L2)), d = Math.hypot(a[0]+t*dx-x, a[1]+t*dy-y); if (d < 7 && (!best || d < best.d)) best = {p:P[i].clone().lerp(P[(i+1)%3], t), d, kind:'edge'}; }
  const n = h.face.normal.clone().transformDirection(m.matrixWorld); if (n.dot(ray.ray.direction) > 0) n.negate();
  return {p:best ? best.p : h.point.clone(), kind:best ? best.kind : 'face', n, hit:h};
}

/* snapping: near a grid line, the point slides onto it (at the point's own height); two lines near, onto their crossing */
function gridSnapOn() { return dsp.grids && dsp.gridSnap && gridSegs.length > 0; }

function gScreen(p) { const r = cv.getBoundingClientRect(), q = p.clone().project(camera); return [(q.x+1)/2*r.width + r.left, (1-q.y)/2*r.height + r.top]; }

function gridSnapPt(P, x, y) {
  const near = [];
  for (const s of gridSegs) {
    const ap = P.clone().sub(s.a), h = ap.dot(s.up), t = ap.clone().addScaledVector(s.up, -h).dot(s.dir), len = s.b.clone().sub(s.a).addScaledVector(s.up, -s.b.clone().sub(s.a).dot(s.up)).length();
    if (t < -len*0.05 - 0.5 || t > len*1.05 + 0.5) continue;
    const Q = P.clone().addScaledVector(s.n, -ap.dot(s.n)), [sx, sy] = gScreen(Q), d = Math.hypot(sx - x, sy - y);
    if (d < 11) near.push({s, Q, d, off:ap.dot(s.n)});
  }
  if (!near.length) return null;
  near.sort((a, b) => a.d - b.d); const A = near[0];
  const B = near.find(o => Math.abs(o.s.dir.dot(A.s.dir)) < 0.995);
  if (B) {   // crossing of two axes, at P's height
    const d1 = A.s.dir, n2 = B.s.n, den = d1.dot(n2);
    if (Math.abs(den) > 1e-6) { const Q = A.Q.clone().addScaledVector(d1, -A.Q.clone().sub(B.Q).dot(n2)/den); return {p:Q, n:A.s.n.clone(), tag:A.s.tag + '/' + B.s.tag, cross:true}; }
  }
  return {p:A.Q, n:A.s.n.clone(), tag:A.s.tag};
}

function rayToGrid(x, y) {
  if (!gridSegs.length) return null; const r = cv.getBoundingClientRect(); ndc.set((x-r.left)/r.width*2-1, -(y-r.top)/r.height*2+1); castRay(ndc);
  const s0 = gridSegs[0], pl = new THREE.Plane().setFromNormalAndCoplanarPoint(s0.up, s0.a); return ray.ray.intersectPlane(pl, new THREE.Vector3());
}

function snapAt_1(x, y) { const f = snapAt_0;
  const s = f(x, y); if (!gridSnapOn()) return s;
  if (s && s.kind === 'vertex') return s;
  const free = !s && measureMode && !['short', 'farea', 'rad', 'vol'].includes(measureMode);
  const P = s ? s.p : free ? rayToGrid(x, y) : null; if (!P) return s;
  const g = gridSnapPt(P, x, y); if (!g) return s;
  return {...(s || {}), p:g.p, kind:'grid', n:s && measureMode !== 'perp' ? s.n : g.n, hit:s?.hit || null, grid:g};
}

/* Measure: lock a distance parallel or perpendicular to the nearest grid line */
const gAxisAt = p => { let best = null; for (const s of gridSegs) { const ap = p.clone().sub(s.a), d = Math.abs(ap.dot(s.n)); if (!best || d < best.d) best = {d, s}; } return best?.s || null; };

/* ================= snapping: choose what to snap to, and see what you snapped to ================= */
let snapOpt;

function wire_measure_snapping() {
  snapOpt = Object.assign({v:true, e:true, f:true}, store.get('snapOpt', {}));
  snapTag = document.createElement('div');
  snapTag.className = 'snaptag';
  snapTag.hidden = true;
  document.body.appendChild(snapTag);
  cv.addEventListener('pointerleave', () => { snapTag.hidden = true; });
}

let snapTag;

const SNAPN = {vertex:['◆', 'Corner', '#16a34a'], edge:['╱', 'Edge', '#2563eb'], face:['▢', 'Face', '#64748b'], grid:['#', 'Grid line', '#e5484d'], gridx:['✚', 'Grid crossing', '#e5484d']};

function edgeSnap(h, x, y) {
  const r = cv.getBoundingClientRect(), m = h.object, pos = m.geometry.attributes.position;
  const P = [h.face.a, h.face.b, h.face.c].map(i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  const S = P.map(p => { const v = p.clone().project(camera); return [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; });
  let best = null;
  for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i+1)%3], dx = b[0]-a[0], dy = b[1]-a[1], L2 = dx*dx + dy*dy; if (!L2) continue; const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (y-a[1])*dy)/L2)), d = Math.hypot(a[0]+t*dx-x, a[1]+t*dy-y); if (d < 9 && (!best || d < best.d)) best = {d, p:P[i].clone().lerp(P[(i+1)%3], t)}; }
  return best;
}

function snapAt_2(x, y) { const f = snapAt_1;
  let s = f(x, y);
  if (s && s.hit) {
    if (s.kind === 'vertex' && !snapOpt.v) { const e = snapOpt.e ? edgeSnap(s.hit, x, y) : null; s = e ? {...s, p:e.p, kind:'edge'} : {...s, p:s.hit.point.clone(), kind:'face'}; }
    if (s.kind === 'edge' && !snapOpt.e) s = {...s, p:s.hit.point.clone(), kind:'face'};
    if (s.kind === 'face' && !snapOpt.f) s = null;
  }
  if (measureMode) snapTagAt(s, x, y);
  return s;
}

function snapTagAt(s, x, y) {
  if (!s) { snapTag.hidden = true; return; }
  const k = SNAPN[s.kind] || SNAPN.face; snapTag.innerHTML = '<b style="color:' + k[2] + '">' + k[0] + '</b> ' + k[1]; snapTag.style.borderColor = k[2];
  snapTag.hidden = false; snapTag.style.left = (x + 18) + 'px'; snapTag.style.top = (y + 16) + 'px';
}

function wire_measure_snapping_2() {
  /* ================= snapping on the element's real edges (not the triangle diagonals) ================= */
  snapOpt = Object.assign({m:true, c:true}, snapOpt);
  Object.assign(SNAPN, {vertex:['□', 'Endpoint', '#16a34a'], mid:['△', 'Midpoint', '#0891b2'], center:['○', 'Centre', '#9333ea'], edge:['✕', 'On edge', '#2563eb'], face:['▢', 'Face', '#64748b']});
  snapGlyph = document.createElement('div');
  snapGlyph.className = 'snapglyph';
  snapGlyph.hidden = true;
  document.body.appendChild(snapGlyph);
  cv.addEventListener('pointerleave', () => { snapGlyph.hidden = true; });
  addEventListener('wheel', () => { snapGlyph.hidden = true; }, {passive:true});
}

const EDGE_CACHE = new WeakMap();

function realEdges(geo) {
  let d = EDGE_CACHE.get(geo); if (d !== undefined) return d;
  d = null;
  try {
    if ((geo.index ? geo.index.count : geo.attributes.position.count) <= 600000) {
      const e = new THREE.EdgesGeometry(geo, 20).attributes.position.array, n = e.length / 6;
      /* chains through vertices shared by exactly two edges, to find round edges (circles and arcs) and their centres */
      const key = (i) => Math.round(e[i]*2000) + ',' + Math.round(e[i+1]*2000) + ',' + Math.round(e[i+2]*2000);
      const adj = new Map(), add = (k, s) => { let a = adj.get(k); if (!a) adj.set(k, a = []); a.push(s); };
      const ka = [], kb = [];
      for (let s = 0; s < n; s++) { ka[s] = key(s*6); kb[s] = key(s*6+3); add(ka[s], s); add(kb[s], s); }
      const used = new Uint8Array(n), circles = [];
      const P = (s, end) => new THREE.Vector3(e[s*6+end*3], e[s*6+end*3+1], e[s*6+end*3+2]);
      for (let s0 = 0; s0 < n && circles.length < 400; s0++) {
        if (used[s0]) continue; used[s0] = 1;
        const chain = [s0], pts = [P(s0, 0), P(s0, 1)];
        for (const dir of [1, 0]) {   // grow forward from b, then backward from a
          let s = s0, k = dir ? kb[s0] : ka[s0];
          for (;;) { const a = adj.get(k); if (!a || a.length !== 2) break; const t = a[0] === s ? a[1] : a[0]; if (used[t]) break; used[t] = 1;
            const fwd = ka[t] === k; k = fwd ? kb[t] : ka[t]; const p = P(t, fwd ? 1 : 0); if (dir) { pts.push(p); chain.push(t); } else { pts.unshift(p); chain.unshift(t); } s = t; }
        }
        if (chain.length < 6) continue;
        const A = pts[0], B = pts[Math.floor(pts.length/3)], C = pts[Math.floor(2*pts.length/3)];
        const ab = B.clone().sub(A), ac = C.clone().sub(A), nn = ab.clone().cross(ac); if (nn.lengthSq() < 1e-12) continue;
        const c = A.clone().add(nn.clone().cross(ab).multiplyScalar(ac.lengthSq()).add(ac.clone().cross(nn).multiplyScalar(ab.lengthSq())).divideScalar(2*nn.lengthSq()));
        const r = c.distanceTo(A); if (!(r > 0.002) || r > 50) continue;
        if (pts.every(p => Math.abs(p.distanceTo(c) - r) < r*0.03 + 0.0005)) circles.push({c, r, n:nn.normalize()});
      }
      d = {e, n, circles};
    }
  } catch { d = null; }
  EDGE_CACHE.set(geo, d); return d;
}

const _sv = new THREE.Vector3(), _sm = new THREE.Matrix4();

function scrOf(p, r) { _sv.copy(p).project(camera); return [(_sv.x+1)/2*r.width + r.left, (1-_sv.y)/2*r.height + r.top, _sv.z]; }

function edgeSnapReal(mesh, x, y, maxDist) {
  const d = realEdges(mesh.geometry); if (!d) return undefined;   // undefined: no edge data, keep the old triangle snapping
  const r = cv.getBoundingClientRect(), M = mesh.matrixWorld, e = d.e, cam = camera.position;
  let pt = null, ed = null;   // nearest point snap (endpoint / midpoint / centre) and nearest edge
  const W = (i) => new THREE.Vector3(e[i], e[i+1], e[i+2]).applyMatrix4(M);
  const ok = p => maxDist == null || cam.distanceTo(p) <= maxDist;
  const tryPt = (p, kind, rad) => { if (!ok(p)) return; const s = scrOf(p, r); if (s[2] > 1) return; const dd = Math.hypot(s[0]-x, s[1]-y); if (dd < rad && (!pt || dd < pt.d - 0.5 || (Math.abs(dd - pt.d) <= 0.5 && kind === 'vertex'))) pt = {p:p.clone(), d:dd, kind}; };
  for (let s = 0; s < d.n; s++) {
    const a = W(s*6), b = W(s*6+3), sa = scrOf(a, r), sb = scrOf(b, r);
    if (sa[2] > 1 || sb[2] > 1) continue;
    const mnx = Math.min(sa[0], sb[0]) - 14, mxx = Math.max(sa[0], sb[0]) + 14, mny = Math.min(sa[1], sb[1]) - 14, mxy = Math.max(sa[1], sb[1]) + 14;
    if (x < mnx || x > mxx || y < mny || y > mxy) continue;
    if (snapOpt.v) { tryPt(a, 'vertex', 12); tryPt(b, 'vertex', 12); }
    if (snapOpt.m) tryPt(a.clone().lerp(b, 0.5), 'mid', 11);
    if (snapOpt.e) { const dx = sb[0]-sa[0], dy = sb[1]-sa[1], L2 = dx*dx + dy*dy; if (L2) { const t = Math.max(0, Math.min(1, ((x-sa[0])*dx + (y-sa[1])*dy)/L2)), dd = Math.hypot(sa[0]+t*dx-x, sa[1]+t*dy-y); if (dd < 8 && (!ed || dd < ed.d)) { const p = a.clone().lerp(b, t); if (ok(p)) ed = {p, d:dd, kind:'edge'}; } } }
  }
  if (snapOpt.c) for (const c of d.circles) { const p = c.c.clone().applyMatrix4(M); tryPt(p, 'center', 14); }
  return pt || ed || null;
}

let snapGlyph;

const GLYPH = {
  vertex:'<rect x="3" y="3" width="14" height="14"/>', mid:'<path d="M10 2.5 18 17H2z"/>', center:'<circle cx="10" cy="10" r="7.5"/><path d="M10 7v6M7 10h6"/>',
  edge:'<path d="M4 4l12 12M16 4 4 16"/>', grid:'<path d="M3 10h14M10 3v14"/>', gridx:'<path d="M3 10h14M10 3v14"/><circle cx="10" cy="10" r="3"/>'};

let snapLastMesh = null, snapLastT = 0;

function snapAt(x, y) { const f = snapAt_2;
  let s = f(x, y);
  if (s && /^grid/.test(s.kind)) { snapGlyphAt(s); return s; }
  let h = s?.hit; if (!h && !snapOpt.f) h = pick(x, y);
  if (h) { snapLastMesh = h.object; snapLastT = performance.now(); }
  const mesh = h?.object || (performance.now() - snapLastT < 1500 ? snapLastMesh : null);
  if (mesh) {
    const lim = h ? h.distance * 1.02 + 0.08 : null;
    const r = edgeSnapReal(mesh, x, y, lim);
    if (r !== undefined) {
      if (r) s = {p:r.p, kind:r.kind, n:s?.n || (h ? h.face.normal.clone().transformDirection(mesh.matrixWorld) : new THREE.Vector3(0, 1, 0)), hit:h || s?.hit || null};
      else if (h) s = snapOpt.f ? {p:h.point.clone(), kind:'face', n:s?.n || h.face.normal.clone().transformDirection(mesh.matrixWorld), hit:h} : null;
      else s = null;
    }
  }
  if (measureMode) { snapTagAt(s, x, y); snapGlyphAt(s); }
  return s;
}

function snapGlyphAt(s) {
  if (!s || !measureMode || s.kind === 'face' || !GLYPH[s.kind]) { snapGlyph.hidden = true; return; }
  const r = cv.getBoundingClientRect(), p = scrOf(s.p, r), k = SNAPN[s.kind] || SNAPN.face;
  snapGlyph.innerHTML = '<svg viewBox="0 0 20 20" style="stroke:' + k[2] + '">' + GLYPH[s.kind] + '</svg>';
  snapGlyph.style.left = p[0] + 'px'; snapGlyph.style.top = p[1] + 'px'; snapGlyph.hidden = false;
}
