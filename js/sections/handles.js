'use strict';
/* sections/handles.js: section handles, section box */

let drawSecHandles = drawSecHandles_0;

const SEC_KINDS = {top:{name:'Horizontal', n:[0,-1,0]}, front:{name:'Front–back', n:[0,0,-1]}, side:{name:'Left–right', n:[-1,0,0]}};

function secRange(n) { const b = sceneBox && !sceneBox.isEmpty() ? sceneBox : new THREE.Box3(new THREE.Vector3(-1,-1,-1), new THREE.Vector3(1,1,1)); let lo = Infinity, hi = -Infinity; for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); const d = n.dot(_c); lo = Math.min(lo,d); hi = Math.max(hi,d); } return [lo, hi]; }

function wire_sections_handles() {
  ro.observe(cv);
}

/* ---------- sections like ACC / Forma: handles in the model, section box ---------- */
const secHG = new THREE.Group();

function wire_sections_handles_2() {
  scene.add(secHG);
  _rescale0 = rescaleSprites;
}

let secHandles = [], secDrag = null;

let _rescale0;

const secSize = () => sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 10;

function secCenter(s) { const c = sceneBox && !sceneBox.isEmpty() ? sceneBox.getCenter(new THREE.Vector3()) : new THREE.Vector3(); return c.addScaledVector(s.n, s.d - s.n.dot(c)); }

function makeSec(kind, n, d, name, extra) {
  const s = {id:++secSeq, kind, name, n:new THREE.Vector3(...n).normalize(), d, on:true, plane:new THREE.Plane(), helper:null, ...(extra || {})};
  sections.push(s); return s;
}

let _addSec0;

function wire_sections_handles_3() {
  _addSec0 = addSection_0;
  _planeGizmo0 = planeGizmo;
}

let _planeGizmo0;

const boxFaces = id => sections.filter(s => s.box === id);

/* a box's axes, from its six faces: +face keeps e·p ≥ lo, −face keeps −e·p ≥ −hi */
function boxGeom(id) {
  const ax = {};
  for (const s of boxFaces(id)) { const a = s.axis[0], o = (ax[a] ||= {}); if (s.axis[1] === '+') { o.e = s.n.clone(); o.lo = s.d; o.pf = s; } else { o.hi = -s.d; o.mf = s; o.e ||= s.n.clone().negate(); } }
  const keys = Object.keys(ax); if (keys.length !== 3 || keys.some(k => ax[k].lo == null || ax[k].hi == null)) return null;
  const C = new THREE.Vector3(); for (const k of keys) C.addScaledVector(ax[k].e, (ax[k].lo + ax[k].hi)/2);
  return {ax, keys, C};
}

function boxBounds(keys) { // world box around the selection (visible) or everything, along the working axes
  let b = sel.size ? boxOf([...sel].filter(k => meshByKey.get(k)?.visible)) : null;
  if (!b || b.isEmpty()) b = sceneBox; if (!b || b.isEmpty()) return null;
  const E = {x:new THREE.Vector3(1,0,0).applyQuaternion(FQ), y:new THREE.Vector3(0,1,0).applyQuaternion(FQ), z:new THREE.Vector3(0,0,1).applyQuaternion(FQ)}, out = {}, c = new THREE.Vector3();
  const pad = Math.max(b.getSize(new THREE.Vector3()).length() * 0.01, 0.01);
  for (const k of keys) { let lo = Infinity, hi = -Infinity; for (let i = 0; i < 8; i++) { c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); const d = E[k].dot(c); lo = Math.min(lo, d); hi = Math.max(hi, d); } out[k] = {e:E[k], lo:lo - pad, hi:hi + pad}; }
  return out;
}

function addSectionBox_0() {
  if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first');
  for (const s of sections.filter(x => x.box)) if (s.helper) scene.remove(s.helper);
  sections = sections.filter(x => !x.box);
  const B = boxBounds(['x','y','z']), id = uid('b-'), name = sel.size ? 'Box around selection' : 'Section box';
  for (const k of ['x','y','z']) { makeSec('box', B[k].e.toArray(), B[k].lo, name, {box:id, axis:k + '+'}); makeSec('box', B[k].e.clone().negate().toArray(), -B[k].hi, name, {box:id, axis:k + '-'}); }
  applyPlanes(); $('secpanel').classList.add('open');
  toast('Section box placed — drag the dots on its faces to resize it');
}

function fitSecBox(id) {
  const fs = boxFaces(id), B = boxBounds(['x','y','z']); if (!fs.length || !B) return;
  for (const s of fs) { const k = s.axis[0]; s.n.copy(s.axis[1] === '+' ? B[k].e : B[k].e.clone().negate()); s.d = s.axis[1] === '+' ? B[k].lo : -B[k].hi; }
  applyPlanes();
}

const hLine = new THREE.LineBasicMaterial({color:0xff2e7e, transparent:true, opacity:0.9, depthTest:false});

function drawSecHandles_0() {
  clearGroup(secHG); secHandles = [];
  const any = sections.some(s => s.box); $('sx-box')?.classList.toggle('on', any);
  if (!showPlanes || !sceneBox || sceneBox.isEmpty()) return redraw();
  const L = secSize() * 0.06, seen = new Set();
  for (const s of sections) {
    if (!s.on) continue;
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box);
      const G = boxGeom(s.box); if (!G) continue;
      const {ax, keys, C} = G, cs = [];
      for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(); keys.forEach((k, j) => p.addScaledVector(ax[k].e, (i >> j) & 1 ? ax[k].hi : ax[k].lo)); cs.push(p); }
      const E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]], pts = []; E.forEach(([a, b]) => pts.push(cs[a], cs[b]));
      const box = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), hLine); box.renderOrder = 1001; secHG.add(box);
      for (const k of keys) for (const f of [ax[k].pf, ax[k].mf]) {
        if (!f.on) continue;
        const p = C.clone().addScaledVector(ax[k].e, (f === ax[k].pf ? ax[k].lo : ax[k].hi) - (ax[k].lo + ax[k].hi)/2);
        secHG.add(dot(p, dotTex, 9)); secHandles.push({s:f, kind:'move', p});
      }
      continue;
    }
    const c = secCenter(s), tip = c.clone().addScaledVector(s.n, L);
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([c, tip]), hLine); ln.renderOrder = 1001; secHG.add(ln);
    secHG.add(dot(c, dotTex, 7), dot(tip, dotTex, 10)); secHandles.push({s, kind:'move', p:tip}, {s, kind:'move', p:c});
    if (Math.abs(s.n.y) < 0.9) { const u = UP.clone().cross(s.n).normalize(), r = c.clone().addScaledVector(u, secSize() * 0.12); const l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([c, r]), hLine); l2.renderOrder = 1001; secHG.add(l2, dot(r, ringTex, 13)); secHandles.push({s, kind:'rot', p:r, c}); }
  }
  redraw();
}

let _applyPlanes0;

function wire_sections_handles_4() {
  _applyPlanes0 = applyPlanes;
}

function toScreen(p) { const r = cv.getBoundingClientRect(), v = p.clone().project(camera); return v.z > 1 ? null : [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; }

function handleAt(x, y) {
  let best = null;
  for (const h of secHandles) {
    let d;
    if (h.ring) { d = Infinity; let q0 = null; for (const p of h.ring) { const q = toScreen(p); if (q && q0) d = Math.min(d, secSegD(x, y, q0, q)); q0 = q; } if (d > 8) continue; d += 6; }   // arrows win over rings when both are near
    else { const q = toScreen(h.p); if (!q) continue; d = Math.hypot(q[0]-x, q[1]-y); if (d >= 14) continue; }
    if (!best || d < best.d) best = {...h, d};
  }
  return best;
}

function secSegD(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx*dx + dy*dy, t = L2 ? Math.max(0, Math.min(1, ((x - a[0])*dx + (y - a[1])*dy) / L2)) : 0; return Math.hypot(a[0] + t*dx - x, a[1] + t*dy - y); }

function rayAt(x, y) { const r = cv.getBoundingClientRect(); castRay(new THREE.Vector2((x-r.left)/r.width*2-1, -(y-r.top)/r.height*2+1)); return ray.ray; }

function lineParam(R, c, n) { // closest point on the line c + n·t to the ray
  const w0 = c.clone().sub(R.origin), b = n.dot(R.direction), dd = n.dot(w0), e = R.direction.dot(w0), den = 1 - b*b;
  return Math.abs(den) < 1e-6 ? null : (b*e - dd) / den;
}

const secBusy = () => sheetPick || measureMode || framePick || pickFace || walk;

function wire_sections_handles_5() {
  stage.addEventListener('pointerdown', e => {
    if (e.target !== cv || e.button !== 0 || !secHandles.length || secBusy()) return;
    const h = handleAt(e.clientX, e.clientY); if (!h) return;
    e.stopPropagation(); e.preventDefault(); tween = null;
    const R = rayAt(e.clientX, e.clientY), s = h.s;
    if (h.kind === 'move') { const t0 = lineParam(R, h.p, s.n); if (t0 == null) return toast('Turn the view a little to drag this handle'); secDrag = {h, id:e.pointerId, t0, d0:s.d, n:s.n.clone(), p:h.p.clone()}; }
    else { const c = h.c.clone(), v = R.direction.y ? R.origin.clone().addScaledVector(R.direction, (c.y - R.origin.y) / R.direction.y).sub(c) : null; if (!v) return; secDrag = {h, id:e.pointerId, c, n0:s.n.clone(), a0:Math.atan2(-v.z, v.x)}; }
    controls.enabled = false; cv.style.cursor = 'grabbing'; try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  addEventListener('pointermove', e => {
    if (secDrag && e.pointerId === secDrag.id) {
      const g = secDrag, s = g.h.s, R = rayAt(e.clientX, e.clientY);
      if (g.h.kind === 'move') {
        const t = lineParam(R, g.p, g.n); if (t == null) return;
        let d = g.d0 + (t - g.t0);
        if (s.box) { const o = boxFaces(s.box).find(f => f !== s && f.axis[0] === s.axis[0]); if (o) d = Math.min(d, -o.d - 0.02); }
        s.d = d;
      } else {
        if (!R.direction.y) return;
        const v = R.origin.clone().addScaledVector(R.direction, (g.c.y - R.origin.y) / R.direction.y).sub(g.c);
        let n = g.n0.clone().applyAxisAngle(UP, Math.atan2(-v.z, v.x) - g.a0);
        if (e.shiftKey) { const a = Math.round(Math.atan2(-n.z, n.x) / (Math.PI/36)) * Math.PI/36; n = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)); }
        s.n.copy(n.normalize()); s.d = s.n.dot(g.c);
      }
      s.plane.normal.copy(s.n); s.plane.constant = -s.d;
      if (s.helper && !s.box) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; }
      drawSecHandles(); computeAnchors(); redraw(); return;
    }
    if (e.target !== cv || e.buttons || !secHandles.length || secBusy()) return;
    const h = handleAt(e.clientX, e.clientY); cv.style.cursor = h ? 'grab' : '';
  });
  addEventListener('pointerup', endSecDrag, true);
  addEventListener('pointercancel', endSecDrag, true);
}

const endSecDrag = e => { if (!secDrag || e.pointerId !== secDrag.id) return; secDrag = null; controls.enabled = true; cv.style.cursor = ''; applyPlanes(); };

function wire_sections_handles_6() {
  $('secpanel').addEventListener('click', e => {
    const t = e.target, row = t.closest('[data-box]'), a = t.dataset.bx; if (!row || !a) return;
    const id = row.dataset.box;
    if (a === 'fit') fitSecBox(id);
    else if (a === 'rm') { for (const s of boxFaces(id)) if (s.helper) scene.remove(s.helper); sections = sections.filter(s => s.box !== id); applyPlanes(); }
  });
}

function wire_sections_handles_7() {
  $('secpanel').addEventListener('input', e => {
    const row = e.target.closest('[data-box]'); if (row && e.target.dataset.bx === 'name') { boxFaces(row.dataset.box).forEach(s => s.name = e.target.value); return; }
    if (e.target.dataset.sa === 'pos') drawSecHandles();
  });
}

function wire_sections_handles_8() {
  $('sx-box').onclick = () => { if (sections.some(s => s.box)) { for (const s of sections.filter(x => x.box)) if (s.helper) scene.remove(s.helper); sections = sections.filter(x => !x.box); applyPlanes(); toast('Section box removed'); } else addSectionBox(); };
  $('sx-list').onclick = () => { $('secpanel').classList.toggle('open'); };
}

async function openAlign(s) {
  const v = sheetVer(s); if (!v) return toast('This sheet has no file');
  if (!views.length || !anchor) return toast('Open the model this sheet belongs to first, then align it');
  if (ALG.s) closeAlign(false);
  if ($('shdlg').open) $('shdlg').close();
  if (!$('sbs').hidden) sbOpen(false);
  const al = s.align, toW = m => V(m).applyMatrix4(anchor);
  Object.assign(ALG, {s, orig:{align:s.align, on:sheetsOn.has(s.id)}, base:null, patch:null, res:null, err:'', drag:null, geom:null, geomState:'', hover:null, mxy:null});
  ALG.slots = [0, 1, 2].map(i => ({s:al?.s?.[i] ? [...al.s[i]] : null, m:al?.m?.[i] ? toW(al.m[i]) : null, n:null}));
  ALG.act = Math.max(0, ALG.slots.findIndex(x => !x.s || !x.m));
  $('algname').textContent = sheetLabel(s) + ' · V' + v.n; $('algkind').value = al?.kind || 'plan'; $('algscale').value = s.alignScale || (s.calib?.k ? '1:' + +(s.calib.k / PT_M).toFixed(2) : ''); $('algscalefix').checked = !!s.alignScale; $('algfix').checked = !!al?.A && !s.alignScale; algFixUI();
  $('alg').hidden = false; $('app').classList.add('alg-on'); resize();
  startSheetPick({s, need:Infinity, alg:true, done(){}, cancel:() => closeAlign(false)});
  algUpdate(); algSize(); algMsg('Loading the sheet…');
  try { const base = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines}); if (ALG.s !== s) return; ALG.base = base; algFit(); algMsg(''); algLoadGeom(s, v); }
  catch (err) { algMsg('Could not open the PDF: ' + err.message); }
}

function closeAlign_0(keep) {
  const s = ALG.s; if (!s) return;
  if (!keep && ALG.orig) { s.align = ALG.orig.align; if (!ALG.orig.on) sheetsOn.delete(s.id); sheets3D(); }
  Object.assign(ALG, {s:null, base:null, patch:null, orig:null, res:null, geom:null, hover:null, mxy:null}); ALG.job++;
  if (sheetPick?.alg) { sheetPick.cancel = null; stopSheetPick(); }
  $('alg').hidden = true; $('app').classList.remove('alg-on'); resize(); renderSheets();
}

function wire_sections_handles_9() {
  algc.addEventListener('contextmenu', e => e.preventDefault());
  algc.addEventListener('pointerdown', e => { if (!ALG.base) return; try { algc.setPointerCapture(e.pointerId); } catch {} ALG.drag = {x:e.clientX, y:e.clientY, ox:ALG.ox, oy:ALG.oy, moved:false, btn:e.button}; });
}

function wire_sections_handles_10() {
  $('algsnap').checked = snapOn;
}

function wire_sections_handles_11() {
  $('sh-al').onclick = () => { const s = SD.s; $('shdlg').close(); if (s) openAlign(s); };
}

function wire_sections_handles_12() {
  $('phonechk').checked = document.body.classList.contains('phone');
}

function secLinkMoved() {
  if (shLink.size) for (const id of [...shLink.keys()]) { const s = sheetDocs.find(x => x.id === id), o = sheetObjs.get(id); if (s?.align && o?.mesh) placeSheet(o, s); }
  if (!$('sbs').hidden && SB) sbDraw(); redraw();
}

function wire_sections_handles_13() {
  $('secpanel').addEventListener('input', () => secLinkMoved());
}

/* ---------- sections: one panel, a colour each, arrows to move, a preview before placing ---------- */
const SEC_COLS = ['#ff2e7e', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#dc2626', '#65a30d'];

function secColors() { const byBox = {}; for (const s of sections) if (s.box && s.color) byBox[s.box] = s.color; for (const s of sections) if (!s.color) { s.color = (s.box && byBox[s.box]) || nextSecColor(); if (s.box) byBox[s.box] = s.color; } }

const secMats = new Map();

function secMat(c, kind) {
  const k = c + kind; if (secMats.has(k)) return secMats.get(k);
  const m = kind === 'line' ? new THREE.LineBasicMaterial({color:c, transparent:true, opacity:0.85}) : kind === 'fill' ? new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:0.07, side:THREE.DoubleSide, depthWrite:false})
    : kind === 'h' ? new THREE.LineBasicMaterial({color:c, transparent:true, opacity:0.95, depthTest:false}) : kind === 'prev' ? new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:0.3, side:THREE.DoubleSide, depthTest:false, depthWrite:false})
    : new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:0.95, depthTest:false, depthWrite:false});
  secMats.set(k, m); return m;
}

/* world size of one screen pixel at p, so handles keep a steady size on screen whatever the zoom */
function secWpp(p) { const H = Math.max(1, cv.clientHeight); if (ortho) return 2 * orthoHalfH() / H; return Math.max(1e-4, camera.position.distanceTo(p)) * 2 * Math.tan(camera.fov * Math.PI / 360) / H; }

const secPx = (p, max) => Math.min(max, secWpp(p) * 64);

let secPxRef = 0, secPxT = 0;

function secArrow(p, dir, len, col) {
  const g = new THREE.ConeGeometry(len*0.4, len, 20); g.translate(0, len/2, 0);
  const m = new THREE.Mesh(g, secMat(col, 'cone')); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); m.renderOrder = 1002; return m;
}

function drawSecHandles_1() {
  clearGroup(secHG); secHandles = [];
  $('sx-box')?.classList.toggle('on', sections.some(s => s.box));
  if (showPlanes && sceneBox && !sceneBox.isEmpty()) {
    let L = secSize() * 0.06; const L0 = L, seen = new Set(); secPxRef = secWpp(controls.target);
    for (const s of sections) {
      if (!s.on) continue; const col = s.color || SEC_COLS[0], hl = secMat(col, 'h');
      if (s.box) {
        if (seen.has(s.box)) continue; seen.add(s.box);
        const G = boxGeom(s.box); if (!G) continue;
        const {ax, keys, C} = G, cs = []; L = secPx(C, L0);
        for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(); keys.forEach((k, j) => p.addScaledVector(ax[k].e, (i >> j) & 1 ? ax[k].hi : ax[k].lo)); cs.push(p); }
        const E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]], pts = []; E.forEach(([a, b]) => pts.push(cs[a], cs[b]));
        const box = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), hl); box.renderOrder = 1001; secHG.add(box);
        for (const k of keys) for (const f of [ax[k].pf, ax[k].mf]) {
          if (!f.on) continue;
          const p = C.clone().addScaledVector(ax[k].e, (f === ax[k].pf ? ax[k].lo : ax[k].hi) - (ax[k].lo + ax[k].hi)/2), out = f === ax[k].pf ? ax[k].e.clone().negate() : ax[k].e.clone();
          secHG.add(secArrow(p, out, L*0.4, col)); secHandles.push({s:f, kind:'move', p:p.clone().addScaledVector(out, L*0.2)});
        }
        continue;
      }
      const c = secHandleC(s); L = secPx(c, L0);
      if (secRotOn) { if (s === sxCur()) secRings(s, c, L * 1.6); secHG.add(dot(c, dotTex, 7)); continue; }   // rings on the selected plane only: that is the one they turn
      const tip = c.clone().addScaledVector(s.n, L), back = c.clone().addScaledVector(s.n, -L), al = L*0.42;
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([back, tip]), hl); ln.renderOrder = 1001; secHG.add(ln);
      secHG.add(secArrow(tip, s.n, al, col), secArrow(back, s.n.clone().negate(), al, col), dot(c, dotTex, 7));
      secHandles.push({s, kind:'move', p:tip.clone().addScaledVector(s.n, al/2)}, {s, kind:'move', p:back.clone().addScaledVector(s.n, -al/2)}, {s, kind:'move', p:c});
    }
  }
  secLinkMoved();
}

function wire_sections_handles_14() {
  drawSecHandles = drawSecHandles_1;
}

function secPanel(on) { on = on ?? !$('secbox').classList.contains('show'); $('secbox').classList.toggle('show', on); $('secpanel').classList.add('open'); $('sx-list').classList.toggle('on', on); }

function wire_sections_handles_15() {
  $('sx-list').onclick = () => secPanel();
  $('secx').onclick = () => secPanel(false);
}

/* preview of the plane while picking a face */
const secPrevG = new THREE.Group();

function secPrevClear() { if (secPrevG.children.length) { clearGroup(secPrevG); redraw(); } }

function wire_sections_handles_16() {
  cv.addEventListener('pointermove', e => { if (!pickFace) return secPrevClear(); if (e.buttons) return; const xy = [e.clientX, e.clientY]; cancelAnimationFrame(spRaf); spRaf = requestAnimationFrame(() => secPreview(...xy)); });
}

function secPreview(x, y) {
  clearGroup(secPrevG); if (!pickFace) return redraw();
  const h = pick(x, y);
  if (h?.face) {
    const fn = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (fn.dot(ray.ray.direction) > 0) fn.negate();
    const sz = Math.min(secSize() * 0.09, secWpp(h.point) * 110), col = nextSecColor(), g = new THREE.PlaneGeometry(sz, sz), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fn.clone().normalize());
    const m = new THREE.Mesh(g, secMat(col, 'prev')); m.position.copy(h.point); m.quaternion.copy(q); m.renderOrder = 1003;
    const ed = new THREE.LineSegments(new THREE.EdgesGeometry(g), secMat(col, 'h')); ed.position.copy(h.point); ed.quaternion.copy(q); ed.renderOrder = 1003;
    secPrevG.add(m, ed, secArrow(h.point, fn, sz*0.3, col));
  }
  redraw();
}

function closeAlign(keep) { const f = closeAlign_0; if (PM.pane === 'alg') pmStop(); f(keep); }

function wire_sections_handles_17() {
  setInterval(() => {
    if (!pickFace && secPrevG.children.length) secPrevClear();
    const k = sheetPick ? '' : pickFace ? 'face' : framePick ? 'frame' : measureMode ? 'm:' + measureMode : '';
    if (k === mbKey) return; mbKey = k; modeBar.hidden = !k; if (!k) return;
    const txt = k === 'face' ? 'Section plane: point at a face to preview it, click to place it.' : k === 'frame' ? 'Click a face to square the axes to it.'
      : {dist:'Measuring a distance: click two points.', perp:'Measuring square to a face: click the face, then the point.', angle:'Measuring an angle: click three points.'}[measureMode] || 'Measuring: click points in the model.';
    modeBar.innerHTML = '<span>' + esc(txt) + ' Esc also stops.</span><button id="mbx">Stop</button>';
    $('mbx').onclick = endModes;
  }, 300);
}

function wire_sections_handles_18() {
  /* ================= round 10: section handles keep their size on screen ================= */
  { const f = renderer.render.bind(renderer);
    renderer.render = function (s, c) {
      if (secPxRef && !secPxT && secHG.children.length) { const r = secWpp(controls.target) / secPxRef; if (r > 1.3 || r < 0.77) secPxT = setTimeout(() => { secPxT = 0; drawSecHandles(); }, 50); }
      return f(s, c);
    }; }
  { const c = $('algthin'); if (c) { c.dataset.thin = 1; c.checked = thinLines; c.onchange = () => thinSet(c.checked); }
    const sc = $('shscale'); if (sc) { const lb = document.createElement('label'); lb.className = 'chk'; lb.style.margin = '0'; lb.title = 'Draw every line one pixel thin, to pick points precisely'; lb.innerHTML = '<input type="checkbox" data-thin' + (thinLines ? ' checked' : '') + '> Thin lines'; (sc.closest('label') || sc).after(lb); lb.querySelector('input').onchange = e => thinSet(e.target.checked); } }
}

function wire_sections_handles_19() {
  lyPop.className = 'lypop';
  lyPop.hidden = true;
  document.body.appendChild(lyPop);
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-lypick]'); if (!b) return; const s = sheetDocs.find(x => x.id === b.closest('[data-sh]')?.dataset.sh); if (s) lyPickSet(s); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && (lyPick || !lyPop.hidden)) { e.stopImmediatePropagation(); lyPop.hidden = true; if (lyPick) lyPickSet(null); } }, true);
  lyPop.addEventListener('click', e => {
    const a = e.target.closest('[data-lp]')?.dataset.lp; if (!a || a === 'col') return;
    const s = sheetDocs.find(x => x.id === lyPop.dataset.sh), name = lyPop.dataset.ly; if (a === 'x' || !s) { lyPop.hidden = true; return; }
    if (a === 'hide') lyPut(s, name, {off:true});
    else if (a === 'del') lyPut(s, name, {off:true, del:true});
    else if (a === 'nocol') lyPut(s, name, {color:null});
    else if (a === 'iso') { const v = sheetVer(s), L = pdfLayerList.get(v?.assetId) || []; const cur = lyMap(sheetShow(s)); for (const g of L) { const x = {...(cur[g.name] || {}), n:g.name, off:g.name !== name}; cur[g.name] = x; } setShow(s, {lys:Object.values(cur)}); }
    lyPop.hidden = true;
  });
  lyPop.addEventListener('change', e => { if (e.target.dataset.lp !== 'col') return; const s = sheetDocs.find(x => x.id === lyPop.dataset.sh); if (s) lyPut(s, lyPop.dataset.ly, {color:e.target.value}); });
  addEventListener('pointerdown', e => { if (!lyPick || e.target !== cv || e.button !== 0) return; const hit = lyHit3D(e.clientX, e.clientY); if (!hit) return; e.stopImmediatePropagation(); e.preventDefault(); lyDown = {x:e.clientX, y:e.clientY, hit}; }, true);
  addEventListener('pointerup', e => {
    if (!lyDown) return; const d = lyDown; lyDown = null; e.stopImmediatePropagation();
    const {s, h} = d.hit, M = sheetWorldL(s), k = new THREE.Vector3().setFromMatrixScale(M).x || 1, q = h.point.clone().applyMatrix4(M.clone().invert());
    lyPickAt(s, q.x, -q.y, 7 * secWpp(h.point) / k, e.clientX, e.clientY);
  }, true);
  addEventListener('click', e => { if (lyPick && e.target === cv) e.stopImmediatePropagation(); }, true);
}

/* ================= round 11 ================= */
function shLinked(s) { try { const L = shLink.get(s.id); return L && sections.includes(L.sec) ? L.sec : null; } catch { return null; } }

/* ---------- section handles: placed where the view is looking, kept there as you move around ---------- */
function secHandleC(s) {
  if (typeof sxRotDrag !== 'undefined' && sxRotDrag?.s === s) return sxRotDrag.c.clone();
  const t = controls.target.clone();
  if (sceneBox && !sceneBox.isEmpty()) sceneBox.clampPoint(t, t);
  return t.addScaledVector(s.n, s.d - s.n.dot(t));
}

let secTgtRef = null;

function drawSecHandles_2(...a) { const f = drawSecHandles_1;
  const act = sxSolo || sxHSel ? new Set(sxActive()) : null; if (!act?.size) return f(...a);
  const off = sections.filter(s => s.on && !act.has(s)); off.forEach(s => s.on = false);
  try { return f(...a); } finally { off.forEach(s => s.on = true); }
}

function wire_sections_handles_20() {
  drawSecHandles = drawSecHandles_2;
}

function addSectionBox(...a) { const f = addSectionBox_0; const r = f(...a); const b = sections.find(s => s.box)?.box; if (b) { sxBox = b; try { sxApply(); } catch {} } return r; }

/* ================= Rotate mode: three rings per plane, like the Move tool (T or Transform › Rotate switches) ================= */
const SEC_AXC = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'};

/* one ring per project axis (X, Y, Z) round the handle point; the axis square to the plane is left out because turning about it changes nothing */
function secRings(s, c, R) {
  for (const k of ['x', 'y', 'z']) {
    const A = fAxis(k).normalize(); if (Math.abs(A.dot(s.n)) > 0.999) continue;
    const u = (Math.abs(A.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).cross(A).normalize(), v = A.clone().cross(u), ring = [];
    for (let i = 0; i <= 72; i++) { const t = i / 72 * Math.PI * 2; ring.push(c.clone().addScaledVector(u, Math.cos(t) * R).addScaledVector(v, Math.sin(t) * R)); }
    const hot = sxRotDrag?.s === s && sxRotDrag.k === k, col = hot ? '#f59e0b' : SEC_AXC[k];
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), secMat(col, 'h')); ln.renderOrder = 1003; secHG.add(ln);
    secHandles.push({s, kind:'rot', p:c, c, A, k, ring});
  }
}

function wire_sections_handles_21() {
  drawSecHandles = drawSecHandles_2;
}
