'use strict';
/* IFC Library, part 07-camera-frame-moves-colours.js: camera projection, working frame, X/Y/Z dimensions, temporary moves, colours + appearance profiles, scene hooks.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= camera projection: perspective / orthographic / perspective with ortho faces =================
   One camera object serves both: in orthographic mode its projection is replaced by an orthographic one whose
   half-height equals distance-to-target × tan(fov/2), so switching keeps the target plane the same size and the
   existing pan, orbit, fit and wheel code keep working. Nothing here touches the IFC files. */
const perspUPM = camera.updateProjectionMatrix.bind(camera);
const orthoHalfH = () => Math.max(camera.position.distanceTo(controls.target), 1e-3) * Math.tan(camera.fov*Math.PI/360);
function orthoDepth() { const s = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 100, far = sceneBox && !sceneBox.isEmpty() ? sceneBox.distanceToPoint(camera.position) : 0; return 2*s + far + camera.position.distanceTo(controls.target) + 10; }
camera.updateProjectionMatrix = function () {
  if (!ortho) return perspUPM();
  const hh = orthoHalfH(), hw = hh * this.aspect, F = orthoDepth();
  this.projectionMatrix.makeOrthographic(-hw, hw, hh, -hh, -F, F);
  this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
};
function castRay(n) {
  if (!ortho) return ray.setFromCamera(n, camera);
  camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  ray.ray.origin.set(n.x, n.y, -1).unproject(camera);
  ray.ray.direction.set(0, 0, -1).transformDirection(camera.matrixWorld);
  ray.camera = camera;
}
function orthoFrame() {
  if (!ortho) return;
  camera.updateProjectionMatrix();
  const hh = orthoHalfH(); if (Math.abs(hh - orthoHH) > hh*0.002) { orthoHH = hh; rescaleSprites(); }
}
function setOrtho(on) {
  on = !!on; if (on === ortho) return;
  ortho = on; orthoHH = 0; camera.updateProjectionMatrix(); rescaleSprites(); redraw();
  $('cube').classList.toggle('ortho', ortho);
}
function setProj(mode, quiet) {
  projMode = ['persp','ortho','auto'].includes(mode) ? mode : 'persp'; store.set('proj', projMode); $('proj').value = projMode;
  setOrtho(projMode === 'ortho');
  if (!quiet) toast(projMode === 'ortho' ? 'Orthographic view' : projMode === 'auto' ? 'Perspective; view cube faces snap to orthographic' : 'Perspective view');
}
function autoProj(v) { if (projMode === 'auto') setOrtho(v !== 'home'); }
function toggleOrtho() { if (projMode === 'auto') { setOrtho(!ortho); toast(ortho ? 'Orthographic' : 'Perspective'); } else setProj(projMode === 'ortho' ? 'persp' : 'ortho'); }
/* wheel in orthographic: scale the view around the point under the cursor */
function orthoWheel(e) {
  const px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaMode === 2 ? e.deltaY*400 : e.deltaY, n = Math.min(Math.abs(px)/100, 3) || 1, f = e.ctrlKey ? 0.12 : 0.2;
  const s = px < 0 ? Math.pow(1 - f, n) : Math.pow(1 + f, n);
  const r = cv.getBoundingClientRect(), nx = (e.clientX - r.left)/r.width*2 - 1, ny = -(e.clientY - r.top)/r.height*2 + 1;
  camera.updateMatrixWorld(); const hh = orthoHalfH(), hw = hh*camera.aspect;
  const X = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), Y = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const P = controls.target.clone().addScaledVector(X, nx*hw).addScaledVector(Y, ny*hh), off = camera.position.clone().sub(controls.target);
  if (s < 1 && off.length()*s < 0.01) return;
  const T = controls.target.clone().lerp(P, 1 - s);
  controls.target.copy(T); camera.position.copy(T).add(off.multiplyScalar(s));
  camera.updateProjectionMatrix(); controls.update(); redraw();
}
$('proj').value = projMode; $('proj').onchange = () => setProj($('proj').value);
if (projMode === 'ortho') setOrtho(true);

/* ================= working frame: rotate the X, Y, Z axes used by the view cube, views, sections,
   dimension axes and moves. View only: never written to the IFC. Angles are about the file's own axes. ================= */
const IFC2W = (x, y, z) => new THREE.Vector3(x, z, -y);            // file axes (Z up) to viewer world (Y up)
const fAxis = a => (a === 'x' ? IFC2W(1,0,0) : a === 'y' ? IFC2W(0,1,0) : IFC2W(0,0,1)).applyQuaternion(FQ);
const toFrame = w => w.clone().applyQuaternion(FQi);                 // world vector to frame, still Y up
const frameIFC = w => { const v = toFrame(w); return [v.x, -v.z, v.y]; };   // world vector to frame X, Y, Z (Z up)
function setFrame(f, save = true) {
  const d = Math.PI/180, n = x => { x = +x || 0; x = ((x % 360) + 540) % 360 - 180; return Math.abs(x) < 1e-9 ? 0 : +x.toFixed(4); };
  frame = {rx:n(f?.rx), ry:n(f?.ry), rz:n(f?.rz)};
  const qx = new THREE.Quaternion().setFromAxisAngle(IFC2W(1,0,0), frame.rx*d), qy = new THREE.Quaternion().setFromAxisAngle(IFC2W(0,1,0), frame.ry*d), qz = new THREE.Quaternion().setFromAxisAngle(IFC2W(0,0,1), frame.rz*d);
  FQ.copy(qz).multiply(qy).multiply(qx); FQi.copy(FQ).invert(); frameM.makeRotationFromQuaternion(FQ);
  camera.up.set(0,1,0).applyQuaternion(FQ); UP.copy(camera.up); camera.lookAt(controls.target); controls.update();
  if (save && active?.doc.id) store.set('frame.' + active.doc.id, frame);
  const rot = frame.rx || frame.ry || frame.rz, tg = $('frtag');
  tg.hidden = !rot || !views.length; tg.textContent = 'Axes turned' + (frame.rz ? ' Z ' + frame.rz + '°' : '') + (frame.rx ? ' X ' + frame.rx + '°' : '') + (frame.ry ? ' Y ' + frame.ry + '°' : '');
  if (!$('frpanel').hidden) renderFramePanel();
  renderMarkups(); if (!$('mvpanel').hidden) renderMovePanel();
}
function renderFramePanel() {
  const p = $('frpanel');
  p.innerHTML = '<b>Working axes</b><span class="mute">Turns the X, Y and Z used by the view cube, Front/Side sections, dimension axes and moves. Only this viewer changes; the IFC file is not touched.</span>' +
    '<div class="frgrid"><label>Turn about Z (plan) <input type="number" step="any" id="frz" value="' + frame.rz + '">°</label><label>Tilt about X <input type="number" step="any" id="frx" value="' + frame.rx + '">°</label><label>Tilt about Y <input type="number" step="any" id="fry" value="' + frame.ry + '">°</label></div>' +
    '<div class="row"><button id="frpick" title="Click a wall or face: the axes turn in plan so that face is square to Front, Back, Left or Right">Align to a face</button><button id="frrst">Reset</button><button id="frok" class="on">Done</button></div>' +
    '<span class="mute">Saved with this model on this device, and with saved views.</span>';
}
$('frbtn').onclick = () => { const p = $('frpanel'); p.hidden = !p.hidden; if (!p.hidden) { $('mvpanel').hidden = true; renderFramePanel(); } };
$('frpanel').addEventListener('change', e => { if (/^fr[xyz]$/.test(e.target.id)) setFrame({rx:$('frx').value, ry:$('fry').value, rz:$('frz').value}); });
$('frpanel').addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'frok') $('frpanel').hidden = true;
  else if (t.id === 'frrst') setFrame({rx:0, ry:0, rz:0});
  else if (t.id === 'frpick') { framePick = true; cv.classList.add('picking'); toast('Click a face in the model to square the axes to it (Esc to cancel)'); }
});
function stopFramePick() { framePick = false; cv.classList.remove('picking'); }
function framePickClick(x, y) {
  stopFramePick(); const h = pick(x, y); if (!h?.face) return toast('No face there — try Align to a face again');
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  if (Math.hypot(n.x, n.z) < 0.05) return toast('That face is flat; pick a wall or other upright face');
  let a = Math.atan2(n.x, n.z) * 180/Math.PI; a = ((a % 90) + 135) % 90 - 45;     // closest square turn, within ±45°
  setFrame({rx:frame.rx, ry:frame.ry, rz:a}); toast('Axes turned ' + (+a.toFixed(2)) + '° in plan. The view cube now squares to that face.');
}

/* ================= dimensions: lock to X, Y or Z with the keys, and show X, Y, Z legs ================= */
const AXC = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'};
const axMat = {x:new THREE.LineBasicMaterial({color:AXC.x, depthTest:false, transparent:true}), y:new THREE.LineBasicMaterial({color:AXC.y, depthTest:false, transparent:true}), z:new THREE.LineBasicMaterial({color:AXC.z, depthTest:false, transparent:true})};
function lockPt(p) { if (!axLock || !mPts.length) return p; const a = mPts[0], ax = fAxis(axLock); return a.clone().addScaledVector(ax, p.clone().sub(a).dot(ax)); }
function setAxLock(a, quiet) {
  axLock = a || null;
  document.querySelectorAll('[data-axl]').forEach(b => b.classList.toggle('on', b.dataset.axl === axLock));
  if (!quiet) toast(axLock ? 'Dimension locked to ' + axLock.toUpperCase() + (frame.rx || frame.ry || frame.rz ? ' (turned axes)' : '') + ' — press ' + axLock.toUpperCase() + ' again to unlock' : 'Axis lock off');
  if (measureMode && hoverXY) updatePreview(snapAt(...hoverXY));
}
function legsFor(mk, g, light) {
  const p = mk.pts.map(V), d = frameIFC(p[1].clone().sub(p[0])); let c = p[0].clone();
  ['x','y','z'].forEach((a, i) => {
    if (Math.abs(d[i]) < 1e-5) return;
    const nx = c.clone().addScaledVector(fAxis(a), d[i]), l = seg([c, nx], axMat[a]); g.add(l);
    if (!light) { const L = labelSprite(a.toUpperCase() + ' ' + fmtLen(d[i], true), false, AXC[a]); L.position.copy(c).lerp(nx, 0.5); g.add(L); }
    c = nx;
  });
}
$('mkpanel').addEventListener('click', e => { const b = e.target.closest('[data-axl]'); if (b) { e.stopPropagation(); setAxLock(axLock === b.dataset.axl ? null : b.dataset.axl); } });
$('mklegs').checked = showLegs;
$('mklegs').onchange = () => { showLegs = $('mklegs').checked; store.set('xyzLegs', showLegs); renderMarkups(); };

/* ================= temporary moves: move / rotate selected items on screen, report them to Claude ================= */
function parseLen(s) {
  s = String(s ?? '').trim().replace(/[′’]/g, "'").replace(/[″”]/g, '"').replace(/−/g, '-'); if (!s) return 0;
  { const v = smartLen(s); if (!isNaN(v)) return v; }   // Revit-style entry (sums, 10'-6 1/2", 1 6, 3.5m…) shared with the Transform panel
  const sign = /^-/.test(s) ? -1 : 1; s = s.replace(/^[+-]\s*/, '');
  let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*'\s*-?\s*(?:(\d+(?:\.\d+)?)?(?:\s+(\d+)\/(\d+))?\s*(?:"|in)?)?$/))) return sign*((+m[1])*12 + (+m[2] || 0) + (m[3] ? m[3]/m[4] : 0))*0.0254;
  if ((m = s.match(/^(\d+(?:\.\d+)?)?(?:\s*(\d+)\/(\d+))?\s*("|in)$/))) return sign*((+m[1] || 0) + (m[2] ? m[2]/m[3] : 0))*0.0254;
  if ((m = s.match(/^(\d*\.?\d+)\s*(mm|cm|m|ft)$/i))) return sign*(+m[1])*({mm:0.001, cm:0.01, m:1, ft:0.3048}[m[2].toLowerCase()]);
  if ((m = s.match(/^\d*\.?\d+$/))) return sign*(+s)*({mm:0.001, m:1, in:0.0254, ftin:0.3048}[units]);
  return NaN;
}
const unitHint = () => ({mm:'mm', m:'m', in:'inches', ftin:'feet'}[units]);
function setMeshMatrix(m, W) { const G = m.parent.matrixWorld; m.matrix.copy(G).invert().multiply(W).multiply(G); m.updateMatrixWorld(true); m.userData.wb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); }
function edgesOf(m) {
  const mv = moves.get(m.userData.key); if (!mv) return m.userData.edges; if (mv.edges) return mv.edges;
  const a = m.userData.edges.slice(), v = new THREE.Vector3(); for (let i = 0; i < a.length; i += 3) v.fromArray(a, i).applyMatrix4(m.matrix).toArray(a, i);
  return mv.edges = a;
}
function moveSel(t, rotDeg) {
  const keys = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view'); if (!keys.length) return toast('Select items to move');
  const piv = boxOf(keys).getCenter(new THREE.Vector3());
  const D = new THREE.Matrix4().makeTranslation(piv.x + t.x, piv.y + t.y, piv.z + t.z).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0,1,0), rotDeg*Math.PI/180)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
  for (const k of keys) {
    const m = meshByKey.get(k); let mv = moves.get(k);
    if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.rot += rotDeg; mv.edges = null; setMeshMatrix(m, mv.W);
  }
  afterMoves();
}
function resetMoves(keys) { for (const k of keys) { const m = meshByKey.get(k); if (m && moves.has(k)) { moves.delete(k); setMeshMatrix(m, new THREE.Matrix4()); } else moves.delete(k); } afterMoves(); }
function afterMoves() { applyVis(); if (lookUses('Moved')) scheduleLooks(); updateSelUI(); if (!$('mvpanel').hidden) renderMovePanel(); }
const mmS = v => (v >= 0 ? '+' : '−') + Math.abs(v*1000).toFixed(1) + ' mm';
const normDeg = a => { a = ((a % 360) + 540) % 360 - 180; return Math.abs(a) < 1e-9 ? 0 : a; };
function moveReport(k) {
  const mv = moves.get(k), {L, id} = parseKey(k); if (!mv || !L) return null;
  const c1 = mv.c0.clone().applyMatrix4(mv.W), d = c1.sub(mv.c0), l = lineOf(L, id);
  return {L, id, guid:val(l.GlobalId), name:val(l.Name) || ifcClass(L, id) + ' #' + id, cls:ifcClass(L, id), dX:+(d.x*1000).toFixed(1), dY:+(-d.z*1000).toFixed(1), dZ:+(d.y*1000).toFixed(1), rotZ:+normDeg(mv.rot).toFixed(3)};
}
function moveText(list) {
  return 'Moved on screen in the viewer (not yet in the file). Please apply these to the IFC:\n' + list.map((r, i) => (i+1) + '. ' + r.name + ' (' + r.cls + ', GUID ' + r.guid + '): ' +
    (r.rotZ ? 'rotate ' + Math.abs(r.rotZ) + '° ' + (r.rotZ > 0 ? 'counterclockwise' : 'clockwise') + ' seen from above, about its own centre, then ' : '') +
    'move its centre ΔX ' + mmS(r.dX/1000) + ', ΔY ' + mmS(r.dY/1000) + ', ΔZ ' + mmS(r.dZ/1000) + '.').join('\n') +
    '\nDirections are the file\'s own X, Y and Z (Z up).';
}
function renderMovePanel() {
  const p = $('mvpanel'), n = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view').length, turned = frame.rx || frame.ry || frame.rz;
  const list = [...moves.keys()].map(moveReport).filter(Boolean);
  p.innerHTML = '<b>Move on screen</b><span class="mute">Try out a change: only this viewer moves; the IFC file is not touched until Claude applies it.</span>' +
    '<div class="frgrid"><label>ΔX <input id="mvx" placeholder="0" value="' + esc(moveIn.x) + '"></label><label>ΔY <input id="mvy" placeholder="0" value="' + esc(moveIn.y) + '"></label><label>ΔZ <input id="mvz" placeholder="0" value="' + esc(moveIn.z) + '"></label><label>Rotate <input id="mvr" placeholder="0" value="' + esc(moveIn.r) + '">° (about Z)</label></div>' +
    '<span class="mute">Plain numbers are in ' + unitHint() + '; you can also type 450 mm, 1.2 m, 6", or 2\'-3 1/2". Along the ' + (turned ? 'turned working axes' : 'file axes') + '. Rotation turns counterclockwise seen from above, around the centre of the selection.</span>' +
    '<div class="row"><button id="mvgo" class="on"' + (n ? '' : ' disabled') + '>Move ' + n + ' selected</button><button id="mvrs"' + ([...sel].some(k => moves.has(k)) ? '' : ' disabled') + '>Reset selected</button><button id="mvra"' + (moves.size ? '' : ' disabled') + ' class="danger">Reset all</button><button id="mvx2">Close</button></div>' +
    (list.length ? '<div class="mvlist">' + list.slice(0, 40).map(r => '<div><b>' + esc(r.name) + '</b> <span class="mute">' + esc(r.cls) + ' · ΔX ' + mmS(r.dX/1000) + ' ΔY ' + mmS(r.dY/1000) + ' ΔZ ' + mmS(r.dZ/1000) + (r.rotZ ? ' · ' + r.rotZ + '°' : '') + '</span></div>').join('') + (list.length > 40 ? '<div class="mute">…and ' + (list.length - 40) + ' more</div>' : '') + '</div>' +
      '<textarea id="mvnote" rows="2" placeholder="Note for Claude (optional)"></textarea><div class="row"><button id="mvsend" class="on">Send to Claude to apply</button></div><span class="mute">Saves a comment with each item\'s GlobalId and exact move, so Claude can apply it to the file as the next version.</span>' : '');
}
$('mv').onclick = () => { const p = $('mvpanel'); p.hidden = !p.hidden; if (!p.hidden) { $('frpanel').hidden = true; renderMovePanel(); } };
$('mvpanel').addEventListener('input', e => { const k = {mvx:'x', mvy:'y', mvz:'z', mvr:'r'}[e.target.id]; if (k) moveIn[k] = e.target.value; });
$('mvpanel').addEventListener('click', async e => {
  const t = e.target;
  if (t.id === 'mvx2') $('mvpanel').hidden = true;
  else if (t.id === 'mvgo') {
    const dx = parseLen(moveIn.x), dy = parseLen(moveIn.y), dz = parseLen(moveIn.z), r = +String(moveIn.r || 0).replace('°', '').replace('−', '-');
    if ([dx, dy, dz, r].some(v => !isFinite(v))) return toast('One of the values could not be read; try 450 mm or 2\'-3"');
    if (!dx && !dy && !dz && !r) return toast('Type a distance or an angle first');
    moveSel(fAxis('x').multiplyScalar(dx).add(fAxis('y').multiplyScalar(dy)).add(fAxis('z').multiplyScalar(dz)), r);
  }
  else if (t.id === 'mvrs') resetMoves([...sel]);
  else if (t.id === 'mvra') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } resetMoves([...moves.keys()]); }
  else if (t.id === 'mvsend') {
    if (!ensureDb()) return;
    const by = new Map(); for (const k of moves.keys()) { const r = moveReport(k); if (!r || !r.L.doc.id || (!r.dX && !r.dY && !r.dZ && !r.rotZ)) continue; (by.get(r.L) || by.set(r.L, []).get(r.L)).push(r); }
    if (!by.size) return toast('Nothing has moved in a library model');
    const note = $('mvnote').value.trim(); t.disabled = true;
    try {
      let n = comments.reduce((m, c) => Math.max(m, c.n || 0), 0), made = 0;
      for (const [L, list] of by) {
        const rows = list.slice(0, 500);
        await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver.fileName || '', n:++n,
          text:(note ? note + '\n\n' : '') + moveText(rows), status:'open', images:[], elements:rows.map(r => ({id:r.id, guid:r.guid, name:r.name, cls:r.cls})), elementCount:list.length,
          moves:rows.map(r => ({guid:r.guid, name:r.name, cls:r.cls, dX:r.dX, dY:r.dY, dZ:r.dZ, rotZ:r.rotZ, units:'mm, degrees about Z'})),
          camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, markups:markupData(), createdAt:nowISO()});
        made++;
      }
      toast(made > 1 ? made + ' comments saved for Claude' : 'Comment saved — Claude will apply it to the file'); tab('cmts'); renderMovePanel();
    } catch (err) { t.disabled = false; toast('Could not save: ' + err.message); }
  }
});

/* ================= colours: material colour edits + smart appearance profiles =================
   looks/<id>: {kind:'materials', project, by:{'Material:<name>'|'Type:<name>'|'Class:<name>': {color:'#rrggbb', opacity}}, updatedAt}
               {kind:'profile', name, project, auto, colorBy, rest:'keep'|'grey'|'hide', rules:[{f, op, v, color, opacity}], createdAt, updatedAt}
   Only the viewer's colours change; the IFC files are never written. */
const SPECIAL = ['Comment status', 'Moved', 'Set'];
const PRESETS = [
  {id:'p:class', name:'Colour by class', colorBy:'Class'}, {id:'p:storey', name:'Colour by storey', colorBy:'Storey'},
  {id:'p:material', name:'Colour by material', colorBy:'Material'}, {id:'p:type', name:'Colour by type', colorBy:'Type'},
  {id:'p:cmt', name:'Comment status (open red, to review amber)', rest:'grey', rules:[{f:'Comment status', op:'=', v:'open', color:'#e11d48', opacity:1}, {f:'Comment status', op:'=', v:'review', color:'#f5a524', opacity:1}]},
  {id:'p:moved', name:'Items moved on screen', rest:'grey', rules:[{f:'Moved', op:'=', v:'yes', color:'#f97316', opacity:1}]},
  {id:'p:sets', name:'Colour by sets', colorBy:'Set', rest:'grey'}];
const projOf = () => active?.doc.project || UNSORTED;
const matDocId = p => 'mat-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);
const profiles = () => lookDocs.filter(d => d.kind === 'profile');
function currentProfile() { if (lkDraft && lkDraft.id === lookSel) return lkDraft; return PRESETS.find(p => p.id === lookSel) || profiles().find(p => p.id === lookSel) || null; }
function matEdits() { if (!matOn) return null; const p = projOf(); return matLocal?.project === p ? matLocal.by : (lookDocs.find(d => d.id === matDocId(p))?.by || null); }
const lookUses = f => { const p = currentProfile(); return !!p && (p.colorBy === f || (p.rules || []).some(r => r.f === f)); };
let lookTimer = 0;
function scheduleLooks() { clearTimeout(lookTimer); lookTimer = setTimeout(computeLooks, 30); }
const PAL0 = ['#4e79a7','#f28e2b','#59a14f','#e15759','#76b7b2','#edc948','#b07aa1','#ff9da7','#9c755f','#2f6fbf','#8cd17d','#d4a6c8','#86bcb6','#f1ce63','#a0cbe8','#ffbe7d','#499894','#d37295','#bab0ac','#6b4c9a'];
const PAL = i => { if (i < PAL0.length) return PAL0[i]; const c = new THREE.Color().setHSL(((i*137.508) % 360)/360, 0.55, i % 2 ? 0.45 : 0.6); return '#' + c.getHexString(); };
function commentStatusMap() {
  const out = new Map(), rank = {open:3, review:2, closed:1};
  for (const c of comments) { const s = statusOf(c); for (const k of keysForComment(c)) if ((rank[s] || 0) > (rank[out.get(k)] || 0)) out.set(k, s); }
  return out;
}
function computeLooks() {
  lookMap.clear(); lookHide.clear(); legend = null;
  const prof = currentProfile(), me = matEdits(), hasMe = me && Object.keys(me).length;
  const ovm = ovKeyMap();
  if (views.length && (prof || hasMe || ovm.size)) {
    const cst = lookUses('Comment status') ? commentStatusMap() : null;
    const smem = lookUses('Set') ? setMembership() : null;
    const getV = (e, k, f) => f === 'Comment status' ? (cst?.get(k) || 'none') : f === 'Moved' ? (moves.has(k) ? 'yes' : 'no') : f === 'Set' ? (smem?.first.get(k) || '') : fieldVal(e, f);
    const ok = (e, k, r) => { if (!r.f || !(r.op === 'exists' || r.op === 'missing' || String(r.v ?? '') !== '')) return false; if (r.f === 'Set') { const inS = n => !!smem?.by.get(String(n).toLowerCase())?.has(k), any = !!smem?.first.get(k); return r.op === 'exists' ? any : r.op === 'missing' ? !any : r.op === '≠' || r.op === 'not contains' ? !inS(r.v) : r.op === 'contains' ? [...(smem?.by || [])].some(([n, s]) => n.includes(String(r.v).toLowerCase()) && s.has(k)) : inS(r.v); } return SPECIAL.includes(r.f) ? test({props:{[r.f]:getV(e, k, r.f)}}, r) : test(e, r); };
    const items = [];
    for (const L of views) if (L.role === 'view') { const idx = buildIndex(L); for (const [id, m] of L.meshes) items.push([m.userData.key, idx.get(id) || {props:{}}, m]); }
    let pal = null; const ruleHits = new Map(), rules = (prof?.rules || []).filter(ru => ru.on !== false);
    if (prof?.colorBy) {
      const cnt = new Map(), keys = new Map();
      for (const [k, e] of items) { const v = getV(e, k, prof.colorBy); if (v === '' || v == null) continue; const s = String(v); cnt.set(s, (cnt.get(s) || 0) + 1); (keys.get(s) || keys.set(s, []).get(s)).push(k); }
      const vals = [...cnt.keys()].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));
      pal = new Map(vals.map((v, i) => [v, PAL(i)]));
      legend = {field:prof.colorBy, rows:vals.map(v => ({v, c:pal.get(v), n:cnt.get(v), keys:keys.get(v)}))};
    }
    for (const [k, e, m] of items) {
      let r = null;
      if (hasMe) r = (e.Material && me['Material:' + e.Material]) || (e.Type && me['Type:' + e.Type]) || me['Class:' + m.userData.cls] || null;
      if (r) r = {c:r.color, o:r.opacity ?? 1};
      if (prof) {
        let hit = false;
        if (pal) { const v = getV(e, k, prof.colorBy); if (v !== '' && v != null) { r = {c:pal.get(String(v)), o:1}; hit = true; } }
        let rw = -1; rules.forEach((ru, ri) => { if (ok(e, k, ru)) { r = {c:ru.color || '#ff2e7e', o:ru.opacity ?? 1}; hit = true; rw = ri; } });
        if (rw >= 0) (ruleHits.get(rw) || ruleHits.set(rw, []).get(rw)).push(k);
        if (!hit && prof.rest === 'grey') r = {c:'#b4bec3', o:0.25}; else if (!hit && prof.rest === 'hide') r = {o:0};
      }
      const ov = ovm.get(k); if (ov) r = {c:ov.c || r?.c || null, o:ov.o ?? r?.o ?? 1};
      if (r) { if (r.o <= 0.001) lookHide.add(k); else lookMap.set(k, r); }
    }
    if (ruleHits.size) { const rr = [...ruleHits].sort((a, b) => a[0] - b[0]).map(([ri, ks]) => ({v:ruleText(rules[ri]), c:rules[ri].color || '#ff2e7e', n:ks.length, keys:ks}));
      legend = legend ? {field:legend.field + ' + rules', rows:[...rr, ...legend.rows]} : {field:'Rules', rows:rr}; }
  }
  applyVis(); paint(); if (!$('p-look').hidden) renderLooks(true);
}
function lookMat(k) {
  const r = lookMap.get(k); if (!r) return null; const id = r.c + '|' + r.o;
  let m = lookMatCache.get(id);
  if (!m) { m = mat({...(r.c ? {color:new THREE.Color(r.c)} : {vertexColors:true}), ...(r.o < 0.999 ? {transparent:true, opacity:r.o, depthWrite:false, ...SP} : {}), ...PO}); lookMatCache.set(id, m); }
  return m;
}
function fileColour(m) { const c = m.geometry.attributes.color; return c ? '#' + new THREE.Color().setRGB(c.getX(0), c.getY(0), c.getZ(0)).getHexString() : '#cccccc'; }
function profileOptions() {
  const by = {}; for (const p of profiles()) (by[p.project || UNSORTED] ||= []).push(p);
  if (lkDraft && !lkDraft.saved) (by[lkDraft.project] ||= []).push(lkDraft);
  return '<option value="">None (file colours)</option><optgroup label="Smart presets">' + PRESETS.map(p => '<option value="' + p.id + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</optgroup>' +
    Object.keys(by).sort().map(pr => '<optgroup label="' + esc(pr) + '">' + by[pr].map(p => '<option value="' + esc(p.id) + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name || 'Untitled') + (p.auto ? ' · auto' : '') + '</option>').join('') + '</optgroup>').join('');
}
function renderLooks(keepFocus) {
  const p = $('p-look'); if (p.hidden) return;
  if (keepFocus && p.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const lg = $('lklegend'); if (lg) lg.innerHTML = legendHtml(); return; }
  if (!views.length) { p.innerHTML = '<p class="mute">Open a model to colour it by profile or edit its material colours.</p>'; return; }
  const unindexed = views.filter(L => L.role === 'view' && !L.idx);
  if (unindexed.length) { p.innerHTML = '<p class="mute">Reading materials and properties…</p>'; setTimeout(() => { unindexed.forEach(buildIndex); renderLooks(); }, 20); return; }
  const cur = currentProfile(), custom = cur && !cur.id.startsWith('p:');
  let h = '<h3>Appearance profile</h3><div class="row"><select id="lksel" style="flex:1 1 180px">' + profileOptions() + '</select>' + (custom ? '<button id="lkedit">Edit</button>' : '') + '<button id="lknew">＋ New</button></div>' +
    '<p class="mute" style="margin:4px 0">Profiles only recolour this viewer; the IFC files are not changed. A profile marked auto opens with its project\'s models.</p><div id="lklegend">' + legendHtml() + '</div>';
  if (lkDraft) h += draftHtml();
  h += materialHtml();
  p.innerHTML = h;
}
function legendHtml() {
  if (!legend) return '';
  const rows = legend.rows;
  return '<div class="mute" style="font-weight:600;margin:6px 0 2px">' + esc(legend.field) + ' · ' + rows.length + ' value' + (rows.length === 1 ? '' : 's') + ' (click to select)</div>' +
    rows.slice(0, 60).map((r, i) => '<button class="lgrow" data-lg="' + i + '"><i style="background:' + r.c + '"></i><span>' + esc(r.v) + '</span><span class="mute">' + r.n + '</span></button>').join('') + (rows.length > 60 ? '<p class="mute">…and ' + (rows.length - 60) + ' more</p>' : '');
}
function draftHtml() {
  const d = lkDraft, fields = [...fieldList(), ...SPECIAL], ops = ['=','≠','contains','not contains','starts with','>','<','≥','≤','exists','missing'];
  return '<div class="lked"><h3>' + (d.saved ? 'Edit profile' : 'New profile') + '</h3><datalist id="lksetn">' + projSets().map(s => '<option value="' + esc(s.name) + '">').join('') + '</datalist><datalist id="lkf">' + fields.map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>' +
    '<input data-d="name" value="' + esc(d.name) + '" placeholder="Profile name, e.g. Fire ratings">' +
    '<label class="chk"><input type="checkbox" data-d="auto"' + (d.auto ? ' checked' : '') + '> Apply automatically when ' + esc(d.project) + ' models open</label>' +
    '<label>Colour every value of ' + fieldSel('data-d="colorBy"', d.colorBy || '', true) + '</label>' +
    '<div class="mute" style="margin-top:4px">Rules (later rules win; opacity 0 hides):</div>' +
    d.rules.map((r, i) => '<div class="lkrule" data-r="' + i + '">' + fieldSel('data-rk="f"', r.f) + '<select data-rk="op">' + ops.map(o => '<option' + (o === r.op ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>' + valCtl(r, i) + '<input type="color" data-rk="color" value="' + esc(r.color || '#ff2e7e') + '" aria-label="Colour"><input type="range" min="0" max="100" data-rk="opacity" value="' + Math.round((r.opacity ?? 1)*100) + '" title="Opacity" aria-label="Opacity"><button class="ic" data-rrm aria-label="Remove rule">✕</button></div>').join('') +
    '<div class="row"><button id="lkradd">＋ Rule</button><label class="mute" style="display:flex;gap:6px;align-items:center">Everything else <select data-d="rest" style="width:auto"><option value="keep"' + (d.rest === 'keep' ? ' selected' : '') + '>as is</option><option value="grey"' + (d.rest === 'grey' ? ' selected' : '') + '>faded grey</option><option value="hide"' + (d.rest === 'hide' ? ' selected' : '') + '>hidden</option></select></label></div>' +
    '<div class="row"><button id="lksave" class="on">Save profile</button>' + (d.saved ? '<button id="lkdel" class="danger">Delete</button>' : '') + '<button id="lkcancel">Cancel</button></div><span class="mute">Pick Set to colour by your saved sets. Comment status (open, review, closed, none) and Moved (yes, no) also work.</span></div>';
}
function materialHtml() {
  const by = matBy, me = matEdits() || {}, groups = new Map();
  for (const L of views) if (L.role === 'view') for (const [id, m] of L.meshes) {
    const e = L.idx?.get(id); const v = by === 'Class' ? m.userData.cls : e?.[by]; if (!v) continue;
    const g = groups.get(v) || groups.set(v, {n:0, m}).get(v); g.n++;
  }
  const rows = [...groups].sort((a, b) => b[1].n - a[1].n).slice(0, 200);
  return '<details class="mtdet"' + (store.get('mtOpen', false) ? ' open' : '') + '><summary><b>Base colours by material, type or class</b></summary><p class="mute" style="margin:4px 0">Changes the starting colour of everything with that material (or type, or class). Each row: its colour swatch, its name, how many items, and a bar for opacity (drag left to make them see-through). Profiles and per-item overrides above paint on top of these.</p><div class="row"><label class="chk"><input type="checkbox" id="mton"' + (matOn ? ' checked' : '') + '> Use edited colours</label><div class="seg2">' + ['Material','Type','Class'].map(b => '<button data-mby="' + b + '"' + (b === by ? ' class="on"' : '') + '>' + (b === 'Class' ? 'Classes' : b + 's') + '</button>').join('') + '</div></div>' +
    (rows.length ? rows.map(([v, g]) => { const ed = me[by + ':' + v]; return '<div class="mtrow' + (ed ? ' ed' : '') + '" data-mk="' + esc(by + ':' + v) + '"><input type="color" value="' + esc(ed?.color || fileColour(g.m)) + '" aria-label="Colour of ' + esc(v) + '"><span title="' + esc(v) + '">' + esc(v) + '</span><span class="mute">' + g.n + '</span><input type="range" min="0" max="100" value="' + Math.round((ed?.opacity ?? 1)*100) + '" title="Opacity: drag left to make them see-through (0 hides)" aria-label="Opacity"><button class="ic" data-mtrm title="Back to the file colour"' + (ed ? '' : ' disabled') + '>↺</button></div>'; }).join('')
      : '<p class="mute">' + (by === 'Material' ? 'No IFC materials in these models — try Types or Classes.' : 'Nothing to list.') + '</p>') +
    '<p class="mute" style="margin:4px 0">Saved for the ' + esc(projOf()) + ' project in the library, for everyone who opens it. Profiles above draw on top of these colours.</p></details>';
}
function setLook(id, remember = true) {
  lookSel = id || ''; if (remember) { lookChosen = true; store.set('look.' + projOf(), lookSel); }
  if (lkDraft && lkDraft.id !== lookSel) lkDraft = null;
  scheduleLooks(); renderLooks();
}
$('p-look').addEventListener('change', e => {
  const t = e.target, row = t.closest('.mtrow'), rr = t.closest('.lkrule');
  if (t.id === 'lksel') return setLook(t.value);
  if (t.id === 'mton') { matOn = t.checked; store.set('matOn', matOn); return scheduleLooks(); }
  if (row) return saveMatEdits();
  if (lkDraft && (t.dataset.d || rr)) { readDraft(); if (t.dataset.rk === 'op' || t.dataset.rk === 'f' || t.dataset.d === 'colorBy') renderLooks(); }
});
$('p-look').addEventListener('input', e => {
  const t = e.target, row = t.closest('.mtrow');
  if (row) { if (!matOn) { matOn = true; store.set('matOn', true); const cb = $('mton'); if (cb) cb.checked = true; } const me = {...(matEdits() || {})}, [c, r] = [row.querySelector('input[type=color]').value, +row.querySelector('input[type=range]').value/100]; me[row.dataset.mk] = {color:c, opacity:r}; matLocal = {project:projOf(), by:me}; row.classList.add('ed'); return scheduleLooks(); }
  if (lkDraft && (t.dataset.rk === 'color' || t.dataset.rk === 'opacity' || t.dataset.d === 'name')) readDraft();
});
function readDraft() {
  const p = $('p-look'), d = lkDraft; if (!d) return;
  p.querySelectorAll('[data-d]').forEach(el => { d[el.dataset.d] = el.type === 'checkbox' ? el.checked : el.value; });
  p.querySelectorAll('.lkrule').forEach(row => { const r = d.rules[+row.dataset.r]; if (!r) return; row.querySelectorAll('[data-rk]').forEach(el => { r[el.dataset.rk] = el.dataset.rk === 'opacity' ? +el.value/100 : el.value; }); });
  lookSel = d.id; scheduleLooks();
}
let matSaveT = 0;
function saveMatEdits() {
  clearTimeout(matSaveT); matSaveT = setTimeout(async () => {
    if (!matLocal || !ensureDb()) return;
    const {project, by} = matLocal;
    try { await db.doc('looks/' + matDocId(project)).set({kind:'materials', project, by, updatedAt:nowISO()}); } catch (err) { toast('Could not save colours: ' + err.message); }
  }, 400);
}
$('p-look').addEventListener('click', async e => {
  const t = e.target, lg = t.closest('[data-lg]'), mrow = t.closest('.mtrow'), rr = t.closest('.lkrule');
  if (lg && legend) { const r = legend.rows[+lg.dataset.lg]; if (r) { setSel(r.keys, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel(); } return; }
  if (t.dataset.mby) { matBy = t.dataset.mby; store.set('matBy', matBy); return renderLooks(); }
  if (mrow && t.closest('[data-mtrm]')) { const me = {...(matEdits() || {})}; delete me[mrow.dataset.mk]; matLocal = {project:projOf(), by:me}; saveMatEdits(); scheduleLooks(); return renderLooks(); }
  if (t.id === 'lknew') { lkDraft = {id:uid('lk-'), name:'', project:projOf(), auto:false, colorBy:'', rest:'keep', rules:[{f:'', op:'=', v:'', color:'#ff2e7e', opacity:1}], saved:false}; lookSel = lkDraft.id; return renderLooks(); }
  if (t.id === 'lkedit') { const c = currentProfile(); if (c) { lkDraft = JSON.parse(JSON.stringify({rest:'keep', rules:[], ...c, saved:true})); } return renderLooks(); }
  if (!lkDraft) return;
  if (t.id === 'lkradd') { readDraft(); lkDraft.rules.push({f:'', op:'=', v:'', color:PAL(lkDraft.rules.length), opacity:1}); return renderLooks(); }
  if (rr && t.closest('[data-rrm]')) { readDraft(); lkDraft.rules.splice(+rr.dataset.r, 1); scheduleLooks(); return renderLooks(); }
  if (t.id === 'lkcancel') { const was = lkDraft; lkDraft = null; if (!was.saved) lookSel = store.get('look.' + projOf(), ''); scheduleLooks(); return renderLooks(); }
  if (t.id === 'lksave') {
    readDraft(); if (!ensureDb()) return; const d = lkDraft;
    if (!d.name.trim()) { $('p-look').querySelector('[data-d=name]')?.focus(); return toast('Name the profile first'); }
    const data = {kind:'profile', name:d.name.trim(), project:d.project, auto:!!d.auto, colorBy:(d.colorBy || '').trim(), rest:d.rest || 'keep', rules:d.rules.filter(r => r.f).map(r => ({f:r.f, op:r.op, v:r.v ?? '', color:r.color, opacity:+r.opacity})), updatedAt:nowISO()};
    try { await db.doc('looks/' + d.id).set({...data, createdAt:d.createdAt || nowISO()}); lkDraft = null; setLook(d.id); toast('Profile saved'); } catch (err) { toast('Could not save: ' + err.message); }
  }
  if (t.id === 'lkdel') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } try { await db.doc('looks/' + lkDraft.id).delete(); lkDraft = null; setLook(''); toast('Profile deleted'); } catch (err) { toast(err.message); } }
});
function onLooksLoaded() {
  if (!lookChosen && views.length) { const a = profiles().find(p => p.auto && p.project === projOf()); if (a && lookSel !== a.id) { lookSel = a.id; } }
  scheduleLooks(); if (!$('p-look').hidden) renderLooks(true);
}
/* recolour when comments change, if the profile depends on them */
{ const rc = renderComments; renderComments = function (...a) { const r = rc.apply(this, a); if (lookUses('Comment status')) scheduleLooks(); return r; }; }

/* ================= hooks into scene changes and saved views ================= */
let lastLookProj = null, lastFrameDoc = null, viewExtrasPending = null;
function upgradesAfterScene() {
  for (const k of [...moves.keys()]) if (!meshByKey.has(k)) moves.delete(k);
  const p = projOf();
  if (p !== lastLookProj) { lastLookProj = p; const s = store.get('look.' + p, null); lookChosen = s != null; lookSel = s ?? (profiles().find(x => x.auto && x.project === p)?.id || ''); lkDraft = null; matLocal = null; }
  const did = active?.doc.id || null;
  if (viewExtrasPending && viewExtrasPending !== currentView) viewExtrasPending = null;
  if (did !== lastFrameDoc && !viewExtrasPending) { lastFrameDoc = did; setFrame(did ? store.get('frame.' + did, {rx:0, ry:0, rz:0}) : {rx:0, ry:0, rz:0}, false); }
  if (!views.length) { $('frtag').hidden = true; $('frpanel').hidden = true; $('mvpanel').hidden = true; }
  scheduleLooks(); updateSelUI();
}
function viewExtras() { return {proj:projMode, ortho, frame:{...frame}, look:(lookSel.startsWith('p:') || profiles().some(p => p.id === lookSel)) ? lookSel : ''}; }
function applyViewExtras(v) {
  if (v.proj) { projMode = v.proj; store.set('proj', projMode); $('proj').value = projMode; }
  if (v.ortho != null) setOrtho(v.ortho); else if (v.proj) setOrtho(v.proj === 'ortho');
  viewExtrasPending = null; lastFrameDoc = active?.doc.id || null;
  setFrame(v.frame || (lastFrameDoc ? store.get('frame.' + lastFrameDoc, {rx:0, ry:0, rz:0}) : {rx:0, ry:0, rz:0}), false);
  if (v.look != null) { lookSel = v.look; lookChosen = true; lkDraft = null; scheduleLooks(); }
}
{ const cvw = captureView; captureView = () => ({...cvw(), ...viewExtras()}); }

