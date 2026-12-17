'use strict';
/* library/views.js: saved views (like NWF) */

/* ================= saved views (like NWF: models follow their latest version unless pinned) ================= */
let savedViews = [];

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
  const missing = [], failed = [];
  { const nL = same ? 0 : (v.models || []).filter(m => docs.some(x => x.id === m.modelId) && !reuse.has(m.modelId)).length; ldMulti = nL > 1 ? {i:0, n:nL} : null; }
  try {
  for (const m of v.models || []) {
    const d = docs.find(x => x.id === m.modelId); if (!d) { missing.push(m.modelId); continue; }
    let L; try { L = same ? views.find(x => x.role === 'view' && x.doc.id === m.modelId) : reuse.get(m.modelId) || await ldStep(() => loadModel(d, m.pin ?? undefined)); } catch (err) { failed.push(d.name || 'model'); console.warn(err); continue; } if (!L) continue; if (u.vis || !same) L.visible = m.visible !== false; if (u.look || !same) L.ghost = !!m.ghost;
    if (m.modelId === v.activeId || !active) active = L;
  }
  } finally { ldMulti = null; }
  if (u.look && v.appear) { appear = v.appear; $('appear').value = appear; }
  if (u.meas) { showMarkups = v.showMarkups !== false; setMarkups(v.markups || []); }
  if (u.look) { xray = !!v.xray; $('xray').classList.toggle('on', xray); }
  if (u.vis || !same) { rebuildClasses(); for (const n of v.classesOff || []) { const c = classes.get(n) || classes.get(prettyClass(n)); if (c) c.on = false; } }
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
  toast('Opened view “' + v.name + '”' + (missing.length ? ' — ' + missing.length + ' model(s) no longer in the library' : upd ? ' · latest versions' : '') + (failed.length ? ' — could not load ' + failed.join(', ') : ''));
});

function wire_library_views() {
  fqWatch('vp', () => { const vp = $('p-vp'); if (!vp) return; const st = vp.scrollTop; vp.innerHTML = savedViewsHtml(); vp.scrollTop = st; });
  addEventListener('hashchange', () => route());
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) addFile(f); };   // cleared so picking the same file again (a new version) still fires
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); $('drop').classList.add('hot'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('hot'); });
  addEventListener('drop', e => { $('drop').classList.remove('hot'); if (e.target.closest?.('.thumbs-drop')) return; const f = e.dataTransfer?.files?.[0]; if (f && IFC_RE.test(f.name)) { e.preventDefault(); addFile(f); } else if (f && (/\.pdf$/i.test(f.name) || f.type === 'application/pdf')) { e.preventDefault(); tab('sheets'); addSheets(f); } else if (f) e.preventDefault(); });
}

/* compress in 1 MB steps so the card can show a real percent and the page stays responsive */
async function zipIfc(name, buf, onProg) {
  const F = window.fflate, out = []; let ok, bad; const fin = new Promise((r, j) => { ok = r; bad = j; });
  const z = new F.Zip((err, d, final) => { if (err) return bad(err); out.push(d); if (final) ok(); });
  const f = new F.ZipDeflate(name, {level:6}); z.add(f);
  const C = 1 << 20;
  if (!buf.length) f.push(new Uint8Array(0), true);
  for (let i = 0; i < buf.length; i += C) { f.push(buf.subarray(i, i + C), i + C >= buf.length); onProg(Math.min(1, (i + C) / buf.length)); await new Promise(r => setTimeout(r, 0)); }
  z.end(); await fin;
  const all = new Uint8Array(out.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of out) { all.set(c, o); o += c.length; } return all;
}

/* upload one IFC: Reading, Compressing n%, Uploading (moving bar with size and seconds; storage doesn't report a percent) */
async function uploadIfc(f) {
  if (!db || !assets) throw new Error('Saving needs edit access');
  const say = (t, s, p) => { if (!busy) veil(t, s, p); };   // a model loading at the same time keeps the card
  let tick = null;
  try {
    say('Uploading ' + f.name + '…', 'Reading the file', 'ind');
    const {buf, name} = await readIfcFile(f);
    const zipped = await zipIfc(name, buf, p => say('Uploading ' + name + '…', 'Compressing ' + fmtSize(buf.length), p));
    say('Uploading ' + name + '…', 'Preparing', 'ind'); await new Promise(r => setTimeout(r, 0));
    const packed = new TextEncoder().encode(bytesToB64(zipped));
    if (packed.length > 32*1024*1024) throw new Error('Too large even compressed (' + fmtSize(packed.length) + ' of 32 MB)');
    const t0 = Date.now(), up = () => say('Uploading ' + name + '…', 'Sending ' + fmtSize(packed.length) + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s', 'ind');
    up(); tick = setInterval(up, 1000);
    const a = await assets.upload(new Blob([packed], {type:'text/plain'}));
    cachePut(a.id, buf);
    return {assetId:a.id, fileName:name, sizeBytes:buf.length, storedBytes:packed.length, enc:'ifczip-b64', rev:(name.match(/Rev\d+/i) || [null])[0], addedAt:nowISO()};
  } finally { clearInterval(tick); if (!busy) veilIdle(); }
}

async function addVersion(d, f, note) {
  if (!d) return;
  try {
    toast('Uploading new version of ' + (d.name || 'model') + '…');
    const vs = versionsOf(d), v = await uploadIfc(f), n = (vs[vs.length-1]?.n || 0) + 1;
    await db.doc('models/' + d.id).update({versions:[...vs, {n, ...v, source:'Uploaded by hand', note:note || ''}], updatedAt:nowISO()});
    toast('Saved as V' + n); editing = null; auditLog(d.id, 'version', {n, note: note || ''}); nmWarn(v.fileName, d.project || UNSORTED);
    if (views.some(x => x.doc.id === d.id && x.role === 'view')) toast('Saved as V' + n + ' — pick it from the version menu to view it');
  } catch (err) { toast('Upload failed: ' + err.message); }
}

async function addFile(f) {
  const msg = $('upmsg');
  try {
    msg.textContent = 'Uploading…';
    const v = await uploadIfc(f), id = uid('m-'), name = v.fileName.replace(/\.ifc$/i,'').replace(/[_ -]*Rev\d+$/i,'');
    const same = docs.find(d => (d.project || UNSORTED) === ($('uptarget').value || UNSORTED) && baseName(d).toLowerCase() === name.replace(/[^\w.-]+/g,'_').toLowerCase());
    if (same) { msg.textContent = ''; const vs = versionsOf(same), n = (vs[vs.length-1]?.n || 0) + 1; await db.doc('models/' + same.id).update({versions:[...vs, {n, ...v, source:'Uploaded by hand'}], updatedAt:nowISO()}); toast('Matched ' + same.name + ' — saved as V' + n + ' (open it from the Library when you need it)'); auditLog(same.id, 'version', {n}); nmWarn(v.fileName, same.project || UNSORTED); renderList(); return; }
    await db.doc('models/' + id).set({name, project:$('uptarget').value || UNSORTED, description:'', versions:[{n:1, ...v, source:'Uploaded by hand'}], status:'wip', statusLog:[{s:'wip', at:v.addedAt}], addedAt:v.addedAt, updatedAt:v.addedAt});
    auditLog(id, 'upload', {n:1, note:v.fileName});
    msg.textContent = ''; toast('Saved to ' + ($('uptarget').value || UNSORTED) + ' — click it in the Library to open it'); nmWarn(v.fileName, $('uptarget').value || UNSORTED);
  } catch (err) {
    let r = null; try { r = await readIfcFile(f); } catch {}
    msg.textContent = err.message + (r ? ' — opened without saving.' : '');
    if (r) openDoc({id:'', name:r.name, localBuf:r.buf, versions:[{n:1, fileName:r.name, sizeBytes:r.buf.length}]});
  }
}

/* ---------- saved views keep plane colours, names and sheet links ---------- */
/* Viewpoints tab: only the open coordination model's viewpoints */
/* the toolbar Viewpoint button and every other "save viewpoint" entry save at once */
function openSavePanel() { cmpOpen(false); $('svpanel').hidden = true; vpQuickSave(vpTarget()); }

/* rename / move / delete a viewpoint (adds the folder choice) */
async function viewEditClick(e, t) {
  const ed = t.closest('[data-forv]'), v = savedViews.find(x => x.id === ed.dataset.forv); if (!v || !ensureDb()) return;
  try {
    if (t.closest('[data-vsave]') && $('vfold')) { await db.doc('views/' + v.id).update({name: $('vn').value.trim() || v.name, folder: $('vfold').value}); editing = null; toast('Saved'); renderView(); }
    else if (t.closest('[data-vsave]')) { await db.doc('views/' + v.id).update({name:$('vn').value.trim() || v.name}); editing = null; toast('Renamed'); }
    else if (t.closest('[data-vdel]')) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } await db.doc('views/' + v.id).delete(); editing = null; if (currentView?.id === v.id) currentView = null; toast('View deleted'); }
    else if (t.closest('[data-cancel]')) { editing = null; renderView(); }
  } catch (err) { toast(err.message); }
}

function savedViewsHtml() {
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
  /* same folder header as every list (fdHead in ui/folders.js), rows indented under them, loose rows after */
  /* shared filter box (ui/filterbox.js): folders with a match open, the rest hide; a folder whose name matches shows all its rows */
  const fq = fqOn('vp'), hitV = v => fqHit('vp', v.name, v.folder);
  if (list.length > 1 || fs.length) h += fqHtml('vp', 'Search viewpoints');
  h += '<div class="vplist" data-vtop>';
  let shown = 0;
  for (const f of fs) {
    let inF = list.filter(v => v.folder === f).sort((a, b) => vpNat(a.name || '', b.name || '')), shut = vpClosed.has(f);
    if (fq) { if (!fqHit('vp', f)) inF = inF.filter(hitV); if (!inF.length && !fqHit('vp', f)) continue; shut = false; }
    shown += inF.length + 1;
    h += fdHead({name: f, count: inF.length, shut, cls: 'vpfold' + (tgt === f ? ' tgt' : ''), attrs: ' data-vf="' + esc(f) + '"', fold: ' data-vftog',
      tools: '<button class="ic mkb" data-vfadd title="Save a viewpoint in this folder" aria-label="Save a viewpoint in this folder">' + SVG('<path d="M12 5v14M5 12h14"/>') + '</button><button class="ic mkb" data-vfedit title="Rename or delete folder" aria-label="More">⋯</button>'});
    if (!shut) h += fdBody(inF.map(v => vpRow(v, c, fs)).join(''));
  }
  const loose = list.filter(v => (!v.folder || !fs.includes(v.folder)) && (!fq || hitV(v))).sort((a, b) => vpNat(a.name || '', b.name || ''));
  for (const v of loose) h += vpRow(v, c, fs);
  shown += loose.length;
  h += '</div>';
  if (fq && !shown) h += '<p class="mute fqnone">No viewpoints match. Esc clears the search.</p>';
  if (fs.length && list.length) h += '<p class="mute vphint">Drag a viewpoint onto a folder to move it, or use ⋯.</p>';
  return h;
}

function captureView() {
  const vs = views.filter(v => v.role === 'view' && v.doc.id);
  const guidsOf = set => { const out = {}; for (const k of set) { const {L, id} = parseKey(k); if (!L?.doc.id || L.role !== 'view') continue; const g = val(lineOf(L, id).GlobalId); if (g) (out[L.doc.id] ||= []).push(g); } for (const k in out) out[k] = out[k].slice(0, 3000); return out; };
  const v = {models: vs.filter(L => !(L.vpOff && !L.visible)).map(L => ({modelId:L.doc.id, pin: L.n === tipOf(L.doc)?.n ? null : L.n, visible:L.visible, ghost:L.ghost})),
    activeId: active?.doc.id || null, camera:{pos:camera.position.toArray(), target:controls.target.toArray()}, appear, xray, sections:sections.map(x => ({name:x.name, kind:x.kind, n:x.n.toArray(), d:x.d, on:x.on, ...(x.box ? {box:x.box, axis:x.axis} : {})})),
    markups:markupData(), showMarkups, sheetsOn:[...sheetsOn],
    classesOff:[...classes].filter(([,c]) => !c.on).map(([n]) => n), hidden:guidsOf(hidden), iso: isoSet ? guidsOf(isoSet) : null, project: active?.doc.project || UNSORTED, ...viewExtras()};
  v.sections = v.sections.map((x, i) => sections[i] ? {...x, color:sections[i].color || null} : x);
  v.sheetLinks = [];
  for (const [id, L] of shLink) { const i = sections.indexOf(L.sec); if (i >= 0) v.sheetLinks.push({sheet:id, sec:i, n0:L.n0.toArray(), d0:L.d0, piv:L.piv.toArray(), B:L.B.elements.slice()}); }
  if (R3.sk.strokes.length && !R3.sk.hiddenByMove) v.sketch = {strokes:R3.sk.strokes.slice(0, 400).map(s => ({...s, pts:s.pts.slice(0, 2000).map(p => [+p[0].toFixed(4), +p[1].toFixed(4)])})), cam:R3.sk.cam || r3SkCam(), aspect:+(stage.clientWidth / Math.max(1, stage.clientHeight)).toFixed(4)}; else v.sketch = null;
  return v;
}
