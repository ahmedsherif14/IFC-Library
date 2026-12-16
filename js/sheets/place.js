'use strict';
/* sheets/place.js: sheets placed in 3D: build, save, go to */

const sheetWorld = (al, lift = 0) => anchor.clone().multiply(sheetMatrix(al, lift));

/* ---------- state ---------- */
let sheetDocs, sheetsOn, sheetOpen, sheetEdit, sheetVerPick, sheetPick;

function wire_sheets_place() {
  sheetDocs = [];
  sheetsOn = new Set(store.get('sheetsOn', []));
  sheetOpen = null;
  sheetEdit = null;
  sheetVerPick = {};
  sheetPick = null;
  scene.add(sheetGroup);
  $('p-sheets').addEventListener('click', e => {
    const t = e.target.closest('button') || e.target, a = t.dataset?.sa, s = a && sheetOf(t); if (!s) return;
    if (a === 'open') { sheetOpen = sheetOpen === s.id ? null : s.id; if (sheetOpen && s.align && !sheetsOn.has(s.id) && views.length) { sheetsOn.add(s.id); saveSheetsOn(); sheets3D(); } return renderSheets(); }
    if (a === 'align') return openSheetDlg(s, 'align');
    if (a === 'crop') return openSheetDlg(s, 'crop');
    if (a === 'revcmp') return openRevCompare(s);
    if (a === 'edit') { sheetEdit = sheetEdit === s.id ? null : s.id; return renderSheets(); }
    if (a === 'eclose') { sheetEdit = null; return renderSheets(); }
    if (a === 'esave') { const d = {name:$('shn').value.trim() || s.name, number:$('shno').value.trim(), project:$('shp').value}; sheetEdit = null; saveSheet(s, d).then(() => toast('Saved')); return; }
    if (a === 'edel') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again to delete'; return; } if (!ensureDb()) return; sheetsOn.delete(s.id); saveSheetsOn(); sheetEdit = null; db.doc('sheets/' + s.id).delete().then(() => toast('Sheet deleted')).catch(err => toast(err.message)); return; }
    if (a === 'vshow') { const n = +t.closest('.vrow').dataset.n; if (n === tipOf(s).n) delete sheetVerPick[s.id]; else sheetVerPick[s.id] = n; sheets3D(); return renderSheets(); }
    if (a === 'go') return goToSheet(s);
    if (a === 'cut') return cutAtSheet(s);
    if (a === 'tintc') return shCompare(s);
    if (a === 'up' || a === 'dn') { const st = units === 'mm' || units === 'm' ? 0.01 : 0.0254, O = [...s.align.O]; O[1] += a === 'up' ? st : -st; saveSheetLater(s, {align:{...s.align, O}}); sheets3D(); return renderSheets(); }
    if (a === 'hgt') { if (!views.length) return toast('Open the model first'); return startSheetPick({s, need:1, what:'the height to put the sheet at (for example the top of the floor slab)', done:sp => { const O = [...s.align.O]; O[1] = toIfc(sp.pts[0]).y; saveSheet(s, {align:{...s.align, O}}); }}); }
  });
  $('p-sheets').addEventListener('input', e => {
    const t = e.target, a = t.dataset.sa, s = a && sheetOf(t); if (!s) return;
    if (a === 'op') { saveSheetLater(s, {show:{...sheetShow(s), opacity:+t.value/100}}); sheets3D(); }
  });
  $('p-sheets').addEventListener('change', e => {
    const t = e.target, a = t.dataset.sa, s = a && sheetOf(t); if (!s) return;
    if (a === 'on') { t.checked ? sheetsOn.add(s.id) : sheetsOn.delete(s.id); saveSheetsOn(); sheets3D(); if (!t.checked && appear === 'blue') { const c = shCmp || shCmpSaved(); if (c && (c.id === s.id || !sheetsOn.size)) shCompareEnd(); } renderSheets(); if (t.checked && !views.length) toast('Open a model to see the sheet over it'); }
    else if (a === 'mode') saveSheet(s, {show:{...sheetShow(s), mode:t.value}});
    else if (a === 'top') saveSheet(s, {show:{...sheetShow(s), top:t.checked}});
  });
  $('p-sheets').addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); $('shdrop')?.classList.add('hot'); } });
  cv.addEventListener('pointermove', e => { if (!sheetPick || e.buttons) return; const xy = [e.clientX, e.clientY]; cancelAnimationFrame(shHoverT); shHoverT = requestAnimationFrame(() => sheetPickPreview(snapAt(...xy))); });
}

const sheetObjs = new Map(), sheetGroup = new THREE.Group();

const sheetVer = s => verOf(s, sheetVerPick[s.id]);

const sheetShow = s => ({opacity:0.85, mode:'red', top:true, ...(s.show || {})});

const sheetLabel = s => s.name || s.number || 'Sheet';

const sheetRect = s => { const v = sheetVer(s); return s.crop || [0, 0, v?.w || 612, v?.h || 792]; };

function saveSheetsOn() { store.set('sheetsOn', [...sheetsOn]); }

function dropSheetObj(id) { const o = sheetObjs.get(id); if (!o) return; if (o.mesh) { sheetGroup.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.map?.dispose(); o.mesh.material.dispose(); } sheetObjs.delete(id); }

function placeSheet(o, s) {
  const sh = sheetShow(s), m = o.mesh; if (!m) return;
  m.matrix.copy(sheetWorldL(s, s.align.kind === 'plan' ? 0.004 : 0.002)); m.matrixWorldNeedsUpdate = true;
  m.material.opacity = Math.max(0.05, Math.min(1, +sh.opacity || 0.85)); m.material.depthTest = !sh.top; m.renderOrder = sh.top ? 990 : 1; m.material.needsUpdate = true;
}

async function buildSheetObj(s, o) {
  const v = sheetVer(s), r = sheetRect(s);
  try {
    const maxSide = Math.min(renderer.capabilities.maxTextureSize || 4096, 8192);
    const {canvas} = await sheetPaint(v, r, {maxSide}, sheetShow(s), false);
    if (sheetObjs.get(s.id) !== o) return;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const w = r[2]-r[0], h = r[3]-r[1], g = new THREE.PlaneGeometry(w, h); g.translate(r[0] + w/2, -(r[1] + h/2), 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({map:tex, transparent:true, depthWrite:false, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}));
    m.matrixAutoUpdate = false; m.userData.sheet = s.id; o.mesh = m; o.loading = false; sheetGroup.add(m);
    placeSheet(o, sheetDocs.find(x => x.id === s.id) || s); redraw(); renderSheets();
  } catch (err) { if (sheetObjs.get(s.id) === o) { o.loading = false; o.err = err.message; } toast('Could not draw ' + sheetLabel(s) + ': ' + err.message); renderSheets(); }
}

function sheets3D() {
  const want = anchor ? sheetDocs.filter(s => sheetsOn.has(s.id) && s.align && sheetVer(s)) : [];
  for (const id of [...sheetObjs.keys()]) if (!want.some(s => s.id === id)) dropSheetObj(id);
  for (const s of want) {
    const v = sheetVer(s), sh = sheetShow(s), key = [v.assetId, v.page, sheetRect(s).join(','), sh.mode, sh.mode === 'red' ? sh.color || '' : '', JSON.stringify(sh.lys || [])].join('|');
    let o = sheetObjs.get(s.id);
    if (o && o.key === key) { placeSheet(o, s); continue; }
    if (o) dropSheetObj(s.id);
    o = {key, loading:true, mesh:null}; sheetObjs.set(s.id, o); buildSheetObj(s, o);
  }
  redraw();
}

function sheetBoxWorld(s) {
  const r = sheetRect(s), M = sheetWorldL(s), b = new THREE.Box3();
  for (const [x, y] of [[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]]) b.expandByPoint(new THREE.Vector3(x, -y, 0).applyMatrix4(M));
  return b;
}

function goToSheet(s) {
  if (!anchor || !s.align) return toast('Open the model and align the sheet first');
  const b = sheetBoxWorld(s);
  fitBox(b, s.align.kind === 'plan' ? new THREE.Vector3(0, 1, 1e-4) : V(s.align.N).transformDirection(anchor));
}

const shSaveT = {};

function saveSheetLater(s, data) { Object.assign(s, data); clearTimeout(shSaveT[s.id]); shSaveT[s.id] = setTimeout(() => saveSheet(s, data, true), 700); }

function wire_sheets_place_2() {
  sdc.addEventListener('wheel', e => {
    e.preventDefault(); if (!SD.base) return;
    const r = sdc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaY;
    const f = Math.exp(-Math.max(-300, Math.min(300, px)) * 0.0022), z = Math.max(0.05, Math.min(SD.z*f, 400));
    SD.ox = mx - (mx - SD.ox) * z/SD.z; SD.oy = my - (my - SD.oy) * z/SD.z; SD.z = z; sdDraw();
  }, {passive:false});
  sdc.addEventListener('contextmenu', e => e.preventDefault());
  sdc.addEventListener('pointerdown', e => {
    if (!SD.base) return; sdc.setPointerCapture(e.pointerId);
    const pan = e.button !== 0 || SD.mode !== 'crop';
    SD.drag = {x:e.clientX, y:e.clientY, ox:SD.ox, oy:SD.oy, pan, moved:false, btn:e.button, p0:sdToPt(e.clientX, e.clientY)};
  });
  sdc.addEventListener('pointermove', e => {
    const g = SD.drag; if (!g) return;
    if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4) g.moved = true; if (!g.moved) return;
    if (g.pan) { SD.ox = g.ox + e.clientX - g.x; SD.oy = g.oy + e.clientY - g.y; }
    else { const p = sdToPt(e.clientX, e.clientY), cl = q => [Math.max(0, Math.min(SD.base.w, q[0])), Math.max(0, Math.min(SD.base.h, q[1]))], A = cl(g.p0), B = cl(p); g.crop = [Math.min(A[0],B[0]), Math.min(A[1],B[1]), Math.max(A[0],B[0]), Math.max(A[1],B[1])]; }
    sdDraw();
  });
  sdc.addEventListener('pointerup', e => {
    const g = SD.drag; SD.drag = null; if (!g) return;
    if (g.crop) { if (g.crop[2]-g.crop[0] > 10 && g.crop[3]-g.crop[1] > 10) { SD.crop = g.crop; saveSheet(SD.s, {crop:SD.crop}).then(() => toast('Crop saved')); } return sdDraw(); }
    if (g.moved || g.btn !== 0 || SD.mode !== 'align') return sdDraw();
    const p = sdToPt(e.clientX, e.clientY);
    if (SD.pts.length < 2) SD.pts.push(p);
    else { const i = Math.hypot(SD.pts[0][0]-p[0], SD.pts[0][1]-p[1]) < Math.hypot(SD.pts[1][0]-p[0], SD.pts[1][1]-p[1]) ? 0 : 1; SD.pts[i] = p; }
    sdHint(); sdDraw();
  });
  new ResizeObserver(() => { if ($('shdlg').open) sdSize(); }).observe($('shwrap'));
  $('sh-al').onclick = () => sdMode('align');
  $('sh-cr').onclick = () => sdMode('crop');
  $('shfit').onclick = sdFit;
  $('shclr').onclick = () => { SD.pts = []; sdHint(); sdDraw(); };
  $('shcropclr').onclick = () => { SD.crop = null; saveSheet(SD.s, {crop:null}).then(() => toast('Crop removed')); sdDraw(); };
  $('shscale').oninput = () => sdHint();
  $('shkind').onchange = () => sdHint();
  $('shclose').onclick = () => $('shdlg').close();
  $('shdlg').addEventListener('close', () => { SD.base = null; SD.patch = null; SD.job++; });
  $('shnext').onclick = () => {
    const s = SD.s, kind = $('shkind').value, R = parseScale($('shscale').value), scaleTxt = $('shscale').value.trim(), pts = SD.pts.slice(0, R ? SD.pts.length : 2).map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]);
    if (!views.length || !anchor) return toast('Open the model this sheet belongs to first, then align it');
    $('shdlg').close();
    const need = R ? 1 : 2, use = pts.slice(0, need);
    startSheetPick({s, need, done:sp => {
      const mI = sp.pts.map(toIfc), nI = sp.nrm.map(dirToIfc);
      const al = solveAlign(kind, use, mI, nI, R);
      const align = {kind, O:al.O, U:al.U, V:al.V, N:al.N, c:al.c, t:al.t, err:al.err, s:use, m:mI.map(p => p.toArray()), ref:active?.doc.id || null, at:nowISO()};
      const note = 'Aligned at ' + scaleText(Math.hypot(...al.c)) + (al.err > 0.0005 ? ' · the two points disagree by ' + fmtLen(al.err) : '');
      s.align = align; sheetsOn.add(s.id); saveSheetsOn(); sheetOpen = s.id;
      saveSheet(s, {align, alignScale:scaleTxt || null}).then(() => { toast(note); goToSheet(s); });
      sheets3D(); goToSheet(s); tab('sheets');
    }, cancel:() => toast('Alignment cancelled')});
  };
}

function wire_sheets_place_3() {
  $('algok').onclick = () => {
    const s = ALG.s, r = ALG.res, P = algPairs(); if (!s || !r || P.length < 3) return toast('Set all 3 points on the sheet and in the model first');
    const align = algAlignObj(r, P), scaleTxt = $('algscalefix').checked ? $('algscale').value.trim() : '';
    const note = 'Aligned at ' + scaleText(Math.hypot(...r.c)) + (r.err > 0.0005 ? ' · worst point off by ' + fmtLen(r.err) : '') + (r.aff && !r.A && r.aff.aniso > 0.01 ? ' · scale distortion ' + (r.aff.aniso*100).toFixed(1) + '%' : '');
    ALG.orig = null; closeAlign(true);
    s.align = align; sheetsOn.add(s.id); saveSheetsOn(); sheetOpen = s.id;
    saveSheet(s, {align, alignScale:scaleTxt || null}).then(() => toast(note));
    sheets3D(); goToSheet(s); tab('sheets');
  };
}

function wire_sheets_place_4() {
  rbHost.addEventListener('input', e => { const s = rbSheet(); if (s && e.target.id === 'rbop') { saveSheetLater(s, {show:{...sheetShow(s), opacity:+e.target.value/100}}); sheets3D(); } });
}

function saveSheet(s, data, quiet) {
  if (shDiscPending != null && data && 'number' in data) { data = {...data, disc:shDiscPending}; shDiscPending = null; }
  if (!ensureDb()) return Promise.resolve();
  clearTimeout(shSaveT[s.id]);
  return db.doc('sheets/' + s.id).update({...data, updatedAt:nowISO()}).catch(err => { if (!quiet) toast('Could not save: ' + err.message); });
}

/* Compare colours is a toggle: on = sheet in one colour, model as blue lines; off (or the sheet turned off) = both back as they were */
let shCmp = null;

/* the Compare session (which sheet, the model's look and the sheet colours before) is saved on the project record
   (sheetCompare), or on this device when that is not possible, so Stop comparing still restores them after a reload */
const shCmpSaved = () => shPDoc()?.sheetCompare || store.get('shCmp.' + shProjKey(), null);
function shCmpSave(c) { if (shPWrite({sheetCompare:c})) store.set('shCmp.' + shProjKey(), null); else store.set('shCmp.' + shProjKey(), c); }

function shCompare(s) {
  if (appear === 'blue') return shCompareEnd();
  const sh = sheetShow(s); shCmp = {id:s.id, appear, show:{mode:sh.mode, top:sh.top}}; shCmpSave(shCmp);
  saveSheet(s, {show:{...sh, mode:'red', top:true}}); setAppear('blue'); renderSheets();
}

function shCompareEnd() {
  const c = shCmp || shCmpSaved(); shCmp = null; shCmpSave(null);
  setAppear(c?.appear && c.appear !== 'blue' ? c.appear : 'shaded');
  const s = c && sheetDocs.find(x => x.id === c.id); if (s && c.show) saveSheet(s, {show:{...sheetShow(s), mode:c.show.mode, top:c.show.top}});
  renderSheets(); toast('Compare colours off');
}
