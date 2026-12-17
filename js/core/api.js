'use strict';
/* core/api.js: the model data API (window.IFCLIB) and "Ask Claude about this model".
   IFCLIB is read-only apart from select(): it lists projects, models, versions, loaded models, elements (by class or
   property), comments, issues and clash results as plain JSON, so scripts, the console and Claude can read the
   library without knowing the app's internals. IFCLIB.help() prints the reference. Ask Claude uses the artifact's
   `sample` capability and gives Claude these same functions as tools; with no capability it stays hidden. */

let askFn = null, askDlg, askStop;

const apiPlain = v => JSON.parse(JSON.stringify(v ?? null, (k, x) => x instanceof Map ? Object.fromEntries(x) : x instanceof Set ? [...x] : x));
const apiLatest = d => { const vs = d.versions || []; return vs[vs.length - 1] || null; };
const apiModel = d => { const t = apiLatest(d); return {id:d.id, name:d.name || t?.fileName || '', project:d.project || UNSORTED, status:d.status || '', versions:(d.versions || []).length, latest:t ? {n:t.n, fileName:t.fileName, rev:t.rev || '', addedAt:t.addedAt || '', sizeBytes:t.sizeBytes || 0} : null, updatedAt:d.updatedAt || d.addedAt || ''}; };
const apiLoaded = () => views.filter(L => L.role === 'view');
const apiMatch = (v, want) => want instanceof RegExp ? want.test(String(v ?? '')) : typeof want === 'function' ? !!want(v) : String(v ?? '').toLowerCase() === String(want).toLowerCase();

/* elements of the loaded models: {class, where:{'Pset.Prop' or Name/Tag/...: value | RegExp | fn}, text, model, limit} */
function apiElements(q = {}) {
  if (typeof q === 'string') q = {class: q};
  const out = [], lim = q.limit ?? 500, cls = q.class && String(q.class).toLowerCase().replace(/^ifc/, ''), txt = q.text && String(q.text).toLowerCase();
  for (const L of apiLoaded()) {
    if (q.model && L.doc.id !== q.model && L.doc.name !== q.model) continue;
    for (const [id, e] of buildIndex(L)) {
      if (cls && String(e.Class || '').toLowerCase().replace(/^ifc/, '') !== cls) continue;
      if (q.where && !Object.entries(q.where).every(([k, w]) => apiMatch(e[k], w))) continue;
      if (txt && !Object.values(e).some(v => String(v ?? '').toLowerCase().includes(txt))) continue;
      out.push({key:keyOf(L, id), model:L.doc.id, modelName:L.doc.name || '', version:L.n, id, Class:e.Class, Name:e.Name || '', GlobalId:e.GlobalId || '', Level:e.Level || e.Storey || ''});
      if (out.length >= lim) return out;
    }
  }
  return out;
}

function apiElement(key) {
  const {L} = parseKey(String(key)); if (!L) return null; const id = +String(key).split(':')[1];
  const e = buildIndex(L).get(id); return e ? {key:String(key), model:L.doc.id, modelName:L.doc.name || '', version:L.n, id, ...apiPlain(e)} : null;
}

/* counts per class (and per level) of the loaded models: a short overview for Claude */
function apiSummary() {
  return apiLoaded().map(L => { const cls = {}, lv = {}; for (const e of buildIndex(L).values()) { cls[e.Class] = (cls[e.Class] || 0) + 1; const l = e.Level || e.Storey; if (l) lv[l] = (lv[l] || 0) + 1; }
    return {model:L.doc.id, name:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, schema:(() => { try { return ifc.GetModelSchema(L.modelID); } catch { return ''; } })(), elements:L.meshes.size, classes:cls, levels:lv}; });
}

function apiComments(q = {}) {
  return (allCmts || []).filter(c => !c.deletedAt && (!q.model || c.modelId === q.model) && (!q.project || (c.project || UNSORTED) === q.project) && (!q.status || statusOf(c) === q.status) && (!q.type || issTypeOf(c) === q.type))
    .map(c => ({id:c.id, n:c.n, model:c.modelId, modelName:c.modelName || '', project:c.project || UNSORTED, version:c.version, type:issTypeOf(c), status:statusOf(c), priority:issPriOf(c), due:c.due || '', assignee:c.assignee || '', trade:c.trade || '', text:c.text || '', at:c.createdAt || '', items:c.elementCount || 0}));
}

/* clash results: every saved clash test's records (status, priority, items), or the open test's when storage is unavailable */
async function apiClashes(q = {}) {
  let tests = [];
  if (db) tests = await new Promise(res => { let un = null, done = false; const fin = v => { if (done) return; done = true; try { un?.(); } catch {} res(v); };
    try { un = db.collection('clashes').onSnapshot(s => fin(s.docs.map(d => ({id:d.id, ...d.data()}))), () => fin([])); } catch { fin([]); } setTimeout(() => fin([]), 8000); });
  if (!tests.length && CK.state.size) tests = [{id:CK.loaded || 'current', items:Object.fromEntries(CK.state)}];
  const out = [];
  for (const t of tests) for (const [id, r] of Object.entries(t.items || {})) {
    if (q.status && r.st !== q.status) continue;
    out.push({test:t.id, id, kind:r.kind, distance:r.d ?? null, status:r.st || 'new', priority:r.pri || 'normal', assignee:r.who || '', level:r.level || '', system:r.system || '', a:r.a || null, b:r.b || null, first:r.first || '', last:r.last || ''});
  }
  return out;
}

const IFCLIB_HELP = `IFCLIB: read the IFC Library from the console, a script or Claude. Everything returns plain JSON.
  IFCLIB.projects()                      projects [{id, name}]
  IFCLIB.models(project?)                models with version count and latest version
  IFCLIB.versions(modelId)               versions of one model [{n, fileName, rev, addedAt, note}]
  IFCLIB.loaded()                        models open in the 3D view [{key, model, name, version, elements}]
  IFCLIB.summary()                       per loaded model: schema, element count, counts by class and level
  IFCLIB.elements({class, where, text, model, limit})
                                         elements of the loaded models; where = {'Pset_WallCommon.IsExternal': 'true', Name: /door/i}
  IFCLIB.element(key)                    every property of one element ("modelKey:expressID", from elements())
  IFCLIB.comments({model, project, status, type})  comments with status, type, priority, due, assignee
  IFCLIB.issues(filter)                  the same, without notes
  await IFCLIB.clashes({status})         saved clash results of every clash test
  IFCLIB.selection() / IFCLIB.select(keys)  read or set the selection in the 3D view
  await IFCLIB.ask(question)             ask Claude about the open models (when the page may ask Claude)`;

function wire_core_api() {
  const api = {
    version: 1,
    help: () => (console.log(IFCLIB_HELP), IFCLIB_HELP),
    projects: () => (projDocs || []).map(p => ({id:p.id, name:p.name})),
    models: project => (docs || []).filter(d => !project || (d.project || UNSORTED) === project).map(apiModel),
    versions: id => ((docs || []).find(d => d.id === id)?.versions || []).map(v => ({n:v.n, fileName:v.fileName, rev:v.rev || '', addedAt:v.addedAt || '', sizeBytes:v.sizeBytes || 0, note:v.note || '', source:v.source || ''})),
    loaded: () => apiLoaded().map(L => ({key:L.k, model:L.doc.id, name:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, elements:L.meshes.size, visible:!!L.visible})),
    summary: apiSummary,
    elements: apiElements,
    element: apiElement,
    comments: apiComments,
    issues: q => apiComments(q).filter(c => c.type !== 'note'),
    clashes: apiClashes,
    selection: () => [...sel],
    select: keys => { setSel([].concat(keys || []).map(String).filter(k => meshByKey.has(k))); redraw(); return sel.size; },
    ask: q => askRun(q),
  };
  window.IFCLIB = Object.freeze(api);
  /* Ask Claude shows up only when this page may ask Claude */
  use('sample').then(s => { if (!s) return; askFn = s; askButton(); }).catch(() => {});
}

/* ---------- Ask Claude about this model ---------- */
const ASK_TOOLS = () => [
  {name:'summary', description:'Loaded models: schema, element count, element counts by IFC class and by level.', inputSchema:{type:'object', properties:{}}, execute:() => apiSummary()},
  {name:'list_models', description:'All models in the library with project, version count and latest version.', inputSchema:{type:'object', properties:{project:{type:'string'}}}, execute:i => IFCLIB.models(i?.project).slice(0, 200)},
  {name:'find_elements', description:'Elements of the loaded models. class = IFC class without the Ifc prefix (e.g. Wall, Door). where = exact property values keyed by "Pset.Property" or Name/Tag/ObjectType/Level. text = words found in any property.', inputSchema:{type:'object', properties:{class:{type:'string'}, where:{type:'object'}, text:{type:'string'}, limit:{type:'number'}}}, execute:i => { const r = apiElements({...i, limit:Math.min(i?.limit || 200, 400)}); return {count:r.length, items:r.slice(0, 80)}; }},
  {name:'element', description:'Every property of one element, by key from find_elements.', inputSchema:{type:'object', properties:{key:{type:'string'}}, required:['key']}, execute:i => apiElement(i.key)},
  {name:'comments', description:'Comments and issues (status open/review/closed, type issue/rfi/clash/note).', inputSchema:{type:'object', properties:{status:{type:'string'}, type:{type:'string'}, model:{type:'string'}}}, execute:i => apiComments(i || {}).slice(0, 100)},
  {name:'clashes', description:'Saved clash results with status, priority, kind and the two items.', inputSchema:{type:'object', properties:{status:{type:'string'}}}, execute:async i => { const r = await apiClashes(i || {}); return {count:r.length, items:r.slice(0, 100)}; }},
  {name:'select', description:'Select and highlight elements in the 3D view by their keys, to show the person what you found.', inputSchema:{type:'object', properties:{keys:{type:'array', items:{type:'string'}}}, required:['keys']}, execute:i => ({selected:IFCLIB.select(i.keys)})},
];

async function askRun(q, onText) {
  if (!askFn) throw new Error('Asking Claude is not available on this page');
  askStop?.abort(); askStop = new AbortController();
  const ov = apiLoaded().map(L => (L.doc.name || '') + ' V' + L.n + ' (' + L.meshes.size + ' elements)').join('; ') || 'no model open';
  const prompt = 'You answer questions about IFC building models open in a viewer. Open models: ' + ov + '.\n' +
    'Use the tools to look things up; do not guess counts or properties. Units are as stored in the IFC. When you name specific elements, call select with their keys so they highlight. Answer briefly in plain text.\n\nQuestion: ' + q;
  const r = await askFn(prompt, {tools:ASK_TOOLS(), signal:askStop.signal, cache:false, onText});
  return r.text;
}

function askButton() {
  const after = $('saveview'); if (!after || $('askai')) return;
  const b = document.createElement('button'); b.id = 'askai'; b.className = 'tb'; b.title = 'Ask Claude about the open models: counts, properties, issues, clashes';
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.6L18 9.5l-4.2 1.9L12 16l-1.8-4.6L6 9.5l4.2-1.9z"/><path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg><span>Ask Claude</span>';
  after.after(b); b.addEventListener('click', askOpen);
}

function askOpen() {
  if (!askDlg) {
    askDlg = document.createElement('div'); askDlg.id = 'askdlg'; askDlg.hidden = true; askDlg.setAttribute('role', 'dialog'); askDlg.setAttribute('aria-label', 'Ask Claude about this model');
    askDlg.innerHTML = '<div class="palbox"><div class="askhd"><b>Ask Claude about this model</b><button type="button" data-askx aria-label="Close">✕</button></div><form class="askq"><input placeholder="e.g. How many external walls are on Level 2?" aria-label="Question" autocomplete="off"><button type="submit">Ask</button></form><div class="askout" aria-live="polite"></div><div class="palhint">Claude reads the open models, comments and clash results. Found items are selected in the view.</div></div>';
    document.body.appendChild(askDlg);
    const out = askDlg.querySelector('.askout'), inp = askDlg.querySelector('input');
    askDlg.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault(); const q = inp.value.trim(); if (!q) return;
      out.textContent = 'Thinking…';
      try { const t = await askRun(q, ({text}) => { out.textContent = text; }); out.textContent = t || 'No answer.'; }
      catch (err) { if (err?.name === 'AbortError') return; out.textContent = err?.code === 'rate_limited' ? 'Too many questions just now. Try again in a minute.' : err?.code === 'not_granted' ? 'Asking Claude was not allowed on this page.' : 'Could not ask Claude: ' + (err?.message || err); }
    });
    askDlg.addEventListener('click', e => { if (e.target === askDlg || e.target.closest('[data-askx]')) askClose(); });
    askDlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); askClose(); } });
  }
  askDlg.hidden = false; askDlg.querySelector('input').focus();
}

function askClose() { askStop?.abort(); askDlg.hidden = true; }
