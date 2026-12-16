'use strict';
/* comments/charts.js: Charts in More > Comments. Bars count the listed comments by status, type, priority, trade,
   assignee, level, room and age (days open); each chart ignores its own filter, so its other bars stay visible.
   Click a bar to filter the list (dash fields from comments/dashboard.js), click it again to clear. Clash records of the
   current clash test (analyse/clash.js CK.state) are counted by status and level; a status bar opens that list. */

const CH_AGE = [['0-7', '≤ 1 week', 0, 7], ['8-30', '1–4 weeks', 8, 30], ['31-90', '1–3 months', 31, 90], ['91+', 'Over 3 months', 91, 1e9]];

const chDays = c => Math.max(0, Math.floor((Date.now() - Date.parse(c.createdAt || '')) / 864e5)) || 0;

/* age bins count open work only (open or to review) */
const chAgeBin = c => statusOf(c) === 'closed' || !c.createdAt ? '' : (CH_AGE.find(b => chDays(c) >= b[2] && chDays(c) <= b[3]) || [''])[0];

const CH_DIMS = [
  ['status', 'Status', c => [statusOf(c)], v => v === 'review' ? 'To review' : ST[v] || v],
  ['type', 'Type', c => [issTypeOf(c)], v => issLabel(ISS_TYPES, v)],
  ['pri', 'Priority', c => [issPriOf(c)], v => issLabel(ISS_PRI, v)],
  ['trade', 'Trade', c => [c.trade || '-'], v => v === '-' ? 'No trade' : v],
  ['who', 'Assigned to', c => [c.assignee || '-'], v => v === '-' ? 'Unassigned' : v],
  ['level', 'Level', c => [c.loc?.level || '-'], v => v === '-' ? 'No level' : v],
  ['room', 'Room', c => (c.loc?.rooms || []).length ? c.loc.rooms : [], v => v],
  ['age', 'Open for', c => chAgeBin(c) ? [chAgeBin(c)] : [], v => issLabel(CH_AGE, v)]];

/* the value a bar sets in dash: status 'open' etc. map onto the status filter's own values */
const chCur = k => k === 'status' ? (['open', 'review', 'closed'].includes(dash.status) ? dash.status : '') : dash[k] || '';

function chBars(k, label, rows, fmt, max) {
  if (!rows.length) return '';
  const top = Math.max(...rows.map(r => r[1]), 1), cur = chCur(k), shown = rows.slice(0, max || 8), rest = rows.slice(shown.length);
  return '<div class="chbox"><div class="chhd">' + esc(label) + '</div>' + shown.map(([v, n]) => '<button class="chbar' + (cur === v ? ' on' : '') + '" data-chk="' + k + '" data-chv="' + esc(v) + '" title="' + esc(fmt(v) + ': ' + n + ' comment' + (n === 1 ? '' : 's') + (cur === v ? ' (click to clear the filter)' : ' (click to filter the list)')) + '">' +
    '<span class="chl">' + esc(fmt(v)) + '</span><span class="cht"><i style="width:' + Math.max(2, Math.round(n / top * 100)) + '%"></i></span><b>' + n + '</b></button>').join('') +
    (rest.length ? '<div class="mute chmore">+' + rest.length + ' more (' + rest.reduce((a, r) => a + r[1], 0) + ')</div>' : '') + '</div>';
}

function chHtml() {
  if (!allCmts.length) return '';
  let h = '<div class="chwrap"><button class="chtog" data-chtog aria-expanded="' + !!dash.charts + '">' + (dash.charts ? '▾' : '▸') + ' Charts</button>';
  if (!dash.charts) return h + '</div>';
  h += '<div class="chgrid">';
  for (const [k, label, get, fmt] of CH_DIMS) {
    const m = new Map(); for (const c of dashFilter(k)) for (const v of get(c)) m.set(v, (m.get(v) || 0) + 1);
    let rows = [...m];
    if (k === 'age') rows = CH_AGE.map(b => [b[0], m.get(b[0]) || 0]).filter(r => r[1] || chCur('age') === r[0]);
    else if (k === 'status') rows = ['open', 'review', 'closed'].map(v => [v, m.get(v) || 0]).filter(r => r[1]);
    else if (k === 'pri') rows = ISS_PRI.map(p => [p[0], m.get(p[0]) || 0]).filter(r => r[1]).reverse();
    else rows.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), undefined, {numeric:true}));
    if (rows.length < 2 && !chCur(k) && k !== 'status') continue;   // one bar says nothing
    h += chBars(k, label, rows, fmt);
  }
  h += chClashHtml() + '</div>';
  const on = CH_DIMS.filter(([k]) => chCur(k) && k !== 'status').map(([k, l, , fmt]) => l + ': ' + fmt(dash[k]));
  if (on.length) h += '<div class="row mute" style="margin-top:4px">Filtered by ' + esc(on.join(', ')) + ' <button data-chclear>Clear chart filters</button></div>';
  return h + '</div>';
}

/* clashes of the current test: by status (click opens the clash list with that status) and by level */
function chClashHtml() {
  if (typeof CK === 'undefined' || !CK.state?.size) return '';
  const recs = [...CK.state.values()], by = f => { const m = new Map(); for (const r of recs) { const v = f(r); m.set(v, (m.get(v) || 0) + 1); } return [...m]; };
  const st = CKST.map(([v]) => [v, by(r => r.st).find(x => x[0] === v)?.[1] || 0]).filter(r => r[1]);
  const lv = by(r => r.level || '(no level)').sort((a, b) => b[1] - a[1]);
  const bars = (k, label, rows, fmt) => '<div class="chbox"><div class="chhd">' + esc(label) + '</div>' + rows.slice(0, 8).map(([v, n]) => { const top = Math.max(...rows.map(r => r[1]), 1);
    return '<button class="chbar" ' + (k ? 'data-chck="' + esc(v) + '"' : 'disabled') + ' title="' + esc(fmt(v) + ': ' + n + ' clash' + (n === 1 ? '' : 'es') + (k ? ' (click to open them in Clashes)' : '')) + '"><span class="chl">' + esc(fmt(v)) + '</span><span class="cht"><i style="width:' + Math.max(2, Math.round(n / top * 100)) + '%"></i></span><b>' + n + '</b></button>'; }).join('') + '</div>';
  return bars(1, 'Clashes by status', st, v => issLabel(CKST, v)) + (lv.length > 1 ? bars(0, 'Clashes by level', lv, v => v) : '');
}

function wire_comments_charts() {
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('[data-chk],[data-chtog],[data-chclear],[data-chck]'); if (!t) return;
    if (t.dataset.chtog != null) dash.charts = !dash.charts;
    else if (t.dataset.chclear != null) { for (const [k] of CH_DIMS) if (k !== 'status') dash[k] = ''; }
    else if (t.dataset.chck) { R3.ck.filter = t.dataset.chck; r3Put('ckui', R3.ck); moreSec = 'clash'; store.set('moreSec', moreSec); return renderMore(); }
    else { const k = t.dataset.chk, v = t.dataset.chv, on = chCur(k) === v;
      if (k === 'status') dash.status = on ? 'active' : v; else dash[k] = on ? '' : v;
      if (k === 'level' && !on) dash.room = ''; }
    store.set('dash', dash); renderMore();
  });
}
