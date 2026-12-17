'use strict';
/* sheets/extras.js: sheet index CSV (number, name, discipline, folder) applied to the project's sheets and to new uploads,
   small thumbnails in the sheet list, and the 3D view with the sheets shown over it saved as a PDF (A3 landscape). */

/* ---------- sheet index CSV ---------- */
/* kept on the project record (sheetIndex: {<number lower case>: {number, name, disc, folder}}), or on this device without one */
const shIndex = () => shPDoc()?.sheetIndex || store.get('shIndex.' + shProjKey(), null) || {};

function shIndexFor(project, no) {
  if (!no || (project || UNSORTED) !== shProjKey()) return {};
  const e = shIndex()[String(no).trim().toLowerCase()]; if (!e) return {};
  return {...(e.name ? {name:e.name} : {}), ...(e.disc ? {disc:e.disc} : {}), ...(e.folder ? {folder:e.folder} : {})};
}

function shCsvRows(text) {
  const rows = [], sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : text.includes('\t') && !text.includes(',') ? '\t' : ',';
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i+1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i+1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim())) rows.push(row); row = []; } else cell += c; }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows.map(r => r.map(x => x.trim()));
}

/* a discipline cell: a code (A, S, M…) or a name (Structural) */
function shDiscCode(v) {
  v = String(v || '').trim(); if (!v) return ''; const up = v.toUpperCase(); if (DISC[up]) return up;
  const hit = Object.entries(DISC).find(([, n]) => n.toLowerCase() === v.toLowerCase()); return hit ? hit[0] : '';
}

function shIndexParse(text) {
  const rows = shCsvRows(text.replace(/^\uFEFF/, '')); if (!rows.length) return [];
  const h = rows[0].map(x => x.toLowerCase()), find = re => h.findIndex(x => re.test(x));
  let ci = {no:find(/^(sheet\s*)?(no\.?|num(ber)?|#)$|sheet\s*(no|number)/), name:find(/name|title|description/), disc:find(/disc/), folder:find(/folder|group|package|set/)};
  const header = ci.no >= 0; if (!header) ci = {no:0, name:1, disc:2, folder:3};
  return rows.slice(header ? 1 : 0).map(r => ({number:r[ci.no] || '', name:ci.name >= 0 ? r[ci.name] || '' : '', disc:ci.disc >= 0 ? shDiscCode(r[ci.disc]) : '', folder:ci.folder >= 0 ? (r[ci.folder] || '').replace(/\s+/g, ' ').slice(0, 60) : ''}))
    .filter(r => r.number).slice(0, 2000);
}

async function shIndexImport(f) {
  let list; try { list = shIndexParse(await f.text()); } catch (err) { return toast('Could not read the CSV: ' + err.message); }
  if (!list.length) return toast('No rows with a sheet number in that file. Columns: number, name, discipline, folder.');
  const ix = {}; for (const r of list) ix[r.number.toLowerCase()] = r;
  if (!shPWrite({sheetIndex:ix})) store.set('shIndex.' + shProjKey(), ix);
  const P = shProjKey(), mine = sheetDocs.filter(s => (s.project || UNSORTED) === P && s.number && ix[s.number.trim().toLowerCase()]);
  const before = mine.map(s => [s, {name:s.name || '', disc:s.disc || '', folder:s.folder || ''}]);
  const apply = get => { for (const [s, was] of before) { const d = get(s, was), ch = {}; for (const k of ['name', 'disc', 'folder']) if (d[k] !== undefined && d[k] !== (s[k] || '')) ch[k] = d[k]; if (Object.keys(ch).length) { Object.assign(s, ch); saveSheet(s, ch, true); } } shSetEmpty(shFoldersAll()); renderSheets(); };
  const fromIx = s => { const r = ix[s.number.trim().toLowerCase()]; return {...(r.name ? {name:r.name} : {}), ...(r.disc ? {disc:r.disc} : {}), ...(r.folder ? {folder:r.folder} : {})}; };
  apply(fromIx); pushUndo?.('Apply sheet index', () => apply((s, was) => was), () => apply(fromIx));
  if (list.some(r => r.folder) && shOpt.group !== 'folder') { shOpt.group = 'folder'; store.set('shOpt', shOpt); renderSheets(); }
  toast(list.length + ' rows read; ' + mine.length + ' sheet' + (mine.length === 1 ? '' : 's') + ' updated. PDFs added later with these numbers get the same name, discipline and folder.');
}

/* ---------- thumbnails ---------- */
let shThumbOn, shThumbQ = [], shThumbBusy = false, shThumbIO = null;
const shThumbMem = new Map();

function wire_sheets_extras() {
  shThumbOn = store.get('shThumbs', true) !== false;
  $('p-sheets').addEventListener('click', e => {
    const t = e.target.closest('#shthumbs,[data-sa="vpdf"]'); if (!t) return; e.stopPropagation();
    if (t.id === 'shthumbs') { shThumbOn = !shThumbOn; store.set('shThumbs', shThumbOn); return renderSheets(); }
    const s = sheetOf(t); shViewPdf(s);
  });
  $('p-sheets').addEventListener('change', e => { if (e.target.id === 'shidxf' && e.target.files[0]) { shIndexImport(e.target.files[0]); e.target.value = ''; } });
}

const shThumbKey = v => v.assetId + '#' + (v.page || 1);

function shThumbGet(k) {
  if (shThumbMem.has(k)) return shThumbMem.get(k);
  const all = store.get('shThumbC', {}); return all[k] || null;
}

function shThumbPut(k, url) {
  shThumbMem.set(k, url); const all = store.get('shThumbC', {}); delete all[k]; all[k] = url;
  const ks = Object.keys(all); for (const x of ks.slice(0, Math.max(0, ks.length - 60))) delete all[x];
  try { store.set('shThumbC', all); } catch {}
}

async function shThumbRun() {
  if (shThumbBusy) return; shThumbBusy = true;
  try {
    while (shThumbQ.length) {
      const {k, v} = shThumbQ.shift(); if (shThumbGet(k)) { shThumbFill(k); continue; }
      try { const r = await renderPdf(v.assetId, v.page, null, {maxSide:120}); const c = document.createElement('canvas'), z = Math.min(1, 96 / Math.max(r.canvas.width, r.canvas.height)); c.width = Math.max(1, Math.round(r.canvas.width * z)); c.height = Math.max(1, Math.round(r.canvas.height * z));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(r.canvas, 0, 0, c.width, c.height); shThumbPut(k, c.toDataURL('image/jpeg', 0.7)); }
      catch { shThumbMem.set(k, ''); }
      shThumbFill(k);
    }
  } finally { shThumbBusy = false; }
}

function shThumbFill(k) {
  const u = shThumbGet(k); document.querySelectorAll('#p-sheets img.shthumb[data-k="' + CSS.escape(k) + '"]').forEach(i => { if (u) { i.src = u; i.classList.remove('wait'); } else i.classList.add('none'); });
}

/* thumbnails on visible rows (drawn one at a time, kept on this device), the index and thumbnail buttons, the PDF button */
function shExtrasUI(p) {
  try {
    const nf = $('shnewf');
    if (nf && !$('shidx')) nf.insertAdjacentHTML('afterend', '<label class="ic shaddic" id="shidx" for="shidxf" title="Sheet index CSV: columns number, name, discipline, folder. Names, disciplines and folders are set on matching sheets now and on PDFs added later." aria-label="Sheet index CSV">' + SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/>') + '</label><input id="shidxf" type="file" accept=".csv,.txt,text/csv" hidden>' +
      '<button class="ic shaddic' + (shThumbOn ? ' on' : '') + '" id="shthumbs" title="' + (shThumbOn ? 'Hide' : 'Show') + ' sheet thumbnails" aria-label="Thumbnails">' + SVG('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>') + '</button>');
    for (const sec of p.querySelectorAll('.shctl .shsec[data-sht="disp"]')) if (!sec.querySelector('[data-sa="vpdf"]')) sec.insertAdjacentHTML('beforeend', '<div class="row"><button data-sa="vpdf" title="Save the 3D view as it is now, with the sheets shown over it, as an A3 PDF">Save view as PDF</button></div>');
    if (!shThumbOn) return;
    shThumbIO ||= new IntersectionObserver(es => { for (const e of es) { if (!e.isIntersecting) continue; shThumbIO.unobserve(e.target); const s = sheetDocs.find(x => x.id === e.target.dataset.s), v = s && sheetVer(s); if (!v?.assetId) continue; shThumbQ.push({k:shThumbKey(v), v}); } shThumbRun(); });
    for (const row of p.querySelectorAll('.shrow[data-sh]')) {
      const op = row.querySelector('[data-sa="open"]'), s = sheetDocs.find(x => x.id === row.dataset.sh), v = s && sheetVer(s); if (!op || !v?.assetId || op.querySelector('.shthumb')) continue;
      const k = shThumbKey(v), u = shThumbGet(k);
      op.insertAdjacentHTML('afterbegin', '<img class="shthumb' + (u ? '' : ' wait') + '" data-k="' + esc(k) + '" data-s="' + esc(s.id) + '" alt=""' + (u ? ' src="' + u + '"' : '') + '>');
      if (!u) shThumbIO.observe(op.querySelector('.shthumb'));
    }
  } catch (err) { console.error('sheet extras', err); }
}

/* ---------- 3D view with the sheet overlay as a PDF ---------- */
async function shViewPdf(s) {
  if (!views.length) return toast('Open a model first');
  if (s?.align && !sheetsOn.has(s.id)) { sheetsOn.add(s.id); saveSheetsOn(); sheets3D(); await sleep(400); }
  const on = sheetDocs.filter(x => sheetsOn.has(x.id) && x.align);
  const b = await captureCanvas('image/jpeg', 0.92); if (!b) return toast('Could not take the picture');
  const u = URL.createObjectURL(b); let im; try { im = await imgToBytes(u, 'image/jpeg', 3000, 0.9); } finally { URL.revokeObjectURL(u); }
  const W = 1191, H = 842, M = 28, top = 46, bot = 30, aw = W - 2*M, ah = H - top - bot - M, k = Math.min(aw / im.w, ah / im.h), iw = im.w * k, ih = im.h * k, ix = M + (aw - iw) / 2, iy = bot + M/2 + (ah - ih) / 2;
  const title = on.length ? 'Sheets: ' + on.map(x => (x.number ? x.number + ' ' : '') + (x.name || '') + ' V' + (sheetVer(x)?.n || 1)).join(', ') : '3D view';
  const foot = [views.map(L => labelOf(L)).join(', '), new Date().toLocaleString(), 'IFC Library'].filter(Boolean).join('    ');
  const ops = ['q ' + iw.toFixed(2) + ' 0 0 ' + ih.toFixed(2) + ' ' + ix.toFixed(2) + ' ' + iy.toFixed(2) + ' cm /Im0 Do Q', '0.6 w 0.75 G ' + ix.toFixed(2) + ' ' + iy.toFixed(2) + ' ' + iw.toFixed(2) + ' ' + ih.toFixed(2) + ' re S',
    'BT /F2 13 Tf ' + M + ' ' + (H - M - 8) + ' Td (' + pdfStr(title.slice(0, 160)) + ') Tj ET', 'BT /F1 8.5 Tf ' + M + ' ' + (M - 8) + ' Td (' + pdfStr(foot.slice(0, 220)) + ') Tj ET'];
  const bytes = shPdfBuild(W, H, ops.join('\n'), im), name = fnSafe((on[0] ? (on[0].number || on[0].name || 'sheet') + ' ' : '') + '3D view') + '_' + today() + '.pdf';
  if (await saveFile(name, bytes, 'application/pdf')) toast('Saved ' + name);
}

/* one page with one JPEG and the Helvetica fonts */
function shPdfBuild(W, H, ops, im) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const put = x => { const u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); len += u.length; };
  const obj = (id, body, stream) => { offs[id] = len; put(id + ' 0 obj\n' + body + '\n'); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  const content = enc.encode(ops);
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> /XObject << /Im0 7 0 R >> >> /Contents 4 0 R >>');
  obj(4, '<< /Length ' + content.length + ' >>', content);
  obj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(7, '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>', im.bytes);
  const xref = len; let x = 'xref\n0 8\n0000000000 65535 f \n'; for (let i = 1; i <= 7; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
