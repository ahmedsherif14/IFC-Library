'use strict';
/* compare/props.js: property compare between versions */

/* ---------- compare: property changes ---------- */
function compareProps() { // marks items whose properties changed (same shape) as changed too
  if (!compare || compare.pdone) return; compare.pdone = true; compare.pdiff = new Map();
  const H = buildIndex(compare.head), B = buildIndex(compare.base);
  for (const [hk, bk] of compare.pairs) { const bid = parseKey(bk).id, d = propDiff(H.get(parseKey(hk).id), B.get(bid)); if (d.length) { compare.pdiff.set(hk, {d, bid}); compare.mod.add(hk); } }
}

/* Location.* fields are worked out by the app (rooms.js) for models in view only, not read from the file: never a change */
function propDiff(a, b) {
  if (!a || !b) return []; const out = [];
  for (const k of ATTRS) if (k !== 'Model' && k !== 'GlobalId' && !cmpIgn(k) && String(a[k] ?? '') !== String(b[k] ?? '')) out.push([k, b[k], a[k]]);
  for (const k of new Set([...Object.keys(a.props), ...Object.keys(b.props)])) if (!k.startsWith('Location.') && !cmpIgn(k) && String(a.props[k] ?? '') !== String(b.props[k] ?? '')) out.push([k, b.props[k], a.props[k]]);
  return out;
}

/* what changed on the selected item, for the Properties panel; skip = fields already marked inline */
function propDiffHtml(skip) {
  if (!compare || sel.size !== 1) return ''; const k = [...sel][0], {L, id} = parseKey(k); if (L !== compare.head || !compare.mod.has(k)) return '';
  const pd = compare.pdiff?.get(k), bk = compare.pairs.get(k), d = (pd ? pd.d : propDiff(buildIndex(L).get(id), bk && buildIndex(compare.base).get(parseKey(bk).id))).filter(([p]) => !skip?.has(p));
  const shape = !cmpGeoSame(compare.sig.get(k), compare.sig.get(bk)), why = cxWhy(k);
  if (skip && !d.length && !shape && !compare.reid.has(k)) return '';
  return '<h3>Changed since ' + esc(cmpV(compare.base)) + '</h3>' + (why ? '<p class="mute">' + esc(why[0].toUpperCase() + why.slice(1)) + '.</p>' : '') + (compare.reid.has(k) ? '<p class="mute">Matched by class, name and shape: its GlobalId is new.</p>' : '') +
    (d.length ? '<table class="kv"><tr><th>Property</th><th>' + esc(cmpV(compare.base)) + '</th><th>' + esc(cmpV(L)) + '</th></tr>' + d.slice(0, 200).map(([p, o, n]) => '<tr><td>' + esc(p) + '</td><td class="old">' + esc(o ?? '—') + '</td><td class="new">' + esc(n ?? '—') + '</td></tr>').join('') + '</table>' : skip ? '' : '<p class="mute">No property values changed.</p>');
}

/* while comparing: each changed value in the Properties panel shows its old value under it; what has no row there is listed below */
function cmpMarkProps(p) {
  if (!compare || !p || sel.size !== 1 || composing) return; const k = [...sel][0], {L, id} = parseKey(k);
  if (L !== compare.head || !compare.mod.has(k)) return;
  const pd = compare.pdiff?.get(k), bk = compare.pairs.get(k), d = pd ? pd.d : propDiff(buildIndex(L).get(id), bk && buildIndex(compare.base).get(parseKey(bk).id)), done = new Set();
  for (const [f, o] of d) {
    const btn = p.querySelector('button.sim[data-f="' + CSS.escape(f) + '"]'); if (!btn) continue;
    const cell = btn.parentElement; cell.closest('tr')?.classList.add('cmpchg'); cell.insertAdjacentHTML('beforeend', '<div class="cmpold" title="Value in ' + esc(cmpV(compare.base)) + '">was ' + esc(o ?? '—') + '</div>'); done.add(f);
  }
  const h = propDiffHtml(done); if (h) p.insertAdjacentHTML('beforeend', h);
}

/* every change as one row: what changed, the item, and per property the old and new value (CSV, report table) */
function cmpReportRows() {
  if (!compare) return []; compareProps(); const H = compare.head, B = compare.base, out = [];
  for (const k of compare.add) { const e = elRec(H, parseKey(k).id); out.push({ch:'Added', cls:e.cls, name:e.name, guid:e.guid, prop:'', o:'', n:'', k}); }
  for (const k of compare.del) { const e = elRec(B, parseKey(k).id); out.push({ch:'Removed', cls:e.cls, name:e.name, guid:e.guid, prop:'', o:'', n:'', k}); }
  for (const k of compare.reid) { const e = elRec(H, parseKey(k).id), o = elRec(B, parseKey(compare.pairs.get(k)).id); out.push({ch:compare.mod.has(k) ? 'Changed' : 'Unchanged', cls:e.cls, name:e.name, guid:e.guid, prop:'GlobalId (matched by class, name and shape)', o:o.guid, n:e.guid, k}); }
  for (const k of compare.mod) { const e = elRec(H, parseKey(k).id), bk = compare.pairs.get(k), d = compare.pdiff.get(k)?.d || [];
    if (!cmpGeoSame(compare.sig.get(k), compare.sig.get(bk))) out.push({ch:'Changed', cls:e.cls, name:e.name, guid:e.guid, prop:'(shape or position: ' + cxWhy(k).split(', ').filter(w => ['shape', 'moved', 'size'].includes(w)).join(', ') + ')', o:'', n:'', k});
    for (const [p, o, n] of d) out.push({ch:'Changed', cls:e.cls, name:e.name, guid:e.guid, prop:p, o:o ?? '', n:n ?? '', k}); }
  return out;
}

const cmpFile = () => fnSafe((compare.head.doc.name || 'model') + '_' + (compare.base.doc.id === compare.head.doc.id ? '' : (compare.base.doc.name || '') + '_') + 'V' + compare.base.n + '_to_V' + compare.head.n) + '_changes';

function compareCsv() {
  if (!compare) return; const rows = [['Change', 'Class', 'Name', 'GlobalId', 'Property', cmpV(compare.base), cmpV(compare.head)], ...cmpReportRows().map(r => [r.ch, r.cls, r.name, r.guid, r.prop, r.o, r.n])];
  saveFile(cmpFile() + '.csv', toCsv(rows), 'text/csv');
}

/* the same rows in the table window: sort, filter, pick columns, save as CSV or Excel; a click zooms to the item */
function cmpReport() {
  if (!compare) return; const B = cmpV(compare.base), H = cmpV(compare.head);
  tableOpen({id:'compare', title:'Comparison · ' + (compare.head.doc.name || '') + ' V' + compare.head.n + ' vs ' + B, file:cmpFile(), rows:cmpReportRows(),
    cols:[{k:'ch', t:'Change'}, {k:'cls', t:'Class'}, {k:'name', t:'Name'}, {k:'guid', t:'GlobalId'}, {k:'prop', t:'Property'}, {k:'o', t:B}, {k:'n', t:H}],
    onRow:r => { if (!compare) return; if (compare.del.has(r.k) && !compare.showDel) { compare.showDel = true; applyVis(); cxUI(); } setSel([r.k]); fitSel(); }});
}

/* a change as comment text: versions, item, why and the changed values */
function cmpChangeText(k) {
  if (!compare) return ''; const {L, id} = parseKey(k), st = compare.add.has(k) ? 'added' : compare.del.has(k) ? 'removed' : compare.mod.has(k) ? 'changed' : compare.reid.has(k) ? 'same item with a new GUID' : 'unchanged';
  const why = compare.mod.has(k) ? cxWhy(k) : '', d = compare.pdiff?.get(k)?.d || [];
  return 'Compare ' + cmpV(compare.base) + ' → ' + cmpV(compare.head) + ': ' + nameOf(L, id) + ' (' + ifcClass(L, id) + ') ' + st + (why ? ': ' + why : '') + '.' +
    (d.length ? '\n' + d.slice(0, 20).map(([p, o, n]) => p + ': ' + (o ?? '—') + ' → ' + (n ?? '—')).join('\n') : '');
}

/* one click: select the item and open a new comment on it, filled with what changed */
function cmpComment(k) {
  if (!compare || !k) return toast('Select one changed item first'); setSel([k]); compose();
  const t = $('ctext'); if (t && composing) { t.value = cmpChangeText(k) + '\n'; t.focus(); t.setSelectionRange(t.value.length, t.value.length); try { tab('props'); } catch {} }
}

/* ---------- colour by any property ---------- */
const byId = f => 'p:by:' + encodeURIComponent(f);

const byProfile = id => { const f = decodeURIComponent(id.slice(5)); return {id, name:'Colour by ' + f, colorBy:f}; };
