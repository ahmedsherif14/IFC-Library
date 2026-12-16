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
  for (const k of ATTRS) if (k !== 'Model' && k !== 'GlobalId' && String(a[k] ?? '') !== String(b[k] ?? '')) out.push([k, b[k], a[k]]);
  for (const k of new Set([...Object.keys(a.props), ...Object.keys(b.props)])) if (!k.startsWith('Location.') && String(a.props[k] ?? '') !== String(b.props[k] ?? '')) out.push([k, b.props[k], a.props[k]]);
  return out;
}

function propDiffHtml() {
  if (!compare || sel.size !== 1) return ''; const k = [...sel][0], {L, id} = parseKey(k); if (L !== compare.head || !compare.mod.has(k)) return '';
  const pd = compare.pdiff?.get(k), bk = compare.pairs.get(k), d = pd ? pd.d : propDiff(buildIndex(L).get(id), bk && buildIndex(compare.base).get(parseKey(bk).id));
  const shape = geoSig(compare.sig.get(k)) !== geoSig(compare.sig.get(bk));
  return '<h3>Changed since ' + esc(cmpV(compare.base)) + '</h3>' + (shape ? '<p class="mute">Its shape or position changed.</p>' : '') + (compare.reid.has(k) ? '<p class="mute">Matched by class, name and shape: its GlobalId is new.</p>' : '') + (d.length ? '<table class="kv"><tr><th>Property</th><th>' + esc(cmpV(compare.base)) + '</th><th>' + esc(cmpV(L)) + '</th></tr>' + d.slice(0, 200).map(([p, o, n]) => '<tr><td>' + esc(p) + '</td><td class="old">' + esc(o ?? '—') + '</td><td class="new">' + esc(n ?? '—') + '</td></tr>').join('') + '</table>' : '<p class="mute">No property values changed.</p>');
}

function compareCsv() {
  if (!compare) return; compareProps(); const H = compare.head, B = compare.base, rows = [['Change', 'Class', 'Name', 'GlobalId', 'Property', cmpV(B), cmpV(H)]];
  for (const k of compare.add) { const {id} = parseKey(k), e = elRec(H, id); rows.push(['Added', e.cls, e.name, e.guid, '', '', '']); }
  for (const k of compare.del) { const {id} = parseKey(k), e = elRec(B, id); rows.push(['Removed', e.cls, e.name, e.guid, '', '', '']); }
  for (const k of compare.reid) { const e = elRec(H, parseKey(k).id), o = elRec(B, parseKey(compare.pairs.get(k)).id); rows.push([compare.mod.has(k) ? 'Changed' : 'Unchanged', e.cls, e.name, e.guid, 'GlobalId (matched by class, name and shape)', o.guid, e.guid]); }
  for (const k of compare.mod) { const {id} = parseKey(k), e = elRec(H, id), bk = compare.pairs.get(k), d = compare.pdiff.get(k)?.d || [];
    if (geoSig(compare.sig.get(k)) !== geoSig(compare.sig.get(bk))) rows.push(['Changed', e.cls, e.name, e.guid, '(shape or position)', '', '']);
    for (const [p, o, n] of d) rows.push(['Changed', e.cls, e.name, e.guid, p, o ?? '', n ?? '']); }
  saveFile(fnSafe((H.doc.name || 'model') + '_' + (B.doc.id === H.doc.id ? '' : (B.doc.name || '') + '_') + 'V' + B.n + '_to_V' + H.n) + '_changes.csv', toCsv(rows), 'text/csv');
}

/* ---------- colour by any property ---------- */
const byId = f => 'p:by:' + encodeURIComponent(f);

const byProfile = id => { const f = decodeURIComponent(id.slice(5)); return {id, name:'Colour by ' + f, colorBy:f}; };
