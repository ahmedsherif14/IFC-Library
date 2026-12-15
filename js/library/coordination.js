'use strict';
/* library/coordination.js: coordination models */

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
  { const nL = (c.models || []).filter(m => docs.some(x => x.id === m.modelId)).length; ldMulti = nL > 1 ? {i:0, n:nL} : null; }
  try {
  for (const m of c.models || []) { const d = docs.find(x => x.id === m.modelId); if (!d) { missing.push(m.modelId); continue; } const L = await ldStep(() => loadModel(d, m.pin ?? undefined)); if (!active) active = L; }
  } finally { ldMulti = null; }
  afterSceneChange(true); tab('view');
  toast('Opened ' + c.name + (missing.length ? ': ' + plural(missing.length, 'model') + ' no longer in the library' : ''));
});

/* Library rows */
function coRow(c) {
  const n = (c.models || []).length, vp = coViews(c).length, ed = editing === 'co:' + c.id;
  return '<div class="item sv co' + (currentCoord === c.id && views.length ? ' cur' : '') + '" data-coid="' + esc(c.id) + '"><button class="op" data-coopen title="Open these models together"><b><span class="svi">' + COICON + '</span>' + esc(c.name) + '</b><span>' + plural(n, 'model') + ' · ' + plural(vp, 'viewpoint') + ((c.models || []).some(m => m.pin != null) ? ' · some pinned' : '') + '</span></button><button class="ic" data-coedit title="Rename or delete">⋯</button></div>' +
    (ed ? '<div class="edit" data-forco="' + esc(c.id) + '"><label for="con">Coordination model name</label><input id="con" value="' + esc(c.name) + '"><div class="row"><button data-cosave>Save</button><button class="danger" data-codel>Delete</button><button data-cocancel>Cancel</button></div><span class="mute">Deleting also deletes its ' + plural(vp, 'viewpoint') + '. The models stay in the library.</span></div>' : '');
}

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

function wire_library_coordination() {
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
}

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
