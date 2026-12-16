'use strict';
/* analyse/clash.js: clash detection: triangle tests, trades, saved clash tests, groups, per clash status, show / comment a clash */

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

async function clashComment(x) {
  if (!x || !ensureDb()) return; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) return toast('Those items are no longer loaded');
  const LA = A.userData.L, LB = B.userData.L, L = LA.doc.id ? LA : LB.doc.id ? LB : null; if (!L) return toast('Comments need a model saved in the library');
  showClash(x); await sleep(450);
  let images = []; try { const b = await captureCanvas('image/jpeg', 0.9); if (b && assets) { const a = await assets.upload(b); images = [{assetId:a.id, name:'clash.jpg'}]; } } catch {}
  const ra = elRec(LA, A.userData.id), rb = elRec(LB, B.userData.id), els = [ra, rb].filter((e, k) => (k ? LB : LA) === L);
  const text = 'Clash (' + clashWord(x) + '): ' + (ra.name || ra.cls) + ' [' + ra.cls + ', ' + (LA.doc.name || '') + ' V' + LA.n + ', GUID ' + ra.guid + '] × ' + (rb.name || rb.cls) + ' [' + rb.cls + ', ' + (LB.doc.name || '') + ' V' + LB.n + ', GUID ' + rb.guid + ']. Please resolve.';
  const n = Math.max(nextN(L.doc.id), L === active ? comments.reduce((m, c) => Math.max(m, c.n || 0), 0) + 1 : 0);
  try {
    await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver?.fileName || '', n, text, status:'open', images, elements:els, elementCount:els.length,
      camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, clash:{kind:x.kind, gapMm:+(x.d*1000).toFixed(1), a:{model:LA.doc.id || '', guid:ra.guid}, b:{model:LB.doc.id || '', guid:rb.guid}}, createdAt:nowISO()});
    x.cmt = n; const rec = CK.state.get(x.id); if (rec) { rec.cmt = n; ckSaveState(); } toast('Saved as comment #' + n + ' on ' + (L.doc.name || 'the model')); renderMore();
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

/* ================= clash tests, groups and per clash status =================
   Data shape (Comments & review builds issues from it, keep it stable):
   - db `clashtests/<project>`: {tests:[CKTEST], updatedAt}. CKTEST = {id, name, a, b, kind:'hard'|'clear', tol, gap (mm, strings),
     ignore:{system, touching, type}, group:[keys]}. a / b are stable scope refs: 'vis', 'sel', 'find', 's:<set id>', 'md:<model doc id or file name>'.
   - db `clashes/<project>__<test id>` (test id 'quick' for runs without a saved test): {test, items:{<clash id>: CKREC}, runs:[{at, models, counts}], updatedAt}.
     CKREC = {id, a:{model, guid, name, cls}, b:{...}, kind, d (m), level, system, st:'new'|'active'|'reviewed'|'approved'|'resolved',
     pri:'low'|'normal'|'high'|'critical', who (assignee), by (resolved by), at (resolved at, ISO), first, last (ISO of the runs that found it), cmt (comment n)}.
     Clash id = r3ClashId (model doc id + GlobalId of both, sorted), so it survives new versions.
   - In memory: clashRes.rows = clashes found in the last run [{id, a, b (mesh keys), kind, d, st...}], ckRows() = rows to list (found + remembered resolved),
     ckGroups(rows) = [{key, label, ids:[clash id]}] for the chosen grouping. */
const CK = {test:null, state:new Map(), runs:[], loaded:'', t:0};
const CKST = [['new', 'New'], ['active', 'Active'], ['reviewed', 'Reviewed'], ['approved', 'Approved'], ['resolved', 'Resolved']];
const CKPRI = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['critical', 'Critical']];
const CKGRP = [['level', 'Level'], ['system', 'System'], ['cls', 'Class pair'], ['model', 'Model pair'], ['trade', 'Trade pair'], ['elem', 'Element in A'], ['status', 'Status'], ['who', 'Assignee'], ['pri', 'Priority']];
const ckOpen = st => st !== 'resolved' && st !== 'approved';

const r3PairKey = () => scopeName(clash.a) + ' | ' + scopeName(clash.b);

const r3GuidOf = k => { const {L, id} = parseKey(k); return L ? (L.doc.id || L.doc.name || '') + ':' + val(lineOf(L, id).GlobalId) : k; };

const r3ClashId = x => { const a = r3GuidOf(x.a), b = r3GuidOf(x.b); return a < b ? a + '|' + b : b + '|' + a; };

/* system of an element: Revit / IFC system name properties */
function ckSystem(k) { const e = entryOf(k); for (const p in e.props || {}) if (/(^|\.)\s*(system\s*name|systemname|system\s*classification|system\s*type)$/i.test(p) && e.props[p] !== '' && e.props[p] != null) return String(e.props[p]); return ''; }

/* stable scope refs for saved tests, and back to the scope of what is open now */
const ckRef = sc => { if (!sc?.startsWith('m:')) return sc; const L = views.find(v => v.k === +sc.slice(2)); return L ? 'md:' + (L.doc.id || L.doc.name || '') : 'vis'; };
const ckScope = ref => { if (!ref?.startsWith('md:')) return ref; const id = ref.slice(3), L = views.find(v => v.role === 'view' && (v.doc.id || v.doc.name) === id); return L ? 'm:' + L.k : null; };
const ckRefName = ref => ref?.startsWith('md:') ? (views.find(v => (v.doc.id || v.doc.name) === ref.slice(3))?.doc.name || 'a model that is not open') : scopeName(ref);

const ckTests = () => r3DbDoc('clashtests')?.tests || r3Get('cktests.' + r3Proj(), null)?.tests || [];
const ckTestOf = id => ckTests().find(t => t.id === id) || null;
const ckSaveTests = tests => r3DbSave('clashtests', 'cktests', {tests});
const ckStateId = () => r3Proj() + '__' + (CK.test || 'quick');

/* per clash records: loaded when a test is picked, saved after a run or an edit */
async function ckLoadState(force) {
  const sid = ckStateId(); if (CK.loaded === sid && !force) return; CK.loaded = sid;
  let d = r3Get('ckst.' + sid, null);
  if (db) try { const s = await db.doc('clashes/' + sid).get(); const v = s?.exists === false ? null : typeof s?.data === 'function' ? s.data() : null; if (v && (!d || String(v.updatedAt || '') >= String(d.updatedAt || ''))) d = v; } catch {}
  if (CK.loaded !== sid) return;
  CK.state = new Map(Object.entries(d?.items || {})); CK.runs = d?.runs || [];
  if (clashRes) for (const x of clashRes.rows) Object.assign(x, CK.state.get(x.id) || {});
  r3Rerender('clash');
}

function ckSaveState() {
  clearTimeout(CK.t); const sid = ckStateId();
  CK.t = setTimeout(async () => {
    const items = {}; let n = 0; for (const [id, r] of CK.state) { if (++n > 4000) break; items[id] = r; }
    const d = {test:CK.test || 'quick', items, runs:CK.runs.slice(-10), updatedAt:nowISO()}; r3Put('ckst.' + sid, d);
    if (db) try { await db.doc('clashes/' + sid).set({...d, project:projOf()}); } catch (err) { toast('Clash status saved on this device only (' + err.message + ')'); }
  }, 500);
}

function ckSide(k) { const {L, id} = parseKey(k); const r = L ? elRec(L, id) : {}; return {model:L?.doc.id || L?.doc.name || '', guid:r.guid || '', name:r.name || '', cls:r.cls || ''}; }

/* after a run: new / active / resolved against the records of earlier runs of the same test */
function ckMerge(rows, stopped) {
  const now = nowISO(), seen = new Set(); let nNew = 0, nAct = 0, nRes = 0;
  for (const x of rows) { x.id = r3ClashId(x); seen.add(x.id); const p = CK.state.get(x.id);
    const base = {id:x.id, a:ckSide(x.a), b:ckSide(x.b), kind:x.kind, d:+x.d.toFixed(4), level:entryOf(x.a).Storey || entryOf(x.b).Storey || '', system:ckSystem(x.a) || ckSystem(x.b), last:now};
    let r; if (!p) { r = {...base, st:'new', pri:'normal', who:'', by:'', at:'', first:now}; nNew++; }
    else { r = {...p, ...base}; if (p.st === 'resolved' || p.st === 'new') { r.st = 'active'; r.by = ''; r.at = ''; } if (r.st === 'active') nAct++; }
    CK.state.set(x.id, r); Object.assign(x, r, {a:x.a, b:x.b}); }
  /* a stopped run did not test every pair, so nothing is marked resolved */
  if (!stopped) for (const [id, r] of CK.state) if (!seen.has(id) && r.st !== 'resolved') { r.st = 'resolved'; r.by = 'Not found in the run'; r.at = now; nRes++; }
  if (!stopped) { CK.runs.push({at:now, models:r3VL().filter(L => L.visible).map(L => (L.doc.name || '') + ' V' + L.n), counts:{found:rows.length, new:nNew, active:nAct, resolved:nRes}}); }
  ckSaveState(); return {nNew, nAct, nRes};
}

/* rows to list: found in the last run, plus remembered resolved ones (no geometry needed to list them) */
function ckRows() {
  const out = (clashRes?.rows || []).slice(), seen = new Set(out.map(x => x.id));
  for (const [id, r] of CK.state) if (!seen.has(id)) out.push({...r, a:null, b:null, gone:true});
  const f = R3.ck.filter || 'open';
  return out.filter(x => f === 'all' ? true : f === 'open' ? ckOpen(x.st) : x.st === f);
}

function ckKey(x, g) {
  const A = x.a && meshByKey.get(x.a), B = x.b && meshByKey.get(x.b), nm = s => s?.name || s?.cls || '?';
  if (g === 'level') return x.level || (x.a ? entryOf(x.a).Storey || entryOf(x.b).Storey : '') || '(no level)';
  if (g === 'system') return x.system || '(no system)';
  if (g === 'cls') return (A?.userData.cls || ckRecSide(x, 'a').cls || '?') + ' × ' + (B?.userData.cls || ckRecSide(x, 'b').cls || '?');
  if (g === 'model') return (A?.userData.L.doc.name || ckModelName(ckRecSide(x, 'a').model)) + ' × ' + (B?.userData.L.doc.name || ckModelName(ckRecSide(x, 'b').model));
  if (g === 'trade') return x.a ? r3Trade(x.a) + ' × ' + r3Trade(x.b) : '(not loaded)';
  if (g === 'elem') return x.a ? nmOf(x.a) : nm(ckRecSide(x, 'a'));
  if (g === 'status') return (CKST.find(s => s[0] === x.st) || ['', '—'])[1];
  if (g === 'who') return x.who || 'Unassigned';
  if (g === 'pri') return (CKPRI.find(s => s[0] === x.pri) || ['', 'Normal'])[1];
  return '';
}
const ckRecSide = (x, s) => CK.state.get(x.id)?.[s] || {};
const ckModelName = id => views.find(v => (v.doc.id || v.doc.name) === id)?.doc.name || id || '?';

function ckGroups(rows) {
  const by = (R3.ck.group || []).filter(Boolean); if (!by.length) return [{key:'', label:'', ids:rows.map(x => x.id)}];
  const m = new Map(); for (const x of rows) { const k = by.map(g => ckKey(x, g)).join(' › '); (m.get(k) || m.set(k, []).get(k)).push(x.id); }
  return [...m].map(([key, ids]) => ({key, label:key, ids})).sort((a, b) => b.ids.length - a.ids.length);
}

/* the groups as Comments & review can use them (clash records, not mesh keys) */
const clashGroups = () => ckGroups(ckRows()).map(g => ({...g, clashes:g.ids.map(id => CK.state.get(id)).filter(Boolean)}));

function ckSet(ids, patch) {
  const me = store.get('ckme', '') || 'Me';
  for (const id of ids) { const r = CK.state.get(id); if (!r) continue; Object.assign(r, patch); if (patch.st === 'resolved') { r.by = me; r.at = nowISO(); } else if (patch.st) { r.by = ''; r.at = ''; }
    const x = clashRes?.rows.find(y => y.id === id); if (x) Object.assign(x, patch, {by:r.by, at:r.at}); }
  ckSaveState(); renderMore();
}

function showClash(x) {
  if (!x?.a) return; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) return toast('Those items are no longer loaded');
  R3.ck.cur = x.id;
  r3Over.clear(); r3Over.set(x.a, matA); r3Over.set(x.b, matB); r3OverWhy = 'clash';
  r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set([x.a, x.b]); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel([x.a, x.b]); applyVis();
  if (R3.ck.box) addSectionBox();
  fitBox(boxOf([x.a, x.b]));
}

function r3ShowAllClashes(rows) {
  rows = (rows || ckRows()).filter(x => x.a); if (!rows.length) return; r3Over.clear(); r3OverWhy = 'clash';
  for (const x of rows) { if (meshByKey.has(x.a)) r3Over.set(x.a, matA); if (meshByKey.has(x.b)) r3Over.set(x.b, matB); }
  const ks = [...r3Over.keys()]; r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set(ks); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel([]); applyVis(); fitBox(boxOf(ks));
}

async function runClash() {
  const t = CK.test ? ckTestOf(CK.test) : null;
  if (!t) { const pk = r3PairKey(); const per = r3Get('ckpair', {}); per[pk] = {kind:clash.kind, tol:clash.tol, gap:clash.gap}; r3Put('ckpair', per); }
  const ig = R3.ck.ignore || {};
  const A = scopeKeys(clash.a), B = scopeKeys(clash.b); if (!A.length || !B.length) return toast('Group ' + (!A.length ? 'A' : 'B') + ' has no items');
  await ckLoadState();
  const tol = mmToM(clash.tol, 0.01), gap = mmToM(clash.gap, 0.05), kind = clash.kind, pad = kind === 'clear' ? gap : 0, cache = new Map();
  const bx = k => { const m = meshByKey.get(k); return m.geometry.boundingBox.clone().applyMatrix4(m.parent.matrixWorld).expandByScalar(pad/2); };
  const la = A.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x), lb = B.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x);
  const sys = new Map(), sysOf = k => sys.has(k) ? sys.get(k) : (sys.set(k, ckSystem(k)), sys.get(k)), typ = k => entryOf(k).Type || '';
  const skip = (a, b) => (ig.system && sysOf(a) && sysOf(a) === sysOf(b)) || (ig.type && typ(a) && typ(a) === typ(b));
  const pairs = [], seen = new Set(); let j0 = 0, skipped = 0;
  for (const a of la) { while (j0 < lb.length && lb[j0].b.max.x < a.b.min.x - 50) j0++;
    for (let j = j0; j < lb.length && lb[j].b.min.x <= a.b.max.x; j++) { const b = lb[j]; if (b.b.max.x < a.b.min.x || a.k === b.k || !a.b.intersectsBox(b.b)) continue; const id = a.k < b.k ? a.k + '|' + b.k : b.k + '|' + a.k; if (seen.has(id)) continue; seen.add(id); if (skip(a.k, b.k)) { skipped++; continue; } pairs.push([a.k, b.k]); } }
  clashJob = {stop:false, msg:'Testing ' + pairs.length + ' close pairs…'}; clashRes = null; renderMore();
  const rows = []; let capped = false, t0 = performance.now();
  for (let i = 0; i < pairs.length; i++) {
    if (clashJob.stop) break;
    const [ka, kb] = pairs[i], r = clashPair(worldTris(meshByKey.get(ka), cache), worldTris(meshByKey.get(kb), cache), kind, tol, gap, 2e6);
    if (r?.capped) capped = true; if (r && !r.none && !(ig.touching && r.kind === 'clear' && r.d < 0.001)) rows.push({a:ka, b:kb, kind:r.kind, d:r.d});
    if (performance.now() - t0 > 30) { clashJob.msg = 'Tested ' + (i+1) + ' of ' + pairs.length + ' close pairs · ' + rows.length + ' found'; const pg = $('ckprog'); if (pg) pg.textContent = clashJob.msg; await sleep(0); t0 = performance.now(); }
  }
  const stopped = clashJob.stop; clashJob = null;
  clashRes = {rows, capped, stopped, skipped, an:scopeName(clash.a), bn:scopeName(clash.b), kind, at:nowISO()};
  const c = ckMerge(rows, stopped); Object.assign(clashRes, c); clashRes.hadPrev = CK.runs.length > 1 || c.nAct > 0;
  toast((stopped ? 'Stopped · ' : '') + rows.length + ' clash' + (rows.length === 1 ? '' : 'es') + ' found');
  renderMore();
}

/* pick a saved test: its groups, settings and remembered clashes */
function ckPick(id) {
  CK.test = id || null; R3.ck.test = CK.test; r3Put('ckui', R3.ck); clashRes = null; CK.loaded = '';
  const t = ckTestOf(id);
  if (t) { const a = ckScope(t.a), b = ckScope(t.b); Object.assign(clash, {kind:t.kind || 'hard', tol:t.tol ?? '10', gap:t.gap ?? '50'}); if (a) clash.a = a; if (b) clash.b = b; store.set('clash', clash);
    R3.ck.ignore = {...(t.ignore || {})}; R3.ck.group = [...(t.group || [])]; if (!a || !b) toast('Open ' + ckRefName(!a ? t.a : t.b) + ' to run this test'); }
  ckLoadState(true); renderMore();
}

async function ckSaveTest(name) {
  const tests = ckTests().map(t => ({...t})), cur = tests.find(t => t.id === CK.test);
  const body = {a:ckRef(clash.a), b:ckRef(clash.b), kind:clash.kind, tol:clash.tol, gap:clash.gap, ignore:{...(R3.ck.ignore || {})}, group:[...(R3.ck.group || [])]};
  if (cur && !name) Object.assign(cur, body);
  else { const t = {id:uid('ck-'), name:name || r3PairKey(), ...body}; tests.push(t);
    /* a quick run's clash records move to the new test */
    if (!CK.test && CK.state.size) { CK.test = t.id; CK.loaded = ckStateId(); ckSaveState(); } else CK.test = t.id; R3.ck.test = CK.test; r3Put('ckui', R3.ck); }
  await ckSaveTests(tests); toast('Clash test saved for this project'); renderMore();
}

function ckMenu(ids, at, title) {
  const P = CK.pop || (CK.pop = popNew('mkpop ckpop')), recs = ids.map(id => CK.state.get(id)).filter(Boolean), one = recs.length === 1 ? recs[0] : null;
  const people = [...new Set([...(typeof team !== 'undefined' ? team : []), ...[...CK.state.values()].map(r => r.who).filter(Boolean)])];
  P.innerHTML = '<h4>' + esc(title) + '</h4>' +
    '<label class="mkpl">Status<select data-ckm="st"><option value="">' + (one ? '' : '(keep each)') + '</option>' + CKST.map(([v, l]) => '<option value="' + v + '"' + (one?.st === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' +
    '<label class="mkpl">Priority<select data-ckm="pri"><option value="">' + (one ? '' : '(keep each)') + '</option>' + CKPRI.map(([v, l]) => '<option value="' + v + '"' + (one?.pri === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' +
    '<label class="mkpl">Assigned to<input data-ckm="who" list="ckppl" value="' + esc(one?.who || '') + '" placeholder="' + (one ? 'Name' : 'Name for all ' + recs.length) + '"><datalist id="ckppl">' + people.map(p => '<option value="' + esc(p) + '">').join('') + '</datalist></label>' +
    (one?.st === 'resolved' ? '<p class="mute" style="margin:2px 8px">Resolved by ' + esc(one.by || '?') + (one.at ? ', ' + esc(fmtDate(one.at)) : '') + '</p>' : '') +
    (one ? '<p class="mute" style="margin:2px 8px">First found ' + esc(fmtDate(one.first)) + ', last ' + esc(fmtDate(one.last)) + '</p>' : '') +
    '<hr><button data-ckm="sel">Select ' + (one ? 'the two items' : 'these items') + '</button>' + (one ? '' : '<button data-ckm="show">Colour these clashes</button>');
  P._ids = ids; popUnder(P, at, {right:true});
}

function wire_analyse_clash_2() {
  R3.ck = {mode:'ghost', box:false, filter:'open', hideEmpty:true, ignore:{}, test:null, ...r3Get('ckui', {})};
  if (!Array.isArray(R3.ck.group)) R3.ck.group = R3.ck.group && R3.ck.group !== 'none' ? [R3.ck.group] : [];
  CK.test = R3.ck.test || null;
  document.addEventListener('change', e => { const P = CK.pop; if (!P || !P.contains(e.target)) return; const k = e.target.dataset.ckm; if (!k || (k !== 'who' && !e.target.value)) return; ckSet(P._ids, {[k]:e.target.value.trim()}); });
  document.addEventListener('click', e => { const P = CK.pop; if (!P || !P.contains(e.target)) return; const k = e.target.closest('[data-ckm]')?.dataset.ckm, rs = P._ids.map(id => clashRes?.rows.find(x => x.id === id)).filter(Boolean);
    if (k === 'sel') { setSel([...new Set(rs.flatMap(x => [x.a, x.b]))]); fitSel(); popClose(P); } else if (k === 'show') { r3ShowAllClashes(rs); popClose(P); } });
}

function clashHtml() {
  const vs = views.filter(v => v.role === 'view');
  if (!clash.a || !scopeOk(clash.a)) clash.a = vs[0] ? 'm:' + vs[0].k : 'vis';
  if (!clash.b || !scopeOk(clash.b)) clash.b = vs[1] ? 'm:' + vs[1].k : clash.a;
  if (CK.loaded !== ckStateId()) ckLoadState();
  const o = (v, l, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>', ig = R3.ck.ignore || {}, tests = ckTests(), t = ckTestOf(CK.test);
  let h = '<h3>Clash detection</h3>' +
    '<div class="r3row"><span class="mute">Test</span><select id="cktest" style="flex:1 1 160px">' + o('', 'Quick test (not saved)', CK.test || '') + tests.map(x => o(esc(x.id), esc(x.name), CK.test)).join('') + '</select>' +
    (t ? '<button id="cksave" title="Save the settings below into this test">Save</button><button class="ic" id="ckdel" title="Delete this test and its clash history">✕</button>' : '') + '</div>' +
    '<div class="r3row"><input id="ckname" placeholder="Name, e.g. Structure vs MEP" style="flex:1 1 140px"><button id="cksaveas">Save as new test</button></div>' +
    '<div class="row"><span class="mute" style="width:20px">A</span><select id="cka" style="flex:1">' + scopeOptions(clash.a) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute" style="width:20px">B</span><select id="ckb" style="flex:1">' + scopeOptions(clash.b) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="ckk" style="flex:1"><option value="hard"' + (clash.kind === 'hard' ? ' selected' : '') + '>Hard: solids cut into each other</option><option value="clear"' + (clash.kind === 'clear' ? ' selected' : '') + '>Clearance: closer than a gap</option></select></div>' +
    '<div class="row" style="margin-top:4px">' + (clash.kind === 'hard' ? '<span class="mute">Ignore overlaps up to (mm)</span><input id="cktol" inputmode="decimal" value="' + esc(clash.tol) + '" style="flex:0 1 80px">' : '<span class="mute">Report items closer than (mm)</span><input id="ckgap" inputmode="decimal" value="' + esc(clash.gap) + '" style="flex:0 1 80px">') + '</div>' +
    '<div class="r3row"><span class="mute">Ignore</span><label class="chk"><input type="checkbox" data-ckig="system"' + (ig.system ? ' checked' : '') + '> same system</label><label class="chk"><input type="checkbox" data-ckig="type"' + (ig.type ? ' checked' : '') + '> same type</label><label class="chk"><input type="checkbox" data-ckig="touching"' + (ig.touching ? ' checked' : '') + '> touching (clearance)</label></div>' +
    '<div class="row" style="margin-top:6px">' + (clashJob ? '<button id="ckstop" class="danger">Stop</button><span class="mute" id="ckprog">' + esc(clashJob.msg || 'Working…') + '</span>' : '<button id="ckgo" class="on">' + (CK.runs.length ? 'Run again' : 'Run clash test') + '</button>') + '</div>';
  const last = CK.runs[CK.runs.length - 1];
  if (last && !clashRes && !clashJob) { const now = r3VL().filter(L => L.visible).map(L => (L.doc.name || '') + ' V' + L.n).join(', ');
    h += '<p class="mute">Last run ' + esc(fmtDate(last.at)) + ' on ' + esc(last.models.join(', ')) + ': ' + last.counts.found + ' found.' + (now && now !== last.models.join(', ') ? ' <b class="r3warn">Other versions are open now: run again to update.</b>' : '') + '</p>'; }
  if (clashJob) return h;
  const r = clashRes;
  if (r) h += '<p class="mute">' + r.rows.length + ' clash' + (r.rows.length === 1 ? '' : 'es') + ' between ' + esc(r.an) + ' and ' + esc(r.bn) + (r.capped ? ' (very dense items were sampled, so a few may be missed)' : '') + (r.skipped ? '; ' + r.skipped + ' pair(s) skipped by the ignore rules' : '') + '.' +
    (r.stopped ? ' Stopped before every pair was tested.' : '') + ' ' + r.nNew + ' new, ' + r.nAct + ' active' + (r.stopped ? '' : ', ' + r.nRes + ' resolved since the last run') + '.</p>';
  if (!CK.state.size) return h;
  const cnt = {}; for (const x of CK.state.values()) cnt[x.st] = (cnt[x.st] || 0) + 1;
  h += '<div class="r3row"><span class="mute">Show clash</span><select id="r3ckmode">' + o('ghost', 'Grey out the rest', R3.ck.mode) + o('iso', 'Isolate the two items', R3.ck.mode) + o('normal', 'Keep the rest as is', R3.ck.mode) + '</select><label class="chk"><input type="checkbox" id="r3ckbox"' + (R3.ck.box ? ' checked' : '') + '> Section box</label></div>' +
    '<div class="r3row"><span class="mute">List</span><select id="ckflt" style="flex:0 1 150px">' + o('open', 'Open (' + ((cnt.new || 0) + (cnt.active || 0) + (cnt.reviewed || 0)) + ')', R3.ck.filter) + CKST.map(([v, l]) => o(v, l + ' (' + (cnt[v] || 0) + ')', R3.ck.filter)).join('') + o('all', 'All (' + CK.state.size + ')', R3.ck.filter) + '</select>' +
    '<span class="mute">Group by</span>' + [0, 1].map(i => '<select data-ckgrp="' + i + '" style="flex:0 1 120px">' + o('', i ? '(then nothing)' : 'No grouping', R3.ck.group[i] || '') + CKGRP.map(([v, l]) => o(v, l, R3.ck.group[i] || '')).join('') + '</select>').join('') + '</div>' +
    '<label class="chk"><input type="checkbox" id="ckhide"' + (R3.ck.hideEmpty ? ' checked' : '') + '> Hide groups with no open clashes</label>' +
    '<p class="mute" style="margin:2px 0"><span style="color:#e11d48;font-weight:600">A in red</span>, <span style="color:#16a34a;font-weight:600">B in green</span>. ⋯ sets status, priority and who it is assigned to (on a group: for all of it).</p>' +
    '<div class="r3row"><button id="r3ckall">Show all</button><button data-r3clr>Clear colours</button><button id="ckall">Select all</button><button id="ckcsv">Export CSV</button><button id="r3ckiss"' + (r?.rows.some(x => !x.cmt) ? '' : ' disabled') + ' title="Saves each open clash as an open issue with a picture">' + (R3.ckIssSure ? 'Press again to save ' + Math.min(100, (r?.rows || []).filter(x => !x.cmt && ckOpen(x.st)).length) + ' issues' : 'Save all as issues') + '</button></div>';
  const rows = ckRows(), byId = new Map(rows.map(x => [x.id, x])), stc = st => ({new:'new', active:'open', reviewed:'open', approved:'ok', resolved:'ok'})[st] || 'open';
  const nm = (x, s) => x[s] ? nmOf(x[s]) : (ckRecSide(x, s).name || ckRecSide(x, s).cls || '?');
  const row = x => { const i = r ? r.rows.indexOf(x) : -1, A = x.a && meshByKey.get(x.a), B = x.b && meshByKey.get(x.b);
    return '<div class="mkrow ckrow' + (R3.ck.cur === x.id ? ' sel' : '') + (x.gone ? ' done' : '') + '" data-ckid="' + esc(x.id) + '"><button class="op"' + (i >= 0 ? ' data-ckgo="' + i + '"' : ' disabled') + '><b><span style="color:#e11d48">' + esc(nm(x, 'a')) + '</span> × <span style="color:#16a34a">' + esc(nm(x, 'b')) + '</span>' +
      '<span class="r3b ' + stc(x.st) + '">' + esc((CKST.find(s => s[0] === x.st) || ['', x.st])[1]) + '</span>' + (x.pri && x.pri !== 'normal' ? '<span class="r3b ' + (x.pri === 'low' ? 'ok' : 'new') + '">' + esc(x.pri) + '</span>' : '') + '</b>' +
      '<span>' + esc([(A?.userData.cls || ckRecSide(x, 'a').cls || '') + ' × ' + (B?.userData.cls || ckRecSide(x, 'b').cls || ''), x.kind === 'clear' ? 'gap ' + fmtLen(x.d) : x.kind === 'inside' ? 'one inside the other' : 'intersects', x.who ? '→ ' + x.who : '', x.st === 'resolved' && x.at ? 'resolved ' + fmtDate(x.at) : ''].filter(Boolean).join(' · ')) + '</span></button>' +
      (i >= 0 ? '<button class="ic" data-ckc="' + i + '" title="Save this clash as an issue (an open comment with a picture)"' + (x.cmt ? ' disabled' : '') + '>' + (x.cmt ? '#' + x.cmt : 'Issue') + '</button>' : '') + '<button class="ic" data-ckmenu="' + esc(x.id) + '" title="Status, priority, assignee" aria-label="More">⋯</button></div>'; };
  let gs = ckGroups(rows), hidden = 0;
  if ((R3.ck.group || []).some(Boolean) && R3.ck.hideEmpty) { const n0 = gs.length; gs = gs.filter(g => g.ids.some(id => ckOpen(byId.get(id)?.st))); hidden = n0 - gs.length; }
  let shown = 0; const cap = 300;
  if (!(R3.ck.group || []).some(Boolean)) { h += gs[0].ids.slice(0, cap).map(id => row(byId.get(id))).join(''); shown = Math.min(cap, gs[0].ids.length); }
  else { R3.ck.groups = gs; const open = new Set(R3.ck.openG || []);
    for (const [gi, g] of gs.entries()) { if (shown >= cap) break; const nOpen = g.ids.filter(id => ckOpen(byId.get(id)?.st)).length, shut = !open.has(g.key) && gs.length > 4;
      h += fdHead({name:g.label, count:g.ids.length, shut, attrs:' data-ckg="' + gi + '"', fold:' data-ckgf="' + gi + '"', note:nOpen < g.ids.length ? nOpen + ' open' : '', tools:'<button class="ic" data-ckgm="' + gi + '" title="Status, priority, assignee for the whole group" aria-label="More">⋯</button>'}) +
        (shut ? '' : fdBody(g.ids.slice(0, cap - shown).map(id => row(byId.get(id))).join(''))); if (!shut) shown += Math.min(g.ids.length, cap - shown); } }
  if (!rows.length) h += '<p class="mute">Nothing in this list.</p>';
  if (hidden) h += '<p class="mute">' + hidden + ' group(s) with no open clashes hidden.</p>';
  if (rows.length > cap) h += '<p class="mute">First ' + cap + ' listed; the CSV has all.</p>';
  return h;
}

function ckCsv() {
  const rows = ckRows(), byId = new Map(rows.map(x => [x.id, x])), gs = ckGroups(rows), grp = new Map(); for (const g of gs) for (const id of g.ids) grp.set(id, g.label);
  const side = (x, s) => { if (x[s]) { const {L, id} = parseKey(x[s]); const e = L ? elRec(L, id) : {}; return [L?.doc.name || '', L ? 'V' + L.n : '', e.cls || '', e.name || '', e.guid || '']; } const r = ckRecSide(x, s); return [ckModelName(r.model), '', r.cls || '', r.name || '', r.guid || '']; };
  const out = [['#', 'Group', 'Status', 'Priority', 'Assigned to', 'Result', 'Gap (mm)', 'Level', 'System', 'A model', 'A version', 'A class', 'A name', 'A GlobalId', 'B model', 'B version', 'B class', 'B name', 'B GlobalId', 'First found', 'Last found', 'Resolved by', 'Resolved at', 'Comment', 'Clash id']];
  let i = 0; for (const g of gs) for (const id of g.ids) { const x = byId.get(id); out.push([++i, grp.get(id) || '', x.st, x.pri || 'normal', x.who || '', clashWord(x), x.kind === 'clear' ? +(x.d * 1000).toFixed(1) : 0, x.level || '', x.system || '', ...side(x, 'a'), ...side(x, 'b'), x.first || '', x.last || '', x.by || '', x.at || '', x.cmt ? '#' + x.cmt : '', x.id]); }
  saveFile('Clashes_' + fnSafe((ckTestOf(CK.test)?.name || r3PairKey())) + '_' + today() + '.csv', toCsv(out), 'text/csv');
}

function wire_analyse_clash_3() {
  $('p-more').addEventListener('change', e => {
    const t = e.target, m = {cka:'a', ckb:'b', ckk:'kind', cktol:'tol', ckgap:'gap'}[t.id];
    if (m) { clash[m] = t.value; store.set('clash', clash);
      if ((t.id === 'cka' || t.id === 'ckb') && !CK.test) { const s = r3Get('ckpair', {})[r3PairKey()]; if (s) { Object.assign(clash, s); store.set('clash', clash); toast('Using the settings last used for this pair'); } }
      if (m === 'kind' || m === 'a' || m === 'b') renderMore(); return; }
    if (t.id === 'cktest') return ckPick(t.value);
    if (t.dataset.ckig) { (R3.ck.ignore ||= {})[t.dataset.ckig] = t.checked; r3Put('ckui', R3.ck); return; }
    if (t.dataset.ckgrp) { R3.ck.group[+t.dataset.ckgrp] = t.value; R3.ck.group = R3.ck.group.filter(Boolean); r3Put('ckui', R3.ck); return renderMore(); }
    if (t.id === 'ckflt') { R3.ck.filter = t.value; r3Put('ckui', R3.ck); return renderMore(); }
    if (t.id === 'ckhide') { R3.ck.hideEmpty = t.checked; r3Put('ckui', R3.ck); return renderMore(); }
    if (t.id === 'r3ckmode') { R3.ck.mode = t.value; r3Put('ckui', R3.ck); }
    else if (t.id === 'r3ckbox') { R3.ck.box = t.checked; r3Put('ckui', R3.ck); }
  });
  $('p-more').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'ckgo') { if ($('cktol')) clash.tol = $('cktol').value; if ($('ckgap')) clash.gap = $('ckgap').value; store.set('clash', clash); runClash(); }
    else if (t.id === 'ckstop' && clashJob) clashJob.stop = true;
    else if (t.id === 'cksave') ckSaveTest();
    else if (t.id === 'cksaveas') { const n = $('ckname')?.value.trim(); if (!n) { toast('Type a name for the test first'); $('ckname')?.focus(); return; } ckSaveTest(n); }
    else if (t.id === 'ckdel' && CK.test) { if (!CK.delSure) { CK.delSure = true; t.textContent = 'Delete?'; setTimeout(() => { CK.delSure = false; r3Rerender('clash'); }, 4000); return; }
      CK.delSure = false; const id = CK.test; await ckSaveTests(ckTests().filter(x => x.id !== id)); if (db) try { await db.doc('clashes/' + r3Proj() + '__' + id).delete(); } catch {} r3Put('ckst.' + r3Proj() + '__' + id, null); ckPick(''); toast('Clash test deleted'); }
    else if (t.dataset.ckgo && clashRes) showClash(clashRes.rows[+t.dataset.ckgo]), renderMore();
    else if (t.dataset.ckc && clashRes) { t.disabled = true; clashComment(clashRes.rows[+t.dataset.ckc]); }
    else if (t.dataset.ckmenu) { const r = CK.state.get(t.dataset.ckmenu); ckMenu([t.dataset.ckmenu], t, r ? (r.a.name || r.a.cls) + ' × ' + (r.b.name || r.b.cls) : 'Clash'); }
    else if (t.dataset.ckgm) { const g = R3.ck.groups?.[+t.dataset.ckgm]; if (g) ckMenu(g.ids, t, g.label + ' · ' + g.ids.length); }
    else if (t.dataset.ckgf) { const g = R3.ck.groups?.[+t.dataset.ckgf]; if (g) { const s = new Set(R3.ck.openG || []); s.has(g.key) ? s.delete(g.key) : s.add(g.key); R3.ck.openG = [...s].slice(-50); renderMore(); } }
    else if (t.id === 'ckall') { const rs = ckRows().filter(x => x.a); setSel([...new Set(rs.flatMap(x => [x.a, x.b]))]); fitSel(); }
    else if (t.id === 'ckcsv') ckCsv();
    else if (t.id === 'r3ckall') r3ShowAllClashes();
    else if (t.id === 'r3ckiss' && clashRes) {
      if (!R3.ckIssSure) { R3.ckIssSure = true; renderMore(); setTimeout(() => { if (R3.ckIssSure) { R3.ckIssSure = false; r3Rerender('clash'); } }, 6000); return; }
      R3.ckIssSure = false; const todo = clashRes.rows.filter(x => !x.cmt && ckOpen(x.st)).slice(0, 100); let n = 0;
      for (const x of todo) { if (!clashRes) break; await clashComment(x); n++; if (n % 5 === 0) toast('Saved ' + n + ' of ' + todo.length + ' issues…'); }
      toast(n + ' issue' + (n === 1 ? '' : 's') + ' saved'); renderMore();
    }
  });
}
