'use strict';
/* compare/props.js: property compare between versions */

/* ---------- compare: property changes ---------- */
function compareProps() { // marks items whose properties changed (same shape) as changed too
  if (!compare || compare.pdone) return; compare.pdone = true; compare.pdiff = new Map();
  const H = buildIndex(compare.head), B = buildIndex(compare.base), BG = guidMap(compare.base), HG = guidMap(compare.head);
  for (const [g, h] of HG) { const b = BG.get(g); if (!b) continue; const hid = parseKey(h.key).id, bid = parseKey(b.key).id, d = propDiff(H.get(hid), B.get(bid)); if (d.length) { compare.pdiff.set(h.key, {d, bid}); compare.mod.add(h.key); } }
}

function propDiff(a, b) {
  if (!a || !b) return []; const out = [];
  for (const k of ATTRS) if (k !== 'Model' && String(a[k] ?? '') !== String(b[k] ?? '')) out.push([k, b[k], a[k]]);
  for (const k of new Set([...Object.keys(a.props), ...Object.keys(b.props)])) if (String(a.props[k] ?? '') !== String(b.props[k] ?? '')) out.push([k, b.props[k], a.props[k]]);
  return out;
}

function propDiffHtml() {
  if (!compare || sel.size !== 1) return ''; const k = [...sel][0], {L, id} = parseKey(k); if (L !== compare.head || !compare.mod.has(k)) return '';
  const pd = compare.pdiff?.get(k), g = val(lineOf(L, id).GlobalId), bh = guidMap(compare.base).get(g), d = pd ? pd.d : propDiff(buildIndex(L).get(id), bh && buildIndex(compare.base).get(parseKey(bh.key).id));
  const shape = geoSig(guidMap(L).get(g)?.sig) !== geoSig(bh?.sig);
  return '<h3>Changed since V' + compare.base.n + '</h3>' + (shape ? '<p class="mute">Its shape or position changed.</p>' : '') + (d.length ? '<table class="kv"><tr><th>Property</th><th>V' + compare.base.n + '</th><th>V' + L.n + '</th></tr>' + d.slice(0, 200).map(([p, o, n]) => '<tr><td>' + esc(p) + '</td><td class="old">' + esc(o ?? '—') + '</td><td class="new">' + esc(n ?? '—') + '</td></tr>').join('') + '</table>' : '<p class="mute">No property values changed.</p>');
}

function compareCsv() {
  if (!compare) return; compareProps(); const rows = [['Change', 'Class', 'Name', 'GlobalId', 'Property', 'V' + compare.base.n, 'V' + compare.head.n]];
  const H = compare.head, B = compare.base;
  for (const k of compare.add) { const {id} = parseKey(k), e = elRec(H, id); rows.push(['Added', e.cls, e.name, e.guid, '', '', '']); }
  for (const k of compare.del) { const {id} = parseKey(k), e = elRec(B, id); rows.push(['Removed', e.cls, e.name, e.guid, '', '', '']); }
  for (const k of compare.mod) { const {id} = parseKey(k), e = elRec(H, id), g = e.guid, bh = guidMap(B).get(g), d = compare.pdiff.get(k)?.d || [];
    if (geoSig(guidMap(H).get(g)?.sig) !== geoSig(bh?.sig)) rows.push(['Changed', e.cls, e.name, g, '(shape or position)', '', '']);
    for (const [p, o, n] of d) rows.push(['Changed', e.cls, e.name, g, p, o ?? '', n ?? '']); }
  saveFile(fnSafe((H.doc.name || 'model') + '_V' + B.n + '_to_V' + H.n) + '_changes.csv', toCsv(rows), 'text/csv');
}

/* ---------- colour by any property ---------- */
const byId = f => 'p:by:' + encodeURIComponent(f);

const byProfile = id => { const f = decodeURIComponent(id.slice(5)); return {id, name:'Colour by ' + f, colorBy:f}; };
