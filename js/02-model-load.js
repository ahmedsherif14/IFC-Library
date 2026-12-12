'use strict';
/* IFC Library, part 02-model-load.js: web-ifc loading, version compare, "In view" panel, properties, classes + tree.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= web-ifc loading ================= */
const ifc = new WebIFC.IfcAPI();
ifc.SetWasmPath(new URL('./lib/', location.href).href, true);
const ready = ifc.Init(undefined, true);
const val = x => { const v = x == null ? '' : typeof x === 'object' ? (x.value ?? (Array.isArray(x) ? x.map(val).join(', ') : '')) : x; return typeof v === 'string' && v.includes('\\') ? decStep(v) : v; };
const prettyClass = t => { const s = String(t || ''); return s.toUpperCase().startsWith('IFC') ? 'Ifc' + s.slice(3).toLowerCase().replace(/^\w/, c => c.toUpperCase()) : s; };
const ifcClass = (L, id) => { try { return prettyClass(ifc.GetNameFromTypeCode(ifc.GetLineType(L.modelID, id))); } catch { return 'Unknown'; } };
const lineOf = (L, id) => { try { return ifc.GetLine(L.modelID, id, false); } catch { return {}; } };
const nameOf = (L, id) => val(lineOf(L, id).Name) || ifcClass(L, id) + ' #' + id;
const labelOf = L => (L.doc.name || 'Model') + ' V' + L.n;

const bufCache = new Map();
/* ifcZIP support: .ifczip / .zip holding an .ifc; stored compressed as base64 text (assets accept text only) */
const IFC_RE = /\.(ifc|ifczip|zip)$/i;
const isZip = b => b.length > 3 && b[0] === 0x50 && b[1] === 0x4B && b[2] === 3 && b[3] === 4;
const isB64Zip = b => b.length > 3 && b[0] === 0x55 && b[1] === 0x45 && b[2] === 0x73 && b[3] === 0x44; // "UEsD"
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
  if (bufCache.size > 6) bufCache.delete(bufCache.keys().next().value);
  bufCache.set(assetId, buf); return buf;
}

async function loadModel(doc, n, role = 'view') {
  const ver = verOf(doc, n); if (!ver) throw new Error('No file in this entry');
  const buf = doc.localBuf || await fetchAsset(ver.assetId, (g,t) => veil('Downloading ' + (doc.name || '') + ' V' + ver.n + '…', fmtSize(g), t ? g/t : (ver.sizeBytes ? g/ver.sizeBytes : null)));
  await ready; veil('Building geometry…', (doc.name || '') + ' V' + ver.n); await new Promise(r => setTimeout(r, 30));
  const modelID = ifc.OpenModel(new Uint8Array(buf), {COORDINATE_TO_ORIGIN:true});
  const L = {k:++kSeq, doc, n:ver.n, ver, modelID, group:new THREE.Group(), meshes:new Map(), visible:true, ghost:false, role, guids:null};
  const parts = new Map();
  ifc.StreamAllMeshes(modelID, fm => {
    const list = parts.get(fm.expressID) || [];
    for (let i = 0; i < fm.geometries.size(); i++) {
      const pg = fm.geometries.get(i), g = ifc.GetGeometry(modelID, pg.geometryExpressID);
      list.push({v:ifc.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()).slice(), ix:ifc.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize()).slice(), m:pg.flatTransformation, c:pg.color});
      g.delete();
    }
    parts.set(fm.expressID, list);
  });
  const M = new THREE.Matrix4().fromArray(ifc.GetCoordinationMatrix(modelID));
  if (!anchor) anchor = M.clone();
  L.coord = M.clone(); L.group.matrixAutoUpdate = false; L.group.matrix.copy(anchor).multiply(xfMatrix(doc)).multiply(M.clone().invert()); L.group.updateMatrixWorld(true); L.xfKey = JSON.stringify(doc.transform?.m || null);
  const mtx = new THREE.Matrix4(), nm = new THREE.Matrix3(), t = new THREE.Vector3();
  for (const [id,list] of parts) {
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
function afterSceneChange(fit) {
  rebuildClasses();
  sceneBox = boxOf([...meshByKey.values()].filter(m => m.userData.L.role === 'view').map(m => m.userData.key));
  $('secbox').hidden = sceneBox.isEmpty(); applyPlanes();
  ['bar','cube','home','mkbox'].forEach(i => $(i).hidden = !views.length);
  applyVis(); paint();
  if (fit) { fitAll(new THREE.Vector3(...VIEWS.home)); if (tween) tween.ms = 0; }
  renderHeader(); renderView(); renderClasses(); renderTree(); renderProps(); updateSelUI(); subscribeComments(); renderList(); sheets3D(); renderSheets(); upgradesAfterScene(); extrasAfterScene();
  if (!views.length) veil('Pick a model from the library', 'IFC files Claude makes in any chat land here, grouped by project.'); else veil(null);
}
function renderHeader() {
  if (!active) return;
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
async function guarded(fn) { if (busy) return toast('Still loading…'); busy = true; try { await fn(); } catch (err) { veil(views.length ? null : 'Could not open this model', err.message); if (views.length) toast('Could not load: ' + err.message); } finally { busy = false; } }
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
$('vsel').onchange = () => active && switchVersion(active, +$('vsel').value);

/* ================= compare ================= */
function guidMap(L) {
  if (L.guids) return L.guids; L.guids = new Map();
  for (const [id, m] of L.meshes) {
    const l = lineOf(L, id), b = m.userData.wb, r = x => Math.round(x*1000);
    L.guids.set(val(l.GlobalId), {key:m.userData.key, sig:[m.geometry.attributes.position.count, r(b.min.x), r(b.min.y), r(b.min.z), r(b.max.x), r(b.max.y), r(b.max.z), val(l.Name), val(l.ObjectType), val(l.Tag), m.userData.cls].join('|')});
  }
  return L.guids;
}
const runCompare = baseN => guarded(async () => {
  if (!active) return; exitCompare(true);
  if (baseN === active.n) return toast('Pick a different version');
  const head = active, base = await loadModel(head.doc, baseN, 'base');
  veil('Comparing V' + head.n + ' with V' + baseN + '…', ''); await new Promise(r => setTimeout(r, 30));
  const H = guidMap(head), B = guidMap(base), add = new Set(), mod = new Set(), del = new Set();
  for (const [g, h] of H) { const b = B.get(g); if (!b) add.add(h.key); else if (b.sig !== h.sig) mod.add(h.key); }
  for (const [g, b] of B) if (!H.has(g)) del.add(b.key);
  compare = {head, base, add, mod, del, showDel:true};
  afterSceneChange(false); tab('view'); fitAll();
});
function exitCompare(quiet) {
  if (!compare) return; const b = compare.base; compare = null; unloadModel(b);
  $('cmpban').hidden = true; if (!quiet) afterSceneChange(false);
}
function renderBanner() {
  const b = $('cmpban'); if (!compare) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = '<b>' + esc(compare.head.doc.name || '') + ' V' + compare.head.n + ' vs V' + compare.base.n + '</b><span><i style="background:#22b45a"></i>' + compare.add.size + ' added</span><span><i style="background:#f59e0b"></i>' + compare.mod.size + ' changed</span><span><i style="background:#e11d48"></i>' + compare.del.size + ' removed</span><span><i style="background:#9aa7ad"></i>unchanged</span><button id="cmpx">Exit compare</button>';
  $('cmpx').onclick = () => exitCompare();
}

/* ================= "In view" panel ================= */
function renderView() {
  renderBanner();
  const p = $('p-view'), vs = views.filter(v => v.role === 'view');
  let h = savedViewsHtml();
  if (!vs.length) { p.innerHTML = h + '<h3>Models</h3><p class="mute">Open a model or a coordination model from the Library, then add other models here.</p>'; return; }
  h += '<h3>Models <button class="ic" id="collall" title="Collapse all" style="float:right;font-size:12px">Collapse all</button></h3>' + vs.map(L => { const open = L.k === expandedK, vers = versionsOf(L.doc), tipN = vers[vers.length-1]?.n;
    return '<div class="acc' + (open ? ' open' : '') + '" data-k="' + L.k + '"><div class="ahd"><button class="ic" data-act="exp" aria-label="Show options" aria-expanded="' + open + '">' + (open ? '▾' : '▸') + '</button><span class="n" data-act="exp">' + esc(L.doc.name || '') + '<span class="ver">V' + L.n + '</span>' + (L.n !== tipN ? ' <span class="mute">(not latest)</span>' : '') + '' + (L.ghost ? ' <span class="mute">· grey</span>' : '') + '</span>' +
      '<button class="ic eye' + (L.visible ? '' : ' off') + '" data-act="vis" title="' + (L.visible ? 'Hide model' : 'Show model') + '">' + (L.visible ? EYE : EYEOFF) + '</button></div>' +
      (open ? '<div class="abody"><select data-act="ver" aria-label="Version">' + vers.slice().reverse().map(v => '<option value="' + v.n + '"' + (v.n === L.n ? ' selected' : '') + '>V' + v.n + (v.n === tipN ? ' (latest)' : '') + (v.rev ? ' · ' + esc(v.rev) : '') + '</option>').join('') + '</select>' +
        '<button data-act="ghost"' + (L.ghost ? ' class="on"' : '') + '>Grey</button>' + '' + '<button data-act="fit">Fit</button><button data-act="xf" title="Move / rotate this model (saved, like Navisworks Units and Transform)"' + (L.doc.transform?.m ? ' class="on"' : '') + '>Transform</button><button data-act="rm" class="danger">Remove</button></div>' : '') + '</div>'; }).join('');
  const prj = active?.doc.project || vs[0]?.doc.project || UNSORTED, avail = docs.filter(d => (d.project || UNSORTED) === prj && !vs.some(v => v.doc.id === d.id) && tipOf(d));
  h += '<div class="addwrap"><button id="addbtn"' + (addOpen ? ' class="on"' : '') + ' title="Add another model from ' + esc(prj) + '">＋ Add model to view</button>' + (addOpen ? '<div class="addpop" role="dialog" aria-label="Models you can add"><div class="aphd"><b>' + esc(prj) + '</b><button class="ic" id="addx" title="Close">✕</button></div>' +
    (avail.length ? avail.map(d => { const t = tipOf(d); return '<button class="aprow" data-addm="' + esc(d.id) + '"><b>' + esc(d.name || '') + '</b><span>V' + (t?.n || 1) + (t?.rev ? ' · ' + esc(t.rev) : '') + '</span></button>'; }).join('') : '<p class="mute" style="margin:4px 0">Every model in this project is already in the view.</p>') + '</div>' : '') + '</div>';
  p.innerHTML = h;
}
/* Models (#p-view) and Viewpoints (#p-vp) are separate panes that share these handlers */
const pvOn = (t, f, o) => { $('p-view').addEventListener(t, f, o); $('p-vp').addEventListener(t, f, o); };
pvOn('click', e => {
  const t = e.target.closest('button,[data-act],input,select,a') || e.target, row = t.closest('.acc'), L = row && views.find(v => v.k === +row.dataset.k), a = t.dataset?.act;
  if (L && a === 'exp') { expandedK = expandedK === L.k ? null : L.k; renderView(); }
  else if (L && a === 'vis') { L.visible = !L.visible; applyVis(); renderView(); }
  else if (L && a === 'ghost') { L.ghost = !L.ghost; paint(); renderView(); }
  else if (L && a === 'active') { active = L; afterSceneChange(false); }
  else if (L && a === 'fit') fitBox(boxOf([...L.meshes.values()].map(m => m.userData.key)));
  else if (L && a === 'xf') openXf(L);
  else if (L && a === 'rm') { if (compare && (compare.head === L)) exitCompare(true); unloadModel(L); afterSceneChange(false); }
  else if (t.id === 'collall') { expandedK = null; renderView(); }
  else if (t.id === 'svsave') openSavePanel();
  else if (t.closest('[data-vopen]')) { const id = t.closest('[data-v]').dataset.v; if (location.hash.slice(1) === id) route(true); else location.hash = id; }
  else if (t.closest('[data-vedit]')) { const id = t.closest('[data-v]').dataset.v; editing = editing === 'v:' + id ? null : 'v:' + id; renderView(); }
  else if (t.closest('[data-forv]')) viewEditClick(e, t);
  else if (t.id === 'addbtn') { addOpen = !addOpen; renderView(); }
  else if (t.id === 'addx') { addOpen = false; renderView(); }
  else if (t.closest('[data-addm]')) { const d = docs.find(x => x.id === t.closest('[data-addm]').dataset.addm); if (d) addToView(d); }
  else if (t.id === 'cmpgo') runCompare(+$('cmpsel').value);
  else if (t.id === 'cmpx2') exitCompare();
  else if (t.dataset.cs && compare) { setSel([...compare[t.dataset.cs]]); fitSel(); }
});
pvOn('change', e => {
  if (e.target.id === 'showdel' && compare) { compare.showDel = e.target.checked; applyVis(); }
  if (e.target.dataset.act === 'ver') { const L = views.find(v => v.k === +e.target.closest('.acc').dataset.k); if (L) switchVersion(L, +e.target.value); }
});
const EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYEOFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/></svg>';

/* ================= properties ================= */
const kv = (rows, pfx) => '<table class="kv">' + rows.map(([k,v,f]) => { const fld = f || (pfx ? pfx + '.' + k : null); return '<tr><td>' + esc(k) + '</td><td>' + esc(v) + (fld && v !== '' && v != null ? '<button class="sim" data-f="' + esc(fld) + '" data-v="' + esc(v) + '" title="Find items with the same value (Ctrl+click adds this as another condition). Right-click the row for more.">≈</button>' : '') + '</td></tr>'; }).join('') + '</table>';
function pset(s) {
  const rows = propRows(s.HasProperties || s.Quantities || []);
  return '<h3>' + esc(val(s.Name) || 'Property set') + '</h3>' + (rows.length ? kv(rows, val(s.Name) || 'Properties') : '<p class="mute">Empty</p>');
}
const selBtns = () => '<div class="row" style="margin:6px 0 8px"><button data-a="fitsel">Zoom</button><button data-a="hide">Hide</button><button data-a="iso">Isolate</button><button data-a="cmt">Comment</button></div>';
let propsToken = 0, composing = false;
async function renderProps() {
  const p = $('p-props'), tok = ++propsToken;
  if (composing) return;
  if (!views.length) { p.innerHTML = '<p class="mute">Open a model to inspect elements.</p>'; return; }
  if (!sel.size) { p.innerHTML = '<p class="mute">Click an element to see its properties. Ctrl+click adds, Shift+click removes, drag a box to select many (left→right window, right→left crossing).</p>'; return; }
  if (sel.size > 1) {
    const by = {}; sel.forEach(k => { const m = meshByKey.get(k); const c = m ? m.userData.cls : '?'; by[c] = (by[c]||0)+1; });
    const keys = [...sel].slice(0, 300);
    p.innerHTML = '<h3>' + sel.size + ' elements selected</h3>' + selBtns() + kv(Object.entries(by).sort((a,b) => b[1]-a[1])) + '<h3>Elements</h3>' +
      keys.map(k => { const {L, id} = parseKey(k); return L ? '<div class="selrow" data-one="' + esc(k) + '"><span>' + esc(nameOf(L, id)) + '</span><span class="mute">' + esc((views.filter(v => v.role === 'view').length > 1 ? (L.doc.name || '') + ' · ' : '') + ifcClass(L, id)) + '</span></div>' : ''; }).join('') +
      (sel.size > 300 ? '<p class="mute">First 300 shown.</p>' : '');
    return;
  }
  const {L, id} = parseKey([...sel][0]); if (!L) return;
  p.innerHTML = '<p class="mute">Loading properties…</p>';
  try {
    const line = lineOf(L, id), attrs = [['Model', labelOf(L) + (L.role === 'base' ? ' (removed in V' + compare?.head.n + ')' : ''), L.role === 'view' ? 'Model' : null], ['Class', ifcClass(L, id), 'Class'], ['Express ID', id, null]];
    for (const k of ['Name','GlobalId','Description','ObjectType','Tag','PredefinedType']) { const v = val(line[k]); if (v !== '') attrs.push([k, v, k]); }
    for (const [k, v] of attrRows(line, ['Name','GlobalId','Description','ObjectType','Tag','PredefinedType'])) attrs.push([k, v]);
    let ix = null; try { ix = buildIndex(L).get(id); } catch {}
    if (ix?.Storey) attrs.push(['Storey', ix.Storey, 'Storey']); if (ix?.Type) attrs.push(['Type', ix.Type, 'Type']);
    const mats = matRows(L, id, ix), cref = [...(L.clsRef?.get(id) || []), ...(ix?.typeId ? L.clsRef?.get(ix.typeId) || [] : [])];
    const key = keyOf(L, id);
    if (compare && L === compare.head) attrs.push(['Compare', compare.add.has(key) ? 'Added in V' + L.n : compare.mod.has(key) ? 'Changed since V' + compare.base.n : 'Unchanged']);
    let h = '<h3>' + esc(val(line.Name) || ifcClass(L, id)) + '</h3>' + selBtns() + kv(attrs);
    const sets = await ifc.properties.getPropertySets(L.modelID, id, true);
    let types = []; try { types = await ifc.properties.getTypeProperties(L.modelID, id, true); } catch {}
    for (const s of sets) h += pset(s);
    if (mats.length) h += '<h3>Material</h3>' + kv(mats);
    if (cref.length) h += '<h3>Classification</h3>' + kv([...new Set(cref)].map((c, i) => [i ? '' : 'Reference', c]));
    for (const t of types) { h += '<h3>Type: ' + esc(val(t.Name) || prettyClass(t.type)) + '</h3>'; const ta = attrRows(t, ['GlobalId']); if (ta.length) h += kv([['Class', prettyClass(t.type)], ...ta]); for (const s of (t.HasPropertySets || [])) h += pset(s); }
    if (!sets.length && !types.length) h += '<p class="mute">No property sets on this element.</p>';
    if (tok === propsToken) p.innerHTML = h;
  } catch (err) { if (tok === propsToken) p.innerHTML = '<p class="mute">Could not read properties: ' + esc(err.message) + '</p>'; }
}
$('p-props').addEventListener('click', e => {
  const sm = e.target.closest('.sim'); if (sm) return findSimilar(sm.dataset.f, sm.dataset.v, e.ctrlKey || e.metaKey);
  const a = e.target.closest('[data-a]')?.dataset.a; if (a && !composing) return $(a).click();
  const one = e.target.closest('[data-one]'); if (one) { setSel([one.dataset.one]); fitSel(); }
});

/* ================= classes + tree ================= */
function renderClasses() {
  const rows = [...classes].sort((a,b) => b[1].n - a[1].n);
  $('p-cls').innerHTML = rows.length ? rows.map(([c,o]) => '<div class="cls"><input type="checkbox" aria-label="Show ' + esc(c) + '" data-c="' + esc(c) + '"' + (o.on ? ' checked' : '') + '><span>' + esc(c) + '</span><em>' + o.n + '</em><button class="ic" data-pick="' + esc(c) + '" title="Select all of this class">Select</button></div>').join('') : '<p class="mute">Open a model to toggle IFC classes.</p>';
}
$('p-cls').addEventListener('change', e => { const c = classes.get(e.target.dataset.c); if (c) { c.on = e.target.checked; applyVis(); } });
$('p-cls').addEventListener('click', e => { const c = e.target.dataset.pick; if (c) setSel([...meshByKey.values()].filter(m => m.visible && m.userData.cls === c && m.userData.L.role === 'view').map(m => m.userData.key), e.ctrlKey || e.metaKey ? 'add' : 'replace'); });

let treeIdx = new Map(), treeFor = null, treeParent = new Map();
/* the tree shows every model in the view, each under its own model row; node keys are "<model key>:<expressID>" */
const treeModels = () => views.filter(v => v.role === 'view');
const descendants = (L, n) => { const out = []; const w = x => { if (L.meshes.has(x.expressID)) out.push(keyOf(L, x.expressID)); (x.children || []).forEach(w); }; w(n); return out; };
function treeNode(L, n, depth) {
  const kids = n.children || [], open = depth < 3 && kids.length <= 60, tk = keyOf(L, n.expressID); treeIdx.set(tk, {L, n});
  return '<li data-n="' + tk + '"><div>' + (kids.length ? '<button class="tg" data-t aria-label="Expand">' + (open ? '▾' : '▸') + '</button>' : '<span style="width:20px;flex:none"></span>') +
    '<span class="nm" data-key="' + tk + '" title="' + esc(treeLabel(L, n)) + '">' + esc(treeLabel(L, n)) + '</span><span class="ty">' + esc(prettyClass(n.type)) + (kids.length ? ' · ' + kids.length : '') + '</span>' +
    (kids.length ? '<button class="tg" data-only title="Show only this">◎</button>' : '') + '</div>' +
    (kids.length ? '<ul' + (open ? '' : ' hidden data-lazy') + '>' + (open ? kids.map(k => treeNode(L, k, depth+1)).join('') : '') + '</ul>' : '') + '</li>';
}
async function renderTree() {
  const pane = $('p-tree'), ms = treeModels();
  if (!ms.length) { treeFor = null; pane.innerHTML = '<p class="mute">Open a model to browse its spatial structure.</p>'; return; }
  const sig = ms.map(L => L.k).join(','); if (treeFor === sig) return; treeFor = sig;
  pane.innerHTML = '<p class="mute">Reading structure…</p>'; treeIdx = new Map(); treeParent = new Map();
  let h = '';
  for (const L of ms) {
    try {
      const root = await ifc.properties.getSpatialStructure(L.modelID, false); if (treeFor !== sig) return;
      const walk = n => (n.children || []).forEach(c => { treeParent.set(keyOf(L, c.expressID), keyOf(L, n.expressID)); walk(c); }); walk(root);
      const mk = L.k + ':M'; treeIdx.set(mk, {L, n: {expressID: -1, children: [root]}}); treeParent.set(keyOf(L, root.expressID), mk);
      h += '<li data-n="' + mk + '" class="tmod"><div><button class="tg" data-t aria-label="Expand">▾</button><span class="nm" data-mk="' + mk + '" title="Select the whole model">' + esc(labelOf(L)) + '</span>' + (L.visible ? '' : '<span class="ty">hidden</span>') + '<button class="tg" data-only title="Show only this model">◎</button></div><ul>' + treeNode(L, root, ms.length > 1 ? 1 : 0) + '</ul></li>';
    } catch (err) { h += '<li><div><span class="mute">' + esc(labelOf(L)) + ': could not read its structure (' + esc(err.message) + ')</span></div></li>'; }
  }
  if (treeFor !== sig) return;
  pane.innerHTML = '<div class="tree"><ul>' + h + '</ul></div>'; updateSelUI(); revealSoon();
}
let revealT = 0, treeClick = false;
function revealSoon() { cancelAnimationFrame(revealT); revealT = requestAnimationFrame(revealInTree); }
function openTreeNode(li) {
  const ul = li.querySelector(':scope>ul'); if (!ul) return;
  if (ul.dataset.lazy !== undefined) { const e = treeIdx.get(li.dataset.n); ul.innerHTML = (e.n.children || []).map(k => treeNode(e.L, k, 9)).join(''); delete ul.dataset.lazy; }
  ul.hidden = false; const tg = li.querySelector(':scope>div>[data-t]'); if (tg) tg.textContent = '▾';
}
function revealInTree() {
  if (!treeFor) return;
  const pane = $('p-tree'), keys = [...sel].filter(k => treeParent.has(k) || treeIdx.has(k)).slice(0, 150);
  for (const k of keys) {
    const chain = []; let p = k; while (treeParent.has(p)) { p = treeParent.get(p); chain.unshift(p); }
    for (const a of chain) { const li = pane.querySelector('li[data-n="' + a + '"]'); if (li) openTreeNode(li); }
  }
  updateSelUI();
  $('treenote').textContent = sel.size > 1 ? sel.size + ' selected · highlighted below' : '';
  if (!treeClick && !pane.hidden && keys.length) pane.querySelector('li[data-n="' + keys[0] + '"] > div')?.scrollIntoView({block:'nearest'});
  treeClick = false;
}
$('p-tree').addEventListener('click', e => {
  treeClick = true;
  const t = e.target, li = t.closest('li'); if (!li) return; const ent = treeIdx.get(li.dataset.n); if (!ent) return;
  if (t.dataset.t !== undefined) { const ul = li.querySelector(':scope>ul'); if (!ul) return; if (ul.dataset.lazy !== undefined) { ul.innerHTML = (ent.n.children || []).map(k => treeNode(ent.L, k, 9)).join(''); delete ul.dataset.lazy; updateSelUI(); } ul.hidden = !ul.hidden; t.textContent = ul.hidden ? '▸' : '▾'; }
  else if (t.dataset.only !== undefined) { isoSet = new Set(descendants(ent.L, ent.n)); applyVis(); fitAll(); }
  else if (t.dataset.key || t.dataset.mk) { const ks = descendants(ent.L, ent.n); setSel(ks, e.ctrlKey || e.metaKey ? 'add' : e.shiftKey ? 'remove' : 'replace'); if (ks.length) fitSel(); }
});

