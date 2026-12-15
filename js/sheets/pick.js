'use strict';
/* sheets/pick.js: pick a point on a sheet */

/* ---------- picking points in the model for a sheet ---------- */
function startSheetPick(sp) {
  setMeasure(null); sheetPick = {pts:[], nrm:[], ...sp};
  cv.classList.add('picking'); controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; ['sel','orb','pan'].forEach(k => $('m-'+k).classList.remove('on'));
  sheetPickBanner();
}

function sheetPickBanner_0() {
  const b = $('shpick'); if (!sheetPick) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = '<span>' + esc(sheetLabel(sheetPick.s)) + ': click ' + (sheetPick.need > 1 ? '<b>point ' + (sheetPick.pts.length + 1) + ' of ' + sheetPick.need + '</b> in the model, the same spot as on the sheet' : esc(sheetPick.what)) + '. It snaps to corners and edges; drag to orbit.</span><button id="shpickx">Cancel</button>';
  $('shpickx').onclick = () => stopSheetPick(true);
}

function stopSheetPick(cancel) { const sp = sheetPick; sheetPick = null; cv.classList.remove('picking'); clearGroup(tmpGroup); setMode(navMode); sheetPickBanner(); redraw(); if (cancel && sp?.cancel) sp.cancel(); }

function sheetPickPreview_0(s) {
  clearGroup(tmpGroup); if (!sheetPick) return redraw();
  sheetPick.pts.forEach(p => tmpGroup.add(dot(p)));
  if (s) tmpGroup.add(dot(s.p, s.kind === 'face' ? ringTex : dotTex, s.kind === 'vertex' ? 9 : 7));
  redraw();
}

function sheetPickClick_0(x, y) {
  const s = snapAt(x, y); if (!s) return toast('Click on the model');
  sheetPick.pts.push(s.p.clone()); sheetPick.nrm.push(s.n.clone());
  if (sheetPick.pts.length >= sheetPick.need) { const sp = sheetPick; stopSheetPick(); try { sp.done(sp); } catch (err) { toast(err.message); } return; }
  sheetPickBanner(); sheetPickPreview(s);
}

let shHoverT = 0;

function wire_sheets_pick() {
  $('algx').onclick = () => stopSheetPick(true);
}

/* the model side reuses the sheet point picker, so orbit, pan and zoom keep working between clicks */
let _sheetPickClick0;

function wire_sheets_pick_2() {
  _sheetPickClick0 = sheetPickClick_0;
  _sheetPickBanner0 = sheetPickBanner_0;
  _sheetPickPreview0 = sheetPickPreview_0;
}

function sheetPickClick(x, y) {
  if (!sheetPick?.alg) return _sheetPickClick0(x, y);
  const sn = snapAt(x, y); if (!sn) return toast('Click on the model');
  const sl = ALG.slots[ALG.act]; sl.m = sn.p.clone(); sl.n = sn.n.clone(); algAdvance(); algUpdate();
}

let _sheetPickBanner0;

function sheetPickBanner() {
  if (!sheetPick?.alg) return _sheetPickBanner0();
  const b = $('shpick'), sl = ALG.slots[ALG.act]; b.hidden = false;
  b.innerHTML = '<span>Point <b>' + (ALG.act + 1) + '</b>: ' + (sl.m ? 'set in the model' + (sl.s ? '' : ' — now click it on the sheet') : 'click it in the model' + (sl.s ? '' : ' or on the sheet')) + '. Drag to orbit, right-drag to pan, scroll to zoom.</span><button id="shpickx">Cancel</button>';
  $('shpickx').onclick = () => stopSheetPick(true);
}

let _sheetPickPreview0;

function sheetPickPreview(sn) {
  if (!sheetPick?.alg) return _sheetPickPreview0(sn);
  clearGroup(tmpGroup);
  ALG.slots.forEach((sl, i) => { if (!sl.m) return; tmpGroup.add(dot(sl.m)); const L = labelSprite(String(i + 1), false, i === ALG.act ? '#ff2e7e' : '#06222e'); L.position.copy(sl.m); L.center?.set(-0.15, -0.35); tmpGroup.add(L); });
  if (sn) tmpGroup.add(dot(sn.p, sn.kind === 'face' ? ringTex : dotTex, sn.kind === 'vertex' ? 9 : 7));
  redraw();
}
