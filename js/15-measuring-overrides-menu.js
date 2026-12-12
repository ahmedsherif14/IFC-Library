'use strict';
/* IFC Library, part 15-measuring-overrides-menu.js: measuring tools, per-item colour overrides, move and rotate, right-click menu.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= measuring: shortest distance, point, elevation, polyline, area, face area, radius, volume ================= */
const MX = ['short', 'pt', 'elev', 'poly', 'area', 'farea', 'rad'];
Object.assign(MNAME, {short:'Shortest', pt:'Point', elev:'Elevation', poly:'Polyline', area:'Area', farea:'Face area', rad:'Radius', vol:'Volume'});
const areaU = () => units === 'mm' || units === 'm' ? ['m²', 1] : units === 'in' ? ['in²', 1/0.0254**2] : ['ft²', 1/0.3048**2];
const volU = () => units === 'mm' || units === 'm' ? ['m³', 1] : units === 'in' ? ['in³', 1/0.0254**3] : ['ft³', 1/0.3048**3];
const fmtArea = a => { const [u, k] = areaU(); return (a*k).toFixed(prec() === 'exact' ? 4 : 2) + ' ' + u; };
const fmtVol = v => { const [u, k] = volU(); return (v*k).toFixed(prec() === 'exact' ? 4 : 3) + ' ' + u; };
function fileXYZ(p) { const L = active || views.find(v => v.role === 'view'); const M = anchor ? anchor.clone().multiply(xfMatrix(L?.doc)).invert() : new THREE.Matrix4(); const q = p.clone().applyMatrix4(M); return [q.x, -q.z, q.y]; }
function polyArea(P) { if (P.length < 3) return 0; const n = new THREE.Vector3(); for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i+1) % P.length]; n.x += (a.y - b.y)*(a.z + b.z); n.y += (a.z - b.z)*(a.x + b.x); n.z += (a.x - b.x)*(a.y + b.y); } return n.length()/2; }
const polyLen = P => P.reduce((s, p, i) => i ? s + p.distanceTo(P[i-1]) : 0, 0);
var MXF = {
  short: mk => fmtLen(V(mk.pts[0]).distanceTo(V(mk.pts[1]))),
  pt: mk => { const c = fileXYZ(V(mk.pts[0])); return 'X ' + fmtLen(c[0], true) + '  Y ' + fmtLen(c[1], true) + '  Z ' + fmtLen(c[2], true); },
  elev: mk => 'EL ' + fmtLen(fileXYZ(V(mk.pts[0]))[2], true),
  poly: mk => fmtLen(polyLen(mk.pts.map(V))) + ' (' + (mk.pts.length - 1) + ' seg.)',
  area: mk => fmtArea(polyArea(mk.pts.map(V))),
  farea: mk => fmtArea(+mk.n || 0),
  rad: mk => { const r = V(mk.pts[0]).distanceTo(V(mk.pts[1])); return 'R ' + fmtLen(r) + '  Ø ' + fmtLen(2*r); },
  vol: mk => fmtVol(+mk.n || 0)};
{ const f = measureValue; measureValue = mk => { const p = mk.pts.map(V); if (mk.type === 'short') return p[0].distanceTo(p[1]); if (mk.type === 'poly') return polyLen(p); if (mk.type === 'area') return polyArea(p); if (mk.type === 'farea' || mk.type === 'vol') return +mk.n || 0; if (mk.type === 'rad') return p[0].distanceTo(p[1]); if (mk.type === 'elev') return fileXYZ(p[0])[2]; return f(mk); }; }
function upLabel(text, light, at, bg) { const L = labelSprite(text, light, bg); L.center.set(0, -0.35); L.position.copy(at); return L; }
{ const f = buildMarkup; buildMarkup = function (mk, light) {
  if (!MXF[mk.type]) return f(mk, light);
  const g = new THREE.Group(), p = mk.pts.map(V), lab = (light ? '' : '#' + mk.no + '  ') + MXF[mk.type](mk), lm = light ? mLineLight : mLine;
  if (mk.type === 'short') { g.add(seg([p[0], p[1]], lm), dot(p[0]), dot(p[1])); const L = labelSprite(lab + ' shortest', light); L.position.copy(p[0]).lerp(p[1], 0.5); g.add(L); }
  else if (mk.type === 'pt' || mk.type === 'elev' || mk.type === 'farea' || mk.type === 'vol') { g.add(dot(p[0], mk.type === 'farea' ? ringTex : dotTex, 8), upLabel(lab, light, p[0], mk.type === 'elev' ? '#2563eb' : undefined)); }
  else if (mk.type === 'poly' || mk.type === 'area') {
    const loop = mk.type === 'area' && p.length > 2 ? [...p, p[0]] : p; g.add(seg(loop, lm)); p.forEach(q => g.add(dot(q)));
    if (!light && mk.type === 'poly') for (let i = 1; i < p.length; i++) { const s = labelSprite(fmtLen(p[i].distanceTo(p[i-1])), true); s.position.copy(p[i-1]).lerp(p[i], 0.5); g.add(s); }
    const at = mk.type === 'area' ? p.reduce((a, q) => a.add(q), new THREE.Vector3()).multiplyScalar(1/p.length) : p[p.length - 1];
    if (p.length > 1) { const L = mk.type === 'area' ? labelSprite(lab, light) : upLabel(lab, light, at); L.position.copy(at); g.add(L); }
  }
  else if (mk.type === 'rad') {
    const c = p[0], r = c.distanceTo(p[1]), n = p[2] ? p[2].clone().sub(c).normalize() : new THREE.Vector3(0, 1, 0), u = p[1].clone().sub(c).normalize(), w = n.clone().cross(u).normalize(), pts = [];
    for (let i = 0; i <= 64; i++) { const a = i/64*Math.PI*2; pts.push(c.clone().addScaledVector(u, Math.cos(a)*r).addScaledVector(w, Math.sin(a)*r)); }
    g.add(seg(pts, lm), seg([c, p[1]], lm), dot(c, ringTex, 8), dot(p[1])); const L = labelSprite(lab, light); L.position.copy(c).lerp(p[1], 0.5); g.add(L);
  }
  return g;
}; }
/* world triangles of a mesh */
function triWorld(m) {
  const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count, out = new Float32Array(n*3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); out[i*3] = v.x; out[i*3+1] = v.y; out[i*3+2] = v.z; }
  return out;
}
function uniqPts(T) { const s = new Map(); for (let i = 0; i < T.length; i += 3) { const k = Math.round(T[i]*1e4) + ',' + Math.round(T[i+1]*1e4) + ',' + Math.round(T[i+2]*1e4); if (!s.has(k)) s.set(k, new THREE.Vector3(T[i], T[i+1], T[i+2])); } return [...s.values()]; }
function segSeg(p1, q1, p2, q2) { // closest points between two segments
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r); let s, t;
  if (a < 1e-12 && e < 1e-12) return [p1.clone(), p2.clone()];
  if (a < 1e-12) { s = 0; t = Math.max(0, Math.min(1, f/e)); } else { const c = d1.dot(r); if (e < 1e-12) { t = 0; s = Math.max(0, Math.min(1, -c/a)); } else { const b = d1.dot(d2), den = a*e - b*b; s = den > 1e-12 ? Math.max(0, Math.min(1, (b*f - c*e)/den)) : 0; t = (b*s + f)/e; if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c/a)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c)/a)); } } }
  return [p1.clone().addScaledVector(d1, s), p2.clone().addScaledVector(d2, t)];
}
function shortestBetween(mA, mB) {
  const TA = triWorld(mA), TB = triWorld(mB), tri = new THREE.Triangle(), q = new THREE.Vector3(); let best = {d:Infinity, a:null, b:null};
  const tris = T => { const o = []; for (let i = 0; i < T.length; i += 9) { const a = new THREE.Vector3(T[i], T[i+1], T[i+2]), b = new THREE.Vector3(T[i+3], T[i+4], T[i+5]), c = new THREE.Vector3(T[i+6], T[i+7], T[i+8]); o.push({a, b, c, box:new THREE.Box3().setFromPoints([a, b, c])}); } return o; };
  const A = tris(TA), B = tris(TB);
  const pv = (P, Ts, flip) => { for (const p of P) for (const t of Ts) { if (t.box.distanceToPoint(p) >= best.d) continue; tri.set(t.a, t.b, t.c); tri.closestPointToPoint(p, q); const d = q.distanceTo(p); if (d < best.d) best = flip ? {d, a:q.clone(), b:p.clone()} : {d, a:p.clone(), b:q.clone()}; } };
  pv(uniqPts(TA), B, false); pv(uniqPts(TB), A, true);
  const edges = Ts => { const s = new Map(); for (const t of Ts) for (const [x, y] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const k = [x, y].map(v => v.toArray().map(n => Math.round(n*1e4)).join(',')).sort().join('|'); if (!s.has(k)) s.set(k, [x, y]); } return [...s.values()]; };
  const EA = edges(A), EB = edges(B);
  if (EA.length * EB.length < 3e6) for (const [p1, q1] of EA) { const bA = new THREE.Box3().setFromPoints([p1, q1]); for (const [p2, q2] of EB) { const gap = Math.max(0, bA.min.x - Math.max(p2.x, q2.x), Math.min(p2.x, q2.x) - bA.max.x, bA.min.y - Math.max(p2.y, q2.y), Math.min(p2.y, q2.y) - bA.max.y, bA.min.z - Math.max(p2.z, q2.z), Math.min(p2.z, q2.z) - bA.max.z); if (gap >= best.d) continue; const [x, y] = segSeg(p1, q1, p2, q2), d = x.distanceTo(y); if (d < best.d) best = {d, a:x, b:y}; } }
  return best;
}
/* the flat face under the click: every connected triangle in the same plane */
function faceArea(h) {
  const m = h.object, T = triWorld(m), nT = T.length/9, n0 = h.face.normal.clone().transformDirection(m.matrixWorld).normalize(), P0 = h.point;
  const key = (i) => Math.round(T[i]*1e4) + ',' + Math.round(T[i+1]*1e4) + ',' + Math.round(T[i+2]*1e4), byV = new Map(), nrm = [], on = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < nT; t++) { a.fromArray(T, t*9); b.fromArray(T, t*9+3); c.fromArray(T, t*9+6); const nn = b.clone().sub(a).cross(c.clone().sub(a)); const ar = nn.length()/2; nn.normalize();
    on[t] = ar > 0 && Math.abs(nn.dot(n0)) > 0.999 && Math.abs(n0.dot(a.clone().sub(P0))) < 5e-4; nrm[t] = ar;
    if (on[t]) for (let k = 0; k < 3; k++) { const kk = key(t*9 + k*3); (byV.get(kk) || byV.set(kk, []).get(kk)).push(t); } }
  const start = Math.floor(h.faceIndex ?? -1); let seed = on[start] ? start : -1;
  if (seed < 0) { let bd = Infinity; for (let t = 0; t < nT; t++) if (on[t]) { a.fromArray(T, t*9); const d = a.distanceTo(P0); if (d < bd) { bd = d; seed = t; } } }
  if (seed < 0) return 0;
  const seen = new Set([seed]), st = [seed]; let A = 0;
  while (st.length) { const t = st.pop(); A += nrm[t]; for (let k = 0; k < 3; k++) for (const u of byV.get(key(t*9 + k*3)) || []) if (!seen.has(u)) { seen.add(u); st.push(u); } }
  return A;
}
/* a round element (pipe, round column): main axis by principal direction, radius from the points around it */
function cylFit(m, near) {
  const P = uniqPts(triWorld(m)); if (P.length < 16) return null;
  const c = P.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1/P.length), C = [0,0,0,0,0,0,0,0,0];
  for (const p of P) { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i*3+j] += d[i]*d[j]; }
  let ax = new THREE.Vector3(1, 0.3, 0.2); for (let it = 0; it < 60; it++) { ax = new THREE.Vector3(C[0]*ax.x + C[1]*ax.y + C[2]*ax.z, C[3]*ax.x + C[4]*ax.y + C[5]*ax.z, C[6]*ax.x + C[7]*ax.y + C[8]*ax.z).normalize(); }
  const u = Math.abs(ax.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(ax).normalize() : new THREE.Vector3(1, 0, 0).cross(ax).normalize(), w = ax.clone().cross(u);
  const ds = [], bins = new Set();
  for (const p of P) { const d = p.clone().sub(c); d.addScaledVector(ax, -d.dot(ax)); ds.push(d.length()); bins.add(Math.floor((Math.atan2(d.dot(w), d.dot(u)) + Math.PI) / (Math.PI*2) * 36)); }
  ds.sort((x, y) => x - y); const r = ds[Math.floor(ds.length * 0.9)], hi = ds.filter(x => x > r*0.85);
  if (bins.size < 12 || hi.length < P.length * 0.3 || !(r > 0)) return null;
  const cp = c.clone().addScaledVector(ax, near.clone().sub(c).dot(ax)), dir = near.clone().sub(cp); dir.addScaledVector(ax, -dir.dot(ax)); if (dir.lengthSq() < 1e-12) dir.copy(u); dir.normalize();
  return {c:cp, p:cp.clone().addScaledVector(dir, r), n:cp.clone().add(ax)};
}
function circle3(a, b, c) {
  const ab = b.clone().sub(a), ac = c.clone().sub(a), n = ab.clone().cross(ac), n2 = n.lengthSq(); if (n2 < 1e-14) return null;
  const ctr = a.clone().add(n.clone().cross(ab).multiplyScalar(ac.lengthSq()).add(ac.clone().cross(n).multiplyScalar(ab.lengthSq())).multiplyScalar(1/(2*n2)));
  return {c:ctr, p:a.clone(), n:ctr.clone().add(n.normalize())};
}
let mShortA = null;
const MHINT = {short:'Shortest distance: click the first element, then the second.', pt:'Point: click anywhere on the model to read its X, Y, Z.', elev:'Elevation: click a point to read its height (file Z).', poly:'Polyline: click points; double-click or Enter to finish.', area:'Area: click the corners; double-click, Enter or click the first point to close.', farea:'Face area: click a flat face.', rad:'Radius: click a pipe or round element, or click 3 points on a round edge.'};
{ const ms = $('ms-axes') || $('ms-angle'); const ico = {short:'<path d="M4 6h6v12H4zM14 6h6v12h-6z"/><path d="M10 12h4" stroke-dasharray="2 1"/>', pt:'<circle cx="12" cy="12" r="2"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>', elev:'<path d="M4 20h16M12 4v12M8 8l4-4 4 4"/>', poly:'<path d="M3 18l5-9 5 6 4-9 4 5"/>', area:'<path d="M4 18l3-12 10 2 3 10z"/>', farea:'<path d="M4 7l8-4 8 4-8 4z"/><path d="M4 7v10l8 4V11" opacity=".5"/>', rad:'<circle cx="12" cy="12" r="8"/><path d="M12 12l6-5"/>', vol:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'};
  const nm = {short:'Shortest', pt:'Point', elev:'Elevation', poly:'Polyline', area:'Area', farea:'Face area', rad:'Radius', vol:'Volume'};
  ms.insertAdjacentHTML('beforebegin', Object.keys(ico).map(k => '<button id="ms-' + k + '" class="tb" title="' + esc(k === 'vol' ? 'Volume of the selected elements' : MHINT[k]) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ico[k] + '</svg><span>' + nm[k] + '</span></button>').join(''));
  for (const k of MX) $('ms-' + k).onclick = () => setMeasure(measureMode === k ? null : k);
  $('ms-vol').onclick = () => { const ks = [...sel].filter(k => meshByKey.get(k)?.visible); if (!ks.length) return toast('Select the elements to measure first'); let v = 0; const bx = new THREE.Box3();
    for (const k of ks) { const m = meshByKey.get(k), T = triWorld(m); let s = 0; for (let i = 0; i < T.length; i += 9) s += (T[i]*(T[i+4]*T[i+8] - T[i+5]*T[i+7]) - T[i+1]*(T[i+3]*T[i+8] - T[i+5]*T[i+6]) + T[i+2]*(T[i+3]*T[i+7] - T[i+4]*T[i+6]))/6; v += Math.abs(s); bx.union(m.userData.wb); }
    addMarkup({type:'vol', pts:[bx.getCenter(new THREE.Vector3()).toArray()], n:+v.toFixed(9)}); toast('Volume of ' + ks.length + ' item' + (ks.length === 1 ? '' : 's') + ': ' + fmtVol(v)); };
}
{ const f = setMeasure; setMeasure = function (m) {
  f(MX.includes(m) ? 'dist' : m); if (MX.includes(m)) { measureMode = m; $('ms-dist').classList.remove('on'); toast(MHINT[m]); }
  mShortA = null; for (const k of MX) $('ms-' + k)?.classList.toggle('on', k === measureMode);
}; }
function mxFinish() {
  if (measureMode === 'poly' && mPts.length >= 2) addMarkup({type:'poly', pts:mPts.map(v => v.toArray())});
  else if (measureMode === 'area' && mPts.length >= 3) addMarkup({type:'area', pts:mPts.map(v => v.toArray())});
  else return false;
  mPts = []; updatePreview(null); return true;
}
{ const f = measureClick; measureClick = function (x, y) {
  if (!MX.includes(measureMode)) return f(x, y);
  const s = snapAt(x, y);
  if (measureMode === 'short') {
    if (!s) return toast('Click an element');
    const k = s.hit.object.userData.key;
    if (!mShortA) { mShortA = k; toast('First: ' + (meshByKey.get(k)?.userData.cls || 'element') + ' — now click the second element'); return updatePreview(s); }
    if (k === mShortA) return toast('Pick a different element');
    const r = shortestBetween(meshByKey.get(mShortA), meshByKey.get(k)); mShortA = null;
    if (!r.a) return toast('Could not measure between these');
    addMarkup({type:'short', pts:[r.a.toArray(), r.b.toArray()]}); if (r.d < 1e-6) toast('They touch or overlap'); return updatePreview(null);
  }
  if (!s) return toast('Click on the model');
  if (measureMode === 'pt' || measureMode === 'elev') return addMarkup({type:measureMode, pts:[s.p.toArray()]});
  if (measureMode === 'farea') { const a = faceArea(s.hit); if (!a) return toast('No flat face there'); return addMarkup({type:'farea', pts:[s.hit.point.toArray()], n:+a.toFixed(9)}); }
  if (measureMode === 'rad') {
    if (!mPts.length) { const c = cylFit(s.hit.object, s.hit.point); if (c) return addMarkup({type:'rad', pts:[c.c, c.p, c.n].map(v => v.toArray())}); }
    mPts.push(s.p); if (mPts.length < 3) { toast('Point ' + mPts.length + ' of 3 on the round edge'); return updatePreview(s); }
    const c = circle3(...mPts); mPts = []; if (!c) { toast('Those points are in a line — try again'); return updatePreview(null); }
    addMarkup({type:'rad', pts:[c.c, c.p, c.n].map(v => v.toArray())}); return updatePreview(null);
  }
  if (measureMode === 'area' && mPts.length >= 3) { const r = cv.getBoundingClientRect(), q = mPts[0].clone().project(camera), sx = (q.x+1)/2*r.width + r.left, sy = (1-q.y)/2*r.height + r.top; if (Math.hypot(sx - x, sy - y) < 10) return mxFinish(); }
  const last = mPts[mPts.length - 1]; if (last && last.distanceTo(s.p) < 1e-7) return;
  mPts.push(s.p); updatePreview(s);
}; }
{ const f = updatePreview; updatePreview = function (s) {
  if (!MX.includes(measureMode)) return f(s);
  clearGroup(tmpGroup);
  if (s) {
    tmpGroup.add(dot(s.p, s.kind === 'face' ? ringTex : dotTex, s.kind === 'vertex' ? 9 : 7));
    if (measureMode === 'pt' || measureMode === 'elev') tmpGroup.add(buildMarkup({type:measureMode, pts:[s.p.toArray()]}, true));
    if ((measureMode === 'poly' || measureMode === 'area') && mPts.length) tmpGroup.add(buildMarkup({type:measureMode, pts:[...mPts, s.p].map(v => v.toArray())}, true));
    if (measureMode === 'short' && mShortA) { const b = meshByKey.get(mShortA)?.userData.wb; if (b) { const h = new THREE.Box3Helper(b, MC); h.material.depthTest = false; h.renderOrder = 999; tmpGroup.add(h); } }
  }
  for (const p of mPts) tmpGroup.add(dot(p));
  redraw();
}; }
cv.addEventListener('dblclick', e => { if (measureMode === 'poly' || measureMode === 'area') { e.stopImmediatePropagation(); mxFinish(); } else if (measureMode) e.stopImmediatePropagation(); }, true);
addEventListener('keydown', e => { if (e.key === 'Enter' && (measureMode === 'poly' || measureMode === 'area') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); mxFinish(); } });

/* ================= per-item colour and transparency overrides (saved for the project) ================= */
const ovDocId = p => 'ovr-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);
let ovLocal = null, ovSaveT = 0;
function ovItems() { const p = projOf(); return ovLocal?.project === p ? ovLocal.items : (lookDocs.find(d => d.id === ovDocId(p))?.items || {}); }
let fadeKeys = null;
function ovKeyMap() {
  const out = new Map(), it = ovItems(); if (fadeKeys) for (const k of fadeKeys) out.set(k, {c:'#b4bec3', o:0.15}); if (!Object.keys(it).length) return out;
  for (const L of views) if (L.role === 'view') { const m = it[L.doc.id]; if (!m) continue; const G = guidMap(L); for (const [g, v] of Object.entries(m)) { const h = G.get(g); if (h) out.set(h.key, v); } }
  return out;
}
function setOverride(keys, patch) {
  const items = JSON.parse(JSON.stringify(ovItems())); let n = 0;
  for (const k of keys) { const {L, id} = parseKey(k); if (!L?.doc?.id || L.role !== 'view') continue; const g = val(lineOf(L, id).GlobalId); if (!g) continue; n++;
    const m = items[L.doc.id] ||= {};
    if (!patch) delete m[g]; else { const x = {...(m[g] || {}), ...patch}; if (x.o == null || x.o >= 0.999) delete x.o; if (!x.c) delete x.c; if (Object.keys(x).length) m[g] = x; else delete m[g]; }
    if (!Object.keys(m).length) delete items[L.doc.id]; }
  if (!n) return toast('Select items in a library model first');
  const p = projOf(); ovLocal = {project:p, items}; scheduleLooks();
  clearTimeout(ovSaveT); ovSaveT = setTimeout(() => { if (ensureDb()) db.doc('looks/' + ovDocId(p)).set({kind:'overrides', project:p, items, updatedAt:nowISO()}).catch(err => toast('Could not save: ' + err.message)); }, 400);
  if (!$('p-look').hidden) renderLooks();
}
const ovCount = () => Object.values(ovItems()).reduce((s, m) => s + Object.keys(m).length, 0);
let ovCol = store.get('ovCol', '#f59e0b'), ovTr = store.get('ovTr', 50);
function fieldSel(attr, cur, none) {
  const props = fieldList().filter(f => !ATTRS.includes(f)), sp = ['Set', 'Comment status', 'Moved'], o = f => '<option value="' + esc(f) + '"' + (f === cur ? ' selected' : '') + '>' + esc(f) + '</option>';
  return '<select ' + attr + ' style="flex:1 1 140px;min-width:0;max-width:100%"><option value="">' + (none ? '— none —' : '— pick a property —') + '</option>' +
    '<optgroup label="Sets and review">' + sp.map(o).join('') + '</optgroup><optgroup label="Attributes">' + ATTRS.map(o).join('') + '</optgroup>' +
    (props.length ? '<optgroup label="Property sets">' + props.map(o).join('') + '</optgroup>' : '') + (cur && ![...sp, ...ATTRS, ...props].includes(cur) ? o(cur) : '') + '</select>';
}
function valCtl(r, i) {
  const dis = r.op === 'exists' || r.op === 'missing', free = ['contains', 'not contains', 'starts with', '>', '<', '≥', '≤'].includes(r.op);
  const vals = r.f === 'Set' ? projSets().map(s => s.name) : r.f === 'Comment status' ? ['open', 'review', 'closed', 'none'] : r.f === 'Moved' ? ['yes', 'no'] : r.f ? valuesFor(r.f) : [];
  const o = v => '<option value="' + esc(v) + '"' + (String(v) === String(r.v ?? '') ? ' selected' : '') + '>' + esc(v) + '</option>';
  if (vals.length && vals.length <= 300 && !free) return '<select data-rk="v"' + (dis ? ' disabled' : '') + ' style="min-width:0"><option value="">— value —</option>' + vals.map(o).join('') + (r.v && !vals.includes(String(r.v)) ? o(r.v) : '') + '</select>';
  if (r.f === 'Set' && !vals.length) return '<span class="mute" style="font-size:12px">No sets yet — make one in the Sets tab</span><input type="hidden" data-rk="v" value="">';
  return '<input data-rk="v" list="lkv' + i + '" value="' + esc(r.v ?? '') + '" placeholder="Value"' + (dis ? ' disabled' : '') + '><datalist id="lkv' + i + '">' + vals.slice(0, 300).map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>';
}
{ const f = renderLooks; renderLooks = function (keep) {
  f(keep); const p = $('p-look'); if (p.hidden || !views.length || $('lkov')) return;
  const n = ovCount(), d = document.createElement('div'); d.id = 'lkov'; d.className = 'lkov';
  d.innerHTML = '<h3>Selected items: colour and transparency</h3><div class="row"><input type="color" id="ovc" value="' + esc(ovCol) + '" aria-label="Override colour"><button id="ovcgo"' + (sel.size ? '' : ' disabled') + '>Colour ' + (sel.size || '') + ' selected</button></div>' +
    '<div class="row"><label class="chk" style="flex:1 1 150px;margin:0">Transparency <input type="range" id="ovt" min="0" max="90" step="5" value="' + ovTr + '" style="flex:1"> <span id="ovtv">' + ovTr + '%</span></label><button id="ovtgo"' + (sel.size ? '' : ' disabled') + '>Apply</button></div>' +
    '<div class="row"><button id="ovclr"' + (sel.size ? '' : ' disabled') + '>Clear selected</button><button id="ovall"' + (n ? '' : ' disabled') + '>Clear all (' + n + ')</button><button id="ovsel"' + (n ? '' : ' disabled') + '>Select overridden</button></div>' +
    '<p class="mute" style="margin:2px 0 6px">Paints over the profile and base colours. Saved with the project; the IFC files are not changed. Also on the right-click menu in the 3D view.</p>';
  const by = p.querySelector('.lkby'); if (by) by.after(d); else p.prepend(d);
}; }
document.addEventListener('input', e => { if (e.target.id === 'ovt') { ovTr = +e.target.value; store.set('ovTr', ovTr); const v = $('ovtv'); if (v) v.textContent = ovTr + '%'; } if (e.target.id === 'ovc') { ovCol = e.target.value; store.set('ovCol', ovCol); } });
document.addEventListener('click', e => {
  const id = e.target.id;
  if (id === 'ovcgo') setOverride([...sel], {c:ovCol});
  else if (id === 'ovtgo') setOverride([...sel], {o:1 - ovTr/100});
  else if (id === 'ovclr') setOverride([...sel], null);
  else if (id === 'ovall') { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Sure?'; return; } const keys = [...ovKeyMap().keys()]; if (keys.length) setOverride(keys, null); else { const p = projOf(); ovLocal = {project:p, items:{}}; scheduleLooks(); ensureDb() && db.doc('looks/' + ovDocId(p)).set({kind:'overrides', project:p, items:{}, updatedAt:nowISO()}); renderLooks(); } }
  else if (id === 'ovsel') { const ks = [...ovKeyMap().keys()]; setSel(ks); if (ks.length) fitSel(); }
});
document.addEventListener('toggle', e => { if (e.target.classList?.contains('mtdet')) store.set('mtOpen', e.target.open); }, true);
{ const f = setSel; setSel = function (...a) { const r = f(...a); const p = $('p-look'); if (p && !p.hidden) { $('lkov')?.remove(); renderLooks(true); } return r; }; }

/* ================= move and rotate: in file axes, project axes, or each item's own axes ================= */
let mvOpt = store.get('mvOpt', {sys:'file', rax:'z', piv:'sel'});
function plRot(L, pid, depth = 0) {
  const M = new THREE.Matrix4(); if (pid == null || depth > 30) return M;
  let pl; try { pl = ifc.GetLine(L.modelID, pid, false); } catch { return M; }
  if (pl.PlacementRelTo?.value) M.copy(plRot(L, pl.PlacementRelTo.value, depth + 1));
  let rp = null; try { rp = pl.RelativePlacement?.value ? ifc.GetLine(L.modelID, pl.RelativePlacement.value, false) : null; } catch {}
  const dir = ref => { if (!ref?.value) return null; try { const d = ifc.GetLine(L.modelID, ref.value, false), r = (d.DirectionRatios || []).map(v => +(v?.value ?? v)); return new THREE.Vector3(r[0] || 0, r[1] || 0, r[2] || 0); } catch { return null; } };
  const z = (dir(rp?.Axis) || new THREE.Vector3(0, 0, 1)).normalize(); let x = (dir(rp?.RefDirection) || new THREE.Vector3(1, 0, 0));
  x.addScaledVector(z, -x.dot(z)); if (x.lengthSq() < 1e-10) x = Math.abs(z.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); x.addScaledVector(z, -x.dot(z)).normalize();
  return M.multiply(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
}
function itemAxes(k) {
  const m = meshByKey.get(k), L = m?.userData.L;
  if (mvOpt.sys === 'proj') return {x:fAxis('x'), y:fAxis('y'), z:fAxis('z')};
  if (mvOpt.sys === 'local' && L) { try { const pid = ifc.GetLine(L.modelID, parseKey(k).id, false).ObjectPlacement?.value; if (pid != null) { const R = plRot(L, pid), G = m.parent.matrixWorld, e = R.elements; const w = (i) => IFC2W(e[i], e[i+1], e[i+2]).transformDirection(G); return {x:w(0), y:w(4), z:w(8)}; } } catch {} }
  const G = m?.parent?.matrixWorld || new THREE.Matrix4();
  return {x:IFC2W(1, 0, 0).transformDirection(G), y:IFC2W(0, 1, 0).transformDirection(G), z:IFC2W(0, 0, 1).transformDirection(G)};
}
function moveSel2(dx, dy, dz, deg) {
  const keys = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view'); if (!keys.length) return toast('Select items to move');
  const selC = boxOf(keys).getCenter(new THREE.Vector3()), upW = new THREE.Vector3(0, 1, 0);
  for (const k of keys) {
    const m = meshByKey.get(k), A = itemAxes(k), t = A.x.clone().multiplyScalar(dx).addScaledVector(A.y, dy).addScaledVector(A.z, dz), axis = A[mvOpt.rax].clone().normalize();
    const piv = mvOpt.piv === 'each' ? m.userData.wb.getCenter(new THREE.Vector3()) : selC;
    const D = new THREE.Matrix4().makeTranslation(piv.x + t.x, piv.y + t.y, piv.z + t.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, deg*Math.PI/180)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
    let mv = moves.get(k); if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.edges = null;
    if (deg) { const up = axis.dot(upW); if (Math.abs(up) > 0.9999) mv.rot += deg * Math.sign(up); else (mv.rots ||= []).push({axis:[+axis.x.toFixed(6), +(-axis.z).toFixed(6), +axis.y.toFixed(6)], deg, about:mvOpt.piv === 'each' ? 'its own centre' : 'the centre of the selection'}); }
    setMeshMatrix(m, mv.W);
  }
  afterMoves();
}
{ const f = moveReport; moveReport = k => { const r = f(k), mv = moves.get(k); if (r && mv?.rots?.length) r.rots = mv.rots; return r; }; }
{ const f = moveText; moveText = list => { const t = f(list), extra = list.filter(r => r.rots?.length).map(r => '- ' + r.name + ' (GUID ' + r.guid + '): also ' + r.rots.map(x => 'rotate ' + (+x.deg.toFixed(4)) + '° about axis (' + x.axis.join(', ') + ') in file X, Y, Z through ' + x.about).join(', then ') + '.'); return extra.length ? t + '\nOther rotations (right-hand rule, applied in order):\n' + extra.join('\n') : t; }; }
{ const f = resetMoves; resetMoves = keys => { for (const k of keys) { const mv = moves.get(k); if (mv) mv.rots = []; } return f(keys); }; }
{ const f = renderMovePanel; renderMovePanel = function () {
  f(); const p = $('mvpanel'), g = p.querySelector('.frgrid'); if (!g) return;
  const seg = (k, opts) => '<div class="seg2">' + opts.map(([v, l, t]) => '<button data-mvo="' + k + '" data-v="' + v + '"' + (mvOpt[k] === v ? ' class="on"' : '') + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>').join('') + '</div>';
  g.insertAdjacentHTML('beforebegin', '<div class="mvopts"><span class="mute">Axes</span>' + seg('sys', [['file', 'File (global)', 'The IFC file’s own X, Y, Z'], ['proj', 'Project', 'The working axes (turn them with Axes…)'], ['local', 'Each item', 'Each item’s own placement axes, e.g. along a wall']]) +
    '<button class="ic" data-axes title="Set up the project axes">Axes…</button></div><div class="mvopts"><span class="mute">Rotate about</span>' + seg('rax', [['z', 'Z'], ['x', 'X'], ['y', 'Y']]) + '<span class="mute">through</span>' + seg('piv', [['sel', 'Selection centre'], ['each', 'Each item centre']]) + '</div>');
  g.querySelectorAll('label').forEach(l => { const c = {'ΔX':'#e5484d', 'ΔY':'#2f9e44', 'ΔZ':'#2563eb'}[l.firstChild?.textContent?.trim()]; if (c) l.style.color = c; });
  const rl = $('mvr')?.parentElement; if (rl) rl.lastChild.textContent = '° (about ' + mvOpt.rax.toUpperCase() + ')';
  const note = [...p.querySelectorAll('span.mute')].find(s => s.textContent.startsWith('Plain numbers')); if (note) note.textContent = 'Plain numbers are in ' + unitHint() + '; you can also type 450 mm, 1.2 m, 6", or 2\'-3 1/2". Along the ' + ({file:'file’s own axes', proj:'project (working) axes', local:'own axes of each item'}[mvOpt.sys]) + '. Rotation is counterclockwise looking down the axis.';
}; }
$('mvpanel').addEventListener('click', e => {
  const o = e.target.closest('[data-mvo]'); if (o) { mvOpt[o.dataset.mvo] = o.dataset.v; if (o.dataset.mvo === 'sys' && o.dataset.v === 'local' && mvOpt.piv === 'sel') mvOpt.piv = 'each'; store.set('mvOpt', mvOpt); return renderMovePanel(); }
  if (e.target.id !== 'mvgo') return; e.stopImmediatePropagation();
  const dx = parseLen(moveIn.x), dy = parseLen(moveIn.y), dz = parseLen(moveIn.z), r = +String(moveIn.r || 0).replace('°', '').replace('−', '-');
  if ([dx, dy, dz, r].some(v => !isFinite(v))) return toast('One of the values could not be read; try 450 mm or 2\'-3"');
  if (!dx && !dy && !dz && !r) return toast('Type a distance or an angle first');
  moveSel2(dx, dy, dz, r);
}, true);

/* ================= right-click menu in the 3D view ================= */
const ctx3 = document.createElement('div'); ctx3.className = 'zpop ctx3'; ctx3.hidden = true; document.body.appendChild(ctx3);
let rDown = null, ctxHit = null;
cv.addEventListener('pointerdown', e => { if (e.button === 2) rDown = {x:e.clientX, y:e.clientY}; });
cv.addEventListener('pointerup', e => {
  if (e.button !== 2 || !rDown) return; const d = rDown; rDown = null;
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || !views.length) return;
  if (measureMode === 'poly' || measureMode === 'area') return mxFinish();
  if (measureMode) return setMeasure(null);
  const h = pick(e.clientX, e.clientY); ctxHit = h;
  if (h && !sel.has(h.object.userData.key)) setSel([h.object.userData.key]);
  ctxOpen(e.clientX, e.clientY);
});
function ctxOpen(x, y) {
  const n = sel.size, k1 = [...sel][0], P = k1 && parseKey(k1), e = P?.L ? (() => { try { return buildIndex(P.L).get(P.id); } catch { return null; } })() : null;
  const b = (a, l, dis, t) => '<button data-cx="' + a + '"' + (dis ? ' disabled' : '') + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>';
  const same = e ? ['Class', 'Type', 'Name', 'Material', 'Storey', 'ObjectType'].filter(f => e[f]).map(f => b('same:' + f, f + ': <span class="zst">' + esc(String(e[f]).slice(0, 40)) + '</span>')).join('') : '';
  const ss = projSets().filter(s => s.kind === 'selection');
  let h = n ? '<h4>' + (n === 1 && P?.L ? esc(nameOf(P.L, P.id)) : n + ' items selected') + '</h4>' +
      b('zoom', 'Zoom to') + b('hide', 'Hide') + b('iso', 'Isolate (hide others)') + b('trn', 'Make others see-through', false, 'Everything else turns faded while you look at these') + '<hr>' +
      (same ? '<h4>Select all with the same</h4>' + same + '<hr>' : '') +
      '<h4>Appearance</h4><div class="zr"><span style="padding:0 8px">Colour</span><input type="color" data-cx="col" value="' + esc(ovCol) + '"></div><div class="zr"><span style="padding:0 8px">See-through</span>' + [25, 50, 75, 90].map(v => b('tr:' + v, v + '%')).join('') + '</div>' + b('ovclr', 'Back to normal colour') + '<hr>' +
      b('cmt', 'Comment…') + b('move', 'Move / rotate…') + b('props', 'Properties') + b('newset', 'Save as a set…') +
      (ss.length ? '<details><summary style="padding:5px 8px;cursor:pointer">Add to set</summary>' + ss.map(s => b('addset:' + s.id, esc(s.name))).join('') + '</details>' : '') + '<hr>' +
      (ctxHit?.face ? b('secface', 'Section plane on this face') : '') + b('secbox', 'Section box around these') + b('mshort', 'Measure shortest distance from here') + b('vol', 'Volume') + b('guid', 'Copy GUID' + (n > 1 ? 's' : '')) + '<hr>'
    : '<h4>3D view</h4>';
  h += b('unhide', 'Unhide all') + b('fit', 'Fit all') + (n ? b('clear', 'Clear selection') : '');
  ctx3.innerHTML = h; ctx3.hidden = false;
  const w = ctx3.offsetWidth, hh = ctx3.offsetHeight; ctx3.style.left = Math.max(6, Math.min(innerWidth - w - 6, x + 2)) + 'px'; ctx3.style.top = Math.max(6, Math.min(innerHeight - hh - 6, y + 2)) + 'px';
}
ctx3.addEventListener('click', e => {
  const t = e.target.closest('[data-cx]'); if (!t || t.disabled || t.type === 'color') return; const a = t.dataset.cx; ctx3.hidden = true;
  const keys = [...sel];
  if (a === 'zoom') fitSel(); else if (a === 'hide') $('hide').click(); else if (a === 'iso') $('iso').click();
  else if (a === 'trn') { fadeKeys = new Set([...meshByKey.keys()].filter(k => !sel.has(k))); scheduleLooks(); toast('Others faded for now — right-click › Unhide all to undo'); }
  else if (a.startsWith('same:')) { const P = parseKey(keys[0]), e2 = buildIndex(P.L).get(P.id), f = a.slice(5); findSimilar(f, e2[f]); }
  else if (a.startsWith('tr:')) setOverride(keys, {o:1 - +a.slice(3)/100});
  else if (a === 'ovclr') setOverride(keys, null);
  else if (a === 'cmt') $('cmt').click(); else if (a === 'move') { if ($('mvpanel').hidden) $('mv').click(); }
  else if (a === 'props') zShow('props');
  else if (a === 'newset') { zShow('selection'); setTimeout(() => $('zsname')?.focus(), 50); }
  else if (a.startsWith('addset:')) { const st = sets.find(x => x.id === a.slice(7)); if (st) updSet(st, {items:mergeItems(st.items, selItems(sel))}, 'Added to “' + st.name + '”'); }
  else if (a === 'secface' && ctxHit?.face) { const h = ctxHit, fn = h.face.normal.clone().transformDirection(h.object.matrixWorld); const n = fn.dot(camera.getWorldDirection(new THREE.Vector3())) > 0 ? fn : fn.negate(); addSection('face', n.toArray(), n.dot(h.point) - 0.001); toast('Section placed on the face'); }
  else if (a === 'secbox') { if (sections.some(s => s.box)) $('sx-box').click(); addSectionBox(); }
  else if (a === 'mshort') { const k = keys[0]; setMeasure('short'); mShortA = k; toast('Now click the second element'); }
  else if (a === 'vol') $('ms-vol').click();
  else if (a === 'guid') { const g = keys.map(k => { const P = parseKey(k); return P.L ? val(lineOf(P.L, P.id).GlobalId) : ''; }).filter(Boolean).join('\n'); navigator.clipboard?.writeText(g).then(() => toast('Copied ' + keys.length + ' GUID' + (keys.length > 1 ? 's' : '')), () => toast(g.slice(0, 200))); }
  else if (a === 'unhide') { $('reset').click(); if (fadeKeys) { fadeKeys = null; scheduleLooks(); } }
  else if (a === 'fit') fitAll(); else if (a === 'clear') setSel([]);
});
ctx3.addEventListener('change', e => { if (e.target.dataset.cx === 'col') { ovCol = e.target.value; store.set('ovCol', ovCol); setOverride([...sel], {c:ovCol}); ctx3.hidden = true; } });
addEventListener('pointerdown', e => { if (!ctx3.hidden && !ctx3.contains(e.target)) ctx3.hidden = true; }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !ctx3.hidden) { ctx3.hidden = true; e.stopImmediatePropagation(); } }, true);


