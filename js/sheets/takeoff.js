'use strict';
/* sheets/takeoff.js: quantity takeoff on a PDF sheet (2D panel): Length (polyline), Area (polygon) and Count.
   Items are kept on the sheet record: sheets/<id>.takeoff = [{id, kind:'len'|'area'|'count', name, folder, col, pts:[[x,y]…], v}]
   with points in sheet coordinates (PDF points from the top-left, y down) and v = the revision they were taken on.
   Real sizes use the sheet's scale (pmReal: the alignment, else the calibration, else a typed scale). The list sits in the
   sheet's Measure tab (Measurements folder rows and look) and exports through the shared table (tableOpen). */
const TO_KIND = {len:'Length', area:'Area', count:'Count'};
const TO_ICON = {len:'<path d="M3 17l6-6 4 4 8-8"/><circle cx="3" cy="17" r="1.5"/><circle cx="21" cy="7" r="1.5"/>', area:'<path d="M4 18l3-12 10 2 3 10z"/>', count:'<circle cx="7" cy="8" r="2.5"/><circle cx="17" cy="8" r="2.5"/><circle cx="12" cy="17" r="2.5"/>'};
const TO_COL = {len:'#0090ff', area:'#30a46c', count:'#f76b15'};
let toFolder = '', toPop = null;

const toItems = s => Array.isArray(s?.takeoff) ? s.takeoff : [];
const toMpp = s => pmReal(s, [0, 0], [100, 0]).m / 100;   // metres per sheet point
function toValue(s, t) {
  const p = t.pts || []; if (t.kind === 'count') return p.length;
  if (t.kind === 'len') { let m = 0; for (let i = 1; i < p.length; i++) m += pmReal(s, p[i-1], p[i]).m; return m; }
  let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1*y2 - x2*y1; } const k = toMpp(s); return Math.abs(a) / 2 * k * k;
}
const toText = (s, t, v = toValue(s, t)) => t.kind === 'count' ? v + ' pcs' : t.kind === 'len' ? fmtLen(v) : fmtArea(v);
const toColOf = t => t.col || TO_COL[t.kind] || '#ff2e7e';

function toSave(s, list) { s.takeoff = list; saveSheet(s, {takeoff:list}); renderSheets(); sbDraw(); }

/* finish the item being drawn (PM.pts) and keep it on the sheet */
function toFinish() {
  const s = pmSheet(), kind = PM.mode.slice(1); if (!s || !TO_KIND[kind]) return;
  const need = kind === 'area' ? 3 : kind === 'len' ? 2 : 1;
  if (PM.pts.length < need) return toast(kind === 'area' ? 'Click at least 3 corners' : kind === 'len' ? 'Click at least 2 points' : 'Click the items to count');
  const list = toItems(s), n = list.filter(t => t.kind === kind).length + 1;
  const t = {id:uid('to-'), kind, name:TO_KIND[kind] + ' ' + n, folder:toFolder || '', pts:PM.pts.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]), v:sb.v ?? sheetVer(s)?.n ?? 1};
  PM.pts = []; toSave(s, [...list, t]); pmBar(); toast(t.name + ': ' + toText(s, t) + (toFolder ? ' → ' + toFolder : ''));
}

/* the bar over the 2D sheet while taking off */
function toBarHtml(s) {
  const kind = PM.mode.slice(1), r = pmReal(s, [0, 0], [1, 0]), live = PM.pts.length ? toText(s, {kind, pts:PM.pts}) : '';
  const folders = [...new Set(toItems(s).map(t => t.folder).filter(Boolean))];
  const hint = kind === 'count' ? 'click each item to count' : kind === 'area' ? 'click the corners, then Finish (or double-click, or Enter)' : 'click points along the run, then Finish (or double-click, or Enter)';
  return '<div class="seg2 toseg">' + Object.entries(TO_KIND).map(([k, l]) => '<button data-to="' + k + '"' + (k === kind ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>' +
    '<span><b>' + (live ? esc(live) : '') + '</b> <span class="mute">' + (live ? '' : hint) + (r.paper ? ' · calibrate first for real sizes' : '') + '</span></span>' +
    '<select id="tofold" aria-label="Folder"><option value="">No folder</option>' + folders.map(f => '<option' + (f === toFolder ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + (toFolder && !folders.includes(toFolder) ? '<option selected>' + esc(toFolder) + '</option>' : '') + '<option value="\u0001">＋ New folder…</option></select>' +
    (PM.pts.length ? '<button data-to="undo" title="Remove the last point">Undo point</button><button data-to="fin" class="on">Finish</button>' : '');
}

function toDraw(x, toPx, s, hov) {
  const v = sb.v ?? sheetVer(s)?.n;
  const shape = (pts, kind, col, label, open) => {
    if (!pts.length) return; x.setLineDash([]); x.lineWidth = 2; x.strokeStyle = col; x.fillStyle = col;
    if (kind === 'count') { pts.forEach((p, i) => { const [px, py] = toPx(p); x.beginPath(); x.arc(px, py, 7, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 10px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i + 1), px, py); x.fillStyle = col; }); }
    else {
      x.beginPath(); pts.forEach((p, i) => { const [px, py] = toPx(p); i ? x.lineTo(px, py) : x.moveTo(px, py); }); if (kind === 'area' && !open) x.closePath();
      if (kind === 'area') { x.globalAlpha = 0.18; x.fill(); x.globalAlpha = 1; } x.stroke();
      for (const p of pts) { const [px, py] = toPx(p); x.beginPath(); x.arc(px, py, 3, 0, 7); x.fill(); }
    }
    if (!label) return; let cx = 0, cy = 0; for (const p of pts) { const [px, py] = toPx(p); cx += px; cy += py; } cx /= pts.length; cy /= pts.length;
    x.font = '600 12px Inter, system-ui, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const w = x.measureText(label).width + 12;
    x.fillStyle = col; x.beginPath(); x.roundRect(cx - w/2, cy - 30, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(label, cx - w/2 + 6, cy - 16);
  };
  for (const t of toItems(s)) if ((t.v ?? v) === v && !t.hid) shape(t.pts, t.kind, toColOf(t), t.name + ': ' + toText(s, t));
  if (PM.mode?.[0] === 't' && PM.pts.length) { const kind = PM.mode.slice(1), pts = kind !== 'count' && hov?.p ? [...PM.pts, hov.p] : PM.pts; shape(pts, kind, '#7c3aed', toText(s, {kind, pts}), true); }
}

/* list in the sheet's Measure tab: folders like Measurements */
function toListHtml(s) {
  const list = toItems(s); if (!list.length) return '<p class="mute" style="margin:4px 0">Takeoff: open the sheet in 2D and use Length, Area or Count. Results are kept here in folders.</p>';
  const row = t => '<div class="mkrow torow" data-toid="' + esc(t.id) + '" title="Click to show it on the sheet">' + '<span class="mkico" style="color:' + esc(toColOf(t)) + '">' + SVG(TO_ICON[t.kind]) + '</span>' +
    '<span class="mktx"><i class="mkname">' + esc(t.name) + '</i> <b>' + esc(toText(s, t)) + '</b>' + (t.v != null && t.v !== tipOf(s)?.n ? ' <span class="mute">V' + t.v + '</span>' : '') + '</span>' +
    '<button class="ic mkb" data-tox="menu" title="Name, folder, delete" aria-label="More">⋯</button></div>';
  const groups = new Map(); for (const t of list) (groups.get(t.folder || '') || groups.set(t.folder || '', []).get(t.folder || '')).push(t);
  let h = '<div class="tolist">';
  for (const [f, ts] of [...groups].sort((a, b) => !a[0] !== !b[0] ? (a[0] ? -1 : 1) : a[0].localeCompare(b[0], undefined, {numeric:true}))) {
    if (!f) { h += ts.map(row).join(''); continue; }
    const sum = Object.keys(TO_KIND).map(k => { const xs = ts.filter(t => t.kind === k); if (!xs.length) return ''; const tot = xs.reduce((a, t) => a + toValue(s, t), 0); return toText(s, {kind:k}, tot); }).filter(Boolean).join(' · ');
    h += fdHead({name:f, count:ts.length, note:esc(sum)}) + fdBody(ts.map(row).join(''));
  }
  return h + '</div><div class="row"><button data-sa="toexp" title="Open every takeoff of this project\'s sheets as a table: sort, filter, save as CSV or Excel">Takeoff table…</button></div>';
}

function toTable() {
  const P = projOf(), rows = [];
  for (const s of sheetDocs.filter(x => (x.project || UNSORTED) === P)) for (const t of toItems(s)) { const v = toValue(s, t);
    rows.push({sheet:sheetLabel(s), number:s.number || '', folder:t.folder || '', name:t.name, kind:TO_KIND[t.kind], value:t.kind === 'count' ? v : +(t.kind === 'len' ? v : v).toFixed(4), unit:t.kind === 'count' ? 'pcs' : t.kind === 'len' ? 'm' : 'm²', text:toText(s, t, v), rev:'V' + (t.v ?? 1), _s:s.id, _t:t.id}); }
  if (!rows.length) return toast('No takeoff yet in ' + P);
  tableOpen({id:'sheet-takeoff', title:'Sheet takeoff · ' + P, file:'takeoff-' + P, rows,
    cols:[{k:'sheet', t:'Sheet'}, {k:'number', t:'Number'}, {k:'folder', t:'Folder'}, {k:'name', t:'Name'}, {k:'kind', t:'Type'}, {k:'value', t:'Quantity', num:true}, {k:'unit', t:'Unit'}, {k:'text', t:'Shown as'}, {k:'rev', t:'Revision'}],
    onRow:r => { const s = sheetDocs.find(x => x.id === r._s), t = s && toItems(s).find(y => y.id === r._t); if (t) toGo(s, t); }});
}

function toGo(s, t) {
  sbShow(s); setTimeout(() => { if (!SB || sb.id !== s.id) return; const r = $('sbswrap').getBoundingClientRect(); let cx = 0, cy = 0; for (const p of t.pts) { const [px, py] = sbToPx(p[0], p[1]); cx += px; cy += py; } cx /= t.pts.length; cy /= t.pts.length; SB.x += r.width/2 - cx; SB.y += r.height/2 - cy; sbDraw(); }, 400);
}

/* an issue pinned on the sheet at a takeoff item: the 2D panel's comment form, filled in with the item */
function toIssue(s, t) {
  if (!active?.doc.id) return toast('Open the library model this sheet goes with, then make the issue');
  const c = t.pts.reduce((a, p) => [a[0] + p[0] / t.pts.length, a[1] + p[1] / t.pts.length], [0, 0]);
  if (PM.pane === 'sb') pmStop();
  toGo(s, t);
  const fill = (k = 0) => { if (sb.id !== s.id || !SB) return k < 20 && setTimeout(() => fill(k + 1), 150);
    sb.pin = true; sbPinAt = c; sbHead(); sbDraw(); sbForm(); const x = $('sbtext'); if (x) { x.value = t.name + ': ' + toText(s, t) + (t.folder ? ' (' + t.folder + ')' : '') + '\n'; x.focus(); } };
  fill();
}

function toMenu(s, t, at) {
  toPop ||= popNew('mkpop topop');
  const fs = [...new Set(toItems(s).map(x => x.folder).filter(Boolean))];
  toPop.innerHTML = '<div class="pophd"><b>' + esc(TO_KIND[t.kind]) + ' · ' + esc(toText(s, t)) + '</b></div><input data-tom="name" value="' + esc(t.name) + '" aria-label="Name" style="width:100%"><hr>' +
    fs.map(f => '<button data-tom="fold" data-f="' + esc(f) + '">' + (t.folder === f ? '✓ ' : '') + esc(f) + '</button>').join('') + (t.folder ? '<button data-tom="fold" data-f="">Out of the folder</button>' : '') +
    '<button data-tom="newf">＋ New folder…</button><hr><button data-tom="iss" title="Pin an issue on the sheet at this item; it carries the sheet and the spot, also in BCF">Make an issue here…</button><button data-tom="col">Colour…</button><button data-tom="del" class="danger">Delete</button>';
  const upd = patch => toSave(s, toItems(s).map(x => x.id === t.id ? {...x, ...patch} : x));
  toPop.onclick = e => { const b = e.target.closest('button[data-tom]'); if (!b) return; const a = b.dataset.tom;
    if (a === 'fold') { popClose(toPop); upd({folder:b.dataset.f}); }
    else if (a === 'newf') { const i = toPop.querySelector('[data-tom="name"]'); i.value = ''; i.placeholder = 'New folder name, then Enter'; i.dataset.tom = 'newfn'; i.focus(); }
    else if (a === 'iss') { popClose(toPop); toIssue(s, t); }
    else if (a === 'col') { popClose(toPop); colPick(at, toColOf(t), c => upd({col:c || undefined}), 'Default'); }
    else if (a === 'del') { popClose(toPop); const before = toItems(s); toSave(s, before.filter(x => x.id !== t.id)); pushUndo?.('Delete takeoff', () => toSave(s, before), () => toSave(s, before.filter(x => x.id !== t.id))); toast('Deleted ' + t.name); } };
  toPop.onkeydown = e => { e.stopPropagation(); const i = e.target; if (e.key !== 'Enter' || !i.dataset?.tom) return; const v = i.value.trim().slice(0, 60); popClose(toPop); if (!v) return; if (i.dataset.tom === 'name') upd({name:v}); else upd({folder:v}); };
  popUnder(toPop, at);
}

function wire_sheets_takeoff() {
  $('p-sheets').addEventListener('click', e => {
    if (e.target.closest('[data-sa="toexp"]')) { e.stopPropagation(); return toTable(); }
    const row = e.target.closest('.torow'); if (!row) return; e.stopPropagation(); const s = sheetOf(row), t = s && toItems(s).find(x => x.id === row.dataset.toid); if (!t) return;
    if (e.target.closest('[data-tox="menu"]')) return toMenu(s, t, e.target.closest('button')); toGo(s, t);
  }, true);
  $('p-sheets').addEventListener('contextmenu', e => { const row = e.target.closest('.torow'); if (!row) return; e.preventDefault(); e.stopPropagation(); const s = sheetOf(row), t = s && toItems(s).find(x => x.id === row.dataset.toid); if (t) toMenu(s, t, row); }, true);
  $('sbswrap').addEventListener('dblclick', e => { if (PM.pane === 'sb' && (PM.mode === 'tlen' || PM.mode === 'tarea')) { e.preventDefault(); toFinish(); } });
  addEventListener('keydown', e => { if (e.key === 'Enter' && PM.pane === 'sb' && PM.mode?.[0] === 't' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); toFinish(); } });
}
