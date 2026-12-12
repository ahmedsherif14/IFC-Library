'use strict';
/* IFC Library, part 12-coord-compare-panels.js: round 4: coordination models, Compare tab window, floating panels, status bar, side panel position, Settings, properties filter, Ctrl shortcuts.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 4: coordination models own their viewpoints; Search, Review and Analyse live on the toolbar ================= */
const COICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 3 7.5l9 4.5 9-4.5z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg>';
const coKey = ms => (ms || []).map(m => m.modelId).sort().join('|');
const coCanon = ms => JSON.stringify((ms || []).map(m => [m.modelId, m.pin ?? null]).sort((a, b) => a[0] < b[0] ? -1 : 1));
function coLoaded() { return views.filter(L => L.role === 'view' && L.doc.id); }
function coCurModels() { return coLoaded().map(L => ({modelId:L.doc.id, pin: L.n === tipOf(L.doc)?.n ? null : L.n})); }
function coHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
/* the open coordination model: the one opened, or a saved one with exactly the models on screen */
function curCoord() {
  let c = coordDocs.find(x => x.id === currentCoord) || null;
  if (!c) { const k = coKey(coCurModels()); if (!k) return null; c = coordDocs.find(x => coKey(x.models) === k) || null; if (c) currentCoord = c.id; }
  return c;
}
const coViews = c => c ? savedViews.filter(v => v.coordId === c.id) : [];
function coDefaultName() { const ls = coLoaded(); const s = ls.map(L => L.doc.name || 'Model').join(' + '); return s.length > 60 ? s.slice(0, 57) + '…' : s || 'Coordination model'; }
async function ensureCoord(name) {
  const c = curCoord(); if (c) return c; if (!ensureDb() || !coLoaded().length) return null;
  const id = uid('cm-'), data = {name: name || coDefaultName(), project: active?.doc.project || UNSORTED, models: coCurModels(), createdAt: nowISO(), updatedAt: nowISO()};
  await db.doc('coords/' + id).set(data); coordDocs.push({id, ...data}); currentCoord = id; return coordDocs[coordDocs.length - 1];
}
function svCoNote() {
  const c = curCoord();
  return c ? '<span class="mute">In coordination model <b>' + esc(c.name) + '</b>.</span>' : '<span class="mute">These models will be saved as the coordination model <b>' + esc(coDefaultName()) + '</b> (rename it in the Models tab).</span>';
}
/* open a coordination model: replace what is on screen with its models */
const openCoord = c => guarded(async () => {
  exitCompare(true); [...views].forEach(unloadModel); hidden.clear(); isoSet = null; sel.clear(); setMarkups([]); currentView = null; currentCoord = c.id;
  const missing = [];
  for (const m of c.models || []) { const d = docs.find(x => x.id === m.modelId); if (!d) { missing.push(m.modelId); continue; } const L = await loadModel(d, m.pin ?? undefined); if (!active) active = L; }
  afterSceneChange(true); tab('view');
  toast('Opened ' + c.name + (missing.length ? ': ' + plural(missing.length, 'model') + ' no longer in the library' : ''));
});
{ const r = route; route = function (force) {
  const id = location.hash.slice(1);
  if (id.startsWith('cm-')) { if (!force && id === lastRouted) return; const c = coordDocs.find(x => x.id === id); if (c) { lastRouted = id; openCoord(c); } return; }
  return r(force);
}; }

/* Library rows */
function coRow(c) {
  const n = (c.models || []).length, vp = coViews(c).length, ed = editing === 'co:' + c.id;
  return '<div class="item sv co' + (currentCoord === c.id && views.length ? ' cur' : '') + '" data-coid="' + esc(c.id) + '"><button class="op" data-coopen title="Open these models together"><b><span class="svi">' + COICON + '</span>' + esc(c.name) + '</b><span>' + plural(n, 'model') + ' · ' + plural(vp, 'viewpoint') + ((c.models || []).some(m => m.pin != null) ? ' · some pinned' : '') + '</span></button><button class="ic" data-coedit title="Rename or delete">⋯</button></div>' +
    (ed ? '<div class="edit" data-forco="' + esc(c.id) + '"><label for="con">Coordination model name</label><input id="con" value="' + esc(c.name) + '"><div class="row"><button data-cosave>Save</button><button class="danger" data-codel>Delete</button><button data-cocancel>Cancel</button></div><span class="mute">Deleting also deletes its ' + plural(vp, 'viewpoint') + '. The models stay in the library.</span></div>' : '');
}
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

/* Models tab: which coordination model is open, with save, save as new and rename */
let coForm = null;
function coHeadHtml() {
  const ls = coLoaded(); if (!ls.length) return '';
  const c = curCoord(), changed = c && coCanon(c.models) !== coCanon(coCurModels());
  if (coForm) return '<div class="coordhd"><input id="coname" aria-label="Coordination model name" value="' + esc(coForm === 'ren' && c ? c.name : coDefaultName()) + '"><button data-cact="ok" class="on">Save</button><button data-cact="cancel">Cancel</button></div>';
  if (c && !changed) return '';
  if (c) return '<div class="coordhd"><span class="mute">Models changed</span><button data-cact="upd" class="on">Save</button><button data-cact="new">Save as new</button></div>';
  return ls.length > 1 ? '<div class="coordhd"><span class="mute">Not saved</span><button data-cact="new">Save as coordination model</button></div>' : '';
}
{ const rv = renderView; renderView = function () {
  rv();
  if (!document.activeElement?.closest?.('#p-view .coordhd')) { const p = $('p-view'); p.querySelector('.coordhd')?.remove(); const h = coHeadHtml(); if (h) p.insertAdjacentHTML('afterbegin', h); }
}; }
pvOn('click', async e => {
  const b = e.target.closest('[data-cact]'); if (!b) return; e.stopImmediatePropagation(); const a = b.dataset.cact, c = curCoord();
  if (a === 'new' || a === 'ren') { coForm = a; renderView(); $('coname')?.focus(); $('coname')?.select(); return; }
  if (a === 'cancel') { coForm = null; return renderView(); }
  if (!ensureDb()) return;
  try {
    if (a === 'upd' && c) { await db.doc('coords/' + c.id).update({models: coCurModels(), updatedAt: nowISO()}); toast('Saved ' + c.name); }
    else if (a === 'ok') {
      const nm = $('coname').value.trim();
      if (coForm === 'ren' && c) { if (nm) await db.doc('coords/' + c.id).update({name: nm, updatedAt: nowISO()}); toast('Renamed'); }
      else { currentCoord = null; const id = uid('cm-'), data = {name: nm || coDefaultName(), project: active?.doc.project || UNSORTED, models: coCurModels(), createdAt: nowISO(), updatedAt: nowISO()}; await db.doc('coords/' + id).set(data); coordDocs.push({id, ...data}); currentCoord = id; toast('Saved as coordination model ' + data.name); }
      coForm = null;
    }
  } catch (err) { toast(err.message); }
  renderView(); renderList();
}, true);
pvOn('keydown', e => { if (e.target.id !== 'coname') return; if (e.key === 'Enter') $('p-view').querySelector('[data-cact="ok"]')?.click(); if (e.key === 'Escape') { coForm = null; renderView(); } });

/* Viewpoints tab: only the open coordination model's viewpoints */
savedViewsHtml = function () {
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
};

/* old saved views (models + camera in one) become a coordination model with viewpoints; nothing is deleted */
let coMigrating = false;
async function migrateViews() {
  if (coMigrating || !viewsLoaded || !coordsLoaded || !db) return;
  const orphans = savedViews.filter(v => !v.coordId && (v.models || []).length); if (!orphans.length) return;
  coMigrating = true;
  try {
    const groups = new Map();
    for (const v of orphans.slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))) { const k = (v.project || UNSORTED) + '§' + coKey(v.models); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); }
    for (const [k, vs] of groups) {
      const proj = k.split('§')[0];
      let c = coordDocs.find(x => (x.project || UNSORTED) === proj && coKey(x.models) === coKey(vs[0].models));
      if (!c) { const id = 'cm-' + coHash(k), data = {name: vs[0].name || 'Coordination model', project: proj, models: (vs[0].models || []).map(m => ({modelId: m.modelId, pin: m.pin ?? null})), createdAt: vs[0].createdAt || nowISO(), updatedAt: nowISO()}; await db.doc('coords/' + id).set(data); c = {id, ...data}; if (!coordDocs.some(x => x.id === id)) coordDocs.push(c); }
      for (const v of vs) await db.doc('views/' + v.id).update({coordId: c.id});
    }
  } catch (err) { console.warn('Could not move saved views into coordination models', err); }
  coMigrating = false; renderList(); renderView();
}

/* Search, Review and Analyse move from the side panel to the toolbar; their panels still open in the side panel */
const TOOLG = {search: [['find', 'Find items']], review: [['cmts', 'This model'], ['more:dash', 'All comments'], ['more:clash', 'Clashes'], ['more:sketch', 'Sketch'], ['more:timeline', 'Versions'], ['more:share', 'Share']], analyse: [['look', 'Colours'], ['more:qto', 'Quantities'], ['more:takeoff', 'Takeoff'], ['more:cost', 'Cost'], ['more:ids', 'Model check'], ['more:health', 'Model health'], ['more:seq', '4D sequence'], ['more:sched', 'Schedule'], ['more:ovl', 'Site overlay'], ['more:xpl', 'Explode'], ['more:export', 'Export'], ['more:ifcset', 'IFC settings']]};
const TOOLOF = {}; for (const [g, ps] of Object.entries(TOOLG)) for (const [k, l] of ps) TOOLOF[k] = [g, l];
let toolPanel = null, sideLast = 'view', toolLast = store.get('toolLast', {});
RIB.splice(0, RIB.length, ['home', 'Home'], ['view', 'View'], ['section', 'Section'], ['measure', 'Measure'], ['search', 'Search'], ['review', 'Review'], ['analyse', 'Analyse'], ['all', 'All tools']);
const toolsEl = barEl.querySelector('.tools');
for (const [g, ps] of Object.entries(TOOLG)) {
  const d = document.createElement('div'); d.className = 'tgp'; d.dataset.rib = g;
  d.innerHTML = '<div class="tbs rbrow">' + ps.map(([k, l]) => '<button class="rbb" data-tool="' + k + '">' + l + '</button>').join('') + '</div><small>' + (g === 'search' ? 'Search' : g === 'review' ? 'Comments and clashes' : 'Analyse') + '</small>';
  toolsEl.appendChild(d);
}
toolsEl.addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) tab(b.dataset.tool); });
function toolMarks() { for (const b of toolsEl.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === toolPanel); }
{ const f = tab; tab = function (n) {
  if (n === 'more') n = 'more:' + moreSec;
  const tp = TOOLOF[n];
  if (!tp) { toolPanel = null; sideLast = n; f(n); toolMarks(); return; }
  f(n); toolPanel = n; toolLast[tp[0]] = n; store.set('toolLast', toolLast);
  GRP.forEach(x => $('g-' + x[0])?.classList.toggle('on', x[1].some(y => y[0] === n || (y[0] === 'more' && String(n).startsWith('more')))));
  const st = $('subtabs'); st.hidden = false;
  st.innerHTML = (TOOLG[tp[0]].length > 1 ? TOOLG[tp[0]].map(([k, l]) => '<button data-sub="' + k + '"' + (k === n ? ' class="on"' : '') + '>' + l + '</button>').join('') : '<span class="tphd">' + tp[1] + '</span>') + '<button data-sub="' + esc(sideLast === n ? 'view' : sideLast) + '" class="tpx" title="Close this panel">✕ Close</button>';
  if (ribTab !== tp[0] && ribTab !== 'all') setRib(tp[0]);
  toolMarks();
}; }
{ const f = setRib; setRib = function (t) {
  f(t);
  const b = ribEl.querySelector('[data-rib-t="review"]'), n = $('cmtn')?.textContent || ''; if (b && n.trim()) b.insertAdjacentHTML('beforeend', '<span style="color:var(--acc)">' + esc(n) + '</span>');
  toolMarks();
}; }
ribEl.addEventListener('click', e => { const b = e.target.closest('[data-rib-t]'); if (!b) return; const g = b.dataset.ribT; if (TOOLG[g] && TOOLOF[toolPanel]?.[0] !== g) tab(toolLast[g] && TOOLOF[toolLast[g]] ? toolLast[g] : TOOLG[g][0][0]); });
try { new MutationObserver(() => setRib(ribTab)).observe($('cmtn'), {childList: true, characterData: true, subtree: true}); } catch {}
setRib(ribTab);


/* ---------- Compare: its own toolbar tab, with a window to pick the model and the two versions ---------- */
const cmpPanel = document.createElement('div'); cmpPanel.className = 'svpanel cmppanel'; cmpPanel.id = 'cmppanel'; cmpPanel.hidden = true; $('svpanel').after(cmpPanel);
let cmpPick = null;
function renderCmp() {
  if (cmpPanel.hidden) return;
  const ls = coLoaded(), c = curCoord();
  let h = '<div class="aphd"><b>Compare versions</b><button class="ic" data-cmp="close" title="Close">✕</button></div>';
  if (!ls.length) { cmpPanel.innerHTML = h + '<span class="mute">Open a coordination model or a model from the Library first.</span>'; return; }
  if (compare) {
    cmpPanel.innerHTML = h + '<span class="mute">' + esc(compare.head.doc.name || '') + ': V' + compare.head.n + ' against V' + compare.base.n + '</span>' +
      '<div class="row"><button data-cs="add">Select ' + compare.add.size + ' added</button><button data-cs="mod">Select ' + compare.mod.size + ' changed</button><button data-cs="del">Select ' + compare.del.size + ' removed</button></div>' +
      '<label class="chk"><input type="checkbox" id="cmpdel"' + (compare.showDel ? ' checked' : '') + '> Show removed elements in red</label>' +
      '<div class="row"><button data-cmp="end" class="on">End compare</button></div><span class="mute">Changed means the same GlobalId with different geometry, Name, ObjectType or Tag.</span>';
    return;
  }
  const L = ls.find(x => x.doc.id === cmpPick) || (active && ls.includes(active) ? active : ls[0]); cmpPick = L.doc.id;
  const vs = versionsOf(L.doc).slice().reverse(), o = (n, cur) => '<option value="' + n + '"' + (n === cur ? ' selected' : '') + '>V' + n + '</option>';
  const head = L.n, base = (vs.find(v => v.n < head) || vs.find(v => v.n !== head))?.n;
  h += '<label class="rbl">Model' + (c ? ' in ' + esc(c.name) : '') + ' <select id="cmpm">' + ls.map(x => '<option value="' + esc(x.doc.id) + '"' + (x === L ? ' selected' : '') + '>' + esc(x.doc.name || '') + '</option>').join('') + '</select></label>';
  if (vs.length < 2) { cmpPanel.innerHTML = h + '<span class="mute">This model has a single version. Add a new version to compare.</span>'; return; }
  cmpPanel.innerHTML = h + '<div class="row"><label class="rbl">Version <select id="cmph">' + vs.map(v => o(v.n, head)).join('') + '</select></label><label class="rbl">against <select id="cmpb">' + vs.map(v => o(v.n, base)).join('') + '</select></label></div>' +
    '<div class="row"><button data-cmp="go" class="on">Compare</button><button data-cmp="close">Cancel</button></div><span class="mute">Added elements show in green, changed in orange, removed in red.</span>';
}
function cmpOpen(on) { cmpPanel.hidden = !on; if (on) { $('svpanel').hidden = true; renderCmp(); } for (const b of toolsEl.querySelectorAll('[data-tool="cmp"]')) b.classList.toggle('on', on); }
cmpPanel.addEventListener('change', e => {
  if (e.target.id === 'cmpm') { cmpPick = e.target.value; renderCmp(); }
  if (e.target.id === 'cmpdel' && compare) { compare.showDel = e.target.checked; applyVis(); }
});
cmpPanel.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.cs && compare) { setSel([...compare[b.dataset.cs]]); fitSel(); return; }
  const a = b.dataset.cmp;
  if (a === 'close') return cmpOpen(false);
  if (a === 'end') { exitCompare(); return renderCmp(); }
  if (a === 'go') {
    const h = +$('cmph').value, bs = +$('cmpb').value; if (h === bs) return toast('Pick two different versions');
    let L = coLoaded().find(x => x.doc.id === cmpPick); if (!L) return;
    active = L; if (L.n !== h) { await switchVersion(L, h); L = coLoaded().find(x => x.doc.id === cmpPick); if (!L) return; active = L; }
    await runCompare(bs); renderCmp();
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !cmpPanel.hidden && !e.target.closest?.('input,select,textarea')) cmpOpen(false); });
{ const rv = renderView; renderView = function () { rv(); renderCmp(); }; }
RIB.splice(RIB.findIndex(x => x[0] === 'search'), 0, ['compare', 'Compare']);
{ const d = document.createElement('div'); d.className = 'tgp'; d.dataset.rib = 'compare'; d.innerHTML = '<div class="tbs rbrow"><button class="rbb" data-tool="cmp">Compare versions…</button></div><small>Compare</small>'; toolsEl.insertBefore(d, toolsEl.querySelector('.tgp[data-rib="search"]')); }
toolsEl.addEventListener('click', e => { const b = e.target.closest('[data-tool="cmp"]'); if (b) { e.stopImmediatePropagation(); cmpOpen(cmpPanel.hidden); } }, true);
ribEl.addEventListener('click', e => { const b = e.target.closest('[data-rib-t="compare"]'); if (b) cmpOpen(true); });
{ const f = toolMarks; toolMarks = function () { f(); for (const b of toolsEl.querySelectorAll('[data-tool="cmp"]')) b.classList.toggle('on', !cmpPanel.hidden); }; }
{ const f = openSavePanel; openSavePanel = function () { cmpOpen(false); return f(); }; }
setRib(ribTab);

/* Viewpoints: one-click save with automatic names, folders inside each coordination model */
let vpClosed = new Set(store.get('vpClosed', [])), vpFolderEd = null;
const vpNat = (a, b) => String(a).localeCompare(String(b), undefined, {numeric: true, sensitivity: 'base'});
function vpFolders(c) {
  if (!c) return [];
  const s = new Set((c.folders || []).filter(Boolean)); for (const v of coViews(c)) if (v.folder) s.add(v.folder);
  return [...s].sort(vpNat);
}
/* the folder a new viewpoint goes in: the folder of the viewpoint you have open, otherwise none */
function vpTarget() { const c = curCoord(); return c && currentView && currentView.coordId === c.id ? (currentView.folder || '') : ''; }
/* next name: the newest viewpoint in that folder with its number raised by one, otherwise "<folder or Viewpoint> 01" */
function vpNextName(c, folder) {
  const all = coViews(c), list = all.filter(v => (v.folder || '') === (folder || ''));
  const last = list.slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).pop();
  const taken = new Set(all.map(v => String(v.name || '').trim().toLowerCase()));
  const m = last && /^(.*?)(\d+)\s*$/.exec(String(last.name || ''));
  let base, n, w;
  if (m) { base = m[1]; n = +m[2] + 1; w = m[2].length; }
  else if (last) { base = String(last.name || 'Viewpoint').trim() + ' '; n = 2; w = 2; }
  else { base = (folder || 'Viewpoint') + ' '; n = 1; w = 2; }
  let name; do { name = base + String(n).padStart(w, '0'); n++; } while (taken.has(name.toLowerCase()));
  return name;
}
async function vpQuickSave(folder) {
  if (!ensureDb()) return; if (!coLoaded().length) return toast('Open library models first');
  try {
    const co = await ensureCoord(), name = vpNextName(co, folder), id = uid('v-');
    const data = {...captureView(), name, ...(co ? {coordId: co.id} : {}), ...(folder ? {folder} : {}), createdAt: nowISO(), updatedAt: nowISO()};
    await db.doc('views/' + id).set(data);
    currentView = {id, ...data}; lastRouted = id; history.replaceState(null, '', '#' + id);
    if (folder) vpClosed.delete(folder), store.set('vpClosed', [...vpClosed]);
    toast('Saved “' + name + '”' + (folder ? ' in ' + folder : '') + '. Rename it with ⋯'); tab('viewpoints');
  } catch (err) { toast('Could not save viewpoint: ' + err.message); }
}
async function vpUpdate() {
  const v = currentView; if (!v || !ensureDb()) return;
  try { const d = captureView(); await db.doc('views/' + v.id).update({...d, name: v.name, updatedAt: nowISO()}); toast('Updated “' + v.name + '”'); }
  catch (err) { toast('Could not update: ' + err.message); }
}
/* the toolbar Viewpoint button and every other "save viewpoint" entry save at once */
openSavePanel = function () { cmpOpen(false); $('svpanel').hidden = true; vpQuickSave(vpTarget()); };

async function vpSetFolders(c, folders) { await db.doc('coords/' + c.id).update({folders, updatedAt: nowISO()}); c.folders = folders; }
async function vpNewFolder(name) {
  if (!ensureDb()) return; const c = await ensureCoord(); if (!c) return toast('Open library models first');
  name = name.trim(); if (!name) return;
  const fs = vpFolders(c); if (fs.some(f => f.toLowerCase() === name.toLowerCase())) return toast('There is already a folder called ' + name);
  await vpSetFolders(c, [...fs, name]); vpFolderEd = null; renderView();
}
async function vpRenameFolder(c, from, to) {
  to = to.trim(); if (!to || to === from) { vpFolderEd = null; return renderView(); }
  if (vpFolders(c).some(f => f !== from && f.toLowerCase() === to.toLowerCase())) return toast('There is already a folder called ' + to);
  for (const v of coViews(c).filter(v => v.folder === from)) await db.doc('views/' + v.id).update({folder: to});
  await vpSetFolders(c, vpFolders(c).map(f => f === from ? to : f).filter((f, i, a) => a.indexOf(f) === i));
  if (vpClosed.delete(from)) { vpClosed.add(to); store.set('vpClosed', [...vpClosed]); }
  vpFolderEd = null; renderView();
}
async function vpDeleteFolder(c, name) {
  for (const v of coViews(c).filter(v => v.folder === name)) await db.doc('views/' + v.id).update({folder: ''});
  await vpSetFolders(c, vpFolders(c).filter(f => f !== name)); vpFolderEd = null; toast('Folder removed. Its viewpoints are kept.'); renderView();
}
async function vpMove(id, folder) {
  const v = savedViews.find(x => x.id === id); if (!v || (v.folder || '') === (folder || '') || !ensureDb()) return;
  try { await db.doc('views/' + id).update({folder: folder || ''}); toast('Moved “' + v.name + '”' + (folder ? ' to ' + folder : ' out of its folder')); } catch (err) { toast(err.message); }
}

function vpRow(v, c, fs) {
  let h = '<div class="item sv' + (currentView?.id === v.id ? ' cur' : '') + (v.folder ? ' infold' : '') + '" data-v="' + esc(v.id) + '" draggable="true"><button class="op" data-vopen><b><span class="svi">' + VIEWICON + '</span>' + esc(v.name) + '</b><span>' + esc([(v.sections || []).length ? plural(v.sections.length, 'section') : '', (v.markups || []).length ? plural(v.markups.length, 'measurement') : '', coKey(v.models) !== coKey(c.models) ? plural((v.models || []).length, 'model') : ''].filter(Boolean).join(' · ') || 'Camera and visibility') + '</span></button><button class="ic" data-vedit title="Rename, move or delete viewpoint">⋯</button></div>';
  if (editing === 'v:' + v.id) h += '<div class="edit" data-forv="' + esc(v.id) + '"><label for="vn">Viewpoint name</label><input id="vn" value="' + esc(v.name) + '">' +
    (fs.length ? '<label for="vfold">Folder</label><select id="vfold"><option value="">No folder</option>' + fs.map(f => '<option' + (f === (v.folder || '') ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' : '') +
    '<div class="row"><button data-vsave>Save</button><button class="danger" data-vdel>Delete viewpoint</button><button data-cancel>Cancel</button></div><span class="mute">To change what it shows: open it, adjust, then Update.</span></div>';
  return h;
}
savedViewsHtml = function () {
  const c = curCoord(), ls = coLoaded();
  let h = '<h3>Viewpoints' + (c ? ' <span class="mute" style="font-weight:400">· ' + esc(c.name) + '</span>' : '') + '</h3>';
  if (!ls.length) return h + '<p class="mute">Open a coordination model or a model from the Library to see its viewpoints.</p>';
  const tgt = vpTarget(), cv = c && currentView && currentView.coordId === c.id ? currentView : null;
  h += '<div class="vptools"><button id="svsave" class="on" title="Save the current camera, sections, colours and visibility as a new viewpoint">＋ Viewpoint</button>' +
    (cv ? '<button data-vpupd title="Save the current view into the open viewpoint">Update “' + esc(cv.name) + '”</button>' : '') +
    '<button data-vfnew title="New folder">＋ Folder</button></div>' +
    '<p class="mute vpnext">Next: “' + esc(vpNextName(c, tgt)) + '”' + (tgt ? ' in ' + esc(tgt) : '') + '</p>';
  if (vpFolderEd === '§new') h += '<div class="edit vpfed"><label for="vfname">Folder name</label><input id="vfname" value="' + esc('Folder ' + String(vpFolders(c).length + 1).padStart(2, '0')) + '"><div class="row"><button class="on" data-vfok>Create</button><button data-vfcancel>Cancel</button></div></div>';
  if (!c) return h + '<p class="mute">' + (ls.length > 1 ? 'No viewpoints yet. Saving one also saves these models as a coordination model.' : 'No viewpoints for this model yet. Set the camera, sections, colours and visibility, then ＋ Viewpoint.') + '</p>';
  const list = coViews(c), fs = vpFolders(c);
  if (!list.length && !fs.length) return h + '<p class="mute">No viewpoints yet. Set the camera, sections, colours and visibility, then ＋ Viewpoint. Each click saves the next number.</p>';
  for (const f of fs) {
    const inF = list.filter(v => v.folder === f).sort((a, b) => vpNat(a.name || '', b.name || '')), shut = vpClosed.has(f);
    h += '<div class="vpf' + (tgt === f ? ' tgt' : '') + '" data-vf="' + esc(f) + '"><button class="op" data-vftog><b>' + (shut ? '▸' : '▾') + ' 📁 ' + esc(f) + '</b><span>' + plural(inF.length, 'viewpoint') + '</span></button><button class="ic" data-vfadd title="Save a viewpoint in this folder">＋</button><button class="ic" data-vfedit title="Rename or delete folder">⋯</button></div>';
    if (vpFolderEd === f) h += '<div class="edit vpfed" data-forvf="' + esc(f) + '"><label for="vfname">Folder name</label><input id="vfname" value="' + esc(f) + '"><div class="row"><button class="on" data-vfok>Save</button><button class="danger" data-vfdel>Delete folder</button><button data-vfcancel>Cancel</button></div><span class="mute">Deleting a folder keeps its viewpoints; they move out of it.</span></div>';
    if (!shut) for (const v of inF) h += vpRow(v, c, fs);
  }
  const loose = list.filter(v => !v.folder || !fs.includes(v.folder)).sort((a, b) => vpNat(a.name || '', b.name || ''));
  if (fs.length && loose.length) h += '<div class="vptop" data-vtop>Not in a folder</div>';
  for (const v of loose) h += vpRow(v, c, fs);
  if (fs.length && list.length) h += '<p class="mute">Drag a viewpoint onto a folder to move it, or use ⋯.</p>';
  return h;
};
/* rename / move / delete a viewpoint (adds the folder choice) */
{ const f = viewEditClick; viewEditClick = async function (e, t) {
  if (!t.closest('[data-vsave]') || !$('vfold')) return f(e, t);
  const ed = t.closest('[data-forv]'), v = savedViews.find(x => x.id === ed.dataset.forv); if (!v || !ensureDb()) return;
  try { await db.doc('views/' + v.id).update({name: $('vn').value.trim() || v.name, folder: $('vfold').value}); editing = null; toast('Saved'); renderView(); } catch (err) { toast(err.message); }
}; }
pvOn('click', e => {
  if (e.currentTarget.id !== 'p-vp') return;
  const t = e.target, c = curCoord(), fe = t.closest('[data-vf]'), fname = fe?.dataset.vf;
  const stop = () => { e.stopImmediatePropagation(); e.preventDefault(); };
  if (t.closest('[data-vpupd]')) { stop(); return vpUpdate(); }
  if (t.closest('[data-vfnew]')) { stop(); vpFolderEd = vpFolderEd === '§new' ? null : '§new'; renderView(); setTimeout(() => { $('vfname')?.focus(); $('vfname')?.select(); }, 0); return; }
  if (t.closest('[data-vfcancel]')) { stop(); vpFolderEd = null; return renderView(); }
  if (t.closest('[data-vfok]')) { stop(); const nm = $('vfname')?.value || ''; return vpFolderEd === '§new' ? vpNewFolder(nm) : (c && vpRenameFolder(c, vpFolderEd, nm)); }
  if (t.closest('[data-vfdel]')) { stop(); const b = t.closest('[data-vfdel]'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again'; return; } return c && vpDeleteFolder(c, vpFolderEd); }
  if (fe && t.closest('[data-vfadd]')) { stop(); return vpQuickSave(fname); }
  if (fe && t.closest('[data-vfedit]')) { stop(); vpFolderEd = vpFolderEd === fname ? null : fname; renderView(); setTimeout(() => $('vfname')?.focus(), 0); return; }
  if (fe && t.closest('[data-vftog]')) { stop(); vpClosed.has(fname) ? vpClosed.delete(fname) : vpClosed.add(fname); store.set('vpClosed', [...vpClosed]); return renderView(); }
}, true);
pvOn('keydown', e => {
  if (e.target.id !== 'vfname') return;
  if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.querySelector('[data-vfok]')?.click(); }
  if (e.key === 'Escape') { vpFolderEd = null; renderView(); }
});
/* drag a viewpoint onto a folder, or onto "Not in a folder" */
pvOn('dragstart', e => { const r = e.target.closest?.('.item.sv[data-v]'); if (!r || e.currentTarget.id !== 'p-vp') return; e.dataTransfer.setData('text/x-vp', r.dataset.v); e.dataTransfer.effectAllowed = 'move'; });
pvOn('dragover', e => { const z = e.target.closest?.('[data-vf],[data-vtop]'); if (!z || e.currentTarget.id !== 'p-vp') return; e.preventDefault(); e.currentTarget.querySelectorAll('.drop').forEach(x => x !== z && x.classList.remove('drop')); z.classList.add('drop'); });
pvOn('dragleave', e => { const z = e.target.closest?.('[data-vf],[data-vtop]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop'); });
pvOn('drop', e => { const z = e.target.closest?.('[data-vf],[data-vtop]'); if (!z) return; e.preventDefault(); z.classList.remove('drop'); const id = e.dataTransfer.getData('text/x-vp'); if (id) vpMove(id, z.dataset.vf || ''); });

/* the library counts show only while the Library tab is selected */
function countVis() { const c = $('count'), g = $('g-projects'); if (c && g) c.hidden = !g.classList.contains('on'); }
new MutationObserver(countVis).observe($('g-projects'), {attributes: true, attributeFilter: ['class']}); countVis();
/* the Options popover closes when you click elsewhere */
document.addEventListener('click', e => { const d = document.querySelector('.hdopts[open]'); if (d && !d.contains(e.target)) d.open = false; });

/* What each viewpoint restores: camera, visibility, sections, colours, measurements. Each can be switched off per viewpoint. */
const VPU = [
  ['camera', 'Camera', 'the saved camera position and projection', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.4"/></svg>'],
  ['vis', 'Visibility', 'hidden and isolated items, IFC classes, model visibility and sheets', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'],
  ['sec', 'Sections', 'the section planes and boxes', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 15l9-5 9 5-9 5z"/><path d="M12 3v9" stroke-dasharray="2 2"/></svg>'],
  ['look', 'Colours', 'colour scheme, X-ray, grey models and colour-by rules', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5s6.5 7 6.5 11a6.5 6.5 0 0 1-13 0c0-4 6.5-11 6.5-11z"/></svg>'],
  ['meas', 'Measurements', 'the measurements saved with it', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.5" y="8" width="19" height="8" rx="1.2"/><path d="M6.5 8v3.5M10.5 8v2.5M14.5 8v3.5M18.5 8v2.5"/></svg>']];
function vpUse(v) { const u = v?.use || {}; return {camera: u.camera !== false, vis: u.vis !== false, sec: u.sec !== false, look: u.look !== false, meas: u.meas !== false}; }
function vpExtras(v, u) {
  const x = {...v};
  if (!u.camera) { delete x.proj; delete x.ortho; }
  if (!u.look) delete x.look;
  if (!u.sec) x._keepSec = true;
  return x;
}
function vpSaved(v, k) {
  if (k === 'camera') return v.camera?.pos ? 'saved' : 'none saved';
  if (k === 'vis') { const n = Object.values(v.hidden || {}).reduce((t, a) => t + a.length, 0); return [n ? n + ' hidden' : '', v.iso ? 'isolated items' : '', (v.classesOff || []).length ? v.classesOff.length + (v.classesOff.length === 1 ? ' class' : ' classes') + ' off' : ''].filter(Boolean).join(', ') || 'everything shown'; }
  if (k === 'sec') return (v.sections || []).length ? plural(v.sections.length, 'section') : 'no sections (opening removes any you have)';
  if (k === 'look') return [v.appear ? 'scheme: ' + v.appear : '', v.xray ? 'X-ray' : ''].filter(Boolean).join(', ') || 'default colours';
  if (k === 'meas') return (v.markups || []).length ? plural(v.markups.length, 'measurement') : 'none (opening clears measurements)';
  return '';
}
function vpIcons(v) {
  const u = vpUse(v);
  return '<span class="vpu">' + VPU.map(([k, lab, what, svg]) => '<button class="ic' + (u[k] ? '' : ' off') + '" data-vu="' + k + '" aria-pressed="' + u[k] + '" title="' + esc(lab + ' · ' + (u[k] ? 'ON' : 'OFF') + ': ' + (u[k] ? 'opening this viewpoint restores ' + what + ' (' + vpSaved(v, k) + ').' : 'opening this viewpoint keeps your current ' + lab.toLowerCase() + '.') + ' Click to turn ' + (u[k] ? 'off' : 'on') + '.') + '">' + svg + '</button>').join('') + '</span>';
}
/* viewpoint rows: name, then the five icons; folder rows: name only */
vpRow = function (v, c, fs) {
  let h = '<div class="item sv' + (currentView?.id === v.id ? ' cur' : '') + (v.folder ? ' infold' : '') + '" data-v="' + esc(v.id) + '" draggable="true"><button class="op" data-vopen title="Open viewpoint"><b><span class="svi">' + VIEWICON + '</span>' + esc(v.name) + '</b></button>' + vpIcons(v) + '<button class="ic" data-vedit title="Rename, move or delete viewpoint">⋯</button></div>';
  if (editing === 'v:' + v.id) h += '<div class="edit" data-forv="' + esc(v.id) + '"><label for="vn">Viewpoint name</label><input id="vn" value="' + esc(v.name) + '">' +
    (fs.length ? '<label for="vfold">Folder</label><select id="vfold"><option value="">No folder</option>' + fs.map(f => '<option' + (f === (v.folder || '') ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' : '') +
    '<div class="row"><button data-vsave>Save</button><button class="danger" data-vdel>Delete viewpoint</button><button data-cancel>Cancel</button></div><span class="mute">To change what it shows: open it, adjust, then Update.</span></div>';
  return h;
};
{ const f = savedViewsHtml; savedViewsHtml = function () { return f().replace(/(<div class="vpf[^"]*" data-vf="[^"]*"><button class="op" data-vftog><b>[^<]*<\/b>)<span>[^<]*<\/span>/g, '$1'); }; }
pvOn('click', async e => {
  const b = e.target.closest('[data-vu]'); if (!b || e.currentTarget.id !== 'p-vp') return;
  e.stopImmediatePropagation(); e.preventDefault();
  const v = savedViews.find(x => x.id === b.closest('[data-v]')?.dataset.v); if (!v || !ensureDb()) return;
  const k = b.dataset.vu, u = vpUse(v); u[k] = !u[k];
  try { await db.doc('views/' + v.id).update({use: u}); v.use = u; renderView(); toast(VPU.find(x => x[0] === k)[1] + (u[k] ? ' on' : ' off') + ' for “' + v.name + '”'); }
  catch (err) { toast('Could not change it: ' + err.message); }
}, true);

/* mouse wheel over the toolbar scrolls it sideways, so every tool is reachable without a trackpad */
document.querySelectorAll('.bar .tools, .bar .ribtabs').forEach(el => el.addEventListener('wheel', e => {
  if (el.scrollWidth <= el.clientWidth + 1 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault(); el.scrollLeft += e.deltaY;
}, {passive: false}));

/* ---------- panels: float any side tab or Properties as a window over the 3D view, dock it back, or hide it ---------- */
const PANELS = [
  {k: 'library', t: 'Library', g: 'g-projects', tab: 'models', els: ['p-models']},
  {k: 'models', t: 'Models', g: 'g-view', tab: 'view', els: ['p-view']},
  {k: 'viewpoints', t: 'Viewpoints', g: 'g-vp', tab: 'viewpoints', els: ['p-vp']},
  {k: 'tree', t: 'Tree', g: 'g-tree', tab: 'tree', els: ['treesw', 'p-tree', 'p-cls']},
  {k: 'sheets', t: 'Sheets', g: 'g-sheets', tab: 'sheets', els: ['p-sheets']},
  {k: 'search', t: 'Search', g: 'g-find', tab: 'find', els: ['p-find']},
  {k: 'comments', t: 'Comments', g: 'g-cmts', tab: 'cmts', els: ['p-cmts']},
  {k: 'colours', t: 'Colours', g: 'g-look', tab: 'look', els: ['p-look']},
  {k: 'analyse', t: 'Analyse', g: 'g-more', tab: 'more', els: ['p-more']},
  {k: 'props', t: 'Properties', els: ['propsBox']}];
let pLay = store.get('panels', {}), fwZ = 20;
const pOf = k => PANELS.find(p => p.k === k), pMode = k => (document.body.classList.contains('phone') && pLay[k]?.mode === 'float') ? 'dock' : (pLay[k]?.mode || 'dock');
const pByTab = n => PANELS.find(p => p.tab === n || (p.tab === 'more' && String(n).startsWith('more')));
const pHome = new Map(); for (const p of PANELS) for (const id of p.els) { const el = $(id); if (el) pHome.set(id, {parent: el.parentElement, next: el.nextElementSibling}); }
function pSave() { store.set('panels', pLay); }
function pRefresh(p) {
  if (p.k === 'library') renderList(); else if (p.k === 'models' || p.k === 'viewpoints') renderView();
  else if (p.k === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; renderTree(); revealSoon(); }
  else if (p.k === 'sheets') renderSheets();
  else if (p.k === 'search') renderFind(); else if (p.k === 'comments') renderComments(); else if (p.k === 'colours') renderLooks(); else if (p.k === 'analyse') renderMore();
}
function fwEl(p) {
  let w = document.querySelector('.fwin[data-fw="' + p.k + '"]'); if (w) return w;
  const L = pLay[p.k] || {}, st = $('stage').getBoundingClientRect();
  w = document.createElement('div'); w.className = 'fwin'; w.dataset.fw = p.k;
  w.style.left = (L.x ?? Math.max(10, st.width - 340)) + 'px'; w.style.top = (L.y ?? 90) + 'px'; w.style.width = (L.w ?? 320) + 'px'; w.style.height = (L.h ?? Math.min(460, st.height - 120)) + 'px';
  w.innerHTML = '<div class="fwhd" title="Drag to move. Drop on the side panel to dock it."><b>' + esc(p.t) + '</b><button class="ic" data-fdock title="Dock in the side panel">⇤</button><button class="ic" data-fhide title="Hide this panel (bring it back from View › Panels)">✕</button></div><div class="fwbody"></div>';
  $('stage').appendChild(w);
  new ResizeObserver(() => { if (!w.isConnected || w.hidden) return; const r = w.getBoundingClientRect(); if (!r.width) return; pLay[p.k] = {...(pLay[p.k] || {}), w: Math.round(r.width), h: Math.round(r.height)}; pSave(); }).observe(w);
  return w;
}
function pPlace(p) {
  const mode = pMode(p.k), w = document.querySelector('.fwin[data-fw="' + p.k + '"]');
  if (mode === 'float') {
    const fw = fwEl(p), body = fw.querySelector('.fwbody'); fw.hidden = false;
    for (const id of p.els) { const el = $(id); if (el && el.parentElement !== body) body.appendChild(el); if (el) el.hidden = false; }
    if (p.k === 'tree') { $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; }
  } else {
    if (w) w.hidden = true;
    for (const id of p.els) { const el = $(id), h = pHome.get(id); if (el && h && el.parentElement !== h.parent) h.parent.insertBefore(el, h.next && h.next.parentElement === h.parent ? h.next : null); }
    if (p.k === 'props') { $('propsBox').hidden = mode === 'hide'; $('split').hidden = mode === 'hide'; $('browser').style.flex = mode === 'hide' ? '1 1 100%' : ''; if (mode !== 'hide') { const sp = store.get('split', 0.58); $('browser').style.flex = '1 1 ' + sp*100 + '%'; $('propsBox').style.flex = '1 1 ' + (1-sp)*100 + '%'; } }
  }
  if (p.k === 'props' && mode === 'float') { $('split').hidden = true; $('browser').style.flex = '1 1 100%'; }
}
/* the side tab strip shows only docked panels; floated ones keep their window open whatever tab is picked */
function pStrip() {
  for (const p of PANELS) { if (!p.g) continue; const b = $(p.g); if (b && pMode(p.k) !== 'dock') b.hidden = true; }
  const cur = PANELS.find(p => p.g && $(p.g)?.classList.contains('on'));
  if (cur && pMode(cur.k) !== 'dock') { const alt = PANELS.find(p => p.g && pMode(p.k) === 'dock' && !$(p.g).hidden); if (alt) tab(alt.tab); else for (const p of PANELS) if (p.tab) for (const id of p.els) { const h = pHome.get(id); if (h && $(id).parentElement === h.parent) $(id).hidden = true; } }
}
function pApply() { for (const p of PANELS) pPlace(p); pStrip(); }
function pSet(k, mode, at) {
  const p = pOf(k); if (!p) return;
  pLay[k] = {...(pLay[k] || {}), mode, ...(at || {})}; pSave();
  const w = document.querySelector('.fwin[data-fw="' + k + '"]'); if (w && at) { w.style.left = at.x + 'px'; w.style.top = at.y + 'px'; }
  pPlace(p); if (mode === 'dock' && p.tab) tab(p.tab); pStrip(); if (mode === 'float') { pFront(k); pRefresh(p); }
  renderPnl();
}
function pFront(k) { const w = document.querySelector('.fwin[data-fw="' + k + '"]'); if (w) w.style.zIndex = ++fwZ; }
/* picking a tab whose panel floats brings its window forward instead of emptying the side panel */
{ const f = tab; tab = function (n) {
  const p = pByTab(n);
  if (p && pMode(p.k) === 'float') { pFront(p.k); pRefresh(p); return; }
  if (p && pMode(p.k) === 'hide') return;
  f(n); for (const q of PANELS) if (pMode(q.k) === 'float') { for (const id of q.els) if ($(id)) $(id).hidden = false; if (q.k === 'tree') { $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; } }
}; }
{ const f = sideTabsUI; sideTabsUI = function () { f(); pStrip(); }; }
/* drag a side tab onto the 3D view to float it there */
for (const p of PANELS) { const b = p.g && $(p.g); if (!b) continue; b.draggable = true; b.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-panel', p.k); e.dataTransfer.effectAllowed = 'move'; }); }
/* Properties moves like a tab: drag its title onto the 3D view, or press its float button */
{ const h = $('propsBox').querySelector('h2'), b = document.createElement('button'); b.className = 'ic'; b.id = 'pfl'; b.textContent = '⧉'; b.title = 'Float Properties over the 3D view'; h.appendChild(b);
  h.draggable = true; h.title = 'Drag onto the 3D view to float Properties';
  h.addEventListener('dragstart', e => { if (e.target.closest('button')) return e.preventDefault(); e.dataTransfer.setData('text/x-panel', 'props'); e.dataTransfer.effectAllowed = 'move'; });
  b.addEventListener('click', e => { e.stopPropagation(); pSet('props', 'float'); }); }
$('stage').addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('text/x-panel')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
$('stage').addEventListener('drop', e => { const k = e.dataTransfer?.getData('text/x-panel'); if (!k) return; e.preventDefault(); e.stopPropagation(); const r = $('stage').getBoundingClientRect(); pSet(k, 'float', {x: Math.max(0, Math.round(e.clientX - r.left - 40)), y: Math.max(0, Math.round(e.clientY - r.top - 14))}); });
/* move a window by its title bar; let go over the side panel to dock it */
$('stage').addEventListener('pointerdown', e => {
  const hd = e.target.closest('.fwhd'), w = hd?.closest('.fwin'); if (!w) { const fw = e.target.closest('.fwin'); if (fw) pFront(fw.dataset.fw); return; }
  if (e.target.closest('button')) return;
  e.preventDefault(); pFront(w.dataset.fw);
  const st = $('stage').getBoundingClientRect(), r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const side = document.querySelector('.side'); let over = false;
  const mv = ev => { const x = Math.min(Math.max(0, ev.clientX - st.left - dx), st.width - 60), y = Math.min(Math.max(0, ev.clientY - st.top - dy), st.height - 30); w.style.left = x + 'px'; w.style.top = y + 'px'; const sr = side.getBoundingClientRect(); over = ev.clientX >= sr.left && ev.clientX <= sr.right && ev.clientY >= sr.top && ev.clientY <= sr.bottom; side.classList.toggle('dockhot', over); };
  const up = () => { removeEventListener('pointermove', mv); side.classList.remove('dockhot'); const k = w.dataset.fw; if (over) return pSet(k, 'dock'); pLay[k] = {...(pLay[k] || {}), x: parseInt(w.style.left), y: parseInt(w.style.top)}; pSave(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up, {once: true});
});
$('stage').addEventListener('click', e => { const w = e.target.closest('.fwin'); if (!w) return; if (e.target.closest('[data-fdock]')) pSet(w.dataset.fw, 'dock'); else if (e.target.closest('[data-fhide]')) pSet(w.dataset.fw, 'hide'); });

/* View tab › Panels: show, hide, float or dock each panel */
{ const g = document.createElement('div'); g.className = 'tgp'; g.dataset.rib = 'view';
  g.innerHTML = '<div class="tbs"><button class="tb" id="pnlbtn" title="Panels: show, hide, float or dock the side tabs and Properties"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M3 9h6"/></svg></button></div><small>Panels</small>';
  barEl.querySelector('.tools').appendChild(g); setRib(ribTab); }
const pnlPop = document.createElement('div'); pnlPop.className = 'pnlpop'; pnlPop.hidden = true; document.body.appendChild(pnlPop);
function renderPnl() {
  if (pnlPop.hidden) return; const phone = document.body.classList.contains('phone');
  pnlPop.innerHTML = '<div class="pnlhd"><b>Panels</b><button class="ic" data-px title="Close">✕</button></div>' + PANELS.map(p => { const m = pMode(p.k);
    return '<div class="pnlrow" data-pk="' + p.k + '"><label class="chk"><input type="checkbox" data-pshow' + (m !== 'hide' ? ' checked' : '') + '> ' + esc(p.t) + '</label>' +
      (phone ? '' : '<div class="seg2"><button data-pm="dock"' + (m === 'dock' ? ' class="on"' : '') + '>Side</button><button data-pm="float"' + (m === 'float' ? ' class="on"' : '') + '>Float</button></div>') + '</div>'; }).join('') +
    '<p class="mute">You can also drag a side tab onto the 3D view to float it, and drag a window\'s title bar back onto the side panel to dock it.</p><button data-preset>Reset layout</button>';
}
$('pnlbtn').addEventListener('click', e => { e.stopPropagation(); pnlPop.hidden = !pnlPop.hidden; if (!pnlPop.hidden) { const r = $('pnlbtn').getBoundingClientRect(); pnlPop.style.left = Math.min(r.left, innerWidth - 290) + 'px'; pnlPop.style.top = (r.bottom + 6) + 'px'; renderPnl(); } });
pnlPop.addEventListener('click', e => {
  const t = e.target, row = t.closest('[data-pk]');
  if (t.closest('[data-px]')) { pnlPop.hidden = true; return; }
  if (t.closest('[data-preset]')) { pLay = {}; pSave(); document.querySelectorAll('.fwin').forEach(w => w.hidden = true); pApply(); tab('models'); renderPnl(); return; }
  if (row && t.closest('[data-pm]')) pSet(row.dataset.pk, t.closest('[data-pm]').dataset.pm);
});
pnlPop.addEventListener('change', e => { const row = e.target.closest('[data-pk]'); if (row && e.target.dataset.pshow != null) pSet(row.dataset.pk, e.target.checked ? (pLay[row.dataset.pk]?.was || 'dock') : 'hide'); });
document.addEventListener('click', e => { if (!pnlPop.hidden && !pnlPop.contains(e.target) && !e.target.closest('#pnlbtn')) pnlPop.hidden = true; });
{ const f = pSet; pSet = function (k, mode, at) { if (mode === 'hide' && pMode(k) !== 'hide') pLay[k] = {...(pLay[k] || {}), was: pMode(k)}; return f(k, mode, at); }; }
{ const f = setPhone; setPhone = function (...a) { const r = f(...a); pApply(); renderPnl(); return r; }; }
pApply();

/* ---------- the model name, version and counts sit in a status bar along the bottom of the 3D view ---------- */
{ const sb = document.createElement('div'); sb.className = 'stb'; sb.id = 'stb'; sb.hidden = barEl.hidden; stage.appendChild(sb);
  sb.appendChild(barEl.querySelector('.title'));
  const sync = () => { sb.hidden = barEl.hidden; stage.style.setProperty('--stbh', (sb.hidden ? 0 : sb.offsetHeight) + 'px'); barH(); };
  new MutationObserver(sync).observe(barEl, {attributes: true, attributeFilter: ['hidden']}); new ResizeObserver(sync).observe(sb); sync(); }
/* while comparing, other models of the coordination model are hidden so only the compared model shows */
{ const f = renderBanner; renderBanner = function () { f(); if (compare && views.some(L => L.role === 'view' && L !== compare.head)) $('cmpban').insertAdjacentHTML('beforeend', '<span class="mute">Other models hidden</span>'); }; }

/* ---------- the whole side panel can float over the 3D view as a window, and dock back ---------- */
const sideEl = document.querySelector('.side');
let sfl = store.get('sidefloat', {on: false});
function sfApply() {
  const on = !!sfl.on && !document.body.classList.contains('phone');
  document.body.classList.toggle('sidefloat', on);
  if (on) {
    const w = Math.min(sfl.w || 380, innerWidth - 20), h = Math.min(sfl.h || innerHeight - 120, innerHeight - 20);
    const x = Math.min(Math.max(0, sfl.x ?? 20), innerWidth - 80), y = Math.min(Math.max(0, sfl.y ?? 70), innerHeight - 40);
    Object.assign(sideEl.style, {left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px'});
  } else for (const k of ['left', 'top', 'width', 'height']) sideEl.style[k] = '';
  const b = $('sidefl'); if (b) { b.textContent = on ? '⇤' : '⧉'; b.title = on ? 'Dock the side panel back on the left' : 'Float the side panel over the 3D view (drag its title to move it, pull its corner to resize)'; b.classList.toggle('on', on); }
  if (typeof renderPnl === 'function') renderPnl();
}
function sfSet(on) { sfl = {...sfl, on}; store.set('sidefloat', sfl); sfApply(); }
$('count').insertAdjacentHTML('afterend', '<button class="ic" id="sidefl"></button>');
$('sidefl').addEventListener('click', () => sfSet(!document.body.classList.contains('sidefloat')));
sideEl.querySelector('header').addEventListener('pointerdown', e => {
  if (!document.body.classList.contains('sidefloat') || e.button !== 0 || e.target.closest('button,summary,details,input,select,a,label')) return;
  e.preventDefault(); const r = sideEl.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const mv = ev => { sideEl.style.left = Math.min(Math.max(0, ev.clientX - dx), innerWidth - 80) + 'px'; sideEl.style.top = Math.min(Math.max(0, ev.clientY - dy), innerHeight - 40) + 'px'; };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', () => { removeEventListener('pointermove', mv); sfl = {...sfl, x: parseInt(sideEl.style.left), y: parseInt(sideEl.style.top)}; store.set('sidefloat', sfl); }, {once: true});
});
new ResizeObserver(() => { if (!document.body.classList.contains('sidefloat')) return; const r = sideEl.getBoundingClientRect(); if (!r.width) return; sfl = {...sfl, w: Math.round(r.width), h: Math.round(r.height)}; store.set('sidefloat', sfl); }).observe(sideEl);
{ const f = setPhone; setPhone = function (...a) { const r = f(...a); sfApply(); return r; }; }
/* View › Panels also lists the whole side panel */
{ const f = renderPnl; renderPnl = function () { f(); if (pnlPop.hidden || document.body.classList.contains('phone')) return; const on = document.body.classList.contains('sidefloat');
  pnlPop.querySelector('.pnlhd').insertAdjacentHTML('afterend', '<div class="pnlrow" data-sfrow><span style="flex:1">Whole side panel</span><div class="seg2"><button data-sf="0"' + (on ? '' : ' class="on"') + '>Left</button><button data-sf="1"' + (on ? ' class="on"' : '') + '>Float</button></div></div>'); }; }
pnlPop.addEventListener('click', e => { const b = e.target.closest('[data-sf]'); if (b) sfSet(b.dataset.sf === '1'); });
sfApply();

/* ---------- side panel position (left, right, top, bottom or floating) and layout (Properties below the tabs, or one tall panel where Properties is a tab) ---------- */
let sidePos = store.get('sidepos', 'left'), pTabs = store.get('ptabs', false), propsTabOn = false;
const SPOS = ['left', 'right', 'top', 'bottom'];
const propsHome0 = pHome.get('propsBox');
function spApply() {
  for (const q of SPOS) document.body.classList.toggle('sp-' + q, sidePos === q && q !== 'left');
  const b = $('sidefl'); if (b && document.body.classList.contains('sidefloat')) b.title = 'Dock the side panel back (' + sidePos + ')';
  if (typeof renderPnl === 'function') renderPnl();
}
function spSet(pos) { sidePos = pos; store.set('sidepos', pos); if (document.body.classList.contains('sidefloat')) sfSet(false); spApply(); }
/* tabs layout: Properties becomes a tab in the side panel's tab strip */
const ptActive = () => pTabs && !document.body.classList.contains('phone') && pMode('props') === 'dock';
{ const g = document.createElement('button'); g.id = 'g-props'; g.textContent = 'Properties'; g.hidden = true; g.draggable = true; g.title = 'Properties (drag onto the 3D view to float it)';
  $('g-sheets').after(g); g.addEventListener('click', () => tab('props'));
  g.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-panel', 'props'); e.dataTransfer.effectAllowed = 'move'; }); }
function ptShow(on) {
  propsTabOn = on; $('g-props').classList.toggle('on', on);
  if (!ptActive()) return;
  $('propsBox').hidden = !on;
  if (on) { for (const el of $('browser').children) if (el.classList.contains('pane') || el.id === 'treesw' || el.id === 'subtabs') el.hidden = true; GRP.forEach(x => $('g-' + x[0])?.classList.remove('on')); }
}
function ptApply() {
  const on = ptActive(), pb = $('propsBox');
  document.body.classList.toggle('ptabs', on); $('g-props').hidden = !on;
  if (on) {
    pHome.set('propsBox', {parent: $('browser'), next: null});
    if (pb.parentElement !== $('browser')) $('browser').appendChild(pb);
    $('split').hidden = true; $('browser').style.flex = '1 1 100%'; pb.style.flex = '1 1 auto';
    ptShow(propsTabOn);
  } else {
    const wasOn = propsTabOn; pHome.set('propsBox', propsHome0);
    if (pMode('props') === 'dock' && pb.parentElement !== propsHome0.parent) propsHome0.parent.insertBefore(pb, propsHome0.next && propsHome0.next.parentElement === propsHome0.parent ? propsHome0.next : null);
    if (pMode('props') === 'dock') { pb.hidden = false; $('split').hidden = false; const sp = store.get('split', 0.58); $('browser').style.flex = '1 1 ' + sp*100 + '%'; pb.style.flex = '1 1 ' + (1-sp)*100 + '%'; }
    propsTabOn = false; $('g-props').classList.remove('on');
    if (wasOn) tab('models');
  }
}
function ptSet(on) { pTabs = !!on; store.set('ptabs', pTabs); ptApply(); if (on) tab('props'); renderPnl(); }
{ const f = tab; tab = function (n) {
  if (n === 'props') { if (ptActive()) return ptShow(true); if (pMode('props') === 'float') pFront('props'); return; }
  f(n); if (ptActive()) { $('propsBox').hidden = true; propsTabOn = false; $('g-props').classList.remove('on'); }
}; }
{ const f = pSet; pSet = function (k, mode, at) { const r = f(k, mode, at); ptApply(); if (k === 'props' && mode === 'dock' && ptActive()) tab('props'); return r; }; }
{ const f = pApply; pApply = function () { f(); ptApply(); }; }
{ const f = setPhone; setPhone = function (...a) { const r = f(...a); ptApply(); return r; }; }
/* the drag strip on the panel's inner edge resizes it wherever it is docked */
$('vsplit').addEventListener('pointerdown', () => {
  if (sidePos === 'left' || document.body.classList.contains('sidefloat') || document.body.classList.contains('phone')) return;
  const sw0 = store.get('sw', 360), app = $('app');
  const mv = e => {
    if (sidePos === 'right') { const w = Math.max(280, Math.min(680, innerWidth - e.clientX)); app.style.setProperty('--sw', w + 'px'); store.set('sw', w); return; }
    app.style.setProperty('--sw', sw0 + 'px'); store.set('sw', sw0);
    const r = app.getBoundingClientRect(), h = Math.max(160, Math.min(r.height - 200, sidePos === 'top' ? e.clientY - r.top : r.bottom - e.clientY));
    app.style.setProperty('--sh', h + 'px'); store.set('sh', h);
  };
  $('vsplit').addEventListener('pointermove', mv); $('vsplit').addEventListener('pointerup', () => $('vsplit').removeEventListener('pointermove', mv), {once: true});
});
$('app').style.setProperty('--sh', store.get('sh', 300) + 'px');
/* let go of the floating side panel at a window edge to dock it on that side */
sideEl.querySelector('header').addEventListener('pointerdown', e => {
  if (!document.body.classList.contains('sidefloat') || e.button !== 0 || e.target.closest('button,summary,details,input,select,a,label')) return;
  const hint = ev => { const m = 28, p = ev.clientX < m ? 'left' : ev.clientX > innerWidth - m ? 'right' : ev.clientY < m ? 'top' : ev.clientY > innerHeight - m ? 'bottom' : ''; document.body.dataset.sidehint = p; return p; };
  addEventListener('pointermove', hint);
  addEventListener('pointerup', ev => { removeEventListener('pointermove', hint); const p = hint(ev); delete document.body.dataset.sidehint; if (p) spSet(p); }, {once: true});
});
/* View › Panels: where the side panel sits, and which layout it uses */
{ const f = renderPnl; renderPnl = function () { f(); if (pnlPop.hidden || document.body.classList.contains('phone')) return;
  const fl = document.body.classList.contains('sidefloat'), row = pnlPop.querySelector('[data-sfrow]'), L = {left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom'};
  const html = '<div class="pnlrow pnlwide" data-sfrow><span>Side panel</span><div class="seg2">' + SPOS.map(q => '<button data-spos="' + q + '"' + (!fl && sidePos === q ? ' class="on"' : '') + '>' + L[q] + '</button>').join('') + '<button data-sf="1"' + (fl ? ' class="on"' : '') + '>Float</button></div></div>' +
    '<div class="pnlrow pnlwide"><span>Layout</span><div class="seg2"><button data-ptabs="0"' + (pTabs ? '' : ' class="on"') + ' title="Tabs on top, Properties as its own panel">Panels</button><button data-ptabs="1"' + (pTabs ? ' class="on"' : '') + ' title="One tall panel; Properties is one of the tabs">Tabs</button></div></div>';
  if (row) row.outerHTML = html; else pnlPop.querySelector('.pnlhd').insertAdjacentHTML('afterend', html); }; }
pnlPop.addEventListener('click', e => { const b = e.target.closest('[data-spos]'), t = e.target.closest('[data-ptabs]'); if (b) spSet(b.dataset.spos); if (t) ptSet(t.dataset.ptabs === '1'); });
{ const f = sfApply; sfApply = function () { f(); spApply(); }; }
spApply(); ptApply();

/* ---------- Settings: one window with a section list on the left, opened from the ⚙ at the top right of the toolbar or the side panel's header ---------- */
const SETSEC = [['general', 'General'], ['panels', 'Panels and layout'], ['units', 'Units and measuring'], ['nav', 'Navigation and views'], ['keys', 'Keyboard shortcuts']];
let setSec = 'general';
const setDlg = document.createElement('div'); setDlg.className = 'setdlg'; setDlg.hidden = true; setDlg.setAttribute('role', 'dialog'); setDlg.setAttribute('aria-label', 'Settings');
setDlg.innerHTML = '<div class="setwin"><div class="sethd"><b>Settings</b><span class="mute">Saved on this device</span><button class="ic" data-setx title="Close (Esc)">✕</button></div><div class="setbody"><nav class="setnav"></nav><div class="setpane"></div></div></div>';
document.body.appendChild(setDlg);
const GEAR = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const sRow = (label, ctl, note) => '<div class="setrow"><div><div class="setl">' + label + '</div>' + (note ? '<div class="mute setn">' + note + '</div>' : '') + '</div><div class="setc">' + ctl + '</div></div>';
const sSeg = (key, opts, cur) => '<div class="seg2">' + opts.map(([v, l]) => '<button data-sset="' + key + '" data-v="' + v + '"' + (String(v) === String(cur) ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>';
const sChk = (key, on) => '<input type="checkbox" class="setchk" data-sset="' + key + '"' + (on ? ' checked' : '') + '>';
function renderSet() {
  if (setDlg.hidden) return;
  setDlg.querySelector('.setnav').innerHTML = SETSEC.map(([k, l]) => '<button data-ssec="' + k + '"' + (k === setSec ? ' class="on"' : '') + '>' + l + '</button>').join('');
  const phone = document.body.classList.contains('phone'), fl = document.body.classList.contains('sidefloat'); let h = '';
  if (setSec === 'general') h = '<h3>General</h3>' +
    sRow('Phone mode', sChk('phone', phone), 'Big buttons, the side panel slides up from the bottom, lighter drawing. Turns on by itself on phones and tablets.') +
    sRow('Team for assigning', '<input id="setteam" value="' + esc(team.join(', ')) + '" aria-label="Team names, separated by commas"><button data-sset="team">Save</button>', 'Names offered when you assign a comment, separated by commas.');
  else if (setSec === 'panels') h = '<h3>Panels and layout</h3>' +
    (phone ? '<p class="mute">Phone mode keeps the slide-up panel, so these apply when it is off.</p>' : '') +
    sRow('Side panel', sSeg('sidepos', [['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom'], ['float', 'Float']], fl ? 'float' : sidePos), 'Where the side panel sits. A floating panel can also be dragged to a screen edge to dock there.') +
    sRow('Tabs', '<span class="mute">Drag any tab along its strip, onto the other strip, or onto the 3D view to float it. Right-click a tab or use ⋯ for more.</span>') +
    PANELS.map(p => { const m = pMode(p.k); return sRow(esc(p.t), sSeg('pnl:' + p.k, [['dock', 'Side'], ['float', 'Float'], ['hide', 'Hidden']], m)); }).join('') +
    sRow('Reset layout', '<button data-sset="preset">Reset</button>', 'Puts every panel back in the side panel.');
  else if (setSec === 'units') h = '<h3>Units and measuring</h3>' +
    sRow('Units', '<select data-sset="units">' + [['ftin', 'ft-in'], ['in', 'inches'], ['mm', 'mm'], ['m', 'm']].map(([v, l]) => '<option value="' + v + '"' + (v === units ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>', 'Used for measurements and dimensions.') +
    sRow('Precision', '<select data-sset="prec">' + PREC[units].map(([v, l]) => '<option value="' + v + '"' + (v === precs[units] ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>', 'Rounding for the units above.');
  else if (setSec === 'nav') h = '<h3>Navigation and views</h3>' +
    sRow('Walk: gravity', sChk('wgrav', walkOpt.grav), 'Keeps you on the floor while walking.') +
    sRow('Walk: collision', sChk('wcoll', walkOpt.coll), 'Stops you going through walls while walking.') +
    sRow('Show section planes', sChk('planes', showPlanes), 'Draws the section planes in the 3D view.') +
    sRow('Snap when aligning sheets', sChk('snap', snapOn), 'Snaps to PDF lines, points and intersections.');
  else if (setSec === 'keys') { const mac = /Mac|iPhone|iPad/.test(navigator.platform || ''), C = mac ? '⌘' : 'Ctrl+';
    h = '<h3>Keyboard shortcuts</h3><table class="setkeys">' + [[C + 'H', 'Hide selected'], [C + 'I', 'Isolate selected'], [C + 'Shift+H', 'Unhide all'], ['H / I / R', 'Hide, isolate, reset (single keys)'], ['Click', 'Select'], ['Ctrl+click', 'Add to selection'], ['Shift+click', 'Remove from selection'], ['Drag a box', 'Select many'], ['Esc', 'Close this window']].map(([a, b]) => '<tr><td><kbd>' + esc(a) + '</kbd></td><td>' + esc(b) + '</td></tr>').join('') + '</table>'; }
  setDlg.querySelector('.setpane').innerHTML = h;
}
function openSet(sec) { if (sec) setSec = sec; setDlg.hidden = false; renderSet(); setDlg.querySelector('.setnav button.on')?.focus(); }
setDlg.addEventListener('click', e => {
  const t = e.target; if (t === setDlg || t.closest('[data-setx]')) { setDlg.hidden = true; return; }
  const sec = t.closest('[data-ssec]'); if (sec) { setSec = sec.dataset.ssec; return renderSet(); }
  const b = t.closest('button[data-sset]'); if (!b) return; const k = b.dataset.sset, v = b.dataset.v;
  if (k === 'sidepos') { if (v === 'float') sfSet(true); else spSet(v); }
  else if (k === 'ptabs') ptSet(v === '1');
  else if (k.startsWith('pnl:')) pSet(k.slice(4), v);
  else if (k === 'preset') { pLay = {}; pSave(); document.querySelectorAll('.fwin').forEach(w => w.hidden = true); pApply(); tab('models'); renderPnl(); }
  else if (k === 'team') { team = $('setteam').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 30); store.set('team', team); toast('Team names saved on this device'); renderMore(); renderComments(); }
  renderSet();
});
setDlg.addEventListener('change', e => {
  const t = e.target, k = t.dataset.sset; if (!k) return;
  if (k === 'phone') setPhone(t.checked);
  else if (k === 'units') { units = t.value; store.set('units', units); renderMarkups(); }
  else if (k === 'prec') { precs[units] = t.value; store.set('precs', precs); renderMarkups(); }
  else if (k === 'wgrav' || k === 'wcoll') { walkOpt[k === 'wgrav' ? 'grav' : 'coll'] = t.checked; store.set('walk', walkOpt); const w = $(k); if (w) w.checked = t.checked; }
  else if (k === 'planes') { showPlanes = t.checked; store.set('showPlanes', showPlanes); const c = $('secshow'); if (c) c.checked = showPlanes; applyPlanes(); }
  else if (k === 'snap') setSnap(t.checked);
  renderSet();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !setDlg.hidden) { setDlg.hidden = true; e.stopPropagation(); } }, true);
/* the ⚙ sits at the right end of the toolbar's tab row, and in the side panel's header (which works with no model open) */
{ const f = setRib; setRib = function (...a) { const r = f(...a); if (!ribEl.querySelector('.ribset')) ribEl.insertAdjacentHTML('beforeend', '<button class="ribset" title="Settings" aria-label="Settings">' + GEAR + '</button>'); return r; }; }
ribEl.addEventListener('click', e => { if (e.target.closest('.ribset')) openSet(); });
{ const d = document.querySelector('.hdopts'), sm = d?.querySelector('summary'); if (sm) { sm.title = 'Settings'; sm.setAttribute('aria-label', 'Settings'); sm.innerHTML = GEAR; sm.addEventListener('click', e => { e.preventDefault(); openSet(); }); } }
{ const f = renderPnl; renderPnl = function () { f(); if (!pnlPop.hidden && !pnlPop.querySelector('[data-pmore]')) pnlPop.insertAdjacentHTML('beforeend', '<button data-pmore>All settings…</button>'); }; }
pnlPop.addEventListener('click', e => { if (e.target.closest('[data-pmore]')) { pnlPop.hidden = true; openSet('panels'); } });
setRib(ribTab);

/* ---------- Properties: a search box that filters the rows, and a right-click menu on any property (like Navisworks) ---------- */
{ const bx = document.createElement('div'); bx.className = 'propq'; bx.innerHTML = '<input id="propq" type="search" placeholder="Search properties" aria-label="Search properties"><span class="mute" id="propqn"></span>';
  $('p-props').before(bx); }
function propFilter() {
  const q = ($('propq')?.value || '').trim().toLowerCase(), p = $('p-props'); let n = 0, all = 0;
  for (const tr of p.querySelectorAll('table.kv tr')) { if (tr.querySelector('th')) continue; all++; const on = !q || tr.textContent.toLowerCase().includes(q); tr.hidden = !on; if (on) n++; }
  for (const t of p.querySelectorAll('table.kv')) { const any = !q || [...t.rows].some(r => !r.hidden && !r.querySelector('th')); t.hidden = !any; let h = t.previousElementSibling; if (h?.tagName === 'H3') h.hidden = !any && !(h.textContent.toLowerCase().includes(q)); }
  if (q) for (const h of p.querySelectorAll('h3')) if (h.textContent.toLowerCase().includes(q)) { h.hidden = false; let t = h.nextElementSibling; if (t?.matches('table.kv')) { t.hidden = false; for (const r of t.rows) r.hidden = false; } }
  $('propqn').textContent = q ? n + ' of ' + all : '';
}
$('propq').addEventListener('input', propFilter);
$('propq').addEventListener('keydown', e => { if (e.key === 'Escape' && $('propq').value) { $('propq').value = ''; propFilter(); e.stopPropagation(); } });
new MutationObserver(() => propFilter()).observe($('p-props'), {childList: true});
const pctx = document.createElement('div'); pctx.className = 'pctx'; pctx.hidden = true; pctx.setAttribute('role', 'menu'); document.body.appendChild(pctx);
let pctxC = null;
function pctxShow(x, y) { pctx.hidden = false; const r = pctx.getBoundingClientRect(); pctx.style.left = Math.min(x, innerWidth - r.width - 6) + 'px'; pctx.style.top = Math.min(y, innerHeight - r.height - 6) + 'px'; }
function pctxMain() {
  const c = pctxC, ss = sets.filter(s => s.kind === 'search');
  pctx.innerHTML = '<div class="pctxhd"><b>' + esc(c.f) + '</b><span class="mute">= ' + esc(c.v) + '</span></div>' +
    '<button data-pc="sel">Select same value</button><button data-pc="seladd">Add same value to selection</button><button data-pc="selin"' + (sel.size > 1 ? '' : ' disabled') + '>Keep only same value in selection</button>' +
    '<button data-pc="iso">Isolate same value</button><button data-pc="hide">Hide same value</button><hr>' +
    '<button data-pc="newset">Create search set…</button><button data-pc="addset"' + (ss.length ? '' : ' disabled title="No search sets yet"') + '>Add to existing search set ›</button><button data-pc="cond">Add as condition to Search</button><hr>' +
    '<button data-pc="cpv">Copy value</button><button data-pc="cpn">Copy property name</button><button data-pc="cpb">Copy name and value</button>';
}
$('p-props').addEventListener('contextmenu', e => {
  const sm = e.target.closest('tr')?.querySelector('.sim'); if (!sm) return;
  e.preventDefault(); pctxC = {f: sm.dataset.f, v: sm.dataset.v}; pctxMain(); pctxShow(e.clientX, e.clientY);
});
const pcCond = () => ({f: pctxC.f, op: '=', v: String(pctxC.v)});
function pcMatch() { views.filter(L => L.role === 'view' && !L.idx).forEach(buildIndex); const out = []; const c = pcCond();
  for (const L of views.filter(v => v.role === 'view' && v.visible)) for (const [id, e] of buildIndex(L)) if (test(e, c)) out.push(keyOf(L, id)); return out; }
async function pcSaveSet(id, name) {
  if (!ensureDb()) return;
  try {
    if (id) { const st = sets.find(x => x.id === id); await db.doc('sets/' + id).update({conds: [...(st.conds || []), pcCond()]}); toast('Added to ' + (st.name || 'set') + ((st.match || 'all') === 'all' ? ' (items must match every condition)' : '')); }
    else { await db.doc('sets/' + uid('s-')).set({name, project: active?.doc.project || UNSORTED, kind: 'search', match: 'all', scope: 'view', conds: [pcCond()], createdAt: nowISO()}); toast('Search set saved'); }
  } catch (err) { toast('Could not save: ' + err.message); }
}
pctx.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const a = b.dataset.pc;
  if (a === 'sel' || a === 'seladd') { const out = pcMatch(); setSel(out, a === 'seladd' ? 'add' : 'replace'); if (out.length) fitSel(); toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' with ' + pctxC.f + ' = ' + pctxC.v); }
  else if (a === 'selin') { const m = new Set(pcMatch()), out = [...sel].filter(k => m.has(k)); setSel(out); toast(out.length + ' kept'); }
  else if (a === 'iso' || a === 'hide') { const out = pcMatch(); if (!out.length) return toast('Nothing found'); setSel(out); $(a === 'iso' ? 'iso' : 'hide').click(); }
  else if (a === 'cond') { find.conds = find.conds.filter(c => c.f || c.v); find.conds.push(pcCond()); store.set('find', find); tab('find'); }
  else if (a === 'cpv') copyText(String(pctxC.v), 'Value copied');
  else if (a === 'cpn') copyText(pctxC.f, 'Property name copied');
  else if (a === 'cpb') copyText(pctxC.f + ' = ' + pctxC.v, 'Copied');
  else if (a === 'newset') { pctx.innerHTML = '<div class="pctxhd"><b>New search set</b><span class="mute">' + esc(pctxC.f) + ' = ' + esc(pctxC.v) + '</span></div><input id="pcname" placeholder="Set name" value="' + esc(String(pctxC.v).slice(0, 60)) + '"><div class="row"><button data-pc="newok" class="on">Save</button><button data-pc="back">Back</button></div>'; $('pcname').select(); return; }
  else if (a === 'newok') { const n = $('pcname').value.trim(); if (!n) return $('pcname').focus(); await pcSaveSet(null, n); }
  else if (a === 'addset') { pctx.innerHTML = '<div class="pctxhd"><b>Add to search set</b><span class="mute">' + esc(pctxC.f) + ' = ' + esc(pctxC.v) + '</span></div><div class="pctxl">' + sets.filter(s => s.kind === 'search').map(s => '<button data-pc="toset" data-sid="' + esc(s.id) + '">⌕ ' + esc(s.name) + '<span class="mute"> · ' + esc(s.project || '') + '</span></button>').join('') + '</div><button data-pc="back">‹ Back</button>'; return; }
  else if (a === 'toset') await pcSaveSet(b.dataset.sid);
  else if (a === 'back') { pctxMain(); return; }
  pctx.hidden = true;
});
pctx.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pcname') pctx.querySelector('[data-pc="newok"]').click(); });
addEventListener('pointerdown', e => { if (!pctx.hidden && !pctx.contains(e.target)) pctx.hidden = true; }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !pctx.hidden) { pctx.hidden = true; e.stopPropagation(); } }, true);

/* ---------- Ctrl shortcuts for Hide, Isolate and Unhide all (the single keys H, I and R still work) ---------- */
{ const mac = /Mac|iPhone|iPad/.test(navigator.platform || ''), C = mac ? '⌘' : 'Ctrl+';
  const KB = {hide: [C + 'H', 'Hide selected'], iso: [C + 'I', 'Isolate selected'], reset: [C + 'Shift+H', 'Unhide all: reset hidden, isolated and class filters']};
  for (const [id, [k, t]] of Object.entries(KB)) { const b = $(id); if (!b) continue; b.title = t + ' (' + k + ')'; b.insertAdjacentHTML('beforeend', '<i class="kb">' + k + '</i>'); }
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'h' && e.key.toLowerCase() !== 'i') return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable || !views.length) return;
    const k = e.key.toLowerCase(), id = k === 'h' ? (e.shiftKey ? 'reset' : 'hide') : e.shiftKey ? null : 'iso'; if (!id) return;
    e.preventDefault(); e.stopPropagation();
    if (id !== 'reset' && !sel.size) return toast('Select something first');
    $(id).click();
  }, true); }

