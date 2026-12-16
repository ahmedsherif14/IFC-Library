/* analyse/clash-worker.js: clash tests away from the page, with a bounding volume tree (BVH) per item so dense items are tested in full.
   A module file, NOT in loader.js PARTS. It runs two ways (same pattern as model/geo-worker.js and pc-worker.js):
   - as a Web Worker (clash.js starts it): message {meshes:[{p Float32Array (world xyz), ix Uint32Array}], pairs Int32Array [a0,b0,a1,b1…],
     kind 'hard'|'clear'|'dup', tol, gap (metres)} → {type:'prog', done, total, hits:[[pair index, kind, d]…]} … then {type:'done', done, total, hits, capped};
   - imported on the page when a worker cannot start: clash.js calls runClashPairs(msg, onProg, stopped).
   Results: kind 'hard' (solids cut into each other), 'inside' (one inside the other), 'clear' (closer than the gap, d = distance),
   and for kind 'dup': 'dup' (the same shape in the same place within tol, d = largest deviation) or 'dupPos' (same place, different shape, d = centre offset). */

const LEAF = 6, WORK_CAP = 4e7;

/* ---------- BVH over one item's triangles ---------- */
function buildBvh(p, ix) {
  const n = ix.length / 3, bb = new Float32Array(n * 6), cen = new Float32Array(n * 3), order = new Uint32Array(n);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let t = 0; t < n; t++) {
    const a = ix[t*3]*3, b = ix[t*3+1]*3, c = ix[t*3+2]*3; order[t] = t;
    for (let k = 0; k < 3; k++) { const lo = Math.min(p[a+k], p[b+k], p[c+k]), hi = Math.max(p[a+k], p[b+k], p[c+k]); bb[t*6+k] = lo; bb[t*6+3+k] = hi; cen[t*3+k] = (lo + hi) / 2; }
    x0 = Math.min(x0, bb[t*6]); y0 = Math.min(y0, bb[t*6+1]); z0 = Math.min(z0, bb[t*6+2]); x1 = Math.max(x1, bb[t*6+3]); y1 = Math.max(y1, bb[t*6+4]); z1 = Math.max(z1, bb[t*6+5]);
  }
  const nodes = []; // {b:[6], l, r, s, e} (s..e = range in order when leaf)
  const make = (s, e) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = s; i < e; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { if (bb[t*6+k] < b[k]) b[k] = bb[t*6+k]; if (bb[t*6+3+k] > b[3+k]) b[3+k] = bb[t*6+3+k]; } }
    const id = nodes.length, nd = {b, l:-1, r:-1, s, e}; nodes.push(nd);
    if (e - s <= LEAF) return id;
    const ax = [0, 1, 2].sort((u, v) => (b[3+v] - b[v]) - (b[3+u] - b[u]))[0], mid = (b[ax] + b[3+ax]) / 2;
    let i = s, j = e - 1; while (i <= j) { if (cen[order[i]*3+ax] < mid) i++; else { const tmp = order[i]; order[i] = order[j]; order[j] = tmp; j--; } }
    if (i === s || i === e) i = (s + e) >> 1;
    nd.l = make(s, i); nd.r = make(i, e); return id;
  };
  if (n) make(0, n);
  return {p, ix, n, nodes, order, box:[x0, y0, z0, x1, y1, z1]};
}

const boxHit = (a, b, pad) => a[0] - pad <= b[3] && a[3] + pad >= b[0] && a[1] - pad <= b[4] && a[4] + pad >= b[1] && a[2] - pad <= b[5] && a[5] + pad >= b[2];
const boxDist = (a, b) => { let s = 0; for (let k = 0; k < 3; k++) { const d = Math.max(0, a[k] - b[3+k], b[k] - a[3+k]); s += d * d; } return Math.sqrt(s); };

/* ---------- triangle maths ---------- */
const V = () => [0, 0, 0];
const sub = (o, a, b) => { o[0] = a[0]-b[0]; o[1] = a[1]-b[1]; o[2] = a[2]-b[2]; return o; };
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (o, a, b) => { const x = a[1]*b[2]-a[2]*b[1], y = a[2]*b[0]-a[0]*b[2], z = a[0]*b[1]-a[1]*b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
const tri = (M, t) => { const a = M.ix[t*3]*3, b = M.ix[t*3+1]*3, c = M.ix[t*3+2]*3, P = M.p; return [[P[a], P[a+1], P[a+2]], [P[b], P[b+1], P[b+2]], [P[c], P[c+1], P[c+2]]]; };

const _e1 = V(), _e2 = V(), _n1 = V(), _n2 = V(), _D = V(), _w = V();
function interval(T, d, D) {
  const pr = T.map(v => dot(D, v)); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-12) { lo = Math.min(lo, pr[i]); hi = Math.max(hi, pr[i]); } for (let j = i+1; j < 3; j++) if (d[i]*d[j] < 0) { const t = pr[i] + (pr[j]-pr[i]) * d[i] / (d[i]-d[j]); lo = Math.min(lo, t); hi = Math.max(hi, t); } }
  return [lo, hi];
}
/* tolerance-aware triangle–triangle intersection: each must cross the other's plane by more than tol on both sides (as the page version) */
function trisCross(A, B, tol) {
  cross(_n1, sub(_e1, A[1], A[0]), sub(_e2, A[2], A[0])); let l = Math.hypot(..._n1); if (l < 1e-14) return false; _n1[0] /= l; _n1[1] /= l; _n1[2] /= l;
  const dB = B.map(v => dot(_n1, sub(_w, v, A[0]))); if (!(Math.max(...dB) > tol && Math.min(...dB) < -tol)) return false;
  cross(_n2, sub(_e1, B[1], B[0]), sub(_e2, B[2], B[0])); l = Math.hypot(..._n2); if (l < 1e-14) return false; _n2[0] /= l; _n2[1] /= l; _n2[2] /= l;
  const dA = A.map(v => dot(_n2, sub(_w, v, B[0]))); if (!(Math.max(...dA) > tol && Math.min(...dA) < -tol)) return false;
  cross(_D, _n1, _n2); if (dot(_D, _D) < 1e-16) return false;
  const [l1, h1] = interval(A, dA, _D), [l2, h2] = interval(B, dB, _D);
  return Math.min(h1, h2) - Math.max(l1, l2) > 1e-9;
}

/* closest distance from point q to triangle abc (Ericson, Real-Time Collision Detection 5.1.5) */
function ptTri(q, a, b, c) {
  const ab = sub(V(), b, a), ac = sub(V(), c, a), ap = sub(V(), q, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  const at = (u, v) => Math.hypot(a[0] + ab[0]*u + ac[0]*v - q[0], a[1] + ab[1]*u + ac[1]*v - q[1], a[2] + ab[2]*u + ac[2]*v - q[2]);
  if (d1 <= 0 && d2 <= 0) return at(0, 0);
  const bp = sub(V(), q, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return at(1, 0);
  const vc = d1*d4 - d3*d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
  const cp = sub(V(), q, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return at(0, 1);
  const vb = d5*d2 - d1*d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
  const va = d3*d6 - d5*d4; if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return at(1 - w, w); }
  const den = 1 / (va + vb + vc); return at(vb * den, vc * den);
}

/* shortest distance between segments p1-q1 and p2-q2 */
function segSeg(p1, q1, p2, q2) {
  const d1 = sub(V(), q1, p1), d2 = sub(V(), q2, p2), r = sub(V(), p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r); let s, t;
  if (a < 1e-18 && e < 1e-18) { s = t = 0; }
  else if (a < 1e-18) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else { const c = dot(d1, r);
    if (e < 1e-18) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else { const b = dot(d1, d2), den = a*e - b*b; s = den > 1e-18 ? Math.min(1, Math.max(0, (b*f - c*e) / den)) : 0; t = (b*s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); } } }
  return Math.hypot(r[0] + d1[0]*s - d2[0]*t, r[1] + d1[1]*s - d2[1]*t, r[2] + d1[2]*s - d2[2]*t);
}

function triTriDist(A, B) {
  let d = Infinity;
  for (const q of A) d = Math.min(d, ptTri(q, B[0], B[1], B[2]));
  for (const q of B) d = Math.min(d, ptTri(q, A[0], A[1], A[2]));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) d = Math.min(d, segSeg(A[i], A[(i+1)%3], B[j], B[(j+1)%3]));
  return d;
}

/* point inside a closed item: count crossings of a ray along +x, walking only the tree nodes the ray passes */
function pointInside(x, y, z, M) {
  const b = M.box; if (x > b[3] || x < b[0] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) return false;
  const yy = y + 1.37e-7, zz = z + 2.11e-7, P = M.p, ix = M.ix; let n = 0; const st = [0];
  while (st.length) { const nd = M.nodes[st.pop()], q = nd.b; if (q[3] < x || q[1] > yy || q[4] < yy || q[2] > zz || q[5] < zz) continue;
    if (nd.l >= 0) { st.push(nd.l, nd.r); continue; }
    for (let i = nd.s; i < nd.e; i++) { const t = M.order[i], a = ix[t*3]*3, bb = ix[t*3+1]*3, c = ix[t*3+2]*3, ay = P[a+1]-yy, az = P[a+2]-zz, by = P[bb+1]-yy, bz = P[bb+2]-zz, cy = P[c+1]-yy, cz = P[c+2]-zz;
      const w0 = by*cz - bz*cy, w1 = cy*az - cz*ay, w2 = ay*bz - az*by;
      if (!((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue; const s = w0 + w1 + w2; if (!s) continue;
      if ((w0*P[a] + w1*P[bb] + w2*P[c]) / s > x) n++; } }
  return n % 2 === 1;
}

/* walk the two trees together over overlapping nodes; leaf(ta, tb) returns true to stop */
function pairWalk(A, B, pad, leaf, cut, work) {
  const st = [0, 0];
  while (st.length) { const j = st.pop(), i = st.pop(), na = A.nodes[i], nb = B.nodes[j];
    if (cut ? cut(na.b, nb.b) : !boxHit(na.b, nb.b, pad)) continue;
    const la = na.l < 0, lb = nb.l < 0;
    if (la && lb) { for (let u = na.s; u < na.e; u++) for (let v = nb.s; v < nb.e; v++) { if (++work.n > WORK_CAP) { work.capped = true; return false; } if (leaf(A.order[u], B.order[v])) return true; } continue; }
    if (lb || (!la && (na.b[3]-na.b[0]) + (na.b[4]-na.b[1]) + (na.b[5]-na.b[2]) > (nb.b[3]-nb.b[0]) + (nb.b[4]-nb.b[1]) + (nb.b[5]-nb.b[2]))) st.push(na.l, j, na.r, j); else st.push(i, nb.l, i, nb.r); }
  return false;
}

function clashPair(A, B, kind, tol, gap, work) {
  if (!A.n || !B.n) return null;
  const pad = kind === 'clear' ? gap : 0; if (!boxHit(A.box, B.box, pad)) return null;
  const tol2 = kind === 'hard' ? tol : 0;
  if (pairWalk(A, B, 0, (ta, tb) => trisCross(tri(A, ta), tri(B, tb), tol2), null, work)) return {kind:'hard', d:0};
  const cont = (o, i) => i[0] >= o[0] && i[1] >= o[1] && i[2] >= o[2] && i[3] <= o[3] && i[4] <= o[4] && i[5] <= o[5];
  const v0 = M => [M.p[M.ix[0]*3], M.p[M.ix[0]*3+1], M.p[M.ix[0]*3+2]];
  if ((cont(B.box, A.box) && pointInside(...v0(A), B)) || (cont(A.box, B.box) && pointInside(...v0(B), A))) return {kind:'inside', d:0};
  if (kind === 'hard') { /* faces that only meet along shared edges (two elements of equal height overlapping): test points inside the overlap */
    const o = [Math.max(A.box[0], B.box[0]), Math.max(A.box[1], B.box[1]), Math.max(A.box[2], B.box[2]), Math.min(A.box[3], B.box[3]), Math.min(A.box[4], B.box[4]), Math.min(A.box[5], B.box[5])], sz = [o[3]-o[0], o[4]-o[1], o[5]-o[2]];
    if (sz[0] > tol && sz[1] > tol && sz[2] > tol) for (const f of [[.5,.5,.5],[.25,.25,.25],[.75,.25,.25],[.25,.75,.25],[.75,.75,.25],[.25,.25,.75],[.75,.25,.75],[.25,.75,.75],[.75,.75,.75]]) {
      const x = o[0] + sz[0]*f[0], y = o[1] + sz[1]*f[1], z = o[2] + sz[2]*f[2]; if (pointInside(x, y, z, A) && pointInside(x, y, z, B)) return {kind:'hard', d:0}; }
    return null;
  }
  let best = Infinity;
  pairWalk(A, B, gap, (ta, tb) => { const d = triTriDist(tri(A, ta), tri(B, tb)); if (d < best) best = d; return best === 0; }, (a, b) => { const d = boxDist(a, b); return d >= gap || d >= best; }, work);
  return best < gap ? {kind:'clear', d:best} : null;
}

/* closest distance from point q to item M's surface, walking its tree (nodes farther than the best so far are skipped) */
function nearest(M, q, best) {
  const st = [0];
  while (st.length) { const nd = M.nodes[st.pop()], b = nd.b; let s = 0; for (let k = 0; k < 3; k++) { const d = Math.max(0, b[k] - q[k], q[k] - b[3+k]); s += d * d; } if (Math.sqrt(s) >= best) continue;
    if (nd.l >= 0) { st.push(nd.l, nd.r); continue; }
    for (let i = nd.s; i < nd.e; i++) { const [a, bb, c] = tri(M, M.order[i]), d = ptTri(q, a, bb, c); if (d < best) best = d; } }
  return best;
}

/* duplicates: same box within tol, then up to 64 vertices of each item must lie on the other's surface within tol */
function dupPair(A, B, tol) {
  if (!A.n || !B.n) return null;
  const ca = k => (A.box[k] + A.box[3+k]) / 2, cb = k => (B.box[k] + B.box[3+k]) / 2, off = Math.hypot(ca(0) - cb(0), ca(1) - cb(1), ca(2) - cb(2));
  if (off > tol) return null;
  let boxSame = true; for (let k = 0; k < 6; k++) if (Math.abs(A.box[k] - B.box[k]) > tol) boxSame = false;
  if (boxSame) { let dev = 0;
    for (const [M, N] of [[A, B], [B, A]]) { const nv = M.p.length / 3, step = Math.max(1, Math.floor(nv / 64));
      for (let v = 0; v < nv && dev <= tol; v += step) dev = Math.max(dev, nearest(N, [M.p[v*3], M.p[v*3+1], M.p[v*3+2]], tol * 1.01 + 1e-9)); }
    if (dev <= tol) return {kind:'dup', d:dev}; }
  return {kind:'dupPos', d:off};
}

/* ---------- run a list of pairs ---------- */
export async function runClashPairs(msg, onProg, stopped) {
  const trees = msg.meshes.map(m => buildBvh(m.p, m.ix)), P = msg.pairs, total = P.length / 2, work = {n:0, capped:false};
  let hits = [], t0 = Date.now();
  for (let i = 0; i < total; i++) {
    if (stopped?.()) break;
    const r = msg.kind === 'dup' ? dupPair(trees[P[i*2]], trees[P[i*2+1]], msg.tol) : clashPair(trees[P[i*2]], trees[P[i*2+1]], msg.kind, msg.tol, msg.gap, work); work.n = 0;
    if (r) hits.push([i, r.kind, r.d]);
    if (Date.now() - t0 > 120) { onProg({type:'prog', done:i + 1, total, hits}); hits = []; t0 = Date.now(); await new Promise(res => setTimeout(res, 0)); }
  }
  return {type:'done', total, hits, capped:work.capped};
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async e => {
    try { const r = await runClashPairs(e.data, m => self.postMessage(m)); self.postMessage(r); }
    catch (err) { self.postMessage({type:'error', message:String(err?.message || err)}); }
  };
}
