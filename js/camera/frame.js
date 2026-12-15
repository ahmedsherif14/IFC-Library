'use strict';
/* camera/frame.js: working frame: turned X, Y, Z axes for views and sections */

let setFrame = setFrame_0;

let renderFramePanel = renderFramePanel_0;

/* ================= working frame: rotate the X, Y, Z axes used by the view cube, views, sections,
   dimension axes and moves. View only: never written to the IFC. Angles are about the file's own axes. ================= */
const IFC2W = (x, y, z) => new THREE.Vector3(x, z, -y);

            // file axes (Z up) to viewer world (Y up)
const fAxis = a => (a === 'x' ? IFC2W(1,0,0) : a === 'y' ? IFC2W(0,1,0) : IFC2W(0,0,1)).applyQuaternion(FQ);

const toFrame = w => w.clone().applyQuaternion(FQi);

                 // world vector to frame, still Y up
const frameIFC = w => { const v = toFrame(w); return [v.x, -v.z, v.y]; };

   // world vector to frame X, Y, Z (Z up)
function setFrame_0(f, save = true) {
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

function renderFramePanel_0() {
  const p = $('frpanel');
  p.innerHTML = '<b>Working axes</b><span class="mute">Turns the X, Y and Z used by the view cube, Front/Side sections, dimension axes and moves. Only this viewer changes; the IFC file is not touched.</span>' +
    '<div class="frgrid"><label>Turn about Z (plan) <input type="number" step="any" id="frz" value="' + frame.rz + '">°</label><label>Tilt about X <input type="number" step="any" id="frx" value="' + frame.rx + '">°</label><label>Tilt about Y <input type="number" step="any" id="fry" value="' + frame.ry + '">°</label></div>' +
    '<div class="row"><button id="frpick" title="Click a wall or face: the axes turn in plan so that face is square to Front, Back, Left or Right">Align to a face</button><button id="frrst">Reset</button><button id="frok" class="on">Done</button></div>' +
    '<span class="mute">Saved with this model on this device, and with saved views.</span>';
}

function wire_camera_frame() {
  $('frbtn').onclick = () => { const p = $('frpanel'); p.hidden = !p.hidden; if (!p.hidden) { $('mvpanel').hidden = true; renderFramePanel(); } };
  $('frpanel').addEventListener('change', e => { if (/^fr[xyz]$/.test(e.target.id)) setFrame({rx:$('frx').value, ry:$('fry').value, rz:$('frz').value}); });
  $('frpanel').addEventListener('click', e => {
    const t = e.target;
    if (t.id === 'frok') $('frpanel').hidden = true;
    else if (t.id === 'frrst') setFrame({rx:0, ry:0, rz:0});
    else if (t.id === 'frpick') { framePick = true; cv.classList.add('picking'); toast('Click a face in the model to square the axes to it (Esc to cancel)'); }
  });
}

function stopFramePick() { framePick = false; cv.classList.remove('picking'); }

function framePickClick(x, y) {
  stopFramePick(); const h = pick(x, y); if (!h?.face) return toast('No face there — try Align to a face again');
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  if (Math.hypot(n.x, n.z) < 0.05) return toast('That face is flat; pick a wall or other upright face');
  let a = Math.atan2(n.x, n.z) * 180/Math.PI; a = ((a % 90) + 135) % 90 - 45;     // closest square turn, within ±45°
  setFrame({rx:frame.rx, ry:frame.ry, rz:a}); toast('Axes turned ' + (+a.toFixed(2)) + '° in plan. The view cube now squares to that face.');
}

function renderFramePanel_1() { const f = renderFramePanel_0; f(); const r = $('frpanel').querySelector('.row'); if (!r) return;
  r.insertAdjacentHTML('beforebegin', '<div class="row lprow"><span class="mute">Pick two lines:</span><select id="lp1"><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select><span class="mute">then</span><select id="lp2"><option value="y">Y</option><option value="z">Z</option><option value="x">X</option></select><button id="lppick" title="Click an edge for the first axis, then an edge for the second; the third follows">Pick 2 lines</button></div>'); }

function wire_camera_frame_2() {
  renderFramePanel = renderFramePanel_1;
}

/* ================= working axes: numbered steps and what is set now ================= */
function renderFramePanel_2() { const f = renderFramePanel_1;
  f(); const p = $('frpanel'); if (!p || p.querySelector('.frsteps')) return;
  const grid = p.querySelector('.frgrid'), lp = p.querySelector('.lprow'), pick = $('frpick'), row = [...p.querySelectorAll('.row')].find(r => !r.classList.contains('lprow'));
  if (!grid || !pick || !row) return;
  const n = v => +(+v || 0).toFixed(2), zero = !n(frame.rx) && !n(frame.ry) && !n(frame.rz);
  const st = document.createElement('div'); st.className = 'frstate';
  st.innerHTML = zero ? '<b>Now:</b> the file\'s own X, Y and Z' : '<b>Now:</b> turned ' + n(frame.rz) + '° in plan' + (n(frame.rx) || n(frame.ry) ? ', tilted ' + n(frame.rx) + '° about X and ' + n(frame.ry) + '° about Y' : '');
  const ol = document.createElement('ol'); ol.className = 'frsteps';
  const li = (no, title, hint) => { const l = document.createElement('li'); l.innerHTML = '<div class="frsh"><span class="frno">' + no + '</span><b>' + title + '</b></div><span class="mute">' + hint + '</span>'; ol.appendChild(l); return l; };
  const s1 = li(1, 'Square to a face', 'Click a wall or other upright face. The axes turn in plan so it faces Front.');
  const w1 = document.createElement('div'); w1.className = 'row'; w1.appendChild(pick); s1.appendChild(w1);
  const s2 = li(2, 'Or pick two lines', 'For sloped or skewed parts: choose which axes, then click an edge for each.');
  if (lp) { lp.querySelector('.mute')?.remove(); s2.appendChild(lp); }
  const s3 = li(3, 'Or type the angles', 'Exact turns in degrees. Press Enter or leave the box to apply.');
  s3.appendChild(grid);
  const intro = p.querySelector('.mute'); (intro || p.firstChild).after(st); st.after(ol);
  row.classList.add('frfoot');
}

function wire_camera_frame_3() {
  renderFramePanel = renderFramePanel_2;
  if (!$('frpanel').hidden) renderFramePanel();
}

function setFrame_1(f, save = true) { const f0 = setFrame_0;
  const nf = {rx:+f?.rx || 0, ry:+f?.ry || 0, rz:+f?.rz || 0};
  projFrame = nf;
  if (save && axSys === 'global' && axUserT()) { axSys = 'project'; store.set('axSys', axSys); toast('Switched to Project axes'); }
  if (axSys === 'global') { f0(F0, false); if (save && active?.doc.id) store.set('frame.' + active.doc.id, nf); }
  else f0(nf, save);
  axUI();
}

function wire_camera_frame_4() {
  setFrame = setFrame_1;
}

/* the Project axes panel: the switch, clearer steps, tidy angle boxes, and the project origin */
function renderFramePanel_3(...a) { const f = renderFramePanel_2;
  f(...a); const p = $('frpanel'); if (!p || p.dataset.r24 === '1' && p.querySelector('.axsw')) { /* fresh render each time */ }
  const t = p.querySelector(':scope > b'); if (t) t.textContent = 'Project axes';
  const intro = p.querySelector(':scope > span.mute'); if (intro) intro.textContent = 'The global (file) axes never change. Project axes can be turned and given their own origin.';
  intro?.insertAdjacentHTML('afterend', '<div class="axsw"><span>Workspace follows</span>' + axSeg('panel') + '</div>');
  const st = p.querySelector('.frstate'); if (st) { const z = !projFrame.rx && !projFrame.ry && !projFrame.rz; st.innerHTML = '<b>Project axes:</b> ' + (z ? 'same directions as the global axes' : 'turned ' + projFrame.rz + '° in plan' + (projFrame.rx || projFrame.ry ? ', tilted ' + projFrame.rx + '° about X and ' + projFrame.ry + '° about Y' : '')) + (orgOf() ? ' · own origin' : ''); }
  const li = p.querySelectorAll('.frsteps > li');
  if (li[0]) { li[0].querySelector('.frsh b').textContent = 'Square to a wall'; li[0].querySelector(':scope > .mute').textContent = 'Click an upright face such as a wall. The plan axes turn about Z so X runs along it. One face is enough for plan; for a sloped system use 2 or 3.'; }
  if (li[1]) li[1].querySelector(':scope > .mute').textContent = 'For sloped or skewed parts: pick which axis each edge gives, then click the two edges.';
  if (li[2]) { li[2].querySelector('.frsh b').textContent = 'Or type the angles'; li[2].querySelector(':scope > .mute').textContent = 'Degrees. Press Enter to apply.';
    const g = li[2].querySelector('.frgrid'); if (g) { g.classList.add('frang');
      for (const [id, l] of [['frz', 'About Z (plan)'], ['frx', 'Tilt about X'], ['fry', 'Tilt about Y']]) { const i = $(id); if (!i) continue; i.value = projFrame[{frz:'rz', frx:'rx', fry:'ry'}[id]]; const lab = i.closest('label'); lab.innerHTML = ''; lab.append(Object.assign(document.createElement('span'), {textContent:l})); const w = document.createElement('span'); w.className = 'frin'; w.append(i, Object.assign(document.createElement('i'), {textContent:'°'})); lab.append(w); } } }
  const ol = p.querySelector('.frsteps'), o = orgOf();
  ol?.insertAdjacentHTML('beforeend', '<li><div class="frsh"><span class="frno">4</span><b>Project origin</b></div><span class="mute">' + (o ? 'At file X ' + fmtLen(o[0], true) + ', Y ' + fmtLen(o[1], true) + ', Z ' + fmtLen(o[2], true) + '. Points and elevations measure from here.' : 'Points and elevations measure from the file’s own origin. Pick a point to give the project its own.') + '</span><div class="row"><button id="orgpick">' + (o ? 'Move the origin' : 'Pick the origin') + '</button>' + (o ? '<button id="orgrst">Back to the file origin</button>' : '') + '</div></li>');
  p.querySelectorAll(':scope > span.mute').forEach((s, i) => { if (i > 0) s.remove(); });
  $('frok') && ($('frok').title = 'Saved with this model on this device, and with saved views');
  axUI();
}

function wire_camera_frame_5() {
  renderFramePanel = renderFramePanel_3;
}

/* ================= Project axes: no face tool, angles side by side ================= */
function renderFramePanel_4(...a) { const f = renderFramePanel_3;
  f(...a); const p = $('frpanel'), li = p.querySelectorAll('.frsteps > li');
  if (li[0] && li[0].querySelector('#frpick, [data-frpick], button')?.textContent.match(/face|wall/i)) li[0].remove();
  p.querySelectorAll('.frsteps > li .frno').forEach((n, i) => n.textContent = i + 1);
}

function wire_camera_frame_6() {
  renderFramePanel = renderFramePanel_4;
}
