'use strict';
/* IFC Library, part 08-review-tools.js: scopes, comments dashboard, assignees, CSV export, quantities, clash detection.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= more tools: comments dashboard, links, assignees, export, quantities, clashes, BCF, report,
   walk, sequence, explode, phone mode, sheets side by side. Everything here reads the library; it writes only
   comments (new ones, or the assignee field) when you press a button that says so. ================= */
const APP_URL = 'https://claude.ai/artifact/Dy1BUovAjm39Btuvgw1qLV';
let pendingCmt = null;
let moreSec = store.get('moreSec', 'dash');
let dash = store.get('dash', {project:'', model:'', status:'active', who:'', q:''});
const strU8 = s => new TextEncoder().encode(s);
async function saveFile(filename, data, type) {
  if (!downloads) return toast('Downloads are not available in this view');
  try { await downloads.save({filename, data: data instanceof Blob ? data : new Blob([data], {type: type || 'application/octet-stream'})}); return true; }
  catch (err) { if (err?.code !== 'declined') toast('Could not save the file: ' + (err.message || err.code)); return false; }
}
const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
const fnSafe = s => String(s || 'export').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'export';
const today = () => new Date().toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function copyText(txt, label) {
  try { await navigator.clipboard.writeText(txt); toast((label || 'Copied') + ' — paste it anywhere'); }
  catch { const o = $('morecopy'); if (o) { o.hidden = false; o.value = txt; o.focus(); o.select(); } toast('Select and copy the text shown'); }
}
const nextN = modelId => allCmts.filter(c => c.modelId === modelId).reduce((m, c) => Math.max(m, c.n || 0), 0) + 1;
const elRec = (L, id) => { const l = lineOf(L, id); return {id, guid:val(l.GlobalId), name:val(l.Name), cls:ifcClass(L, id)}; };

/* ---------- scopes: which items a tool works on ---------- */
function evalSet(st) {
  const out = [];
  if (st.kind === 'search') {
    const conds = (st.conds || []).filter(c => c.f && (c.op === 'exists' || c.op === 'missing' || String(c.v ?? '') !== '')); if (!conds.length) return out;
    for (const L of views.filter(v => v.role === 'view')) { const idx = buildIndex(L); for (const [id, e] of idx) { const ok = st.match === 'any' ? conds.some(c => test(e, c)) : conds.every(c => test(e, c)); if (ok) out.push(keyOf(L, id)); } }
  } else for (const [mid, gs] of Object.entries(st.items || {})) { const L = views.find(v => v.doc.id === mid && v.role === 'view'); if (!L) continue; const G = guidMap(L); for (const g of gs) { const h = G.get(g); if (h) out.push(h.key); } }
  return out;
}
function scopeOptions(cur, withModels = true) {
  const o = (v, l) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>';
  let h = o('sel', 'Selection (' + sel.size + ')') + o('vis', 'Everything visible') + (findRes?.length ? o('find', 'Last search results (' + findRes.length + ')') : '');
  if (withModels) h += views.filter(v => v.role === 'view').map(L => o('m:' + L.k, 'All of ' + labelOf(L))).join('');
  const ss = sets.filter(s => (s.project || UNSORTED) === projOf()); if (ss.length) h += '<optgroup label="Sets">' + ss.map(s => o('s:' + s.id, s.name)).join('') + '</optgroup>';
  return h;
}
function scopeKeys(sc) {
  let ks;
  if (sc === 'sel') ks = [...sel];
  else if (sc === 'vis') ks = visKeys();
  else if (sc === 'find') ks = (findRes || []).slice();
  else if (sc?.startsWith('m:')) { const L = views.find(v => v.k === +sc.slice(2)); ks = L ? [...L.meshes.values()].map(m => m.userData.key) : []; }
  else if (sc?.startsWith('s:')) { const st = sets.find(s => s.id === sc.slice(2)); ks = st ? evalSet(st) : []; }
  else ks = [];
  return ks.filter(k => meshByKey.get(k)?.userData.L.role === 'view');
}
const scopeName = sc => sc === 'sel' ? 'Selection' : sc === 'vis' ? 'Visible' : sc === 'find' ? 'Search results' : sc?.startsWith('m:') ? (views.find(v => v.k === +sc.slice(2))?.doc.name || 'Model') : sc?.startsWith('s:') ? (sets.find(s => s.id === sc.slice(2))?.name || 'Set') : 'Items';
const entryOf = k => { const {L, id} = parseKey(k); return L ? (buildIndex(L).get(id) || {props:{}}) : {props:{}}; };

/* ---------- More tab ---------- */
const MORE = [['dash', 'Comments'], ['clash', 'Clashes'], ['qto', 'Quantities'], ['export', 'Export'], ['seq', 'Sequence'], ['xpl', 'Explode']];
function renderMore() {
  const p = $('p-more'); if (!p || p.hidden) return;
  if (p.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox' && document.activeElement.type !== 'range') { if (moreSec === 'dash') { const l = $('dashlist'); if (l) l.innerHTML = dashListHtml(); } return; }
  let h = '<div class="seg2 moreseg">' + MORE.map(([k, l]) => '<button data-msec="' + k + '"' + (k === moreSec ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>';
  h += ({dash:dashHtml, clash:clashHtml, qto:qtoHtml, export:exportHtml, seq:seqHtml, xpl:xplHtml, share:shareHtml, timeline:timelineHtml, sketch:sketchHtml, takeoff:takeoffHtml, ids:idsHtml, health:healthHtml, cost:costHtml, sched:schedHtml, ovl:ovlHtml, ifcset:ifcsetHtml}[moreSec] || dashHtml)();
  h += '<textarea id="morecopy" rows="3" hidden readonly aria-label="Text to copy"></textarea>';
  p.innerHTML = h;
}
$('p-more').addEventListener('click', e => { const t = e.target.closest('[data-msec]'); if (t) { moreSec = t.dataset.msec; store.set('moreSec', moreSec); renderMore(); } });

/* ---------- comments dashboard: every comment in the library ---------- */
const STS = {active:'Open + to review', open:'Open', review:'To review', closed:'Closed', all:'All'};
function dashFilter() {
  const q = (dash.q || '').toLowerCase();
  return allCmts.filter(c => {
    const s = statusOf(c);
    if (dash.status === 'active' ? s === 'closed' : dash.status !== 'all' && s !== dash.status) return false;
    if (dash.project && (c.project || UNSORTED) !== dash.project) return false;
    if (dash.model && c.modelId !== dash.model) return false;
    if (dash.who === '-' ? c.assignee : dash.who && c.assignee !== dash.who) return false;
    if (q && !((c.text || '') + ' ' + (c.modelName || '') + ' ' + (c.assignee || '') + ' ' + threadOf(c).map(m => m.text).join(' ')).toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
function dashListHtml() {
  const list = dashFilter();
  if (!allCmts.length) return '<p class="mute">' + (db ? 'No comments in the library yet.' : 'Library storage is not reachable here.') + '</p>';
  if (!list.length) return '<p class="mute">Nothing matches these filters.</p>';
  const by = new Map(); for (const c of list) { const k = c.modelId || '?'; (by.get(k) || by.set(k, []).get(k)).push(c); }
  let h = '';
  for (const [mid, cs] of by) {
    const d = docs.find(x => x.id === mid);
    h += '<div class="mute" style="font-weight:600;margin:8px 0 2px">' + esc((cs[0].project || UNSORTED) + ' › ' + (d?.name || cs[0].modelName || 'Model')) + ' · ' + cs.length + '</div>';
    h += cs.slice(0, 200).map(c => { const s = statusOf(c); return '<div class="drow ' + s + '" data-dc="' + esc(c.id) + '"><span class="no">' + (c.n || '?') + '</span><button class="op" data-dgo="' + esc(c.id) + '"><b>' + esc((c.text || '').split('\n')[0].slice(0, 140) || '(no text)') + '</b><span>' + esc([s === 'review' ? 'To review' : ST[s], c.version ? 'V' + c.version : '', fmtDate(c.createdAt), c.assignee ? '→ ' + c.assignee : '', c.sheet ? 'on sheet ' + (c.sheet.number || c.sheet.name || '') : '', c.clash ? 'clash' : '', c.bcf ? 'from BCF' : ''].filter(Boolean).join(' · ')) + '</span></button><button class="ic" data-dlink="' + esc(c.id) + '" title="Copy a link that opens this comment">Link</button></div>'; }).join('');
  }
  return h;
}
function dashHtml() {
  const projs = [...new Set(allCmts.map(c => c.project || UNSORTED))].sort(), models = [...new Map(allCmts.filter(c => !dash.project || (c.project || UNSORTED) === dash.project).map(c => [c.modelId, docs.find(d => d.id === c.modelId)?.name || c.modelName || 'Model'])).entries()];
  const cnt = s => allCmts.filter(c => statusOf(c) === s).length, o = (v, l, cur) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>';
  const people = [...new Set([...team, ...allCmts.map(c => c.assignee).filter(Boolean)])];
  const mine = people.map(p => { const n = allCmts.filter(c => c.assignee === p && statusOf(c) !== 'closed').length; return n ? p + ' ' + n : ''; }).filter(Boolean).join(' · ');
  return '<h3>All comments</h3><p class="mute" style="margin:0 0 6px">' + cnt('open') + ' open · ' + cnt('review') + ' to review · ' + cnt('closed') + ' closed' + (mine ? '<br>Open by person: ' + esc(mine) : '') + '</p>' +
    '<div class="row"><select id="dproj" aria-label="Project">' + o('', 'All projects', dash.project) + projs.map(p => o(p, p, dash.project)).join('') + '</select><select id="dmodel" aria-label="Model">' + o('', 'All models', dash.model) + models.map(([id, n]) => o(id, n, dash.model)).join('') + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="dstat" aria-label="Status">' + Object.entries(STS).map(([k, l]) => o(k, l, dash.status)).join('') + '</select><select id="dwho" aria-label="Assigned to">' + o('', 'Anyone', dash.who) + o('-', 'Unassigned', dash.who) + people.map(p => o(p, p, dash.who)).join('') + '</select></div>' +
    '<div class="row" style="margin-top:4px"><input id="dq" type="search" placeholder="Search comment text" value="' + esc(dash.q || '') + '"></div>' +
    '<div id="dashlist">' + dashListHtml() + '</div>' +
    '<h3>Share and hand over</h3><div class="row"><button id="bcfx">Export BCF</button><label class="f" for="bcff" style="text-decoration:underline;cursor:pointer;font-size:13px">Import BCF…</label><input id="bcff" type="file" accept=".bcf,.bcfzip,.zip" hidden><button id="rptx">Issue report PDF</button></div>' +
    '<p class="mute">Export and the report use the comments listed above. BCF opens in Revizto, ACC, Navisworks and BIMcollab; imported topics become comments on the active model, matched by GlobalId.</p><div id="bcfmsg" class="mute"></div>' +
    '<h3>Team for assigning</h3><div class="row"><input id="teamin" value="' + esc(team.join(', ')) + '" aria-label="Team names, separated by commas"><button id="teamok">Save names</button></div>';
}
$('p-more').addEventListener('change', e => {
  const t = e.target, m = {dproj:'project', dmodel:'model', dstat:'status', dwho:'who'}[t.id];
  if (m) { dash[m] = t.value; if (m === 'project') dash.model = ''; store.set('dash', dash); renderMore(); }
  if (t.id === 'phonechk') setPhone(t.checked);
  if (t.id === 'bcff' && t.files[0]) importBcf(t.files[0]);
});
$('p-more').addEventListener('input', e => { if (e.target.id === 'dq') { dash.q = e.target.value; store.set('dash', dash); const l = $('dashlist'); if (l) l.innerHTML = dashListHtml(); } });
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('button,[data-dgo]') || e.target;
  if (t.dataset.dgo) { const c = allCmts.find(x => x.id === t.dataset.dgo); if (c) openComment(c); }
  else if (t.dataset.dlink) copyText(APP_URL + '#' + t.dataset.dlink, 'Link copied');
  else if (t.id === 'teamok') { team = $('teamin').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 30); store.set('team', team); toast('Team names saved on this device'); renderMore(); renderComments(); }
  else if (t.id === 'bcfx') exportBcf(dashFilter());
  else if (t.id === 'rptx') issueReport(dashFilter());
});

/* open a comment from anywhere: load its model if needed, then show it */
async function openComment(c) {
  const d = docs.find(x => x.id === c.modelId); if (!d) return toast('This comment\'s model is no longer in the library');
  const L = views.find(v => v.role === 'view' && v.doc.id === d.id);
  pendingCmt = c.id;
  if (!L) await openDoc(d);
  tryPendingCmt();
}
function tryPendingCmt() {
  if (!pendingCmt) return; const c = comments.find(x => x.id === pendingCmt); if (!c || !cmtModel(c)) return;
  pendingCmt = null; const s = statusOf(c);
  const show = {active:s !== 'closed', open:s === 'open', review:s === 'review', closed:s === 'closed', all:true}[cFilter];
  if (!show) { cFilter = 'all'; store.set('cfilter2', cFilter); }
  tab('cmts'); renderComments(); showComment(c);
}
async function openSelection(d, guids) {
  let L = views.find(v => v.role === 'view' && v.doc.id === d.id);
  if (!L) { await openDoc(d); L = views.find(v => v.role === 'view' && v.doc.id === d.id); }
  if (!L) return; const G = guidMap(L), keys = guids.map(g => G.get(g)?.key).filter(Boolean);
  setSel(keys); if (keys.length) fitSel(); toast(keys.length + ' of ' + guids.length + ' linked items found');
}
function selectionLink() {
  const by = new Map(); for (const k of sel) { const {L, id} = parseKey(k); if (L?.doc.id && L.role === 'view') (by.get(L) || by.set(L, []).get(L)).push(val(lineOf(L, id).GlobalId)); }
  if (!by.size) return toast('Select items of a library model first');
  const [L, gs] = [...by].sort((a, b) => b[1].length - a[1].length)[0];
  if (gs.length > 80) return toast('Links hold up to 80 items; save a selection set for bigger groups');
  copyText(APP_URL + '#sel-' + L.doc.id + '~' + gs.join(','), by.size > 1 ? 'Link copied (items of ' + (L.doc.name || 'one model') + ' only)' : 'Link copied');
}

/* ---------- assignees and links inside the Comments tab ---------- */
function asgSelect(c) { return '<select data-asg="' + esc(c.id) + '" aria-label="Assigned to" title="Assigned to" style="width:auto;min-height:30px;font-size:12px;padding:2px 6px"><option value="">Unassigned</option>' + [...new Set([...team, ...(c.assignee ? [c.assignee] : [])])].map(p => '<option' + (p === c.assignee ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select>'; }
$('p-cmts').addEventListener('change', async e => {
  const id = e.target.dataset?.asg; if (!id || !ensureDb()) return; const c = comments.find(x => x.id === id); if (!c) return;
  try { await db.doc('comments/' + id).update({assignee:e.target.value}); toast(e.target.value ? 'Assigned to ' + e.target.value : 'Unassigned'); } catch (err) { toast('Could not save: ' + err.message); }
});
$('p-cmts').addEventListener('click', e => { const t = e.target.closest('[data-clink]'); if (t) copyText(APP_URL + '#' + t.dataset.clink, 'Link copied'); });

/* ---------- export properties to CSV (opens in Excel) ---------- */
let exp = store.get('exp', {scope:'sel', props:true, qty:false});
function exportHtml() {
  return '<h3>Export properties to Excel (CSV)</h3><div class="row"><select id="xsc" aria-label="Items">' + scopeOptions(exp.scope) + '</select></div>' +
    '<label class="chk"><input type="checkbox" id="xprops"' + (exp.props ? ' checked' : '') + '> All property sets and quantities</label>' +
    '<label class="chk"><input type="checkbox" id="xqty"' + (exp.qty ? ' checked' : '') + '> Measured volume, surface area and size from the geometry</label>' +
    '<div class="row"><button id="xgo" class="on">Export CSV</button><button id="xlink">Copy link to selection</button></div><p class="mute">One row per element with its model, version, class, name, type, storey, GlobalId and the chosen columns.</p>';
}
$('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'xsc') exp.scope = t.value; else if (t.id === 'xprops') exp.props = t.checked; else if (t.id === 'xqty') exp.qty = t.checked; else return; store.set('exp', exp); });
$('p-more').addEventListener('click', e => { const t = e.target; if (t.id === 'xgo') exportCsv(); else if (t.id === 'xlink') selectionLink(); });
function exportCsv() {
  const keys = scopeKeys(exp.scope); if (!keys.length) return toast('No items in ' + scopeName(exp.scope).toLowerCase());
  const pk = new Set(); const rows = keys.map(k => { const {L, id} = parseKey(k), e = entryOf(k); if (exp.props) for (const p in e.props) pk.add(p); return {L, id, e, k}; });
  const pcols = [...pk].sort(), U = qUnits();
  const head = ['Model', 'Version', 'ExpressID', ...ATTRS.filter(a => a !== 'Model'), ...(exp.qty ? ['Volume (' + U.v + ')', 'Surface area (' + U.a + ')', 'Size X (' + U.l + ')', 'Size Y (' + U.l + ')', 'Size Z (' + U.l + ')'] : []), ...pcols];
  const out = [head, ...rows.map(({L, id, e, k}) => { const q = exp.qty ? meshQty(meshByKey.get(k)) : null; return [L.doc.name || '', 'V' + L.n, id, ...ATTRS.filter(a => a !== 'Model').map(a => e[a] ?? ''), ...(q ? [U.fv(q.vol), U.fa(q.area), U.fl(q.sx), U.fl(q.sy), U.fl(q.sz)] : []), ...pcols.map(p => e.props[p] ?? '')]; })];
  saveFile(fnSafe((active?.doc.name || 'model') + '_' + scopeName(exp.scope)) + '_' + today() + '.csv', toCsv(out), 'text/csv').then(ok => ok && toast(keys.length + ' rows exported'));
}

/* ---------- quantities ---------- */
const QK = {vol:['NetVolume', 'GrossVolume'], area:['NetSideArea', 'GrossSideArea', 'NetArea', 'GrossArea', 'NetSurfaceArea', 'GrossSurfaceArea', 'NetFootprintArea', 'GrossFootprintArea'], len:['Length']};
function qUnits() {
  const imp = units === 'ftin' || units === 'in', r = (x, d) => +x.toFixed(d);
  return imp ? {v:'ft³', a:'ft²', l:'ft', fv:x => r(x*35.3146667, 3), fa:x => r(x*10.7639104, 3), fl:x => r(x/0.3048, 3), rateU:'per ft²', rateK:10.7639104}
    : {v:'m³', a:'m²', l:'m', fv:x => r(x, 4), fa:x => r(x, 4), fl:x => r(x, 4), rateU:'per m²', rateK:1};
}
/* volume, surface area and size of one mesh, in metres, from its triangles (cached) */
function meshQty(m) {
  if (!m) return {vol:0, area:0, sx:0, sy:0, sz:0};
  if (m.userData.q) return m.userData.q;
  const p = m.geometry.attributes.position.array, ix = m.geometry.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  let vol = 0, area = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromArray(p, ix[i]*3); b.fromArray(p, ix[i+1]*3); c.fromArray(p, ix[i+2]*3);
    vol += a.dot(ab.copy(b).cross(c)) / 6; area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
  }
  const bb = m.geometry.boundingBox, s = bb.getSize(new THREE.Vector3());
  return m.userData.q = {vol:Math.abs(vol), area, sx:s.x, sy:s.z, sz:s.y};
}
let qto = store.get('qto', {scope:'vis', by:'Class', rate:''}), qtoRes = null;
function qtoHtml() {
  const U = qUnits(), flds = [...ATTRS.filter(a => a !== 'GlobalId'), ...fieldList().filter(f => !ATTRS.includes(f))];
  let h = '<h3>Quantity takeoff</h3><div class="row"><select id="qsc" aria-label="Items">' + scopeOptions(qto.scope) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">Group by</span><input id="qby" list="qbyl" value="' + esc(qto.by) + '" style="flex:1 1 140px"><datalist id="qbyl">' + flds.slice(0, 400).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">Pieces ' + U.rateU + ' (optional, e.g. bricks)</span><input id="qrate" inputmode="decimal" value="' + esc(qto.rate) + '" style="flex:0 1 90px"></div>' +
    '<div class="row" style="margin-top:6px"><button id="qgo" class="on">Count and measure</button>' + (qtoRes ? '<button id="qcsv">Export CSV</button>' : '') + '</div>';
  if (qtoRes) {
    const r = qtoRes, rate = +qto.rate || 0;
    h += '<p class="mute">' + r.n + ' items in ' + esc(r.name) + ', grouped by ' + esc(r.by) + '. Geometry figures are measured from the 3D shapes; IFC figures are summed from the file\'s quantity sets where they exist.</p><div class="qtab"><table class="kv qt"><tr><th>' + esc(r.by) + '</th><th>Count</th><th>Volume ' + U.v + '</th><th>Face area ' + U.a + '</th><th>IFC volume</th><th>IFC area</th><th>IFC length ' + U.l + '</th>' + (rate ? '<th>Pieces</th>' : '') + '</tr>' +
      r.rows.map((g, i) => '<tr data-qg="' + i + '"><td><button class="ic" data-qsel="' + i + '" title="Select these items">' + esc(g.v || '(none)') + '</button></td><td>' + g.n + '</td><td>' + U.fv(g.vol) + '</td><td>' + U.fa(g.face) + '</td><td>' + (g.ivol ? U.fv(g.ivol) : '') + '</td><td>' + (g.iarea ? U.fa(g.iarea) : '') + '</td><td>' + (g.ilen ? U.fl(g.ilen) : '') + '</td>' + (rate ? '<td>' + Math.ceil((g.iarea || g.face) * rate / U.rateK * (U.rateK === 1 ? 1 : 1)) + '</td>' : '') + '</tr>').join('') +
      '<tr class="tot"><td>Total</td><td>' + r.n + '</td><td>' + U.fv(r.rows.reduce((a, g) => a + g.vol, 0)) + '</td><td>' + U.fa(r.rows.reduce((a, g) => a + g.face, 0)) + '</td><td></td><td></td><td></td>' + (rate ? '<td></td>' : '') + '</tr></table></div>' +
      '<p class="mute">Face area is half the measured surface, which suits walls, slabs and panels. Pieces use the IFC area when the file has one, otherwise the face area.</p>';
  }
  return h;
}
function runQto() {
  const keys = scopeKeys(qto.scope); if (!keys.length) { qtoRes = null; renderMore(); return toast('No items in ' + scopeName(qto.scope).toLowerCase()); }
  const by = qto.by || 'Class', groups = new Map(), pick = (e, list) => { for (const n of list) for (const k in e.props) if (k.endsWith('.' + n)) { const v = num(e.props[k]); if (v != null) return v; } return 0; };
  for (const k of keys) {
    const e = entryOf(k), m = meshByKey.get(k), v = String((by === 'Class' ? m.userData.cls : fieldVal(e, by)) ?? ''), q = meshQty(m);
    const g = groups.get(v) || groups.set(v, {v, n:0, vol:0, face:0, ivol:0, iarea:0, ilen:0, keys:[]}).get(v);
    g.n++; g.vol += q.vol; g.face += q.area/2; g.ivol += pick(e, QK.vol); g.iarea += pick(e, QK.area); g.ilen += pick(e, QK.len); g.keys.push(k);
  }
  qtoRes = {by, name:scopeName(qto.scope).toLowerCase(), n:keys.length, rows:[...groups.values()].sort((a, b) => String(a.v).localeCompare(String(b.v), undefined, {numeric:true}))};
  renderMore();
}
$('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'qsc') qto.scope = t.value; else if (t.id === 'qby') qto.by = t.value; else if (t.id === 'qrate') qto.rate = t.value; else return; store.set('qto', qto); });
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('button') || e.target;
  if (t.id === 'qgo') { qto.by = $('qby').value || 'Class'; qto.rate = $('qrate').value; store.set('qto', qto); runQto(); }
  else if (t.dataset.qsel && qtoRes) { setSel(qtoRes.rows[+t.dataset.qsel].keys); fitSel(); }
  else if (t.id === 'qcsv' && qtoRes) {
    const U = qUnits(), rate = +qto.rate || 0;
    const rows = [[qtoRes.by, 'Count', 'Volume (' + U.v + ')', 'Face area (' + U.a + ')', 'IFC volume (' + U.v + ')', 'IFC area (' + U.a + ')', 'IFC length (' + U.l + ')', ...(rate ? ['Pieces'] : [])],
      ...qtoRes.rows.map(g => [g.v, g.n, U.fv(g.vol), U.fa(g.face), g.ivol ? U.fv(g.ivol) : '', g.iarea ? U.fa(g.iarea) : '', g.ilen ? U.fl(g.ilen) : '', ...(rate ? [Math.ceil((g.iarea || g.face) * rate / U.rateK)] : [])])];
    saveFile(fnSafe('Quantities_' + (active?.doc.name || '') + '_by_' + qtoRes.by) + '_' + today() + '.csv', toCsv(rows), 'text/csv');
  }
});

/* ---------- clash detection between models or groups ---------- */
let clash = store.get('clash', {a:'', b:'', kind:'hard', tol:'10', gap:'50'}), clashRes = null, clashJob = null;
const mmToM = (v, d) => { const x = parseFloat(v); return isFinite(x) && x >= 0 ? x / 1000 : d; };
function clashHtml() {
  const vs = views.filter(v => v.role === 'view');
  if (!clash.a || !scopeOk(clash.a)) clash.a = vs[0] ? 'm:' + vs[0].k : 'vis';
  if (!clash.b || !scopeOk(clash.b)) clash.b = vs[1] ? 'm:' + vs[1].k : clash.a;
  let h = '<h3>Clash detection</h3><p class="mute" style="margin:0 0 6px">Load two or more models together (a coordination model), or pick groups below. Items in both groups are not tested against themselves.</p>' +
    '<div class="row"><span class="mute" style="width:20px">A</span><select id="cka" style="flex:1">' + scopeOptions(clash.a) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute" style="width:20px">B</span><select id="ckb" style="flex:1">' + scopeOptions(clash.b) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="ckk" style="flex:1"><option value="hard"' + (clash.kind === 'hard' ? ' selected' : '') + '>Hard: solids cut into each other</option><option value="clear"' + (clash.kind === 'clear' ? ' selected' : '') + '>Clearance: closer than a gap</option></select></div>' +
    '<div class="row" style="margin-top:4px">' + (clash.kind === 'hard' ? '<span class="mute">Ignore overlaps up to (mm)</span><input id="cktol" inputmode="decimal" value="' + esc(clash.tol) + '" style="flex:0 1 80px">' : '<span class="mute">Report items closer than (mm)</span><input id="ckgap" inputmode="decimal" value="' + esc(clash.gap) + '" style="flex:0 1 80px">') + '</div>' +
    '<div class="row" style="margin-top:6px">' + (clashJob ? '<button id="ckstop" class="danger">Stop</button><span class="mute" id="ckprog">' + esc(clashJob.msg || 'Working…') + '</span>' : '<button id="ckgo" class="on">Run clash test</button>') + '</div>';
  if (clashRes && !clashJob) {
    const r = clashRes;
    h += '<p class="mute">' + r.rows.length + ' clash' + (r.rows.length === 1 ? '' : 'es') + ' found between ' + esc(r.an) + ' and ' + esc(r.bn) + (r.capped ? ' (very dense items were sampled, so a few may be missed)' : '') + '.</p>';
    if (r.rows.length) h += '<div class="row"><button id="ckall">Select all</button><button id="ckcsv">Export CSV</button></div>' + r.rows.slice(0, 300).map((x, i) => {
      const A = meshByKey.get(x.a), B = meshByKey.get(x.b);
      return '<div class="drow' + (x.cmt ? ' done' : '') + '"><span class="no">' + (i+1) + '</span><button class="op" data-ckgo="' + i + '"><b>' + esc(nmOf(x.a)) + ' × ' + esc(nmOf(x.b)) + '</b><span>' + esc((A?.userData.cls || '') + ' × ' + (B?.userData.cls || '') + ' · ' + clashWord(x)) + '</span></button><button class="ic" data-ckc="' + i + '" title="Save this clash as a comment"' + (x.cmt ? ' disabled' : '') + '>' + (x.cmt ? '#' + x.cmt : 'Comment') + '</button></div>';
    }).join('') + (r.rows.length > 300 ? '<p class="mute">First 300 listed; the CSV has all.</p>' : '');
  }
  return h;
}
const scopeOk = sc => sc === 'sel' || sc === 'vis' || sc === 'find' || (sc.startsWith('m:') && views.some(v => v.k === +sc.slice(2))) || (sc.startsWith('s:') && sets.some(s => s.id === sc.slice(2)));
const nmOf = k => { const {L, id} = parseKey(k); return L ? nameOf(L, id) : '?'; };
const clashWord = x => x.kind === 'inside' ? 'one is inside the other' : x.kind === 'hard' ? 'intersects' : 'gap ' + fmtLen(x.d);
/* triangles of a mesh in true world position (temporary moves and explode ignored) */
function worldTris(m, cache) {
  let t = cache.get(m); if (t) return t;
  const p = m.geometry.attributes.position.array, ix = m.geometry.index.array, M = m.parent.matrixWorld, v = new THREE.Vector3(), w = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { v.fromArray(p, i).applyMatrix4(M); w[i] = v.x; w[i+1] = v.y; w[i+2] = v.z; }
  t = {p:w, ix, box:m.geometry.boundingBox.clone().applyMatrix4(M)}; cache.set(m, t); return t;
}
/* tolerance-aware triangle–triangle intersection: each triangle must cross the other's plane by more than tol on both sides */
const _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3(), _D = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
function triSide(P, a, b, c, n, tol, out) {
  const d0 = n.x*(P[a]-out.ox) + n.y*(P[a+1]-out.oy) + n.z*(P[a+2]-out.oz), d1 = n.x*(P[b]-out.ox) + n.y*(P[b+1]-out.oy) + n.z*(P[b+2]-out.oz), d2 = n.x*(P[c]-out.ox) + n.y*(P[c+1]-out.oy) + n.z*(P[c+2]-out.oz);
  out.d0 = d0; out.d1 = d1; out.d2 = d2;
  return Math.max(d0, d1, d2) > tol && Math.min(d0, d1, d2) < -tol;
}
function triInterval(P, ids, d, D) {
  let lo = Infinity, hi = -Infinity; const pr = ids.map(i => D.x*P[i] + D.y*P[i+1] + D.z*P[i+2]);
  for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-12) { lo = Math.min(lo, pr[i]); hi = Math.max(hi, pr[i]); } for (let j = i+1; j < 3; j++) if (d[i]*d[j] < 0) { const t = pr[i] + (pr[j]-pr[i]) * d[i] / (d[i]-d[j]); lo = Math.min(lo, t); hi = Math.max(hi, t); } }
  return [lo, hi];
}
function trisCross(P, a, Q, b, tol) {
  const a0 = a[0], a1 = a[1], a2 = a[2], b0 = b[0], b1 = b[1], b2 = b[2];
  _e1.set(P[a1]-P[a0], P[a1+1]-P[a0+1], P[a1+2]-P[a0+2]); _e2.set(P[a2]-P[a0], P[a2+1]-P[a0+1], P[a2+2]-P[a0+2]); _n1.crossVectors(_e1, _e2); let l = _n1.length(); if (l < 1e-14) return false; _n1.multiplyScalar(1/l);
  const s = {ox:P[a0], oy:P[a0+1], oz:P[a0+2]}; if (!triSide(Q, b0, b1, b2, _n1, tol, s)) return false; const dB = [s.d0, s.d1, s.d2];
  _e1.set(Q[b1]-Q[b0], Q[b1+1]-Q[b0+1], Q[b1+2]-Q[b0+2]); _e2.set(Q[b2]-Q[b0], Q[b2+1]-Q[b0+1], Q[b2+2]-Q[b0+2]); _n2.crossVectors(_e1, _e2); l = _n2.length(); if (l < 1e-14) return false; _n2.multiplyScalar(1/l);
  const t = {ox:Q[b0], oy:Q[b0+1], oz:Q[b0+2]}; if (!triSide(P, a0, a1, a2, _n2, tol, t)) return false; const dA = [t.d0, t.d1, t.d2];
  _D.crossVectors(_n1, _n2); if (_D.lengthSq() < 1e-16) return false;
  const [l1, h1] = triInterval(P, a, dA, _D), [l2, h2] = triInterval(Q, b, dB, _D);
  return Math.min(h1, h2) - Math.max(l1, l2) > 1e-9;
}
const triIn = (T, box) => { const out = []; const P = T.p, ix = T.ix; for (let i = 0; i < ix.length; i += 3) { const a = ix[i]*3, b = ix[i+1]*3, c = ix[i+2]*3;
  if (Math.max(P[a], P[b], P[c]) < box.min.x || Math.min(P[a], P[b], P[c]) > box.max.x || Math.max(P[a+1], P[b+1], P[c+1]) < box.min.y || Math.min(P[a+1], P[b+1], P[c+1]) > box.max.y || Math.max(P[a+2], P[b+2], P[c+2]) < box.min.z || Math.min(P[a+2], P[b+2], P[c+2]) > box.max.z) continue; out.push([a, b, c]); } return out; };
/* point inside a closed mesh: count crossings of a ray along +x */
function pointInside(x, y, z, T) {
  const P = T.p, ix = T.ix; let n = 0;
  if (x > T.box.max.x || x < T.box.min.x || y < T.box.min.y || y > T.box.max.y || z < T.box.min.z || z > T.box.max.z) return false;
  const yy = y + 1.37e-7, zz = z + 2.11e-7;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i]*3, b = ix[i+1]*3, c = ix[i+2]*3, ay = P[a+1]-yy, az = P[a+2]-zz, by = P[b+1]-yy, bz = P[b+2]-zz, cy = P[c+1]-yy, cz = P[c+2]-zz;
    const w0 = by*cz - bz*cy, w1 = cy*az - cz*ay, w2 = ay*bz - az*by;
    if (!((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue; const s = w0 + w1 + w2; if (!s) continue;
    if ((w0*P[a] + w1*P[b] + w2*P[c]) / s > x) n++;
  }
  return n % 2 === 1;
}
const TRI = new THREE.Triangle(), _q = new THREE.Vector3(), _cp = new THREE.Vector3();
function minGap(TA, TB, box, cap) { // smallest vertex-to-triangle distance, both ways, inside the shared box
  let best = Infinity, work = 0, capped = false;
  const run = (S, T) => { const tri = triIn(T, box), P = S.p, Q = T.p;
    for (let i = 0; i < P.length; i += 3) { if (P[i] < box.min.x || P[i] > box.max.x || P[i+1] < box.min.y || P[i+1] > box.max.y || P[i+2] < box.min.z || P[i+2] > box.max.z) continue; _q.set(P[i], P[i+1], P[i+2]);
      for (const [a, b, c] of tri) { if (++work > cap) { capped = true; return; } TRI.a.set(Q[a], Q[a+1], Q[a+2]); TRI.b.set(Q[b], Q[b+1], Q[b+2]); TRI.c.set(Q[c], Q[c+1], Q[c+2]); TRI.closestPointToPoint(_q, _cp); const d = _cp.distanceTo(_q); if (d < best) best = d; } } };
  run(TA, TB); run(TB, TA); return {d:best, capped};
}
function clashPair(TA, TB, kind, tol, gap, cap) {
  const box = TA.box.clone().expandByScalar(kind === 'clear' ? gap : 0).intersect(TB.box.clone().expandByScalar(kind === 'clear' ? gap : 0)); if (box.isEmpty()) return null;
  const ta = triIn(TA, box), tb = triIn(TB, box); let capped = false;
  if (ta.length && tb.length) {
    const tol2 = kind === 'hard' ? tol : 0; let work = 0;
    outer: for (const a of ta) for (const b of tb) { if (++work > cap) { capped = true; break outer; } if (trisCross(TA.p, a, TB.p, b, tol2)) return {kind:'hard', d:0, capped}; }
  }
  const inA = TB.box.containsBox(TA.box) && pointInside(TA.p[0], TA.p[1], TA.p[2], TB), inB = !inA && TA.box.containsBox(TB.box) && pointInside(TB.p[0], TB.p[1], TB.p[2], TA);
  if (inA || inB) return {kind:'inside', d:0, capped};
  if (kind === 'hard') { /* faces that only meet along shared edges (e.g. two elements of equal height overlapping): test points inside the overlap */
    const ov = TA.box.clone().intersect(TB.box), sz = ov.getSize(new THREE.Vector3());
    if (!ov.isEmpty() && sz.x > tol && sz.y > tol && sz.z > tol) {
      for (const f of [[.5,.5,.5],[.25,.25,.25],[.75,.25,.25],[.25,.75,.25],[.75,.75,.25],[.25,.25,.75],[.75,.25,.75],[.25,.75,.75],[.75,.75,.75]]) {
        const x = ov.min.x + sz.x*f[0], y = ov.min.y + sz.y*f[1], z = ov.min.z + sz.z*f[2];
        if (pointInside(x, y, z, TA) && pointInside(x, y, z, TB)) return {kind:'hard', d:0, capped};
      }
    }
  }
  if (kind === 'clear') { const g = minGap(TA, TB, box, cap); if (g.d < gap) return {kind:'clear', d:g.d, capped:capped || g.capped}; }
  return capped ? {none:true, capped} : null;
}
async function runClash() {
  const A = scopeKeys(clash.a), B = scopeKeys(clash.b); if (!A.length || !B.length) return toast('Group ' + (!A.length ? 'A' : 'B') + ' has no items');
  const tol = mmToM(clash.tol, 0.01), gap = mmToM(clash.gap, 0.05), kind = clash.kind, pad = kind === 'clear' ? gap : 0, cache = new Map();
  const bx = k => { const m = meshByKey.get(k); return m.geometry.boundingBox.clone().applyMatrix4(m.parent.matrixWorld).expandByScalar(pad/2); };
  const la = A.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x), lb = B.map(k => ({k, b:bx(k)})).sort((x, y) => x.b.min.x - y.b.min.x);
  const pairs = [], seen = new Set(); let j0 = 0;
  for (const a of la) { while (j0 < lb.length && lb[j0].b.max.x < a.b.min.x - 50) j0++;
    for (let j = j0; j < lb.length && lb[j].b.min.x <= a.b.max.x; j++) { const b = lb[j]; if (b.b.max.x < a.b.min.x || a.k === b.k || !a.b.intersectsBox(b.b)) continue; const id = a.k < b.k ? a.k + '|' + b.k : b.k + '|' + a.k; if (seen.has(id)) continue; seen.add(id); pairs.push([a.k, b.k]); } }
  clashJob = {stop:false, msg:'Testing ' + pairs.length + ' close pairs…'}; clashRes = null; renderMore();
  const rows = []; let capped = false, t0 = performance.now();
  for (let i = 0; i < pairs.length; i++) {
    if (clashJob.stop) break;
    const [ka, kb] = pairs[i], r = clashPair(worldTris(meshByKey.get(ka), cache), worldTris(meshByKey.get(kb), cache), kind, tol, gap, 2e6);
    if (r?.capped) capped = true; if (r && !r.none) rows.push({a:ka, b:kb, kind:r.kind, d:r.d});
    if (performance.now() - t0 > 30) { clashJob.msg = 'Tested ' + (i+1) + ' of ' + pairs.length + ' close pairs · ' + rows.length + ' found'; const pg = $('ckprog'); if (pg) pg.textContent = clashJob.msg; await sleep(0); t0 = performance.now(); }
  }
  const stopped = clashJob.stop; clashJob = null;
  clashRes = {rows, capped, an:scopeName(clash.a), bn:scopeName(clash.b), kind, at:nowISO()};
  renderMore(); toast((stopped ? 'Stopped · ' : '') + rows.length + ' clash' + (rows.length === 1 ? '' : 'es') + ' found');
}
function showClash(x) { setSel([x.a, x.b]); fitBox(boxOf([x.a, x.b])); }
async function clashComment(i) {
  const x = clashRes.rows[i]; if (!x || !ensureDb()) return; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) return toast('Those items are no longer loaded');
  const LA = A.userData.L, LB = B.userData.L, L = LA.doc.id ? LA : LB.doc.id ? LB : null; if (!L) return toast('Comments need a model saved in the library');
  showClash(x); await sleep(450);
  let images = []; try { const b = await captureCanvas('image/jpeg', 0.9); if (b && assets) { const a = await assets.upload(b); images = [{assetId:a.id, name:'clash.jpg'}]; } } catch {}
  const ra = elRec(LA, A.userData.id), rb = elRec(LB, B.userData.id), els = [ra, rb].filter((e, k) => (k ? LB : LA) === L);
  const text = 'Clash (' + clashWord(x) + '): ' + (ra.name || ra.cls) + ' [' + ra.cls + ', ' + (LA.doc.name || '') + ' V' + LA.n + ', GUID ' + ra.guid + '] × ' + (rb.name || rb.cls) + ' [' + rb.cls + ', ' + (LB.doc.name || '') + ' V' + LB.n + ', GUID ' + rb.guid + ']. Please resolve.';
  const n = Math.max(nextN(L.doc.id), L === active ? comments.reduce((m, c) => Math.max(m, c.n || 0), 0) + 1 : 0);
  try {
    await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver?.fileName || '', n, text, status:'open', images, elements:els, elementCount:els.length,
      camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, clash:{kind:x.kind, gapMm:+(x.d*1000).toFixed(1), a:{model:LA.doc.id || '', guid:ra.guid}, b:{model:LB.doc.id || '', guid:rb.guid}}, createdAt:nowISO()});
    x.cmt = n; toast('Saved as comment #' + n + ' on ' + (L.doc.name || 'the model')); renderMore();
  } catch (err) { toast('Could not save: ' + err.message); }
}
$('p-more').addEventListener('change', e => { const t = e.target, m = {cka:'a', ckb:'b', ckk:'kind', cktol:'tol', ckgap:'gap'}[t.id]; if (!m) return; clash[m] = t.value; store.set('clash', clash); if (m === 'kind') renderMore(); });
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('button') || e.target;
  if (t.id === 'ckgo') { if ($('cktol')) clash.tol = $('cktol').value; if ($('ckgap')) clash.gap = $('ckgap').value; store.set('clash', clash); runClash(); }
  else if (t.id === 'ckstop' && clashJob) clashJob.stop = true;
  else if (t.dataset.ckgo && clashRes) showClash(clashRes.rows[+t.dataset.ckgo]);
  else if (t.dataset.ckc && clashRes) { t.disabled = true; clashComment(+t.dataset.ckc); }
  else if (t.id === 'ckall' && clashRes) { setSel([...new Set(clashRes.rows.flatMap(x => [x.a, x.b]))]); fitSel(); }
  else if (t.id === 'ckcsv' && clashRes) {
    const r = (k) => { const {L, id} = parseKey(k); const e = L ? elRec(L, id) : {}; return [L?.doc.name || '', L ? 'V' + L.n : '', e.cls || '', e.name || '', e.guid || '']; };
    saveFile('Clashes_' + fnSafe(clashRes.an + '_vs_' + clashRes.bn) + '_' + today() + '.csv', toCsv([['#', 'Result', 'Gap (mm)', 'A model', 'A version', 'A class', 'A name', 'A GlobalId', 'B model', 'B version', 'B class', 'B name', 'B GlobalId', 'Comment'], ...clashRes.rows.map((x, i) => [i+1, clashWord(x), x.kind === 'clear' ? +(x.d*1000).toFixed(1) : 0, ...r(x.a), ...r(x.b), x.cmt ? '#' + x.cmt : ''])]), 'text/csv');
  }
});

