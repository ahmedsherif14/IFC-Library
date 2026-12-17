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

/* ---------- health score (0-100) and its history per model ----------
   Each check takes off points by the share of elements it flags: proxies 20, not on a level 20, no type 15, no property sets 15,
   no name 10, no material 10, duplicate GlobalIds 10. The score of each version is shared with the project (db health/<project>:
   {models:{<model id>:[{n, at, score}]}}), with a copy on this device. */
const R3HW = [['proxy', 20, 'Proxies'], ['noStorey', 20, 'Not on a level'], ['noType', 15, 'No type'], ['noPset', 15, 'No property sets'], ['noName', 10, 'No name'], ['noMat', 10, 'No material'], ['dupe', 10, 'Duplicate GlobalIds']];
function r3HScore(L) {
  const x = r3Health(L), n = Math.max(1, x.els); if (x.score != null) return x.score;
  x.score = Math.max(0, Math.round(100 - R3HW.reduce((s, [k, w]) => s + w * Math.min(1, x[k].length / n), 0)));
  x.hist = r3HSave(L, x.score); return x.score;
}
function r3HSave(L, score, tries = 0) {
  /* wait for the project's shared histories before writing, so other models' histories are never overwritten */
  if (db && !R3.dbLoaded?.health) { if (tries < 30) setTimeout(() => r3HSave(L, score, tries + 1), 1000); return [{n:L.n, at:nowISO(), score}]; }
  const mid = L.doc.id || L.doc.name || '', doc = r3DbDoc('health') || r3Get('hscore.' + r3Proj(), null) || {models:{}}, old = (doc.models || {})[mid] || r3Get('hscore.' + mid, []);
  const was = old.find(y => y.n === L.n); if (was && was.score === score) return old;
  const hist = [...old.filter(y => y.n !== L.n), {n:L.n, at:nowISO(), score}].sort((a, b) => a.n - b.n).slice(-30);
  r3DbSave('health', 'hscore', {models:{...(doc.models || {}), [mid]:hist}}); if (tries) r3Rerender('health'); return hist;
}
/* the shared history arrives after the score is first worked out: pick it up when drawing */
const r3HHistOf = L => (r3DbDoc('health')?.models || {})[L.doc.id || L.doc.name || ''] || r3Health(L).hist || [];
const r3HCol = s => s >= 85 ? '#16a34a' : s >= 65 ? '#d97706' : '#e11d48';
function r3HHist(L) {
  const hs = r3HHistOf(L); if (hs.length < 2) return '';
  return '<div class="r3row" style="align-items:flex-end;gap:3px" title="Score of each version, shared with the project">' + hs.map(y => '<span style="display:inline-flex;flex-direction:column;align-items:center;font-size:10.5px"><span style="width:16px;height:' + Math.max(2, Math.round(y.score * 0.3)) + 'px;background:' + r3HCol(y.score) + ';border-radius:2px" title="V' + y.n + ': ' + y.score + '"></span>V' + y.n + '</span>').join('') + '</div>';
}

/* ---------- printable QA report: health, model check (IDS) and clash summary, as one HTML file to print or keep ---------- */
function r3QaReport() {
  const ls = r3VL(); if (!ls.length) return toast('Open a model first');
  const e = s => esc(String(s ?? '')), tr = (...c) => '<tr>' + c.map(x => '<td>' + x + '</td>').join('') + '</tr>';
  let h = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>QA report ' + e(projOf()) + '</title><style>body{font:13px/1.45 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0}h2{font-size:15px;margin:22px 0 6px;border-bottom:1px solid #ccc}table{border-collapse:collapse;width:100%;margin:4px 0}td,th{border:1px solid #ddd;padding:3px 6px;text-align:left}td.n,th.n{text-align:right}.mute{color:#666}.sc{font-size:22px;font-weight:700}@media print{button{display:none}h2{break-after:avoid}}</style></head><body>' +
    '<button onclick="print()" style="float:right">Print</button><h1>QA report · ' + e(projOf()) + '</h1><p class="mute">' + e(new Date().toLocaleString()) + ' · ' + ls.map(L => e(labelOf(L))).join(', ') + '</p>';
  h += '<h2>Model health</h2><table><tr><th>Model</th><th class="n">Score</th><th class="n">Elements</th>' + R3HW.map(w => '<th class="n">' + w[2] + '</th>').join('') + '<th>History</th></tr>' +
    ls.map(L => { const x = r3Health(L), sc = r3HScore(L); return '<tr><td>' + e(labelOf(L)) + '</td><td class="n sc" style="color:' + r3HCol(sc) + '">' + sc + '</td><td class="n">' + x.els + '</td>' + R3HW.map(w => '<td class="n">' + x[w[0]].length + '</td>').join('') + '<td>' + r3HHistOf(L).map(y => 'V' + y.n + ' ' + y.score).join(' · ') + '</td></tr>'; }).join('') + '</table>';
  const R = R3.ids?.res;
  h += '<h2>Model check (IDS)</h2>' + (R ? '<p class="mute">' + R.n + ' items checked ' + e(new Date(R.at).toLocaleString()) + '</p><table><tr><th>Rule</th><th class="n">Applies</th><th class="n">Pass</th><th class="n">Fail</th><th>Why</th></tr>' +
    R.rows.map(r => '<tr><td>' + e(r.name) + '</td><td class="n">' + r.app + '</td><td class="n">' + r.pass.length + '</td><td class="n">' + (r.specFail && !r.app ? '✕' : r.fail.length) + '</td><td>' + e(r.specFail && !r.app ? r.specFail : [...new Set([...r.why.values()])].slice(0, 3).join(' · ')) + '</td></tr>').join('') + '</table>' : '<p class="mute">Not run in this session (Analyse › Model check › Run check).</p>');
  h += '<h2>Clashes</h2>';
  const tests = typeof ckTests === 'function' ? ckTests() : [];
  if (tests.length) h += '<table><tr><th>Test</th><th>Last run</th><th class="n">Open</th><th class="n">New</th><th class="n">Resolved</th></tr>' + tests.map(t => { const a = ckAllOf(t.id), its = Object.values(a?.items || {}), r = a?.runs?.slice(-1)[0], c = st => its.filter(x => x.st === st).length;
    return '<tr><td>' + e(t.name) + '</td><td>' + e(r ? new Date(r.at).toLocaleString() : 'not run') + '</td><td class="n">' + its.filter(x => ckOpen(x.st)).length + '</td><td class="n">' + c('new') + '</td><td class="n">' + c('resolved') + '</td></tr>'; }).join('') + '</table>';
  else if (CK.state?.size) { const its = [...CK.state.values()]; h += '<p>Quick test: ' + its.filter(x => ckOpen(x.st)).length + ' open of ' + its.length + '.</p>'; }
  else h += '<p class="mute">No clash tests saved for this project.</p>';
  if (CK.state?.size) { const by = new Map(); for (const x of CK.state.values()) if (ckOpen(x.st)) { const k = x.level || '(no level)'; by.set(k, (by.get(k) || 0) + 1); }
    if (by.size) h += '<p class="mute">Open clashes of the current test by level</p><table>' + [...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => tr(e(k), n)).join('') + '</table>'; }
  h += '</body></html>';
  saveFile('QA_report_' + fnSafe(projOf()) + '_' + today() + '.html', new Blob([h], {type:'text/html'}), 'text/html').then(ok => ok && toast('QA report saved: open it and press Print'));
}

function healthHtml() {
  const ls = r3VL(); if (!ls.length) return '<h3>Model health</h3><p class="mute">Open a model to check it.</p>';
  let h = '<h3>Model health</h3><p class="mute" style="margin:0 0 6px">File size, element and triangle counts, and items with missing information. Select buttons pick those items in the view. The score (0 to 100) takes off points for the share of elements each check flags.</p>' +
    '<div class="r3row"><button id="r3qarep" title="One HTML file with health, model check and clash results, ready to print">QA report</button></div>';
  for (const L of ls) {
    const x = r3Health(L), loc = R3.loc?.byModel?.get(L.k), row = (lbl, ks, warn) => '<tr><td>' + lbl + '</td><td class="n ' + (ks.length ? (warn ? 'r3warn' : '') : 'r3good') + '">' + ks.length + '</td><td>' + (ks.length ? '<button class="ic" data-r3hs="' + L.k + '|' + lbl + '">Select</button>' : '') + '</td></tr>';
    R3.hsel = R3.hsel || new Map(); for (const [lbl, ks] of [['Proxy elements (IfcBuildingElementProxy)', x.proxy], ['No name', x.noName], ['No type', x.noType], ['Not on a level', x.noStorey], ['No material', x.noMat], ['No property sets', x.noPset], ['Duplicate GlobalIds', x.dupe]]) R3.hsel.set(L.k + '|' + lbl, ks);
    R3.hsel.set(L.k + '|heavy', x.heavy.map(y => y[0]));
    const sc = r3HScore(L);
    h += '<details class="r3g" open><summary>' + esc(labelOf(L)) + ' <b style="color:' + r3HCol(sc) + '" title="Health score">' + sc + '</b></summary>' + r3HHist(L) + '<table class="r3t"><tr><td>File size</td><td class="n">' + (fmtSize(x.size) || '—') + '</td><td></td></tr><tr><td>Schema</td><td class="n">' + esc(x.schema || '—') + '</td><td></td></tr>' +
      '<tr><td>Elements with geometry</td><td class="n">' + x.els.toLocaleString() + '</td><td></td></tr><tr><td>Triangles</td><td class="n">' + Math.round(x.tris).toLocaleString() + '</td><td><button class="ic" data-r3hs="' + L.k + '|heavy" title="Select the 10 heaviest items">Heaviest 10</button></td></tr><tr><td>IFC classes</td><td class="n">' + x.cls.size + '</td><td></td></tr>' +
      row('Proxy elements (IfcBuildingElementProxy)', x.proxy, true) + row('No name', x.noName) + row('No type', x.noType, true) + row('Not on a level', x.noStorey, true) + row('No material', x.noMat) + row('No property sets', x.noPset, true) + row('Duplicate GlobalIds', x.dupe, true) +
      '<tr><td>Location</td><td colspan="2" class="' + (loc?.warn ? 'r3warn' : 'r3good') + '">' + esc(loc ? loc.text : ls.length > 1 ? 'Checked when two or more models are open' : 'Only one model open') + '</td></tr></table></details>';
  }
  return h;
}

function wire_analyse_health() { $('p-more').addEventListener('click', e => { if (e.target.closest('#r3qarep')) r3QaReport(); }); }
