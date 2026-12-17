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

const clashWord = x => ({inside:'one is inside the other', hard:'intersects', dup:'duplicate (same shape, same place)', dupPos:'same class in the same place, different shape',
  gone:'gone since ' + (x.prev || 'the previous version'), scan:'off the scan: max ' + fmtLen(Math.abs(x.dev?.max || 0)) + ', mean ' + fmtLen(Math.abs(x.dev?.mean || 0)) + ', ' + Math.round(100 * (x.dev?.ok || 0)) + '% within ' + fmtLen(x.dev?.tol || 0), nocls:'no ' + (ckRecSide(x, 'b').cls || 'expected class') + ' on this level'})[x.kind] || 'gap ' + fmtLen(x.d);
/* the test families: hard and clearance share the quick test's records (as before); duplicates and missing keep their own */
const ckFam = k => k === 'dup' || k === 'miss' || k === 'scan' ? k : 'clash';
const ckSingle = x => x.kind === 'gone' || x.kind === 'nocls' || x.kind === 'scan';

/* triangles of a mesh in true world position (temporary moves and explode ignored) */
function worldTris(m, cache) {
  let t = cache.get(m); if (t) return t;
  const p = m.geometry.attributes.position.array, ix = m.geometry.index.array, M = m.parent.matrixWorld, v = new THREE.Vector3(), w = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { v.fromArray(p, i).applyMatrix4(M); w[i] = v.x; w[i+1] = v.y; w[i+2] = v.z; }
  t = {p:w, ix, box:m.geometry.boundingBox.clone().applyMatrix4(M)}; cache.set(m, t); return t;
}

/* the triangle tests themselves (hard, inside, clearance) run in analyse/clash-worker.js, with a tree of boxes per item */

async function clashComment(x) {
  if (!x || !ensureDb()) return; const A = meshByKey.get(x.a), B = x.b ? meshByKey.get(x.b) : A; if (!A || !B) return toast('Those items are no longer loaded');
  const LA = A.userData.L, LB = B.userData.L, L = LA.doc.id ? LA : LB.doc.id ? LB : null; if (!L) return toast('Comments need a model saved in the library');
  showClash(x); await sleep(450);
  let images = []; try { const b = await captureCanvas('image/jpeg', 0.9); if (b && assets) { const a = await assets.upload(b); images = [{assetId:a.id, name:'clash.jpg'}]; } } catch {}
  const ra = elRec(LA, A.userData.id), rb = elRec(LB, B.userData.id), els = (x.b ? [ra, rb] : [ra]).filter((e, k) => (k ? LB : LA) === L);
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
   - db `clashtests/<project>`: {tests:[CKTEST], updatedAt}. CKTEST = {id, name, a, b, kind:'hard'|'clear'|'dup'|'miss'|'scan' (scan: elements of a off the loaded point cloud; tol = mm), tol, gap (mm, strings), exp (classes expected per level, kind miss), auto ('' | 'version' | 'daily' | 'weekly': runs by itself while the app is open),
     ignore:{system, touching, type}, group:[keys]}. a / b are stable scope refs: 'vis', 'sel', 'find', 's:<set id>', 'md:<model doc id or file name>'.
   - db `clashes/<project>__<test id>` (test id 'quick', 'quick-dup' or 'quick-miss' for runs without a saved test): {test, items:{<clash id>: CKREC}, runs:[{at, models, counts}], updatedAt}.
     CKREC = {id, a:{model, guid, name, cls}, b:{...}, kind ('hard'|'inside'|'clear'|'dup'|'dupPos'|'gone'|'nocls'|'scan'; gone, nocls and scan have no b item (scan: b is the cloud name, dev {mean, max, ok, n, tol, cloud}), a level as a for nocls), d (m), level, system, st:'new'|'active'|'reviewed'|'approved'|'resolved',
     pri:'low'|'normal'|'high'|'critical', who (assignee), by (resolved by), at (resolved at, ISO), first, last (ISO of the runs that found it), cmt (comment n)}.
     Clash id = r3ClashId (model doc id + GlobalId of both, sorted), so it survives new versions.
   - In memory: clashRes.rows = clashes found in the last run [{id, a, b (mesh keys), kind, d, st...}], ckRows() = rows to list (found + remembered resolved),
     ckGroups(rows) = [{key, label, ids:[clash id]}] for the chosen grouping. */
const CKW_URL = () => new URL('./js/analyse/clash-worker.js', location.href).href;

const CK = {test:null, state:new Map(), runs:[], loaded:'', t:0};
const CKST = [['new', 'New'], ['active', 'Active'], ['reviewed', 'Reviewed'], ['approved', 'Approved'], ['resolved', 'Resolved']];
const CKPRI = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['critical', 'Critical']];
const CKGRP = [['level', 'Level'], ['room', 'Zone (room)'], ['system', 'System'], ['cls', 'Class pair'], ['model', 'Model pair'], ['trade', 'Trade pair'], ['elem', 'Element in A'], ['status', 'Status'], ['who', 'Assignee'], ['pri', 'Priority']];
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
const ckStateId = () => r3Proj() + '__' + (CK.test || 'quick' + (ckFam(clash.kind) === 'clash' ? '' : '-' + clash.kind));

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

/* the records are copied now (another test may be picked before the write), the device copy is written at once, the db write is batched per test */
/* Colours can colour by clash status (it reads clashRes), so tell it after a run, a status change or a test pick */
const ckLooks = () => { if (typeof scheduleLooks === 'function') try { scheduleLooks(); } catch (err) { console.warn(err); } };

function ckSaveState() {
  ckLooks(); const sid = ckStateId(), items = {}; let n = 0; for (const [id, r] of CK.state) { if (++n > 4000) break; items[id] = {...r}; }
  const d = {test:CK.test || 'quick', items, runs:CK.runs.slice(-10).map(x => ({...x})), updatedAt:nowISO()}; r3Put('ckst.' + sid, d);
  const T = CK.t ||= {}; clearTimeout(T[sid]);
  T[sid] = setTimeout(async () => { delete T[sid];
    if (db) try { await db.doc('clashes/' + sid).set({...d, project:projOf()}); } catch (err) { toast('Clash status saved on this device only (' + err.message + ')'); }
  }, 500);
}

function ckSide(k) { const {L, id} = parseKey(k); const r = L ? elRec(L, id) : {}; return {model:L?.doc.id || L?.doc.name || '', guid:r.guid || '', name:r.name || '', cls:r.cls || ''}; }

/* after a run: new / active / resolved against the records of earlier runs of the same test */
function ckMerge(rows, stopped) {
  const now = nowISO(), seen = new Set(); let nNew = 0, nAct = 0, nRes = 0;
  for (const x of rows) { x.id ||= r3ClashId(x); seen.add(x.id); const p = CK.state.get(x.id);
    const base = x.rec ? {id:x.id, ...x.rec, kind:x.kind, d:0, prev:x.prev || '', last:now} : {id:x.id, a:ckSide(x.a), b:ckSide(x.b), kind:x.kind, d:+x.d.toFixed(4), level:locOf(x.a)?.level || locOf(x.b)?.level || entryOf(x.a).Storey || entryOf(x.b).Storey || '', room:locOf(x.a)?.rooms[0] || locOf(x.b)?.rooms[0] || '', system:ckSystem(x.a) || ckSystem(x.b), last:now};
    let r; if (!p) { r = {...base, st:'new', pri:'normal', who:'', by:'', at:'', first:now}; nNew++; }
    else { r = {...p, ...base}; if (p.st === 'resolved' || p.st === 'new') { r.st = 'active'; r.by = ''; r.at = ''; } if (r.st === 'active') nAct++; }
    CK.state.set(x.id, r); Object.assign(x, r, {a:x.a, b:x.b}); }
  /* a stopped run did not test every pair, so nothing is marked resolved */
  if (!stopped) for (const [id, r] of CK.state) if (!seen.has(id) && r.st !== 'resolved') { r.st = 'resolved'; r.by = 'Not found in the run'; r.at = now; nRes++; }
  if (!stopped) { CK.runs.push({at:now, models:r3VL().filter(L => L.visible).map(L => (L.doc.name || '') + ' V' + L.n), counts:{found:rows.length, new:nNew, active:nAct, resolved:nRes}}); }
  ckSaveState(); if (CK.test && CK.all) CK.all.set(CK.test, {items:Object.fromEntries(CK.state), runs:CK.runs}); return {nNew, nAct, nRes};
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
  if (g === 'room') return x.room || '(no room)';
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
  if (!x?.a) return; const A = meshByKey.get(x.a), B = x.b ? meshByKey.get(x.b) : A; if (!A || !B) return toast('Those items are no longer loaded');
  R3.ck.cur = x.id; const ks = x.b ? [x.a, x.b] : [x.a];
  r3Over.clear(); r3Over.set(x.a, matA); if (x.b) r3Over.set(x.b, matB); r3OverWhy = 'clash';
  r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set(ks); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel(ks); applyVis();
  if (R3.ck.box) addSectionBox();
  fitBox(boxOf(ks));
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
  if (clash.kind === 'miss') return runMissing();
  if (clash.kind === 'scan') return runScanClash();
  const ig = R3.ck.ignore || {}, dup = clash.kind === 'dup';
  const A = scopeKeys(clash.a), B = scopeKeys(clash.b); if (!A.length || !B.length) return toast('Group ' + (!A.length ? 'A' : 'B') + ' has no items');
  await ckLoadState();
  const tol = mmToM(clash.tol, 0.01), gap = mmToM(clash.gap, 0.05), kind = clash.kind, pad = kind === 'clear' ? gap : 0, cache = new Map();
  const bx = k => { const m = meshByKey.get(k); return m.geometry.boundingBox.clone().applyMatrix4(m.parent.matrixWorld).expandByScalar(pad/2); };
  const la = A.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x), lb = B.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x);
  const sys = new Map(), sysOf = k => sys.has(k) ? sys.get(k) : (sys.set(k, ckSystem(k)), sys.get(k)), typ = k => entryOf(k).Type || '';
  const ctrs = new Map(), ctr = k => ctrs.get(k) || ctrs.set(k, bx(k).getCenter(new THREE.Vector3())).get(k), cls = k => meshByKey.get(k).userData.cls;
  const far = (a, b) => dup && (cls(a) !== cls(b) || ctr(a).distanceTo(ctr(b)) > tol);
  const skip = (a, b) => !dup && (ig.system && sysOf(a) && sysOf(a) === sysOf(b)) || (ig.type && typ(a) && typ(a) === typ(b));
  const pairs = [], seen = new Set(); let j0 = 0, skipped = 0;
  for (const a of la) { while (j0 < lb.length && lb[j0].b.max.x < a.b.min.x - 50) j0++;
    for (let j = j0; j < lb.length && lb[j].b.min.x <= a.b.max.x; j++) { const b = lb[j]; if (b.b.max.x < a.b.min.x || a.k === b.k || !a.b.intersectsBox(b.b) || far(a.k, b.k)) continue; const id = a.k < b.k ? a.k + '|' + b.k : b.k + '|' + a.k; if (seen.has(id)) continue; seen.add(id); if (skip(a.k, b.k)) { skipped++; continue; } pairs.push([a.k, b.k]); } }
  clashJob = {stop:false, msg:'Testing ' + pairs.length + ' close pairs…', frac:0}; clashRes = null; renderMore();
  /* the triangles go to analyse/clash-worker.js once (world positions, temporary moves and explode ignored); results come back as pair indexes */
  const mi = new Map(), meshes = [], pi = new Int32Array(pairs.length * 2), idx = k => { let i = mi.get(k); if (i == null) { const T = worldTris(meshByKey.get(k), cache); i = meshes.length; mi.set(k, i); meshes.push({p:T.p, ix:new Uint32Array(T.ix)}); } return i; };
  pairs.forEach(([ka, kb], i) => { pi[i*2] = idx(ka); pi[i*2+1] = idx(kb); }); cache.clear();
  const rows = [], job = clashJob, take = hits => { for (const [i, k, d] of hits) if (!(ig.touching && k === 'clear' && d < 0.001)) rows.push({a:pairs[i][0], b:pairs[i][1], kind:k, d}); };
  const prog = m => { take(m.hits || []); job.frac = m.done / Math.max(1, m.total); job.msg = 'Tested ' + m.done + ' of ' + m.total + ' close pairs · ' + rows.length + ' found'; const pg = $('ckprog'), bar = $('ckbar'); if (pg) pg.textContent = job.msg; if (bar) bar.value = job.frac; };
  const msg = {meshes, pairs:pi, kind, tol, gap};
  let capped = false;
  if (pairs.length) { let done = null;
    try { done = await new Promise((ok, no) => { const w = new Worker(CKW_URL(), {type:'module'}); job.cancel = () => { w.terminate(); ok(null); };
        w.onmessage = e => { const m = e.data; if (m.type === 'prog') prog(m); else if (m.type === 'done') { w.terminate(); ok(m); } else { w.terminate(); no(new Error(m.message)); } };
        w.onerror = e => { e.preventDefault?.(); w.terminate(); no(Object.assign(new Error('the clash worker could not start'), {worker:true})); };
        w.postMessage(msg); }); }
    catch (err) { if (!err.worker) { clashJob = null; renderMore(); return toast('Clash test failed: ' + err.message); }
      console.warn('Clash worker unavailable, testing on the page', err); done = await (await import(CKW_URL())).runClashPairs(msg, prog, () => job.stop); }
    if (done) { take(done.hits); capped = done.capped; } }
  const stopped = clashJob.stop; clashJob = null;
  clashRes = {rows, capped, stopped, skipped, an:scopeName(clash.a), bn:scopeName(clash.b), kind, at:nowISO()};
  const c = ckMerge(rows, stopped); Object.assign(clashRes, c); clashRes.hadPrev = CK.runs.length > 1 || c.nAct > 0;
  toast((stopped ? 'Stopped · ' : '') + rows.length + (dup ? ' duplicate' + (rows.length === 1 ? '' : 's') : ' clash' + (rows.length === 1 ? '' : 'es')) + ' found');
  renderMore();
}

/* pick a saved test: its groups, settings and remembered clashes */
function ckPick(id) {
  CK.test = id || null; if (id && R3.ck.unseen?.[id] && !CK.autoRun) { delete R3.ck.unseen[id]; ckBadge(); } R3.ck.test = CK.test; r3Put('ckui', R3.ck); clashRes = null; CK.loaded = '';
  const t = ckTestOf(id);
  if (t) { const a = ckScope(t.a), b = ckScope(t.b); Object.assign(clash, {kind:t.kind || 'hard', tol:t.tol ?? '10', gap:t.gap ?? '50', exp:t.exp ?? 'IfcSlab'}); if (a) clash.a = a; if (b) clash.b = b; store.set('clash', clash);
    R3.ck.ignore = {...(t.ignore || {})}; R3.ck.group = [...(t.group || [])]; if (!a || !b) toast('Open ' + ckRefName(!a ? t.a : t.b) + ' to run this test'); }
  ckLoadState(true); renderMore(); ckLooks();
}

async function ckSaveTest(name) {
  const tests = ckTests().map(t => ({...t})), cur = tests.find(t => t.id === CK.test);
  const body = {a:ckRef(clash.a), b:ckRef(clash.b), kind:clash.kind, tol:clash.tol, gap:clash.gap, exp:clash.exp ?? 'IfcSlab', ignore:{...(R3.ck.ignore || {})}, group:[...(R3.ck.group || [])]};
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
    '<div class="r3row"><span class="mute">Test</span><select id="cktest" style="flex:1 1 160px">' + o('', 'Quick test (not saved)', CK.test || '') + tests.map(x => o(esc(x.id), esc(x.name) + ckStamp(x), CK.test)).join('') + '</select>' +
    (t ? '<button id="cksave" title="Save the settings below into this test">Save</button><button class="ic" id="ckdel" title="Delete this test and its clash history">✕</button>' : '') + '</div>' +
    (t ? '<div class="r3row"><span class="mute">Run by itself</span><select id="ckauto" style="flex:1 1 150px">' + CKAUTO.map(([v, l]) => o(v, l, t.auto || '')).join('') + '</select></div>' : '') +
    '<div class="r3row"><input id="ckname" placeholder="Name, e.g. Structure vs MEP" style="flex:1 1 140px"><button id="cksaveas">Save as new test</button></div>' +
    '<div class="row"><span class="mute" style="width:20px">A</span><select id="cka" style="flex:1">' + scopeOptions(clash.a) + '</select></div>' +
    (clash.kind === 'miss' || clash.kind === 'scan' ? '' : '<div class="row" style="margin-top:4px"><span class="mute" style="width:20px">B</span><select id="ckb" style="flex:1">' + scopeOptions(clash.b) + '</select></div>') +
    '<div class="row" style="margin-top:4px"><select id="ckk" style="flex:1"><option value="hard"' + (clash.kind === 'hard' ? ' selected' : '') + '>Hard: solids cut into each other</option><option value="clear"' + (clash.kind === 'clear' ? ' selected' : '') + '>Clearance: closer than a gap</option>' + o('dup', 'Duplicates: same class in the same place', clash.kind) + o('miss', 'Missing: gone since the last version, or per level', clash.kind) + o('scan', 'Scan vs model: elements off the point cloud', clash.kind) + '</select></div>' +
    (clash.kind === 'dup' ? '<div class="row" style="margin-top:4px"><span class="mute">Same when within (mm)</span><input id="cktol" inputmode="decimal" value="' + esc(clash.tol) + '" style="flex:0 1 80px"></div><p class="mute" style="margin:2px 0">Pick the same group for A and B to find copies inside one model.</p>' :
     clash.kind === 'scan' ? '<div class="row" style="margin-top:4px"><span class="mute">Off the scan by more than (mm)</span><input id="cktol" inputmode="decimal" value="' + esc(clash.tol) + '" style="flex:0 1 80px"></div><p class="mute" style="margin:2px 0">' + (R3.ov?.cloud ? 'Uses ' + esc(R3.ov.cloud.name) + ': each element of A whose nearest scan points are, on average, further than this, or mostly outside it, is listed (B is the cloud).' : 'Load a point cloud first (Analyse › Site overlay › Point cloud).') + '</p>' :
     clash.kind === 'miss' ? '<div class="row" style="margin-top:4px"><span class="mute">Expected on every level</span><input id="ckexp" value="' + esc(clash.exp ?? 'IfcSlab') + '" placeholder="IfcSlab, IfcWall" style="flex:1 1 120px"></div><p class="mute" style="margin:2px 0">Lists elements of the A models that were in the version before the open one and are gone now, and levels with none of the classes above.</p>' :
    '<div class="row" style="margin-top:4px">' + (clash.kind === 'hard' ? '<span class="mute">Ignore overlaps up to (mm)</span><input id="cktol" inputmode="decimal" value="' + esc(clash.tol) + '" style="flex:0 1 80px">' : '<span class="mute">Report items closer than (mm)</span><input id="ckgap" inputmode="decimal" value="' + esc(clash.gap) + '" style="flex:0 1 80px">') + '</div>') +
    (ckFam(clash.kind) !== 'clash' ? '' : '<div class="r3row"><span class="mute">Ignore</span><label class="chk"><input type="checkbox" data-ckig="system"' + (ig.system ? ' checked' : '') + '> same system</label><label class="chk"><input type="checkbox" data-ckig="type"' + (ig.type ? ' checked' : '') + '> same type</label><label class="chk"><input type="checkbox" data-ckig="touching"' + (ig.touching ? ' checked' : '') + '> touching (clearance)</label></div>') +
    '<div class="row" style="margin-top:6px">' + (clashJob ? '<button id="ckstop" class="danger">Cancel</button><progress id="ckbar" max="1" value="' + (clashJob.frac || 0) + '" style="flex:1 1 80px"></progress><span class="mute" id="ckprog">' + esc(clashJob.msg || 'Working…') + '</span>' : '<button id="ckgo" class="on">' + (CK.runs.length ? 'Run again' : 'Run clash test') + '</button>') + '</div>';
  const last = CK.runs[CK.runs.length - 1];
  if (last && !clashRes && !clashJob) { const now = r3VL().filter(L => L.visible).map(L => (L.doc.name || '') + ' V' + L.n).join(', ');
    h += '<p class="mute">Last run ' + esc(ckWhen(last.at)) + (last.auto ? ' (scheduled)' : '') + ' on ' + esc(last.models.join(', ')) + ': ' + last.counts.found + ' found.' + (now && now !== last.models.join(', ') ? ' <b class="r3warn">Other versions are open now: run again to update.</b>' : '') + '</p>'; }
  if (clashJob) return h;
  const r = clashRes;
  if (r) h += '<p class="mute">' + r.rows.length + (r.kind === 'miss' ? ' missing in ' + esc(r.an) + (r.notes?.length ? ' (' + esc(r.notes.join('; ')) + ')' : '') : r.kind === 'scan' ? ' element' + (r.rows.length === 1 ? '' : 's') + ' of ' + esc(r.an) + ' off the scan ' + esc(r.bn) : (r.kind === 'dup' ? ' duplicate' + (r.rows.length === 1 ? '' : 's') : ' clash' + (r.rows.length === 1 ? '' : 'es')) + ' between ' + esc(r.an) + ' and ' + esc(r.bn)) + (r.capped ? ' (very dense items were sampled, so a few may be missed)' : '') + (r.skipped ? '; ' + r.skipped + ' pair(s) skipped by the ignore rules' : '') + '.' +
    (r.stopped ? ' Stopped before every pair was tested.' : '') + ' ' + r.nNew + ' new, ' + r.nAct + ' active' + (r.stopped ? '' : ', ' + r.nRes + ' resolved since the last run') + '.</p>';
  h += ckOverviewHtml();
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
    return '<div class="mkrow ckrow' + (R3.ck.cur === x.id ? ' sel' : '') + (x.gone ? ' done' : '') + '" data-ckid="' + esc(x.id) + '"><button class="op"' + (i >= 0 ? ' data-ckgo="' + i + '"' : ' disabled') + '><b><span style="color:#e11d48">' + esc(nm(x, 'a')) + '</span>' + (ckSingle(x) ? '' : ' × <span style="color:#16a34a">' + esc(nm(x, 'b')) + '</span>') +
      '<span class="r3b ' + stc(x.st) + '">' + esc((CKST.find(s => s[0] === x.st) || ['', x.st])[1]) + '</span>' + (x.pri && x.pri !== 'normal' ? '<span class="r3b ' + (x.pri === 'low' ? 'ok' : 'new') + '">' + esc(x.pri) + '</span>' : '') + '</b>' +
      '<span>' + esc([ckSingle(x) ? (x.kind === 'gone' ? [ckRecSide(x, 'a').cls, x.level].filter(Boolean).join(', ') : '') : (A?.userData.cls || ckRecSide(x, 'a').cls || '') + ' × ' + (B?.userData.cls || ckRecSide(x, 'b').cls || ''), clashWord(x), x.who ? '→ ' + x.who : '', x.st === 'resolved' && x.at ? 'resolved ' + fmtDate(x.at) : ''].filter(Boolean).join(' · ')) + '</span></button>' +
      (i >= 0 && x.a ? '<button class="ic" data-ckc="' + i + '" title="Save this clash as an issue (an open comment with a picture)"' + (x.cmt ? ' disabled' : '') + '>' + (x.cmt ? '#' + x.cmt : 'Issue') + '</button>' : '') + '<button class="ic" data-ckmenu="' + esc(x.id) + '" title="Status, priority, assignee" aria-label="More">⋯</button></div>'; };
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
    const t = e.target, m = {cka:'a', ckb:'b', ckk:'kind', cktol:'tol', ckgap:'gap', ckexp:'exp'}[t.id];
    if (m) { clash[m] = t.value; if (m === 'kind' && t.value === 'scan' && !(parseFloat(clash.tol) >= 20)) clash.tol = String(Math.round((R3.ov?.tol || 0.03) * 1000)); store.set('clash', clash);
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
    else if (t.id === 'ckstop' && clashJob) { clashJob.stop = true; clashJob.cancel?.(); }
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
      R3.ckIssSure = false; const todo = clashRes.rows.filter(x => x.a && x.b && !x.cmt && ckOpen(x.st)).slice(0, 100); let n = 0;
      for (const x of todo) { if (!clashRes) break; await clashComment(x); n++; if (n % 5 === 0) toast('Saved ' + n + ' of ' + todo.length + ' issues…'); }
      toast(n + ' issue' + (n === 1 ? '' : 's') + ' saved'); renderMore();
    }
  });
}

/* ---------- clash matrix, level / zone breakdown and trend ----------
   The matrix reads every saved test of the project (CK.all: test id → {items, runs}), so each cell is the open clashes of the saved test
   for that pair of models. Disciplines come from the model name, else the class (r3Trade rules). */
async function ckLoadAll(force) {
  const p = r3Proj(); if (CK.allP === p && !force) return; CK.allP = p; const all = new Map(); await null; // let the caller's render finish first
  for (const t of ckTests()) { const sid = p + '__' + t.id; let d = r3Get('ckst.' + sid, null);
    if (db) try { const s = await db.doc('clashes/' + sid).get(); const v = s?.exists === false ? null : typeof s?.data === 'function' ? s.data() : null; if (v && (!d || String(v.updatedAt || '') >= String(d.updatedAt || ''))) d = v; } catch {}
    all.set(t.id, {items:d?.items || {}, runs:d?.runs || []}); }
  if (CK.allP === p) { CK.all = all; r3Rerender('clash'); }
}

const ckAllOf = id => id === CK.test ? {items:Object.fromEntries(CK.state), runs:CK.runs} : CK.all?.get(id);
const ckOpenN = items => Object.values(items || {}).filter(r => ckOpen(r.st)).length;

function ckTradeOf(side) {
  const nm = ckModelName(side.model); for (const [re, t] of R3TRADE) if (re.test(nm)) return t;
  for (const [re, t] of R3TRADECLS) if (re.test(side.cls || '')) return t; return 'Other';
}

function ckMatrixHtml() {
  if (CK.allP !== r3Proj()) { ckLoadAll(); return '<p class="mute">Reading the saved tests…</p>'; }
  const tests = ckTests(), by = R3.ck.mx || 'model';
  let h = '<div class="r3row"><span class="mute">Rows and columns</span><select id="ckmxby" style="flex:0 1 140px"><option value="model"' + (by === 'model' ? ' selected' : '') + '>Models</option><option value="trade"' + (by === 'trade' ? ' selected' : '') + '>Disciplines</option></select></div>';
  if (by === 'model') {
    const ms = r3VL().map(L => ({id:L.doc.id || L.doc.name || '', name:L.doc.name || 'Model'})); if (!ms.length) return h + '<p class="mute">Open the models to compare.</p>';
    const cell = (a, b) => tests.find(t => { const x = t.a?.slice(3), y = t.b?.slice(3); return t.a?.startsWith('md:') && t.b?.startsWith('md:') && ((x === a.id && y === b.id) || (x === b.id && y === a.id)); });
    h += '<div class="qtab"><table class="r3t ckmx"><tr><th></th>' + ms.map(m => '<th class="n" title="' + esc(m.name) + '">' + esc(m.name.slice(0, 14)) + '</th>').join('') + '</tr>' +
      ms.map((a, i) => '<tr><th title="' + esc(a.name) + '">' + esc(a.name.slice(0, 18)) + '</th>' + ms.map((b, j) => { if (j < i) return '<td></td>'; const t = cell(a, b), s = t && ckAllOf(t.id), n = s ? ckOpenN(s.items) : null;
        return '<td class="n"><button class="ic' + (n ? ' r3bad' : '') + '" data-ckmx="' + i + '|' + j + '" title="' + (t ? esc(t.name) + ': open it' + (s?.runs.length ? '' : ' (not run yet)') : 'No saved test for this pair: set it up') + '">' + (t ? (s?.runs.length ? n : '–') : '＋') + '</button></td>'; }).join('') + '</tr>').join('') + '</table></div>' +
      '<p class="mute" style="margin:2px 0">Each cell is the open clashes of the saved test for that pair (the diagonal is a model against itself). ＋ sets up a test for the pair; save it to keep it in the matrix.</p>';
    CK.mxModels = ms;
  } else {
    const tally = new Map(), ts = new Set();
    for (const t of tests) for (const r of Object.values(ckAllOf(t.id)?.items || {})) { if (!ckOpen(r.st)) continue; const a = ckTradeOf(r.a), b = ckTradeOf(r.b), k = a < b ? a + '|' + b : b + '|' + a; ts.add(a); ts.add(b); tally.set(k, (tally.get(k) || 0) + 1); }
    const tl = [...ts].sort(); if (!tl.length) return h + '<p class="mute">No open clashes in the saved tests.</p>';
    h += '<div class="qtab"><table class="r3t ckmx"><tr><th></th>' + tl.map(t => '<th class="n">' + esc(t) + '</th>').join('') + '</tr>' + tl.map((a, i) => '<tr><th>' + esc(a) + '</th>' + tl.map((b, j) => { if (j < i) return '<td></td>'; const n = tally.get(a < b ? a + '|' + b : b + '|' + a) || 0; return '<td class="n' + (n ? ' r3bad' : '') + '">' + (n || '') + '</td>'; }).join('') + '</tr>').join('') + '</table></div>' +
      '<p class="mute" style="margin:2px 0">Open clashes across all saved tests, by the discipline of each item (from its model name, else its class).</p>';
  }
  return h;
}

/* open clashes of the current test by level and by zone (room) */
function ckWhereRows() {
  const out = []; for (const [what, f] of [['Level', r => r.level || '(no level)'], ['Zone', r => r.room || '(no room)']]) {
    const m = new Map(); for (const r of CK.state.values()) { const k = f(r), o = m.get(k) || m.set(k, {what, where:k, new:0, active:0, reviewed:0, approved:0, resolved:0}).get(k); o[r.st] = (o[r.st] || 0) + 1; }
    for (const o of m.values()) { o.open = o.new + o.active + o.reviewed; out.push(o); } }
  return out.sort((a, b) => a.what.localeCompare(b.what) || b.open - a.open);
}
const CKWHERE_COLS = [{k:'what', t:'By'}, {k:'where', t:'Level or zone'}, {k:'open', t:'Open', num:true}, {k:'new', t:'New', num:true}, {k:'active', t:'Active', num:true}, {k:'reviewed', t:'Reviewed', num:true}, {k:'approved', t:'Approved', num:true}, {k:'resolved', t:'Resolved', num:true}];

function ckWhereHtml() {
  const rs = ckWhereRows(); if (!rs.length) return '<p class="mute">Run the test first.</p>';
  return '<table class="r3t"><tr><th>By</th><th>Level or zone</th><th class="n">Open</th><th class="n">New</th><th class="n">Resolved</th></tr>' + rs.slice(0, 40).map(o => '<tr><td>' + o.what + '</td><td>' + esc(o.where) + '</td><td class="n' + (o.open ? ' r3bad' : '') + '">' + o.open + '</td><td class="n">' + o.new + '</td><td class="n">' + o.resolved + '</td></tr>').join('') + '</table>' +
    '<div class="r3row"><button id="ckwheretbl">Open as table</button></div>';
}

/* found, new and resolved per run, oldest first, with bars scaled to the largest run */
function ckTrendHtml() {
  const rs = CK.runs.slice(-10); if (!rs.length) return '<p class="mute">No runs yet.</p>';
  const mx = Math.max(1, ...rs.map(r => r.counts.found)), bar = (n, c) => '<span style="display:inline-block;height:8px;width:' + Math.round(60 * n / mx) + 'px;background:' + c + ';border-radius:2px;vertical-align:middle;margin-right:4px"></span>';
  return '<table class="r3t"><tr><th>Run</th><th>Found</th><th class="n">New</th><th class="n">Resolved</th></tr>' + rs.map(r => '<tr><td title="' + esc((r.models || []).join(', ')) + '">' + esc(fmtDate(r.at)) + '</td><td>' + bar(r.counts.found, '#f59e0b') + r.counts.found + '</td><td class="n">' + r.counts.new + '</td><td class="n r3good">' + r.counts.resolved + '</td></tr>').join('') + '</table>' +
    (rs.length > 1 ? '<p class="mute" style="margin:2px 0">Since the first run shown: ' + (rs[rs.length - 1].counts.found - rs[0].counts.found >= 0 ? '+' : '') + (rs[rs.length - 1].counts.found - rs[0].counts.found) + ' found.</p>' : '');
}

function ckOverviewHtml() {
  const op = R3.ck.ov || {}, sec = (k, t, body) => '<details class="r3g" data-ckov="' + k + '"' + (op[k] ? ' open' : '') + '><summary>' + t + '</summary>' + (op[k] ? body() : '') + '</details>';
  return sec('mx', 'Clash matrix', ckMatrixHtml) + (CK.state.size ? sec('where', 'By level and zone', ckWhereHtml) + sec('trend', 'Trend across runs', ckTrendHtml) : '');
}

function wire_analyse_clash_4() {
  $('p-more').addEventListener('toggle', e => { const d = e.target.closest?.('[data-ckov]'); if (!d) return; const k = d.dataset.ckov; if (!!(R3.ck.ov ||= {})[k] === d.open) return; R3.ck.ov[k] = d.open; r3Put('ckui', R3.ck); if (d.open) { if (k === 'mx') CK.allP = null; renderMore(); } }, true);
  $('p-more').addEventListener('change', e => { if (e.target.id === 'ckmxby') { R3.ck.mx = e.target.value; r3Put('ckui', R3.ck); renderMore(); } });
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'ckwheretbl') tableOpen({id:'clashwhere', title:'Clashes by level and zone', cols:CKWHERE_COLS, rows:ckWhereRows(), file:'Clashes_by_level_zone'});
    else if (t.dataset.ckmx) { const [i, j] = t.dataset.ckmx.split('|').map(Number), a = CK.mxModels?.[i], b = CK.mxModels?.[j]; if (!a || !b) return;
      const tt = ckTests().find(x => x.a?.startsWith('md:') && x.b?.startsWith('md:') && ((x.a.slice(3) === a.id && x.b.slice(3) === b.id) || (x.a.slice(3) === b.id && x.b.slice(3) === a.id)));
      if (tt) { ckPick(tt.id); toast('Opened ' + tt.name + (ckAllOf(tt.id)?.runs.length ? '' : '; press Run clash test')); }
      else { ckPick(''); clash.a = ckScope('md:' + a.id) || clash.a; clash.b = ckScope('md:' + b.id) || clash.b; store.set('clash', clash); renderMore(); const n2 = $('ckname'); if (n2) { n2.value = a.name + ' vs ' + b.name; n2.focus(); } toast('Set up: ' + a.name + ' vs ' + b.name + '. Save as new test, then run it'); } }
  });
}

/* ---------- missing: elements gone since the previous version, and levels without an expected class ----------
   No geometry is involved, so this runs on the page: each A model's current file and the file of the version before it
   are read for their elements (GlobalId, name, class, level), the older one opened and closed again without building shapes. */
const CK_NOT_EL = /^Ifc(Project|Site|Building|BuildingStorey|Space|SpatialZone|Zone|OpeningElement|VoidingFeature|Grid|Annotation|Port|DistributionPort|VirtualElement|Facility|FacilityPart|Bridge|Road|Railway|Marine)$/i;
const ckSafeId = s => String(s).replace(/[./]/g, '_');

function ckRoster(M) {
  const sto = new Map(), lv = new Map(), els = new Map(), line = id => { try { return ifc.GetLine(M, id, false); } catch { return null; } };
  for (const id of locIds(M, WebIFC.IFCBUILDINGSTOREY)) { const l = line(id); if (l) sto.set(id, String(val(l.Name) || val(l.LongName) || 'Level #' + id)); }
  for (const rid of locIds(M, WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE)) { const r = line(rid), s = r && sto.get(locRef(r.RelatingStructure)); if (s) for (const o of [].concat(r.RelatedElements || [])) lv.set(locRef(o), s); }
  /* parts of an assembly (curtain wall panels, stair flights) take the assembly's level */
  for (const rid of locIds(M, WebIFC.IFCRELAGGREGATES)) { const r = line(rid), s = r && lv.get(locRef(r.RelatingObject)); if (s) for (const o of [].concat(r.RelatedObjects || [])) if (!lv.has(locRef(o))) lv.set(locRef(o), s); }
  let ids = []; try { const v = ifc.GetLineIDsWithType(M, WebIFC.IFCPRODUCT, true); for (let i = 0; i < v.size(); i++) ids.push(v.get(i)); } catch { ids = []; }
  for (const id of ids) { let cls; try { cls = prettyClass(ifc.GetNameFromTypeCode(ifc.GetLineType(M, id))); } catch { continue; } if (CK_NOT_EL.test(cls)) continue;
    const l = line(id), g = l && val(l.GlobalId); if (g) els.set(String(g), {name:String(val(l.Name) || ''), cls, level:lv.get(id) || ''}); }
  return {els, levels:[...new Set(sto.values())]};
}

/* scan vs model: elements of A whose nearest point cloud points are off the model (from the point cloud deviation check, analyse/point-clouds.js) */
async function runScanClash() {
  const keys = new Set(scopeKeys(clash.a)); if (!keys.size) return toast('Group A has no items');
  const tol = mmToM(clash.tol, 0.03); await ckLoadState();
  clashJob = {stop:false, msg:'Comparing the point cloud with the model…', frac:0}; clashRes = null; renderMore(); const job = clashJob;
  let res; try { res = await pcScanClashEls(tol, () => job.stop, m => { job.msg = m; const pg = $('ckprog'); if (pg) pg.textContent = m; }); } catch (err) { clashJob = null; renderMore(); return toast(err.message); }
  const stopped = job.stop || !res; clashJob = null; if (!res) { renderMore(); return; }
  const rows = res.els.filter(e => keys.has(e.k)).map(e => { const sd = ckSide(e.k);
    return {id:ckSafeId('scan:' + sd.model + ':' + (sd.guid || e.k)), kind:'scan', a:e.k, b:null, d:Math.abs(e.max), rec:{a:sd, b:{model:'', guid:'', name:res.cloud, cls:'Point cloud'}, level:locOf(e.k)?.level || entryOf(e.k).Storey || '', room:locOf(e.k)?.rooms[0] || '', system:ckSystem(e.k),
      dev:{mean:+e.mean.toFixed(4), max:+e.max.toFixed(4), ok:+e.ok.toFixed(3), n:e.n, tol, cloud:res.cloud}}}; });
  clashRes = {rows, capped:false, stopped, skipped:0, an:scopeName(clash.a), bn:res.cloud, kind:'scan', at:nowISO()};
  const c = ckMerge(rows, stopped); for (const x of rows) { x.d = Math.abs(x.dev?.max || 0); const r = CK.state.get(x.id); if (r) r.d = +x.d.toFixed(4); } ckSaveState(); Object.assign(clashRes, c); clashRes.hadPrev = CK.runs.length > 1 || c.nAct > 0;
  toast((stopped ? 'Stopped · ' : '') + rows.length + ' element' + (rows.length === 1 ? '' : 's') + ' off the scan'); renderMore();
}

async function runMissing() {
  const Ls = [...new Set(scopeKeys(clash.a).map(k => parseKey(k).L).filter(Boolean))]; if (!Ls.length) return toast('Group A has no models');
  await ckLoadState();
  const exp = String(clash.exp ?? 'IfcSlab').split(/[,;\s]+/).map(s => s.trim()).filter(Boolean).map(s => /^ifc/i.test(s) ? s : 'Ifc' + s);
  clashJob = {stop:false, msg:'Reading the models…', frac:0}; clashRes = null; renderMore();
  const job = clashJob, rows = [], notes = [];
  for (const [i, L] of Ls.entries()) { if (job.stop) break;
    const step = m => { job.msg = m; job.frac = i / Ls.length; const pg = $('ckprog'), bar = $('ckbar'); if (pg) pg.textContent = m; if (bar) bar.value = job.frac; };
    const nm = L.doc.name || 'Model', mid = L.doc.id || L.doc.name || '';
    step('Reading ' + nm + ' V' + L.n + '…'); await sleep(20);
    const cur = ckRoster(L.modelID);
    if (exp.length) { const have = new Map(); for (const e of cur.els.values()) if (e.level) (have.get(e.level) || have.set(e.level, new Set()).get(e.level)).add(e.cls.toLowerCase());
      for (const lv of cur.levels) for (const c of exp) if (!have.get(lv)?.has(c.toLowerCase()))
        rows.push({id:ckSafeId('nocls:' + mid + ':' + lv + ':' + c.toLowerCase()), kind:'nocls', rec:{a:{model:mid, guid:'', name:lv, cls:'IfcBuildingStorey'}, b:{model:mid, guid:'', name:'', cls:c}, level:lv, room:'', system:''}}); }
    const prev = L.doc.localBuf ? null : versionsOf(L.doc).filter(v => v.n < L.n).sort((a, b) => b.n - a.n)[0];
    if (!prev) { notes.push(nm + ' V' + L.n + ' has no earlier version to compare'); continue; }
    step('Reading ' + nm + ' V' + prev.n + '…'); await sleep(20);
    let buf; try { buf = (await mcGet(prev.assetId))?.buf || await fetchAsset(prev.assetId); } catch (err) { notes.push(nm + ' V' + prev.n + ' could not be read (' + err.message + ')'); continue; }
    if (job.stop) break;
    let old = null; const M = ifc.OpenModel(new Uint8Array(buf), {COORDINATE_TO_ORIGIN:true}); try { old = ckRoster(M); } finally { ifc.CloseModel(M); }
    for (const [g, e] of old.els) if (!cur.els.has(g))
      rows.push({id:ckSafeId('gone:' + mid + ':' + g), kind:'gone', prev:'V' + prev.n, rec:{a:{model:mid, guid:g, name:e.name, cls:e.cls}, b:{model:mid, guid:'', name:'', cls:''}, level:e.level, room:'', system:''}});
  }
  const stopped = job.stop; clashJob = null;
  clashRes = {rows, capped:false, stopped, skipped:0, an:scopeName(clash.a), bn:'', kind:'miss', at:nowISO(), notes};
  const c = ckMerge(rows, stopped); Object.assign(clashRes, c); clashRes.hadPrev = CK.runs.length > 1 || c.nAct > 0;
  toast((stopped ? 'Stopped · ' : '') + rows.length + ' missing found'); renderMore();
}

/* ---------- scheduled runs ----------
   The app runs only while it is open, so a saved test can run by itself: when a newer version of a model it covers is open,
   or once a day / week when the project is opened (if its last run is older than that). Due tests run one after another
   in the clash worker while the clash panel is closed; new clashes found that way show as a badge on the Clashes button. */
const CKAUTO = [['', 'Manual only'], ['version', 'When a newer version is open'], ['daily', 'Daily, when the project is open'], ['weekly', 'Weekly, when the project is open']];
const ckWhen = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString(undefined, {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'}); };
function ckStamp(t) {
  const r = ckAllOf(t.id)?.runs?.slice(-1)[0], n = R3.ck.unseen?.[t.id] || 0;
  return (r ? ' · ran ' + ckWhen(r.at) : '') + (n ? ' · ' + n + ' new' : '') + (t.auto ? ' ⟳' : '');
}
function ckBadge() {
  const p = r3Proj(), n = ckTests().reduce((s, t) => s + (R3.ck.unseen?.[t.id] || 0), 0);
  document.querySelectorAll('[data-tool="more:clash"]').forEach(b => { let e = b.querySelector('.ckbadge'); if (!n) { e?.remove(); return; }
    if (!e) { e = document.createElement('span'); e.className = 'ckbadge'; e.style.cssText = 'margin-left:4px;padding:0 5px;border-radius:8px;background:#e11d48;color:#fff;font-size:10.5px;font-weight:600;line-height:15px'; b.appendChild(e); }
    e.textContent = n; e.title = n + ' new clash' + (n === 1 ? '' : 'es') + ' from scheduled runs in ' + p; });
}
/* model name → highest version open now, and in a run's model list ("Name V3") */
const ckVers = list => { const m = new Map(); for (const s of list) { const x = /^(.*) V(\d+)$/.exec(s); if (x) m.set(x[1], Math.max(m.get(x[1]) || 0, +x[2])); } return m; };
function ckDue(t, now) {
  const r = ckAllOf(t.id)?.runs?.slice(-1)[0]; if (!t.auto) return false; if (!r) return true;
  if (t.auto === 'daily' || t.auto === 'weekly') return Date.now() - Date.parse(r.at) > (t.auto === 'daily' ? 864e5 : 7 * 864e5);
  const was = ckVers(r.models || []); for (const [nm, n] of ckVers(now)) if (n > (was.get(nm) || 0)) return true; return false;
}
async function ckAutoCheck() {
  if (clashJob || CK.autoRun || !views.length || (typeof loading !== 'undefined' && loading)) return;
  if (moreSec === 'clash' && !$('p-more')?.hidden) return; // not while the person is looking at the clash panel
  const p = r3Proj(), tests = ckTests().filter(t => t.auto); if (!tests.length) return;
  if (CK.allP !== p || !CK.all) { ckLoadAll(); return; }
  const now = r3VL().filter(L => L.visible).map(L => (L.doc.name || '') + ' V' + L.n), sig = p + '|' + now.join(',');
  const due = tests.filter(t => !CK.autoTried.has(t.id + '|' + sig) && ckScope(t.a) && t.kind !== 'scan' && (t.kind === 'miss' || ckScope(t.b)) && ckDue(t, now)); if (!due.length) return;
  CK.autoRun = true; const prev = CK.test, prevClash = {...clash}, prevUi = {ignore:{...(R3.ck.ignore || {})}, group:[...(R3.ck.group || [])]}; let found = 0;
  try {
    for (const t of due) { CK.autoTried.add(t.id + '|' + sig); if (moreSec === 'clash' && !$('p-more')?.hidden) break;
      ckPick(t.id); await runClash(); const r = clashRes; if (!r || r.stopped) continue;
      const last = CK.runs[CK.runs.length - 1]; if (last) { last.auto = true; ckSaveState(); }
      if (r.nNew) { (R3.ck.unseen ||= {})[t.id] = (R3.ck.unseen[t.id] || 0) + r.nNew; found += r.nNew; } }
  } catch (err) { console.warn('Scheduled clash run', err); }
  finally { ckPick(prev); if (!prev) Object.assign(R3.ck, prevUi); Object.assign(clash, prevClash); store.set('clash', clash); CK.autoRun = false; r3Put('ckui', R3.ck); ckBadge(); }
  toast('Scheduled clash run' + (due.length > 1 ? 's' : '') + ': ' + due.map(t => t.name).join(', ') + (found ? ' · ' + found + ' new' : ' · nothing new'));
}
function wire_analyse_clash_5() {
  CK.autoTried = new Set();
  $('p-more').addEventListener('change', async e => { if (e.target.id !== 'ckauto' || !CK.test) return;
    const tests = ckTests().map(t => t.id === CK.test ? {...t, auto:e.target.value} : t); await ckSaveTests(tests);
    toast(e.target.value ? 'This test now runs by itself: ' + CKAUTO.find(x => x[0] === e.target.value)[1].toLowerCase() : 'This test runs only when you press Run'); renderMore(); });
  setInterval(() => { ckBadge(); ckAutoCheck(); }, 10000);
}
