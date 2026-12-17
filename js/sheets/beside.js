'use strict';
/* sheets/beside.js: sheet beside the 3D view, linked clicks */

/* ---------- sheets side by side: 2D and 3D linked, comments pinned on sheets, revision compare ---------- */
let sb, SB, sbTok, sbPinAt, sbCam;

function wire_sheets_beside() {
  sb = {id:store.get('sbsId', ''), v:null, cmp:'', pin:false, pins:store.get('sbPins', true)};
  SB = null;
  sbTok = 0;
  sbPinAt = null;
  sbCam = '';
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
      if (id === 'sbx') sbOpen(false); else if (id === 'sbfit') sbFit(); else if (id === 'sbpins') { sb.pins = !sb.pins; store.set('sbPins', sb.pins); sbHead(); sbDraw(); } else if (id === 'sbpin') { sb.pin = !sb.pin; sbPinAt = null; $('sbform').hidden = true; sbHead(); sbDraw(); } });
    $('sbform').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id; if (id === 'sbsave') sbSave(); else if (id === 'sbcancel') { sbPinAt = null; sb.pin = false; $('sbform').hidden = true; sbHead(); sbDraw(); } });
    setInterval(() => { if ($('sbs').hidden || !SB) return; const k = camera.position.toArray().map(v => v.toFixed(2)).join() + controls.target.toArray().map(v => v.toFixed(2)).join(); if (k !== sbCam) { sbCam = k; sbDraw(); } }, 250);
  }
  $('sbbtn').onclick = () => sbOpen();
}

const sbSheets = () => sheetDocs.filter(s => (s.project || UNSORTED) === projOf() && sheetVer(s));

const sbSheet = () => sheetDocs.find(s => s.id === sb.id);

async function sbLoad(keep) {
  const s = sbSheet(), tok = ++sbTok, was = keep && SB ? {z:SB.z, x:SB.x, y:SB.y, w:SB.img.width} : null; if (!was) { SB = null; sbDraw(); } if (!s) return;
  const v = sb.v ? verOf(s, sb.v) : sheetVer(s), r = s.crop || [0, 0, v?.w || 612, v?.h || 792]; if (!v) return;
  $('sbmsg').textContent = 'Drawing ' + sheetLabel(s) + '…';
  try {
    const sh = sheetShow(s), a = await sheetPaint(v, r, {maxSide:3200}, sh, true); let img = a.canvas;
    if (sb.cmp) { const v2 = verOf(s, +sb.cmp), b = await sheetPaint(v2, r, {scale:a.scale}, {...sh, lys:(sh.lys || []).map(x => ({n:x.n, off:x.off}))}, true); img = sbDiff(a.canvas, b.canvas, ((s.revOff || {})[sb.cmp + '-' + v.n] || [0, 0]).map(o => -o * a.scale)); }
    if (tok !== sbTok) return;
    SB = {img, scale:a.scale, rect:r, v:v.n, z:1, x:0, y:0}; $('sbmsg').textContent = '';
    if (was && was.w === img.width) { Object.assign(SB, {z:was.z, x:was.x, y:was.y}); sbDraw(); } else sbFit();
  } catch (err) { if (tok === sbTok) $('sbmsg').textContent = 'Could not draw this sheet: ' + err.message; }
}

function sbDiff(nw, old, off = [0, 0]) { // red = only in the older revision, green = new, black = in both; off moves the old one (the revision compare nudge)
  const w = nw.width, h = nw.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const o2 = document.createElement('canvas'); o2.width = w; o2.height = h; const ox = o2.getContext('2d', {willReadFrequently:true}); ox.fillStyle = '#fff'; ox.fillRect(0, 0, w, h); ox.drawImage(old, off[0], off[1]);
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

function sbSnapAt(px, py, free, touch) {
  const p = sbFromPx(px, py); if (free || !snapOn || !PM.geom || !SB) return {p, kind:null};
  return sheetSnap(PM.geom, p[0], p[1], (touch ? SNAP_PX_TOUCH : SNAP_PX) / (SB.scale * SB.z)) || {p, kind:null};
}

/* issue and clash pins from the 3D view, placed on the sheet through its alignment. Plans show what sits within about one
   storey of the sheet height (1 m below to 4 m above); sections and elevations show everything in front of or behind them. */
function sbPins(s) {
  if (!sb.pins || !s?.align || !anchor) return [];
  const W = sheetWorldL(s), inv = W.clone().invert(), O = new THREE.Vector3().applyMatrix4(W), N = new THREE.Vector3(0, 0, 1).transformDirection(W).normalize(), plan = s.align.kind === 'plan';
  const near = p => { const d = p.clone().sub(O).dot(N); return plan ? d > -1 && d < 4 : Math.abs(d) < 200; }, out = [];
  for (const a of (typeof anchors !== 'undefined' && anchors) || []) { if (a.c.sheet?.id === s.id || !near(a.p)) continue; const [X, Y] = sbW2S(a.p, inv); out.push({kind:'cmt', X, Y, c:a.c, st:a.s}); }
  const cur = typeof R3 !== 'undefined' ? R3.ck?.cur : null;
  for (const x of (typeof clashRes !== 'undefined' && clashRes?.rows) || []) {
    if (!ckOpen(x.st || 'new')) continue; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) continue;
    const bx = A.userData.wb.clone().intersect(B.userData.wb), c = (bx.isEmpty() ? A.userData.wb.clone().union(B.userData.wb) : bx).getCenter(new THREE.Vector3());
    if (!near(c)) continue; const [X, Y] = sbW2S(c, inv); out.push({kind:'clash', X, Y, x, cur:x.id === cur});
  }
  return out;
}

function sbDraw() {
  const c = sbCv(); if (!c || $('sbs').hidden) return; const r = $('sbswrap').getBoundingClientRect(), d = devicePixelRatio || 1;
  if (c.width !== Math.round(r.width*d) || c.height !== Math.round(r.height*d)) { c.width = Math.max(1, Math.round(r.width*d)); c.height = Math.max(1, Math.round(r.height*d)); c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; }
  const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); if (!SB) return; x.setTransform(d, 0, 0, d, 0, 0);
  x.imageSmoothingEnabled = SB.z < 1; x.drawImage(SB.img, SB.x, SB.y, SB.img.width * SB.z, SB.img.height * SB.z);
  const s = sbSheet();
  if (s) {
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
    let pins = []; try { pins = sbPins(s); } catch (err) { console.warn('sheet pins', err); }
    for (const q of pins) { const [px, py] = sbToPx(q.X, q.Y);
      if (q.kind === 'cmt') { x.fillStyle = q.st === 'review' ? '#f5a524' : '#e11d48'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = '600 11px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(q.c.n || '?'), px, py); }
      else { const r = q.cur ? 9 : 7; x.fillStyle = q.cur ? '#7c3aed' : '#f97316'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(px, py - r); x.lineTo(px + r, py); x.lineTo(px, py + r); x.lineTo(px - r, py); x.closePath(); x.fill(); x.stroke(); }
    }
    if (sbPinAt) { const [px, py] = sbToPx(...sbPinAt); x.fillStyle = '#7c3aed'; x.beginPath(); x.arc(px, py, 11, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 12px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('+', px, py); }
  }
  if (s) try { toDraw(x, ([X, Y]) => sbToPx(X, Y), s, PM.pane === 'sb' ? PM.hover : null); } catch (err) { console.warn('takeoff draw', err); } /* takeoff kept on the sheet */
  if (PM.pane === 'sb') pmDraw(x, ([X, Y]) => sbToPx(X, Y), PM.hover); /* sheet measurements */
}

function wire_sheets_beside_2() {
  $('sbswrap').addEventListener('pointermove', e => {
    if (PM.pane !== 'sb' || !SB || e.buttons) return; const r = $('sbswrap').getBoundingClientRect(); PM.shift = e.shiftKey;
    PM.hover = sbSnapAt(e.clientX - r.left, e.clientY - r.top, e.shiftKey, e.pointerType === 'touch'); cancelAnimationFrame(PM.raf); PM.raf = requestAnimationFrame(() => sbDraw());
  });
  $('sbswrap').addEventListener('pointerleave', () => { if (PM.pane === 'sb' && PM.hover) { PM.hover = null; sbDraw(); } });
}

/* 2D panel: measure, calibrate and layers in its header; the sheet shown there follows the toolbar */
function sbHead() {
  const list = sbSheets(), s = sbSheet(), o = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(l) + '</option>';
  const vs = s ? versionsOf(s) : [], vn = sb.v ?? (s ? sheetVer(s)?.n : null);
  $('sbshd').innerHTML = (list.length ? '<select id="sbsel" aria-label="Sheet">' + list.map(x => o(x.id, (x.number ? x.number + ' ' : '') + (x.name || '') + (x.align ? '' : ' (not aligned)'), sb.id)).join('') + '</select>' : '<span class="mute">No sheets in ' + esc(projOf()) + ' yet. Add PDFs in the Sheets tab.</span>') +
    (vs.length > 1 ? '<select id="sbver" aria-label="Sheet version">' + vs.slice().reverse().map(v => o(v.n, 'Rev ' + (v.rev || 'V' + v.n), vn)).join('') + '</select><select id="sbcmp" aria-label="Compare with">' + o('', 'No compare', sb.cmp) + vs.filter(v => v.n !== vn).reverse().map(v => o(v.n, 'Compare with ' + (v.rev || 'V' + v.n), sb.cmp)).join('') + '</select>' : '') +
    (s && s.align ? '<button id="sbpins"' + (sb.pins ? ' class="on"' : '') + ' title="Show the 3D view\'s issues (round pins) and open clashes (diamonds) on the sheet; click one to go to it">Issues &amp; clashes</button>' : '') + (s ? '<button id="sbpin"' + (sb.pin ? ' class="on"' : '') + ' title="Click on the sheet to pin a comment there">Pin comment</button><button id="sbfit">Fit</button>' : '') + '<button id="sbx" aria-label="Close the sheet panel">✕</button>' +
    (sb.cmp ? '<div class="sblegend"><i style="background:#e11d48"></i>only in the older rev <i style="background:#22b45a"></i>new in this rev <i style="background:#111"></i>unchanged</div>' : '') +
    (s && !s.align ? '<div class="mute" style="width:100%">Align this sheet in the Sheets tab to link clicks with the 3D view.</div>' : '') +
    (sb.pin ? '<div class="mute" style="width:100%">Click a spot on the sheet for the comment.</div>' : '');
  const x = $('sbx'); if (x && s) x.insertAdjacentHTML('beforebegin', '<button id="sbmeas"' + (PM.pane === 'sb' && PM.mode === 'dist' ? ' class="on"' : '') + ' title="Measure on the sheet">Measure</button><button id="sbto"' + (PM.pane === 'sb' && PM.mode?.[0] === 't' ? ' class="on"' : '') + ' title="Takeoff: length, area and count, kept with the sheet">Takeoff</button><button id="sbcal"' + (PM.pane === 'sb' && PM.mode === 'cal' ? ' class="on"' : '') + ' title="Set the scale from a length you know">Calibrate</button><button id="sblay" title="Show, hide or colour the PDF layers">Layers</button>');
}

function sbOpen(on) {
  const was = !$('sbs').hidden; on = on ?? !was;
  $('sbs').hidden = !on; $('app').classList.toggle('sbs-on', on); $('sbbtn').classList.toggle('on', on);
  if (on) { const list = sbSheets(); if (!sbSheet() && list.length) sb.id = list[0].id; sbHead(); if (!was) sbLoad(); } else { sb.pin = false; sbPinAt = null; }
  resize();
  if ($('sbs').hidden && PM.pane === 'sb') pmStop();
  renderRib();
}

function sbShow(s) {
  if (!s) return;
  if (sb.id !== s.id) { if (PM.pane === 'sb') pmStop(); sb.id = s.id; sb.v = null; sb.cmp = ''; store.set('sbsId', s.id); PM.geomKey = ''; if (!$('sbs').hidden) { sbHead(); sbLoad(); } }
  if ($('sbs').hidden) sbOpen(true);
}

/* in the 2D panel */
function sbClick(px, py) {
  const s = sbSheet();
  if (lyPick && s && SB) { const [X, Y] = sbFromPx(px, py), r = sbCv().getBoundingClientRect(); lyPickAt(s, X, Y, 7 / (SB.scale * SB.z), r.left + px, r.top + py); return; }
  if (PM.pane === 'sb') { if (SB) pmClick(sbSnapAt(px, py, PM.shift, false).p); return; }
  if (!s || !SB) return; const [X, Y] = sbFromPx(px, py);
  const hit = allCmts.find(cm => cm.sheet?.id === s.id && statusOf(cm) !== 'closed' && Math.hypot(...sbToPx(cm.sheet.x, cm.sheet.y).map((v, i) => v - [px, py][i])) < 13);
  if (hit && !sb.pin) return openComment(hit);
  if (!sb.pin) { let best = null, bd = 14; for (const q of (() => { try { return sbPins(s); } catch { return []; } })()) { const [qx, qy] = sbToPx(q.X, q.Y), d = Math.hypot(qx - px, qy - py); if (d < bd) { bd = d; best = q; } }
    if (best) { if (best.kind === 'cmt') return openComment(best.c); showClash(best.x); return sbDraw(); } }
  if (sb.pin) { sbPinAt = [X, Y]; sbDraw(); return sbForm(); }
  /* a tag or label first (Tag, Mark, Reference, room number), then what lies under the click on an aligned sheet */
  sheetTagPick(s, SB.v, X, Y, 3 / (SB.scale * SB.z)).then(r => {
    if (r?.keys?.length) { setSel(r.keys); fitSel(); return toast('“' + r.label + '”: ' + r.keys.length + ' element' + (r.keys.length === 1 ? '' : 's') + ' selected'); }
    if (!s.align || !anchor) return toast(r ? (apiLoaded().length ? 'No element in the open models is tagged “' + r.label + '”' : 'Open a model to find “' + r.label + '” in it') : 'Click a tag or label to find it in the model, or align this sheet to link any spot with the 3D view');
    sbRayPick(s, X, Y);
  });
}

/* what lies under a sheet point in the model (aligned sheets) */
function sbRayPick(s, X, Y) {
  const W = sheetWorldL(s), P = new THREE.Vector3(X, -Y, 0).applyMatrix4(W), N = new THREE.Vector3(0, 0, 1).transformDirection(W).normalize();
  const list = [...meshByKey.values()].filter(m => m.visible), dn = N.clone().negate();
  let h = null; for (const [up, far] of [[1.2, 2.4], [60, 120]]) { ray.set(P.clone().addScaledVector(N, up), dn); ray.far = far; h = ray.intersectObjects(list, false).find(q => !clipped(q.point)); if (h) break; }
  ray.far = Infinity;
  if (h) { setSel([h.object.userData.key]); fitSel(); } else { flyTo(camera.position.clone().add(P.clone().sub(controls.target)), P); toast('Nothing in the model at that spot; moved the 3D view there'); }
}
