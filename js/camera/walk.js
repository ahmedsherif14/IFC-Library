'use strict';
/* camera/walk.js: walk mode (Enscape style) */

/* ---------- walk mode: eye height, gravity, collision ---------- */
let walkOpt;

function wire_camera_walk() {
  walkOpt = store.get('walk', {grav:true, coll:true});
}

const EYE_H = 1.6, STEP_H = 0.45, RAD_W = 0.25, wray = new THREE.Raycaster();

function nearMeshes(p, r) { const out = [], b = new THREE.Box3(p.clone().subScalar(r), p.clone().addScalar(r)); for (const m of meshByKey.values()) if (m.visible && m.userData.wb.intersectsBox(b)) out.push(m); return out; }

function hitDist(from, dir, far, list) { wray.set(from, dir); wray.far = far; const h = wray.intersectObjects(list, false).find(x => !clipped(x.point)); return h ? h.distance : Infinity; }

function startWalk_0() {
  if (walk || !views.length) return; if (ortho) setOrtho(false); tween = null;
  const d = controls.target.clone().sub(camera.position).normalize();
  walk = {yaw:Math.atan2(-d.x, -d.z), pitch:Math.asin(Math.max(-0.99, Math.min(0.99, d.y))), keys:new Set(), vy:0, t:performance.now(), look:null, pad:new Set()};
  camera.near = 0.05; camera.updateProjectionMatrix();
  $('walk').classList.add('on'); $('walkhud').hidden = false; $('walkhud').innerHTML = walkHud(); stage.classList.add('walking');
  toast('Walk: W A S D or arrows to move, drag to look, Q / E up and down, Shift to run, Esc to stop');
  walk.raf = requestAnimationFrame(walkTick);
}

function stopWalk() {
  if (!walk) return; cancelAnimationFrame(walk.raf); walk = null; $('walk').classList.remove('on'); $('walkhud').hidden = true; stage.classList.remove('walking');
  const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3); controls.update(); redraw();
}

const walkHud = () => '<div class="wpad"><span></span><button data-wk="f" aria-label="Forward">▲</button><span></span><button data-wk="l" aria-label="Turn left">◀</button><button data-wk="b" aria-label="Back">▼</button><button data-wk="r" aria-label="Turn right">▶</button></div>' +
  '<div class="wopt"><label class="chk"><input type="checkbox" id="wgrav"' + (walkOpt.grav ? ' checked' : '') + '> Gravity</label><label class="chk"><input type="checkbox" id="wcoll"' + (walkOpt.coll ? ' checked' : '') + '> Collision</label><div class="row"><button data-wk="u" aria-label="Up">Up</button><button data-wk="d" aria-label="Down">Down</button><button id="wstop">Stop walking</button></div></div>';

function walkWheel(e) { const d = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)); camera.position.addScaledVector(d, e.deltaY < 0 ? 0.5 : -0.5); }

const WALKKEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'escape']);

function wire_camera_walk_2() {
  addEventListener('keydown', e => { if (!walk || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return; const k = e.key.toLowerCase(); if (!WALKKEYS.has(k)) return; e.preventDefault(); e.stopImmediatePropagation(); if (k === 'escape') stopWalk(); else walk.keys.add(k); }, {capture:true});
}

function wire_camera_walk_3() {
  /* ================= walk like Enscape: smooth speed, Space for fly / gravity, Ctrl slow, Shift fast, + / − speed ================= */
  if (walkOpt.speed == null) walkOpt.speed = 1.5;
  if (walkOpt.eye == null) walkOpt.eye = EYE_H;
  WALKKEYS.add('control');
  addEventListener('keydown', e => {
    if (!walk || typing()) return; const k = e.key;
    if (k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); walkOpt.grav = !walkOpt.grav; walkSave(); const c = $('wgrav'); if (c) c.checked = walkOpt.grav; walk.vy = 0; toast(walkOpt.grav ? 'Walk: gravity on' : 'Fly: gravity off, W goes where you look'); }
    else if (k === '+' || k === '=') { e.preventDefault(); walkOpt.speed = Math.min(20, +(walkOpt.speed * 1.25).toFixed(2)); walkSave(); }
    else if (k === '-' || k === '_') { e.preventDefault(); walkOpt.speed = Math.max(0.2, +(walkOpt.speed / 1.25).toFixed(2)); walkSave(); }
  }, true);
  document.addEventListener('change', e => { if (e.target.id === 'wgrav') { walkOpt.grav = e.target.checked; walkSave(); } });
}

function walkTick(now) {
  if (!walk) return; const dt = Math.min(0.1, (now - walk.t)/1000); walk.t = now;
  const k = walk.keys, p = walk.pad, mul = k.has('shift') ? 3 : k.has('control') ? 0.3 : 1, sp = walkOpt.speed * mul, EH = walkOpt.eye || EYE_H;
  let f = 0, s = 0, u = 0;
  if (k.has('w') || k.has('arrowup') || p.has('f')) f += 1; if (k.has('s') || k.has('arrowdown') || p.has('b')) f -= 1;
  if (k.has('d')) s += 1; if (k.has('a')) s -= 1;
  if (k.has('arrowleft') || p.has('l')) walk.yaw += 1.6 * dt; if (k.has('arrowright') || p.has('r')) walk.yaw -= 1.6 * dt;
  if (k.has('e') || p.has('u')) u += 1; if (k.has('q') || p.has('d')) u -= 1;
  const fwd = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x), pos = camera.position.clone();
  if (!walkOpt.grav) fwd.set(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  const tv = fwd.multiplyScalar(f).addScaledVector(right, s); if (tv.lengthSq() > 1) tv.normalize(); tv.multiplyScalar(sp);
  walk.v = (walk.v || new THREE.Vector3()).lerp(tv, Math.min(1, dt * 7));
  const mv = walk.v.clone().multiplyScalar(dt), near = (walkOpt.coll || walkOpt.grav) ? nearMeshes(pos, 3) : [];
  if (mv.lengthSq() > 1e-12) {
    if (walkOpt.coll) for (const ax of ['x', 'y', 'z']) { if (ax === 'y' && walkOpt.grav) continue; const v = new THREE.Vector3(); v[ax] = mv[ax]; const L = Math.abs(v[ax]); if (!L) continue; v.normalize();
      const knee = pos.clone(); knee.y -= EH - STEP_H - 0.05; if (Math.min(hitDist(pos, v, L + RAD_W, near), ax === 'y' ? Infinity : hitDist(knee, v, L + RAD_W, near)) < L + RAD_W) { mv[ax] = 0; walk.v[ax] = 0; } }
    pos.add(mv);
  }
  if (u) { walk.vy = 0; pos.y += u * Math.max(1.2, sp * 0.8) * dt; }
  else if (walkOpt.grav) {
    const fl = hitDist(pos, new THREE.Vector3(0, -1, 0), 60, near.length ? near : nearMeshes(pos, 60));
    if (fl === Infinity) walk.vy = 0;
    else if (fl < EH - 0.01) { if (EH - fl <= STEP_H + 0.05) pos.y += Math.min(EH - fl, 4 * dt); walk.vy = 0; }
    else if (fl > EH + 0.01) { walk.vy = Math.max(walk.vy - 9.8 * dt, -20); pos.y += Math.max(walk.vy * dt, -(fl - EH)); }
    else walk.vy = 0;
  }
  camera.position.copy(pos);
  const look = new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  controls.target.copy(pos).add(look); redraw();
  if (!walk.hudT || now - walk.hudT > 250) { walk.hudT = now; const st = $('walkhud')?.querySelector('.wstat'); if (st) st.innerHTML = '<b>' + (walkOpt.grav ? 'Walk' : 'Fly') + '</b> · ' + (+walkOpt.speed.toFixed(1)) + ' m/s' + (mul !== 1 ? ' ×' + mul : '') + ' · eye ' + fmtLen(walkOpt.eye || EYE_H); }
  walk.raf = requestAnimationFrame(walkTick);
}

const walkSave = () => store.set('walk', walkOpt);

function startWalk(...a) { const f = startWalk_0; const r = f(...a); const h = $('walkhud'); if (h && !h.querySelector('.wstat')) h.insertAdjacentHTML('afterbegin', '<div class="wstat"></div><div class="wkeys mute">W A S D move · Q / E down, up · Space fly or walk · Shift fast · Ctrl slow · + / − speed · drag to look · Esc stop</div>'); toast('Walk: W A S D, Q / E, Space for fly or walk, Shift fast, Ctrl slow, + / − speed'); return r; }
