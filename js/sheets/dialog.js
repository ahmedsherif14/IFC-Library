'use strict';
/* sheets/dialog.js: sheet window (view / edit a sheet) */

/* ---------- sheet window: pick sheet points, crop ---------- */
const SD = {s:null, mode:'align', base:null, patch:null, z:1, ox:0, oy:0, pts:[], crop:null, drag:null, job:0, hiT:0};

let sdc, sdx;

function wire_sheets_dialog() {
  sdc = $('shcv');
  sdx = sdc.getContext('2d');
}

async function openSheetDlg_0(s, mode) {
  const v = sheetVer(s); if (!v) return toast('This sheet has no file');
  Object.assign(SD, {s, mode, base:null, patch:null, pts:(s.align?.s || []).map(p => [...p]), crop:s.crop ? [...s.crop] : null, drag:null});
  $('shdt').textContent = sheetLabel(s) + ' · V' + v.n;
  $('shkind').value = s.align?.kind || 'plan'; $('shscale').value = s.alignScale || '';
  sdMode(mode); $('shdlg').showModal(); sdSize(); sdHint('Loading the sheet…');
  try {
    SD.base = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines});
    if (SD.s !== s) return;
    sdFit(); sdHint();
  } catch (err) { sdHint('Could not open the PDF: ' + err.message); }
}

function sdMode(m) { SD.mode = m; $('sh-al').classList.toggle('on', m === 'align'); $('sh-cr').classList.toggle('on', m === 'crop'); $('shalign').hidden = m !== 'align'; $('shcropb').hidden = m !== 'crop'; sdHint(); sdDraw(); }

function sdHint(t) {
  if (!t) {
    const R = parseScale($('shscale').value);
    if (SD.mode === 'crop') t = 'Drag a box around the part of the sheet to show over the model, to leave out the title block and borders. Right-drag pans, scroll zooms.';
    else if (!SD.pts.length) t = 'Click point 1 on the sheet: something you can also click in the model, like a grid intersection or a wall corner. Scroll to zoom in for accuracy, drag to pan.';
    else if (SD.pts.length === 1) t = R ? 'With the scale set, one point is enough — press "Pick in model", or click point 2 for a check. ' + ($('shkind').value === 'vert' ? 'In the model, click the point on the face the drawing looks at.' : 'One point assumes the sheet is not rotated against the model.') : 'Now click point 2, far from point 1, for example the opposite grid intersection.';
    else t = 'Both points set (click again to move the nearest one). Press "Pick in model" and click the same two points in the model.';
  }
  $('shhint').textContent = t;
  const R = parseScale($('shscale').value);
  $('shnext').disabled = !(SD.pts.length >= 2 || (SD.pts.length === 1 && R));
  $('shscale').classList.toggle('bad', !!$('shscale').value.trim() && !R);
}

function sdSize() { const r = $('shwrap').getBoundingClientRect(), d = devicePixelRatio || 1; sdc.width = Math.max(1, Math.round(r.width*d)); sdc.height = Math.max(1, Math.round(r.height*d)); sdc.style.width = r.width + 'px'; sdc.style.height = r.height + 'px'; sdDraw(); }

function sdFit() { if (!SD.base) return; const r = $('shwrap').getBoundingClientRect(); SD.z = Math.min(r.width/SD.base.w, r.height/SD.base.h) * 0.96; SD.ox = (r.width - SD.base.w*SD.z)/2; SD.oy = (r.height - SD.base.h*SD.z)/2; SD.patch = null; sdDraw(); }

const sdToPt = (cx, cy) => { const r = sdc.getBoundingClientRect(); return [(cx - r.left - SD.ox)/SD.z, (cy - r.top - SD.oy)/SD.z]; };

const sdToPx = ([x, y]) => [x*SD.z + SD.ox, y*SD.z + SD.oy];

function sdDraw(noHi) {
  const d = devicePixelRatio || 1, x = sdx; x.setTransform(1,0,0,1,0,0); x.clearRect(0, 0, sdc.width, sdc.height);
  if (!SD.base) return;
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.setTransform(d*SD.z/SD.base.scale, 0, 0, d*SD.z/SD.base.scale, d*SD.ox, d*SD.oy); x.drawImage(SD.base.canvas, 0, 0);
  const P = SD.patch; if (P && P.z === SD.z) { x.setTransform(d*SD.z/P.scale, 0, 0, d*SD.z/P.scale, d*(SD.ox + P.r[0]*SD.z), d*(SD.oy + P.r[1]*SD.z)); x.drawImage(P.canvas, 0, 0); }
  x.setTransform(d, 0, 0, d, 0, 0);
  const cr = SD.drag?.crop || SD.crop;
  if (cr) { const [a, b] = sdToPx([cr[0], cr[1]]), [c2, d2] = sdToPx([cr[2], cr[3]]); x.fillStyle = 'rgba(6,34,46,.35)'; x.beginPath(); x.rect(0, 0, sdc.width/d, sdc.height/d); x.rect(a, b, c2-a, d2-b); x.fill('evenodd'); x.strokeStyle = '#ff2e7e'; x.lineWidth = 2; x.setLineDash([6,4]); x.strokeRect(a, b, c2-a, d2-b); x.setLineDash([]); }
  if (SD.mode === 'align') SD.pts.forEach((p, i) => {
    const [px, py] = sdToPx(p); x.strokeStyle = '#ff2e7e'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px-14, py); x.lineTo(px-4, py); x.moveTo(px+4, py); x.lineTo(px+14, py); x.moveTo(px, py-14); x.lineTo(px, py-4); x.moveTo(px, py+4); x.lineTo(px, py+14); x.stroke();
    x.beginPath(); x.arc(px, py, 6, 0, 7); x.stroke();
    x.fillStyle = '#ff2e7e'; x.beginPath(); x.roundRect(px+8, py-28, 22, 20, 6); x.fill(); x.fillStyle = '#fff'; x.font = '600 12px Inter, sans-serif'; x.fillText(String(i+1), px+15, py-14);
  });
  if (!noHi) { clearTimeout(SD.hiT); SD.hiT = setTimeout(sdHiRes, 220); }
}

/* when zoomed past the base image, render just the visible part sharp */
async function sdHiRes() {
  if (!SD.base || !$('shdlg').open) return;
  const d = devicePixelRatio || 1, need = SD.z*d; if (need <= SD.base.scale*1.05) { SD.patch = null; return; }
  const r = sdc.getBoundingClientRect(), a = sdToPt(r.left, r.top), b = sdToPt(r.right, r.bottom);
  const rect = [Math.max(0, a[0]), Math.max(0, a[1]), Math.min(SD.base.w, b[0]), Math.min(SD.base.h, b[1])]; if (rect[2] <= rect[0] || rect[3] <= rect[1]) return;
  const job = ++SD.job, z = SD.z, v = sheetVer(SD.s);
  try { const out = await renderPdf(v.assetId, v.page, rect, {scale:need, thin:thinLines}); if (job === SD.job && z === SD.z) { SD.patch = {canvas:out.canvas, scale:out.scale, r:rect, z}; sdDraw(true); } } catch {}
}

let _openSheetDlg0;

function wire_sheets_dialog_2() {
  _openSheetDlg0 = openSheetDlg_0;
}

function openSheetDlg(s, mode) {
  return mode === 'align' ? openAlign(s) : _openSheetDlg0(s, mode);
}
