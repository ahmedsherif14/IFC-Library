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

const prettyClass = t => { const s = String(t || ''); return s.toUpperCase().startsWith('IFC') ? 'Ifc' + s.slice(3).toLowerCase().replace(/^\w/, c => c.toUpperCase()) : s; };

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

async function fetchAsset(assetId, onProg) {
  if (bufCache.has(assetId)) return bufCache.get(assetId);
  if (!safeId(assetId)) throw new Error('This version has no file attached');
  const res = await fetch('/_blob/' + assetId); if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0, rd = res.body.getReader(), chunks = []; let got = 0;
  for (;;) { const {done, value} = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProg?.(got, total); }
  let buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  buf = unpackIfc(buf).buf;
  cachePut(assetId, buf); return buf;
}

async function loadModel(doc, n, role = 'view') {
  const ver = verOf(doc, n); if (!ver) throw new Error('No file in this entry');
  const buf = doc.localBuf || await fetchAsset(ver.assetId, (g,t) => { const all = t || ver.storedBytes || ver.sizeBytes, f = all ? Math.min(1, g/all) : null; veil(ldTitle('Downloading ' + (doc.name || '') + ' V' + ver.n + '…'), fmtSize(g) + (ldMulti && f != null ? ' · all models ' + Math.round(ldOverall(f * 0.3) * 100) + '%' : ''), f); });
  await ready; veil(ldTitle('Building geometry…'), (doc.name || '') + ' V' + ver.n, 0); await new Promise(r => setTimeout(r, 30));
  const modelID = ifc.OpenModel(new Uint8Array(buf), {COORDINATE_TO_ORIGIN:true});
  const L = {k:++kSeq, doc, n:ver.n, ver, modelID, group:new THREE.Group(), meshes:new Map(), visible:true, ghost:false, role, guids:null};
  try { return await buildModel(L); }
  catch (err) { /* a model that fails half way is closed, so it does not keep memory or leave meshes behind */
    for (const [, m] of L.meshes) { meshByKey.delete(m.userData.key); m.geometry?.dispose(); }
    try { ifc.CloseModel(modelID); } catch {}
    if (!views.length) anchor = null;
    throw new Error('Could not build ' + (doc.name || 'the model') + ' V' + ver.n + ': ' + (err.message || err));
  }
}

async function buildModel(L) {
  const {doc, ver, modelID} = L;
  const parts = new Map();
  /* geometry streams in batches of elements, so the loading bar can show a real percentage (per model, and overall when several open) */
  const take = fm => {
    const list = parts.get(fm.expressID) || [];
    for (let i = 0; i < fm.geometries.size(); i++) {
      const pg = fm.geometries.get(i), g = ifc.GetGeometry(modelID, pg.geometryExpressID);
      list.push({v:ifc.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()).slice(), ix:ifc.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize()).slice(), m:pg.flatTransformation, c:pg.color});
      g.delete();
    }
    parts.set(fm.expressID, list);
  };
  const nm0 = (doc.name || '') + ' V' + ver.n, prog = (stage, f) => { const o = ldOverall(0.3 + 0.7 * f); veil(ldTitle(stage), nm0 + (ldMulti ? ' · all models ' + Math.round(o * 100) + '%' : ''), f); };
  let ids = null;
  try {
    const skip = new Set([WebIFC.IFCOPENINGELEMENT, WebIFC.IFCSPACE, WebIFC.IFCOPENINGSTANDARDCASE].filter(x => x != null));
    const v = ifc.GetLineIDsWithType(modelID, WebIFC.IFCPRODUCT, true); ids = [];
    for (let i = 0; i < v.size(); i++) { const id = v.get(i); if (!skip.has(ifc.GetLineType(modelID, id))) ids.push(id); }
  } catch { ids = null; }
  if (ids && ids.length) {
    const B = 150; let t0 = performance.now();
    for (let i = 0; i < ids.length; i += B) {
      ifc.StreamMeshes(modelID, ids.slice(i, i + B), take);
      if (performance.now() - t0 > 60) { prog('Building geometry…', 0.85 * Math.min(1, (i + B) / ids.length)); await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); }
    }
  }
  if (!parts.size) ifc.StreamAllMeshes(modelID, take);   // fallback: the old one-shot way
  prog('Building geometry…', 0.87);
  const M = new THREE.Matrix4().fromArray(ifc.GetCoordinationMatrix(modelID));
  if (!anchor) anchor = M.clone();
  L.coord = M.clone(); L.group.matrixAutoUpdate = false; L.group.matrix.copy(anchor).multiply(xfMatrix(doc)).multiply(M.clone().invert()); L.group.updateMatrixWorld(true); L.xfKey = JSON.stringify(doc.transform?.m || null);
  const mtx = new THREE.Matrix4(), nm = new THREE.Matrix3(), t = new THREE.Vector3();
  let nDone = 0, tB = performance.now();
  for (const [id,list] of parts) {
    if (++nDone % 50 === 0 && performance.now() - tB > 60) { prog('Building geometry…', 0.87 + 0.13 * nDone / parts.size); await new Promise(r => setTimeout(r, 0)); tB = performance.now(); }
    let nv = 0, ni = 0; for (const p of list) { nv += p.v.length/6; ni += p.ix.length; }
    const pos = new Float32Array(nv*3), nor = new Float32Array(nv*3), col = new Float32Array(nv*3), idx = new Uint32Array(ni);
    let ov = 0, oi = 0, glass = false;
    for (const p of list) {
      mtx.fromArray(p.m); nm.getNormalMatrix(mtx); if (p.c.w < 0.99) glass = true;
      const cnt = p.v.length/6, me = mtx.elements, ne = nm.elements, V = p.v, cr = s2l(p.c.x), cg = s2l(p.c.y), cb = s2l(p.c.z);
      for (let q = 0; q < cnt; q++) {
        const o = (ov+q)*3, i = q*6, x = V[i], y = V[i+1], z = V[i+2], a = V[i+3], b = V[i+4], c = V[i+5];
        pos[o] = me[0]*x + me[4]*y + me[8]*z + me[12]; pos[o+1] = me[1]*x + me[5]*y + me[9]*z + me[13]; pos[o+2] = me[2]*x + me[6]*y + me[10]*z + me[14];
        const nx = ne[0]*a + ne[3]*b + ne[6]*c, ny = ne[1]*a + ne[4]*b + ne[7]*c, nz = ne[2]*a + ne[5]*b + ne[8]*c, l = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1;
        nor[o] = nx/l; nor[o+1] = ny/l; nor[o+2] = nz/l;
        col[o] = cr; col[o+1] = cg; col[o+2] = cb;
      }
      for (let q = 0; q < p.ix.length; q++) idx[oi+q] = p.ix[q] + ov;
      ov += cnt; oi += p.ix.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos,3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor,3)); geo.setAttribute('color', new THREE.BufferAttribute(col,3));
    geo.setIndex(new THREE.BufferAttribute(idx,1)); geo.computeBoundingBox(); geo.computeBoundingSphere();
    const base = glass ? matGlass : matOpaque, mesh = new THREE.Mesh(geo, base), key = keyOf(L, id);
    mesh.matrixAutoUpdate = false; L.group.add(mesh); mesh.updateMatrixWorld(true);
    mesh.userData = {key, id, L, base, cls:ifcClass(L, id), wb:geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld)};
    L.meshes.set(id, mesh); meshByKey.set(key, mesh);
  }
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

async function guarded(fn) {
  if (busy) return toast('Still loading…');
  busy = true;
  try { await fn(); }
  catch (err) {
    /* models may have been closed before the failure: bring the header, lists and toolbar in step with what is open */
    ldMulti = null; try { afterSceneChange(false); } catch {}
    if (views.length) { veil(null); toast('Could not load: ' + err.message); } else veil('Could not open this model', err.message);
  }
  finally { busy = false; if (routeWait) { routeWait = false; setTimeout(() => route(), 0); } }
}

/* a library link clicked while another model loads opens once that one is done */
let routeWait = false;

const openDoc = (d, n) => guarded(async () => {
  currentCoord = null; currentView = null;
  exitCompare(true); [...views].forEach(unloadModel); hidden.clear(); isoSet = null; sel.clear(); setMarkups([]);
  active = await loadModel(d, n); afterSceneChange(true);
});

const addToView = (d, n) => guarded(async () => {
  if (views.some(v => v.doc.id === d.id && v.role === 'view')) return toast('Already in view');
  if (!views.length) { active = await loadModel(d, n); return afterSceneChange(true); }
  await loadModel(d, n); afterSceneChange(false); toast('Added ' + (d.name || 'model') + ' to the view'); tab('view');
});

const switchVersion = (L, n) => guarded(async () => {
  if (L.n === n) return; exitCompare(true);
  const idx = views.indexOf(L), wasActive = L === active, vis = L.visible, gh = L.ghost;
  unloadModel(L); const N = await loadModel(L.doc, n); N.visible = vis; N.ghost = gh;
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
  if (!views.length) veil('Pick a model from the library', 'IFC files Claude makes in any chat land here, grouped by project.'); else veil(null);
  try { orgDraw(); axUI(); } catch {}
}

