'use strict';
/* camera/flythrough.js: flythrough of saved viewpoints, turntable, orbit sideways only (Home > More ▾) */

let ftour = null, spin = null, orbitFlat = false;

/* ================= flythrough: a smooth spline through the saved viewpoints of what is open, in the order the Viewpoints list shows ================= */
function tourViews() {
  const c = typeof curCoord === 'function' ? curCoord() : null, id = active?.doc.id;
  const vs = (c ? coViews(c) : savedViews.filter(v => id && (v.activeId === id || (v.models || []).includes(id)))).filter(v => v.camera?.pos && v.camera?.target);
  return vs.sort((a, b) => vpNat(a.folder || '', b.folder || '') || vpNat(a.name || '', b.name || ''));
}

function tourPlay() {
  if (ftour) return tourStop();
  const vs = tourViews(); if (vs.length < 2) return toast(vs.length ? 'Save at least two viewpoints to fly through them' : 'This model has no saved viewpoints with a camera yet');
  if (walk) stopWalk(); spinStop(); tween = null; if (ortho) setOrtho(false);
  const P = [camera.position.clone(), ...vs.map(v => new THREE.Vector3(...v.camera.pos))], T = [controls.target.clone(), ...vs.map(v => new THREE.Vector3(...v.camera.target))];
  const size = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 30, segs = [];
  for (let i = 0; i < P.length - 1; i++) segs.push(Math.max(1.5, Math.min(4.5, 1.2 + 4 * P[i].distanceTo(P[i + 1]) / size)));   // seconds per leg
  ftour = {pc:new THREE.CatmullRomCurve3(P, false, 'centripetal'), tc:new THREE.CatmullRomCurve3(T, false, 'centripetal'), segs, names:['', ...vs.map(v => v.name || 'Viewpoint')], i:0, t0:performance.now(), hold:0, raf:0};
  document.body.classList.add('touring'); toast('Flythrough: ' + vs.length + ' viewpoints. Esc or a click stops it');
  ftour.raf = requestAnimationFrame(tourTick);
}

function tourTick(now) {
  if (!ftour) return; const n = ftour.segs.length;
  if (ftour.hold) { if (now < ftour.hold) { ftour.raf = requestAnimationFrame(tourTick); return; } ftour.hold = 0; ftour.t0 = now; }
  const k = Math.min(1, (now - ftour.t0) / 1000 / ftour.segs[ftour.i]), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, u = (ftour.i + e) / n;   // ease in and out of every viewpoint
  camera.position.copy(ftour.pc.getPoint(u)); controls.target.copy(ftour.tc.getPoint(u)); camera.lookAt(controls.target); redraw();
  if (k >= 1) { ftour.i++; walkTag(ftour.names[ftour.i]); if (ftour.i >= n) { tourStop(true); return; } ftour.hold = now + 900; }
  ftour.raf = requestAnimationFrame(tourTick);
}

function tourStop(done) { if (!ftour) return; cancelAnimationFrame(ftour.raf); ftour = null; document.body.classList.remove('touring'); controls.update(); redraw(); if (done) toast('Flythrough finished'); }

/* ================= turntable: slow turn round the orbit centre (the model's centre when nothing better) ================= */
function spinToggle() { if (spin) return spinStop(true); if (walk) stopWalk(); tourStop(); tween = null; spin = {t:performance.now(), raf:0}; toast('Turntable: any click or key stops it'); spin.raf = requestAnimationFrame(spinTick); }

function spinTick(now) {
  if (!spin) return; const dt = Math.min(0.1, (now - spin.t) / 1000); spin.t = now;
  const a = dt * 0.35, p = controls.target, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
  camera.position.sub(p).applyQuaternion(q).add(p); camera.lookAt(p); redraw();
  spin.raf = requestAnimationFrame(spinTick);
}

function spinStop(say) { if (!spin) return; cancelAnimationFrame(spin.raf); spin = null; controls.update(); if (say) toast('Turntable stopped'); }

function orbitFlatSet(on) { orbitFlat = !!on; store.set('orbitFlat', orbitFlat); toast(orbitFlat ? 'Orbit turns sideways only' : 'Orbit tips up and down again'); }

function wire_camera_flythrough() {
  orbitFlat = !!store.get('orbitFlat', false);
  const halt = e => { if (!ftour && !spin) return; if (e.type === 'keydown' && e.key === 'Escape') e.stopImmediatePropagation(); if (e.type === 'pointerdown' && e.target.closest?.('#m-nav, .navmenu')) return; tourStop(); spinStop(); };
  addEventListener('pointerdown', halt, true); addEventListener('keydown', halt, true); cv.addEventListener('wheel', halt, {capture:true, passive:true});
}
