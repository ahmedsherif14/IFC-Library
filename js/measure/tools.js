'use strict';
/* measure/tools.js: measuring tools: shortest, point, elevation, polyline, area, radius, volume */

/* ================= measuring: shortest distance, point, elevation, polyline, area, face area, radius, volume ================= */
const MX = ['short', 'pt', 'elev', 'poly', 'area', 'farea', 'rad'];

function wire_measure_tools() {
  Object.assign(MNAME, {short:'Shortest', pt:'Point', elev:'Elevation', poly:'Polyline', area:'Area', farea:'Face area', rad:'Radius', vol:'Volume'});
}

const areaU = () => units === 'mm' || units === 'm' ? ['m²', 1] : units === 'in' ? ['in²', 1/0.0254**2] : ['ft²', 1/0.3048**2];

const volU = () => units === 'mm' || units === 'm' ? ['m³', 1] : units === 'in' ? ['in³', 1/0.0254**3] : ['ft³', 1/0.3048**3];

const fmtArea = a => { const [u, k] = areaU(); return (a*k).toFixed(prec() === 'exact' ? 4 : 2) + ' ' + u; };

const fmtVol = v => { const [u, k] = volU(); return (v*k).toFixed(prec() === 'exact' ? 4 : 3) + ' ' + u; };

function fileXYZ(p) {
  if (axProj()) { const O = fileToWorld(orgOf() || [0, 0, 0]); return frameIFC(p.clone().sub(O)); }
  const L = active || views.find(v => v.role === 'view'); const M = anchor ? anchor.clone().multiply(xfMatrix(L?.doc)).invert() : new THREE.Matrix4(); const q = p.clone().applyMatrix4(M); return [q.x, -q.z, q.y];
}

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

function upLabel(text, light, at, bg) { const L = labelSprite(text, light, bg); L.center.set(0, -0.35); L.position.copy(at); return L; }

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
  faceArea.last = {T, seen}; return A;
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

const MHINT = {short:'Shortest distance between two elements: click one element, then the other (they light up). Or select two elements first and click Shortest.', pt:'Point: click anywhere on the model to read its X, Y, Z.', elev:'Elevation: click a point to read its height (file Z).', poly:'Polyline: click points; double-click or Enter to finish.', area:'Area: click the corners; double-click, Enter or click the first point to close.', farea:'Face area: hover a flat face (it lights up), click it. If the element has an IFC area in the file, it shows next to the result as (IFC …).', rad:'Radius: click a pipe or round element, or click 3 points on a round edge.'};

function wire_measure_tools_2() {
  { const ms = $('ms-axes') || $('ms-angle'); const ico = {short:'<path d="M4 6h6v12H4zM14 6h6v12h-6z"/><path d="M10 12h4" stroke-dasharray="2 1"/>', pt:'<circle cx="12" cy="12" r="2"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>', elev:'<path d="M4 20h16M12 4v12M8 8l4-4 4 4"/>', poly:'<path d="M3 18l5-9 5 6 4-9 4 5"/>', area:'<path d="M4 18l3-12 10 2 3 10z"/>', farea:'<path d="M4 7l8-4 8 4-8 4z"/><path d="M4 7v10l8 4V11" opacity=".5"/>', rad:'<circle cx="12" cy="12" r="8"/><path d="M12 12l6-5"/>', vol:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'};
    const nm = {short:'Shortest', pt:'Point', elev:'Elevation', poly:'Polyline', area:'Area', farea:'Face area', rad:'Radius', vol:'Volume'};
    ms.insertAdjacentHTML('beforebegin', Object.keys(ico).map(k => '<button id="ms-' + k + '" class="tb" title="' + esc(k === 'vol' ? 'Volume of the selected elements' : MHINT[k]) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ico[k] + '</svg><span>' + nm[k] + '</span></button>').join(''));
    for (const k of MX) $('ms-' + k).onclick = () => setMeasure(measureMode === k ? null : k);
    $('ms-vol').onclick = () => { const ks = [...sel].filter(k => meshByKey.get(k)?.visible); if (!ks.length) return toast('Select the elements to measure first'); let v = 0; const bx = new THREE.Box3();
      for (const k of ks) { const m = meshByKey.get(k), T = triWorld(m); let s = 0; for (let i = 0; i < T.length; i += 9) s += (T[i]*(T[i+4]*T[i+8] - T[i+5]*T[i+7]) - T[i+1]*(T[i+3]*T[i+8] - T[i+5]*T[i+6]) + T[i+2]*(T[i+3]*T[i+7] - T[i+4]*T[i+6]))/6; v += Math.abs(s); bx.union(m.userData.wb); }
      addMarkup({type:'vol', pts:[bx.getCenter(new THREE.Vector3()).toArray()], n:+v.toFixed(9), ...(ks.length === 1 ? mkIfcQ(ks[0], 'vol') : {})}); toast('Volume of ' + ks.length + ' item' + (ks.length === 1 ? '' : 's') + ': ' + fmtVol(v)); };
  }
  cv.addEventListener('dblclick', e => { if (measureMode === 'poly' || measureMode === 'area') { e.stopImmediatePropagation(); mxFinish(); } else if (measureMode) e.stopImmediatePropagation(); }, true);
  addEventListener('keydown', e => { if (e.key === 'Enter' && (measureMode === 'poly' || measureMode === 'area') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); mxFinish(); } });
}

function mxFinish() {
  if (measureMode === 'poly' && mPts.length >= 2) addMarkup({type:'poly', pts:mPts.map(v => v.toArray())});
  else if (measureMode === 'area' && mPts.length >= 3) addMarkup({type:'area', pts:mPts.map(v => v.toArray())});
  else return false;
  mPts = []; updatePreview(null); return true;
}

