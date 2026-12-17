'use strict';
/* model/properties.js: Properties panel, property filter, IFC property sets */

/* ================= properties ================= */
const kv = (rows, pfx) => '<table class="kv">' + rows.map(([k,v,f]) => { const fld = f || (pfx ? pfx + '.' + k : null); return '<tr><td>' + esc(k) + '</td><td>' + esc(v) + (fld && v !== '' && v != null ? '<button class="sim" data-f="' + esc(fld) + '" data-v="' + esc(v) + '" title="Find items with the same value (Ctrl+click adds this as another condition). Right-click the row for more.">≈</button>' : '') + '</td></tr>'; }).join('') + '</table>';

function pset(s) {
  const rows = propRows(s.HasProperties || s.Quantities || []);
  return '<h3>' + esc(val(s.Name) || 'Property set') + '</h3>' + (rows.length ? kv(rows, val(s.Name) || 'Properties') : '<p class="mute">Empty</p>');
}

const selBtns = () => '<div class="row" style="margin:6px 0 8px"><button data-a="fitsel">Zoom</button><button data-a="hide">Hide</button><button data-a="iso">Isolate</button><button data-a="cmt">Comment</button><button data-cpadd title="Add a property of your own to the selected items (kept in the library, not in the IFC file)">＋ Property</button><button data-ptab title="The selected items as a table, one row each, with their properties as columns">Table</button></div>';

let propsToken = 0, composing = false;

function wire_model_properties() {
  $('p-props').addEventListener('click', e => {
    const sm = e.target.closest('.sim'); if (sm) return findSimilar(sm.dataset.f, sm.dataset.v, e.ctrlKey || e.metaKey);
    const a = e.target.closest('[data-a]')?.dataset.a; if (a && !composing) return $(a).click();
    const one = e.target.closest("[data-one]"); if (one) { e.preventDefault(); setSel([one.dataset.one]); fitSel(); }
    if (e.target.closest('[data-ptab]')) return selTable([...sel]);
    const po = e.target.closest('[data-pc2off]'); if (po) { e.preventDefault(); PC2.off = po.dataset.pc2off === '1'; return renderProps(); }
    const pc = e.target.closest('[data-pc2]')?.dataset.pc2; if (pc) { e.preventDefault(); return pc === 'copy' ? copyText(pc2Aoa().map(r => r.map(v => String(v ?? '').replace(/[\t\n]/g, ' ')).join('\t')).join('\n'), 'Table copied') : pc === 'table' ? tableAoa('pcompare', 'Compare two items', pc2Aoa(), 'Compare_items') : (PC2.diff = !PC2.diff, renderProps()); }
  });
}

function propFilter() {
  const q = ($('propq')?.value || '').trim().toLowerCase(), p = $('p-props'); let n = 0, all = 0;
  for (const tr of p.querySelectorAll('table.kv tr')) { if (tr.querySelector('th')) continue; all++; const on = !q || tr.textContent.toLowerCase().includes(q); tr.hidden = !on; if (on) n++; }
  for (const t of p.querySelectorAll('table.kv')) { const any = !q || [...t.rows].some(r => !r.hidden && !r.querySelector('th')); t.hidden = !any; let h = t.previousElementSibling; if (h?.tagName === 'H3') h.hidden = !any && !(h.textContent.toLowerCase().includes(q)); }
  if (q) for (const h of p.querySelectorAll('h3')) if (h.textContent.toLowerCase().includes(q)) { h.hidden = false; let t = h.nextElementSibling; if (t?.matches('table.kv')) { t.hidden = false; for (const r of t.rows) r.hidden = false; } }
  $('propqn').textContent = q ? n + ' of ' + all : '';
}

function wire_model_properties_3() {
  $('propq').addEventListener('input', propFilter);
  $('propq').addEventListener('keydown', e => { if (e.key === 'Escape' && $('propq').value) { $('propq').value = ''; propFilter(); e.stopPropagation(); } });
  new MutationObserver(() => propFilter()).observe($('p-props'), {childList: true});
  pctx = popNew('propctx');
}

let pctx;

let pctxC = null;

function pctxShow(x, y) { popAt(pctx, x, y); }

function pctxMain() {
  const c = pctxC, ss = sets.filter(s => s.kind === 'search');
  pctx.innerHTML = '<div class="pophd"><b>' + esc(c.f) + '</b><span class="mute">= ' + esc(c.v) + '</span></div>' +
    '<button data-pc="sel">Select same value</button><button data-pc="seladd">Add same value to selection</button><button data-pc="selin"' + (sel.size > 1 ? '' : ' disabled') + '>Keep only same value in selection</button>' +
    '<button data-pc="iso">Isolate same value</button><button data-pc="hide">Hide same value</button><hr>' +
    '<button data-pc="newset">Create search set…</button><button data-pc="addset"' + (ss.length ? '' : ' disabled title="No search sets yet"') + '>Add to existing search set ›</button><button data-pc="cond">Add as condition to Search</button><hr>' +
    '<button data-pc="cpv">Copy value</button><button data-pc="cpn">Copy property name</button><button data-pc="cpb">Copy name and value</button>';
}

function wire_model_properties_4() {
  $('p-props').addEventListener('contextmenu', e => {
    const sm = e.target.closest('tr')?.querySelector('.sim'); if (!sm) return;
    e.preventDefault(); pctxC = {f: sm.dataset.f, v: sm.dataset.v}; pctxMain(); pctxShow(e.clientX, e.clientY);
  });
  pctx.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const a = b.dataset.pc;
    if (a === 'sel' || a === 'seladd') { const out = pcMatch(); setSel(out, a === 'seladd' ? 'add' : 'replace'); if (out.length) fitSel(); toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' with ' + pctxC.f + ' = ' + pctxC.v); }
    else if (a === 'selin') { const m = new Set(pcMatch()), out = [...sel].filter(k => m.has(k)); setSel(out); toast(out.length + ' kept'); }
    else if (a === 'iso' || a === 'hide') { const out = pcMatch(); if (!out.length) return toast('Nothing found'); setSel(out); $(a === 'iso' ? 'iso' : 'hide').click(); }
    else if (a === 'cond') { find.conds = find.conds.filter(c => c.f || c.v); find.conds.push(pcCond()); store.set('find', find); tab('find'); }
    else if (a === 'cpv') copyText(String(pctxC.v), 'Value copied');
    else if (a === 'cpn') copyText(pctxC.f, 'Property name copied');
    else if (a === 'cpb') copyText(pctxC.f + ' = ' + pctxC.v, 'Copied');
    else if (a === 'newset') { pctx.innerHTML = '<div class="pophd"><b>New search set</b><span class="mute">' + esc(pctxC.f) + ' = ' + esc(pctxC.v) + '</span></div><input id="pcname" placeholder="Set name" value="' + esc(String(pctxC.v).slice(0, 60)) + '"><div class="row"><button data-pc="newok" class="on">Save</button><button data-pc="back">Back</button></div>'; $('pcname').select(); return; }
    else if (a === 'newok') { const n = $('pcname').value.trim(); if (!n) return $('pcname').focus(); await pcSaveSet(null, n); }
    else if (a === 'addset') { pctx.innerHTML = '<div class="pophd"><b>Add to search set</b><span class="mute">' + esc(pctxC.f) + ' = ' + esc(pctxC.v) + '</span></div><div class="popl">' + sets.filter(s => s.kind === 'search').map(s => '<button data-pc="toset" data-sid="' + esc(s.id) + '">⌕ ' + esc(s.name) + '<span class="mute"> · ' + esc(s.project || '') + '</span></button>').join('') + '</div><button data-pc="back">‹ Back</button>'; return; }
    else if (a === 'toset') await pcSaveSet(b.dataset.sid);
    else if (a === 'back') { pctxMain(); return; }
    popClose(pctx);
  });
}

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

/* ---------- names and properties: STEP text escapes decoded, every property kind shown, fuller fallbacks for unnamed items ---------- */
function decStep(s) {
  return s.replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, h) => String.fromCharCode(...h.match(/.{4}/g).map(x => parseInt(x, 16))))
    .replace(/\\X4\\((?:[0-9A-F]{8})+)\\X0\\/gi, (_, h) => String.fromCodePoint(...h.match(/.{8}/g).map(x => parseInt(x, 16))))
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128)).replace(/\\P[A-I]\\/g, '').replace(/\\\\/g, '\\');
}

const numFmt = v => typeof v === 'number' ? +v.toFixed(6) : v;

const isRef = v => v && typeof v === 'object' && !Array.isArray(v) && (v.type === 5 || v.expressID != null);

/* one property (single, enumerated, list, bounded, table, reference value, or a quantity) as text */
function propText(q) {
  if (!q || typeof q !== 'object') return '';
  const one = k => numFmt(val(q[k])), list = k => [].concat(q[k] || []).map(x => numFmt(val(x))).filter(x => x !== '').join(', ');
  for (const k of ['NominalValue', 'LengthValue', 'AreaValue', 'VolumeValue', 'CountValue', 'WeightValue', 'TimeValue']) { const v = one(k); if (v !== '') return v; }
  if (q.EnumerationValues) return list('EnumerationValues');
  if (q.ListValues) return list('ListValues');
  if (q.UpperBoundValue || q.LowerBoundValue || q.SetPointValue) { const lo = one('LowerBoundValue'), hi = one('UpperBoundValue'), sp = one('SetPointValue'); return [lo !== '' || hi !== '' ? lo + ' – ' + hi : '', sp !== '' ? 'set point ' + sp : ''].filter(Boolean).join(', '); }
  if (q.DefiningValues) { const a = [].concat(q.DefiningValues || []), b = [].concat(q.DefinedValues || []); return a.map((x, i) => numFmt(val(x)) + ' → ' + numFmt(val(b[i]))).join('; '); }
  if (q.PropertyReference) { const r = q.PropertyReference; return isRef(r) && !r.type ? '' : val(r.Name) || val(r.Description) || (r.type ? prettyClass(r.type) : ''); }
  return '';
}

/* rows for a property set or quantity set; complex properties and complex quantities open into "Parent › Child" rows */
function propRows(items, pfx = '', d = 0) {
  const rows = [];
  for (const q of [].concat(items || [])) { if (!q || typeof q !== 'object') continue; const n = pfx + val(q.Name);
    const kids = q.HasProperties || q.HasQuantities;
    if (kids && d < 4) rows.push(...propRows(kids, n + ' › ', d + 1)); else rows.push([n, propText(q)]); }
  return rows;
}

/* every plain direct attribute of an entity (LongName, Elevation, OverallHeight, ElementType…), skipping links to other entities */
function attrRows(line, skip = []) {
  const out = [], no = new Set(['expressID', 'type', 'OwnerHistory', 'ObjectPlacement', 'Representation', 'RepresentationMaps', 'HasPropertySets', 'HasProperties', ...skip]);
  for (const [k, v] of Object.entries(line || {})) { if (no.has(k) || v == null || isRef(v)) continue;
    const t = Array.isArray(v) ? (v.some(isRef) ? '' : v.map(x => numFmt(val(x))).join(', ')) : numFmt(val(v)); if (t !== '' && t != null) out.push([k.replace(/([a-z])([A-Z])/g, '$1 $2'), t]); }
  return out;
}

/* material of an element, or of its type: layers with thickness, profiles, constituents, lists */
function matRows(L, id, ix) {
  const rel = L.matRel?.get(id) ?? (ix?.typeId != null ? L.matRel?.get(ix.typeId) : null); if (!rel) return ix?.Material ? [['Material', ix.Material]] : [];
  const rows = [], walk = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 6) return;
    if (o.ForLayerSet) return walk(o.ForLayerSet, d + 1); if (o.ForProfileSet) return walk(o.ForProfileSet, d + 1);
    if (o.MaterialLayers) { if (val(o.LayerSetName)) rows.push(['Layer set', val(o.LayerSetName)]); [].concat(o.MaterialLayers).forEach((x, i) => rows.push(['Layer ' + (i + 1), [val(x?.Material?.Name) || val(x?.Name) || '(no material)', val(x?.LayerThickness) !== '' ? numFmt(val(x.LayerThickness)) : '', val(x?.IsVentilated) === true || val(x?.IsVentilated) === 'T' ? 'ventilated' : ''].filter(v => v !== '').join(' · ')])); return; }
    if (o.MaterialProfiles) { [].concat(o.MaterialProfiles).forEach((x, i) => rows.push(['Profile ' + (i + 1), [val(x?.Material?.Name) || '(no material)', val(x?.Name), val(x?.Profile?.ProfileName)].filter(v => v !== '').join(' · ')])); return; }
    if (o.MaterialConstituents) { [].concat(o.MaterialConstituents).forEach(x => rows.push([val(x?.Name) || 'Constituent', [val(x?.Material?.Name), val(x?.Category), val(x?.Fraction) !== '' ? numFmt(val(x.Fraction)) : ''].filter(v => v !== '').join(' · ')])); return; }
    if (o.Materials) { [].concat(o.Materials).forEach((x, i) => rows.push(['Material ' + (i + 1), val(x?.Name)])); return; }
    if (val(o.Name) !== '') rows.push(['Material', val(o.Name)]); if (val(o.Category) !== '') rows.push(['Category', val(o.Category)]); };
  walk(rel); return rows.length ? rows : ix?.Material ? [['Material', ix.Material]] : [];
}

/* a tree item's label: its Name, else LongName, its type's name, ObjectType or Tag, else the class with its number */
function treeLabel(L, n) {
  const l = lineOf(L, n.expressID) || {}, ok = v => { v = String(v ?? '').trim(); return /[A-Za-z0-9\u00C0-\uFFFF]/.test(v) ? v : ''; }, nm = ok(val(l.Name)), cls = prettyClass(n.type); if (nm !== '') return nm;
  let ix = null; try { ix = buildIndex(L).get(n.expressID); } catch {}
  return ok(val(l.LongName)) || ok(ix?.Type) || ok(val(l.ObjectType)) || (ok(val(l.Tag)) ? prettyClass(cls) + ' ' + val(l.Tag) : '') || prettyClass(cls) + ' #' + n.expressID;
}

/* Properties with several items selected: the values they share, "varies" where they differ (the item list is in the Selection tab) */
function wire_model_properties_6() {
  $('r3pmode')?.addEventListener('change', e => { R3.pv.mode = e.target.value; r3Put('propmode', R3.pv.mode); renderProps(); });
}

async function renderProps() {
  renderSelPanel(); zBadges();
  const p = $('p-props'), tok = ++propsToken;
  if (composing) return;
  if (!views.length) { p.innerHTML = '<p class="mute">Open a model to inspect elements.</p>'; return; }
  if (!sel.size) { p.innerHTML = '<p class="mute">Click an element to see its properties. Ctrl+click adds, Shift+click removes, drag a box to select many (left→right window, right→left crossing).</p>'; return; }
  if (sel.size === 2 && !PC2.off) { /* two items: side by side */
    const [ka, kb] = [...sel], A = parseKey(ka), B = parseKey(kb);
    if (A.L && B.L) { p.innerHTML = '<p class="mute">Loading properties…</p>'; try { const h = await pc2Html(A, B); if (tok === propsToken) { p.innerHTML = h; propFilter(); } return; } catch (err) { console.warn('compare two', err); if (tok !== propsToken) return; } }
  }
  if (sel.size > 1) { /* what the selected items share */
    const unread = views.filter(L => !L.idx && [...sel].some(k => k.startsWith(L.k + ':'))); /* the first time, reading every property takes a few seconds: say so first */
    if (unread.length) { p.innerHTML = '<h3>' + sel.size + ' items selected</h3><p class="mute">Reading the properties of ' + esc(unread.map(labelOf).join(', ')) + '…</p>'; setTimeout(() => { if (tok !== propsToken) return; unread.forEach(L => { try { buildIndex(L); } catch {} }); if (tok === propsToken) renderProps(); }, 30); return; }
    const keys = [...sel].slice(0, 4000), by = {}, F = new Map(); let n = 0;
    for (const k of keys) { const {L, id} = parseKey(k); if (!L) continue; let e = null; try { e = buildIndex(L).get(id); } catch {} if (!e) continue; n++;
      const c = e.Class || '?'; by[c] = (by[c] || 0) + 1;
      const row = {}; for (const a of ATTRS) if (a !== 'GlobalId') row[a] = e[a]; Object.assign(row, e.props);
      if (n === 1) for (const [f2, v] of Object.entries(row)) F.set(f2, {v, same:true, cnt:1});
      else { for (const [f2, o] of F) { const v = row[f2]; if (v === undefined) { o.same = false; continue; } o.cnt++; if (o.same && String(v) !== String(o.v)) o.same = false; } for (const f2 of Object.keys(row)) if (!F.has(f2)) F.set(f2, {v:row[f2], same:false, cnt:1}); } }
    const attrs = [], groups = new Map();
    for (const [f2, o] of F) { if (o.v === '' || o.v == null) { if (o.same) continue; } const r = o.same && o.cnt === n ? [f2.includes('.') ? f2.slice(f2.indexOf('.') + 1) : f2, o.v, f2] : [f2.includes('.') ? f2.slice(f2.indexOf('.') + 1) : f2, '‹varies›', null];
      if (ATTRS.includes(f2)) attrs.push(r); else { const g = f2.slice(0, f2.indexOf('.')) || 'Properties'; (groups.get(g) || groups.set(g, []).get(g)).push(r); } }
    let h = '<h3>' + sel.size + ' items selected</h3>' + selBtns() + '<p class="mute" style="margin:0 0 6px">Values they all share; ‹varies› where they differ. The list of items is in the <a href="#" data-gosel>Selection</a> tab.' + (sel.size === 2 ? ' <a href="#" data-pc2off="0">Side by side</a>' : '') + (sel.size > keys.length ? ' Based on the first ' + keys.length + '.' : '') + '</p>' +
      kv(Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, m]) => [prettyClass(c), m])) + '<h3>Common</h3>' + kv(attrs);
    for (const [g, rows] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) h += '<h3>' + esc(g) + '</h3>' + kv(rows);
    if (tok === propsToken) { p.innerHTML = h; if (typeof propFilter === 'function') propFilter(); }
    return;
  }
  const {L, id} = parseKey([...sel][0]); if (!L) return;
  p.innerHTML = '<p class="mute">Loading properties…</p>';
  if (R3.pv.mode === 'clear') { /* clearer grouped view; falls back to the plain IFC list below if it fails */
    try { const h = await r3ClearProps(L, id); if (tok === propsToken) { p.innerHTML = h; propFilter(); cmpMarkProps(p); } return; }
    catch (err) { console.warn('properties', err); if (tok !== propsToken) return; }
  }
  try {
    const line = lineOf(L, id), attrs = [['Model', labelOf(L) + (L.role === 'base' ? ' (removed in V' + compare?.head.n + ')' : ''), L.role === 'view' ? 'Model' : null], ['Class', prettyClass(ifcClass(L, id)), 'Class'], ['Express ID', id, null]];
    for (const k of ['Name','GlobalId','Description','ObjectType','Tag','PredefinedType']) { const v = val(line[k]); if (v !== '') attrs.push([k, v, k]); }
    for (const [k, v] of attrRows(line, ['Name','GlobalId','Description','ObjectType','Tag','PredefinedType'])) attrs.push([k, v]);
    let ix = null; try { ix = buildIndex(L).get(id); } catch {}
    if (ix?.Storey) attrs.push(['Storey', ix.Storey, 'Storey']); attrs.push(...locRows(L, id)); if (ix?.Type) attrs.push(['Type', ix.Type, 'Type']);
    const mats = matRows(L, id, ix), cref = [...(L.clsRef?.get(id) || []), ...(ix?.typeId ? L.clsRef?.get(ix.typeId) || [] : [])];
    const key = keyOf(L, id);
    if (compare && L === compare.head) attrs.push(['Compare', compare.add.has(key) ? 'Added in V' + L.n : compare.mod.has(key) ? 'Changed since V' + compare.base.n : 'Unchanged']);
    let h = '<h3>' + esc(val(line.Name) || ifcClass(L, id)) + '</h3>' + selBtns() + kv(attrs);
    const sets = await ifc.properties.getPropertySets(L.modelID, id, true);
    let types = []; try { types = await ifc.properties.getTypeProperties(L.modelID, id, true); } catch {}
    const cps = cpRows(L, id); if (cps.length) h += '<h3>Custom (added in the app)</h3><table class="kv">' + cps.map(r => '<tr><td>' + esc(r.label) + '</td><td>' + esc(r.v) + ' <button class="ic" data-cprm="' + esc(r.cp) + '" title="Remove">✕</button></td></tr>').join('') + '</table>';
    for (const s of sets) h += pset(s);
    if (mats.length) h += '<h3>Material</h3>' + kv(mats);
    if (cref.length) h += '<h3>Classification</h3>' + kv([...new Set(cref)].map((c, i) => [i ? '' : 'Reference', c]));
    for (const t of types) { h += '<h3>Type: ' + esc(val(t.Name) || prettyClass(t.type)) + '</h3>'; const ta = attrRows(t, ['GlobalId']); if (ta.length) h += kv([['Class', prettyClass(t.type)], ...ta]); for (const s of (t.HasPropertySets || [])) h += pset(s); }
    if (!sets.length && !types.length) h += '<p class="mute">No property sets on this element.</p>';
    if (typeof relHtml === 'function') h += relHtml(L, id);
    if (tok === propsToken) p.innerHTML = h;
  } catch (err) { if (tok === propsToken) p.innerHTML = '<p class="mute">Could not read properties: ' + esc(err.message) + '</p>'; }
  /* compare: what changed on this item */
  if (!compare || sel.size !== 1 || composing || tok !== propsToken) return; /* a newer render owns the panel */
  cmpMarkProps(p);
}

/* two selected items side by side: every property of either, units kept with the values, differences marked */
const PC2 = {diff:false, off:false, aoa:null};
const pc2Aoa = () => PC2.aoa || [['Property', 'A', 'B']];

async function pc2Html(A, B) {
  const [ra, rb] = await Promise.all([r3RowsOf(A.L, A.id), r3RowsOf(B.L, B.id)]);
  const ord = [], M = new Map();
  const put = (r, i) => { if (r.g === 'Pinned') return; const k = r.g + '\u0000' + (r.f || r.label); let o = M.get(k); if (!o) { o = {g:r.g, label:r.label, f:r.f, v:['', '']}; M.set(k, o); ord.push(o); } if (o.v[i] === '' && r.v !== '' && r.v !== 'null' && r.v !== 'undefined') o.v[i] = r.v; };
  ra.rows.forEach(r => put(r, 0)); rb.rows.forEach(r => put(r, 1));
  const nm = (L, id, x) => val(x.line.Name) || prettyClass(ifcClass(L, id));
  const na = nm(A.L, A.id, ra), nb = nm(B.L, B.id, rb);
  const groups = new Map(); for (const o of ord) { if (o.v[0] === '' && o.v[1] === '') continue; (groups.get(o.g) || groups.set(o.g, []).get(o.g)).push(o); }
  const gs = [...groups].sort((a, b) => r3GroupRank(a[0]) - r3GroupRank(b[0]) || a[0].localeCompare(b[0]));
  const aoa = [['Group', 'Property', na, nb, 'Same']]; let nd = 0;
  for (const [g, rs] of gs) for (const o of rs) { const same = o.v[0] === o.v[1]; if (!same) nd++; aoa.push([r3PsetTitle(g), o.label, o.v[0], o.v[1], same ? 'yes' : 'no']); }
  PC2.aoa = aoa;
  let h = '<h3>2 items side by side</h3>' + selBtns() +
    '<p class="mute" style="margin:0 0 6px">' + nd + ' propert' + (nd === 1 ? 'y differs' : 'ies differ') + ' (marked). <a href="#" data-pc2="diff">' + (PC2.diff ? 'Show all' : 'Only differences') + '</a> · <a href="#" data-pc2="copy">Copy all as table</a> · <a href="#" data-pc2="table">Open as table</a> · <a href="#" data-pc2off="1">Shared values view</a></p>' +
    '<table class="kv pc2"><tr><th></th><th><a href="#" data-one="' + esc(keyOf(A.L, A.id)) + '">A · ' + esc(na) + '</a></th><th><a href="#" data-one="' + esc(keyOf(B.L, B.id)) + '">B · ' + esc(nb) + '</a></th></tr>';
  for (const [g, rs] of gs) { const shown = PC2.diff ? rs.filter(o => o.v[0] !== o.v[1]) : rs; if (!shown.length) continue;
    h += '<tr class="pc2g"><td colspan="3" title="' + esc(g) + '">' + esc(r3PsetTitle(g)) + '</td></tr>' + shown.map(o => '<tr' + (o.v[0] !== o.v[1] ? ' class="pc2d"' : '') + '><td title="' + esc(o.f || o.label) + '">' + esc(o.label) + '</td><td>' + esc(o.v[0]) + '</td><td>' + esc(o.v[1]) + '</td></tr>').join(''); }
  return h + '</table>';
}

/* the selection as a table: the usual attributes, then the properties most of the items have */
function selTable(keys) {
  if (!keys.length) return toast('Select some items first');
  const rows = keys.map(k => { const {L, id} = parseKey(k); if (!L) return null; let e = null; try { e = buildIndex(L).get(id); } catch {} return {key:k, e:e || {props:{}}}; }).filter(Boolean);
  const cnt = new Map(); for (const r of rows) for (const f of Object.keys(r.e.props || {})) cnt.set(f, (cnt.get(f) || 0) + 1);
  const common = [...cnt].filter(([, n]) => n >= Math.max(1, rows.length * .5)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 30).map(([f]) => f);
  const col = f => ({k:f, t:ATTRS.includes(f) ? f : r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f), get:r => { const v = f === 'Class' ? prettyClass(fieldVal(r.e, f)) : fieldVal(r.e, f); return typeof v === 'number' ? v : v ?? ''; }});
  tableOpen({id:'selection', title:'Selection · ' + rows.length + ' item' + (rows.length === 1 ? '' : 's'), file:'Selection_' + (projOf() || 'items'), rows,
    cols:[...['Name', 'Class', 'Type', 'Material', 'Storey', 'Model', 'GlobalId'].map(col), ...common.map(col)],
    colFor:n => fieldList().includes(n) ? col(n) : null, more:() => fieldList().filter(f => !ATTRS.includes(f)),
    onRow:r => { const m = meshByKey.get(r.key); setSel([r.key]); if (m?.userData.wb) fitBox(m.userData.wb.clone()); }});
}
