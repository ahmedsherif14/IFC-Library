'use strict';
/* comments/report.js: issue report PDF */

/* ---------- issue report PDF (built here, no library needed) ---------- */
const HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];

const WIN = {0x20ac:0x80, 0x201a:0x82, 0x0192:0x83, 0x201e:0x84, 0x2026:0x85, 0x2020:0x86, 0x2021:0x87, 0x02c6:0x88, 0x2030:0x89, 0x0160:0x8a, 0x2039:0x8b, 0x0152:0x8c, 0x017d:0x8e, 0x2018:0x91, 0x2019:0x92, 0x201c:0x93, 0x201d:0x94, 0x2022:0x95, 0x2013:0x96, 0x2014:0x97, 0x02dc:0x98, 0x2122:0x99, 0x0161:0x9a, 0x203a:0x9b, 0x0153:0x9c, 0x017e:0x9e, 0x0178:0x9f, 0x2192:0x3e, 0x00d7:0xd7};

const winCode = ch => { const u = ch.codePointAt(0); if (u === 0x2192) return null; if (u < 0x80 || (u >= 0xa0 && u <= 0xff)) return u; return WIN[u] ?? 63; };

const pdfStr = s => { let o = ''; for (const ch of String(s).replace(/→/g, '->').replace(/[\r\t]/g, ' ')) { const c = winCode(ch); o += c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 32 ? ' ' : c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c); } return '(' + o + ')'; };

const textW = (s, size, bold) => { let w = 0; for (const ch of String(s)) { const c = winCode(ch) ?? 62; w += c >= 32 && c <= 126 ? HW[c-32] : 556; } return w * size / 1000 * (bold ? 1.06 : 1); };

function wrapText(s, size, width, bold) {
  const out = []; for (const para of String(s || '').split('\n')) { let line = ''; for (const word of para.split(/ +/)) { let w = word;
    while (textW(w, size, bold) > width) { let k = w.length; while (k > 1 && textW(w.slice(0, k), size, bold) > width) k--; if (line) { out.push(line); line = ''; } out.push(w.slice(0, k)); w = w.slice(k); }
    const t = line ? line + ' ' + w : w; if (textW(t, size, bold) > width && line) { out.push(line); line = w; } else line = t; } out.push(line); }
  return out;
}

function makePdf(pages, imgs) { // pages: [{ops:[string], imgs:[index]}], imgs: [{bytes, w, h}]
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const put = x => { const u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); len += u.length; };
  const obj = (id, body, stream) => { offs[id] = len; put(id + ' 0 obj\n' + body + '\n'); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n%âãÏÓ\n'.replace(/[^\x00-\x7f]/g, '~'));
  const nImg = imgs.length, pageId = i => 5 + nImg + i*2, total = 4 + nImg + pages.length*2;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map((_, i) => pageId(i) + ' 0 R').join(' ') + '] >>');
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  imgs.forEach((im, i) => obj(5 + i, '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>', im.bytes));
  pages.forEach((pg, i) => {
    const content = enc.encode(pg.ops.join('\n')), xo = pg.imgs.length ? ' /XObject << ' + pg.imgs.map(k => '/Im' + k + ' ' + (5 + k) + ' 0 R').join(' ') + ' >>' : '';
    obj(pageId(i), '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + xo + ' >> /Contents ' + (pageId(i)+1) + ' 0 R >>');
    obj(pageId(i)+1, '<< /Length ' + content.length + ' >>', content);
  });
  const xref = len; let x = 'xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n'; for (let i = 1; i <= total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}

let rptBusy = false;

/* report options (Share and hand over): cover page, one issue per page, group by person or level */
const RPT_GROUP = [['', 'No grouping'], ['who', 'By person'], ['level', 'By level'], ['status', 'By status']];

const rptOpt = () => ({cover:true, page1:false, group:'', ...(dash.rpt || {})});

const rptKey = (c, g) => g === 'who' ? c.assignee || 'Unassigned' : g === 'level' ? c.loc?.level || 'No level' : g === 'status' ? ({open:'Open', review:'To review', closed:'Closed'})[statusOf(c)] : '';

/* counts by a field, biggest first: [[label, n]] */
const rptCount = (list, f) => { const m = new Map(); for (const c of list) { const k = f(c); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };

function rptFilters() {
  const f = [dash.status === 'all' ? '' : dash.status === 'active' ? 'Open and to review' : ({open:'Open', review:'To review', closed:'Closed'})[dash.status], dash.who === '-' ? 'Unassigned' : dash.who ? 'Assigned to ' + dash.who : '',
    dash.level === '-' ? 'No level' : dash.level ? 'Level ' + dash.level : '', dash.room ? 'Room ' + dash.room : '', dash.type ? issLabel(ISS_TYPES, dash.type) : '', dash.pri === 'late' ? 'Overdue' : dash.pri ? issLabel(ISS_PRI, dash.pri) + ' priority' : '', dash.trade ? dash.trade : '', dash.q ? 'Search “' + dash.q + '”' : ''];
  return f.filter(Boolean).join(' · ');
}

function rptCover(D, list, o) {
  const counts = ['open', 'review', 'closed'].map(s => list.filter(c => statusOf(c) === s).length), late = list.filter(issOverdue).length;
  D.space(120); D.text('Issue report', 30, {bold:true, gap:10});
  D.text((dash.project || 'All projects') + (dash.model ? ' · ' + (docs.find(d => d.id === dash.model)?.name || '') : ''), 14, {gap:6});
  D.text(new Date().toLocaleDateString(undefined, {day:'numeric', month:'long', year:'numeric'}), 11, {grey:true, gap:4});
  if (rptFilters()) D.text('Showing: ' + rptFilters(), 10, {grey:true});
  D.space(18); D.rule();
  D.text(list.length + ' issues: ' + counts[0] + ' open, ' + counts[1] + ' to review, ' + counts[2] + ' closed' + (late ? ', ' + late + ' overdue' : ''), 12, {bold:true, gap:8});
  const block = (title, rows) => { if (!rows.length) return; D.space(6); D.text(title, 11, {bold:true, gap:4}); for (const [k, n] of rows.slice(0, 14)) D.text(k + ': ' + n, 10, {indent:12}); if (rows.length > 14) D.text('and ' + (rows.length - 14) + ' more', 9, {grey:true, indent:12}); };
  block('By person', rptCount(list, c => c.assignee || 'Unassigned'));
  block('By priority', rptCount(list, c => issLabel(ISS_PRI, issPriOf(c))));
  block('By type', rptCount(list, c => issLabel(ISS_TYPES, issTypeOf(c))));
  block('By level', rptCount(list, c => c.loc?.level || 'No level'));
  D.page();
}

async function issueReport(list) {
  if (!list.length) return toast('No comments in this list'); if (rptBusy) return; rptBusy = true;
  const msg = $('bcfmsg'), say = t => { if (msg) msg.textContent = t; }, o = rptOpt();
  const cam0 = {p:camera.position.clone(), t:controls.target.clone()}, sel0 = [...sel];
  list = [...list].sort((a, b) => (o.group ? rptKey(a, o.group).localeCompare(rptKey(b, o.group), undefined, {numeric:true}) : 0) || String(a.project || '').localeCompare(String(b.project || '')) || String(a.modelName || '').localeCompare(String(b.modelName || '')) || (a.n || 0) - (b.n || 0));
  try {
    const D = pdfLayout(), counts = ['open', 'review', 'closed'].map(s => list.filter(c => statusOf(c) === s).length);
    if (o.cover) rptCover(D, list, o);
    else { D.text('Issue report', 20, {bold:true, gap:6}); D.text((dash.project || 'All projects') + (dash.model ? ' · ' + (docs.find(d => d.id === dash.model)?.name || '') : '') + ' · ' + new Date().toLocaleDateString(undefined, {day:'numeric', month:'long', year:'numeric'}), 10, {grey:true});
      D.text(list.length + ' issues: ' + counts[0] + ' open, ' + counts[1] + ' to review, ' + counts[2] + ' closed', 10, {grey:true}); D.space(6); }
    let grp = null;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], s = statusOf(c); say('Building page for #' + (c.n || '?') + ' (' + (i+1) + ' of ' + list.length + ')…');
      if (o.page1 && i) D.page();
      if (o.group && rptKey(c, o.group) !== grp) { grp = rptKey(c, o.group); if (!o.page1 && i) D.space(8); D.text(grp + ' (' + list.filter(x => rptKey(x, o.group) === grp).length + ')', 15, {bold:true, gap:6}); }
      if (!o.page1 || !(o.group && list.findIndex(x => rptKey(x, o.group) === grp) === i)) D.rule();
      D.text('#' + (c.n || '?') + '  ' + (c.text || '').split('\n')[0].slice(0, 160), 13, {bold:true, gap:4});
      D.text([s === 'review' ? 'To review' : ST[s], (c.modelName || '') + (c.version ? ' V' + c.version : ''), c.project || '', fmtDate(c.createdAt), issText(c), c.assignee ? 'Assigned to ' + c.assignee + (c.assigneeCo ? ' (company)' : '') : '', cmtLocText(c), c.sheet ? 'On sheet ' + (c.sheet.number || c.sheet.name || '') : ''].filter(Boolean).join(' · '), 9, {grey:true});
      if ((c.text || '').includes('\n')) D.text(c.text.split('\n').slice(1).join('\n'), 10);
      let pics = 0; const ph = o.page1 ? 400 : 280;
      for (const im of (c.images || []).filter(x => safeId(x.assetId)).slice(0, 3)) { try { D.image(await imgToBytes('/_blob/' + im.assetId, 'image/jpeg', 1400, 0.82), ph); pics++; } catch {} }
      if (!pics) { try { const b = await cmtShot(c); if (b) { const u = URL.createObjectURL(b); D.image(await imgToBytes(u, 'image/jpeg', 1400, 0.82), ph); URL.revokeObjectURL(u); } } catch {} }
      const els = c.elements || []; if (els.length) D.text('Elements (' + (c.elementCount || els.length) + '): ' + els.slice(0, 12).map(e => (e.name || e.cls) + ' [' + e.cls + ']').join('; ') + (els.length > 12 ? ' …' : ''), 8, {grey:true});
      const th = threadOf(c); if (th.length) { D.space(2); for (const m of th) D.text((m.by === 'claude' ? 'Claude' + (m.v ? ' (V' + m.v + ')' : '') : m.by === 'rule' ? 'Automation' : 'Reviewer') + (m.at ? ', ' + fmtDate(m.at) : '') + ': ' + m.text, 9, {indent:12}); }
      D.space(6);
    }
    const who = dash.who && dash.who !== '-' ? '_' + fnSafe(dash.who) : '', bytes = D.done(), name = 'Issue_report_' + fnSafe(dash.project || 'all') + who + '_' + today() + '.pdf';
    if (await saveFile(name, bytes, 'application/pdf')) say('Saved ' + name + ' (' + list.length + ' issues)'); else say('');
  } catch (err) { say(''); toast('Could not build the report: ' + err.message); }
  finally { rptBusy = false; setSel(sel0); flyTo(cam0.p, cam0.t, 0); }
}

/* the report options row under Share and hand over */
function rptOptHtml(people) {
  const o = rptOpt(), op = (v, t, cur) => '<option value="' + esc(v) + '"' + (v === (cur || '') ? ' selected' : '') + '>' + esc(t) + '</option>';
  return '<div class="rptopt"><div class="mute">Report options</div><div class="row"><select data-rpt="who" aria-label="Report for" title="Report on one person\'s issues (the same as Assigned to above)">' + op('', 'Everyone', dash.who) + op('-', 'Unassigned', dash.who) + people.map(p => op(p, p, dash.who)).join('') + '</select>' +
    '<select data-rpt="group" aria-label="Group the report">' + RPT_GROUP.map(([v, t]) => op(v, t, o.group)).join('') + '</select></div><div class="row">' +
    '<label><input type="checkbox" data-rpt="cover"' + (o.cover ? ' checked' : '') + '><span>Cover page</span></label>' +
    '<label><input type="checkbox" data-rpt="page1"' + (o.page1 ? ' checked' : '') + '><span>One issue per page</span></label></div></div>';
}

/* a picture of a comment's saved view, with its markup drawn on top: the comment's model must be the open one
   and the comment must hold a camera. Moves the camera and selection (the caller puts them back). → JPEG Blob or null */
async function cmtShot(c, type = 'image/jpeg') {
  if (active?.doc.id !== c.modelId || !c.camera?.pos) return null;
  setSel(keysForComment(c)); tween = null; camera.position.fromArray(c.camera.pos); controls.target.fromArray(c.camera.target); camera.lookAt(controls.target); controls.update(); await sleep(60);
  const b = await captureCanvas(type, 0.85); if (!b || !c.sketch?.strokes?.length) return b;
  const bmp = await createImageBitmap(b), cv2 = document.createElement('canvas'); cv2.width = bmp.width; cv2.height = bmp.height; const x = cv2.getContext('2d'); x.drawImage(bmp, 0, 0);
  r3SkPaint(x, cv2.width, cv2.height, c.sketch.strokes);
  return new Promise(r => cv2.toBlob(r, type, 0.85));
}

/* ---------- Arabic and other text the PDF's built-in font can't show ---------- */
const r3NeedsRaster = (s, code) => { for (const ch of String(s)) { if (ch === '?' || ch === '→') continue; if (code(ch) === 63) return true; } return false; };

const r3IsRtl = s => { for (const ch of String(s)) { const u = ch.codePointAt(0); if ((u >= 0x590 && u <= 0x8ff) || (u >= 0xfb1d && u <= 0xfdff) || (u >= 0xfe70 && u <= 0xfeff)) return true; if (/[A-Za-z]/.test(ch)) return false; } return false; };

/* ---------- PDF: lines with Arabic (or other text Helvetica cannot draw) become small pictures, so they no longer print as “?” ---------- */
let r3PdfCv = null;

function r3PdfLine(s, size, bold, grey, W) { // → {bytes, w, h} JPEG of one line, 3 px per point
  const k = 3, c = r3PdfCv || (r3PdfCv = document.createElement('canvas')), x = c.getContext('2d'), font = (bold ? '700 ' : '400 ') + size * k + 'px "Segoe UI", Tahoma, "Noto Naskh Arabic", "Noto Sans Arabic", Arial, sans-serif';
  x.font = font; const rtl = r3IsRtl(s), tw = Math.min(W * k, Math.ceil(x.measureText(s).width) + 4), w = rtl ? W * k : tw, h = Math.ceil(size * 1.45 * k);
  c.width = Math.max(4, w); c.height = h; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, h); x.font = font; x.fillStyle = grey ? '#6b6b6b' : '#000'; x.textBaseline = 'alphabetic'; x.direction = rtl ? 'rtl' : 'ltr'; x.textAlign = rtl ? 'right' : 'left';
  x.fillText(s, rtl ? c.width - 2 : 2, Math.round(size * 1.1 * k));
  const b64 = c.toDataURL('image/jpeg', 0.9).split(',')[1], bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return {bytes, w:c.width, h:c.height, pw:c.width / k, ph:h / k};
}

function r3WrapCanvas(s, size, width, bold) {
  const c = r3PdfCv || (r3PdfCv = document.createElement('canvas')), x = c.getContext('2d'); x.font = (bold ? '700 ' : '400 ') + size + 'px "Segoe UI", Tahoma, "Noto Naskh Arabic", Arial, sans-serif';
  const out = []; for (const para of String(s || '').split('\n')) { let line = ''; for (const w of para.split(/ +/)) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > width && line) { out.push(line); line = w; } else line = t; } out.push(line); } return out;
}

function pdfLayout() {
  const M = 40, W = 595 - 2 * M, pages = [], imgs = []; let pg = null, y = 0;
  const newPage = () => { pg = {ops:[], imgs:[]}; pages.push(pg); y = 842 - M; };
  const need = h => { if (!pg || y - h < M) newPage(); };
  const text = (s, size = 10, {bold = false, grey = false, indent = 0, gap = 2} = {}) => {
    for (const para of String(s ?? '').split('\n')) {
      if (!r3NeedsRaster(para, winCode)) { for (const l of wrapText(para, size, W - indent, bold)) { need(size + gap); y -= size + gap; pg.ops.push((grey ? '0.42 g ' : '0 g ') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + (M + indent).toFixed(1) + ' ' + y.toFixed(1) + ' Td ' + pdfStr(l) + ' Tj ET'); } continue; }
      for (const l of r3WrapCanvas(para, size, W - indent, bold)) { const im = r3PdfLine(l, size, bold, grey, W - indent), lh = Math.max(size + gap, im.ph * 0.8); need(lh); y -= lh;
        const id = imgs.push({bytes:im.bytes, w:im.w, h:im.h}) - 1; pg.imgs.push(id); const x0 = M + indent, yb = y - (im.ph - size * 1.1);
        pg.ops.push('q ' + im.pw.toFixed(2) + ' 0 0 ' + im.ph.toFixed(2) + ' ' + x0.toFixed(1) + ' ' + yb.toFixed(1) + ' cm /Im' + id + ' Do Q'); }
    }
  };
  const space = h => { y -= h; if (pg && y < M) newPage(); };
  const rule = () => { need(8); y -= 6; pg.ops.push('0.85 G 0.6 w ' + M + ' ' + y.toFixed(1) + ' m ' + (M + W) + ' ' + y.toFixed(1) + ' l S'); y -= 4; };
  const image = (im, maxH = 300) => { const k = Math.min(W / im.w, maxH / im.h, 1), w = im.w * k, h = im.h * k; need(h + 6); y -= h + 4; const id = imgs.push(im) - 1; pg.imgs.push(id); pg.ops.push('q ' + w.toFixed(1) + ' 0 0 ' + h.toFixed(1) + ' ' + M + ' ' + y.toFixed(1) + ' cm /Im' + id + ' Do Q'); y -= 2; };
  newPage(); return {text, space, rule, image, page:() => { if (pg.ops.length) newPage(); }, done:() => makePdf(pages, imgs)};
}
