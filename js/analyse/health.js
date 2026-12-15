'use strict';
/* analyse/health.js: model health report */

/* ---------- model health ---------- */
function r3Health(L) {
  if (L.r3h) return L.r3h;
  const idx = buildIndex(L), h = {size:L.ver?.sizeBytes || 0, schema:'', els:L.meshes.size, tris:0, cls:new Set(), proxy:[], noName:[], noType:[], noStorey:[], noMat:[], noPset:[], dupe:[], heavy:[]};
  try { h.schema = String(ifc.GetModelSchema?.(L.modelID) || ''); } catch {}
  const g = new Map(), tri = [];
  for (const [id, m] of L.meshes) { const k = m.userData.key, e = idx.get(id) || {props:{}}, t = (m.geometry.index?.count || 0) / 3; h.tris += t; tri.push([k, t]);
    h.cls.add(e.Class); if (e.Class === 'IfcBuildingElementProxy') h.proxy.push(k); if (!e.Name) h.noName.push(k); if (!e.Type) h.noType.push(k); if (!e.Storey) h.noStorey.push(k); if (!e.Material) h.noMat.push(k); if (!Object.keys(e.props).length) h.noPset.push(k);
    if (e.GlobalId) (g.get(e.GlobalId) || g.set(e.GlobalId, []).get(e.GlobalId)).push(k); }
  for (const ks of g.values()) if (ks.length > 1) h.dupe.push(...ks);
  h.heavy = tri.sort((a, b) => b[1] - a[1]).slice(0, 10);
  return L.r3h = h;
}

function healthHtml() {
  const ls = r3VL(); if (!ls.length) return '<h3>Model health</h3><p class="mute">Open a model to check it.</p>';
  let h = '<h3>Model health</h3><p class="mute" style="margin:0 0 6px">File size, element and triangle counts, and items with missing information. Select buttons pick those items in the view.</p>';
  for (const L of ls) {
    const x = r3Health(L), loc = R3.loc?.byModel?.get(L.k), row = (lbl, ks, warn) => '<tr><td>' + lbl + '</td><td class="n ' + (ks.length ? (warn ? 'r3warn' : '') : 'r3good') + '">' + ks.length + '</td><td>' + (ks.length ? '<button class="ic" data-r3hs="' + L.k + '|' + lbl + '">Select</button>' : '') + '</td></tr>';
    R3.hsel = R3.hsel || new Map(); for (const [lbl, ks] of [['Proxy elements (IfcBuildingElementProxy)', x.proxy], ['No name', x.noName], ['No type', x.noType], ['Not on a level', x.noStorey], ['No material', x.noMat], ['No property sets', x.noPset], ['Duplicate GlobalIds', x.dupe]]) R3.hsel.set(L.k + '|' + lbl, ks);
    R3.hsel.set(L.k + '|heavy', x.heavy.map(y => y[0]));
    h += '<details class="r3g" open><summary>' + esc(labelOf(L)) + '</summary><table class="r3t"><tr><td>File size</td><td class="n">' + (fmtSize(x.size) || '—') + '</td><td></td></tr><tr><td>Schema</td><td class="n">' + esc(x.schema || '—') + '</td><td></td></tr>' +
      '<tr><td>Elements with geometry</td><td class="n">' + x.els.toLocaleString() + '</td><td></td></tr><tr><td>Triangles</td><td class="n">' + Math.round(x.tris).toLocaleString() + '</td><td><button class="ic" data-r3hs="' + L.k + '|heavy" title="Select the 10 heaviest items">Heaviest 10</button></td></tr><tr><td>IFC classes</td><td class="n">' + x.cls.size + '</td><td></td></tr>' +
      row('Proxy elements (IfcBuildingElementProxy)', x.proxy, true) + row('No name', x.noName) + row('No type', x.noType, true) + row('Not on a level', x.noStorey, true) + row('No material', x.noMat) + row('No property sets', x.noPset, true) + row('Duplicate GlobalIds', x.dupe, true) +
      '<tr><td>Location</td><td colspan="2" class="' + (loc?.warn ? 'r3warn' : 'r3good') + '">' + esc(loc ? loc.text : ls.length > 1 ? 'Checked when two or more models are open' : 'Only one model open') + '</td></tr></table></details>';
  }
  return h;
}
