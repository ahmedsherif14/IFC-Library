'use strict';
/* model/load.js: web-ifc loading, open / switch version */

/* ================= web-ifc loading ================= */
let ifc;

function wire_model_load() {
  ifc = new WebIFC.IfcAPI();
  ifc.SetWasmPath(new URL('./lib/', location.href).href, true);
  ready = ifc.Init(undefined, true);
  $('vsel').onchange = () => active && switchVersion(active, +$('vsel').value);
}

let ready;

const val = x => { const v = x == null ? '' : typeof x === 'object' ? (x.value ?? (Array.isArray(x) ? x.map(val).join(', ') : '')) : x; return typeof v === 'string' && v.includes('\\') ? decStep(v) : v; };

/* IFC class names in their schema spelling (IfcBuildingStorey), from web-ifc's schema classes. clsOld is the spelling used
   before 17 Dec 2026 (IfcBuildingstorey): saved data that was keyed by class name falls back to it */
const clsOld = t => { const s = String(t || ''); return s.toUpperCase().startsWith('IFC') ? 'Ifc' + s.slice(3).toLowerCase().replace(/^\w/, c => c.toUpperCase()) : s; };
let clsCase = null;
const prettyClass = t => { const s = String(t || ''); if (!s.toUpperCase().startsWith('IFC')) return s;
  if (!clsCase && window.WebIFC) { clsCase = new Map(); for (const ns of ['IFC2X3', 'IFC4', 'IFC4X3']) for (const k of Object.keys(WebIFC[ns] || {})) if (/^Ifc/.test(k)) clsCase.set(k.toUpperCase(), k); }
  return clsCase?.get(s.toUpperCase()) || clsOld(s); };

const ifcClass = (L, id) => { try { return prettyClass(ifc.GetNameFromTypeCode(ifc.GetLineType(L.modelID, id))); } catch { return 'Unknown'; } };

const lineOf = (L, id) => { try { return ifc.GetLine(L.modelID, id, false); } catch { return {}; } };

const nameOf = (L, id) => val(lineOf(L, id).Name) || ifcClass(L, id) + ' #' + id;

const labelOf = L => (L.doc.name || 'Model') + ' V' + L.n;

/* recent files kept in memory so switching back is instant: at most 6 files and about 400 MB */
const bufCache = new Map(), BUF_MAX = 6, BUF_BYTES = 400 * 1048576;

function cachePut(id, buf) {
  bufCache.delete(id); bufCache.set(id, buf);
  let tot = 0; for (const b of bufCache.values()) tot += b.length;
  for (const [k, b] of bufCache) { if (bufCache.size <= 1 || (bufCache.size <= BUF_MAX && tot <= BUF_BYTES)) break; bufCache.delete(k); tot -= b.length; }
}

/* ifcZIP support: .ifczip / .zip holding an .ifc; stored compressed as base64 text (assets accept text only) */
const IFC_RE = /\.(ifc|ifczip|zip)$/i;

const isZip = b => b.length > 3 && b[0] === 0x50 && b[1] === 0x4B && b[2] === 3 && b[3] === 4;

const isB64Zip = b => b.length > 3 && b[0] === 0x55 && b[1] === 0x45 && b[2] === 0x73 && b[3] === 0x44;

 // "UEsD"
function b64ToBytes(u8) { const s = new TextDecoder().decode(u8).replace(/\s+/g, ''), bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

function bytesToB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

function unpackIfc(buf, name) {
  const zip = isZip(buf) ? buf : isB64Zip(buf) ? b64ToBytes(buf) : null;
  if (!zip) return {buf, name};
  const files = window.fflate.unzipSync(zip, {filter: f => /\.ifc$/i.test(f.name)}), k = Object.keys(files)[0];
  if (!k) return {buf, name};
  return {buf: files[k], name: k.split('/').pop()};
}

async function readIfcFile(f) {
  if (!IFC_RE.test(f.name)) throw new Error('Use an .ifc, .ifczip or .zip file');
  const u = unpackIfc(new Uint8Array(await f.arrayBuffer()), f.name);
  if (!/ISO-10303-21/.test(new TextDecoder().decode(u.buf.subarray(0, 200)))) throw new Error('That file is not an IFC (STEP) file');
  return {buf:u.buf, name:/\.ifc$/i.test(u.name) ? u.name : f.name.replace(/\.(ifczip|zip)$/i, '.ifc')};
}

async function fetchAsset(assetId, onProg, signal) {
  if (bufCache.has(assetId)) return bufCache.get(assetId);
  if (!safeId(assetId)) throw new Error('This version has no file attached');
  const res = await fetch('/_blob/' + assetId, signal ? {signal} : undefined); if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0, rd = res.body.getReader(), chunks = []; let got = 0;
  for (;;) { const {done, value} = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProg?.(got, total); }
  let buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  buf = unpackIfc(buf).buf;
  cachePut(assetId, buf); return buf;
}

/* ---------- geometry worker (js/model/geo-worker.js) ----------
   One shared worker builds mesh buffers away from the page. Cancel ends it; the next load starts a new one.
   If a worker can't start here (page security rules), the same code runs on the page instead, as before. */
const GEO_URL = () => new URL('./js/model/geo-worker.js', location.href).href;

let geoW = null, geoReady = null, geoOff = false, geoJob = 0, geoPending = null;

function geoKill() {
  if (geoPending) { const r = geoPending; geoPending = null; r(new Error('cancelled')); }
  try { geoW?.terminate(); } catch {}
  geoW = null; geoReady = null;
}

function geoWorker() {
  if (geoOff) return Promise.resolve(false);
  if (geoReady) return geoReady;
  let w; try { w = geoW = new Worker(GEO_URL(), {type:'module'}); } catch (e) { geoOff = true; console.warn('Geometry worker unavailable, building on the page', e); return Promise.resolve(false); }
  geoReady = new Promise(res => {
    const to = setTimeout(() => res(false), 20000);
    w.addEventListener('message', function f(e) { if (e.data?.t === 'ready' || e.data?.t === 'fail') { clearTimeout(to); w.removeEventListener('message', f); res(e.data.t === 'ready'); } });
    w.addEventListener('error', e => { e.preventDefault?.(); clearTimeout(to); res(false); if (geoPending) { const r = geoPending; geoPending = null; r(new Error('the geometry worker stopped')); } });
  }).then(ok => { if (!ok && geoW === w) { geoKill(); geoOff = true; console.warn('Geometry worker did not start, building on the page'); } return ok; });
  return geoReady;
}

/* build in the worker: resolves with the coordination matrix; records arrive through onChunk */
function geoBuild(buf, onChunk, onProg) {
  return new Promise((res, rej) => {
    const w = geoW, job = ++geoJob, copy = buf.slice();
    const f = e => { const m = e.data; if (m?.job !== job) return;
      if (m.t === 'chunk') onChunk(m.recs); else if (m.t === 'prog') onProg(m.f);
      else { w.removeEventListener('message', f); geoPending = null; m.t === 'done' ? res(m.coord) : rej(new Error(m.msg)); } };
    w.addEventListener('message', f); geoPending = rej;
    w.postMessage({t:'build', job, buf:copy.buffer}, [copy.buffer]);
  });
}

let geoMod = null;

/* the page fallback: the same builder, run with the page's own web-ifc */
async function geoBuildHere(modelID, onChunk, onProg, stop) {
  geoMod ||= import(GEO_URL());
  const {buildParts} = await geoMod;
  return buildParts(ifc, modelID, {onChunk, onProg, stop});
}

const cancelled = () => Object.assign(new Error('Loading cancelled'), {cancelled:true});

/* fresh: place this model by its own origin (a version switch of the only model), the caller adopts L.anchor0 */
async function loadModel(doc, n, role = 'view', fresh = false) {
  const ver = verOf(doc, n); if (!ver) throw new Error('No file in this entry');
  const stop = ldStop, halt = () => { if (stop?.cancelled) throw cancelled(); };
  /* opened before in this browser: the cache has the file and the built geometry (model/model-cache.js) */
  const hit = doc.localBuf ? null : await mcGet(ver.assetId);
  halt();
  const buf = doc.localBuf || hit?.buf || await fetchAsset(ver.assetId, (g,t) => { const all = t || ver.storedBytes || ver.sizeBytes, f = all ? Math.min(1, g/all) : null; veil(ldTitle('Downloading ' + (doc.name || '') + ' V' + ver.n + '…'), fmtSize(g) + (ldMulti && f != null ? ' · all models ' + Math.round(ldOverall(f * 0.3) * 100) + '%' : ''), f); }, stop?.ctl.signal);
  halt();
  const nm0 = (doc.name || '') + ' V' + ver.n, prog = (stage, f) => { const o = ldOverall(0.3 + 0.7 * f); veil(ldTitle(stage), nm0 + (ldMulti ? ' · all models ' + Math.round(o * 100) + '%' : ''), f); };
  await ready; prog('Building geometry…', 0); await new Promise(r => setTimeout(r, 30));
  /* the worker starts on its copy first, then the page opens its own copy for names and properties (no geometry) */
  const recs = hit ? hit.recs : [], onChunk = r => { for (const x of r) recs.push(x); }, onProg = f => prog('Building geometry…', 0.85 * f);
  if (hit) prog('Opening from this browser’s cache…', 0.5);
  const useW = !hit && await geoWorker(); halt();
  const job = useW ? geoBuild(buf, onChunk, onProg) : null;
  job?.catch(() => {});
  const modelID = ifc.OpenModel(new Uint8Array(buf), {COORDINATE_TO_ORIGIN:true});
  const L = {k:++kSeq, doc, n:ver.n, ver, modelID, group:new THREE.Group(), meshes:new Map(), visible:true, ghost:false, role, guids:null};
  try {
    /* if the worker fails on this file, build it on the page instead before giving up */
    const here = () => geoBuildHere(modelID, onChunk, onProg, () => stop?.cancelled);
    const coord = hit ? hit.coord : job ? await job.catch(e => { if (stop?.cancelled) throw e; console.warn('Worker build failed, building on the page', e); recs.length = 0; return here(); }) : await here();
    halt();
    L.worker = !!job; L.cached = !!hit;
    if (!hit && !doc.localBuf) mcPut(ver.assetId, buf, coord, recs);   // copies the buffers now, before anything can recolour them
    return await buildModel(L, coord, recs, prog, halt, fresh);
  }
  catch (err) { /* a model that fails or is cancelled half way is closed, so it does not keep memory or leave meshes behind */
    for (const [, m] of L.meshes) { meshByKey.delete(m.userData.key); m.geometry?.dispose(); }
    try { ifc.CloseModel(modelID); } catch {}
    if (!views.length) anchor = null;
    if (err.cancelled || stop?.cancelled) throw cancelled();
    throw new Error('Could not build ' + (doc.name || 'the model') + ' V' + ver.n + ': ' + (err.message || err));
  }
}

/* turn the built records into meshes on the page (light work: buffers and boxes come ready) */
async function buildModel(L, coord, recs, prog, halt, fresh) {
  const {doc} = L;
  prog('Building geometry…', 0.87);
  const M = new THREE.Matrix4().fromArray(coord);
  if (!anchor && !fresh) anchor = M.clone();
  const A = fresh ? M.clone() : anchor; L.anchor0 = A;
  L.coord = M.clone(); L.group.matrixAutoUpdate = false; L.group.matrix.copy(A).multiply(xfMatrix(doc)).multiply(M.clone().invert()); L.group.updateMatrixWorld(true); L.xfKey = JSON.stringify(doc.transform?.m || null);
  let nDone = 0, tB = performance.now();
  for (const r of recs) {
    if (++nDone % 25 === 0 && performance.now() - tB > 30) { prog('Building geometry…', 0.87 + 0.13 * nDone / recs.length); await new Promise(res => setTimeout(res, 0)); halt(); tB = performance.now(); }
    const geo = new THREE.BufferGeometry(), id = r.id;
    geo.setAttribute('position', new THREE.BufferAttribute(r.pos,3)); geo.setAttribute('normal', new THREE.BufferAttribute(r.nor,3)); geo.setAttribute('color', new THREE.BufferAttribute(r.col,3));
    geo.setIndex(new THREE.BufferAttribute(r.idx,1));
    const b = r.box; geo.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
    if (!isFinite(b[0])) geo.computeBoundingBox();
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    const base = r.glass ? matGlass : matOpaque, mesh = new THREE.Mesh(geo, base), key = keyOf(L, id);
    mesh.matrixAutoUpdate = false; L.group.add(mesh); mesh.updateMatrixWorld(true);
    mesh.userData = {key, id, L, base, cls:r.type ? prettyClass(r.type) : ifcClass(L, id), wb:geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld)};
    L.meshes.set(id, mesh); meshByKey.set(key, mesh);
  }
  recs.length = 0;
  buildStatic(L);
  scene.add(L.group); views.push(L);
  return L;
}

function unloadModel(L) {
  if (L.edges) L.edges.geometry.dispose();
  scene.remove(L.group); L.group.traverse(o => o.geometry?.dispose());
  try { ifc.CloseModel(L.modelID); } catch {}
  for (const m of L.meshes.values()) { const k = m.userData.key; meshByKey.delete(k); sel.delete(k); hidden.delete(k); isoSet?.delete(k); }
  views = views.filter(v => v !== L);
  if (active === L) active = views.find(v => v.role === 'view') || null;
  if (!views.length) anchor = null;
}

function rebuildClasses() {
  const old = classes; classes = new Map();
  for (const L of views) if (L.role === 'view') for (const m of L.meshes.values()) { const c = classes.get(m.userData.cls) || {n:0, on:old.get(m.userData.cls)?.on ?? true}; c.n++; classes.set(m.userData.cls, c); }
}

function renderHeader() {
  if (!active) { $('mname').textContent = ''; $('mmeta').textContent = ''; $('vsel').hidden = true; return; }
  const ms = views.filter(v => v.role === 'view');
  if (ms.length > 1) { const c = typeof curCoord === 'function' ? curCoord() : null; $('mname').textContent = c ? c.name : ms.length + ' models'; $('vsel').hidden = true; $('mmeta').textContent = [active.doc.project, ms.length + ' models', ms.reduce((t, L) => t + L.meshes.size, 0) + ' elements'].filter(Boolean).join(' · '); return; }
  $('mname').textContent = active.doc.name || active.ver.fileName;
  const vs = versionsOf(active.doc);
  $('vsel').innerHTML = vs.slice().reverse().map(v => '<option value="' + v.n + '"' + (v.n === active.n ? ' selected' : '') + '>V' + v.n + (v === vs[vs.length-1] ? ' (latest)' : '') + '</option>').join('');
  $('vsel').hidden = !vs.length;
  $('mmeta').textContent = [active.doc.project, active.ver.rev ? 'file ' + active.ver.rev : '', ifc.GetModelSchema(active.modelID), active.meshes.size + ' elements', views.filter(v => v.role === 'view').length > 1 ? '+' + (views.filter(v => v.role === 'view').length - 1) + ' more in view' : ''].filter(Boolean).join(' · ');
}

/* open = replace the view; add = federate; switchVersion keeps others */
let busy = false;

/* the running load: Cancel on the loading card sets cancelled, stops the download and ends the geometry worker */
let ldStop = null;

async function guarded(fn) {
  if (busy) return toast('Still loading…');
  busy = true;
  const stop = ldStop = {cancelled:false, ctl:new AbortController()};
  ldCancel = () => { if (stop.cancelled) return; stop.cancelled = true; ldCancel = null; stop.ctl.abort(); geoKill(); veil(ldTitle('Cancelling…'), '', null); };
  try { await fn(); }
  catch (err) {
    /* models may have been closed before the failure: bring the header, lists and toolbar in step with what is open */
    ldMulti = null; ldCancel = null; try { afterSceneChange(false); } catch {}
    if (stop.cancelled) toast('Loading cancelled');
    else ldError(views.length ? 'Could not load' : 'Could not open this model', err.message, () => guarded(fn));
  }
  finally { busy = false; ldCancel = null; ldStop = null; if (routeWait) { routeWait = false; setTimeout(() => route(), 0); } }
}

/* a library link clicked while another model loads opens once that one is done */
let routeWait = false;

const openDoc = (d, n) => guarded(async () => {
  currentCoord = null; currentView = null; msRecent(d.id);
  exitCompare(true); [...views].forEach(unloadModel); hidden.clear(); isoSet = null; sel.clear(); setMarkups([]);
  active = await loadModel(d, n); afterSceneChange(true); thCapture(active);
});

const addToView = (d, n) => guarded(async () => {
  if (views.some(v => v.doc.id === d.id && v.role === 'view')) return toast('Already in view');
  if (!views.length) { active = await loadModel(d, n); return afterSceneChange(true); }
  await loadModel(d, n); afterSceneChange(false); toast('Added ' + (d.name || 'model') + ' to the view'); tab('view');
});

const switchVersion = (L, n) => guarded(async () => {
  if (L.n === n) return; exitCompare(true);
  /* the new version loads first, so the old one stays on screen if loading fails or is cancelled */
  const wasActive = L === active, only = views.every(v => v === L);
  const N = await loadModel(L.doc, n, 'view', only);   // on its own, the new version sets the origin, as when it is opened fresh
  if (only) anchor = N.anchor0;
  N.visible = L.visible; N.ghost = L.ghost;
  const idx = views.indexOf(L); unloadModel(L);
  views.splice(views.indexOf(N), 1); views.splice(idx, 0, N); if (wasActive || !active) active = N;
  afterSceneChange(false);
});

function afterSceneChange(fit) {
  rebuildClasses();
  sceneBox = boxOf([...meshByKey.values()].filter(m => m.userData.L.role === 'view').map(m => m.userData.key));
  $('secbox').hidden = sceneBox.isEmpty(); applyPlanes();
  ['bar','cube','home','mkbox'].forEach(i => $(i).hidden = !views.length);
  applyVis(); paint();
  if (fit) { fitAll(new THREE.Vector3(...VIEWS.home)); if (tween) tween.ms = 0; }
  renderHeader(); renderView(); renderClasses(); renderTree(); renderProps(); updateSelUI(); subscribeComments(); renderList(); sheets3D(); renderSheets(); upgradesAfterScene(); extrasAfterScene();
  veilIdle();
  try { orgDraw(); axUI(); } catch {}
}

