'use strict';
/* ui/table.js: one table window for any list of rows (search results, measurements, takeoff, properties):
   sort by a column, pick columns, filter, click a row, save as CSV or Excel, copy for pasting into a spreadsheet.

   tableOpen({id, title, cols, rows, file, onRow, colFor, more})
     id      a short name; the columns you hide or add are remembered per id
     cols    [{k, t, num, get}]: k = key, t = header text, num = sort as numbers, get(row) = value (else row[k])
     rows    plain objects
     file    file name without extension (date added)
     onRow   optional, called with the row when it is clicked (select it, fly to it)
     colFor  optional, (name) => a column, for names typed in "Add a column" (search results: any property)
     more    optional, () => names offered in "Add a column"
   tableAoa(id, title, aoa, file) opens one from [header, ...rows] arrays, as the CSV exports build them. */
let TBL = null, tblColM = null;

const TBL_MAX = 2000;   // rows drawn; filters, sorting and exports use them all

function wire_ui_table() {
  const box = document.createElement('div'); box.id = 'tblbox'; box.className = 'tblbox'; box.hidden = true;
  $('mkbox').parentElement.appendChild(box);
  box.addEventListener('click', tblClick);
  box.addEventListener('input', e => { if (e.target.id === 'tblq') { TBL.q = e.target.value; tblBody(); } });
}

function tableOpen(o) {
  const k0 = store.get('tbl:' + o.id, {}), keep = k0 && typeof k0 === 'object' ? k0 : {};
  TBL = {...o, q:'', sort:keep.sort?.k ? keep.sort : null, hide:new Set(Array.isArray(keep.hide) ? keep.hide : []), add:(Array.isArray(keep.add) ? keep.add : []).filter(k => !o.cols.some(c => c.k === k))};
  TBL.extra = TBL.add.map(k => o.colFor?.(k)).filter(Boolean);
  $('tblbox').hidden = false; tblRender();
  try { if (pMode('table') === 'dock') zShow('table'); else pFront('table'); } catch {}
}

function tableAoa(id, title, aoa, file) {
  const [head, ...body] = aoa;
  const cols = head.map((t, i) => ({k:'c' + i, t:String(t), num:body.length > 0 && body.every(r => r[i] === '' || r[i] == null || typeof r[i] === 'number')}));
  tableOpen({id, title, file, cols, rows:body.map(r => Object.fromEntries(r.map((v, i) => ['c' + i, v])))});
}

function tableClose() { $('tblbox').hidden = true; }

const tblSave = () => store.set('tbl:' + TBL.id, {sort:TBL.sort, hide:[...TBL.hide], add:TBL.extra.map(c => c.k)});

const tblCols = () => [...TBL.cols, ...TBL.extra].filter(c => !TBL.hide.has(c.k));

const tblVal = (c, r) => { const v = c.get ? c.get(r) : r[c.k]; return v == null ? '' : v; };

function tblRows() {
  const cols = tblCols(), q = TBL.q.trim().toLowerCase();
  let rows = q ? TBL.rows.filter(r => cols.some(c => String(tblVal(c, r)).toLowerCase().includes(q))) : TBL.rows.slice();
  const s = TBL.sort, c = s && [...TBL.cols, ...TBL.extra].find(x => x.k === s.k);
  if (c) {
    const n = v => typeof v === 'number' ? v : v === '' ? NaN : +v, num = c.num || rows.every(r => { const v = tblVal(c, r); return v === '' || !isNaN(n(v)); });
    rows.sort((a, b) => { const x = tblVal(c, a), y = tblVal(c, b);
      if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;   // empty cells last either way
      return (num ? n(x) - n(y) : String(x).localeCompare(String(y), undefined, {numeric:true, sensitivity:'base'})) * s.dir; });
  }
  return rows;
}

const tblAoaNow = () => { const cols = tblCols(); return [cols.map(c => c.t), ...tblRows().map(r => cols.map(c => tblVal(c, r)))]; };

const tblCell = v => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))) : esc(String(v));

function tblRender() {
  const b = $('tblbox'); if (!TBL) return;
  b.innerHTML = '<div class="tblhd"><b>' + esc(TBL.title) + '</b> <span class="mute" id="tbln"></span>' +
    '<span class="tblbtns"><button class="ic" data-tb="cols" title="Show, hide or add columns">Columns ▾</button><button class="ic" data-tb="csv" title="Save as CSV (opens in Excel)">CSV</button>' +
    '<button class="ic" data-tb="xlsx" title="Save as an Excel workbook">Excel</button><button class="ic" data-tb="copy" title="Copy the table to paste into Excel or Sheets">Copy</button></span></div>' +
    '<input id="tblq" placeholder="Filter rows" aria-label="Filter rows" value="' + esc(TBL.q) + '"><div class="tblwrap"><table class="tbl"><thead></thead><tbody></tbody></table></div><p class="mute tblmore" hidden></p>';
  tblBody();
}

function tblBody() {
  const b = $('tblbox'), cols = tblCols(), rows = tblRows(), s = TBL.sort;
  b.querySelector('thead').innerHTML = '<tr>' + cols.map(c => '<th data-tk="' + esc(c.k) + '" class="' + (c.num ? 'num' : '') + (s?.k === c.k ? ' on' : '') + '" title="Sort">' + esc(c.t) + (s?.k === c.k ? (s.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>').join('') + '</tr>';
  b.querySelector('tbody').innerHTML = rows.slice(0, TBL_MAX).map((r, i) => '<tr data-tr="' + TBL.rows.indexOf(r) + '"' + (TBL.onRow ? ' class="tblclick"' : '') + '>' + cols.map(c => { const v = tblVal(c, r); return '<td' + (typeof v === 'number' ? ' class="num"' : '') + '>' + tblCell(v) + '</td>'; }).join('') + '</tr>').join('');
  $('tbln').textContent = (rows.length === TBL.rows.length ? '' : rows.length + ' of ') + TBL.rows.length + (TBL.rows.length === 1 ? ' row' : ' rows');
  const m = b.querySelector('.tblmore'); m.hidden = rows.length <= TBL_MAX; m.textContent = 'First ' + TBL_MAX + ' rows shown. CSV, Excel and Copy include all ' + rows.length + '.';
}

function tblClick(e) {
  const th = e.target.closest('th[data-tk]');
  if (th) { const k = th.dataset.tk, s = TBL.sort; TBL.sort = s?.k !== k ? {k, dir:1} : s.dir > 0 ? {k, dir:-1} : null; tblSave(); return tblBody(); }
  const tr = e.target.closest('tr[data-tr]'); if (tr && TBL.onRow) { $('tblbox').querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); return TBL.onRow(TBL.rows[+tr.dataset.tr]); }
  const a = e.target.closest('[data-tb]')?.dataset.tb; if (!a) return;
  const name = fnSafe(TBL.file || TBL.title) + '_' + today();
  if (a === 'csv') saveFile(name + '.csv', toCsv(tblAoaNow()), 'text/csv').then(ok => ok && toast('CSV saved'));
  else if (a === 'xlsx') { try { saveFile(name + '.xlsx', new Blob([makeXlsx([{name:String(TBL.title).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Table', rows:tblAoaNow()}], window.fflate.zipSync)], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').then(ok => ok && toast('Excel file saved')); } catch (err) { toast('Could not make the Excel file: ' + err.message); } }
  else if (a === 'copy') copyText(tblAoaNow().map(r => r.map(v => String(v).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n'), 'Table copied');
  else if (a === 'cols') tblColsMenu(e.target.closest('[data-tb]'));
}

function tblColsMenu(btn) {
  const m = tblColM ||= popNew('tblcolm'), all = [...TBL.cols, ...TBL.extra], more = TBL.colFor ? (TBL.more?.() || []).filter(n => !all.some(c => c.k === n)) : [];
  m.innerHTML = '<h4>Columns</h4>' + all.map(c => '<label class="chk"><input type="checkbox" data-tc="' + esc(c.k) + '"' + (TBL.hide.has(c.k) ? '' : ' checked') + '> ' + esc(c.t) + '</label>').join('') +
    (TBL.colFor ? '<hr><div class="row"><input data-tcadd list="tblmore" placeholder="Add a column (property name)"><datalist id="tblmore">' + more.slice(0, 500).map(n => '<option value="' + esc(n) + '">').join('') + '</datalist></div>' : '');
  m.onchange = e => {
    const c = e.target.dataset.tc; if (c) { e.target.checked ? TBL.hide.delete(c) : TBL.hide.add(c); tblSave(); return tblBody(); }
    if (e.target.matches('[data-tcadd]')) { const n = e.target.value.trim(), col = n && TBL.colFor(n); if (!col) return toast('No such property in the open models'); if (all.some(x => x.k === col.k)) return; TBL.extra.push(col); tblSave(); tblBody(); popClose(m); }
  };
  popUnder(m, btn);
}
