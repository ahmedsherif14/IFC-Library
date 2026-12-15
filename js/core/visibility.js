'use strict';
/* core/visibility.js: visibility, selection, paint, orbit and box select */

let applyVis = applyVis_0;

let paint = paint_0;

let setSel = setSel_0;

let updateSelUI = updateSelUI_0;

/* ================= visibility, selection, paint ================= */
function applyVis_0() {
  for (const L of views) for (const m of L.meshes.values()) {
    const key = m.userData.key;
    m.visible = compare && L === compare.base ? compare.showDel && compare.del.has(key)
      : (!compare || L === compare.head) && L.visible && classes.get(m.userData.cls)?.on !== false && !hidden.has(key) && !lookHide.has(key) && !seqHide.has(key) && (!isoSet || isoSet.has(key));
  }
  computeAnchors(); if (wantEdges()) refreshEdges(); redraw();
}

const baseMat = m => appear === 'mono' ? matMono : appear === 'hidden' || appear === 'blue' ? (m.userData.base === matGlass ? matHLGlass : matHL) : m.userData.base;

function paint_0() {
  for (const L of views) for (const m of L.meshes.values()) {
    const key = m.userData.key;
    m.material = sel.has(key) ? matSel
      : compare && L === compare.head ? (compare.add.has(key) ? matAdd : compare.mod.has(key) ? matMod : matGhost)
      : compare && L === compare.base ? matDel
      : xray ? matX : L.ghost ? matGhost : (seqMat.get(key) || lookMat(key) || baseMat(m));
  }
  refreshEdges(); redraw();
}

/* edges: one merged LineSegments per model, rebuilt from cached per-element edges when visibility changes */
const wantEdges = () => appear !== 'shaded';

let edgeTimer = 0;

function refreshEdges() { cancelAnimationFrame(edgeTimer); edgeTimer = requestAnimationFrame(buildEdges); }

function buildEdges() {
  for (const L of views) {
    if (L.edges) { L.group.remove(L.edges); L.edges.geometry.dispose(); L.edges = null; }
    if (!wantEdges() || !L.visible || (compare && L === compare.base)) continue;
    const parts = []; let n = 0;
    for (const m of L.meshes.values()) {
      if (!m.visible) continue;
      if (!m.userData.edges) m.userData.edges = new THREE.EdgesGeometry(m.geometry, 30).attributes.position.array;
      const ea = edgesOf(m); parts.push(ea); n += ea.length;
    }
    if (!n) continue;
    const arr = new Float32Array(n); let o = 0; for (const p of parts) { arr.set(p, o); o += p.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    L.edges = new THREE.LineSegments(g, L.ghost ? lmGhost : appear === 'mono' ? lmMono : appear === 'blue' ? lmBlue : lmDark); L.edges.matrixAutoUpdate = false;
    L.group.add(L.edges);
  }
  redraw();
}

function setAppear(a) { appear = a; store.set('appear', a); $('appear').value = a; paint(); }

function setSel_0(keys, how = 'replace') {
  if (how === 'replace') sel = new Set(keys);
  else for (const k of keys) { if (how === 'add') sel.add(k); else if (how === 'remove') sel.delete(k); else if (how === 'toggle') sel.has(k) ? sel.delete(k) : sel.add(k); }
  const first = [...sel][0]; if (first) { const L = parseKey(first).L; if (L && L.k !== lastSelK) { lastSelK = L.k; expandedK = L.k; if (L.role === 'view') active = L; renderView(); } } else lastSelK = null;
  if (cEdit && !$('p-cmts').hidden) renderComments();
  revealSoon(); if (!$('p-find').hidden && document.activeElement?.closest?.('#p-find') == null) renderFind();
  paint(); updateSelUI(); renderProps();
}

function updateSelUI_0() {
  ['fitsel','hide','iso','cmt'].forEach(b => $(b).disabled = !sel.size); $('mv').disabled = !sel.size && !moves.size; if (!$('mvpanel').hidden) renderMovePanel();
  document.querySelectorAll('.tree [data-key]').forEach(el => el.parentElement.classList.toggle('sel', sel.has(el.dataset.key)));
}

function wire_core_visibility() {
  $('fit').onclick = () => fitAll();
  $('fitsel').onclick = fitSel;
  $('hide').onclick = () => { sel.forEach(k => hidden.add(k)); sel = new Set(); paint(); applyVis(); updateSelUI(); renderProps(); };
  $('iso').onclick = () => { if (!sel.size) return; isoSet = new Set(sel); applyVis(); fitSel(); };
  $('reset').onclick = () => { hidden.clear(); isoSet = null; classes.forEach(c => c.on = true); renderClasses(); applyVis(); };
  $('xray').onclick = () => { xray = !xray; $('xray').classList.toggle('on', xray); paint(); };
  $('appear').value = appear;
  $('appear').onchange = () => setAppear($('appear').value);
  $('saveview').onclick = () => openSavePanel();
  $('cmt').onclick = () => compose();
  ['sel','orb','pan'].forEach(k => $('m-'+k).onclick = () => { setMeasure(null); setMode(k); });
  /* ---------- custom orbit (pivot = selection centre, else point under cursor) + relative zoom ---------- */
  controls.enableRotate = false;
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') touchIds.add(e.pointerId);
    if (e.pointerType === 'touch' && touchIds.size > 1) { orbit = null; hidePivot(); return; }
    if (!views.length || !isRotateGesture(e)) return;
    tween = null;
    orbit = {id:e.pointerId, x:e.clientX, y:e.clientY, p:pivotFor(e.clientX, e.clientY)};
    showPivot(orbit.p);
  });
  addEventListener('pointermove', e => {
    if (!orbit || e.pointerId !== orbit.id) return;
    const dx = e.clientX - orbit.x, dy = e.clientY - orbit.y; orbit.x = e.clientX; orbit.y = e.clientY;
    const k = 2*Math.PI / Math.max(cv.clientHeight, 300);
    if (projMode === 'auto' && ortho && (dx || dy)) setOrtho(false);
    orbitBy(orbit.p, -dx*k, -dy*k);
  });
  addEventListener('pointerup', endOrbit);
  addEventListener('pointercancel', endOrbit);
  /* wheel: move along the cursor ray by a fraction of the distance to what is under it — never past it */
  stage.addEventListener('wheel', e => {
    if (e.target !== cv || !views.length) return;
    if (walk) { e.preventDefault(); e.stopPropagation(); walkWheel(e); return; }
    e.preventDefault(); e.stopPropagation(); tween = null;
    if (ortho) return orthoWheel(e);
    const h = pick(e.clientX, e.clientY), dir = ray.ray.direction.clone();
    let d;
    if (h) d = h.distance;
    else if (sel.size) { const b = boxOf([...sel].filter(k => meshByKey.get(k)?.visible)); d = b.isEmpty() ? 0 : Math.max(b.distanceToPoint(camera.position), b.getSize(new THREE.Vector3()).length()*0.05); }
    if (!d) d = camera.position.distanceTo(controls.target);
    d = Math.max(d, 0.02);
    const px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaMode === 2 ? e.deltaY*400 : e.deltaY, n = Math.min(Math.abs(px)/100, 3) || 1, f = e.ctrlKey ? 0.12 : 0.2;
    const move = px < 0 ? d * (1 - Math.pow(1 - f, n)) : -d * (Math.pow(1 + f, n) - 1);
    camera.position.addScaledVector(dir, move);
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const depth = Math.max((d - move) * Math.max(fwd.dot(dir), 0.2), 0.02);
    controls.target.copy(camera.position).addScaledVector(fwd, depth);
    camera.near = Math.min(Math.max(depth/300, 0.0005), 0.5); camera.far = Math.max(camera.far, depth*60); camera.updateProjectionMatrix();
    controls.update(); redraw();
  }, {capture:true, passive:false});
  cv.addEventListener('pointerdown', e => {
    if (e.button === 1) { const t = performance.now(); if (t - lastMid < 350) fitAll(); lastMid = t; return; }
    if (e.button === 0) drag = {x:e.clientX, y:e.clientY, box:false};
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || navMode !== 'sel' || measureMode || sheetPick) return;
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (!drag.box && Math.hypot(dx,dy) > 6) drag.box = true;
    if (drag.box) { const r = stage.getBoundingClientRect(), rb = $('rubber'); rb.hidden = false; rb.classList.toggle('cross', dx < 0); Object.assign(rb.style, {left:Math.min(e.clientX,drag.x)-r.left+'px', top:Math.min(e.clientY,drag.y)-r.top+'px', width:Math.abs(dx)+'px', height:Math.abs(dy)+'px'}); }
  });
  addEventListener('pointerup', e => {
    if (!drag || e.button !== 0) return;
    const d = drag; drag = null; $('rubber').hidden = true; if (!views.length) return;
    const how = e.ctrlKey || e.metaKey ? 'add' : e.shiftKey ? 'remove' : 'replace';
    if (d.box) return boxSelect(d.x, d.y, e.clientX, e.clientY, e.clientX < d.x, how);
    if (Math.hypot(e.clientX-d.x, e.clientY-d.y) > 6 || e.target !== cv) return;
    if (sheetPick) { sheetPickClick(e.clientX, e.clientY); return; }
    if (framePick) { framePickClick(e.clientX, e.clientY); return; }
    if (XF.pick) { xfClick(e.clientX, e.clientY); return; }
    if (measureMode) { measureClick(e.clientX, e.clientY); return; }
    const h = pick(e.clientX, e.clientY);
    if (pickFace) { pickFace = false; cv.classList.remove('picking'); if (h?.face) { const fn = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (fn.dot(ray.ray.direction) > 0) fn.negate(); const n = fn.negate(); addSection('face', n.toArray(), n.dot(h.point) - 0.001); toast('Section placed on the face — use its slider to move it'); } else toast('No face there — try again from the Sections panel'); return; }
    if (h) setSel([h.object.userData.key], how === 'add' ? 'toggle' : how); else if (how === 'replace') setSel([]);
  });
  cv.addEventListener('dblclick', e => { const h = pick(e.clientX, e.clientY); if (!h) return; const dl = h.point.clone().sub(controls.target); flyTo(camera.position.clone().add(dl), h.point.clone()); });
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey || !views.length || $('lb').open || $('shdlg').open) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && sheetPick) { stopSheetPick(true); return; }
    if (k === 'escape' && framePick) { stopFramePick(); toast('Cancelled'); return; }
    if (measureMode === 'dist' && (k === 'x' || k === 'y' || k === 'z')) { setAxLock(axLock === k ? null : k); return; }
    if (k === 'o') { toggleOrtho(); return; }
    if (k === 'escape' && XF.pick) { XF.pick = null; XF.pts = []; cv.classList.remove('picking'); xfDraw(); renderXf(); return; }
    if (k === 'escape' && measureMode) { if (mPts.length || mFace) { mPts = []; mFace = null; updatePreview(null); } else setMeasure(null); return; }
    if (k === 'm') return setMeasure(measureMode === 'dist' ? null : 'dist');
    if (k === 'escape') setSel([]); else if (k === 'f') fitSel(); else if (k === 'h' && sel.size) $('hide').click(); else if (k === 'i' && sel.size) $('iso').click();
    else if (k === 'r') $('reset').click(); else if (k === 'x') $('xray').click(); else if (k === 'c' && sel.size) { e.preventDefault(); compose(); }
  });
}

let navMode = 'sel';

function setMode(m) { navMode = m; ['sel','orb','pan'].forEach(k => $('m-'+k).classList.toggle('on', k === m)); controls.mouseButtons.LEFT = m === 'orb' ? THREE.MOUSE.ROTATE : m === 'pan' ? THREE.MOUSE.PAN : -1; }

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

function pick(x, y) {
  const r = cv.getBoundingClientRect(); ndc.set((x-r.left)/r.width*2-1, -(y-r.top)/r.height*2+1); castRay(ndc);
  return ray.intersectObjects([...meshByKey.values()].filter(m => m.visible), false).find(h => !clipped(h.point)) || null;
}

   // we orbit ourselves so the pivot can move without the view jumping
let orbit = null, pivotSprite = null, touchIds = new Set();

const UP = new THREE.Vector3(0,1,0);

function isRotateGesture(e) {
  const mod = e.ctrlKey || e.metaKey || e.shiftKey;
  if (e.pointerType === 'touch') return touchIds.size === 1;
  if (e.button === 2) return !mod;
  if (e.button === 1) return mod;
  if (e.button === 0) return controls.mouseButtons.LEFT === THREE.MOUSE.ROTATE && !mod;
  return false;
}

function pivotFor(x, y) {
  if (sel.size) { const b = boxOf([...sel].filter(k => meshByKey.get(k)?.visible)); if (!b.isEmpty()) return b.getCenter(new THREE.Vector3()); }
  const h = pick(x, y); if (h) return h.point.clone();
  return controls.target.clone();
}

function orbitBy(p, yaw, pitch) {
  camera.updateMatrixWorld();
  const qy = new THREE.Quaternion().setFromAxisAngle(UP, yaw), r = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const both = new THREE.Quaternion().setFromAxisAngle(r, pitch).premultiply(qy);
  const rot = q => [camera.position.clone().sub(p).applyQuaternion(q).add(p), controls.target.clone().sub(p).applyQuaternion(q).add(p)];
  let [pos, tgt] = rot(both);
  if (Math.abs(tgt.clone().sub(pos).normalize().y) > 0.995) [pos, tgt] = rot(qy);
  camera.position.copy(pos); controls.target.copy(tgt); camera.lookAt(tgt); controls.update(); redraw();
}

const endOrbit = e => { if (e.pointerType === 'touch') touchIds.delete(e.pointerId); if (orbit && e.pointerId === orbit.id) { orbit = null; hidePivot(); } };

function showPivot(p) { hidePivot(); pivotSprite = dot(p, dotTex, 6); scene.add(pivotSprite); redraw(); }

function hidePivot() { if (pivotSprite) { scene.remove(pivotSprite); pivotSprite.material.dispose(); pivotSprite = null; redraw(); } }

let drag = null, lastMid = 0;

function boxSelect(x0, y0, x1, y1, crossing, how) {
  const r = cv.getBoundingClientRect(), L = Math.min(x0,x1)-r.left, R = Math.max(x0,x1)-r.left, T = Math.min(y0,y1)-r.top, B = Math.max(y0,y1)-r.top, v = new THREE.Vector3(), out = [];
  for (const m of meshByKey.values()) {
    if (!m.visible) continue; const bb = m.userData.wb; if (boxClipped(bb)) continue;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity, behind = false;
    for (let i = 0; i < 8; i++) { v.set(i&1?bb.max.x:bb.min.x, i&2?bb.max.y:bb.min.y, i&4?bb.max.z:bb.min.z).project(camera); if (v.z > 1) { behind = true; break; } const sx = (v.x+1)/2*r.width, sy = (1-v.y)/2*r.height; a = Math.min(a,sx); b = Math.max(b,sx); c = Math.min(c,sy); d = Math.max(d,sy); }
    if (behind) continue;
    if (crossing ? (b >= L && a <= R && d >= T && c <= B) : (a >= L && b <= R && c >= T && d <= B)) out.push(m.userData.key);
  }
  setSel(out, how);
}

let sceneBox = null;

function wire_core_visibility_2() {
  $('secbtn').onclick = () => $('secpanel').classList.toggle('open');
  $('secpanel').addEventListener('click', e => {
    const t = e.target, row = t.closest('.secrow'), s = row && sections.find(x => x.id === +row.dataset.s), a = t.dataset.sa, add = t.dataset.add;
    if (add === 'face') { pickFace = true; cv.classList.add('picking'); toast('Click a face in the model to place a section parallel to it'); return; }
    if (add) { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); return addSection(add, new THREE.Vector3(...SEC_KINDS[add].n).applyQuaternion(FQ).toArray()); }
    if (t.id === 'secoff') { const any = sections.some(x => x.on); sections.forEach(x => x.on = !any); return applyPlanes(); }
    if (t.id === 'secclear') { sections.forEach(x => x.helper && scene.remove(x.helper)); sections = []; return applyPlanes(); }
    if (!s) return;
    if (a === 'flip') { s.n.negate(); s.d = -s.d; applyPlanes(); }
    else if (a === 'rm') { if (s.helper) scene.remove(s.helper); sections = sections.filter(x => x !== s); applyPlanes(); }
  });
  $('secpanel').addEventListener('input', e => {
    const t = e.target, row = t.closest('.secrow'), s = row && sections.find(x => x.id === +row.dataset.s);
    if (t.id === 'secshow') { showPlanes = t.checked; store.set('showPlanes', showPlanes); return applyPlanes(); }
    if (!s) return;
    if (t.dataset.sa === 'pos') { const [lo, hi] = secRange(s.n); s.d = lo + (hi-lo) * (+t.value/1000); s.plane.constant = -s.d; if (s.helper) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; } computeAnchors(); redraw(); }
    else if (t.dataset.sa === 'name') s.name = t.value;
    else if (t.dataset.sa === 'on') { s.on = t.checked; applyPlanes(); }
  });
}

function updateSelUI_1() { const _sel = updateSelUI_0; _sel(); sbDraw(); }

function wire_core_visibility_3() {
  updateSelUI = updateSelUI_1;
}

function setSel_1(...a) { const f = setSel_0; const r = f(...a); const p = $('p-look'); if (p && !p.hidden) { $('lkov')?.remove(); renderLooks(true); } return r; }

function wire_core_visibility_4() {
  setSel = setSel_1;
}

function paint_1() { const f = paint_0;
  f(); if (!r3Over.size && !r3Ghost) { r3ChipUi(); return; }
  for (const L of views) for (const m of L.meshes.values()) { const k = m.userData.key, o = r3Over.get(k); if (o) m.material = o; else if (r3Ghost && !sel.has(k)) m.material = matGhost; }
  r3ChipUi(); redraw();
}

function wire_core_visibility_5() {
  paint = paint_1;
}

function setSel_2(keys, how) { const f = setSel_1; f(keys, how); R3.to.closed = false; clearTimeout(r3ToT); r3ToT = setTimeout(() => { r3TakeoffBox(); r3Rerender('takeoff'); }, 120); }

function wire_core_visibility_6() {
  setSel = setSel_2;
}

function wire_core_visibility_7() {
  $('p-more').addEventListener('click', e => { const b = e.target.closest('[data-r3hs]'); if (!b) return; const ks = (R3.hsel?.get(b.dataset.r3hs) || []).filter(k => meshByKey.has(k)); setSel(ks); if (ks.length) fitSel(); toast(ks.length + ' selected'); });
}

function applyVis_1(...a) { const f = applyVis_0; const r = f(...a); if (moreSec === 'cost') { clearTimeout(R3.cost.rt); R3.cost.rt = setTimeout(() => r3Rerender('cost'), 300); } return r; }

function wire_core_visibility_8() {
  applyVis = applyVis_1;
}

function applyVis_2(...a) { const f = applyVis_1;
  const r = f(...a); const fl = cxF(); if (!fl) return r;
  for (const m of compare.head.meshes.values()) { const k = m.userData.key; if (!m.visible) continue; if ((compare.add.has(k) && !fl.add) || (compare.mod.has(k) && !fl.mod) || (!compare.add.has(k) && !compare.mod.has(k) && fl.unch === 'hide')) m.visible = false; }
  redraw(); return r; }

function wire_core_visibility_9() {
  applyVis = applyVis_2;
  paint = paint_2;
}

function paint_2(...a) { const f = paint_1; const r = f(...a); const fl = cxF(); if (fl?.unch === 'normal') { for (const m of compare.head.meshes.values()) { const k = m.userData.key; if (!sel.has(k) && !compare.add.has(k) && !compare.mod.has(k)) m.material = lookMat(k) || baseMat(m); } redraw(); } return r; }

function setSel_3(...a) { const f = setSel_2; const r = f(...a); if (!cxDiff.hidden) renderCxDiff(); return r; }

function wire_core_visibility_10() {
  setSel = setSel_3;
}

function wire_core_visibility_11() {
  /* ---------- Hide (H, Ctrl+H) toggles: hidden items stay selected, so pressing it again shows them back ---------- */
  $('hide').onclick = () => {
    if (!sel.size) return;
    const back = [...sel].every(k => hidden.has(k));
    for (const k of sel) back ? hidden.delete(k) : hidden.add(k);
    paint(); applyVis(); updateSelUI(); renderProps();
    toast(back ? 'Shown again' : 'Hidden. They stay selected: press Ctrl+H again to show them');
  };
}

function updateSelUI_2(...a) { const f = updateSelUI_1; const r = f(...a); volLive(); try { gzSoon(); } catch {} return r; }

function wire_core_visibility_12() {
  updateSelUI = updateSelUI_2;
}
