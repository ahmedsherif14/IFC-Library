'use strict';
/* library/list.js: library: projects, models, versions, upload, rename, move */

let renderList = renderList_0;

/* ================= library: projects + models + versions ================= */
let db, assets, downloads, docs, projDocs, editing, folded;

function wire_library_list() {
  db = null;
  assets = null;
  downloads = null;
  docs = [];
  projDocs = [];
  editing = null;
  folded = new Set(store.get('folded', []));
  $('q').oninput = renderList;
  $('uptarget').onchange = () => store.set('uptarget', $('uptarget').value);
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
  $('npok').onclick = createProject;
  $('npname').addEventListener('keydown', e => e.key === 'Enter' && createProject());
}

const projectNames = () => [...new Set([...projDocs.map(p => p.name), ...docs.map(d => d.project || UNSORTED)])].filter(Boolean).sort((a,b) => a.localeCompare(b));

const inView = id => views.some(v => v.doc.id === id && v.role === 'view');

function renderList_0() {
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

const ensureDb = () => { if (!db) { toast('Library storage is not available here.'); return false; } return true; };

async function renameProject_0(old, nn) {
  if (!ensureDb()) return;
  const clash = projDocs.find(p => p.name.toLowerCase() === nn.toLowerCase() && p.name !== old), pds = projDocs.filter(p => p.name === old);
  if (pds.length && !clash) { await db.doc('projects/' + pds[0].id).update({name:nn}); for (const x of pds.slice(1)) await db.doc('projects/' + x.id).delete(); }
  else if (pds.length && clash) for (const x of pds) await db.doc('projects/' + x.id).delete();
  else if (!clash) await db.doc('projects/' + uid('p-')).set({name:nn, createdAt:nowISO()});
  for (const d of docs.filter(d => (d.project || UNSORTED) === old)) await db.doc('models/' + d.id).update({project: clash ? clash.name : nn});
  toast('Project renamed');
}

async function moveModel(id, project) { const d = docs.find(x => x.id === id); if (!d || (d.project || UNSORTED) === project || !ensureDb()) return; try { await db.doc('models/' + id).update({project}); toast('Moved to ' + project); } catch (err) { toast('Could not move: ' + err.message); } }

async function createProject() {
  const n = $('npname').value.trim(); if (!n || !ensureDb()) return;
  if (projectNames().some(p => p.toLowerCase() === n.toLowerCase())) return toast('That project already exists');
  try { await db.doc('projects/' + uid('p-')).set({name:n, createdAt:nowISO()}); $('npform').hidden = true; toast('Project created'); } catch (err) { toast('Could not create: ' + err.message); }
}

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

function route_0(force) {
  const id = location.hash.slice(1); if (!id || (!force && id === lastRouted)) return;
  if (id.startsWith('v-')) { const v = savedViews.find(x => x.id === id); if (v) { lastRouted = id; openSavedView(v); } return; }
  if (id.startsWith('c-')) { const c = allCmts.find(x => x.id === id); if (c && docs.some(d => d.id === c.modelId)) { lastRouted = id; openComment(c); } return; }
  if (id.startsWith('sel-')) { const [mid, gs] = id.slice(4).split('~'), d = docs.find(x => x.id === mid); if (d && gs) { lastRouted = id; openSelection(d, decodeURIComponent(gs).split(',').filter(Boolean)); } return; }
  const d = docs.find(x => x.id === id); if (d) { lastRouted = id; currentView = null; openDoc(d); }
}

/* ---------- the library as project folders: models, sheets, views and comments per project ---------- */
let libProj, shAll, svAll;

function wire_library_list_2() {
  libProj = store.get('libProj', null);
  shAll = store.get('shAll', false);
  svAll = store.get('svAll', false);
  renderList = renderList_1;
  $('list').addEventListener('click', e => {
    const t = e.target, b = t.closest('button'); if (!b) return;
    const grp = t.closest('[data-p]'), fr = t.closest('[data-sheet]'), sv = t.closest('[data-v]');
    const stop = () => { e.stopPropagation(); e.preventDefault(); };
    if (b.dataset.enter != null && grp) { stop(); return setLibProj(grp.dataset.p); }
    if (b.dataset.up != null) { stop(); return setLibProj(null); }
    if (b.dataset.gosheet != null && fr) { stop(); sheetOpen = fr.dataset.sheet; tab('sheets'); setTimeout(() => $('p-sheets').querySelector('.shrow.cur')?.scrollIntoView({block:'nearest'}), 0); return; }
    if (b.dataset.salign != null && fr) { stop(); const s = sheetDocs.find(x => x.id === fr.dataset.sheet); if (s) openAlign(s); return; }
    if (b.dataset.addsheet != null) { stop(); store.set('shtarget', libProj); $('shtarget')?.remove(); tab('sheets'); toast('Drop a PDF here, or use “choose a file”'); return; }
    if (b.dataset.svsave != null) { stop(); return openSavePanel(); }
    if (b.dataset.vopen3 != null && sv) { stop(); const id = sv.dataset.v; if (location.hash.slice(1) === id) route(true); else location.hash = id; return; }
    if (b.dataset.gocmts != null) { stop(); dash.project = libProj; dash.model = ''; store.set('dash', dash); return tab('more:dash'); }
  }, true);
  _renameProject0 = renameProject_0;
}

const curProj = () => libProj || active?.doc.project || null;

const FOLDERI = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';

const inProj = p => x => (x.project || UNSORTED) === p;

const libNames = () => [...new Set([...projectNames(), ...sheetDocs.map(s => s.project || UNSORTED), ...savedViews.map(v => v.project || UNSORTED)])].sort((a, b) => a.localeCompare(b));

function projStats(p) {
  const f = inProj(p), cs = allCmts.filter(f);
  return {ms:docs.filter(f), ss:sheetDocs.filter(f), vs:savedViews.filter(f), open:cs.filter(c => statusOf(c) === 'open').length, rev:cs.filter(c => statusOf(c) === 'review').length};
}

const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

function setLibProj(p) { libProj = p; store.set('libProj', p); editing = null; $('q').value = ''; renderList(); renderSheets(); renderView(); }

function modelRow(d, names) {
  const vs = versionsOf(d), tip = vs[vs.length-1];
  return '<div class="item' + (active?.doc.id === d.id ? ' cur' : '') + '" draggable="true" data-id="' + esc(d.id) + '"><button class="op" data-open><b>' + esc(d.name || tip?.fileName) + '<span class="ver">V' + (tip?.n || 1) + '</span></b><span>' + esc([libProj ? '' : d.project || UNSORTED, fmtDate(tip?.addedAt), fmtSize(tip?.sizeBytes), vs.length > 1 ? vs.length + ' versions' : ''].filter(Boolean).join(' · ')) + '</span></button>' +
    '<button class="ic" data-add title="Add to the current view">' + (inView(d.id) ? '✓' : '＋') + '</button><button class="ic" data-medit title="Versions, edit, move or delete">⋯</button></div>' + (editing === 'm:' + d.id ? editForm(d, names) : '');
}

function projEdit(p, total) {
  return '<div class="edit"><label for="pn">Project name</label><input id="pn" value="' + esc(p) + '"><div class="row"><button data-psave>Save</button>' + (total ? '' : '<button class="danger" data-pdel>Delete project</button>') + '<button data-cancel>Cancel</button></div>' + (total ? '<span class="mute">Move or delete its models to be able to delete it.</span>' : '') + '</div>';
}

function renderList_1() {
  const list = $('list'); if (!list) return;
  if (list.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'file') return;
  const q = $('q').value.trim().toLowerCase(), names = libNames(), mnames = projectNames();
  if (libProj && !names.includes(libProj)) { libProj = null; store.set('libProj', null); }
  const tgt = libProj || $('uptarget').value || store.get('uptarget', ''), upNames = mnames.includes(libProj) || !libProj ? mnames : [...mnames, libProj];
  $('uptarget').innerHTML = (upNames.length ? upNames : [UNSORTED]).map(n => '<option' + (n === tgt ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  $('count').textContent = plural(names.length, 'project') + ' · ' + plural(docs.length, 'model') + ' · ' + plural(sheetDocs.length, 'sheet');
  $('newproj').hidden = !!libProj;
  const match = d => !q || [d.name, d.project, d.description, ...versionsOf(d).map(v => v.fileName + ' ' + (v.source || ''))].join(' ').toLowerCase().includes(q);
  let h = '';
  if (!libProj) {
    if (q) {
      const ps = names.filter(p => p.toLowerCase().includes(q)), ms = docs.filter(match);
      const cs = coordDocs.filter(c => (c.name || '').toLowerCase().includes(q));
      h += ps.map(p => '<div class="grp fold" data-p="' + esc(p) + '"><button class="fop" data-enter>' + FOLDERI + '<span class="fn"><b>' + esc(p) + '</b><span>Project</span></span></button></div>').join('');
      h += libFiltHtml(cs.length, ms.length);
      if (libFilt.co && cs.length) h += '<h3 class="fh">Coordination models <em>' + cs.length + '</em></h3>' + cs.map(coRow).join('');
      if (libFilt.m && ms.length) h += (cs.length && libFilt.co ? '<h3 class="fh">Models <em>' + ms.length + '</em></h3>' : '') + ms.map(d => modelRow(d, mnames)).join('');
      if (!ps.length && !ms.length && !cs.length) h = '<p class="mute">Nothing matches.</p>';
    } else {
      for (const p of names) {
        const st = projStats(p), total = st.ms.length, bits = [plural(st.ms.length, 'model'), st.ss.length ? plural(st.ss.length, 'sheet') : '', coordDocs.filter(inProj(p)).length ? plural(coordDocs.filter(inProj(p)).length, 'coordination model') : '', st.open ? st.open + ' open' : ''].filter(Boolean).join(' · ');
        h += '<div class="grp fold' + (active?.doc.project === p ? ' cur' : '') + '" data-p="' + esc(p) + '"><button class="fop" data-enter title="Open the project">' + FOLDERI + '<span class="fn"><b>' + esc(p) + '</b><span>' + esc(bits) + '</span></span></button><button class="ic" data-pedit title="Rename or delete project">⋯</button></div>';
        if (editing === 'p:' + p) h += projEdit(p, total);
      }
      if (!names.length) h = '<p class="mute">No projects yet. Make one with + Project, or ask Claude in any chat to “add this IFC to my IFC Library”.</p>';
      else h = '<p class="mute" style="margin:2px 0 6px">Each project holds its models and coordination models (sets of models you open together). Drag a model onto a project to move it.</p>' + h;
    }
  } else {
    const p = libProj, st = projStats(p), ms = st.ms.filter(match);
    h += '<div class="crumb grp" data-p="' + esc(p) + '"><button class="ic" data-up title="Back to all projects">‹ Projects</button><span class="mute">/</span><b class="nm">' + esc(p) + '</b><button class="ic" data-pedit title="Rename or delete project">⋯</button></div>';
    if (editing === 'p:' + p) h += projEdit(p, st.ms.length);
    const cosAll = coordDocs.filter(inProj(p)), cos = cosAll.filter(c => !q || (c.name || '').toLowerCase().includes(q));
    h += libFiltHtml(cosAll.length, st.ms.length);
    if (libFilt.co) h += '<h3 class="fh">Coordination models <em>' + cosAll.length + '</em></h3>' + (cos.map(coRow).join('') || '<p class="mute">' + (q && cosAll.length ? 'No coordination models match.' : 'None yet. Open a model, add others in the Models tab, then save them as a coordination model.') + '</p>');
    if (!libFilt.co && !libFilt.m) h += '<p class="mute">Both lists are turned off. Click a chip above to show it.</p>';
    if (libFilt.m) h += '<h3 class="fh">Models <em>' + st.ms.length + '</em></h3>' + (ms.map(d => modelRow(d, mnames)).join('') || '<p class="mute">' + (q ? 'No models match.' : 'No models yet. Drop an .ifc above to add one to this project.') + '</p>');
  }
  list.innerHTML = h;
}

let _renameProject0;

async function renameProject(old, nn) { await _renameProject0(old, nn); if (libProj === old) { libProj = projectNames().find(p => p.toLowerCase() === nn.toLowerCase()) || nn; store.set('libProj', libProj); renderList(); } }

let _svh0;

function wire_library_list_3() {
  _svh0 = savedViewsHtml;
}

/* the add-IFC box shows only inside a project folder */
function renderList_2() { const f = renderList_1; f(); document.body.classList.toggle('inproj', !!libProj); }

function wire_library_list_4() {
  renderList = renderList_2;
}

function route(force) { const r = route_0;
  const id = location.hash.slice(1);
  if (id.startsWith('cm-')) { if (!force && id === lastRouted) return; const c = coordDocs.find(x => x.id === id); if (c) { lastRouted = id; openCoord(c); } return; }
  return r(force);
}

function wire_library_list_5() {
  $('list').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const row = b.closest('[data-coid],[data-forco]'); if (!row) return;
    const id = row.dataset.coid || row.dataset.forco, c = coordDocs.find(x => x.id === id); if (!c) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (b.dataset.coopen != null) { if (location.hash.slice(1) === c.id) route(true); else location.hash = c.id; return; }
    if (b.dataset.coedit != null) { editing = editing === 'co:' + c.id ? null : 'co:' + c.id; return renderList(); }
    if (b.dataset.cocancel != null) { editing = null; return renderList(); }
    if (!ensureDb()) return;
    try {
      if (b.dataset.cosave != null) { const nm = $('con').value.trim(); if (nm) await db.doc('coords/' + c.id).update({name: nm, updatedAt: nowISO()}); editing = null; toast('Renamed'); }
      else if (b.dataset.codel != null) {
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to delete'; return; }
        for (const v of coViews(c)) await db.doc('views/' + v.id).delete();
        await db.doc('coords/' + c.id).delete(); editing = null; if (currentCoord === c.id) currentCoord = null; toast('Coordination model deleted');
      }
    } catch (err) { toast(err.message); }
  }, true);
}

/* ---------- Library filter: show coordination models, models, or both (coordination models come first) ---------- */
function libFiltHtml(nc, nm) {
  return '<div class="libfilt" role="group" aria-label="Show"><button data-lf="co" aria-pressed="' + libFilt.co + '"' + (libFilt.co ? ' class="on"' : '') + ' title="Show or hide coordination models">Coordination models <em>' + nc + '</em></button>' +
    '<button data-lf="m" aria-pressed="' + libFilt.m + '"' + (libFilt.m ? ' class="on"' : '') + ' title="Show or hide models">Models <em>' + nm + '</em></button></div>';
}
