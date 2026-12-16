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

/* open a coordination model: replace what is on screen with its models */
const openCoord = c => guarded(async () => {
  exitCompare(true); [...views].forEach(unloadModel); hidden.clear(); isoSet = null; sel.clear(); setMarkups([]); currentView = null; currentCoord = c.id;
  const missing = [], failed = [];
  { const nL = (c.models || []).filter(m => docs.some(x => x.id === m.modelId)).length; ldMulti = nL > 1 ? {i:0, n:nL} : null; }
  try {
  for (const m of c.models || []) { const d = docs.find(x => x.id === m.modelId); if (!d) { missing.push(m.modelId); continue; } try { const L = await ldStep(() => loadModel(d, m.pin ?? undefined)); if (!active) active = L; } catch (err) { failed.push(d.name || 'model'); console.warn(err); } }
  } finally { ldMulti = null; }
  if (!views.length && failed.length) throw new Error('none of its models could be loaded');
  const hid = coApplyOptOut(c);
  afterSceneChange(true); tab('view');
  if (hid) toast(c.name + ': left out ' + plural(hid, 'element') + ' by class');
  toast('Opened ' + c.name + (missing.length ? ': ' + plural(missing.length, 'model') + ' no longer in the library' : '') + (failed.length ? (missing.length ? '; ' : ': ') + 'could not load ' + failed.join(', ') : ''));
});

/* Library rows */
function coRow(c) {
  const n = (c.models || []).length, vp = coViews(c).length, ed = editing === 'co:' + c.id;
  return '<div class="item sv co' + (currentCoord === c.id && views.length ? ' cur' : '') + '" data-coid="' + esc(c.id) + '"><button class="op" data-coopen title="Open these models together"><b><span class="svi">' + COICON + '</span>' + esc(c.name) + '</b><span>' + plural(n, 'model') + ' · ' + plural(vp, 'viewpoint') + ((c.models || []).some(m => m.pin != null) ? ' · some pinned' : '') + ((c.classesOff || []).length ? ' · leaves out ' + plural(c.classesOff.length, 'class', 'classes') : '') + '</span></button><button class="ic" data-coedit title="Rename or delete">⋯</button></div>' +
    (ed ? coEditForm(c) : '');
}

/* ---------- coordination sets (like a federated NWF): pick the project's models, leave out classes, open in one click ---------- */
/* classes people usually leave out of coordination; any class name can be added */
const CO_OPTOUT = ['IfcFurniture', 'IfcFurnishingElement', 'IfcSystemFurnitureElement', 'IfcDuctSegment', 'IfcDuctFitting', 'IfcFlowSegment', 'IfcFlowFitting', 'IfcSpace', 'IfcBuildingElementProxy', 'IfcAnnotation', 'IfcSite'];

/* class names compare without case or the Ifc prefix, so a renamed label still matches */
const coClsKey = s => String(s || '').toLowerCase().replace(/^ifc/, '').replace(/[^a-z0-9]/g, '');

let coDraft = null;   // {id, models:Set, off:[names]} while a set's form is open

function coEditForm(c) {
  const isNew = !c.id, proj = c.project || libProj || UNSORTED;
  if (!coDraft || coDraft.id !== (c.id || 'new')) coDraft = {id: c.id || 'new', models: new Set((c.models || []).map(m => m.modelId)), off: [...(c.classesOff || [])]};
  const ms = docs.filter(d => (d.project || UNSORTED) === proj), vp = coViews(c).length;
  const seen = [...new Set([...CO_OPTOUT, ...[...classes.keys()], ...coDraft.off])].sort((a, b) => a.localeCompare(b)), off = new Set(coDraft.off.map(coClsKey));
  return '<div class="edit coset" data-forco="' + esc(c.id || 'new') + '"><label for="con">' + (isNew ? 'New coordination set' : 'Coordination model name') + '</label><input id="con" value="' + esc(c.name || '') + '" placeholder="For example: Architecture + MEP">' +
    '<label>Models</label><div class="comods">' + (ms.map(d => '<label class="chk"><input type="checkbox" data-comod="' + esc(d.id) + '"' + (coDraft.models.has(d.id) ? ' checked' : '') + '> ' + esc(d.name || 'Model') + ' ' + mStatusPill(d) + '</label>').join('') || '<span class="mute">No models in this project yet.</span>') + '</div>' +
    '<label>Leave out these classes</label><div class="cocls">' + seen.map(n => '<button data-cocls="' + esc(n) + '"' + (off.has(coClsKey(n)) ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(n.replace(/^Ifc/i, '')) + '</button>').join('') + '</div>' +
    '<input id="coclsadd" placeholder="Another class, then Enter (for example IfcCableCarrierSegment)">' +
    '<div class="row"><button class="on" data-cosave>' + (isNew ? 'Create' : 'Save') + '</button>' + (isNew ? '' : '<button class="danger" data-codel>Delete</button>') + '<button data-cocancel>Cancel</button></div>' +
    '<span class="mute">' + (isNew ? 'Opens in one click from the Library. Left-out classes are hidden when it opens; turn them back on under Classes.' : 'Deleting also deletes its ' + plural(vp, 'viewpoint') + '. The models stay in the library.') + '</span></div>';
}

/* Save or Create from the form */
async function coSaveForm(c) {
  const nm = $('con').value.trim(), keep = new Map((c?.models || []).map(m => [m.modelId, m]));
  const models = [...coDraft.models].filter(id => docs.some(d => d.id === id)).map(id => keep.get(id) || {modelId: id, pin: null});
  if (!models.length) { toast('Pick at least one model'); return false; }
  const data = {name: nm || models.map(m => docs.find(d => d.id === m.modelId)?.name || 'Model').join(' + ').slice(0, 60), models, classesOff: coDraft.off, updatedAt: nowISO()};
  if (c?.id) { await db.doc('coords/' + c.id).update(data); toast('Saved ' + data.name); }
  else { const id = uid('cm-'); await db.doc('coords/' + id).set({...data, project: libProj || active?.doc.project || UNSORTED, createdAt: nowISO()}); toast('Created ' + data.name + ': open it from the list'); }
  coDraft = null; return true;
}

/* turn off the set's left-out classes once its models are on screen */
function coApplyOptOut(c) {
  const off = new Set((c.classesOff || []).map(coClsKey)); if (!off.size) return 0;
  rebuildClasses(); let n = 0;
  for (const [name, cl] of classes) if (off.has(coClsKey(name))) { cl.on = false; n += cl.n; }
  return n;
}

function wire_library_coset() {
  $('list').addEventListener('change', e => { const cb = e.target.closest('[data-comod]'); if (cb && coDraft) cb.checked ? coDraft.models.add(cb.dataset.comod) : coDraft.models.delete(cb.dataset.comod); });
  $('list').addEventListener('click', e => {
    if (e.target.closest('[data-conew]')) { e.stopImmediatePropagation(); editing = editing === 'co:new' ? null : 'co:new'; coDraft = null; renderList(); $('con')?.focus(); return; }
    const b = e.target.closest('[data-cocls]'); if (!b || !coDraft) return; e.stopImmediatePropagation();
    const k = coClsKey(b.dataset.cocls), on = coDraft.off.some(x => coClsKey(x) === k);
    coDraft.off = on ? coDraft.off.filter(x => coClsKey(x) !== k) : [...coDraft.off, b.dataset.cocls];
    b.classList.toggle('on', !on); b.setAttribute('aria-pressed', String(!on));
  }, true);
  $('list').addEventListener('keydown', e => {
    if (e.target.id !== 'coclsadd' || e.key !== 'Enter' || !coDraft) return; e.preventDefault();
    let n = e.target.value.trim(); if (!n) return; if (!/^ifc/i.test(n)) n = 'Ifc' + n;
    if (!coDraft.off.some(x => coClsKey(x) === coClsKey(n))) coDraft.off.push(n);
    const box = e.target.previousElementSibling; if (box && !box.querySelector('[data-cocls="' + CSS.escape(n) + '"]')) box.insertAdjacentHTML('beforeend', '<button data-cocls="' + esc(n) + '" class="on" aria-pressed="true">' + esc(n.replace(/^Ifc/i, '')) + '</button>');
    e.target.value = '';
  });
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
