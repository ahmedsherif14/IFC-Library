'use strict';
/* search/find.js: search (find items) and search sets */

/* ================= search (find items) + sets ================= */
const ATTRS = ['Class','Name','Type','Material','ObjectType','Tag','Storey','Model','PredefinedType','Description','GlobalId'];

/* the property index of a model. ixSteps does the work in small steps (yield = a place to pause);
   buildIndex runs what is left at once, ixBackground runs it in idle time after a model has loaded so the
   first search, right-click or Select same does not freeze. Both share one run per model. */
const IX_EVERY = 150;

function buildIndex(L) {
  if (L.idx) return L.idx;
  if (!views.includes(L)) return new Map(); /* an unloaded model: nothing to read */
  const run = L.ixRun ||= ixSteps(L);
  while (!run.next().done);
  return L.idx || new Map();
}

function* ixSteps(L) {
  const M = L.modelID, idx = new Map(), cache = new Map(); let n = 0;
  const step = () => ++n % IX_EVERY === 0;
  for (const [id, m] of L.meshes) { if (step()) yield; const l = lineOf(L, id); idx.set(id, {Class:m.userData.cls, Name:val(l.Name), ObjectType:val(l.ObjectType), Tag:val(l.Tag), Description:val(l.Description), PredefinedType:val(l.PredefinedType), GlobalId:val(l.GlobalId), Model:L.doc.name || '', Type:'', Material:'', Storey:'', props:{}}); }
  const ids = t => { try { const v = ifc.GetLineIDsWithType(M, t), o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); return o; } catch { return []; } };
  const readPset = pid => { if (cache.has(pid)) return cache.get(pid); let kv = null; try { const p = ifc.GetLine(M, pid, true), nm = val(p.Name) || 'Properties'; kv = {}; for (const [k, v] of propRows(p.HasProperties || p.Quantities || [])) { if (k) kv[nm + '.' + k] = v ?? ''; } } catch {} cache.set(pid, kv); return kv; };
  for (const rid of ids(WebIFC.IFCRELDEFINESBYPROPERTIES)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const kv = r.RelatingPropertyDefinition && readPset(r.RelatingPropertyDefinition.value); if (!kv) continue; for (const o of [].concat(r.RelatedObjects || [])) { const e = idx.get(o.value); if (e) Object.assign(e.props, kv); } }
  /* materials: IfcMaterial, layer sets (and usages), profile sets, constituent sets, lists; types pass theirs to their items */
  const matRel = L.matRel = new Map();
  const matOf = new Map(), mn = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 6) return []; if (o.ForLayerSet) return mn(o.ForLayerSet, d+1); if (o.ForProfileSet) return mn(o.ForProfileSet, d+1);
    if (o.MaterialLayers) return [].concat(o.MaterialLayers).flatMap(x => mn(x?.Material, d+1)); if (o.MaterialProfiles) return [].concat(o.MaterialProfiles).flatMap(x => mn(x?.Material, d+1));
    if (o.MaterialConstituents) return [].concat(o.MaterialConstituents).flatMap(x => mn(x?.Material, d+1)); if (o.Materials) return [].concat(o.Materials).flatMap(x => mn(x, d+1)); const n = val(o.Name); return n ? [n] : []; };
  /* read each relation flat and only its material deep: flattening the relation also flattened every related element (seconds on big models) */
  const deep = ref => { try { return ref?.value != null ? ifc.GetLine(M, ref.value, true) : null; } catch { return null; } };
  for (const rid of ids(WebIFC.IFCRELASSOCIATESMATERIAL)) { let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } r.RelatingMaterial = deep(r.RelatingMaterial); const nm = [...new Set(mn(r.RelatingMaterial))].join(' / '); if (!nm) continue; for (const o of [].concat(r.RelatedObjects || [])) { if (step()) yield; const oid = o?.expressID ?? o?.value; if (oid == null) continue; matOf.set(oid, nm); matRel.set(oid, r.RelatingMaterial); const e = idx.get(oid); if (e) e.Material = nm; } }
  for (const rid of ids(WebIFC.IFCRELDEFINESBYTYPE)) { if (step()) yield; let r, t; try { r = ifc.GetLine(M, rid, false); t = ifc.GetLine(M, r.RelatingType.value, false); } catch { continue; } const tp = {}, tc = ifcClass(L, r.RelatingType.value), c4 = /Type$/.test(tc) ? tc.slice(0, -4) : ''; for (const ps of [].concat(t.HasPropertySets || [])) { const kv = ps && readPset(ps.value); if (kv) Object.assign(tp, kv); } for (const o of [].concat(r.RelatedObjects || [])) { const e = idx.get(o.value); if (e) { e.Type = val(t.Name); e.typeId = r.RelatingType.value; if (c4 && R3GEN2X3[e.Class] && c4 !== e.Class) e.props['Class (IFC4)'] = c4; /* IFC2x3 generic class (IfcFlowSegment) → the IFC4 class its type names (IfcPipeSegment) */ if (!e.Material && matOf.get(r.RelatingType.value)) e.Material = matOf.get(r.RelatingType.value); for (const k in tp) if (!(k in e.props)) e.props[k] = tp[k]; } } }
  for (const rid of ids(WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const sn = val(lineOf(L, r.RelatingStructure?.value).Name); for (const o of [].concat(r.RelatedElements || [])) { const e = idx.get(o.value); if (e) e.Storey = sn; } }
  const clsRef = L.clsRef = new Map();
  for (const rid of ids(WebIFC.IFCRELASSOCIATESCLASSIFICATION)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const c = deep(r.RelatingClassification); if (!c) continue;
    const src = val(c.ReferencedSource?.Name), t = [val(c.Identification) || val(c.ItemReference), val(c.Name)].filter(x => x !== '').join(' ') + (src ? ' (' + src + ')' : '') || val(c.Edition);
    if (t) for (const o of [].concat(r.RelatedObjects || [])) { const oid = o?.expressID ?? o?.value; if (oid != null) clsRef.set(oid, [...(clsRef.get(oid) || []), t]); } }
  L.idx = idx; L.ixRun = null; cpPatch(L);   /* properties added in the app (model/custom-props.js) */
}

/* after a model loads (and nothing else is loading), index it in slices of a few ms while the page is idle */
let ixOn = false;

const ixLater = f => window.requestIdleCallback ? requestIdleCallback(f, {timeout:200}) : setTimeout(f, 16);

function ixBackground() {
  if (ixOn) return; ixOn = true;
  const next = () => {
    if (typeof busy !== 'undefined' && busy) return setTimeout(next, 500); /* a model is loading: wait */
    const L = views.find(v => v.role === 'view' && !v.idx); if (!L) { ixOn = false; return; }
    const run = L.ixRun ||= ixSteps(L);
    ixLater(dl => {
      if (!views.includes(L)) { L.ixRun = null; return next(); } /* unloaded (version switch, closed, trashed) while waiting: its IFC is gone */
      const end = performance.now() + Math.max(4, Math.min(12, dl?.timeRemaining?.() ?? 12));
      try { while (!L.idx && performance.now() < end) if (run.next().done) break; }
      catch (err) { console.warn('index', err); L.ixRun = null; ixOn = false; return; }
      if (L.idx && views.includes(L) && !$('p-find').hidden) renderFind();
      next();
    });
  };
  next();
}

const fieldVal = (e, f) => ATTRS.includes(f) ? e[f] : e.props[f];

const num = v => (typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && !isNaN(+v)) ? +v : null);

function test(e, c) {
  const v = fieldVal(e, c.f), has = v !== undefined && v !== '' && v !== null;
  if (c.op === 'exists') return has; if (c.op === 'missing') return !has; if (!has) return c.op === '≠' || c.op === 'not contains';
  const a = num(v), b = num(c.v), sv = String(v).toLowerCase(), sc = String(c.v ?? '').toLowerCase();
  switch (c.op) {
    case '=': return a != null && b != null ? Math.abs(a - b) < 1e-6 : sv === sc;
    case '≠': return a != null && b != null ? Math.abs(a - b) >= 1e-6 : sv !== sc;
    case 'contains': return sv.includes(sc); case 'not contains': return !sv.includes(sc);
    case 'starts with': return sv.startsWith(sc);
    case '>': return a != null && b != null && a > b; case '<': return a != null && b != null && a < b;
    case '≥': return a != null && b != null && a >= b; case '≤': return a != null && b != null && a <= b;
  } return false;
}

let find, findRes, sets;

function wire_search_find() {
  find = store.get('find', {conds:[{f:'Class', op:'=', v:''}], match:'all', scope:'view'});
  findRes = null;
  sets = [];
  setInterval(() => { if (views.some(v => v.role === 'view' && !v.idx)) ixBackground(); }, 1000);
  $('p-find').addEventListener('input', e => {
    const t = e.target, row = t.closest('.cond');
    if (row) { const c = find.conds[+row.dataset.i]; c[t.dataset.c] = t.value; store.set('find', find); if (t.dataset.c !== 'v') { const keep = document.activeElement === t; if (t.dataset.c === 'op' || e.inputType === 'insertReplacementText' || !e.inputType) { renderFind(); } } }
    if (t.id === 'fmatch') { find.match = t.value; store.set('find', find); } if (t.id === 'fscope') { find.scope = t.value; store.set('find', find); }
  });
  $('p-find').addEventListener('change', e => { if (e.target.dataset.c === 'f' || e.target.dataset.c === 'op') renderFind(); });
  $('p-find').addEventListener('click', async e => {
    const t = e.target, sr = t.closest('.setrow'), st = sr && sets.find(x => x.id === sr.dataset.set);
    if (t.id === 'fadd') { find.conds.push({f:'', op:'=', v:''}); renderFind(); }
    else if (t.dataset.crm != null) { find.conds.splice(+t.dataset.crm, 1); if (!find.conds.length) find.conds.push({f:'', op:'=', v:''}); store.set('find', find); renderFind(); }
    else if (t.id === 'fgo') runFind(find); else if (t.id === 'fgoadd') runFind(find, 'add');
    else if (t.id === 'ftable' || t.id === 'r3stable') { e.preventDefault(); searchTable(findRes || []); }
    else if (t.id === 'fcolour') { e.preventDefault(); if (lkFromSearch()) zShow('colours'); }
    else if (t.id === 'fiso') { e.preventDefault(); $('iso').click(); } else if (t.id === 'fhide') { e.preventDefault(); $('hide').click(); }
    else if (t.id === 'savesearch' || t.id === 'savesel') {
      if (!ensureDb()) return; const name = $('setname').value.trim(); if (!name) { $('setname').focus(); return toast('Name the set first'); }
      const project = active?.doc.project || UNSORTED, id = uid('s-');
      try {
        if (t.id === 'savesearch') await db.doc('sets/' + id).set({name, project, kind:'search', match:find.match, scope:find.scope === 'sel' ? 'view' : find.scope, conds:find.conds.filter(c => c.f), createdAt:nowISO(), updatedAt:nowISO()});
        else { if (!sel.size) return toast('Select items first'); await db.doc('sets/' + id).set({name, project, kind:'selection', items:selItems(sel), createdAt:nowISO(), updatedAt:nowISO()}); }
        toast('Set saved');
      } catch (err) { toast('Could not save: ' + err.message); }
    }
    else if (st && t.closest('[data-srun]')) {
      if (st.kind === 'search') runFind({conds:st.conds || [], match:st.match || 'all', scope:st.scope || 'view'}, e.ctrlKey || e.metaKey ? 'add' : 'replace');
      else { const out = []; for (const [mid, gs] of Object.entries(st.items || {})) { const L = views.find(v => v.doc.id === mid && v.role === 'view'); if (!L) continue; const G = guidMap(L); for (const g of gs) { const h = G.get(g); if (h) out.push(h.key); } } setSel(out, e.ctrlKey || e.metaKey ? 'add' : 'replace'); if (out.length) fitSel(); toast(out.length ? out.length + ' items selected' : 'None of these items are in the current view'); }
    }
    else if (st && t.closest('[data-sload]')) { find = {conds:JSON.parse(JSON.stringify(st.conds || [])), match:st.match || 'all', scope:st.scope || 'view'}; store.set('find', find); renderFind(); }
    else if (st && t.closest('[data-sdel]')) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Sure?'; return; } try { await db.doc('sets/' + st.id).delete(); } catch (err) { toast(err.message); } }
  });
}

const scopeModels = sc => views.filter(v => v.role === 'view' && v.visible && true);

function runFind(q = find, how = 'replace') {
  const conds = q.conds.filter(c => c.f && (c.op === 'exists' || c.op === 'missing' || String(c.v ?? '') !== ''));
  if (!conds.length) return toast('Add at least one condition with a value');
  const out = []; const selOnly = q.scope === 'sel' ? new Set(sel) : null;
  for (const L of scopeModels(q.scope)) { const idx = buildIndex(L); for (const [id, e] of idx) { const k = keyOf(L, id); if (selOnly && !selOnly.has(k)) continue; if (!L.meshes.get(id)?.visible && q.scope !== 'all') continue; const ok = q.match === 'any' ? conds.some(c => test(e, c)) : conds.every(c => test(e, c)); if (ok) out.push(k); } }
  findRes = out; setSel(out, how); if (out.length) fitSel(); toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' found'); if (!$('p-find').hidden) renderFind();
  return out;
}

function fieldList() {
  const f = new Set(ATTRS), vals = {};
  for (const L of scopeModels('view')) { if (!L.idx) continue; for (const e of L.idx.values()) for (const k in e.props) f.add(k); }
  return [...f];
}

function valuesFor(f) {
  const s = new Set(); for (const L of scopeModels('view')) { if (!L.idx) continue; for (const e of L.idx.values()) { const v = fieldVal(e, f); if (v !== '' && v != null) s.add(String(v)); if (s.size > 300) break; } } return [...s].sort();
}

/* search results as a table (ui/table.js): the usual attributes, the properties the search used, any property added */
function searchTable(keys) {
  if (!keys.length) return toast('Nothing found to show');
  const used = [...(find.conds || []), ...(R3.ss.last?.groups || []).flat()].map(c => c.f).filter(f => f && !ATTRS.includes(f) && fieldList().includes(f));
  const col = f => ({k:f, t:ATTRS.includes(f) ? f : r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f), get:r => { const v = fieldVal(r.e, f); return typeof v === 'number' ? v : v ?? ''; }});
  const rows = keys.map(k => { const {L, id} = parseKey(k); return L ? {key:k, e:buildIndex(L).get(id) || {props:{}}} : null; }).filter(Boolean);
  tableOpen({id:'search', title:'Search results', file:'Search_' + (projOf() || 'results'), rows,
    cols:[...['Name', 'Class', 'Type', 'Material', 'Storey', 'Model', 'GlobalId'].map(col), ...[...new Set(used)].map(col)],
    colFor:n => fieldList().includes(n) ? col(n) : null, more:() => fieldList().filter(f => !ATTRS.includes(f)),
    onRow:r => { const m = meshByKey.get(r.key); setSel([r.key]); if (m?.userData.wb) fitBox(m.userData.wb.clone()); }});
}

/* "find similar" from the properties panel */
function findSimilar(f, v, add) {
  const c = {f, op:'=', v:String(v)};
  if (add) find.conds.push(c); else find = {conds:[c], match:'all', scope:find.scope === 'sel' ? 'view' : find.scope};
  store.set('find', find); views.filter(L => L.role === 'view' && !L.idx).forEach(buildIndex); runFind(find);
  if (typeof zoneOf === 'function' && zoneOf('search') && zoneOf('search') !== zoneOf('props')) tab('find');
}

/* sets list moves out of the Search tab */
function setsHtml() {
  return '<p class="mute" style="margin-top:10px">Saved sets are in the <a href="#" data-gosets>Sets</a> tab.</p>';
}

function renderFind() {
  const p = $('p-find');
  if (!p.hidden) {
    const vs = views.filter(v => v.role === 'view');
    const unindexed = vs.filter(L => !L.idx);
    if (!vs.length) p.innerHTML = '<p class="mute">Open a model to search it.</p>' + setsHtml();
    else if (unindexed.length) { p.innerHTML = '<p class="mute">Indexing properties…</p>'; setTimeout(() => { unindexed.forEach(buildIndex); renderFind(); }, 20); }
    else {
      const fields = fieldList(), ops = ['=','≠','contains','not contains','starts with','>','<','≥','≤','exists','missing'];
      p.innerHTML = '<h3>Find items</h3><div class="row"><select id="fmatch" style="flex:0 1 auto;width:auto"><option value="all"' + (find.match === 'all' ? ' selected' : '') + '>Match all</option><option value="any"' + (find.match === 'any' ? ' selected' : '') + '>Match any</option></select><select id="fscope" style="flex:1 1 140px"><option value="view"' + (find.scope === 'view' ? ' selected' : '') + '>Visible models</option><option value="sel"' + (find.scope === 'sel' ? ' selected' : '') + '>Within selection</option><option value="all"' + (find.scope === 'all' ? ' selected' : '') + '>Include hidden items</option></select></div>' +
        '<datalist id="fflds">' + fields.map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>' +
        find.conds.map((c,i) => '<div class="cond" data-i="' + i + '"><input list="fflds" data-c="f" value="' + esc(c.f) + '" placeholder="Property (e.g. Pset_WallCommon.FireRating)" aria-label="Property"><select data-c="op" aria-label="Operator">' + ops.map(o => '<option' + (o === c.op ? ' selected' : '') + '>' + o + '</option>').join('') + '</select><input list="fv' + i + '" data-c="v" value="' + esc(c.v ?? '') + '" placeholder="Value" aria-label="Value"' + (c.op === 'exists' || c.op === 'missing' ? ' disabled' : '') + '><datalist id="fv' + i + '">' + valuesFor(c.f).slice(0,200).map(v => '<option value="' + esc(v) + '">').join('') + '</datalist><button class="ic" data-crm="' + i + '" aria-label="Remove condition">✕</button></div>').join('') +
        '<div class="row"><button id="fadd">＋ Condition</button><button id="fgo" class="on">Find</button><button id="fgoadd" title="Add results to the current selection">Find + add</button></div>' +
        (findRes ? '<p class="mute">' + findRes.length + ' found · <a href="#" id="fiso">Isolate</a> · <a href="#" id="fhide">Hide</a> · <a href="#" id="ftable" title="See the results in a table: sort, pick columns, save as CSV or Excel">Table</a> · <a href="#" id="fcolour" title="Add these conditions as a colour rule (Colours tab), starting a new profile if none is being edited">Colour by this</a></p>' : '') +
        '<div class="row"><input id="setname" placeholder="Set name" style="flex:1 1 140px"><button id="savesearch" title="Re-runs the conditions each time — picks up new versions">Save search set</button><button id="savesel"' + (sel.size ? '' : ' disabled') + ' title="Stores the selected items by GUID">Save selection set</button></div>' + setsHtml();
    }
  }
  renderSetsPanel(); if (lookUses('Set')) scheduleLooks();
  /* smart search on top */
  if (p.hidden || p.querySelector('#r3sq') || !p.querySelector('#fgo')) return;
  const r = R3.ss.last; let out = '';
  if (r) out = (r.none ? '<p class="r3warn">I could not turn that into a search. Try words like “fire-rated doors on level 2”, “external walls wider than 300”, or a quoted name.</p>'
    : '<div class="r3chips">' + r.chips.map(c => '<span>' + esc(c) + '</span>').join('') + '</div><p class="mute" style="margin:2px 0">' + r.n + ' found' + (r.custom ? ' (custom parser)' : '') + '</p>') +
    (r.ignored?.length ? '<p class="mute" style="margin:2px 0">Not used: ' + esc(r.ignored.join(', ')) + '</p>' : '') +
    (r.n ? '<button id="r3stable" title="See the results in a table: sort, pick columns, save as CSV or Excel">Table</button>' : '') + (r3SmartAsConds(r) ? '<button id="r3sconds" title="Copy these into the conditions below, to edit or save as a search set">Use as conditions</button>' : '');
  p.insertAdjacentHTML('afterbegin', '<h3>Smart search</h3><div class="row"><input id="r3sq" placeholder="e.g. fire-rated doors on level 2" value="' + esc(R3.ss.text) + '" style="flex:1 1 200px"><button id="r3sgo" class="on">Search</button></div>' + r3ChipsHtml() + '<div id="r3sout">' + out + '</div>');
}

