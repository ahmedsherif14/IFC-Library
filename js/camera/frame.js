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

/* ================= Project axes window (Round 33): one Direction option with a method picker, a small
   illustration per method, Reset inside each section, the project origin kept separate. Built fresh each time. ================= */
const AXFIG = {
  lines:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M20 50l40-14 40 14-40 12z" fill="none" stroke="currentColor" stroke-opacity=".35"/><path d="M20 50V18l40-14v32M60 4l40 14v32" fill="none" stroke="currentColor" stroke-opacity=".35"/><path d="M20 50l40-14" stroke="#e5484d" stroke-width="3"/><path d="M60 36V4" stroke="#2563eb" stroke-width="3"/><path d="M60 36l40 14" stroke="#2f9e44" stroke-width="2" stroke-dasharray="4 3"/><text x="30" y="40" fill="#e5484d" font-size="10" font-weight="700">1</text><text x="64" y="18" fill="#2563eb" font-size="10" font-weight="700">2</text><text x="88" y="40" fill="#2f9e44" font-size="9">auto</text></svg>',
  angles:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M30 54H110M30 54V4" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/><path d="M30 54l72-30" stroke="#e5484d" stroke-width="3"/><path d="M30 54l-18-44" stroke="#2f9e44" stroke-width="3"/><path d="M70 54a40 40 0 0 0-3-16" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="74" y="50" fill="currentColor" font-size="10">Z°</text><text x="104" y="24" fill="#e5484d" font-size="10" font-weight="700">X</text><text x="6" y="12" fill="#2f9e44" font-size="10" font-weight="700">Y</text></svg>',
  origin:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M8 58h18M8 58V40" stroke="currentColor" stroke-opacity=".45" stroke-width="2"/><text x="10" y="36" fill="currentColor" fill-opacity=".6" font-size="8">file</text><path d="M26 58C50 50 60 40 70 32" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/><circle cx="72" cy="30" r="3" fill="#ff2e7e"/><path d="M72 30h30" stroke="#e5484d" stroke-width="3"/><path d="M72 30V4" stroke="#2f9e44" stroke-width="3"/><text x="78" y="46" fill="#ff2e7e" font-size="9" font-weight="700">project</text></svg>'};

function renderFramePanel_4() {
  const p = $('frpanel'); if (!p) return;
  const pf = projFrame || F0, turned = !!(pf.rx || pf.ry || pf.rz), o = orgOf(), m = store.get('axMeth', 'lines') === 'angles' ? 'angles' : 'lines';
  const ang = [['frz', 'rz', 'About Z (plan)'], ['frx', 'rx', 'Tilt about X'], ['fry', 'ry', 'Tilt about Y']];
  const dir = turned ? 'Turned ' + [pf.rz ? 'Z ' + pf.rz + '°' : '', pf.rx ? 'X ' + pf.rx + '°' : '', pf.ry ? 'Y ' + pf.ry + '°' : ''].filter(Boolean).join(' · ') : 'Same as global';
  const body = m === 'lines'
    ? '<span class="mute">Click an edge for the first axis, then one for the second. The third axis follows.</span><div class="row lprow"><select id="lp1" aria-label="First edge gives"><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select><span class="mute">then</span><select id="lp2" aria-label="Second edge gives"><option value="y">Y</option><option value="z">Z</option><option value="x">X</option></select><button id="lppick" class="on">Start picking</button></div>'
    : '<span class="mute">Degrees about the global axes. Press Enter to apply.</span><div class="frgrid frang">' + ang.map(([id, k, l]) => '<label><span>' + l + '</span><span class="frin"><input type="number" step="any" id="' + id + '" value="' + (+pf[k] || 0) + '"><i>°</i></span></label>').join('') + '</div>';
  p.innerHTML = '<b>Project axes</b>' +
    '<div class="axnote">You are editing the <b>project</b> axes. The global (shared / file) axes and origin never change.</div>' +
    '<div class="axsw"><span>Workspace follows</span>' + axSeg('panel') + '</div>' +
    '<section class="axsec"><div class="axhd"><b>Direction</b><span class="axst">' + dir + '</span>' + (turned ? '<button id="frrst" class="axrst" title="Reset the project direction to match the global axes">Reset</button>' : '') + '</div>' +
      '<div class="seg2 axmeth" role="tablist" aria-label="Method">' + [['lines', 'Pick 2 edges'], ['angles', 'Type angles']].map(([k, t]) => '<button data-axm="' + k + '"' + (k === m ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>' +
      '<div class="axfig">' + AXFIG[m] + '<div class="axbody">' + body + '</div></div></section>' +
    '<section class="axsec"><div class="axhd"><b>Project origin</b><span class="axst">' + (o ? 'Own origin' : 'At the file origin') + '</span>' + (o ? '<button id="orgrst" class="axrst" title="Put the project origin back at the file’s own origin">Reset</button>' : '') + '</div>' +
      '<div class="axfig">' + AXFIG.origin + '<div class="axbody"><span class="mute">Type X, Y, Z (file coordinates) or pick a point. Points and elevations measure from it; the global origin stays.</span>' +
      '<div class="frgrid frang orgxyz">' + ['X', 'Y', 'Z'].map((a, i) => '<label><span style="font-weight:600">' + a + '</span><span class="frin"><input type="text" inputmode="decimal" style="width:110px" id="org' + a.toLowerCase() + '" value="' + fmtLen(o ? o[i] : 0, true).replace('−', '-') + '"></span></label>').join('') + '</div>' +
      '<div class="row"><button id="orgpick">Pick a point</button></div></div></div></section>';
  axUI();
}

function wire_camera_frame_6() {
  renderFramePanel = renderFramePanel_4;
  $('frpanel').addEventListener('click', e => { const b = e.target.closest('[data-axm]'); if (!b) return; store.set('axMeth', b.dataset.axm); renderFramePanel(); });
  /* origin X, Y, Z boxes: typed values move the project origin; Pick a point fills them (the panel re-renders) */
  $('frpanel').addEventListener('change', e => {
    if (!/^org[xyz]$/.test(e.target.id)) return;
    const v = ['orgx', 'orgy', 'orgz'].map(id => parseLen($(id).value));
    if (v.some(isNaN)) { toast('Type a length, e.g. 2.5 m or 1200 mm'); return renderFramePanel(); }
    orgSet(v.every(x => Math.abs(x) < 1e-9) ? null : v, 'Project origin moved');
  });
  $('frpanel').addEventListener('keydown', e => { if (e.key === 'Enter' && /^org[xyz]$/.test(e.target.id)) e.target.blur(); });
}
