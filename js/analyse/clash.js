'use strict';
/* analyse/clash.js: clash detection: triangle tests, trades, clash list, show / comment a clash */

/* ---------- clash detection between models or groups ---------- */
let clash, clashRes, clashJob;

function wire_analyse_clash() {
  clash = store.get('clash', {a:'', b:'', kind:'hard', tol:'10', gap:'50'});
  clashRes = null;
  clashJob = null;
}

const mmToM = (v, d) => { const x = parseFloat(v); return isFinite(x) && x >= 0 ? x / 1000 : d; };

const scopeOk = sc => sc === 'sel' || sc === 'vis' || sc === 'find' || (sc.startsWith('m:') && views.some(v => v.k === +sc.slice(2))) || (sc.startsWith('s:') && sets.some(s => s.id === sc.slice(2)));

const nmOf = k => { const {L, id} = parseKey(k); return L ? nameOf(L, id) : '?'; };

const clashWord = x => x.kind === 'inside' ? 'one is inside the other' : x.kind === 'hard' ? 'intersects' : 'gap ' + fmtLen(x.d);

/* triangles of a mesh in true world position (temporary moves and explode ignored) */
function worldTris(m, cache) {
  let t = cache.get(m); if (t) return t;
  const p = m.geometry.attributes.position.array, ix = m.geometry.index.array, M = m.parent.matrixWorld, v = new THREE.Vector3(), w = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { v.fromArray(p, i).applyMatrix4(M); w[i] = v.x; w[i+1] = v.y; w[i+2] = v.z; }
  t = {p:w, ix, box:m.geometry.boundingBox.clone().applyMatrix4(M)}; cache.set(m, t); return t;
}

/* tolerance-aware triangle–triangle intersection: each triangle must cross the other's plane by more than tol on both sides */
const _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3(), _D = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();

function triSide(P, a, b, c, n, tol, out) {
  const d0 = n.x*(P[a]-out.ox) + n.y*(P[a+1]-out.oy) + n.z*(P[a+2]-out.oz), d1 = n.x*(P[b]-out.ox) + n.y*(P[b+1]-out.oy) + n.z*(P[b+2]-out.oz), d2 = n.x*(P[c]-out.ox) + n.y*(P[c+1]-out.oy) + n.z*(P[c+2]-out.oz);
  out.d0 = d0; out.d1 = d1; out.d2 = d2;
  return Math.max(d0, d1, d2) > tol && Math.min(d0, d1, d2) < -tol;
}

function triInterval(P, ids, d, D) {
  let lo = Infinity, hi = -Infinity; const pr = ids.map(i => D.x*P[i] + D.y*P[i+1] + D.z*P[i+2]);
  for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-12) { lo = Math.min(lo, pr[i]); hi = Math.max(hi, pr[i]); } for (let j = i+1; j < 3; j++) if (d[i]*d[j] < 0) { const t = pr[i] + (pr[j]-pr[i]) * d[i] / (d[i]-d[j]); lo = Math.min(lo, t); hi = Math.max(hi, t); } }
  return [lo, hi];
}

function trisCross(P, a, Q, b, tol) {
  const a0 = a[0], a1 = a[1], a2 = a[2], b0 = b[0], b1 = b[1], b2 = b[2];
  _e1.set(P[a1]-P[a0], P[a1+1]-P[a0+1], P[a1+2]-P[a0+2]); _e2.set(P[a2]-P[a0], P[a2+1]-P[a0+1], P[a2+2]-P[a0+2]); _n1.crossVectors(_e1, _e2); let l = _n1.length(); if (l < 1e-14) return false; _n1.multiplyScalar(1/l);
  const s = {ox:P[a0], oy:P[a0+1], oz:P[a0+2]}; if (!triSide(Q, b0, b1, b2, _n1, tol, s)) return false; const dB = [s.d0, s.d1, s.d2];
  _e1.set(Q[b1]-Q[b0], Q[b1+1]-Q[b0+1], Q[b1+2]-Q[b0+2]); _e2.set(Q[b2]-Q[b0], Q[b2+1]-Q[b0+1], Q[b2+2]-Q[b0+2]); _n2.crossVectors(_e1, _e2); l = _n2.length(); if (l < 1e-14) return false; _n2.multiplyScalar(1/l);
  const t = {ox:Q[b0], oy:Q[b0+1], oz:Q[b0+2]}; if (!triSide(P, a0, a1, a2, _n2, tol, t)) return false; const dA = [t.d0, t.d1, t.d2];
  _D.crossVectors(_n1, _n2); if (_D.lengthSq() < 1e-16) return false;
  const [l1, h1] = triInterval(P, a, dA, _D), [l2, h2] = triInterval(Q, b, dB, _D);
  return Math.min(h1, h2) - Math.max(l1, l2) > 1e-9;
}

const triIn = (T, box) => { const out = []; const P = T.p, ix = T.ix; for (let i = 0; i < ix.length; i += 3) { const a = ix[i]*3, b = ix[i+1]*3, c = ix[i+2]*3;
  if (Math.max(P[a], P[b], P[c]) < box.min.x || Math.min(P[a], P[b], P[c]) > box.max.x || Math.max(P[a+1], P[b+1], P[c+1]) < box.min.y || Math.min(P[a+1], P[b+1], P[c+1]) > box.max.y || Math.max(P[a+2], P[b+2], P[c+2]) < box.min.z || Math.min(P[a+2], P[b+2], P[c+2]) > box.max.z) continue; out.push([a, b, c]); } return out; };

/* point inside a closed mesh: count crossings of a ray along +x */
function pointInside(x, y, z, T) {
  const P = T.p, ix = T.ix; let n = 0;
  if (x > T.box.max.x || x < T.box.min.x || y < T.box.min.y || y > T.box.max.y || z < T.box.min.z || z > T.box.max.z) return false;
  const yy = y + 1.37e-7, zz = z + 2.11e-7;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i]*3, b = ix[i+1]*3, c = ix[i+2]*3, ay = P[a+1]-yy, az = P[a+2]-zz, by = P[b+1]-yy, bz = P[b+2]-zz, cy = P[c+1]-yy, cz = P[c+2]-zz;
    const w0 = by*cz - bz*cy, w1 = cy*az - cz*ay, w2 = ay*bz - az*by;
    if (!((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue; const s = w0 + w1 + w2; if (!s) continue;
    if ((w0*P[a] + w1*P[b] + w2*P[c]) / s > x) n++;
  }
  return n % 2 === 1;
}

const TRI = new THREE.Triangle(), _q = new THREE.Vector3(), _cp = new THREE.Vector3();

/* shortest distance between segments p1-q1 and p2-q2 (flat arrays P, Q, start indexes) */
function segDist(P, i1, j1, Q, i2, j2) {
  const d1x = P[j1]-P[i1], d1y = P[j1+1]-P[i1+1], d1z = P[j1+2]-P[i1+2], d2x = Q[j2]-Q[i2], d2y = Q[j2+1]-Q[i2+1], d2z = Q[j2+2]-Q[i2+2], rx = P[i1]-Q[i2], ry = P[i1+1]-Q[i2+1], rz = P[i1+2]-Q[i2+2];
  const a = d1x*d1x + d1y*d1y + d1z*d1z, e = d2x*d2x + d2y*d2y + d2z*d2z, f = d2x*rx + d2y*ry + d2z*rz; let s, t;
  if (a < 1e-18 && e < 1e-18) { s = t = 0; }
  else if (a < 1e-18) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else { const c = d1x*rx + d1y*ry + d1z*rz;
    if (e < 1e-18) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else { const b = d1x*d2x + d1y*d2y + d1z*d2z, den = a*e - b*b; s = den > 1e-18 ? Math.min(1, Math.max(0, (b*f - c*e) / den)) : 0; t = (b*s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); } } }
  const x = rx + d1x*s - d2x*t, y = ry + d1y*s - d2y*t, z = rz + d1z*s - d2z*t; return Math.sqrt(x*x + y*y + z*z);
}

function minGap(TA, TB, box, cap) { // smallest distance inside the shared box: vertex to triangle both ways, then edge to edge (faces that only touch along an edge)
  let best = Infinity, work = 0, capped = false;
  const run = (S, T) => { const tri = triIn(T, box), P = S.p, Q = T.p;
    for (let i = 0; i < P.length; i += 3) { if (P[i] < box.min.x || P[i] > box.max.x || P[i+1] < box.min.y || P[i+1] > box.max.y || P[i+2] < box.min.z || P[i+2] > box.max.z) continue; _q.set(P[i], P[i+1], P[i+2]);
      for (const [a, b, c] of tri) { if (++work > cap) { capped = true; return; } TRI.a.set(Q[a], Q[a+1], Q[a+2]); TRI.b.set(Q[b], Q[b+1], Q[b+2]); TRI.c.set(Q[c], Q[c+1], Q[c+2]); TRI.closestPointToPoint(_q, _cp); const d = _cp.distanceTo(_q); if (d < best) best = d; } } };
  run(TA, TB); run(TB, TA);
  if (!capped && best > 0) { const ta = triIn(TA, box), tb = triIn(TB, box);
    edges: for (const ea of ta) for (let u = 0; u < 3; u++) for (const eb of tb) for (let w = 0; w < 3; w++) { if (++work > cap) { capped = true; break edges; } const d = segDist(TA.p, ea[u], ea[(u+1)%3], TB.p, eb[w], eb[(w+1)%3]); if (d < best) { best = d; if (d === 0) break edges; } } }
  return {d:best, capped};
}

function clashPair(TA, TB, kind, tol, gap, cap) {
  const box = TA.box.clone().expandByScalar(kind === 'clear' ? gap : 0).intersect(TB.box.clone().expandByScalar(kind === 'clear' ? gap : 0)); if (box.isEmpty()) return null;
  const ta = triIn(TA, box), tb = triIn(TB, box); let capped = false;
  if (ta.length && tb.length) {
    const tol2 = kind === 'hard' ? tol : 0; let work = 0;
    outer: for (const a of ta) for (const b of tb) { if (++work > cap) { capped = true; break outer; } if (trisCross(TA.p, a, TB.p, b, tol2)) return {kind:'hard', d:0, capped}; }
  }
  const inA = TB.box.containsBox(TA.box) && pointInside(TA.p[0], TA.p[1], TA.p[2], TB), inB = !inA && TA.box.containsBox(TB.box) && pointInside(TB.p[0], TB.p[1], TB.p[2], TA);
  if (inA || inB) return {kind:'inside', d:0, capped};
  if (kind === 'hard') { /* faces that only meet along shared edges (e.g. two elements of equal height overlapping): test points inside the overlap */
    const ov = TA.box.clone().intersect(TB.box), sz = ov.getSize(new THREE.Vector3());
    if (!ov.isEmpty() && sz.x > tol && sz.y > tol && sz.z > tol) {
      for (const f of [[.5,.5,.5],[.25,.25,.25],[.75,.25,.25],[.25,.75,.25],[.75,.75,.25],[.25,.25,.75],[.75,.25,.75],[.25,.75,.75],[.75,.75,.75]]) {
        const x = ov.min.x + sz.x*f[0], y = ov.min.y + sz.y*f[1], z = ov.min.z + sz.z*f[2];
        if (pointInside(x, y, z, TA) && pointInside(x, y, z, TB)) return {kind:'hard', d:0, capped};
      }
    }
  }
  if (kind === 'clear') { const g = minGap(TA, TB, box, cap); if (g.d < gap) return {kind:'clear', d:g.d, capped:capped || g.capped}; }
  return capped ? {none:true, capped} : null;
}

async function clashComment(i) {
  const x = clashRes.rows[i]; if (!x || !ensureDb()) return; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) return toast('Those items are no longer loaded');
  const LA = A.userData.L, LB = B.userData.L, L = LA.doc.id ? LA : LB.doc.id ? LB : null; if (!L) return toast('Comments need a model saved in the library');
  showClash(x); await sleep(450);
  let images = []; try { const b = await captureCanvas('image/jpeg', 0.9); if (b && assets) { const a = await assets.upload(b); images = [{assetId:a.id, name:'clash.jpg'}]; } } catch {}
  const ra = elRec(LA, A.userData.id), rb = elRec(LB, B.userData.id), els = [ra, rb].filter((e, k) => (k ? LB : LA) === L);
  const text = 'Clash (' + clashWord(x) + '): ' + (ra.name || ra.cls) + ' [' + ra.cls + ', ' + (LA.doc.name || '') + ' V' + LA.n + ', GUID ' + ra.guid + '] × ' + (rb.name || rb.cls) + ' [' + rb.cls + ', ' + (LB.doc.name || '') + ' V' + LB.n + ', GUID ' + rb.guid + ']. Please resolve.';
  const n = Math.max(nextN(L.doc.id), L === active ? comments.reduce((m, c) => Math.max(m, c.n || 0), 0) + 1 : 0);
  try {
    await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver?.fileName || '', n, text, status:'open', images, elements:els, elementCount:els.length,
      camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, clash:{kind:x.kind, gapMm:+(x.d*1000).toFixed(1), a:{model:LA.doc.id || '', guid:ra.guid}, b:{model:LB.doc.id || '', guid:rb.guid}}, createdAt:nowISO()});
    x.cmt = n; toast('Saved as comment #' + n + ' on ' + (L.doc.name || 'the model')); renderMore();
  } catch (err) { toast('Could not save: ' + err.message); }
}

const R3TRADE = [[/struct|\bstr\b|_st_|steel|concrete|rebar|precast/i, 'Structure'], [/arch|\bar\b|_ar_|interior|facade|façade/i, 'Architecture'], [/mech|hvac|\bme\b|_me_|duct|ventil/i, 'Mechanical'], [/plumb|drain|sanit|\bpl\b|_pl_|water|pipe/i, 'Plumbing'], [/elec|\bel\b|_el_|power|light|cable/i, 'Electrical'], [/fire|sprink|\bfp\b|_fp_/i, 'Fire protection'], [/civil|site|landsc/i, 'Civil']];

const R3TRADECLS = [[/^Ifc(Beam|Column|Slab|Footing|Pile|Member|Plate|ReinforcingBar|ReinforcingMesh|Tendon|StructuralCurveMember)/, 'Structure'], [/^Ifc(Wall|Door|Window|Roof|Stair|Ramp|Railing|Covering|CurtainWall|Furnishing|Furniture|Space|Chimney|ShadingDevice)/, 'Architecture'], [/^Ifc(Duct|AirTerminal|Fan|UnitaryEquipment|Damper|Coil|Boiler|Chiller|AirToAir)/, 'Mechanical'], [/^Ifc(Pipe|SanitaryTerminal|Valve|Pump|Tank|WasteTerminal|FlowMeter)/, 'Plumbing'], [/^Ifc(Cable|Light|Lamp|Electric|Outlet|SwitchingDevice|Junction|ProtectiveDevice|Transformer)/, 'Electrical'], [/^Ifc(FireSuppression|Alarm|Sensor)/, 'Fire protection']];

function r3Trade(k) {
  const m = meshByKey.get(k); if (!m) return 'Other'; const nm = m.userData.L.doc.name || '';
  for (const [re, t] of R3TRADE) if (re.test(nm)) return t;
  for (const [re, t] of R3TRADECLS) if (re.test(m.userData.cls || '')) return t;
  return 'Other';
}

const r3PairKey = () => scopeName(clash.a) + ' | ' + scopeName(clash.b);

const r3GuidOf = k => { const {L, id} = parseKey(k); return L ? (L.doc.id || L.doc.name || '') + ':' + val(lineOf(L, id).GlobalId) : k; };

const r3ClashId = x => { const a = r3GuidOf(x.a), b = r3GuidOf(x.b); return a < b ? a + '|' + b : b + '|' + a; };

function showClash(x) {
  if (!x) return; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) return toast('Those items are no longer loaded');
  r3Over.clear(); r3Over.set(x.a, matA); r3Over.set(x.b, matB); r3OverWhy = 'clash';
  r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set([x.a, x.b]); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel([x.a, x.b]); applyVis();
  if (R3.ck.box) addSectionBox();
  fitBox(boxOf([x.a, x.b]));
}

function r3ShowAllClashes() {
  if (!clashRes?.rows.length) return; r3Over.clear(); r3OverWhy = 'clash';
  for (const x of clashRes.rows) { if (meshByKey.has(x.a)) r3Over.set(x.a, matA); if (meshByKey.has(x.b)) r3Over.set(x.b, matB); }
  const ks = [...r3Over.keys()]; r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set(ks); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel([]); applyVis(); fitBox(boxOf(ks));
}

async function runClash() {
  const pk = r3PairKey(); const per = r3Get('ckpair', {}); per[pk] = {kind:clash.kind, tol:clash.tol, gap:clash.gap}; r3Put('ckpair', per);
  const A = scopeKeys(clash.a), B = scopeKeys(clash.b); if (!A.length || !B.length) return toast('Group ' + (!A.length ? 'A' : 'B') + ' has no items');
  const tol = mmToM(clash.tol, 0.01), gap = mmToM(clash.gap, 0.05), kind = clash.kind, pad = kind === 'clear' ? gap : 0, cache = new Map();
  const bx = k => { const m = meshByKey.get(k); return m.geometry.boundingBox.clone().applyMatrix4(m.parent.matrixWorld).expandByScalar(pad/2); };
  const la = A.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x), lb = B.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x);
  const pairs = [], seen = new Set(); let j0 = 0;
  for (const a of la) { while (j0 < lb.length && lb[j0].b.max.x < a.b.min.x - 50) j0++;
    for (let j = j0; j < lb.length && lb[j].b.min.x <= a.b.max.x; j++) { const b = lb[j]; if (b.b.max.x < a.b.min.x || a.k === b.k || !a.b.intersectsBox(b.b)) continue; const id = a.k < b.k ? a.k + '|' + b.k : b.k + '|' + a.k; if (seen.has(id)) continue; seen.add(id); pairs.push([a.k, b.k]); } }
  clashJob = {stop:false, msg:'Testing ' + pairs.length + ' close pairs…'}; clashRes = null; renderMore();
  const rows = []; let capped = false, t0 = performance.now();
  for (let i = 0; i < pairs.length; i++) {
    if (clashJob.stop) break;
    const [ka, kb] = pairs[i], r = clashPair(worldTris(meshByKey.get(ka), cache), worldTris(meshByKey.get(kb), cache), kind, tol, gap, 2e6);
    if (r?.capped) capped = true; if (r && !r.none) rows.push({a:ka, b:kb, kind:r.kind, d:r.d});
    if (performance.now() - t0 > 30) { clashJob.msg = 'Tested ' + (i+1) + ' of ' + pairs.length + ' close pairs · ' + rows.length + ' found'; const pg = $('ckprog'); if (pg) pg.textContent = clashJob.msg; await sleep(0); t0 = performance.now(); }
  }
  const stopped = clashJob.stop; clashJob = null;
  clashRes = {rows, capped, stopped, an:scopeName(clash.a), bn:scopeName(clash.b), kind, at:nowISO()};
  toast((stopped ? 'Stopped · ' : '') + rows.length + ' clash' + (rows.length === 1 ? '' : 'es') + ' found');
  const runKey = pk + ' | ' + clashRes.kind, runs = r3Get('ckruns', {}), prev = new Set(runs[runKey]?.ids || []), now = new Set();
  for (const x of clashRes.rows) { const id = r3ClashId(x); now.add(id); x.st = prev.has(id) ? 'open' : 'new'; }
  clashRes.hadPrev = !!runs[runKey];
  /* a stopped run did not test every pair, so it neither counts clashes as resolved nor replaces the last full run */
  if (!stopped) { clashRes.resolved = [...prev].filter(id => !now.has(id)).length; runs[runKey] = {ids:[...now].slice(0, 20000), at:nowISO()}; const ks = Object.keys(runs); if (ks.length > 40) delete runs[ks[0]]; r3Put('ckruns', runs); }
  renderMore();
}

function clashHtml() {
  const vs = views.filter(v => v.role === 'view');
  if (!clash.a || !scopeOk(clash.a)) clash.a = vs[0] ? 'm:' + vs[0].k : 'vis';
  if (!clash.b || !scopeOk(clash.b)) clash.b = vs[1] ? 'm:' + vs[1].k : clash.a;
  let h = '<h3>Clash detection</h3><p class="mute" style="margin:0 0 6px">Tolerance and test type are remembered for each pair of groups.</p><p class="mute" style="margin:0 0 6px">Load two or more models together (a coordination model), or pick groups below. Items in both groups are not tested against themselves.</p>' +
    '<div class="row"><span class="mute" style="width:20px">A</span><select id="cka" style="flex:1">' + scopeOptions(clash.a) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute" style="width:20px">B</span><select id="ckb" style="flex:1">' + scopeOptions(clash.b) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="ckk" style="flex:1"><option value="hard"' + (clash.kind === 'hard' ? ' selected' : '') + '>Hard: solids cut into each other</option><option value="clear"' + (clash.kind === 'clear' ? ' selected' : '') + '>Clearance: closer than a gap</option></select></div>' +
    '<div class="row" style="margin-top:4px">' + (clash.kind === 'hard' ? '<span class="mute">Ignore overlaps up to (mm)</span><input id="cktol" inputmode="decimal" value="' + esc(clash.tol) + '" style="flex:0 1 80px">' : '<span class="mute">Report items closer than (mm)</span><input id="ckgap" inputmode="decimal" value="' + esc(clash.gap) + '" style="flex:0 1 80px">') + '</div>' +
    '<div class="row" style="margin-top:6px">' + (clashJob ? '<button id="ckstop" class="danger">Stop</button><span class="mute" id="ckprog">' + esc(clashJob.msg || 'Working…') + '</span>' : '<button id="ckgo" class="on">Run clash test</button>') + '</div>';
  const r = clashRes;
  if (!r || clashJob) return h;
  const st = {new:0, open:0}; for (const x of r.rows) if (x.st) st[x.st]++;
  h += '<p class="mute">' + r.rows.length + ' clash' + (r.rows.length === 1 ? '' : 'es') + ' between ' + esc(r.an) + ' and ' + esc(r.bn) + (r.capped ? ' (very dense items were sampled, so a few may be missed)' : '') + '.' +
    (r.stopped ? ' Stopped before every pair was tested.' : '') + (r.hadPrev ? ' Since the last run: ' + st.new + ' new, ' + st.open + ' still open' + (r.stopped ? '' : ', ' + (r.resolved || 0) + ' resolved') + '.' : '') + '</p>';
  if (!r.rows.length) return h;
  const o = (v, l, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>';
  h += '<div class="r3row"><span class="mute">Show clash</span><select id="r3ckmode">' + o('ghost', 'Grey out the rest', R3.ck.mode) + o('iso', 'Isolate the two items', R3.ck.mode) + o('normal', 'Keep the rest as is', R3.ck.mode) + '</select></div>' +
    '<label class="chk"><input type="checkbox" id="r3ckbox"' + (R3.ck.box ? ' checked' : '') + '> Put a section box around each clash</label>' +
    '<p class="mute" style="margin:2px 0"><span style="color:#e11d48;font-weight:600">A in red</span>, <span style="color:#16a34a;font-weight:600">B in green</span>. The colours stay on in every view, plan or section until you clear them.</p>' +
    '<div class="r3row"><button id="r3ckall">Show all clashes</button><button data-r3clr>Clear colours</button><span class="mute">Group by</span><select id="r3ckgrp" style="flex:0 1 150px">' + o('none', 'No grouping', R3.ck.group) + o('level', 'Level', R3.ck.group) + o('elem', 'Element in A', R3.ck.group) + o('cls', 'Class pair', R3.ck.group) + o('trade', 'Trade pair', R3.ck.group) + o('status', 'Status', R3.ck.group) + '</select></div>' +
    '<div class="r3row"><button id="ckall">Select all</button><button id="ckcsv">Export CSV</button><button id="r3ckiss"' + (r.rows.some(x => !x.cmt) ? '' : ' disabled') + ' title="Saves each clash as an open issue with a picture">' + (R3.ckIssSure ? 'Press again to save ' + Math.min(100, r.rows.filter(x => !x.cmt).length) + ' issues' : 'Save all as issues') + '</button></div>';
  const keyOfRow = x => { const g = R3.ck.group; if (g === 'level') return entryOf(x.a).Storey || entryOf(x.b).Storey || '(no level)'; if (g === 'elem') return nmOf(x.a); if (g === 'cls') return (meshByKey.get(x.a)?.userData.cls || '?') + ' × ' + (meshByKey.get(x.b)?.userData.cls || '?'); if (g === 'trade') return r3Trade(x.a) + ' × ' + r3Trade(x.b); if (g === 'status') return x.st === 'new' ? 'New' : x.st === 'open' ? 'Still open' : '—'; return ''; };
  const row = (x, i) => { const A = meshByKey.get(x.a), B = meshByKey.get(x.b);
    return '<div class="drow' + (x.cmt ? ' done' : '') + '"><span class="no">' + (i + 1) + '</span><button class="op" data-ckgo="' + i + '"><b><span style="color:#e11d48">' + esc(nmOf(x.a)) + '</span> × <span style="color:#16a34a">' + esc(nmOf(x.b)) + '</span>' + (x.st && r.hadPrev ? '<span class="r3b ' + x.st + '">' + (x.st === 'new' ? 'new' : 'open') + '</span>' : '') + '</b><span>' + esc((A?.userData.cls || '') + ' × ' + (B?.userData.cls || '') + ' · ' + clashWord(x)) + '</span></button><button class="ic" data-ckc="' + i + '" title="Save this clash as an issue (an open comment with a picture)"' + (x.cmt ? ' disabled' : '') + '>' + (x.cmt ? '#' + x.cmt : 'Issue') + '</button></div>'; };
  const idx = r.rows.map((x, i) => [x, i]).slice(0, 300);
  if (R3.ck.group === 'none') h += idx.map(([x, i]) => row(x, i)).join('');
  else { const by = new Map(); for (const [x, i] of idx) { const k = keyOfRow(x); (by.get(k) || by.set(k, []).get(k)).push([x, i]); }
    h += [...by].sort((a, b) => b[1].length - a[1].length).map(([k, xs]) => '<details class="r3g"' + (by.size <= 4 ? ' open' : '') + '><summary>' + esc(k) + ' · ' + xs.length + '</summary>' + xs.map(([x, i]) => row(x, i)).join('') + '</details>').join(''); }
  if (r.rows.length > 300) h += '<p class="mute">First 300 listed; the CSV has all.</p>';
  return h;
}

function wire_analyse_clash_3() {
  $('p-more').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'r3ckall') r3ShowAllClashes();
    else if (t.id === 'r3ckiss' && clashRes) {
      if (!R3.ckIssSure) { R3.ckIssSure = true; renderMore(); setTimeout(() => { if (R3.ckIssSure) { R3.ckIssSure = false; r3Rerender('clash'); } }, 6000); return; }
      R3.ckIssSure = false; const todo = clashRes.rows.map((x, i) => [x, i]).filter(([x]) => !x.cmt).slice(0, 100); let n = 0;
      for (const [, i] of todo) { if (!clashRes) break; await clashComment(i); n++; if (n % 5 === 0) toast('Saved ' + n + ' of ' + todo.length + ' issues…'); }
      toast(n + ' issue' + (n === 1 ? '' : 's') + ' saved'); renderMore();
    }
  });
}
