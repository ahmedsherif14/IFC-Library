'use strict';
/* model/custom-props.js: properties added in the app to selected items ("local" properties, not in the IFC file).
   Stored per project in the library (db collection customprops, one doc per project: items {GlobalId: {name: value}}),
   keyed by GlobalId so they follow the item to later versions. They show in Properties (group Custom), become
   search/CSV fields Custom.<name> (cpPatch adds them to the search index) and go into BCF topic descriptions. */

let CP = {docs:new Map(), form:false};

const cpDoc = (p = r3Proj()) => CP.docs.get(p) || r3Get('cp.' + p, null) || {items:{}};
const cpGuid = (L, id) => { let g = L.idx?.get(id)?.GlobalId; if (!g) { try { g = val(lineOf(L, id).GlobalId); } catch {} } return g || ''; };
const cpOf = (L, id) => { const g = cpGuid(L, id); return g ? cpDoc().items?.[g] || null : null; };
const cpNames = () => { const s = new Set(); for (const o of Object.values(cpDoc().items || {})) for (const n in o) s.add(n); return [...s].sort(); };

/* set (or with value '' remove) one property on the items with these keys */
async function cpSet(keys, name, value) {
  name = String(name || '').trim().replace(/\./g, ' '); value = String(value ?? '').trim(); if (!name) return 0;
  const d = cpDoc(), items = {...(d.items || {})}; let n = 0;
  for (const k of keys) { const {L, id} = parseKey(k); if (!L) continue; const g = cpGuid(L, id); if (!g) continue;
    const o = {...(items[g] || {})}; if (value === '') delete o[name]; else o[name] = value; if (Object.keys(o).length) items[g] = o; else delete items[g]; n++; }
  const doc = {project:projOf(), items, updatedAt:nowISO()}, p = r3Proj();
  CP.docs.set(p, doc); r3Put('cp.' + p, doc); cpChanged();
  if (db) { try { await db.doc('customprops/' + p).set(doc); } catch (err) { toast('Saved on this device only (' + err.message + ')'); } }
  return n;
}

/* copy them into a model's search index as Custom.<name> */
function cpPatch(L) {
  if (!L?.idx) return; const items = cpDoc().items || {};
  for (const e of L.idx.values()) { for (const k in e.props) if (k.startsWith('Custom.')) delete e.props[k];
    const o = e.GlobalId && items[e.GlobalId]; if (o) for (const n in o) e.props['Custom.' + n] = o[n]; }
}

function cpChanged() { views.forEach(cpPatch); if (sel.size && !composing) renderProps(); }

/* rows for Properties (Clear view): {g:'Custom', label, v, f} */
const cpRows = (L, id) => Object.entries(cpOf(L, id) || {}).map(([n, v]) => ({g:'Custom', label:n, v:String(v), f:'Custom.' + n, src:'inst', cp:n}));

/* BCF: the custom properties of a comment's items, for the topic description */
function cpBcfText(c) {
  const items = cpDoc().items || {}, out = [];
  for (const e of (c.elements || []).slice(0, 200)) { const o = e.guid && items[e.guid]; if (!o) continue; out.push((e.name || e.guid) + ': ' + Object.entries(o).map(([n, v]) => n + ' = ' + v).join('; ')); }
  return out.length ? '\n\nCustom properties:\n' + out.join('\n') : '';
}

const cpFormHtml = () => '<div class="cpform" id="cpform"><input id="cpn" list="cpnl" placeholder="Property name" aria-label="Property name"><datalist id="cpnl">' + cpNames().map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
  '<input id="cpv" placeholder="Value" aria-label="Value"><button data-cpsave class="on">Add</button><button data-cpcancel>Cancel</button></div>';

function wire_model_custom_props() {
  $('p-props').addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-cpadd]')) { e.preventDefault(); const f = $('cpform'); if (f) { f.remove(); return; } t.closest('.row')?.insertAdjacentHTML('afterend', cpFormHtml()); $('cpn')?.focus(); return; }
    if (t.closest('[data-cpcancel]')) { $('cpform')?.remove(); return; }
    if (t.closest('[data-cpsave]')) { const n = $('cpn').value.trim(), v = $('cpv').value; if (!n) return toast('Give the property a name'); if (!String(v).trim()) return toast('Give it a value (to remove one, use ✕ next to it)');
      const c = await cpSet([...sel], n, v); toast('“' + n + '” added to ' + c + ' item' + (c === 1 ? '' : 's')); return; }
    const rm = t.closest('[data-cprm]'); if (rm) { e.preventDefault(); e.stopPropagation(); const n = rm.dataset.cprm; await cpSet([...sel], n, ''); toast('“' + n + '” removed'); }
  });
  $('p-props').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('#cpform')) { e.preventDefault(); $('p-props').querySelector('[data-cpsave]')?.click(); } if (e.key === 'Escape' && e.target.closest('#cpform')) $('cpform')?.remove(); });
}
