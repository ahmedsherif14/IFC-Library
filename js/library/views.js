'use strict';
/* library/views.js: saved views (like NWF) */

let savedViewsHtml = savedViewsHtml_0;

/* ================= saved views (like NWF: models follow their latest version unless pinned) ================= */
let savedViews = [];

function savedViewsHtml_0() {
  let h = '<h3>Saved views <button class="ic" id="svsave" style="float:right;font-size:12px;color:var(--acc)">＋ Save current view</button></h3>';
  if (!savedViews.length) return h + '<p class="mute">None yet. Arrange models, camera, sections and style, then use Save view (toolbar or the button above). Views always load each model’s latest version.</p>';
  const by = {}; savedViews.forEach(v => (by[v.project || UNSORTED] ||= []).push(v));
  for (const p of Object.keys(by).sort()) {
    h += '<div class="mute" style="font-weight:600;margin:6px 0 2px">' + esc(p) + '</div>';
    for (const v of by[p]) {
      h += '<div class="item sv' + (currentView?.id === v.id ? ' cur' : '') + '" data-v="' + esc(v.id) + '"><button class="op" data-vopen><b><span class="svi">' + VIEWICON + '</span>' + esc(v.name) + '</b><span>' + (v.models || []).length + ' model' + ((v.models || []).length === 1 ? '' : 's') + ((v.models || []).some(m => m.pin != null) ? ' · some pinned' : ' · always latest') + ((v.sections || []).length ? ' · ' + v.sections.length + ' section' + (v.sections.length > 1 ? 's' : '') : '') + '</span></button><button class="ic" data-vedit title="Rename or delete view">⋯</button></div>';
      if (editing === 'v:' + v.id) h += '<div class="edit" data-forv="' + esc(v.id) + '"><label for="vn">View name</label><input id="vn" value="' + esc(v.name) + '"><div class="row"><button data-vsave>Save</button><button class="danger" data-vdel>Delete view</button><button data-cancel>Cancel</button></div><span class="mute">To change what it shows: open it, adjust, then Save view → Update.</span></div>';
    }
  }
  return h;
}

async function viewEditClick_0(e, t) {
  const ed = t.closest('[data-forv]'), v = savedViews.find(x => x.id === ed.dataset.forv); if (!v || !ensureDb()) return;
  try {
    if (t.closest('[data-vsave]')) { await db.doc('views/' + v.id).update({name:$('vn').value.trim() || v.name}); editing = null; toast('Renamed'); }
    else if (t.closest('[data-vdel]')) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } await db.doc('views/' + v.id).delete(); editing = null; if (currentView?.id === v.id) currentView = null; toast('View deleted'); }
    else if (t.closest('[data-cancel]')) { editing = null; renderView(); }
  } catch (err) { toast(err.message); }
}

function captureView_0() {
  const vs = views.filter(v => v.role === 'view' && v.doc.id);
  const guidsOf = set => { const out = {}; for (const k of set) { const {L, id} = parseKey(k); if (!L?.doc.id || L.role !== 'view') continue; const g = val(lineOf(L, id).GlobalId); if (g) (out[L.doc.id] ||= []).push(g); } for (const k in out) out[k] = out[k].slice(0, 3000); return out; };
  return {models: vs.filter(L => !(L.vpOff && !L.visible)).map(L => ({modelId:L.doc.id, pin: L.n === tipOf(L.doc)?.n ? null : L.n, visible:L.visible, ghost:L.ghost})),
    activeId: active?.doc.id || null, camera:{pos:camera.position.toArray(), target:controls.target.toArray()}, appear, xray, sections:sections.map(x => ({name:x.name, kind:x.kind, n:x.n.toArray(), d:x.d, on:x.on, ...(x.box ? {box:x.box, axis:x.axis} : {})})),
    markups:markupData(), showMarkups, sheetsOn:[...sheetsOn],
    classesOff:[...classes].filter(([,c]) => !c.on).map(([n]) => n), hidden:guidsOf(hidden), iso: isoSet ? guidsOf(isoSet) : null, project: active?.doc.project || UNSORTED};
}

function openSavePanel_0() {
  const vs = views.filter(v => v.role === 'view' && v.doc.id); if (!vs.length) return toast('Open library models first');
  const p = $('svpanel'); p.hidden = false;
  const pinned = vs.filter(L => L.n !== tipOf(L.doc)?.n);
  p.innerHTML = '<b>Save viewpoint</b>' + svCoNote() + '<span class="mute">' + vs.length + ' model' + (vs.length > 1 ? 's' : '') + ', camera, visibility, section and appearance. ' + (pinned.length ? pinned.map(L => esc(L.doc.name) + ' stays on V' + L.n).join(', ') + '; the rest follow their latest version.' : 'Models follow their latest version automatically.') + '</span>' +
    '<input id="svname" placeholder="Viewpoint name, e.g. Front facade + copings" value="' + esc(currentView?.name || '') + '">' +
    '<div class="row">' + (currentView ? '<button id="svupd" class="on">Update “' + esc(currentView.name) + '”</button><button id="svnew">Save as new</button>' : '<button id="svnew" class="on">Save</button>') + '<button id="svx">Cancel</button></div>';
  $('svname').focus(); $('svname').select();
  $('svx').onclick = () => p.hidden = true;
  $('svnew').onclick = () => saveView(false); if ($('svupd')) $('svupd').onclick = () => saveView(true);
  $('svname').onkeydown = e => { if (e.key === 'Enter') saveView(!!currentView); if (e.key === 'Escape') p.hidden = true; };
}

async function saveView(update) {
  if (!ensureDb()) return; const name = $('svname').value.trim() || 'Viewpoint ' + (coViews(curCoord()).length + 1), data = {...captureView(), name, updatedAt:nowISO()};
  try {
    if (!update || !currentView) { const co = await ensureCoord(); if (co) data.coordId = co.id; }
    if (update && currentView) { await db.doc('views/' + currentView.id).update(data); toast('View updated'); }
    else { const id = uid('v-'); await db.doc('views/' + id).set({...data, createdAt:nowISO()}); currentView = {id, ...data}; lastRouted = id; history.replaceState(null, '', '#' + id); toast('Viewpoint saved — find it under Viewpoints'); tab('viewpoints'); }
    $('svpanel').hidden = true;
  } catch (err) { toast('Could not save view: ' + err.message); }
}

/* a viewpoint of the models already on screen only moves the camera and restores its settings */
function sameModelsAs(ms) {
  const ls = views.filter(L => L.role === 'view' && L.doc.id); if (!ms?.length || ls.length !== ms.length) return false;
  return ms.every(m => { const L = ls.find(x => x.doc.id === m.modelId); return L && L.n === (m.pin ?? tipOf(L.doc)?.n); });
}

const openSavedView = v => guarded(async () => {
  exitCompare(true); const same = sameModelsAs(v.models), u = vpUse(v);
  /* a viewpoint is a camera and what is shown: models already open stay open (no reload, no loading bar). Only a model the
     viewpoint needs that is not open, or is open on another version, loads. Open models the viewpoint does not list are hidden, not closed. */
  const want = new Map((v.models || []).map(m => [m.modelId, m])), reuse = new Map();
  if (!same) for (const L of [...views]) {
    if (L.role !== 'view') continue; const m = L.doc.id && want.get(L.doc.id);
    if (m && L.n === (m.pin ?? tipOf(L.doc)?.n) && !reuse.has(L.doc.id)) { reuse.set(L.doc.id, L); L.vpOff = false; }
    else if (m) unloadModel(L);
    else { L.visible = false; L.vpOff = true; if (active === L) active = null; }
  }
  if (u.vis || !same) { hidden.clear(); isoSet = null; } sel.clear(); currentView = v; viewExtrasPending = v; if (v.coordId) currentCoord = v.coordId;
  if (u.vis && Array.isArray(v.sheetsOn)) { sheetsOn = new Set(v.sheetsOn); saveSheetsOn(); }
  const missing = [];
  { const nL = same ? 0 : (v.models || []).filter(m => docs.some(x => x.id === m.modelId) && !reuse.has(m.modelId)).length; ldMulti = nL > 1 ? {i:0, n:nL} : null; }
  try {
  for (const m of v.models || []) {
    const d = docs.find(x => x.id === m.modelId); if (!d) { missing.push(m.modelId); continue; }
    const L = same ? views.find(x => x.role === 'view' && x.doc.id === m.modelId) : reuse.get(m.modelId) || await ldStep(() => loadModel(d, m.pin ?? undefined)); if (u.vis || !same) L.visible = m.visible !== false; if (u.look || !same) L.ghost = !!m.ghost;
    if (m.modelId === v.activeId || !active) active = L;
  }
  } finally { ldMulti = null; }
  if (u.look && v.appear) { appear = v.appear; $('appear').value = appear; }
  if (u.meas) { showMarkups = v.showMarkups !== false; setMarkups(v.markups || []); }
  if (u.look) { xray = !!v.xray; $('xray').classList.toggle('on', xray); }
  if (u.vis || !same) { rebuildClasses(); for (const n of v.classesOff || []) { const c = classes.get(n); if (c) c.on = false; } }
  const byGuid = map => { const out = new Set(); for (const [mid, gs] of Object.entries(map || {})) { const L = views.find(x => x.doc.id === mid && x.role === 'view'); if (!L) continue; const G = guidMap(L); for (const g of gs) { const h = G.get(g); if (h) out.add(h.key); } } return out; };
  if (u.vis) { hidden = byGuid(v.hidden); isoSet = v.iso ? byGuid(v.iso) : null; }
  afterSceneChange(false);
  if (u.sec) { sections.forEach(x => x.helper && scene.remove(x.helper)); sections = [];
  for (const x of v.sections || []) { addSection(x.kind, x.n, x.d, x.name, x.box ? {box:x.box, axis:x.axis} : null); sections[sections.length-1].on = x.on !== false; } }
  if (u.sec && !v.sections && v.section != null && v.section < 1000 && sceneBox) { const [lo, hi] = secRange(new THREE.Vector3(0,-1,0)); addSection('top', [0,-1,0], lo + (hi-lo)*(1 - v.section/1000)); }
  applyPlanes();
  if (u.camera && v.camera?.pos) { camera.position.fromArray(v.camera.pos); controls.target.fromArray(v.camera.target); const d = camera.position.distanceTo(controls.target); camera.near = Math.max(d/2000, 0.01); camera.far = Math.max(d*40, 1000); camera.updateProjectionMatrix(); controls.update(); }
  paint(); applyViewExtras(vpExtras(v, u));
  const upd = (v.models || []).filter(m => m.pin == null).length;
  toast('Opened view “' + v.name + '”' + (missing.length ? ' — ' + missing.length + ' model(s) no longer in the library' : upd ? ' · latest versions' : ''));
});

function wire_library_views() {
  addEventListener('hashchange', () => route());
  $('file').onchange = e => e.target.files[0] && addFile(e.target.files[0]);
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); $('drop').classList.add('hot'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('hot'); });
  addEventListener('drop', e => { $('drop').classList.remove('hot'); if (e.target.closest?.('.thumbs-drop')) return; const f = e.dataTransfer?.files?.[0]; if (f && IFC_RE.test(f.name)) { e.preventDefault(); addFile(f); } else if (f && (/\.pdf$/i.test(f.name) || f.type === 'application/pdf')) { e.preventDefault(); tab('sheets'); addSheets(f); } else if (f) e.preventDefault(); });
}

async function uploadIfc(f) {
  if (!db || !assets) throw new Error('Saving needs edit access');
  const {buf, name} = await readIfcFile(f);
  const packed = new TextEncoder().encode(bytesToB64(window.fflate.zipSync({[name]: buf}, {level:6})));
  if (packed.length > 32*1024*1024) throw new Error('Too large even compressed (' + fmtSize(packed.length) + ' of 32 MB)');
  const a = await assets.upload(new Blob([packed], {type:'text/plain'}));
  bufCache.set(a.id, buf);
  return {assetId:a.id, fileName:name, sizeBytes:buf.length, storedBytes:packed.length, enc:'ifczip-b64', rev:(name.match(/Rev\d+/i) || [null])[0], addedAt:nowISO()};
}

async function addVersion(d, f, note) {
  if (!d) return;
  try {
    toast('Uploading new version of ' + (d.name || 'model') + '…');
    const vs = versionsOf(d), v = await uploadIfc(f), n = (vs[vs.length-1]?.n || 0) + 1;
    await db.doc('models/' + d.id).update({versions:[...vs, {n, ...v, source:'Uploaded by hand', note:note || ''}], updatedAt:nowISO()});
    toast('Saved as V' + n); editing = null;
    if (views.some(x => x.doc.id === d.id && x.role === 'view')) toast('Saved as V' + n + ' — pick it from the version menu to view it');
  } catch (err) { toast('Upload failed: ' + err.message); }
}

async function addFile(f) {
  const msg = $('upmsg');
  try {
    msg.textContent = 'Uploading…';
    const v = await uploadIfc(f), id = uid('m-'), name = v.fileName.replace(/\.ifc$/i,'').replace(/[_ -]*Rev\d+$/i,'');
    const same = docs.find(d => (d.project || UNSORTED) === ($('uptarget').value || UNSORTED) && baseName(d).toLowerCase() === name.replace(/[^\w.-]+/g,'_').toLowerCase());
    if (same) { msg.textContent = ''; const vs = versionsOf(same), n = vs[vs.length-1].n + 1; await db.doc('models/' + same.id).update({versions:[...vs, {n, ...v, source:'Uploaded by hand'}], updatedAt:nowISO()}); toast('Matched ' + same.name + ' — saved as V' + n + ' (open it from the Library when you need it)'); renderList(); return; }
    await db.doc('models/' + id).set({name, project:$('uptarget').value || UNSORTED, description:'', versions:[{n:1, ...v, source:'Uploaded by hand'}], addedAt:v.addedAt, updatedAt:v.addedAt});
    msg.textContent = ''; toast('Saved to ' + ($('uptarget').value || UNSORTED) + ' — click it in the Library to open it');
  } catch (err) {
    msg.textContent = err.message + ' — opened without saving.';
    try { const r = await readIfcFile(f); openDoc({id:'', name:r.name, localBuf:r.buf, versions:[{n:1, fileName:r.name, sizeBytes:r.buf.length}]}); } catch {}
  }
}

function captureView_1() { const cvw = captureView_0;
  return {...cvw(), ...viewExtras()};
}

function savedViewsHtml_1() {
  const cp = curProj(), all = savedViews, mine = cp ? all.filter(inProj(cp)) : all, filt = cp && !svAll && mine.length < all.length;
  if (filt) savedViews = mine;
  let h; try { h = _svh0(); } finally { savedViews = all; }
  if (cp && mine.length < all.length) h = h.replace('</h3>', '</h3><div class="scopebar">' + (svAll ? 'Views from all projects' : 'Views in <b>' + esc(cp) + '</b>') + '<button class="ic" data-scope="sv">' + (svAll ? 'Only this project' : 'Show all projects') + '</button></div>');
  return h;
}

function wire_library_views_2() {
  savedViewsHtml = savedViewsHtml_1;
}

/* ---------- saved views keep plane colours, names and sheet links ---------- */
function captureView_2() { const f = captureView_1;
  const v = f(), links = [];
  if (Array.isArray(v.sections)) v.sections = v.sections.map((x, i) => sections[i] ? {...x, color:sections[i].color || null} : x);
  for (const [id, L] of shLink) { const i = sections.indexOf(L.sec); if (i >= 0) links.push({sheet:id, sec:i, n0:L.n0.toArray(), d0:L.d0, piv:L.piv.toArray(), B:L.B.elements.slice()}); }
  return {...v, sheetLinks:links};
}

/* Viewpoints tab: only the open coordination model's viewpoints */
function savedViewsHtml_2() {
  const c = curCoord(), ls = coLoaded();
  let h = '<h3>Viewpoints' + (c ? ' <span class="mute" style="font-weight:400">· ' + esc(c.name) + '</span>' : '') + (ls.length ? ' <button class="ic" id="svsave" style="float:right;font-size:12px;color:var(--acc)">＋ Save viewpoint</button>' : '') + '</h3>';
  if (!ls.length) return h + '<p class="mute">Open a coordination model or a model from the Library to see its viewpoints.</p>';
  if (!c) return h + '<p class="mute">' + (ls.length > 1 ? 'No viewpoints yet. Saving one also saves these models as a coordination model.' : 'No viewpoints for this model yet. Set the camera, sections, colours and visibility, then Save viewpoint.') + '</p>';
  const list = coViews(c);
  if (!list.length) return h + '<p class="mute">No viewpoints yet. Set the camera, sections, colours and visibility, then Save viewpoint.</p>';
  for (const v of list) {
    h += '<div class="item sv' + (currentView?.id === v.id ? ' cur' : '') + '" data-v="' + esc(v.id) + '"><button class="op" data-vopen><b><span class="svi">' + VIEWICON + '</span>' + esc(v.name) + '</b><span>' + esc([(v.sections || []).length ? plural(v.sections.length, 'section') : '', (v.markups || []).length ? plural(v.markups.length, 'measurement') : '', coKey(v.models) !== coKey(c.models) ? plural((v.models || []).length, 'model') : ''].filter(Boolean).join(' · ') || 'Camera and visibility') + '</span></button><button class="ic" data-vedit title="Rename or delete viewpoint">⋯</button></div>';
    if (editing === 'v:' + v.id) h += '<div class="edit" data-forv="' + esc(v.id) + '"><label for="vn">Viewpoint name</label><input id="vn" value="' + esc(v.name) + '"><div class="row"><button data-vsave>Save</button><button class="danger" data-vdel>Delete viewpoint</button><button data-cancel>Cancel</button></div><span class="mute">To change what it shows: open it, adjust, then Save viewpoint → Update.</span></div>';
  }
  return h;
}

function wire_library_views_3() {
  savedViewsHtml = savedViewsHtml_2;
}

/* the toolbar Viewpoint button and every other "save viewpoint" entry save at once */
function openSavePanel() { cmpOpen(false); $('svpanel').hidden = true; vpQuickSave(vpTarget()); }

function savedViewsHtml_3() {
  const c = curCoord(), ls = coLoaded();
  let h = '<h3>Viewpoints' + (c ? ' <span class="mute" style="font-weight:400">· ' + esc(c.name) + '</span>' : '') + '</h3>';
  if (!ls.length) return h + '<p class="mute">Open a coordination model or a model from the Library to see its viewpoints.</p>';
  const tgt = vpTarget(), cv = c && currentView && currentView.coordId === c.id ? currentView : null;
  h += '<div class="vptools"><button id="svsave" class="on" title="Save the current camera, sections, colours and visibility as a new viewpoint">＋ Viewpoint</button>' +
    (cv ? '<button data-vpupd title="Save the current view into the open viewpoint">Update “' + esc(cv.name) + '”</button>' : '') +
    '<button data-vfnew title="New folder">＋ Folder</button></div>' +
    '<p class="mute vpnext">Next: “' + esc(vpNextName(c, tgt)) + '”' + (tgt ? ' in ' + esc(tgt) : '') + '</p>';
  if (vpFolderEd === '§new') h += '<div class="mknewf vpnewf"><input id="vfname" placeholder="Folder name, then Enter" maxlength="60" value="' + esc('Folder ' + String(vpFolders(c).length + 1).padStart(2, '0')) + '"></div>';
  if (!c) return h + '<p class="mute">' + (ls.length > 1 ? 'No viewpoints yet. Saving one also saves these models as a coordination model.' : 'No viewpoints for this model yet. Set the camera, sections, colours and visibility, then ＋ Viewpoint.') + '</p>';
  const list = coViews(c), fs = vpFolders(c);
  if (!list.length && !fs.length) return h + '<p class="mute">No viewpoints yet. Set the camera, sections, colours and visibility, then ＋ Viewpoint. Each click saves the next number.</p>';
  /* same structure as the Measurements list: folder rows (fold arrow on the right, count), rows indented under them, loose rows after */
  h += '<div class="vplist" data-vtop>';
  for (const f of fs) {
    const inF = list.filter(v => v.folder === f).sort((a, b) => vpNat(a.name || '', b.name || '')), shut = vpClosed.has(f);
    h += '<div class="mkfold vpfold' + (shut ? ' shut' : '') + (tgt === f ? ' tgt' : '') + '" data-vf="' + esc(f) + '"><button class="mkft" data-vftog title="Fold or unfold this folder"><span class="car">▾</span> ' + SVG('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') + ' <b>' + esc(f) + '</b> <span class="mute">' + inF.length + '</span></button>' +
      '<button class="ic mkb" data-vfadd title="Save a viewpoint in this folder" aria-label="Save a viewpoint in this folder">' + SVG('<path d="M12 5v14M5 12h14"/>') + '</button><button class="ic mkb" data-vfedit title="Rename or delete folder" aria-label="More">⋯</button></div>';
    if (!shut) h += '<div class="mkfin">' + (inF.length ? inF.map(v => vpRow(v, c, fs)).join('') : '<p class="mute mkfempty">Empty: drag viewpoints here, or ＋</p>') + '</div>';
  }
  const loose = list.filter(v => !v.folder || !fs.includes(v.folder)).sort((a, b) => vpNat(a.name || '', b.name || ''));
  for (const v of loose) h += vpRow(v, c, fs);
  h += '</div>';
  if (fs.length && list.length) h += '<p class="mute vphint">Drag a viewpoint onto a folder to move it, or use ⋯.</p>';
  return h;
}

function wire_library_views_4() {
  savedViewsHtml = savedViewsHtml_3;
}

/* rename / move / delete a viewpoint (adds the folder choice) */
async function viewEditClick(e, t) { const f = viewEditClick_0;
  if (!t.closest('[data-vsave]') || !$('vfold')) return f(e, t);
  const ed = t.closest('[data-forv]'), v = savedViews.find(x => x.id === ed.dataset.forv); if (!v || !ensureDb()) return;
  try { await db.doc('views/' + v.id).update({name: $('vn').value.trim() || v.name, folder: $('vfold').value}); editing = null; toast('Saved'); renderView(); } catch (err) { toast(err.message); }
}

function savedViewsHtml_4() { const f = savedViewsHtml_3; return f().replace(/(<div class="vpf[^"]*" data-vf="[^"]*"><button class="op" data-vftog><b>[^<]*<\/b>)<span>[^<]*<\/span>/g, '$1'); }

function wire_library_views_5() {
  savedViewsHtml = savedViewsHtml_4;
}

function captureView() { const f = captureView_2; const v = f(); if (R3.sk.strokes.length && !R3.sk.hiddenByMove) v.sketch = {strokes:R3.sk.strokes.slice(0, 400).map(s => ({...s, pts:s.pts.slice(0, 2000).map(p => [+p[0].toFixed(4), +p[1].toFixed(4)])})), cam:R3.sk.cam || r3SkCam(), aspect:+(stage.clientWidth / Math.max(1, stage.clientHeight)).toFixed(4)}; else v.sketch = null; return v; }
