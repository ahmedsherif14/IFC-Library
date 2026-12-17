'use strict';
/* sheets/revcompare.js: compare two revisions of a sheet in 2D.
   Both revisions are drawn in the sheet's own frame (PDF points from the page's top-left), which is the frame the sheet
   alignment uses, so a new revision lines up with the old one as the 3D overlay does. A small nudge (saved on the sheet as
   revOff["a-b"] = [dx, dy] in points) fixes a revision whose drawing moved on the page.
   Colours: old only = red, new only = blue, on both (within 1 px) = grey. Overlay mode fades between them; Swipe shows the
   old revision left of the line and the new one right of it. Auto-align finds the nudge from the long lines (grids) of both. */
const RC = {s:null, a:0, b:0, mode:'fade', t:0.5, sx:0.5, z:1, ox:0, oy:0, off:[0, 0], ink:null, out:null, job:0, drag:null, sc:1};

const RC_OLD = [225, 29, 72], RC_NEW = [37, 99, 235], RC_BOTH = [120, 128, 140];

function rcEnsure() {
  let d = $('rcdlg'); if (d) return d;
  d = document.createElement('dialog'); d.id = 'rcdlg'; d.className = 'shdlg rcdlg'; d.setAttribute('aria-label', 'Compare revisions');
  d.innerHTML = '<div class="rchd"><b id="rcname"></b>' +
    '<label class="rcsw rcold">Old <select id="rca" aria-label="Old revision"></select></label><label class="rcsw rcnew">New <select id="rcb" aria-label="New revision"></select></label>' +
    '<div class="seg2" role="group" aria-label="Mode"><button id="rcm-fade" class="on">Overlay</button><button id="rcm-swipe">Swipe</button></div>' +
    '<label class="rcsl"><span id="rcsll">Old ↔ New</span><input id="rct" type="range" min="0" max="100" value="50"></label>' +
    '<span class="rcnud" title="Nudge the new revision if its drawing moved on the page (Shift = 10×). Saved with the sheet."><button data-rn="-1,0" aria-label="Nudge left">←</button><button data-rn="0,-1" aria-label="Nudge up">↑</button><button data-rn="0,1" aria-label="Nudge down">↓</button><button data-rn="1,0" aria-label="Nudge right">→</button><button data-rn="0,0" id="rcz" title="Back to the sheet alignment">Reset</button><button id="rcauto" title="Line the new revision up with the old one using their grid lines and other long lines">Auto-align</button></span>' +
    '<span class="mute" id="rcmsg"></span><button id="rcfit" title="Fit to window">Fit</button><button id="rcx" class="ic" aria-label="Close">✕</button></div>' +
    '<div class="rcleg"><i style="background:rgb(' + RC_OLD + ')"></i>Only in old<i style="background:rgb(' + RC_NEW + ')"></i>Only in new<i style="background:rgb(' + RC_BOTH + ')"></i>On both</div>' +
    '<div class="rcwrap" id="rcwrap"><canvas id="rccv"></canvas></div>';
  document.body.append(d);
  const cv = $('rccv');
  $('rcx').onclick = () => d.close();
  d.addEventListener('close', () => { RC.ink = null; RC.out = null; RC.job++; });
  $('rcfit').onclick = rcFit;
  $('rcauto').onclick = rcAuto;
  $('rca').onchange = () => { RC.a = +$('rca').value; rcLoad(); };
  $('rcb').onchange = () => { RC.b = +$('rcb').value; rcLoad(); };
  $('rcm-fade').onclick = () => rcSetMode('fade'); $('rcm-swipe').onclick = () => rcSetMode('swipe');
  $('rct').oninput = e => { if (RC.mode === 'fade') RC.t = e.target.value / 100; else RC.sx = e.target.value / 100; rcCompose(); };
  d.querySelector('.rcnud').addEventListener('click', e => { const b = e.target.closest('[data-rn]'); if (!b) return; const [x, y] = b.dataset.rn.split(',').map(Number), k = e.shiftKey ? 10 : 1;
    RC.off = x || y ? [RC.off[0] + x*k*0.5, RC.off[1] + y*k*0.5] : [0, 0]; rcSaveOff(); rcCompose(true); });
  d.addEventListener('keydown', e => { if (e.key.startsWith('Arrow') && e.target.tagName !== 'SELECT' && e.target.type !== 'range') { e.preventDefault(); const k = e.shiftKey ? 5 : 0.5, m = {ArrowLeft:[-k, 0], ArrowRight:[k, 0], ArrowUp:[0, -k], ArrowDown:[0, k]}[e.key]; RC.off = [RC.off[0] + m[0], RC.off[1] + m[1]]; rcSaveOff(); rcCompose(true); } });
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, f = Math.exp(-e.deltaY * 0.0015), z = Math.min(40, Math.max(0.05, RC.z * f));
    RC.ox = mx - (mx - RC.ox) * z / RC.z; RC.oy = my - (my - RC.oy) * z / RC.z; RC.z = z; rcDraw(); }, {passive:false});
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); RC.drag = {x:e.clientX, y:e.clientY, ox:RC.ox, oy:RC.oy}; });
  cv.addEventListener('pointermove', e => { if (!RC.drag) return; RC.ox = RC.drag.ox + e.clientX - RC.drag.x; RC.oy = RC.drag.oy + e.clientY - RC.drag.y; rcDraw(); });
  cv.addEventListener('pointerup', () => { RC.drag = null; });
  new ResizeObserver(() => rcDraw()).observe($('rcwrap'));
  return d;
}

function rcSetMode(m) {
  RC.mode = m; $('rcm-fade').classList.toggle('on', m === 'fade'); $('rcm-swipe').classList.toggle('on', m === 'swipe');
  $('rcsll').textContent = m === 'fade' ? 'Old ↔ New' : 'Swipe'; $('rct').value = Math.round((m === 'fade' ? RC.t : RC.sx) * 100); rcCompose();
}

const rcKey = () => RC.a + '-' + RC.b;

function rcSaveOff() {
  const s = RC.s; if (!s) return; const all = {...(s.revOff || {})};
  if (RC.off[0] || RC.off[1]) all[rcKey()] = [+RC.off[0].toFixed(2), +RC.off[1].toFixed(2)]; else delete all[rcKey()];
  s.revOff = all; saveSheetLater(s, {revOff:all});
}

/* open the window for a sheet: newest revision against the one before it */
function openRevCompare(s) {
  const vs = versionsOf(s); if (vs.length < 2) return toast('This sheet has one revision only. Upload a new revision from Info first.');
  const d = rcEnsure(); RC.s = s; RC.b = vs[vs.length-1].n; RC.a = vs[vs.length-2].n;
  const opt = v => '<option value="' + v.n + '">V' + v.n + (v.rev ? ' · ' + esc(v.rev) : '') + ' · ' + esc(fmtDate(v.addedAt)) + '</option>';
  $('rcname').textContent = sheetLabel(s); $('rca').innerHTML = vs.map(opt).join(''); $('rcb').innerHTML = vs.map(opt).join('');
  if (!d.open) d.showModal(); rcSetMode(RC.mode); rcLoad();
}

/* render both revisions at one scale and keep their ink masks */
async function rcLoad() {
  const s = RC.s, job = ++RC.job; $('rca').value = RC.a; $('rcb').value = RC.b; RC.off = (s.revOff || {})[rcKey()] || [0, 0];
  const va = verOf(s, RC.a), vb = verOf(s, RC.b); if (!va || !vb) return;
  $('rcmsg').textContent = RC.a === RC.b ? 'Pick two different revisions' : 'Drawing both revisions…'; RC.ink = null; rcDraw();
  try {
    const W = Math.max(va.w || 612, vb.w || 612), H = Math.max(va.h || 792, vb.h || 792), sc = Math.min(3600 / Math.max(W, H), Math.sqrt(14e6 / (W*H)));
    const [ra, rb] = await Promise.all([renderPdf(va.assetId, va.page, null, {scale:sc}), renderPdf(vb.assetId, vb.page, null, {scale:sc})]);
    if (job !== RC.job) return;
    RC.sc = sc; RC.ink = {a:rcMask(ra.canvas), b:rcMask(rb.canvas), w:Math.round(W*sc), h:Math.round(H*sc)};
    if (RC.a !== RC.b) $('rcmsg').textContent = ''; rcCompose(true); rcFit();
  } catch (err) { if (job === RC.job) $('rcmsg').textContent = 'Could not draw the revisions: ' + err.message; }
}

/* ink (0…255) of a rendered page, thickened by one pixel copy for the "on both" test */
function rcMask(c) {
  const w = c.width, h = c.height, d = c.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, w, h).data, m = new Uint8Array(w*h);
  for (let i = 0, j = 0; j < m.length; i += 4, j++) { const lum = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2]; m[j] = Math.min(255, (255 - lum) * 2); }
  const g = new Uint8Array(w*h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const q = m[yy*w + xx]; if (q > v) v = q; } } g[y*w + x] = v; }
  return {m, g, w, h};
}

/* colour the two masks into one image: red = old only, blue = new only, grey = both */
function rcCompose(fit) {
  const I = RC.ink; if (!I) return rcDraw();
  const {w, h} = I, A = I.a, B = I.b, dx = Math.round(RC.off[0] * RC.sc), dy = Math.round(RC.off[1] * RC.sc);
  const c = RC.out || (RC.out = document.createElement('canvas')); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d'), im = x.createImageData(w, h), o = im.data;
  const fa = RC.mode === 'fade' ? Math.min(1, 2 * (1 - RC.t)) : 1, fb = RC.mode === 'fade' ? Math.min(1, 2 * RC.t) : 1, cut = RC.mode === 'swipe' ? Math.round(RC.sx * w) : -1;
  for (let yy = 0; yy < h; yy++) {
    const yb = yy - dy, inB = yb >= 0 && yb < B.h;
    for (let xx = 0; xx < w; xx++) {
      const k = yy*w + xx, xb = xx - dx, kb = inB && xb >= 0 && xb < B.w ? yb*B.w + xb : -1;
      const a = xx < A.w && yy < A.h ? A.m[yy*A.w + xx] : 0, ag = xx < A.w && yy < A.h ? A.g[yy*A.w + xx] : 0, b = kb >= 0 ? B.m[kb] : 0, bg = kb >= 0 ? B.g[kb] : 0;
      let col = null, al = 0;
      const showA = cut < 0 || xx < cut, showB = cut < 0 || xx >= cut;
      if (a > 60 && bg > 60) { col = RC_BOTH; al = a * (cut < 0 ? Math.max(fa, fb) : 1); }
      else if (b > 60 && ag > 60) { col = RC_BOTH; al = b * (cut < 0 ? Math.max(fa, fb) : 1); }
      else if (a > 30 && showA) { col = RC_OLD; al = a * fa; }
      else if (b > 30 && showB) { col = RC_NEW; al = b * fb; }
      if (!col) continue; const p = k*4; o[p] = col[0]; o[p+1] = col[1]; o[p+2] = col[2]; o[p+3] = al;
    }
  }
  x.putImageData(im, 0, 0);
  const n = (RC.off[0] || RC.off[1]) ? 'New moved ' + RC.off[0] + ', ' + RC.off[1] + ' pt' : ''; if (RC.a !== RC.b) $('rcmsg').textContent = n;
  rcDraw();
}

function rcFit() {
  const r = $('rcwrap')?.getBoundingClientRect(), I = RC.ink; if (!r || !I) return;
  RC.z = Math.min(r.width / I.w, r.height / I.h) * 0.96; RC.ox = (r.width - I.w * RC.z) / 2; RC.oy = (r.height - I.h * RC.z) / 2; rcDraw();
}

function rcDraw() {
  const cv = $('rccv'), wr = $('rcwrap'); if (!cv || !wr || !$('rcdlg').open) return;
  const r = wr.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = Math.max(1, Math.round(r.width*d)); cv.height = Math.max(1, Math.round(r.height*d)); cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
  const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
  if (!RC.out || !RC.ink) return;
  x.imageSmoothingEnabled = RC.z < 1; x.setTransform(d*RC.z, 0, 0, d*RC.z, d*RC.ox, d*RC.oy); x.drawImage(RC.out, 0, 0);
  if (RC.mode === 'swipe') { x.setTransform(d, 0, 0, d, 0, 0); const sx = RC.ox + RC.sx * RC.ink.w * RC.z; x.strokeStyle = '#0f172a'; x.lineWidth = 1.5; x.setLineDash([6, 4]); x.beginPath(); x.moveTo(sx, 0); x.lineTo(sx, r.height); x.stroke(); }
}

/* long-line profiles of an ink mask inside a crop: per row, the ink of horizontal runs at least minL long (gaps up to gap px
   are bridged, so dashed and chain grid lines count); per column the same for vertical runs */
function rcProfiles(M, box, minL, gap) {
  const {m, w} = M, [x0, y0, x1, y1] = box, rows = new Float32Array(M.h), cols = new Float32Array(w);
  for (let y = y0; y < y1; y++) { let st = -1, last = -1, n = 0;
    for (let x = x0; x <= x1; x++) { const on = x < x1 && m[y*w + x] > 90;
      if (on) { if (st < 0 || x - last > gap) { if (st >= 0 && last - st >= minL) rows[y] += n; st = x; n = 0; } last = x; n++; }
      else if (x === x1 && st >= 0 && last - st >= minL) rows[y] += n; } }
  for (let x = x0; x < x1; x++) { let st = -1, last = -1, n = 0;
    for (let y = y0; y <= y1; y++) { const on = y < y1 && m[y*w + x] > 90;
      if (on) { if (st < 0 || y - last > gap) { if (st >= 0 && last - st >= minL) cols[x] += n; st = y; n = 0; } last = y; n++; }
      else if (y === y1 && st >= 0 && last - st >= minL) cols[x] += n; } }
  return {rows, cols};
}

/* the shift d (pixels) that best lays profile b over profile a: a[i] ≈ b[i − d] */
function rcBestShift(a, b, R) {
  let best = 0, bs = -1, tot = 0; for (let i = 0; i < a.length; i++) tot += a[i];
  for (let d = -R; d <= R; d++) { let sc = 0; for (let i = Math.max(0, d); i < Math.min(a.length, b.length + d); i++) sc += a[i] * b[i - d];
    sc *= 1 - Math.abs(d) / (R * 20); if (sc > bs) { bs = sc; best = d; } }
  return {d:best, score:bs, tot};
}

function rcAuto() {
  const I = RC.ink; if (!I || RC.a === RC.b) return;
  const A = I.a, B = I.b, w = Math.min(A.w, B.w), h = Math.min(A.h, B.h), mx = Math.round(w * 0.03), my = Math.round(h * 0.03);
  const box = [mx, my, w - mx, h - my], minL = Math.round(Math.min(w, h) * 0.2), gap = Math.max(3, Math.round(Math.min(w, h) * 0.012));
  const pa = rcProfiles(A, box, minL, gap), pb = rcProfiles(B, box, minL, gap);
  const sx = rcBestShift(pa.cols, pb.cols, Math.round(w * 0.1)), sy = rcBestShift(pa.rows, pb.rows, Math.round(h * 0.1));
  if (!sx.tot || !sy.tot || sx.score <= 0 || sy.score <= 0) return toast('No grid lines or long lines found to line the revisions up. Nudge with the arrows instead.');
  RC.off = [+(sx.d / RC.sc).toFixed(2), +(sy.d / RC.sc).toFixed(2)]; rcSaveOff(); rcCompose(true);
  toast(RC.off[0] || RC.off[1] ? 'New revision moved ' + RC.off[0] + ', ' + RC.off[1] + ' pt to match the old one\'s grid lines' : 'The grid lines already match');
}
