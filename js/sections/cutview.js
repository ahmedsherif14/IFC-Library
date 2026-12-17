'use strict';
/* sections/cutview.js: snap a plane to a point, edge, grid line or level (with a typed offset), and the 2D cut view:
   the cut of the selected plane drawn flat in its own tool window, with measuring and PDF / DXF export. */

/* ================= snap the selected plane ================= */
let sxSnapPick = null;

const SX_SNAP_NAMES = {vertex:'corner', mid:'midpoint', center:'centre', edge:'edge', face:'face', grid:'grid line', gridx:'grid crossing', cloud:'cloud point', secv:'cut corner', sec:'cut edge'};

const sxOff = () => { const v = $('sxw-off')?.value; return v ? parseLen(v) || 0 : 0; };

function sxSnapStart() {
  const s = sxCur(); if (!s) return toast('Select a plane first');
  sxSnapPick = {s}; cv.classList.add('picking'); $('sxw-snap')?.classList.add('on');
  toast('Click a corner, edge, grid line or point in the model for ' + s.name + '. Esc cancels');
}

function sxSnapEnd() { sxSnapPick = null; cv.classList.remove('picking'); $('sxw-snap')?.classList.remove('on'); try { SNAP.hide(); } catch {} }

/* the plane keeps its direction and moves so it passes through p, plus the offset along its normal */
function sxSnapTo(s, p, what) {
  const off = sxOff(); s.d = s.n.dot(p) + off; sxApply(s);
  toast(s.name + ' now passes through the ' + what + (off ? ', offset ' + fmtLen(off, true) : ''));
}

function sxLevelOpts() {
  const sel = $('sxw-lvl'); if (!sel) return; const s = sxCur(), flat = s && Math.abs(s.n.y) > 0.9;
  sel.disabled = !flat; sel.title = flat ? 'Move the plane to a level (plus the offset)' : 'Levels work for flat planes; turn or align the plane to Top or Bottom first';
  const lv = flat ? sxStoreys() : [], want = '<option value="">Level…</option>' + lv.map((l, i) => '<option value="' + i + '">' + esc(l.name) + '</option>').join('');
  if (sel.dataset.h !== want) { sel.innerHTML = want; sel.dataset.h = want; }
}

function wire_sections_cutview_2() {
  const mv = document.querySelector('#secpanel .sxtp[data-sxp=move]'); if (!mv) return;
  mv.insertAdjacentHTML('beforeend', '<div class="trrow sxsnap"><b>Snap to</b><button id="sxw-snap" title="Click a corner, edge, grid line or point in the model: the plane moves through it">Point…</button><select id="sxw-lvl" aria-label="Snap to a level"></select></div>' +
    '<div class="trrow"><b>Offset</b><span class="frin"><input id="sxw-off" placeholder="0" aria-label="Offset from the snapped point" title="Distance from the snapped point or level, along the plane\'s direction (450 mm, 1\' 6&quot;…)"></span></div>');
  const w = document.querySelector('#secpanel .sxwin');
  w?.querySelector('.sxw-tr')?.insertAdjacentHTML('afterend', '<div class="sxw-r sxcvr"><button id="sxw-2d" title="Draw the cut of the selected plane flat, measure it, save it as PDF or DXF">2D cut view</button></div>');
  $('sxw-snap').onclick = e => { e.stopPropagation(); sxSnapPick ? sxSnapEnd() : sxSnapStart(); };
  $('sxw-2d').onclick = () => cvOpen(true);
  $('sxw-lvl').addEventListener('pointerdown', sxLevelOpts);
  $('sxw-lvl').addEventListener('focus', sxLevelOpts);
  $('sxw-lvl').onchange = e => { const s = sxCur(), l = sxStoreys()[+e.target.value]; e.target.value = ''; if (!s || !l) return; sxSnapTo(s, new THREE.Vector3(0, l.y, 0), 'level ' + l.name); };
  sxLevelOpts();
  addEventListener('pointermove', e => { if (!sxSnapPick || e.target !== cv) return; const h = SNAP.at(e.clientX, e.clientY); h ? SNAP.show(h) : SNAP.hide(); }, true);
  addEventListener('pointerdown', e => {
    if (!sxSnapPick || e.target !== cv || e.button !== 0) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const h = SNAP.at(e.clientX, e.clientY); if (!h) return toast('Nothing to snap to there: try a corner, an edge or a grid line');
    const s = sxSnapPick.s; sxSnapEnd(); if (sections.includes(s)) sxSnapTo(s, h.p, SX_SNAP_NAMES[h.kind] || 'point');
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && sxSnapPick) { e.stopImmediatePropagation(); sxSnapEnd(); toast('Snap cancelled'); } }, true);
}

/* ================= 2D cut view ================= */
const CV = {segs:null, sig:'', s:null, u:null, v:null, k:40, ox:0, oy:0, meas:false, dims:[], a:null, hover:null, box:null, drag:null, user:false};   // user: panned or zoomed by hand, so a resize keeps the view

function wire_sections_cutview() {
  const box = document.createElement('div'); box.id = 'cvbox'; box.className = 'cvbox'; box.hidden = true;
  box.innerHTML = '<div class="cvbar"><b id="cv-nm">Cut view</b><span class="cvsp"></span>' +
    '<button id="cv-fit" title="Fit the cut in the window">Fit</button><button id="cv-ms" title="Measure: click two points (corners and edges snap; Shift keeps it straight)">Measure</button>' +
    '<button id="cv-clr" title="Remove the measurements">Clear</button><button id="cv-pdf" title="Save as a PDF drawing (A3, scaled to fit)">PDF</button><button id="cv-dxf" title="Save as DXF for CAD (millimetres)">DXF</button></div>' +
    '<div class="cvwrap"><canvas id="cv-c"></canvas><div class="cvnote mute" id="cv-note"></div></div>';
  $('mkbox').parentElement.appendChild(box);
  $('cv-fit').onclick = () => { CV.user = false; cvFit(); cvDraw(); };
  $('cv-ms').onclick = () => { CV.meas = !CV.meas; CV.a = null; $('cv-ms').classList.toggle('cvon', CV.meas); $('cv-ms').setAttribute('aria-pressed', String(CV.meas)); cvDraw(); };
  $('cv-clr').onclick = () => { CV.dims = []; CV.a = null; cvDraw(); };
  $('cv-pdf').onclick = cvPdf; $('cv-dxf').onclick = cvDxf;
  const c = $('cv-c');
  c.addEventListener('wheel', e => { e.preventDefault(); const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, f = Math.exp(-e.deltaY * 0.0015), p = cvTo2(x, y); CV.user = true; CV.k *= f; CV.ox = x - p[0] * CV.k; CV.oy = y + p[1] * CV.k; cvDraw(); }, {passive:false});
  c.addEventListener('pointerdown', e => { if (e.button === 1 || e.button === 2 || (e.button === 0 && !CV.meas)) { CV.drag = {x:e.clientX, y:e.clientY, ox:CV.ox, oy:CV.oy, moved:false}; try { c.setPointerCapture(e.pointerId); } catch {} } });
  c.addEventListener('pointermove', e => {
    if (CV.drag) { const dx = e.clientX - CV.drag.x, dy = e.clientY - CV.drag.y; if (Math.abs(dx) + Math.abs(dy) > 2) { CV.drag.moved = true; CV.user = true; } CV.ox = CV.drag.ox + dx; CV.oy = CV.drag.oy + dy; return cvDraw(); }
    if (CV.meas) { const r = c.getBoundingClientRect(); CV.hover = cvSnap(e.clientX - r.left, e.clientY - r.top, e.shiftKey); cvDraw(); }
  });
  c.addEventListener('pointerup', e => { if (CV.drag) { CV.drag = null; return; } if (!CV.meas || e.button !== 0) return; const r = c.getBoundingClientRect(), p = cvSnap(e.clientX - r.left, e.clientY - r.top, e.shiftKey);
    if (!CV.a) CV.a = p.p; else { CV.dims.push([CV.a, p.p]); CV.a = null; } cvDraw(); });
  c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('dblclick', () => { if (!CV.meas) { CV.user = false; cvFit(); cvDraw(); } });
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && CV.a) { CV.a = null; cvDraw(); } });
  new ResizeObserver(() => { if (box.hidden) return; if (!CV.user && $('cv-c').clientWidth > 50) cvFit(); cvDraw(); }).observe(box);
  setInterval(() => { if (!box.hidden) cvRefresh(); }, 500);
}

function cvOpen(on) {
  $('cvbox').hidden = !on; if (!on) return;
  CV.sig = ''; cvRefresh(true);
  try { if (pMode('cutview') === 'dock') zShow('cutview'); else pFront('cutview'); } catch {}
}

/* 2D axes on the plane: looking along its normal, up is the world up (or -Z for flat planes, so plans have north up) */
function cvBasis(n) {
  let v = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y);
  if (v.lengthSq() < 1e-6) v = new THREE.Vector3(0, 0, -1).applyQuaternion(FQ).addScaledVector(n, -new THREE.Vector3(0, 0, -1).applyQuaternion(FQ).dot(n));
  v.normalize(); const u = v.clone().cross(n.clone().negate()).normalize();
  return {u, v};
}

/* the cut: every visible element's triangles meeting the plane (sections/snap-engine secSegs), trimmed by the other planes that cut */
function cvRefresh(fit) {
  const s = sxCur(); $('cv-nm').textContent = s ? s.name : 'Cut view';
  if (!s) { CV.segs = null; CV.s = null; $('cv-note').textContent = 'Select a section plane in Sections to see its cut here.'; cvDraw(); return; }
  const others = activePlanes.filter(p => p !== s.plane), sig = s.id + ':' + s.n.toArray().join(',') + ':' + s.d + ':' + others.map(p => p.normal.toArray().join(',') + p.constant).join('|') + ':' + [...meshByKey.values()].filter(m => m.visible).length + ':' + hidden.size;
  if (sig === CV.sig) return; const first = CV.s !== s; CV.sig = sig; CV.s = s;
  s.plane.normal.copy(s.n); s.plane.constant = -s.d;
  const {u, v} = cvBasis(s.n), out = [], A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const m of meshByKey.values()) {
    if (!m.visible || !m.userData.wb) continue; const wb = m.userData.wb;
    const c = wb.getCenter(new THREE.Vector3()), r = wb.getSize(new THREE.Vector3()).length() / 2; if (Math.abs(s.n.dot(c) - s.d) > r) continue;
    const S = secSegs(m, s.plane);
    for (let i = 0; i < S.length; i += 6) {
      A.set(S[i], S[i+1], S[i+2]); B.set(S[i+3], S[i+4], S[i+5]);
      if (!cvClip(A, B, others)) continue;
      out.push(A.dot(u), A.dot(v), B.dot(u), B.dot(v));
    }
  }
  CV.segs = new Float64Array(out); CV.u = u; CV.v = v;
  if (first) CV.dims = []; CV.a = null;
  $('cv-note').textContent = out.length ? '' : 'Nothing is cut by ' + s.name + ' here. Move the plane through the model.';
  if (fit || first) { CV.user = false; cvFit(); } cvDraw();
}

function cvClip(A, B, planes) {   // keep the part of AB on the visible side of every other cutting plane
  for (const p of planes) {
    const a = p.distanceToPoint(A), b = p.distanceToPoint(B);
    if (a < 0 && b < 0) return false; if (a >= 0 && b >= 0) continue;
    const t = a / (a - b), X = A.clone().lerp(B, t); if (a < 0) A.copy(X); else B.copy(X);
  }
  return true;
}

function cvExtent() {
  const S = CV.segs; if (!S || !S.length) return null; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < S.length; i += 2) { x0 = Math.min(x0, S[i]); x1 = Math.max(x1, S[i]); y0 = Math.min(y0, S[i+1]); y1 = Math.max(y1, S[i+1]); }
  return {x0, y0, x1, y1};
}

function cvFit() {
  const c = $('cv-c'), E = cvExtent(), W = c.clientWidth || 400, H = c.clientHeight || 300; if (!E) return;
  CV.k = Math.min(W / Math.max(E.x1 - E.x0, 1e-3), H / Math.max(E.y1 - E.y0, 1e-3)) * 0.9;
  CV.ox = W / 2 - (E.x0 + E.x1) / 2 * CV.k; CV.oy = H / 2 + (E.y0 + E.y1) / 2 * CV.k;
}

const cvTo2 = (x, y) => [(x - CV.ox) / CV.k, (CV.oy - y) / CV.k];
const cvToS = (X, Y) => [CV.ox + X * CV.k, CV.oy - Y * CV.k];

/* corners first, then midpoints, then the nearest point on an edge; Shift keeps the line level or plumb */
function cvSnap(x, y, straight) {
  let p = cvTo2(x, y), kind = '';
  if (straight && CV.a) { const dx = Math.abs(p[0] - CV.a[0]), dy = Math.abs(p[1] - CV.a[1]); p = dx > dy ? [p[0], CV.a[1]] : [CV.a[0], p[1]]; return {p, kind:'straight'}; }
  const S = CV.segs; if (!S) return {p, kind};
  let best = null, bd = 10 / CV.k;
  for (let i = 0; i < S.length; i += 4) for (const [X, Y] of [[S[i], S[i+1]], [S[i+2], S[i+3]]]) { const d = Math.hypot(X - p[0], Y - p[1]); if (d < bd) { bd = d; best = {p:[X, Y], kind:'corner'}; } }
  if (best) return best; bd = 8 / CV.k;
  for (let i = 0; i < S.length; i += 4) { const M = [(S[i] + S[i+2]) / 2, (S[i+1] + S[i+3]) / 2], d = Math.hypot(M[0] - p[0], M[1] - p[1]); if (d < bd) { bd = d; best = {p:M, kind:'midpoint'}; } }
  if (best) return best; bd = 6 / CV.k;
  for (let i = 0; i < S.length; i += 4) {
    const ax = S[i], ay = S[i+1], dx = S[i+2] - ax, dy = S[i+3] - ay, L2 = dx*dx + dy*dy; if (!L2) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)), q = [ax + t*dx, ay + t*dy], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) { bd = d; best = {p:q, kind:'edge'}; }
  }
  return best || {p, kind};
}

function cvDraw() {
  const c = $('cv-c'); if (!c || $('cvbox').hidden) return;
  const dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; if (!W || !H) return;
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const S = CV.segs;
  if (S) { g.strokeStyle = '#111827'; g.lineWidth = 1.2; g.beginPath(); for (let i = 0; i < S.length; i += 4) { const a = cvToS(S[i], S[i+1]), b = cvToS(S[i+2], S[i+3]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke(); }
  g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
  const dim = (A, B, live) => {
    const a = cvToS(...A), b = cvToS(...B); g.strokeStyle = live ? '#2563eb88' : '#2563eb'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    for (const q of [a, b]) { g.beginPath(); g.arc(q[0], q[1], 3, 0, 7); g.fillStyle = '#2563eb'; g.fill(); }
    const t = fmtLen(Math.hypot(B[0] - A[0], B[1] - A[1])), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w = g.measureText(t).width + 8;
    g.fillStyle = '#fff'; g.fillRect(m[0] - w/2, m[1] - 19, w, 16); g.fillStyle = '#1e3a8a'; g.fillText(t, m[0], m[1] - 4);
  };
  for (const [A, B] of CV.dims) dim(A, B);
  if (CV.meas && CV.a && CV.hover) dim(CV.a, CV.hover.p, true);
  if (CV.meas && CV.hover) { const q = cvToS(...CV.hover.p); g.strokeStyle = '#f59e0b'; g.lineWidth = 2; g.strokeRect(q[0] - 5, q[1] - 5, 10, 10); if (CV.hover.kind) { g.fillStyle = '#92400e'; g.textAlign = 'left'; g.fillText(CV.hover.kind, q[0] + 8, q[1] - 6); g.textAlign = 'center'; } }
  /* scale bar: a round length about 100 px long */
  const L = cvRound(100 / CV.k), px = L * CV.k; g.strokeStyle = '#334155'; g.lineWidth = 2; g.beginPath(); g.moveTo(12, H - 14); g.lineTo(12 + px, H - 14); g.moveTo(12, H - 18); g.lineTo(12, H - 10); g.moveTo(12 + px, H - 18); g.lineTo(12 + px, H - 10); g.stroke();
  g.fillStyle = '#334155'; g.textAlign = 'left'; g.fillText(fmtLen(L), 16 + px, H - 8);
}

const cvRound = x => { const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; };

const cvFile = ext => fnSafe((CV.s?.name || 'Cut') + '_' + (active?.doc?.name || views[0]?.doc?.name || 'model')) + '_' + today() + '.' + ext;

/* ---------- PDF: one A3 landscape page, vector lines, at the largest standard scale that fits ---------- */
const CV_SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000];

function cvPdfBytes() {
  const E = cvExtent(); if (!E) return null;
  const PW = 1191, PH = 842, M = 36, TB = 46, AW = PW - 2*M, AH = PH - 2*M - TB, PT = 72 / 0.0254;   // points per metre at 1:1
  const sc = CV_SCALES.find(N => (E.x1 - E.x0) * PT / N <= AW && (E.y1 - E.y0) * PT / N <= AH) || Math.ceil(Math.max((E.x1 - E.x0) * PT / AW, (E.y1 - E.y0) * PT / AH));
  const k = PT / sc, cx = M + AW/2 - (E.x0 + E.x1)/2 * k, cy = M + TB + AH/2 - (E.y0 + E.y1)/2 * k, P = (X, Y) => (cx + X*k).toFixed(2) + ' ' + (cy + Y*k).toFixed(2);
  const ops = ['0.4 w 0 0 0 RG 1 J 1 j'], S = CV.segs;
  for (let i = 0; i < S.length; i += 4) ops.push(P(S[i], S[i+1]) + ' m ' + P(S[i+2], S[i+3]) + ' l S');
  ops.push('0.6 w 0.15 0.39 0.92 RG 0.15 0.39 0.92 rg');
  for (const [A, B] of CV.dims) { ops.push(P(...A) + ' m ' + P(...B) + ' l S'); const mx = cx + (A[0] + B[0])/2*k, my = cy + (A[1] + B[1])/2*k + 3; ops.push('BT /F1 8 Tf ' + mx.toFixed(2) + ' ' + my.toFixed(2) + ' Td (' + pdfStr(fmtLen(Math.hypot(B[0] - A[0], B[1] - A[1]))) + ') Tj ET'); }
  ops.push('0 0 0 RG 0 0 0 rg 0.8 w ' + M + ' ' + M + ' ' + AW + ' ' + TB + ' re S');
  const title = (CV.s?.name || 'Cut') + ' - ' + (active?.doc?.name || views[0]?.doc?.name || '');
  ops.push('BT /F2 13 Tf ' + (M + 10) + ' ' + (M + 26) + ' Td (' + pdfStr(title) + ') Tj ET');
  ops.push('BT /F1 9 Tf ' + (M + 10) + ' ' + (M + 11) + ' Td (' + pdfStr('Scale 1:' + sc + ' at A3    ' + new Date().toLocaleDateString() + '    IFC Library section cut') + ') Tj ET');
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (id, body, stream) => { offs[id] = len; put(id + ' 0 obj\n' + body + '\n'); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  const content = enc.encode(ops.join('\n'));
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Count 1 /Kids [5 0 R] >>');
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(5, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>');
  obj(6, '<< /Length ' + content.length + ' >>', content);
  const xref = len; let x = 'xref\n0 7\n0000000000 65535 f \n'; for (let i = 1; i <= 6; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return {bytes:out, scale:sc};
}

async function cvPdf() {
  const r = cvPdfBytes(); if (!r) return toast('Nothing to save: the plane cuts nothing here');
  if (await saveFile(cvFile('pdf'), r.bytes, 'application/pdf')) toast('Cut saved as PDF at 1:' + r.scale + ' (A3)');
}

/* ---------- DXF (R12, millimetres): CUT layer for the cut, DIMS for measurements ---------- */
function cvDxfText() {
  const S = CV.segs; if (!S || !S.length) return null; const mm = v => (v * 1000).toFixed(3), L = [];
  const add = (...a) => { for (let i = 0; i < a.length; i += 2) L.push(String(a[i]), String(a[i+1])); };
  add(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  add(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 2, 0, 'LAYER', 2, 'CUT', 70, 0, 62, 7, 6, 'CONTINUOUS', 0, 'LAYER', 2, 'DIMS', 70, 0, 62, 5, 6, 'CONTINUOUS', 0, 'ENDTAB', 0, 'ENDSEC');
  add(0, 'SECTION', 2, 'ENTITIES');
  for (let i = 0; i < S.length; i += 4) add(0, 'LINE', 8, 'CUT', 10, mm(S[i]), 20, mm(S[i+1]), 30, 0, 11, mm(S[i+2]), 21, mm(S[i+3]), 31, 0);
  for (const [A, B] of CV.dims) { add(0, 'LINE', 8, 'DIMS', 10, mm(A[0]), 20, mm(A[1]), 30, 0, 11, mm(B[0]), 21, mm(B[1]), 31, 0); add(0, 'TEXT', 8, 'DIMS', 10, mm((A[0] + B[0])/2), 20, mm((A[1] + B[1])/2), 30, 0, 40, 150, 1, fmtLen(Math.hypot(B[0] - A[0], B[1] - A[1]))); }
  add(0, 'ENDSEC', 0, 'EOF');
  return L.join('\r\n') + '\r\n';
}

async function cvDxf() {
  const t = cvDxfText(); if (!t) return toast('Nothing to save: the plane cuts nothing here');
  if (await saveFile(cvFile('dxf'), new TextEncoder().encode(t), 'application/dxf')) toast('Cut saved as DXF (millimetres, layers CUT and DIMS)');
}
