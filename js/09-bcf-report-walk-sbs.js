'use strict';
/* IFC Library, part 09-bcf-report-walk-sbs.js: BCF, issue report PDF, property compare, walk, sequence, exploded view, phone mode, sheet beside 3D, wiring.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ---------- BCF 2.1 export / import ---------- */
const xmlEsc = s => String(s ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
function hashGuid(s) { // stable UUID-shaped id from a string
  const h = [0x811c9dc5, 0x01000193, 0x6b43a9b5, 0x2f8a6c1d].map((seed, k) => { let x = seed ^ (k * 0x9e3779b9); for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; x ^= x >>> 13; } return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-' + ((parseInt(h[16], 16) & 3) | 8).toString(16) + h.slice(17, 20) + '-' + h.slice(20, 32);
}
const W2I = p => anchor ? toIfc(p) : new THREE.Vector3(p.x, -p.z, p.y), I2W = p => anchor ? p.clone().applyMatrix4(anchor) : new THREE.Vector3(p.x, p.z, -p.y);
const D2I = d => anchor ? dirToIfc(d) : new THREE.Vector3(d.x, -d.z, d.y), I2Wd = d => anchor ? d.clone().transformDirection(anchor) : new THREE.Vector3(d.x, d.z, -d.y);
const xyz = (tag, v) => '<' + tag + '><X>' + v.x.toFixed(6) + '</X><Y>' + v.y.toFixed(6) + '</Y><Z>' + v.z.toFixed(6) + '</Z></' + tag + '>';
const BCF_ST = s => s === 'closed' ? 'Closed' : s === 'review' ? 'Resolved' : 'Open';
async function imgToBytes(src, type = 'image/png', max = 1600, q = 0.85) {
  const r = await fetch(src); if (!r.ok) throw new Error('image ' + r.status); const bmp = await createImageBitmap(await r.blob());
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width*k)); c.height = Math.max(1, Math.round(bmp.height*k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  const b = await new Promise(res => c.toBlob(res, type, q)); return {bytes:new Uint8Array(await b.arrayBuffer()), w:c.width, h:c.height};
}
async function exportBcf(list) {
  if (!list.length) return toast('No comments in this list');
  const files = {'bcf.version':strU8('<?xml version="1.0" encoding="UTF-8"?>\n<Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>')}; let n = 0;
  const msg = $('bcfmsg'); if (msg) msg.textContent = 'Preparing ' + list.length + ' topics…';
  for (const c of list) {
    const tg = hashGuid(c.id), vg = hashGuid(c.id + ':vp'), s = statusOf(c), th = threadOf(c), who = 'IFC Library';
    let snap = ''; const img = (c.images || []).find(i => safeId(i.assetId));
    if (img) { try { files[tg + '/snapshot.png'] = (await imgToBytes('/_blob/' + img.assetId)).bytes; snap = '<Snapshot>snapshot.png</Snapshot>'; } catch {} }
    let cam = '';
    if (c.camera?.pos) {
      const P = new THREE.Vector3(...c.camera.pos), T = new THREE.Vector3(...c.camera.target), dir = D2I(T.clone().sub(P).normalize()), up = D2I(new THREE.Vector3(0, 1, 0)), ip = W2I(P);
      const upv = up.clone().sub(dir.clone().multiplyScalar(up.dot(dir))).normalize();
      cam = c.camera.ortho ? '<OrthogonalCamera>' + xyz('CameraViewPoint', ip) + xyz('CameraDirection', dir) + xyz('CameraUpVector', upv) + '<ViewToWorldScale>' + (P.distanceTo(T) * 0.8).toFixed(4) + '</ViewToWorldScale></OrthogonalCamera>'
        : '<PerspectiveCamera>' + xyz('CameraViewPoint', ip) + xyz('CameraDirection', dir) + xyz('CameraUpVector', upv) + '<FieldOfView>45</FieldOfView></PerspectiveCamera>';
    }
    files[tg + '/viewpoint.bcfv'] = strU8('<?xml version="1.0" encoding="UTF-8"?>\n<VisualizationInfo Guid="' + vg + '"><Components>' + ((c.elements || []).length ? '<Selection>' + c.elements.filter(e => e.guid).slice(0, 2000).map(e => '<Component IfcGuid="' + xmlEsc(e.guid) + '"/>').join('') + '</Selection>' : '') + '<Visibility DefaultVisibility="true"/></Components>' + cam + '</VisualizationInfo>');
    const title = '#' + (c.n || '?') + ' ' + (c.text || '').split('\n')[0].slice(0, 120);
    files[tg + '/markup.bcf'] = strU8('<?xml version="1.0" encoding="UTF-8"?>\n<Markup><Header><File isExternal="true"><Filename>' + xmlEsc(c.fileName || c.modelName || '') + '</Filename><Date>' + xmlEsc(c.createdAt || nowISO()) + '</Date></File></Header>' +
      '<Topic Guid="' + tg + '" TopicType="' + (c.clash ? 'Clash' : 'Issue') + '" TopicStatus="' + BCF_ST(s) + '"><Title>' + xmlEsc(title) + '</Title>' + (c.n ? '<Index>' + (c.n|0) + '</Index>' : '') + '<Labels>' + xmlEsc(c.project || UNSORTED) + '</Labels><CreationDate>' + xmlEsc(c.createdAt || nowISO()) + '</CreationDate><CreationAuthor>' + who + '</CreationAuthor>' +
      (c.editedAt ? '<ModifiedDate>' + xmlEsc(c.editedAt) + '</ModifiedDate>' : '') + (c.assignee ? '<AssignedTo>' + xmlEsc(c.assignee) + '</AssignedTo>' : '') + '<Description>' + xmlEsc((c.text || '') + '\n\nModel: ' + (c.modelName || '') + (c.version ? ' V' + c.version : '')) + '</Description></Topic>' +
      th.map((m, k) => '<Comment Guid="' + hashGuid(c.id + ':m' + k) + '"><Date>' + xmlEsc(m.at || c.createdAt || nowISO()) + '</Date><Author>' + (m.by === 'claude' ? 'Claude' : 'Reviewer') + '</Author><Comment>' + xmlEsc(m.text) + '</Comment><Viewpoint Guid="' + vg + '"/></Comment>').join('') +
      '<Viewpoints Guid="' + vg + '"><Viewpoint>viewpoint.bcfv</Viewpoint>' + snap + '</Viewpoints></Markup>');
    n++;
  }
  const zip = window.fflate.zipSync(files, {level:6}), name = fnSafe((dash.project || 'Issues') + (dash.model ? '_' + (docs.find(d => d.id === dash.model)?.name || '') : '')) + '_' + today() + '.bcf';
  if (await saveFile(name, zip, 'application/octet-stream')) { toast(n + ' topics exported to BCF'); if (msg) msg.textContent = n + ' topics saved as ' + name; } else if (msg) msg.textContent = '';
}
const xq = (el, tag) => el?.getElementsByTagName(tag)[0] || null, xt = (el, tag) => (xq(el, tag)?.textContent || '').trim();
const xv = el => el ? new THREE.Vector3(+xt(el, 'X') || 0, +xt(el, 'Y') || 0, +xt(el, 'Z') || 0) : null;
async function importBcf(file) {
  const msg = $('bcfmsg'); if (!ensureDb()) return; if (!active?.doc.id) return toast('Open the library model these issues belong to first');
  let z; try { z = window.fflate.unzipSync(new Uint8Array(await file.arrayBuffer())); } catch (err) { return toast('Not a BCF file: ' + err.message); }
  const dec = new TextDecoder(), P = new DOMParser(), G = guidMap(active), topics = Object.keys(z).filter(p => /(^|\/)markup\.bcf$/i.test(p));
  if (!topics.length) return toast('No topics found in that BCF file');
  let made = 0, skipped = 0, found = 0, total = 0, n = Math.max(nextN(active.doc.id), comments.reduce((m, c) => Math.max(m, c.n || 0), 0) + 1);
  for (const path of topics) {
    const dir = path.replace(/markup\.bcf$/i, ''), x = P.parseFromString(dec.decode(z[path]), 'application/xml'), tp = xq(x, 'Topic'); if (!tp) continue;
    const tg = tp.getAttribute('Guid') || dir; if (allCmts.some(c => c.bcf === tg)) { skipped++; continue; }
    const st = (tp.getAttribute('TopicStatus') || '').toLowerCase(), status = /closed/.test(st) ? 'closed' : /resolved|done|fixed/.test(st) ? 'review' : 'open';
    const vpEl = xq(x, 'Viewpoints'), vpFile = xt(vpEl, 'Viewpoint') || 'viewpoint.bcfv', snapFile = xt(vpEl, 'Snapshot');
    const vpx = z[dir + vpFile] ? P.parseFromString(dec.decode(z[dir + vpFile]), 'application/xml') : null;
    const guids = vpx ? [...vpx.getElementsByTagName('Selection')].flatMap(s => [...s.getElementsByTagName('Component')].map(c => c.getAttribute('IfcGuid'))).filter(Boolean) : [];
    const els = []; for (const g of guids.slice(0, 500)) { total++; const h = G.get(g); if (h) { found++; els.push(elRec(active, parseKey(h.key).id)); } }
    let camera0 = null; const pc = vpx && (xq(vpx, 'PerspectiveCamera') || xq(vpx, 'OrthogonalCamera'));
    if (pc) { const p = xv(xq(pc, 'CameraViewPoint')), d = xv(xq(pc, 'CameraDirection')); if (p && d && d.lengthSq() > 0) { const wp = I2W(p), wd = I2Wd(d.normalize()), dist = sceneBox ? Math.max(sceneBox.getSize(new THREE.Vector3()).length() * 0.25, 2) : 10; camera0 = {pos:wp.toArray(), target:wp.clone().addScaledVector(wd, dist).toArray(), ortho:pc.tagName === 'OrthogonalCamera'}; } }
    const images = []; if (snapFile && z[dir + snapFile] && assets) { try { const a = await assets.upload(new Blob([z[dir + snapFile]], {type:/\.jpe?g$/i.test(snapFile) ? 'image/jpeg' : 'image/png'})); images.push({assetId:a.id, name:snapFile}); } catch {} }
    const thread = [...x.getElementsByTagName('Comment')].filter(c => c.parentNode === x.documentElement).map(c => ({by:'you', text:(xt(c, 'Author') ? xt(c, 'Author') + ': ' : '') + (xq(c, 'Comment')?.textContent || '').trim(), at:xt(c, 'Date') || nowISO()})).filter(m => m.text.length > 2).slice(0, 50);
    const text = (xt(tp, 'Title') + (xt(tp, 'Description') ? '\n' + xt(tp, 'Description') : '')).trim() || '(BCF topic)';
    try {
      await db.doc('comments/' + uid('c-')).set({modelId:active.doc.id, modelName:active.doc.name || '', project:active.doc.project || UNSORTED, version:active.n, fileName:active.ver?.fileName || '', n:n++, text, status, images, elements:els, elementCount:els.length,
        ...(camera0 ? {camera:camera0} : {}), ...(thread.length ? {thread} : {}), ...(xt(tp, 'AssignedTo') ? {assignee:xt(tp, 'AssignedTo')} : {}), bcf:tg, bcfFile:file.name, createdAt:xt(tp, 'CreationDate') || nowISO(), importedAt:nowISO()});
      made++;
    } catch (err) { toast('Stopped: ' + err.message); break; }
    if (msg) msg.textContent = 'Imported ' + made + ' of ' + topics.length + '…';
  }
  const line = made + ' topics imported onto ' + labelOf(active) + (skipped ? ', ' + skipped + ' already here' : '') + (total ? ', ' + found + ' of ' + total + ' linked items found in this version' : '');
  if (msg) msg.textContent = line; toast(line);
}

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
function pdfLayout() { // a tiny page flow: text lines and pictures, new page when full
  const M = 40, W = 595 - 2*M, pages = [], imgs = []; let pg = null, y = 0;
  const newPage = () => { pg = {ops:[], imgs:[]}; pages.push(pg); y = 842 - M; };
  const need = h => { if (!pg || y - h < M) newPage(); };
  const text = (s, size = 10, {bold = false, grey = false, indent = 0, gap = 2} = {}) => { for (const l of wrapText(s, size, W - indent, bold)) { need(size + gap); y -= size + gap; pg.ops.push((grey ? '0.42 g ' : '0 g ') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + (M + indent).toFixed(1) + ' ' + y.toFixed(1) + ' Td ' + pdfStr(l) + ' Tj ET'); } };
  const space = h => { y -= h; if (pg && y < M) newPage(); };
  const rule = () => { need(8); y -= 6; pg.ops.push('0.85 G 0.6 w ' + M + ' ' + y.toFixed(1) + ' m ' + (M + W) + ' ' + y.toFixed(1) + ' l S'); y -= 4; };
  const image = (im, maxH = 300) => { const k = Math.min(W / im.w, maxH / im.h, 1), w = im.w*k, h = im.h*k; need(h + 6); y -= h + 4; const id = imgs.push(im) - 1; pg.imgs.push(id); pg.ops.push('q ' + w.toFixed(1) + ' 0 0 ' + h.toFixed(1) + ' ' + M + ' ' + y.toFixed(1) + ' cm /Im' + id + ' Do Q'); y -= 2; };
  newPage(); return {text, space, rule, image, done:() => makePdf(pages, imgs)};
}
let rptBusy = false;
async function issueReport(list) {
  if (!list.length) return toast('No comments in this list'); if (rptBusy) return; rptBusy = true;
  const msg = $('bcfmsg'), say = t => { if (msg) msg.textContent = t; };
  const cam0 = {p:camera.position.clone(), t:controls.target.clone()}, sel0 = [...sel];
  try {
    const D = pdfLayout(), counts = ['open', 'review', 'closed'].map(s => list.filter(c => statusOf(c) === s).length);
    D.text('Issue report', 20, {bold:true, gap:6}); D.text((dash.project || 'All projects') + (dash.model ? ' · ' + (docs.find(d => d.id === dash.model)?.name || '') : '') + ' · ' + new Date().toLocaleDateString(undefined, {day:'numeric', month:'long', year:'numeric'}), 10, {grey:true});
    D.text(list.length + ' issues: ' + counts[0] + ' open, ' + counts[1] + ' to review, ' + counts[2] + ' closed', 10, {grey:true}); D.space(6);
    for (let i = 0; i < list.length; i++) {
      const c = list[i], s = statusOf(c); say('Building page for #' + (c.n || '?') + ' (' + (i+1) + ' of ' + list.length + ')…');
      D.rule(); D.text('#' + (c.n || '?') + '  ' + (c.text || '').split('\n')[0].slice(0, 160), 13, {bold:true, gap:4});
      D.text([s === 'review' ? 'To review' : ST[s], (c.modelName || '') + (c.version ? ' V' + c.version : ''), c.project || '', fmtDate(c.createdAt), c.assignee ? 'Assigned to ' + c.assignee : '', c.sheet ? 'On sheet ' + (c.sheet.number || c.sheet.name || '') : ''].filter(Boolean).join(' · '), 9, {grey:true});
      if ((c.text || '').includes('\n')) D.text(c.text.split('\n').slice(1).join('\n'), 10);
      let pics = 0;
      for (const im of (c.images || []).filter(x => safeId(x.assetId)).slice(0, 3)) { try { D.image(await imgToBytes('/_blob/' + im.assetId, 'image/jpeg', 1400, 0.82), 280); pics++; } catch {} }
      if (!pics && active?.doc.id === c.modelId && c.camera?.pos) {
        try { setSel(keysForComment(c)); tween = null; camera.position.fromArray(c.camera.pos); controls.target.fromArray(c.camera.target); camera.lookAt(controls.target); controls.update(); await sleep(60);
          const b = await captureCanvas('image/jpeg', 0.85); if (b) D.image(await imgToBytes(URL.createObjectURL(b), 'image/jpeg', 1400, 0.82), 280); } catch {}
      }
      const els = c.elements || []; if (els.length) D.text('Elements (' + (c.elementCount || els.length) + '): ' + els.slice(0, 12).map(e => (e.name || e.cls) + ' [' + e.cls + ']').join('; ') + (els.length > 12 ? ' …' : ''), 8, {grey:true});
      const th = threadOf(c); if (th.length) { D.space(2); for (const m of th) D.text((m.by === 'claude' ? 'Claude' + (m.v ? ' (V' + m.v + ')' : '') : 'Reviewer') + (m.at ? ', ' + fmtDate(m.at) : '') + ': ' + m.text, 9, {indent:12}); }
      D.space(6);
    }
    const bytes = D.done(), name = 'Issue_report_' + fnSafe(dash.project || 'all') + '_' + today() + '.pdf';
    if (await saveFile(name, bytes, 'application/pdf')) say('Saved ' + name + ' (' + list.length + ' issues)'); else say('');
  } catch (err) { say(''); toast('Could not build the report: ' + err.message); }
  finally { rptBusy = false; setSel(sel0); flyTo(cam0.p, cam0.t, 0); }
}

/* ---------- compare: property changes ---------- */
function compareProps() { // marks items whose properties changed (same shape) as changed too
  if (!compare || compare.pdone) return; compare.pdone = true; compare.pdiff = new Map();
  const H = buildIndex(compare.head), B = buildIndex(compare.base), BG = guidMap(compare.base), HG = guidMap(compare.head);
  for (const [g, h] of HG) { const b = BG.get(g); if (!b) continue; const hid = parseKey(h.key).id, bid = parseKey(b.key).id, d = propDiff(H.get(hid), B.get(bid)); if (d.length) { compare.pdiff.set(h.key, {d, bid}); compare.mod.add(h.key); } }
}
function propDiff(a, b) {
  if (!a || !b) return []; const out = [];
  for (const k of ATTRS) if (k !== 'Model' && String(a[k] ?? '') !== String(b[k] ?? '')) out.push([k, b[k], a[k]]);
  for (const k of new Set([...Object.keys(a.props), ...Object.keys(b.props)])) if (String(a.props[k] ?? '') !== String(b.props[k] ?? '')) out.push([k, b.props[k], a.props[k]]);
  return out;
}
function propDiffHtml() {
  if (!compare || sel.size !== 1) return ''; const k = [...sel][0], {L, id} = parseKey(k); if (L !== compare.head || !compare.mod.has(k)) return '';
  const pd = compare.pdiff?.get(k), g = val(lineOf(L, id).GlobalId), bh = guidMap(compare.base).get(g), d = pd ? pd.d : propDiff(buildIndex(L).get(id), bh && buildIndex(compare.base).get(parseKey(bh.key).id));
  const shape = guidMap(L).get(g)?.sig !== bh?.sig;
  return '<h3>Changed since V' + compare.base.n + '</h3>' + (shape ? '<p class="mute">Its shape or position changed.</p>' : '') + (d.length ? '<table class="kv"><tr><th>Property</th><th>V' + compare.base.n + '</th><th>V' + L.n + '</th></tr>' + d.slice(0, 200).map(([p, o, n]) => '<tr><td>' + esc(p) + '</td><td class="old">' + esc(o ?? '—') + '</td><td class="new">' + esc(n ?? '—') + '</td></tr>').join('') + '</table>' : '<p class="mute">No property values changed.</p>');
}
function compareCsv() {
  if (!compare) return; compareProps(); const rows = [['Change', 'Class', 'Name', 'GlobalId', 'Property', 'V' + compare.base.n, 'V' + compare.head.n]];
  const H = compare.head, B = compare.base;
  for (const k of compare.add) { const {id} = parseKey(k), e = elRec(H, id); rows.push(['Added', e.cls, e.name, e.guid, '', '', '']); }
  for (const k of compare.del) { const {id} = parseKey(k), e = elRec(B, id); rows.push(['Removed', e.cls, e.name, e.guid, '', '', '']); }
  for (const k of compare.mod) { const {id} = parseKey(k), e = elRec(H, id), g = e.guid, bh = guidMap(B).get(g), d = compare.pdiff.get(k)?.d || [];
    if (guidMap(H).get(g)?.sig !== bh?.sig) rows.push(['Changed', e.cls, e.name, g, '(shape or position)', '', '']);
    for (const [p, o, n] of d) rows.push(['Changed', e.cls, e.name, g, p, o ?? '', n ?? '']); }
  saveFile(fnSafe((H.doc.name || 'model') + '_V' + B.n + '_to_V' + H.n) + '_changes.csv', toCsv(rows), 'text/csv');
}

/* ---------- colour by any property ---------- */
const byId = f => 'p:by:' + encodeURIComponent(f);
const byProfile = id => { const f = decodeURIComponent(id.slice(5)); return {id, name:'Colour by ' + f, colorBy:f}; };

/* ---------- walk mode: eye height, gravity, collision ---------- */
let walkOpt = store.get('walk', {grav:true, coll:true});
const EYE_H = 1.6, STEP_H = 0.45, RAD_W = 0.25, wray = new THREE.Raycaster();
function nearMeshes(p, r) { const out = [], b = new THREE.Box3(p.clone().subScalar(r), p.clone().addScalar(r)); for (const m of meshByKey.values()) if (m.visible && m.userData.wb.intersectsBox(b)) out.push(m); return out; }
function hitDist(from, dir, far, list) { wray.set(from, dir); wray.far = far; const h = wray.intersectObjects(list, false).find(x => !clipped(x.point)); return h ? h.distance : Infinity; }
function startWalk() {
  if (walk || !views.length) return; if (ortho) setOrtho(false); tween = null;
  const d = controls.target.clone().sub(camera.position).normalize();
  walk = {yaw:Math.atan2(-d.x, -d.z), pitch:Math.asin(Math.max(-0.99, Math.min(0.99, d.y))), keys:new Set(), vy:0, t:performance.now(), look:null, pad:new Set()};
  camera.near = 0.05; camera.updateProjectionMatrix();
  $('walk').classList.add('on'); $('walkhud').hidden = false; $('walkhud').innerHTML = walkHud(); stage.classList.add('walking');
  toast('Walk: W A S D or arrows to move, drag to look, Q / E up and down, Shift to run, Esc to stop');
  walk.raf = requestAnimationFrame(walkTick);
}
function stopWalk() {
  if (!walk) return; cancelAnimationFrame(walk.raf); walk = null; $('walk').classList.remove('on'); $('walkhud').hidden = true; stage.classList.remove('walking');
  const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3); controls.update(); redraw();
}
const walkHud = () => '<div class="wpad"><span></span><button data-wk="f" aria-label="Forward">▲</button><span></span><button data-wk="l" aria-label="Turn left">◀</button><button data-wk="b" aria-label="Back">▼</button><button data-wk="r" aria-label="Turn right">▶</button></div>' +
  '<div class="wopt"><label class="chk"><input type="checkbox" id="wgrav"' + (walkOpt.grav ? ' checked' : '') + '> Gravity</label><label class="chk"><input type="checkbox" id="wcoll"' + (walkOpt.coll ? ' checked' : '') + '> Collision</label><div class="row"><button data-wk="u" aria-label="Up">Up</button><button data-wk="d" aria-label="Down">Down</button><button id="wstop">Stop walking</button></div></div>';
function walkTick(now) {
  if (!walk) return; const dt = Math.min(0.1, (now - walk.t) / 1000); walk.t = now;
  const k = walk.keys, p = walk.pad, run = k.has('shift') ? 3 : 1, sp = 1.5 * run * dt;
  let f = 0, s = 0, u = 0;
  if (k.has('w') || k.has('arrowup') || p.has('f')) f += 1; if (k.has('s') || k.has('arrowdown') || p.has('b')) f -= 1;
  if (k.has('d')) s += 1; if (k.has('a')) s -= 1;
  if (k.has('arrowleft') || p.has('l')) walk.yaw += 1.6 * dt; if (k.has('arrowright') || p.has('r')) walk.yaw -= 1.6 * dt;
  if (k.has('e') || p.has('u')) u += 1; if (k.has('q') || p.has('d')) u -= 1;
  const fwd = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x), pos = camera.position.clone();
  const mv = fwd.multiplyScalar(f * sp).addScaledVector(right, s * sp), near = (walkOpt.coll || walkOpt.grav) ? nearMeshes(pos, 3) : [];
  if (mv.lengthSq() > 0) {
    if (walkOpt.coll) for (const ax of ['x', 'z']) { const v = new THREE.Vector3(); v[ax] = mv[ax]; const L = Math.abs(v[ax]); if (!L) continue; v.normalize();
      const knee = pos.clone(); knee.y -= EYE_H - STEP_H - 0.05; if (Math.min(hitDist(pos, v, L + RAD_W, near), hitDist(knee, v, L + RAD_W, near)) < L + RAD_W) mv[ax] = 0; }
    pos.add(mv);
  }
  if (u) { walk.vy = 0; pos.y += u * 1.2 * run * dt; }
  else if (walkOpt.grav) {
    const fl = hitDist(pos, new THREE.Vector3(0, -1, 0), 60, near.length ? near : nearMeshes(pos, 60));
    if (fl === Infinity) walk.vy = 0;
    else if (fl < EYE_H - 0.01) { if (EYE_H - fl <= STEP_H + 0.05) pos.y += Math.min(EYE_H - fl, 4 * dt); walk.vy = 0; }
    else if (fl > EYE_H + 0.01) { walk.vy = Math.max(walk.vy - 9.8 * dt, -20); pos.y += Math.max(walk.vy * dt, -(fl - EYE_H)); }
    else walk.vy = 0;
  }
  camera.position.copy(pos);
  const look = new THREE.Vector3(-Math.sin(walk.yaw) * Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw) * Math.cos(walk.pitch));
  controls.target.copy(pos).add(look); redraw();
  walk.raf = requestAnimationFrame(walkTick);
}
function walkWheel(e) { const d = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)); camera.position.addScaledVector(d, e.deltaY < 0 ? 0.5 : -0.5); }
cv.addEventListener('pointerdown', e => { if (!walk) return; e.stopImmediatePropagation(); e.preventDefault(); walk.look = {id:e.pointerId, x:e.clientX, y:e.clientY}; try { cv.setPointerCapture(e.pointerId); } catch {} }, {capture:true});
addEventListener('pointermove', e => { if (!walk?.look || e.pointerId !== walk.look.id) return; e.stopImmediatePropagation(); const dx = e.clientX - walk.look.x, dy = e.clientY - walk.look.y; walk.look.x = e.clientX; walk.look.y = e.clientY;
  walk.yaw -= dx * 0.004; walk.pitch = Math.max(-1.45, Math.min(1.45, walk.pitch - dy * 0.004)); }, {capture:true});
addEventListener('pointerup', e => { if (walk?.look && e.pointerId === walk.look.id) { walk.look = null; e.stopImmediatePropagation(); } }, {capture:true});
const WALKKEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'escape']);
addEventListener('keydown', e => { if (!walk || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return; const k = e.key.toLowerCase(); if (!WALKKEYS.has(k)) return; e.preventDefault(); e.stopImmediatePropagation(); if (k === 'escape') stopWalk(); else walk.keys.add(k); }, {capture:true});
addEventListener('keyup', e => { if (walk) walk.keys.delete(e.key.toLowerCase()); }, {capture:true});
addEventListener('blur', () => { if (walk) { walk.keys.clear(); walk.pad.clear(); } });

/* ---------- sequence player (build-up by any property, like a timeline) ---------- */
let seq = store.get('seq', {field:'Storey', order:'asc', mode:'build', speed:1}), seqSt = null;
const seqColor = mat({color:new THREE.Color('#22b45a'), ...PO}), seqLast = mat({color:new THREE.Color('#f59e0b'), ...PO});
function seqValues() {
  const keys = views.filter(v => v.role === 'view').flatMap(L => [...L.meshes.values()].map(m => m.userData.key)), by = new Map();
  for (const k of keys) { const m = meshByKey.get(k), e = entryOf(k), v = seq.field === 'Class' ? m.userData.cls : fieldVal(e, seq.field); if (v === '' || v == null) continue; const s = String(v); (by.get(s) || by.set(s, []).get(s)).push(k); }
  const yOf = ks => ks.reduce((a, k) => a + meshByKey.get(k).userData.wb.min.y, 0) / ks.length, isNum = [...by.keys()].every(v => num(v) != null), isDate = !isNum && [...by.keys()].every(v => !isNaN(Date.parse(v)));
  const vals = [...by.keys()].sort((a, b) => seq.field === 'Storey' ? yOf(by.get(a)) - yOf(by.get(b)) : isNum ? num(a) - num(b) : isDate ? Date.parse(a) - Date.parse(b) : a.localeCompare(b, undefined, {numeric:true}));
  if (seq.order === 'desc') vals.reverse();
  return {vals, by, all:keys};
}
function seqHtml() {
  const flds = [...ATTRS.filter(a => a !== 'GlobalId' && a !== 'Model'), ...fieldList().filter(f => !ATTRS.includes(f))], st = seqSt;
  return '<h3>Sequence player</h3><p class="mute" style="margin:0 0 6px">Builds the model step by step in the order of a property, such as storey, phase, a date or a sequence number.</p>' +
    '<div class="row"><span class="mute">Step by</span><input id="sqf" list="sqfl" value="' + esc(seq.field) + '" style="flex:1 1 140px"><datalist id="sqfl">' + flds.slice(0, 400).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="row" style="margin-top:4px"><select id="sqo"><option value="asc"' + (seq.order === 'asc' ? ' selected' : '') + '>Low to high (bottom up)</option><option value="desc"' + (seq.order === 'desc' ? ' selected' : '') + '>High to low</option></select><select id="sqm"><option value="build"' + (seq.mode === 'build' ? ' selected' : '') + '>Build up (hide later steps)</option><option value="hl"' + (seq.mode === 'hl' ? ' selected' : '') + '>Highlight each step only</option></select></div>' +
    '<div class="row" style="margin-top:6px">' + (st ? '<button id="sqprev">◀</button><button id="sqplay" class="on">' + (st.timer ? 'Pause' : 'Play') + '</button><button id="sqnext">▶</button><button id="sqstop">Stop</button>' : '<button id="sqgo" class="on">Start</button>') +
    '<span class="mute">Speed</span><select id="sqs">' + [0.5, 1, 2, 4].map(v => '<option value="' + v + '"' + (+seq.speed === v ? ' selected' : '') + '>' + v + ' step' + (v === 1 ? '' : 's') + '/s</option>').join('') + '</select></div>' +
    (st ? '<input type="range" id="sqr" min="0" max="' + (st.vals.length - 1) + '" value="' + st.i + '" style="width:100%;accent-color:var(--acc)" aria-label="Step"><p class="mute" id="sqlbl">' + seqLabel() + '</p>' : '');
}
const seqLabel = () => seqSt ? 'Step ' + (seqSt.i + 1) + ' of ' + seqSt.vals.length + ': ' + seq.field + ' = ' + seqSt.vals[seqSt.i] + ' (' + seqSt.by.get(seqSt.vals[seqSt.i]).length + ' items)' : '';
function seqStart() {
  const r = seqValues(); if (!r.vals.length) return toast('No items have a value for ' + seq.field);
  seqSt = {...r, i:0, timer:0}; seqApply(); renderMore();
}
function seqApply() {
  seqHide = new Set(); seqMat = new Map(); const st = seqSt;
  if (st) { const cur = st.vals[st.i];
    st.vals.forEach((v, j) => { for (const k of st.by.get(v)) { if (seq.mode === 'build' && j > st.i) seqHide.add(k); else if (v === cur) seqMat.set(k, seq.mode === 'build' ? seqLast : seqColor); } }); }
  const t = $('seqtag'); if (t) { t.hidden = !st; t.textContent = seqLabel(); }
  const l = $('sqlbl'); if (l) l.textContent = seqLabel(); const r = $('sqr'); if (r && st) r.value = st.i;
  applyVis(); paint();
}
function seqGo(i) { if (!seqSt) return; seqSt.i = Math.max(0, Math.min(seqSt.vals.length - 1, i)); seqApply(); }
function seqPlay(on) {
  if (!seqSt) return; clearInterval(seqSt.timer); seqSt.timer = 0;
  if (on) { if (seqSt.i >= seqSt.vals.length - 1) seqGo(0); seqSt.timer = setInterval(() => { if (!seqSt) return; if (seqSt.i >= seqSt.vals.length - 1) { seqPlay(false); return; } seqGo(seqSt.i + 1); }, 1000 / (+seq.speed || 1)); }
  const b = $('sqplay'); if (b) b.textContent = seqSt.timer ? 'Pause' : 'Play';
}
function seqStop() { if (seqSt) clearInterval(seqSt.timer); seqSt = null; seqApply(); renderMore(); }
$('p-more').addEventListener('change', e => { const t = e.target, m = {sqf:'field', sqo:'order', sqm:'mode', sqs:'speed'}[t.id]; if (m) { seq[m] = t.value; store.set('seq', seq); if (seqSt && m !== 'speed') { seqStop(); seqStart(); } else if (seqSt?.timer) seqPlay(true); } if (t.id === 'sqr') seqGo(+t.value); });
$('p-more').addEventListener('input', e => { if (e.target.id === 'sqr') seqGo(+e.target.value); });
$('p-more').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id;
  if (id === 'sqgo') { seq.field = $('sqf').value || 'Storey'; store.set('seq', seq); seqStart(); } else if (id === 'sqplay') seqPlay(!seqSt?.timer); else if (id === 'sqnext') { seqPlay(false); seqGo(seqSt.i + 1); } else if (id === 'sqprev') { seqPlay(false); seqGo(seqSt.i - 1); } else if (id === 'sqstop') seqStop(); });

/* ---------- exploded view ---------- */
let xp = store.get('xpl', {scope:'vis', mode:'centre', amt:0.5});
function xplHtml() {
  return '<h3>Exploded view</h3><p class="mute" style="margin:0 0 6px">Spreads items apart on screen to see inside. Nothing in the file changes.</p><div class="row"><select id="xsc2">' + scopeOptions(xp.scope) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="xmode"><option value="centre"' + (xp.mode === 'centre' ? ' selected' : '') + '>Out from the centre</option><option value="floors"' + (xp.mode === 'floors' ? ' selected' : '') + '>Floors apart (by storey)</option><option value="x"' + (xp.mode === 'x' ? ' selected' : '') + '>Along X</option><option value="y"' + (xp.mode === 'y' ? ' selected' : '') + '>Along Y</option><option value="z"' + (xp.mode === 'z' ? ' selected' : '') + '>Along Z</option></select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">Amount</span><input type="range" id="xamt" min="0" max="2" step="0.02" value="' + xp.amt + '" style="flex:1;accent-color:var(--acc)" aria-label="Explode amount"><button id="xoff"' + (xpl.size ? '' : ' disabled') + '>Put back</button></div>';
}
function explode() {
  const keys = scopeKeys(xp.scope), old = [...xpl.keys()]; xpl = new Map();
  if (keys.length && +xp.amt > 0) {
    const tb = k => { const m = meshByKey.get(k); return m.geometry.boundingBox.clone().applyMatrix4(m.parent.matrixWorld); }, tbs = ks => ks.reduce((b, k) => b.union(tb(k)), new THREE.Box3());
    const C = tbs(keys).getCenter(new THREE.Vector3()), a = +xp.amt, ax = {x:new THREE.Vector3(1, 0, 0), y:new THREE.Vector3(0, 0, -1), z:new THREE.Vector3(0, 1, 0)}[xp.mode];
    if (ax) ax.applyQuaternion(FQ);
    if (xp.mode === 'floors') {
      const by = new Map(); for (const k of keys) { const s = entryOf(k).Storey || '(none)'; (by.get(s) || by.set(s, []).get(s)).push(k); }
      const fl = [...by].map(([s, ks]) => ({ks, y:ks.reduce((t, k) => t + tb(k).min.y, 0) / ks.length})).sort((p, q) => p.y - q.y), H = tbs(keys).getSize(new THREE.Vector3()).y / Math.max(fl.length, 1);
      fl.forEach((f, i) => { for (const k of f.ks) xpl.set(k, new THREE.Vector3(0, i * H * a, 0)); });
    } else for (const k of keys) { const c = tb(k).getCenter(new THREE.Vector3()).sub(C); xpl.set(k, ax ? ax.clone().multiplyScalar(c.dot(ax) * a) : c.multiplyScalar(a)); }
  }
  xplStamp++; for (const k of new Set([...old, ...xpl.keys()])) { const m = meshByKey.get(k); if (m) setMeshMatrix(m, moves.get(k)?.W || new THREE.Matrix4()); }
  computeAnchors(); refreshEdges(); redraw(); const b = $('xoff'); if (b) b.disabled = !xpl.size;
}
let xTimer = 0;
$('p-more').addEventListener('input', e => { if (e.target.id === 'xamt') { xp.amt = +e.target.value; store.set('xpl', xp); clearTimeout(xTimer); xTimer = setTimeout(explode, 16); } });
$('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'xsc2') xp.scope = t.value; else if (t.id === 'xmode') xp.mode = t.value; else return; store.set('xpl', xp); if (xpl.size) explode(); });
$('p-more').addEventListener('click', e => { if ((e.target.closest('button') || e.target).id === 'xoff') { xp.amt = 0; store.set('xpl', xp); explode(); renderMore(); } });

/* ---------- phone mode ---------- */
function setPhone(on, quiet) {
  document.body.classList.toggle('phone', !!on); document.body.classList.remove('sheet-up'); if (!quiet) store.set('phoneSet', !!on);
  renderer.setPixelRatio(Math.min(devicePixelRatio, on ? 1.5 : 2)); resize(); const c = $('phonechk'); if (c) c.checked = !!on;
  if (!quiet) toast(on ? 'Phone mode on: tap Panel to show lists and properties' : 'Phone mode off');
}

/* ---------- sheets side by side: 2D and 3D linked, comments pinned on sheets, revision compare ---------- */
let sb = {id:store.get('sbsId', ''), v:null, cmp:'', pin:false}, SB = null, sbTok = 0, sbPinAt = null, sbCam = '';
const sbSheets = () => sheetDocs.filter(s => (s.project || UNSORTED) === projOf() && sheetVer(s));
const sbSheet = () => sheetDocs.find(s => s.id === sb.id);
function sbOpen(on) {
  const was = !$('sbs').hidden; on = on ?? !was;
  $('sbs').hidden = !on; $('app').classList.toggle('sbs-on', on); $('sbbtn').classList.toggle('on', on);
  if (on) { const list = sbSheets(); if (!sbSheet() && list.length) sb.id = list[0].id; sbHead(); if (!was) sbLoad(); } else { sb.pin = false; sbPinAt = null; }
  resize();
}
function sbHead() {
  const list = sbSheets(), s = sbSheet(), o = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(l) + '</option>';
  const vs = s ? versionsOf(s) : [], vn = sb.v ?? (s ? sheetVer(s)?.n : null);
  $('sbshd').innerHTML = (list.length ? '<select id="sbsel" aria-label="Sheet">' + list.map(x => o(x.id, (x.number ? x.number + ' ' : '') + (x.name || '') + (x.align ? '' : ' (not aligned)'), sb.id)).join('') + '</select>' : '<span class="mute">No sheets in ' + esc(projOf()) + ' yet. Add PDFs in the Sheets tab.</span>') +
    (vs.length > 1 ? '<select id="sbver" aria-label="Sheet version">' + vs.slice().reverse().map(v => o(v.n, 'Rev ' + (v.rev || 'V' + v.n), vn)).join('') + '</select><select id="sbcmp" aria-label="Compare with">' + o('', 'No compare', sb.cmp) + vs.filter(v => v.n !== vn).reverse().map(v => o(v.n, 'Compare with ' + (v.rev || 'V' + v.n), sb.cmp)).join('') + '</select>' : '') +
    (s ? '<button id="sbpin"' + (sb.pin ? ' class="on"' : '') + ' title="Click on the sheet to pin a comment there">Pin comment</button><button id="sbfit">Fit</button>' : '') + '<button id="sbx" aria-label="Close the sheet panel">✕</button>' +
    (sb.cmp ? '<div class="sblegend"><i style="background:#e11d48"></i>only in the older rev <i style="background:#22b45a"></i>new in this rev <i style="background:#111"></i>unchanged</div>' : '') +
    (s && !s.align ? '<div class="mute" style="width:100%">Align this sheet in the Sheets tab to link clicks with the 3D view.</div>' : '') +
    (sb.pin ? '<div class="mute" style="width:100%">Click a spot on the sheet for the comment.</div>' : '');
}
async function sbLoad(keep) {
  const s = sbSheet(), tok = ++sbTok, was = keep && SB ? {z:SB.z, x:SB.x, y:SB.y, w:SB.img.width} : null; if (!was) { SB = null; sbDraw(); } if (!s) return;
  const v = sb.v ? verOf(s, sb.v) : sheetVer(s), r = s.crop || [0, 0, v?.w || 612, v?.h || 792]; if (!v) return;
  $('sbmsg').textContent = 'Drawing ' + sheetLabel(s) + '…';
  try {
    const sh = sheetShow(s), a = await sheetPaint(v, r, {maxSide:3200}, sh, true); let img = a.canvas;
    if (sb.cmp) { const v2 = verOf(s, +sb.cmp), b = await sheetPaint(v2, r, {scale:a.scale}, {...sh, lys:(sh.lys || []).map(x => ({n:x.n, off:x.off}))}, true); img = sbDiff(a.canvas, b.canvas); }
    if (tok !== sbTok) return;
    SB = {img, scale:a.scale, rect:r, v:v.n, z:1, x:0, y:0}; $('sbmsg').textContent = '';
    if (was && was.w === img.width) { Object.assign(SB, {z:was.z, x:was.x, y:was.y}); sbDraw(); } else sbFit();
  } catch (err) { if (tok === sbTok) $('sbmsg').textContent = 'Could not draw this sheet: ' + err.message; }
}
function sbDiff(nw, old) { // red = only in the older revision, green = new, black = in both
  const w = nw.width, h = nw.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const o2 = document.createElement('canvas'); o2.width = w; o2.height = h; const ox = o2.getContext('2d', {willReadFrequently:true}); ox.fillStyle = '#fff'; ox.fillRect(0, 0, w, h); ox.drawImage(old, 0, 0);
  const A = nw.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, w, h), B = ox.getImageData(0, 0, w, h), x = c.getContext('2d'), out = x.createImageData(w, h), a = A.data, b = B.data, d = out.data;
  for (let i = 0; i < a.length; i += 4) { const na = 1 - (0.299*a[i] + 0.587*a[i+1] + 0.114*a[i+2]) / 255, nb = 1 - (0.299*b[i] + 0.587*b[i+1] + 0.114*b[i+2]) / 255;
    d[i] = 255 * (1 - na); d[i+1] = 255 * (1 - nb); d[i+2] = 255 * (1 - Math.max(na, nb)); d[i+3] = 255; }
  x.putImageData(out, 0, 0); return c;
}
const sbCv = () => $('sbscv');
function sbFit() { if (!SB) return; const r = $('sbswrap').getBoundingClientRect(); SB.z = Math.min(r.width / SB.img.width, r.height / SB.img.height) * 0.96; SB.x = (r.width - SB.img.width * SB.z) / 2; SB.y = (r.height - SB.img.height * SB.z) / 2; sbDraw(); }
/* sheet units (PDF points, y down) <-> panel pixels, and <-> world */
const sbToPx = (X, Y) => [SB.x + (X - SB.rect[0]) * SB.scale * SB.z, SB.y + (Y - SB.rect[1]) * SB.scale * SB.z];
const sbFromPx = (px, py) => [SB.rect[0] + (px - SB.x) / (SB.scale * SB.z), SB.rect[1] + (py - SB.y) / (SB.scale * SB.z)];
const sbInv = s => sheetWorldL(s).invert();
const sbW2S = (p, inv) => { const q = p.clone().applyMatrix4(inv); return [q.x, -q.y]; };
function sbDraw() {
  const c = sbCv(); if (!c || $('sbs').hidden) return; const r = $('sbswrap').getBoundingClientRect(), d = devicePixelRatio || 1;
  if (c.width !== Math.round(r.width*d) || c.height !== Math.round(r.height*d)) { c.width = Math.max(1, Math.round(r.width*d)); c.height = Math.max(1, Math.round(r.height*d)); c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; }
  const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); if (!SB) return; x.setTransform(d, 0, 0, d, 0, 0);
  x.imageSmoothingEnabled = SB.z < 1; x.drawImage(SB.img, SB.x, SB.y, SB.img.width * SB.z, SB.img.height * SB.z);
  const s = sbSheet(); if (!s) return;
  if (s.align && anchor) {
    const inv = sbInv(s), v = new THREE.Vector3(); x.lineWidth = 2;
    let n = 0; for (const k of sel) { const m = meshByKey.get(k); if (!m || ++n > 400) break; const b = m.userData.wb; let a = Infinity, bb = -Infinity, cc = Infinity, dd = -Infinity;
      for (let i = 0; i < 8; i++) { v.set(i&1 ? b.max.x : b.min.x, i&2 ? b.max.y : b.min.y, i&4 ? b.max.z : b.min.z); const [X, Y] = sbW2S(v, inv), [px, py] = sbToPx(X, Y); a = Math.min(a, px); bb = Math.max(bb, px); cc = Math.min(cc, py); dd = Math.max(dd, py); }
      x.strokeStyle = '#2563eb'; x.fillStyle = 'rgba(37,99,235,.15)'; x.fillRect(a, cc, bb - a, dd - cc); x.strokeRect(a, cc, bb - a, dd - cc); }
    const [cx, cy] = sbToPx(...sbW2S(camera.position, inv)), [tx, ty] = sbToPx(...sbW2S(controls.target, inv)), ang = Math.atan2(ty - cy, tx - cx);
    x.fillStyle = '#f97316'; x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(cx + Math.cos(ang)*18, cy + Math.sin(ang)*18); x.lineTo(cx + Math.cos(ang + 2.5)*9, cy + Math.sin(ang + 2.5)*9); x.lineTo(cx + Math.cos(ang - 2.5)*9, cy + Math.sin(ang - 2.5)*9); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill(); x.stroke();
  }
  for (const cm of allCmts) { if (cm.sheet?.id !== s.id || statusOf(cm) === 'closed') continue; const [px, py] = sbToPx(cm.sheet.x, cm.sheet.y);
    x.fillStyle = statusOf(cm) === 'review' ? '#f5a524' : '#e11d48'; x.beginPath(); x.arc(px, py, 11, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 11px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(cm.n || '?'), px, py); }
  if (sbPinAt) { const [px, py] = sbToPx(...sbPinAt); x.fillStyle = '#7c3aed'; x.beginPath(); x.arc(px, py, 11, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 12px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('+', px, py); }
}
function sbClick(px, py) {
  const s = sbSheet(); if (!s || !SB) return; const [X, Y] = sbFromPx(px, py);
  const hit = allCmts.find(cm => cm.sheet?.id === s.id && statusOf(cm) !== 'closed' && Math.hypot(...sbToPx(cm.sheet.x, cm.sheet.y).map((v, i) => v - [px, py][i])) < 13);
  if (hit && !sb.pin) return openComment(hit);
  if (sb.pin) { sbPinAt = [X, Y]; sbDraw(); return sbForm(); }
  if (!s.align || !anchor) return toast('Align this sheet first to link it with the 3D view');
  const W = sheetWorldL(s), P = new THREE.Vector3(X, -Y, 0).applyMatrix4(W), N = new THREE.Vector3(0, 0, 1).transformDirection(W).normalize();
  const list = [...meshByKey.values()].filter(m => m.visible), dn = N.clone().negate();
  let h = null; for (const [up, far] of [[1.2, 2.4], [60, 120]]) { ray.set(P.clone().addScaledVector(N, up), dn); ray.far = far; h = ray.intersectObjects(list, false).find(q => !clipped(q.point)); if (h) break; }
  ray.far = Infinity;
  if (h) { setSel([h.object.userData.key]); fitSel(); } else { flyTo(camera.position.clone().add(P.clone().sub(controls.target)), P); toast('Nothing in the model at that spot; moved the 3D view there'); }
}
function sbForm() {
  const f = $('sbform'); f.hidden = false; const selN = active ? [...sel].filter(k => parseKey(k).L === active).length : 0;
  f.innerHTML = '<textarea id="sbtext" rows="3" placeholder="Comment for this spot on the sheet"></textarea><div class="row">' + '<select id="sbasg" aria-label="Assign to"><option value="">Unassigned</option>' + team.map(p => '<option>' + esc(p) + '</option>').join('') + '</select>' +
    (selN ? '<label class="chk"><input type="checkbox" id="sbels" checked> Link the ' + selN + ' selected element' + (selN === 1 ? '' : 's') + '</label>' : '') + '<button id="sbsave" class="on">Save comment</button><button id="sbcancel">Cancel</button></div>';
  $('sbtext').focus();
}
async function sbSave() {
  const s = sbSheet(), text = $('sbtext').value.trim(); if (!text) return $('sbtext').focus(); if (!ensureDb() || !s || !sbPinAt) return;
  if (!active?.doc.id) return toast('Open the library model this sheet goes with, then pin the comment');
  $('sbsave').disabled = true;
  try {
    let images = []; const c = sbCv(); if (c && assets) { const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88)); if (b) { const a = await assets.upload(b); images = [{assetId:a.id, name:'sheet.jpg'}]; } }
    const ids = $('sbels')?.checked ? [...sel].map(parseKey).filter(x => x.L === active).map(x => x.id) : [], els = ids.slice(0, 500).map(id => elRec(active, id));
    const n = Math.max(nextN(active.doc.id), comments.reduce((m, x) => Math.max(m, x.n || 0), 0) + 1), v = SB?.v ?? sheetVer(s)?.n;
    await db.doc('comments/' + uid('c-')).set({modelId:active.doc.id, modelName:active.doc.name || '', project:active.doc.project || UNSORTED, version:active.n, fileName:active.ver?.fileName || '', n, text, status:'open', images, elements:els, elementCount:els.length,
      camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, sheet:{id:s.id, number:s.number || '', name:s.name || '', v, x:+sbPinAt[0].toFixed(2), y:+sbPinAt[1].toFixed(2)}, ...($('sbasg').value ? {assignee:$('sbasg').value} : {}), createdAt:nowISO()});
    toast('Comment #' + n + ' pinned on ' + sheetLabel(s)); sbPinAt = null; sb.pin = false; $('sbform').hidden = true; sbHead(); sbDraw();
  } catch (err) { $('sbsave').disabled = false; toast('Could not save: ' + err.message); }
}
function sbShowComment(c) {
  if (!c.sheet) return; const s = sheetDocs.find(x => x.id === c.sheet.id); if (!s) return toast('The sheet for this comment is no longer in the library');
  const same = sb.id === s.id && (sb.v ?? sheetVer(s)?.n) === (c.sheet.v ?? sheetVer(s)?.n);
  sb.id = s.id; sb.v = c.sheet.v && versionsOf(s).some(v => v.n === c.sheet.v) ? c.sheet.v : null; sb.cmp = '';
  const go = () => { if (!SB) return; const r = $('sbswrap').getBoundingClientRect(), [px, py] = sbToPx(c.sheet.x, c.sheet.y); SB.x += r.width/2 - px; SB.y += r.height/2 - py; sbDraw(); };
  if ($('sbs').hidden) { $('sbs').hidden = false; $('app').classList.add('sbs-on'); $('sbbtn').classList.add('on'); resize(); sbHead(); sbLoad().then(go); }
  else if (!same || !SB) { sbHead(); sbLoad().then(go); } else go();
}
{ // panel wiring
  const w = $('sbswrap'); let drag = null; const pts = new Map();
  w.addEventListener('pointerdown', e => { w.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); drag = {x:e.clientX, y:e.clientY, moved:false, pinch:pts.size === 2 ? null : undefined}; });
  w.addEventListener('pointermove', e => {
    if (!drag || !SB || !pts.has(e.pointerId)) return; const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], dd = Math.hypot(a[0]-b[0], a[1]-b[1]), r = w.getBoundingClientRect(), cx = (a[0]+b[0])/2 - r.left, cy = (a[1]+b[1])/2 - r.top;
      if (drag.pinch) { const k = dd / drag.pinch; SB.x = cx - (cx - SB.x) * k; SB.y = cy - (cy - SB.y) * k; SB.z *= k; } drag.pinch = dd; drag.moved = true; sbDraw(); return; }
    const dx = e.clientX - prev[0], dy = e.clientY - prev[1]; if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true; if (drag.moved) { SB.x += dx; SB.y += dy; sbDraw(); }
  });
  const up = e => { pts.delete(e.pointerId); if (!drag) return; const d = drag; if (!pts.size) drag = null; if (!d.moved && e.type === 'pointerup') { const r = w.getBoundingClientRect(); sbClick(e.clientX - r.left, e.clientY - r.top); } };
  w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
  w.addEventListener('wheel', e => { if (!SB) return; e.preventDefault(); const r = w.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top, k = Math.exp(-(e.deltaMode ? e.deltaY*33 : e.deltaY) * 0.0015); SB.x = cx - (cx - SB.x) * k; SB.y = cy - (cy - SB.y) * k; SB.z *= k; sbDraw(); }, {passive:false});
  new ResizeObserver(() => sbDraw()).observe(w);
  $('sbshd').addEventListener('change', e => { const t = e.target;
    if (t.id === 'sbsel') { sb.id = t.value; sb.v = null; sb.cmp = ''; store.set('sbsId', sb.id); sbHead(); sbLoad(); }
    else if (t.id === 'sbver') { sb.v = +t.value; sb.cmp = ''; sbHead(); sbLoad(); } else if (t.id === 'sbcmp') { sb.cmp = t.value; sbHead(); sbLoad(); } });
  $('sbshd').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id;
    if (id === 'sbx') sbOpen(false); else if (id === 'sbfit') sbFit(); else if (id === 'sbpin') { sb.pin = !sb.pin; sbPinAt = null; $('sbform').hidden = true; sbHead(); sbDraw(); } });
  $('sbform').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id; if (id === 'sbsave') sbSave(); else if (id === 'sbcancel') { sbPinAt = null; sb.pin = false; $('sbform').hidden = true; sbHead(); sbDraw(); } });
  setInterval(() => { if ($('sbs').hidden || !SB) return; const k = camera.position.toArray().map(v => v.toFixed(2)).join() + controls.target.toArray().map(v => v.toFixed(2)).join(); if (k !== sbCam) { sbCam = k; sbDraw(); } }, 250);
}
$('sbbtn').onclick = () => sbOpen();

/* touchDev: phones and tablets (moved here from part 11, because the wiring below calls it while the page loads) */
function touchDev() {
  const mm = q => { try { return matchMedia(q).matches; } catch { return false; } };
  return (mm('(pointer:coarse)') && (mm('(hover:none)') || navigator.maxTouchPoints > 1)) || /iPhone|iPad|iPod|Android|Mobile|Tablet/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
/* ---------- wiring into the rest of the app ---------- */
{
  const _setMM = setMeshMatrix; setMeshMatrix = (m, W) => { const o = xpl.get(m.userData.key); _setMM(m, o ? new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(W) : W); };
  const _edges = edgesOf; edgesOf = m => {
    if (!xpl.has(m.userData.key)) { if (m.userData.xe) { m.userData.xe = null; if (moves.get(m.userData.key)) moves.get(m.userData.key).edges = null; } return _edges(m); }
    const sig = xplStamp + ':' + m.matrix.elements.join(','), c = m.userData.xe; if (c && c.sig === sig) return c.a;
    const a = m.userData.edges.slice(), v = new THREE.Vector3(); for (let i = 0; i < a.length; i += 3) v.fromArray(a, i).applyMatrix4(m.matrix).toArray(a, i);
    m.userData.xe = {sig, a}; return a;
  };
  const _cur = currentProfile; currentProfile = () => (lookSel?.startsWith('p:by:') && !(lkDraft && lkDraft.id === lookSel)) ? byProfile(lookSel) : _cur();
  const _opts = profileOptions; profileOptions = () => { const h = _opts(); return lookSel?.startsWith('p:by:') ? h.replace('<optgroup label="Smart presets">', '<option value="' + esc(lookSel) + '" selected>' + esc(byProfile(lookSel).name) + '</option><optgroup label="Smart presets">') : h; };
  const _looks = renderLooks; renderLooks = keep => {
    _looks(keep); const p = $('p-look'); if (p.hidden || !views.length || $('lkby')) return;
    const flds = [...ATTRS.filter(a => a !== 'GlobalId'), ...fieldList().filter(f => !ATTRS.includes(f))], cur = lookSel?.startsWith('p:by:') ? decodeURIComponent(lookSel.slice(5)) : '';
    const d = document.createElement('div'); d.className = 'lkby';
    d.innerHTML = '<h3>Colour by any property</h3><div class="row">' + fieldSel('id="lkby" aria-label="Property to colour by"', cur, true) + '<button id="lkbygo">Colour</button></div><p class="mute">Each value gets its own colour, with a legend below. Click a legend row to select those items.</p>';
    p.insertBefore(d, p.firstChild);
  };
  $('p-look').addEventListener('click', e => { if (e.target.id === 'lkbygo') { const f = $('lkby').value.trim(); if (!f) return $('lkby').focus(); setLook(byId(f)); } });
  $('p-look').addEventListener('keydown', e => { if (e.target.id === 'lkby' && e.key === 'Enter') { const f = e.target.value.trim(); if (f) setLook(byId(f)); } });
  const _rc = renderComments; renderComments = () => { _rc(); tryPendingCmt(); if (!$('p-more').hidden && moreSec === 'dash') renderMore(); };
  const _sc = showComment; showComment = c => { if (c.sheet) sbShowComment(c); if (!(c.elements || []).length && c.sheet && !c.camera?.pos) { tab('cmts'); $('cm-' + c.id)?.scrollIntoView({block:'nearest'}); return; } _sc(c); };
  const _ca = computeAnchors; computeAnchors = () => {
    _ca(); if (!active || !anchor) return; const have = new Set(anchors.map(a => a.c.id)); let add = 0;
    for (const c of comments) { if (have.has(c.id) || !c.sheet || statusOf(c) === 'closed') continue; const s = sheetDocs.find(x => x.id === c.sheet.id); if (!s?.align) continue;
      anchors.push({c, s:statusOf(c), p:new THREE.Vector3(c.sheet.x, -c.sheet.y, 0).applyMatrix4(sheetWorld(s.align, 0.05))}); add++; }
    if (add) $('pins').innerHTML = anchors.map((a,i) => '<button class="pin' + (a.s === 'review' ? ' rv' : '') + '" data-i="' + i + '" title="' + esc((a.s === 'review' ? '[To review] ' : '') + (a.c.text || '').slice(0,120)) + '">' + (a.c.n||'?') + '</button>').join('');
  };
  const _rp = renderProps; renderProps = async () => { await _rp(); if (!compare || sel.size !== 1 || composing) return; const h = propDiffHtml(); if (h) $('p-props').insertAdjacentHTML('beforeend', h); };
  const _ban = renderBanner; renderBanner = () => { _ban(); if (compare && !$('cmpban').hidden && !$('cmpcsv')) { const b = document.createElement('button'); b.id = 'cmpcsv'; b.textContent = 'Changes CSV'; b.onclick = compareCsv; $('cmpban').insertBefore(b, $('cmpx')); } };
  const _sel = updateSelUI; updateSelUI = () => { _sel(); sbDraw(); };
  $('walk').onclick = () => walk ? stopWalk() : startWalk();
  $('walkhud').addEventListener('pointerdown', e => { const k = e.target.closest('[data-wk]')?.dataset.wk; if (k && walk) { e.preventDefault(); walk.pad.add(k); } });
  const padUp = e => { const k = e.target.closest?.('[data-wk]')?.dataset.wk; if (walk) { if (k) walk.pad.delete(k); else walk.pad.clear(); } };
  $('walkhud').addEventListener('pointerup', padUp); $('walkhud').addEventListener('pointerleave', () => walk?.pad.clear()); $('walkhud').addEventListener('pointercancel', () => walk?.pad.clear());
  $('walkhud').addEventListener('change', e => { if (e.target.id === 'wgrav') walkOpt.grav = e.target.checked; if (e.target.id === 'wcoll') walkOpt.coll = e.target.checked; store.set('walk', walkOpt); });
  $('walkhud').addEventListener('click', e => { if (e.target.id === 'wstop') stopWalk(); });
  $('phbtn').onclick = () => document.body.classList.toggle('sheet-up');
  const ph = store.get('phoneSet', null); if (ph ?? touchDev()) setPhone(true, true);
}
function extrasAfterScene() {
  for (const k of [...xpl.keys()]) if (!meshByKey.has(k)) xpl.delete(k);
  for (const s of [seqHide, seqMat]) for (const k of [...s.keys()]) if (!meshByKey.has(k)) s.delete(k);
  if (seqSt && !views.length) seqStop();
  if (walk && !views.length) stopWalk();
  if (clashRes) clashRes.rows = clashRes.rows.filter(x => meshByKey.has(x.a) && meshByKey.has(x.b));
  if (compare && !compare.pdone) { try { compareProps(); renderBanner(); } catch (err) { console.warn(err); } }
  qtoRes = null; renderMore(); if (!$('sbs').hidden) { sbHead(); sbDraw(); }
}
function extrasComments() {
  renderMore(); sbDraw();
  if (location.hash.slice(1).startsWith('c-') || location.hash.slice(1).startsWith('sel-')) route();
}

