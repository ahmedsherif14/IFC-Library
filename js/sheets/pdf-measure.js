'use strict';
/* sheets/pdf-measure.js: measuring on a PDF, calibration */

/* ---------- measuring and calibrating on the PDF (2D panel and alignment pane) ---------- */
const PM = {pane:null, mode:'dist', pts:[], segs:[], hover:null, geom:null, geomKey:'', shift:false, raf:0};

const pmSheet = () => PM.pane === 'alg' ? ALG.s : PM.pane === 'sb' ? sbSheet() : null;

const pmDist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function pmReal(s, a, b) { // metres between two sheet points, and where the scale comes from
  const al = s?.align, cal = s?.calib, useCal = cal?.k && (!al || String(cal.at || '') > String(al.at || ''));
  if (al && !useCal) { const M = sheetMatrix(al), p = new THREE.Vector3(a[0], -a[1], 0).applyMatrix4(M), q = new THREE.Vector3(b[0], -b[1], 0).applyMatrix4(M); return {m:p.distanceTo(q), how:'scale from the alignment'}; }
  const d = pmDist(a, b);
  if (cal?.k) return {m:d*cal.k, how:'calibrated ' + scaleText(cal.k)};
  const R = parseScale(s?.alignScale); if (R) return {m:d*R*PT_M, how:'scale ' + s.alignScale};
  return {m:d*PT_M, how:'paper size — calibrate to get real lengths', paper:true};
}

const pmText = r => fmtLen(r.m) + (r.paper ? ' on paper' : '');

function pmGeom(s) {
  if (PM.pane !== 'sb' || !s) return; const v = sb.v ? verOf(s, sb.v) : sheetVer(s); if (!v) return;
  const k = v.assetId + '#' + v.page; if (PM.geomKey === k) return; PM.geomKey = k; PM.geom = null;
  sheetGeom(v.assetId, v.page).then(g => { if (PM.geomKey === k) PM.geom = g; }).catch(() => {});
}

function pmStart(pane, mode) {
  if (PM.pane === pane && PM.mode === mode) return pmStop();
  const s = pane === 'alg' ? ALG.s : sbSheet(); if (!s) return toast('Open a sheet first');
  if (pane === 'sb') { sb.pin = false; sbPinAt = null; $('sbform').hidden = true; }
  Object.assign(PM, {pane, mode, pts:[], segs:[], hover:null}); pmGeom(s); pmBar(); pmRedraw(); pmButtons();
}

function pmStop() { if (!PM.pane) return; const p = PM.pane; Object.assign(PM, {pane:null, pts:[], segs:[], hover:null}); pmBar(); p === 'alg' ? algDraw(true) : sbDraw(); pmButtons(); }

const pmRedraw = () => PM.pane === 'alg' ? algDraw(true) : PM.pane === 'sb' ? sbDraw() : null;

function pmButtons() {
  for (const [id, p, m] of [['sbmeas', 'sb', 'dist'], ['sbcal', 'sb', 'cal'], ['sbto', 'sb', PM.mode?.[0] === 't' ? PM.mode : 'tlen'], ['algmeas', 'alg', 'dist'], ['algcal', 'alg', 'cal']]) $(id)?.classList.toggle('on', PM.pane === p && PM.mode === m);
  renderRib();
}

function pmClick(p) {
  if (!pmSheet()) return pmStop();
  if (PM.mode === 'cal' && PM.pts.length >= 2) return;
  PM.pts.push(p);
  if (PM.pts.length === 2 && PM.mode === 'dist') { PM.segs.push(PM.pts); PM.pts = []; }
  pmBar(); pmRedraw();
  if (PM.mode === 'cal' && PM.pts.length === 2) setTimeout(() => $('pmlen')?.focus(), 0);
}

function pmBar() {
  for (const [pane, wid] of [['sb', 'sbswrap'], ['alg', 'algwrap']]) {
    const w = $(wid); let b = w.querySelector('.pmbar');
    if (PM.pane !== pane) { b?.remove(); continue; }
    if (!b) {
      b = document.createElement('div'); b.className = 'pmbar'; w.appendChild(b);
      for (const ev of ['pointerdown', 'pointerup', 'wheel']) b.addEventListener(ev, e => e.stopPropagation());
      b.addEventListener('click', e => { const a = e.target.closest('[data-pm]')?.dataset.pm; if (a === 'x') pmStop(); else if (a === 'clear') { PM.segs = []; PM.pts = []; pmBar(); pmRedraw(); } else if (a === 'again') { PM.pts = []; pmBar(); pmRedraw(); } else if (a === 'set') pmSetCal();
        const t = e.target.closest('[data-to]')?.dataset.to; if (t === 'fin') toFinish(); else if (t === 'undo') { PM.pts.pop(); pmBar(); pmRedraw(); } else if (t) { Object.assign(PM, {mode:'t' + t, pts:[]}); pmBar(); pmRedraw(); pmButtons(); } });
      b.addEventListener('change', e => { if (e.target.id !== 'tofold') return; if (e.target.value === '\u0001') { e.target.outerHTML = '<input id="tofoldn" placeholder="Folder name, then Enter" maxlength="60" aria-label="New folder name">'; $('tofoldn').focus(); } else { toFolder = e.target.value; pmBar(); } });
      b.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pmlen') pmSetCal(); if (e.target.id === 'tofoldn') { e.stopPropagation(); if (e.key === 'Enter') { toFolder = e.target.value.trim().replace(/\s+/g, ' ').slice(0, 60); pmBar(); } else if (e.key === 'Escape') pmBar(); } });
    }
    const s = pmSheet(); let h;
    if (PM.mode === 'cal') {
      if (PM.pts.length < 2) h = '<span><b>Calibrate:</b> click both ends of a length you know, such as a dimension line or a grid spacing. It snaps to the lines; hold Shift to click freely.</span>';
      else h = '<span><b>Calibrate:</b> ' + esc(fmtLen(pmDist(...PM.pts) * PT_M)) + ' on paper. Real length:</span><input id="pmlen" placeholder="' + esc("e.g. 24'-0\" or 7315 mm") + '" aria-label="Real length"><button data-pm="set" class="on">Set scale</button><button data-pm="again">Pick again</button>';
    } else if (PM.mode[0] === 't') h = toBarHtml(s);
    else {
      const last = PM.segs[PM.segs.length - 1], r = last && pmReal(s, last[0], last[1]);
      h = '<span><b>Measure:</b> ' + (r ? '<b>' + esc(pmText(r)) + '</b> <span class="mute">(' + esc(r.how) + ')</span>' : 'click two points on the sheet. It snaps to the lines; hold Shift to click freely.') + '</span>' + (PM.segs.length ? '<button data-pm="clear">Clear</button>' : '');
    }
    b.innerHTML = h + '<button data-pm="x" title="Stop (Esc)">Done ✕</button>';
  }
}

function pmSetCal() {
  const s = pmSheet(), inp = $('pmlen'); if (!s || !inp || PM.pts.length < 2) return;
  const m = parseLen(inp.value), d = pmDist(...PM.pts);
  if (!(m > 0) || !(d > 0)) { inp.classList.add('bad'); return toast("Type the real length, e.g. 24'-0\" or 7315 mm"); }
  let R = m / (d * PT_M); const rr = Math.round(R); if (rr > 0 && Math.abs(R - rr) / R < 0.004) R = rr;
  const k = R * PT_M, calib = {k, at:nowISO()}; s.calib = calib; saveSheet(s, {calib});
  if (PM.pane === 'alg') { $('algscale').value = '1:' + +R.toFixed(2); $('algscale').classList.remove('bad'); $('algscalefix').checked = true; algFixUI(); algUpdate(); }
  toast('Scale set to ' + scaleText(k) + (PM.pane === 'alg' ? ' and fixed for this alignment' : ' — measuring on this sheet uses it'));
  Object.assign(PM, {mode:'dist', pts:[], segs:[]}); pmBar(); pmRedraw(); pmButtons(); renderSheets();
}

function pmDraw(x, toPx, hov) {
  const s = pmSheet(), col = PM.mode === 'cal' ? '#7c3aed' : '#0f766e';
  const seg = (a, b, label) => {
    const [ax, ay] = toPx(a), [bx, by] = toPx(b); x.setLineDash([]); x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
    x.fillStyle = col; for (const [px, py] of [[ax, ay], [bx, by]]) { x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); }
    if (!label) return; x.font = '600 12px Inter, system-ui, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    const w = x.measureText(label).width + 12, mx = (ax + bx)/2, my = (ay + by)/2; x.fillStyle = col; x.beginPath(); x.roundRect(mx - w/2, my - 26, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(label, mx - w/2 + 6, my - 12);
  };
  if (PM.mode[0] === 't') { if (PM.pane === 'sb' && hov?.kind) { /* snap marker below */ } }
  else {
  for (const g of PM.segs) seg(g[0], g[1], pmText(pmReal(s, g[0], g[1])));
  if (PM.pts.length === 2) seg(PM.pts[0], PM.pts[1], 'known length');
  else if (PM.pts.length === 1) seg(PM.pts[0], hov?.p || PM.pts[0], hov?.p && PM.mode === 'dist' ? pmText(pmReal(s, PM.pts[0], hov.p)) : '');
  }
  if (PM.pane === 'sb' && hov?.kind) {
    const [px, py] = toPx(hov.p); x.setLineDash([]); x.lineWidth = 4; x.strokeStyle = '#fff'; x.strokeRect(px - 6, py - 6, 12, 12); x.lineWidth = 2; x.strokeStyle = SNAP_COL; x.strokeRect(px - 6, py - 6, 12, 12);
    const t = SNAP_NAME[hov.kind] || ''; x.font = '600 12px Inter, system-ui, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const w = x.measureText(t).width + 12;
    x.fillStyle = SNAP_COL; x.beginPath(); x.roundRect(px + 12, py + 10, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(t, px + 18, py + 24);
  }
}

function wire_sheets_pdf_measure() {
  $('algmeas').onclick = () => pmStart('alg', 'dist');
  $('algcal').onclick = () => pmStart('alg', 'cal');
}

function wire_sheets_pdf_measure_2() {
  $('sbshd').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id;
    if (id === 'sbto') { if (PM.pane === 'sb' && PM.mode[0] === 't') pmStop(); else pmStart('sb', 'tlen'); } else if (id === 'sbmeas') pmStart('sb', 'dist'); else if (id === 'sbcal') pmStart('sb', 'cal'); else if (id === 'sblay') lyOpen(sbSheet()); else if (id === 'sbpin' && PM.pane === 'sb') pmStop(); });
  $('sbshd').addEventListener('change', e => { if (e.target.id === 'sbsel' || e.target.id === 'sbver') { if (PM.pane === 'sb') pmStop(); PM.geomKey = ''; } });
  /* ---------- Sheets tab controls: colour, layers, link, measuring, close ---------- */
  $('p-sheets').addEventListener('click', e => {
    const t = e.target.closest('button') || e.target, a = t.dataset?.sa, s = a && sheetOf(t); if (!s) return;
    if (a === 'close') { sheetOpen = null; renderSheets(); }
    else if (a === 'meas' || a === 'cal') { if (ALG.s === s) return pmStart('alg', a === 'meas' ? 'dist' : 'cal'); sbShow(s); pmStart('sb', a === 'meas' ? 'dist' : 'cal'); }
    else if (a === 'twod') sbShow(s);
    else if (a === 'to') { sbShow(s); setTimeout(() => pmStart('sb', 'tlen'), 0); }
  });
}

function wire_sheets_pdf_measure_3() {
  rbHost.addEventListener('click', e => {
    const b = e.target.closest('[data-rb]'); if (!b) return; const a = b.dataset.rb, s = rbSheet();
    if (a === 'add') { tab('sheets'); return; } if (!s) return;
    if (a === 'on') { sheetsOn.has(s.id) ? sheetsOn.delete(s.id) : sheetsOn.add(s.id); saveSheetsOn(); sheets3D(); renderSheets(); }
    else if (a === 'align') openSheetDlg(s, 'align');
    else if (a === '2d') { if (!$('sbs').hidden && sb.id === s.id) sbOpen(false); else sbShow(s); }
    else if (a === 'lay') { lyOpen(s); renderRib(); }
    else if (a === 'go') goToSheet(s);
    else if (a === 'cut') cutAtSheet(s);
    else if (a === 'meas' || a === 'cal') { const m = a === 'meas' ? 'dist' : 'cal'; if (ALG.s) return pmStart('alg', m); if (PM.pane === 'sb' && PM.mode === m) return pmStop(); sbShow(s); pmStart('sb', m); }
  });
}

function wire_sheets_pdf_measure_4() {
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (PM.pane) { e.preventDefault(); e.stopImmediatePropagation(); if (PM.pts.length) { PM.pts = []; pmBar(); pmRedraw(); } else pmStop(); return; }
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement.closest('#lypanel,#rbsheets,.shctl')) return;
    if (pickFace) { e.stopImmediatePropagation(); endModes(); return; }
    if (!lyPanel.hidden) { e.stopImmediatePropagation(); lyPanel.hidden = true; renderRib(); return; }
    if (!$('svpanel').hidden) { e.stopImmediatePropagation(); $('svpanel').hidden = true; return; }
    if (sb.pin) { e.stopImmediatePropagation(); sb.pin = false; sbPinAt = null; $('sbform').hidden = true; sbHead(); sbDraw(); return; }
    if ($('secbox').classList.contains('show') && !sheetPick && !measureMode && !framePick) { secPanel(false); }
  }, true);
}
