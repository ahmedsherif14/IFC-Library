'use strict';
/* IFC Library, part 04-library-views.js: tabs + resizers, library (projects, models, versions), saved views.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= tabs + resizers ================= */
const tabs = ['models','view','tree','find','cmts','sheets','look','more'];
let treeMode = store.get('treeMode', 'str');
function tab(n) {
  tabs.forEach(t => $('t-'+t).classList.toggle('on', t === n));
  ['models','view','find','cmts','sheets','look','more'].forEach(t => $('p-'+t).hidden = t !== n);
  $('treesw').hidden = n !== 'tree'; $('p-tree').hidden = !(n === 'tree' && treeMode === 'str'); $('p-cls').hidden = !(n === 'tree' && treeMode === 'cls');
  if (n === 'tree') revealSoon(); if (n === 'find') renderFind(); if (n === 'sheets') renderSheets(); if (n === 'look') renderLooks(); if (n === 'more') renderMore();
}
function setTreeMode(m) { treeMode = m; store.set('treeMode', m); $('tm-str').classList.toggle('on', m === 'str'); $('tm-cls').classList.toggle('on', m === 'cls'); tab('tree'); }
$('tm-str').onclick = () => setTreeMode('str'); $('tm-cls').onclick = () => setTreeMode('cls'); setTreeMode(treeMode); tab('models');
tabs.forEach(t => $('t-'+t).onclick = () => tab(t));
function dragger(el, move) { el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); const mv = ev => move(ev); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', () => el.removeEventListener('pointermove', mv), {once:true}); }); }
$('app').style.setProperty('--sw', store.get('sw', 360) + 'px');
dragger($('vsplit'), e => { const w = Math.max(280, Math.min(680, e.clientX)); $('app').style.setProperty('--sw', w + 'px'); store.set('sw', w); });
const sp = store.get('split', 0.58); $('browser').style.flex = '1 1 ' + sp*100 + '%'; $('propsBox').style.flex = '1 1 ' + (1-sp)*100 + '%';
dragger($('split'), e => { const r = $('browser').parentElement.getBoundingClientRect(), f = Math.max(0.2, Math.min(0.85, (e.clientY-r.top)/r.height)); $('browser').style.flex = '1 1 ' + f*100 + '%'; $('propsBox').style.flex = '1 1 ' + (1-f)*100 + '%'; store.set('split', f); });
function veil(title, sub, pct) { $('veil').hidden = !title; if (!title) return; $('vt').textContent = title; $('vs').textContent = sub || ''; $('prog').hidden = pct == null; if (pct != null) $('pbar').style.width = Math.round(pct*100) + '%'; }

/* ================= library: projects + models + versions ================= */
let db = null, assets = null, downloads = null, docs = [], projDocs = [], editing = null, folded = new Set(store.get('folded', []));
const projectNames = () => [...new Set([...projDocs.map(p => p.name), ...docs.map(d => d.project || UNSORTED)])].filter(Boolean).sort((a,b) => a.localeCompare(b));
const inView = id => views.some(v => v.doc.id === id && v.role === 'view');
function renderList() {
  const q = $('q').value.trim().toLowerCase(), names = projectNames(), tgt = $('uptarget').value || store.get('uptarget', '');
  $('uptarget').innerHTML = (names.length ? names : [UNSORTED]).map(n => '<option' + (n === tgt ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  $('count').textContent = docs.length + (docs.length === 1 ? ' model · ' : ' models · ') + names.length + (names.length === 1 ? ' project' : ' projects');
  const match = d => !q || [d.name,d.project,d.description,...versionsOf(d).map(v => v.fileName + ' ' + (v.source||''))].join(' ').toLowerCase().includes(q);
  let h = '';
  for (const p of names) {
    const ms = docs.filter(d => (d.project || UNSORTED) === p && match(d)); if (q && !ms.length) continue;
    const total = docs.filter(d => (d.project || UNSORTED) === p).length, fold = folded.has(p) && !q;
    h += '<div class="grp" data-p="' + esc(p) + '"><button class="ic" data-fold aria-label="Collapse">' + (fold ? '▸' : '▾') + '</button><span class="nm" data-fold>' + esc(p) + '</span><em>' + total + '</em><button class="ic" data-pedit title="Rename or delete project">⋯</button></div>';
    if (editing === 'p:' + p) h += '<div class="edit"><label for="pn">Project name</label><input id="pn" value="' + esc(p) + '"><div class="row"><button data-psave>Save</button>' + (total ? '' : '<button class="danger" data-pdel>Delete project</button>') + '<button data-cancel>Cancel</button></div>' + (total ? '<span class="mute">Move or delete its models to be able to delete it.</span>' : '') + '</div>';
    if (fold) continue;
    if (!ms.length) h += '<div class="mute" style="padding:2px 10px 6px">Empty — drag models here.</div>';
    for (const d of ms) {
      const vs = versionsOf(d), tip = vs[vs.length-1];
      h += '<div class="item' + (active?.doc.id === d.id ? ' cur' : '') + '" draggable="true" data-id="' + esc(d.id) + '"><button class="op" data-open><b>' + esc(d.name || tip?.fileName) + '<span class="ver">V' + (tip?.n || 1) + '</span></b><span>' + esc([fmtDate(tip?.addedAt), fmtSize(tip?.sizeBytes), vs.length > 1 ? vs.length + ' versions' : ''].filter(Boolean).join(' · ')) + '</span></button>' +
        '<button class="ic" data-add title="Add to the current view">' + (inView(d.id) ? '✓' : '＋') + '</button><button class="ic" data-medit title="Versions, edit, move or delete">⋯</button></div>';
      if (editing === 'm:' + d.id) h += editForm(d, names);
    }
    const pv = [];
    for (const v of pv) {
      h += '<div class="item sv' + (currentView?.id === v.id ? ' cur' : '') + '" data-v="' + esc(v.id) + '"><button class="op" data-vopen><b><span class="svi">' + VIEWICON + '</span>' + esc(v.name) + '</b><span>Saved view · ' + (v.models || []).length + ' model' + ((v.models || []).length === 1 ? '' : 's') + ((v.models || []).some(m => m.pin != null) ? ' · some pinned' : ' · always latest') + '</span></button><button class="ic" data-vedit title="Rename or delete view">⋯</button></div>';
      if (editing === 'v:' + v.id) h += '<div class="edit" data-forv="' + esc(v.id) + '"><label for="vn">View name</label><input id="vn" value="' + esc(v.name) + '"><div class="row"><button data-vsave>Save</button><button class="danger" data-vdel>Delete view</button><button data-cancel>Cancel</button></div><span class="mute">To change what it shows: open it, adjust, then Save view → Update.</span></div>';
    }
  }
  $('list').innerHTML = h || '<p class="mute">' + (docs.length ? 'No models match.' : 'No models yet. Ask Claude in any chat to “add this IFC to my IFC Library”, or drop a file above.') + '</p>';
}
function editForm(d, names) {
  const vs = versionsOf(d), tipN = vs[vs.length-1]?.n;
  return '<div class="edit" data-for="' + esc(d.id) + '"><label for="en">Name (no version — versions are tracked below)</label><input id="en" value="' + esc(d.name || '') + '"><label for="ep">Project</label><select id="ep">' + names.map(n => '<option' + (n === (d.project || UNSORTED) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><label for="ed">Notes</label><textarea id="ed" rows="2">' + esc(d.description || '') + '</textarea>' +
    '<div class="row"><button data-msave>Save</button><button data-cancel>Close</button><button class="danger" data-mdel>Delete model</button></div>' +
    '<label>Versions</label>' + vs.slice().reverse().map(v => '<div class="vrow" data-n="' + v.n + '"><b>V' + v.n + '</b><span>' + esc([fmtDate(v.addedAt), fmtSize(v.sizeBytes), v.rev ? 'file ' + v.rev : '', v.note || v.source].filter(Boolean).join(' · ')) + (v.n === tipN ? ' · latest' : '') + '</span><button data-vview>View</button>' + (vs.length > 1 ? '<button data-vcmp title="Compare this version with the latest">Compare</button>' : '') + '<button data-vdl>Download</button>' + (v.n === tipN ? '' : '<button data-vrestore title="Make this the latest version again (adds a new version)">Restore</button>') + '</div>').join('') +
    '<div class="row" style="margin-top:6px"><label class="f" style="font-size:13px;color:var(--ink);text-decoration:underline;cursor:pointer" for="vfile">Upload new version…</label><input id="vfile" type="file" accept=".ifc,.ifczip,.zip" hidden><input id="vnote" placeholder="What changed (optional)" style="flex:1 1 160px;font-size:14px;padding:4px 8px"></div><span class="mute">You can also drop an .ifc / .ifczip onto the model row.</span></div>';
}
$('q').oninput = renderList;
$('uptarget').onchange = () => store.set('uptarget', $('uptarget').value);
const ensureDb = () => { if (!db) { toast('Library storage is not available here.'); return false; } return true; };
$('list').addEventListener('click', async e => {
  const t = e.target, grp = t.closest('.grp'), it = t.closest('.item'), ed = t.closest('.edit'), vr = t.closest('.vrow');
  if (grp && t.closest('[data-fold]')) { const p = grp.dataset.p; folded.has(p) ? folded.delete(p) : folded.add(p); store.set('folded', [...folded]); return renderList(); }
  if (grp && t.closest('[data-pedit]')) { editing = editing === 'p:' + grp.dataset.p ? null : 'p:' + grp.dataset.p; return renderList(); }
  if (false && it && t.closest('[data-vopen]')) { if (location.hash.slice(1) === it.dataset.v) route(true); else location.hash = it.dataset.v; return; }
  if (it && t.closest('[data-vedit]')) { editing = editing === 'v:' + it.dataset.v ? null : 'v:' + it.dataset.v; return renderList(); }
  if (ed?.dataset.forv) {
    const v = savedViews.find(x => x.id === ed.dataset.forv);
    try {
      if (t.closest('[data-vsave]') && v) { await db.doc('views/' + v.id).update({name:$('vn').value.trim() || v.name}); editing = null; toast('Renamed'); }
      else if (t.closest('[data-vdel]') && v) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } await db.doc('views/' + v.id).delete(); editing = null; if (currentView?.id === v.id) currentView = null; toast('View deleted'); }
      else if (t.closest('[data-cancel]')) { editing = null; renderList(); }
    } catch (err) { toast(err.message); }
    return;
  }
  if (it && t.closest('[data-open]')) { if (location.hash.slice(1) === it.dataset.id) route(true); else location.hash = it.dataset.id; return; }
  if (it && t.closest('[data-add]')) { const d = docs.find(x => x.id === it.dataset.id); if (d && !inView(d.id)) addToView(d); return; }
  if (it && t.closest('[data-medit]')) { editing = editing === 'm:' + it.dataset.id ? null : 'm:' + it.dataset.id; return renderList(); }
  if (!ed) return;
  if (t.closest('[data-cancel]')) { editing = null; return renderList(); }
  const d = docs.find(x => x.id === ed.dataset.for);
  try {
    if (t.closest('[data-psave]')) { const old = editing.slice(2), nn = $('pn').value.trim(); if (nn && nn !== old) await renameProject(old, nn); editing = null; renderList(); }
    else if (t.closest('[data-pdel]')) { if (t.dataset.sure) { const p = projDocs.filter(x => x.name === editing.slice(2)); for (const x of p) await db.doc('projects/' + x.id).delete(); editing = null; renderList(); } else { t.dataset.sure = 1; t.textContent = 'Click again to delete'; } }
    else if (t.closest('[data-msave]')) { await db.doc('models/' + d.id).update({name:$('en').value.trim() || d.name, project:$('ep').value, description:$('ed').value.trim()}); toast('Saved'); }
    else if (t.closest('[data-mdel]')) {
      if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again — deletes all versions'; return; }
      await db.doc('models/' + d.id).delete();
      if (assets) for (const v of versionsOf(d)) if (!docs.some(o => o.id !== d.id && versionsOf(o).some(x => x.assetId === v.assetId))) await assets.delete(v.assetId).catch(() => {});
      editing = null; views.filter(v => v.doc.id === d.id).forEach(unloadModel); afterSceneChange(false); history.replaceState(null,'',location.pathname); toast('Deleted');
    }
    else if (vr && t.closest('[data-vview]')) { const n = +vr.dataset.n, L = views.find(v => v.doc.id === d.id && v.role === 'view'); L ? switchVersion(L, n) : openDoc(d, n); }
    else if (vr && t.closest('[data-vcmp]')) { const n = +vr.dataset.n, tip = tipOf(d).n; const go = async () => runCompare(n === tip ? versionsOf(d).slice(-2)[0].n : n);
      const L = views.find(v => v.doc.id === d.id && v.role === 'view'); if (!L || L.n !== tip) { await (L ? switchVersion(L, tip) : openDoc(d, tip)); } active = views.find(v => v.doc.id === d.id && v.role === 'view') || active; go(); }
    else if (vr && t.closest('[data-vdl]')) await download(d, +vr.dataset.n);
    else if (vr && t.closest('[data-vrestore]')) {
      const v = verOf(d, +vr.dataset.n), vs = versionsOf(d), n = vs[vs.length-1].n + 1;
      await db.doc('models/' + d.id).update({versions:[...vs, {n, assetId:v.assetId, fileName:v.fileName, sizeBytes:v.sizeBytes, rev:v.rev || null, addedAt:nowISO(), source:'Restored', note:'Restored from V' + v.n, restoredFrom:v.n}], updatedAt:nowISO()});
      toast('V' + v.n + ' restored as V' + n);
    }
  } catch (err) { toast('Could not save: ' + err.message); }
});
$('list').addEventListener('change', e => { if (e.target.id === 'vfile' && e.target.files[0]) { const d = docs.find(x => x.id === e.target.closest('.edit').dataset.for); addVersion(d, e.target.files[0], $('vnote')?.value.trim()); } });
async function renameProject(old, nn) {
  if (!ensureDb()) return;
  const clash = projDocs.find(p => p.name.toLowerCase() === nn.toLowerCase() && p.name !== old), pds = projDocs.filter(p => p.name === old);
  if (pds.length && !clash) { await db.doc('projects/' + pds[0].id).update({name:nn}); for (const x of pds.slice(1)) await db.doc('projects/' + x.id).delete(); }
  else if (pds.length && clash) for (const x of pds) await db.doc('projects/' + x.id).delete();
  else if (!clash) await db.doc('projects/' + uid('p-')).set({name:nn, createdAt:nowISO()});
  for (const d of docs.filter(d => (d.project || UNSORTED) === old)) await db.doc('models/' + d.id).update({project: clash ? clash.name : nn});
  toast('Project renamed');
}
async function moveModel(id, project) { const d = docs.find(x => x.id === id); if (!d || (d.project || UNSORTED) === project || !ensureDb()) return; try { await db.doc('models/' + id).update({project}); toast('Moved to ' + project); } catch (err) { toast('Could not move: ' + err.message); } }
$('list').addEventListener('dragstart', e => { const it = e.target.closest?.('.item'); if (it) { e.dataTransfer.setData('text/x-model', it.dataset.id); e.dataTransfer.effectAllowed = 'move'; } });
$('list').addEventListener('dragover', e => {
  const g = e.target.closest('.grp'), it = e.target.closest('.item'); document.querySelectorAll('.dropok').forEach(x => x.classList.remove('dropok'));
  if (g && e.dataTransfer.types.includes('text/x-model')) { e.preventDefault(); e.stopPropagation(); g.classList.add('dropok'); }
  else if (it && e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); it.classList.add('dropok'); }
});
$('list').addEventListener('drop', e => {
  const g = e.target.closest('.grp'), it = e.target.closest('.item'), id = e.dataTransfer.getData('text/x-model'), f = e.dataTransfer.files?.[0];
  document.querySelectorAll('.dropok').forEach(x => x.classList.remove('dropok')); $('drop').classList.remove('hot');
  if (g && id) { e.preventDefault(); e.stopPropagation(); moveModel(id, g.dataset.p); }
  else if (it && f) { e.preventDefault(); e.stopPropagation(); addVersion(docs.find(x => x.id === it.dataset.id), f, ''); }
});
$('newproj').onclick = () => { $('npform').hidden = false; $('npname').value = ''; $('npname').focus(); };
$('npno').onclick = () => $('npform').hidden = true;
async function createProject() {
  const n = $('npname').value.trim(); if (!n || !ensureDb()) return;
  if (projectNames().some(p => p.toLowerCase() === n.toLowerCase())) return toast('That project already exists');
  try { await db.doc('projects/' + uid('p-')).set({name:n, createdAt:nowISO()}); $('npform').hidden = true; toast('Project created'); } catch (err) { toast('Could not create: ' + err.message); }
}
$('npok').onclick = createProject; $('npname').addEventListener('keydown', e => e.key === 'Enter' && createProject());

async function download(d, n) {
  if (!downloads) return toast('Downloads are not available in this view.');
  const v = verOf(d, n);
  try {
    toast('Preparing V' + v.n + '…');
    const buf = await fetchAsset(v.assetId), fn = baseName(d) + '_V' + v.n;
    await downloads.save({filename: fn + '.zip', data: window.fflate.zipSync({[fn + '.ifc']: buf}, {level:6})});
  } catch (err) { if (err?.code !== 'declined') toast('Download failed: ' + (err.message || err.code)); }
}
let lastRouted = null;
function route(force) {
  const id = location.hash.slice(1); if (!id || (!force && id === lastRouted)) return;
  if (id.startsWith('v-')) { const v = savedViews.find(x => x.id === id); if (v) { lastRouted = id; openSavedView(v); } return; }
  if (id.startsWith('c-')) { const c = allCmts.find(x => x.id === id); if (c && docs.some(d => d.id === c.modelId)) { lastRouted = id; openComment(c); } return; }
  if (id.startsWith('sel-')) { const [mid, gs] = id.slice(4).split('~'), d = docs.find(x => x.id === mid); if (d && gs) { lastRouted = id; openSelection(d, decodeURIComponent(gs).split(',').filter(Boolean)); } return; }
  const d = docs.find(x => x.id === id); if (d) { lastRouted = id; currentView = null; openDoc(d); }
}

/* ================= saved views (like NWF: models follow their latest version unless pinned) ================= */
let savedViews = [];
function savedViewsHtml() {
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
async function viewEditClick(e, t) {
  const ed = t.closest('[data-forv]'), v = savedViews.find(x => x.id === ed.dataset.forv); if (!v || !ensureDb()) return;
  try {
    if (t.closest('[data-vsave]')) { await db.doc('views/' + v.id).update({name:$('vn').value.trim() || v.name}); editing = null; toast('Renamed'); }
    else if (t.closest('[data-vdel]')) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } await db.doc('views/' + v.id).delete(); editing = null; if (currentView?.id === v.id) currentView = null; toast('View deleted'); }
    else if (t.closest('[data-cancel]')) { editing = null; renderView(); }
  } catch (err) { toast(err.message); }
}
function captureView() {
  const vs = views.filter(v => v.role === 'view' && v.doc.id);
  const guidsOf = set => { const out = {}; for (const k of set) { const {L, id} = parseKey(k); if (!L?.doc.id || L.role !== 'view') continue; const g = val(lineOf(L, id).GlobalId); if (g) (out[L.doc.id] ||= []).push(g); } for (const k in out) out[k] = out[k].slice(0, 3000); return out; };
  return {models: vs.map(L => ({modelId:L.doc.id, pin: L.n === tipOf(L.doc)?.n ? null : L.n, visible:L.visible, ghost:L.ghost})),
    activeId: active?.doc.id || null, camera:{pos:camera.position.toArray(), target:controls.target.toArray()}, appear, xray, sections:sections.map(x => ({name:x.name, kind:x.kind, n:x.n.toArray(), d:x.d, on:x.on, ...(x.box ? {box:x.box, axis:x.axis} : {})})),
    markups:markupData(), showMarkups, sheetsOn:[...sheetsOn],
    classesOff:[...classes].filter(([,c]) => !c.on).map(([n]) => n), hidden:guidsOf(hidden), iso: isoSet ? guidsOf(isoSet) : null, project: active?.doc.project || UNSORTED};
}
function openSavePanel() {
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
  exitCompare(true); const same = sameModelsAs(v.models), u = vpUse(v); if (!same) [...views].forEach(unloadModel); if (u.vis || !same) { hidden.clear(); isoSet = null; } sel.clear(); currentView = v; viewExtrasPending = v; if (v.coordId) currentCoord = v.coordId;
  if (u.vis && Array.isArray(v.sheetsOn)) { sheetsOn = new Set(v.sheetsOn); saveSheetsOn(); }
  const missing = [];
  for (const m of v.models || []) {
    const d = docs.find(x => x.id === m.modelId); if (!d) { missing.push(m.modelId); continue; }
    const L = same ? views.find(x => x.role === 'view' && x.doc.id === m.modelId) : await loadModel(d, m.pin ?? undefined); if (u.vis || !same) L.visible = m.visible !== false; if (u.look || !same) L.ghost = !!m.ghost;
    if (m.modelId === v.activeId || !active) active = L;
  }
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

addEventListener('hashchange', () => route());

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
$('file').onchange = e => e.target.files[0] && addFile(e.target.files[0]);
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); $('drop').classList.add('hot'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('hot'); });
addEventListener('drop', e => { $('drop').classList.remove('hot'); if (e.target.closest?.('.thumbs-drop')) return; const f = e.dataTransfer?.files?.[0]; if (f && IFC_RE.test(f.name)) { e.preventDefault(); addFile(f); } else if (f && (/\.pdf$/i.test(f.name) || f.type === 'application/pdf')) { e.preventDefault(); tab('sheets'); addSheets(f); } else if (f) e.preventDefault(); });

