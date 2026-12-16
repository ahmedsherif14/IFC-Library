'use strict';
/* comments/dashboard.js: comments dashboard, assignees, links, HTML / CSV export */

/* ================= more tools: comments dashboard, links, assignees, export, quantities, clashes, BCF, report,
   walk, sequence, explode, phone mode, sheets side by side. Everything here reads the library; it writes only
   comments (new ones, or the assignee field) when you press a button that says so. ================= */
const APP_URL = 'https://claude.ai/artifact/Dy1BUovAjm39Btuvgw1qLV';

let pendingCmt = null;

let moreSec;

function wire_comments_dashboard() {
  moreSec = store.get('moreSec', 'dash');
  dash = {level:'', room:'', ...store.get('dash', {project:'', model:'', status:'active', who:'', q:''})};
  $('p-more').addEventListener('click', e => { const t = e.target.closest('[data-msec]'); if (t) { moreSec = t.dataset.msec; store.set('moreSec', moreSec); renderMore(); } });
  $('p-more').addEventListener('change', e => {
    const t = e.target, m = {dproj:'project', dmodel:'model', dstat:'status', dwho:'who', dlev:'level', droom:'room'}[t.id];
    if (m) { dash[m] = t.value; if (m === 'project') dash.model = ''; if (m === 'level') dash.room = ''; store.set('dash', dash); renderMore(); }
    if (t.id === 'phonechk') setPhone(t.checked);
    if (t.id === 'bcff' && t.files[0]) { importBcf(t.files[0]); t.value = ''; }
  });
  $('p-more').addEventListener('input', e => { if (e.target.id === 'dq') { dash.q = e.target.value; store.set('dash', dash); const l = $('dashlist'); if (l) l.innerHTML = dashListHtml(); } });
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('button,[data-dgo]') || e.target;
    if (t.dataset.dgo) { const c = allCmts.find(x => x.id === t.dataset.dgo); if (c) openComment(c); }
    else if (t.dataset.dlink) copyText(APP_URL + '#' + t.dataset.dlink, 'Link copied');
    else if (t.id === 'teamok') { team = $('teamin').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 30); store.set('team', team); toast('Team names saved on this device'); renderMore(); renderComments(); }
    else if (t.id === 'bcfx') exportBcf(dashFilter());
    else if (t.id === 'bcfi') $('bcff')?.click();
    else if (t.id === 'rptx') issueReport(dashFilter());
    else if (t.id === 'dcsv') dashCsv(dashFilter());
  });
  $('p-cmts').addEventListener('change', async e => {
    const id = e.target.dataset?.asg; if (!id || !ensureDb()) return; const c = comments.find(x => x.id === id); if (!c) return;
    try { await db.doc('comments/' + id).update({assignee:e.target.value}); toast(e.target.value ? 'Assigned to ' + e.target.value : 'Unassigned'); } catch (err) { toast('Could not save: ' + err.message); }
  });
  $('p-cmts').addEventListener('click', e => { const t = e.target.closest('[data-clink]'); if (t) copyText(APP_URL + '#' + t.dataset.clink, 'Link copied'); });
  exp = store.get('exp', {scope:'sel', props:true, qty:false});
  $('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'xsc') exp.scope = t.value; else if (t.id === 'xprops') exp.props = t.checked; else if (t.id === 'xqty') exp.qty = t.checked; else return; store.set('exp', exp); });
  $('p-more').addEventListener('click', e => { const t = e.target; if (t.id === 'xgo') exportCsv(); else if (t.id === 'xlink') selectionLink(); });
}

let dash;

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
    if (dash.level === '-' ? c.loc?.level : dash.level && c.loc?.level !== dash.level) return false;
    if (dash.room && !(c.loc?.rooms || []).includes(dash.room)) return false;
    if (q && !((c.text || '') + ' ' + (c.modelName || '') + ' ' + (c.assignee || '') + ' ' + cmtLocText(c) + ' ' + threadOf(c).map(m => m.text).join(' ')).toLowerCase().includes(q)) return false;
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
    h += cs.slice(0, 200).map(c => { const s = statusOf(c); return '<div class="drow ' + s + '" data-dc="' + esc(c.id) + '"><span class="no">' + (c.n || '?') + '</span><button class="op" data-dgo="' + esc(c.id) + '"><b>' + esc((c.text || '').split('\n')[0].slice(0, 140) || '(no text)') + '</b><span>' + esc([s === 'review' ? 'To review' : ST[s], c.version ? 'V' + c.version : '', fmtDate(c.createdAt), c.assignee ? '→ ' + c.assignee : '', cmtLocText(c), c.sheet ? 'on sheet ' + (c.sheet.number || c.sheet.name || '') : '', c.clash ? 'clash' : '', c.bcf ? 'from BCF' : ''].filter(Boolean).join(' · ')) + '</span></button><button class="ic" data-dlink="' + esc(c.id) + '" title="Copy a link that opens this comment">Link</button></div>'; }).join('');
  }
  return h;
}

function dashHtml() {
  const projs = [...new Set(allCmts.map(c => c.project || UNSORTED))].sort(), models = [...new Map(allCmts.filter(c => !dash.project || (c.project || UNSORTED) === dash.project).map(c => [c.modelId, docs.find(d => d.id === c.modelId)?.name || c.modelName || 'Model'])).entries()];
  const cnt = s => allCmts.filter(c => statusOf(c) === s).length, o = (v, l, cur) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>';
  const people = [...new Set([...team, ...allCmts.map(c => c.assignee).filter(Boolean)])];
  const inScope = allCmts.filter(c => (!dash.project || (c.project || UNSORTED) === dash.project) && (!dash.model || c.modelId === dash.model));
  const levels = [...new Set(inScope.map(c => c.loc?.level).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));
  const rooms = [...new Set(inScope.filter(c => !dash.level || c.loc?.level === dash.level).flatMap(c => c.loc?.rooms || []))].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));
  const mine = people.map(p => { const n = allCmts.filter(c => c.assignee === p && statusOf(c) !== 'closed').length; return n ? p + ' ' + n : ''; }).filter(Boolean).join(' · ');
  return '<h3>All comments</h3><p class="mute" style="margin:0 0 6px">' + cnt('open') + ' open · ' + cnt('review') + ' to review · ' + cnt('closed') + ' closed' + (mine ? '<br>Open by person: ' + esc(mine) : '') + '</p>' +
    '<div class="row"><select id="dproj" aria-label="Project">' + o('', 'All projects', dash.project) + projs.map(p => o(p, p, dash.project)).join('') + '</select><select id="dmodel" aria-label="Model">' + o('', 'All models', dash.model) + models.map(([id, n]) => o(id, n, dash.model)).join('') + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="dstat" aria-label="Status">' + Object.entries(STS).map(([k, l]) => o(k, l, dash.status)).join('') + '</select><select id="dwho" aria-label="Assigned to">' + o('', 'Anyone', dash.who) + o('-', 'Unassigned', dash.who) + people.map(p => o(p, p, dash.who)).join('') + '</select></div>' +
    (levels.length ? '<div class="row" style="margin-top:4px"><select id="dlev" aria-label="Level">' + o('', 'All levels', dash.level) + o('-', 'No level', dash.level) + levels.map(l => o(l, l, dash.level)).join('') + '</select><select id="droom" aria-label="Room">' + o('', 'All rooms', dash.room) + rooms.map(r => o(r, r, dash.room)).join('') + '</select></div>' : '') +
    '<div class="row" style="margin-top:4px"><input id="dq" type="search" placeholder="Search comment text" value="' + esc(dash.q || '') + '"></div>' +
    '<div id="dashlist">' + dashListHtml() + '</div>' +
    '<h3>Share and hand over</h3><div class="row"><button id="bcfx">Export BCF</button><button id="bcfi" title="Add the topics of a BCF file as comments on the open model">Import BCF…</button><input id="bcff" type="file" accept=".bcf,.bcfzip,.zip" hidden><button id="rptx">Issue report PDF</button><button id="dcsv" title="The comments listed above as a spreadsheet">List CSV</button></div>' +
    '<p class="mute">Export and the report use the comments listed above. BCF opens in Revizto, ACC, Navisworks and BIMcollab; imported topics become comments on the active model, matched by GlobalId.</p><div id="bcfmsg" class="mute"></div>' +
    '<h3>Team for assigning</h3><div class="row"><input id="teamin" value="' + esc(team.join(', ')) + '" aria-label="Team names, separated by commas"><button id="teamok">Save names</button></div>';
}

/* the listed comments as a CSV (Excel): one row per comment with its level and rooms */
function dashCsv(list) {
  if (!list.length) return toast('No comments in this list');
  const rows = [['#', 'Project', 'Model', 'Version', 'Status', 'Comment', 'Assigned to', 'Level', 'Rooms', 'Items', 'Created', 'Replies', 'Link'],
    ...list.map(c => [c.n || '', c.project || UNSORTED, c.modelName || '', c.version ? 'V' + c.version : '', statusOf(c) === 'review' ? 'To review' : ST[statusOf(c)], c.text || '', c.assignee || '', c.loc?.level || '', (c.loc?.rooms || []).join('; '), c.elementCount || (c.elements || []).length, c.createdAt || '', threadOf(c).length, APP_URL + '#' + c.id])];
  saveFile(fnSafe('Comments_' + (dash.project || 'all')) + '_' + today() + '.csv', toCsv(rows), 'text/csv').then(ok => ok && toast(list.length + ' comments exported'));
}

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
function asgSelect(c) { return '<select data-asg="' + esc(c.id) + '" aria-label="Assigned to" title="Assigned to" style="width:auto"><option value="">Unassigned</option>' + [...new Set([...team, ...(c.assignee ? [c.assignee] : [])])].map(p => '<option' + (p === c.assignee ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select>'; }

/* ---------- export properties to CSV (opens in Excel) ---------- */
let exp;

function wire_comments_dashboard_2() {
  $('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'qsc') qto.scope = t.value; else if (t.id === 'qby') qto.by = t.value; else if (t.id === 'qrate') qto.rate = t.value; else return; store.set('qto', qto); });
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('button') || e.target;
    if (t.id === 'qgo') { qto.by = $('qby').value || 'Class'; qto.rate = $('qrate').value; store.set('qto', qto); runQto(); }
    else if (t.dataset.qsel && qtoRes) { setSel(qtoRes.rows[+t.dataset.qsel].keys); fitSel(); }
    else if (t.id === 'qcsv' && qtoRes) {
      const U = qUnits(), rate = +qto.rate || 0;
      const rows = [[qtoRes.by, 'Count', 'Volume (' + U.v + ')', 'Face area (' + U.a + ')', 'IFC volume (' + U.v + ')', 'IFC area (' + U.a + ')', 'IFC length (' + U.l + ')', ...(rate ? ['Pieces'] : [])],
        ...qtoRes.rows.map(g => [g.v, g.n, U.fv(g.vol), U.fa(g.face), g.ivol ? U.fv(g.ivol) : '', g.iarea ? U.fa(g.iarea) : '', g.ilen ? U.fl(g.ilen) : '', ...(rate ? [qPieces(g, rate)] : [])])];
      saveFile(fnSafe('Quantities_' + (active?.doc.name || '') + '_by_' + qtoRes.by) + '_' + today() + '.csv', toCsv(rows), 'text/csv');
    }
  });
}

function wire_comments_dashboard_3() {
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
}

function wire_comments_dashboard_4() {
  $('p-more').addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'r3ckmode') { R3.ck.mode = t.value; r3Put('ckui', R3.ck); }
    else if (t.id === 'r3ckbox') { R3.ck.box = t.checked; r3Put('ckui', R3.ck); }
    else if (t.id === 'r3ckgrp') { R3.ck.group = t.value; r3Put('ckui', R3.ck); renderMore(); }
    else if (t.id === 'cka' || t.id === 'ckb') { const s = r3Get('ckpair', {})[r3PairKey()]; if (s) { Object.assign(clash, s); store.set('clash', clash); toast('Using the settings last used for this pair'); } renderMore(); }
  });
}

function exportHtml() {
  return '<h3>Export properties to Excel (CSV)</h3><div class="row"><select id="xsc" aria-label="Items">' + scopeOptions(exp.scope) + '</select></div>' +
    '<label class="chk"><input type="checkbox" id="xprops"' + (exp.props ? ' checked' : '') + '> All property sets and quantities</label>' +
    '<label class="chk"><input type="checkbox" id="xqty"' + (exp.qty ? ' checked' : '') + '> Measured volume, surface area and size from the geometry</label>' +
    '<div class="row"><button id="xgo" class="on">Export CSV</button><button id="xlink">Copy link to selection</button></div><p class="mute">One row per element with its model, version, class, name, type, storey, GlobalId and the chosen columns.</p>' +
    '<h3>COBie spreadsheet</h3><p class="mute" style="margin:0 0 6px">COBie 2.4 (Excel) from the visible models: facility, floors, spaces, zones, systems, types, components and their attributes. Fields the model does not hold are written as n/a.</p>' +
    '<div class="r3row"><input id="r3cbe" type="email" placeholder="Your email (for CreatedBy)" value="' + esc(R3.cobie.email) + '" style="flex:1 1 160px"><input id="r3cbc" placeholder="Company" value="' + esc(R3.cobie.company) + '" style="flex:1 1 120px"></div>' +
    '<label class="chk"><input type="checkbox" id="r3cba"' + (R3.cobie.all ? ' checked' : '') + '> Every element as a component (not just doors, windows, furniture and equipment)</label><div class="row"><button id="r3cbgo" class="on">Export COBie</button></div>';
}

function exportCsv() {
  const keys = scopeKeys(exp.scope); if (!keys.length) return toast('No items in ' + scopeName(exp.scope).toLowerCase());
  const c = r3IfsCur();
  if (c.useCols && (c.cols || []).length) { /* only the columns picked in the property chooser */
    const head = ['Model', 'Version', 'GlobalId', 'Name', 'Class', ...c.cols.map(x => r3Friendly(x.includes('.') ? x.slice(x.indexOf('.') + 1) : x) + (x.includes('.') ? ' (' + x.slice(0, x.indexOf('.')) + ')' : ''))];
    const out = [head, ...keys.map(k => { const {L} = parseKey(k), e = entryOf(k); return [L?.doc.name || '', 'V' + (L?.n ?? ''), e.GlobalId || '', e.Name || '', e.Class || '', ...c.cols.map(x => fieldVal(e, x) ?? '')]; })];
    saveFile(fnSafe((active?.doc.name || 'model') + '_' + scopeName(exp.scope)) + '_' + today() + '.csv', toCsv(out), 'text/csv').then(ok => ok && toast(keys.length + ' rows exported with ' + c.cols.length + ' chosen columns'));
    return;
  }
  const pk = new Set(); const rows = keys.map(k => { const {L, id} = parseKey(k), e = entryOf(k); if (exp.props) for (const p in e.props) pk.add(p); return {L, id, e, k}; });
  const pcols = [...pk].sort(), U = qUnits();
  const head = ['Model', 'Version', 'ExpressID', ...ATTRS.filter(a => a !== 'Model'), ...(exp.qty ? ['Volume (' + U.v + ')', 'Surface area (' + U.a + ')', 'Size X (' + U.l + ')', 'Size Y (' + U.l + ')', 'Size Z (' + U.l + ')'] : []), ...pcols];
  const out = [head, ...rows.map(({L, id, e, k}) => { const q = exp.qty ? meshQty(meshByKey.get(k)) : null; return [L.doc.name || '', 'V' + L.n, id, ...ATTRS.filter(a => a !== 'Model').map(a => e[a] ?? ''), ...(q ? [U.fv(q.vol), U.fa(q.area), U.fl(q.sx), U.fl(q.sy), U.fl(q.sz)] : []), ...pcols.map(p => e.props[p] ?? '')]; })];
  saveFile(fnSafe((active?.doc.name || 'model') + '_' + scopeName(exp.scope)) + '_' + today() + '.csv', toCsv(out), 'text/csv').then(ok => ok && toast(keys.length + ' rows exported'));
}
