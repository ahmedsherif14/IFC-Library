'use strict';
/* camera/walk.js: walk and fly mode (Enscape style): eye height, gravity, body collision, compact HUD with a guide you can hide */

/* ---------- walk mode: eye height, gravity, collision ---------- */
let walkOpt;

function wire_camera_walk() {
  walkOpt = store.get('walk', {grav:true, coll:true});
  if (walkOpt.coll == null) walkOpt.coll = true;
  if (walkOpt.guide == null) walkOpt.guide = true;
}

/* standard eye height 1.60 m (5'-3"); knees: anything lower than STEP_H under you is a step you climb */
const EYE_H = 1.6, STEP_H = 0.45, RAD_W = 0.3, wray = new THREE.Raycaster();

function nearMeshes(p, r) { const out = [], b = new THREE.Box3(p.clone().subScalar(r), p.clone().addScalar(r)); for (const m of meshByKey.values()) if (m.visible && m.userData.wb && m.userData.wb.intersectsBox(b)) out.push(m); return out; }

function hitDist(from, dir, far, list) { if (!list.length) return Infinity; wray.set(from, dir); wray.far = far; const h = wray.intersectObjects(list, false).find(x => !clipped(x.point)); return h ? h.distance : Infinity; }

/* the body: rays from the head, the chest and the knees (walking) or from the head only (flying),
   each from the centre and from both shoulders, so corners, columns and door frames stop you too */
function walkBlocked(pos, dir, L, near) {
  if (!near.length) return false;
  const EH = walkOpt.eye || EYE_H, far = L + RAD_W, up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
  const hs = walkOpt.grav ? [0, -EH * 0.45, -(EH - STEP_H - 0.05)] : [0, -0.35], ls = Math.abs(dir.y) > 0.9 ? [0, RAD_W * 0.7, -RAD_W * 0.7] : [0, RAD_W * 0.75, -RAD_W * 0.75];
  const o = new THREE.Vector3();
  for (const h of hs) for (const l of ls) {
    o.copy(pos); o.y += h; o.addScaledVector(side, l);
    if (Math.abs(dir.y) > 0.9) o.addScaledVector(new THREE.Vector3(-side.z, 0, side.x), l);   // going up or down: a small ring round the body
    if (hitDist(o, dir, far, near) < far) return true;
  }
  return false;
}

/* move pos by mv; with collision on, slide along walls when the straight move is blocked */
function walkMove(pos, mv, near) {
  const L = mv.length(); if (L < 1e-9) return;
  if (!walkOpt.coll) { pos.add(mv); return; }
  if (!walkBlocked(pos, mv.clone().divideScalar(L), L, near)) { pos.add(mv); return; }
  for (const ax of ['x', 'z', 'y']) {
    if (ax === 'y' && walkOpt.grav) continue;
    const v = new THREE.Vector3(); v[ax] = mv[ax]; const l = Math.abs(v[ax]); if (l < 1e-9) continue; v.divideScalar(l);
    if (!walkBlocked(pos, v, l, near)) pos[ax] += mv[ax]; else if (walk?.v) walk.v[ax] = 0;
  }
}

function startWalk_0(fly) {
  if (walk || !views.length) return; if (ortho) setOrtho(false); tween = null;
  if (fly != null) { walkOpt.grav = !fly; walkSave(); }
  const d = controls.target.clone().sub(camera.position).normalize();
  walk = {yaw:Math.atan2(-d.x, -d.z), pitch:Math.asin(Math.max(-0.99, Math.min(0.99, d.y))), keys:new Set(), vy:0, t:performance.now(), look:null, pad:new Set()};
  camera.near = 0.05; camera.updateProjectionMatrix();
  $('walk').classList.add('on'); $('walkhud').hidden = false; $('walkhud').innerHTML = walkHud(); stage.classList.add('walking');
  walk.raf = requestAnimationFrame(walkTick);
}

function stopWalk() {
  if (!walk) return; cancelAnimationFrame(walk.raf); walk = null; $('walk').classList.remove('on'); $('walkhud').hidden = true; stage.classList.remove('walking');
  const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3); controls.update(); redraw();
  if (typeof navSync === 'function') navSync();
}

const WKEYS = [['W A S D', 'move'], ['Q / E', 'down / up'], ['Drag', 'look'], ['Wheel', 'step'], ['Space', 'walk or fly'], ['Shift / Ctrl', 'fast / slow'], ['+ / −', 'speed'], ['H', 'this guide'], ['Esc', 'stop']];

const walkHud = () =>
  '<div class="whd"><span class="wstat"></span><button class="wib' + (walkOpt.guide ? ' on' : '') + '" data-wk2="guide" title="Show or hide the controls guide (H)" aria-label="Controls guide">?</button><button class="wib" id="wstop" title="Stop walking (Esc)" aria-label="Stop walking">✕</button></div>' +
  '<div class="wopt"><label class="chk"><input type="checkbox" id="wgrav"' + (walkOpt.grav ? ' checked' : '') + '> Gravity</label><label class="chk"><input type="checkbox" id="wcoll"' + (walkOpt.coll ? ' checked' : '') + '> Collision</label>' +
  '<label class="weye" title="Eye height above the floor when gravity is on. Standard: ' + esc(fmtLen(EYE_H)) + '">Eye <input id="weye" value="' + esc(fmtLen(walkOpt.eye || EYE_H)) + '" aria-label="Eye height"></label><button class="wib" data-wk2="eye0" title="Back to the standard eye height (' + esc(fmtLen(EYE_H)) + ')" aria-label="Standard eye height">↺</button></div>' +
  '<div class="wguide"' + (walkOpt.guide ? '' : ' hidden') + '><div class="wpad"><span></span><button data-wk="f" aria-label="Forward">▲</button><button data-wk="u" aria-label="Up">↑</button><button data-wk="l" aria-label="Turn left">◀</button><button data-wk="b" aria-label="Back">▼</button><button data-wk="r" aria-label="Turn right">▶</button><span></span><span></span><button data-wk="d" aria-label="Down">↓</button></div>' +
  '<div class="wkeys">' + WKEYS.map(([k, t]) => '<kbd>' + k + '</kbd><span>' + t + '</span>').join('') + '</div></div>';

function walkGuide(on) {
  walkOpt.guide = on == null ? !walkOpt.guide : !!on; walkSave();
  const h = $('walkhud'); if (!h) return; h.querySelector('.wguide').hidden = !walkOpt.guide; h.querySelector('[data-wk2=guide]')?.classList.toggle('on', walkOpt.guide);
}

function walkEye(v) {
  const old = walkOpt.eye || EYE_H; if (!isFinite(v) || v < 0.3 || v > 3) { toast('Type an eye height between ' + fmtLen(0.3) + ' and ' + fmtLen(3)); v = old; }
  walkOpt.eye = v; walkSave(); const i = $('weye'); if (i) i.value = fmtLen(v);
  if (walk && walkOpt.grav) { camera.position.y += v - old; walk.vy = 0; }   // stay on the same floor
}

function walkWheel(e) {
  const d = walkOpt.grav ? new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)) : new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  const pos = camera.position.clone(); walkMove(pos, d.multiplyScalar(e.deltaY < 0 ? 0.5 : -0.5), walkOpt.coll ? nearMeshes(pos, 3) : []); camera.position.copy(pos);
}

const WALKKEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'h', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'escape']);

function wire_camera_walk_2() {
  addEventListener('keydown', e => { if (!walk || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return; const k = e.key.toLowerCase(); if (!WALKKEYS.has(k)) return; e.preventDefault(); e.stopImmediatePropagation(); if (k === 'escape') stopWalk(); else if (k === 'h') { if (!e.repeat) walkGuide(); } else walk.keys.add(k); }, {capture:true});
  $('walkhud').addEventListener('click', e => { const a = e.target.closest('[data-wk2]')?.dataset.wk2; if (a === 'guide') walkGuide(); else if (a === 'eye0') walkEye(EYE_H); });
  $('walkhud').addEventListener('change', e => { if (e.target.id === 'weye') walkEye(parseLen(e.target.value)); });
  $('walkhud').addEventListener('keydown', e => { if (e.target.id === 'weye' && e.key === 'Enter') { e.target.blur(); } if (e.target.id === 'weye' && e.key === 'Escape') { e.target.value = fmtLen(walkOpt.eye || EYE_H); e.target.blur(); } });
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
  document.addEventListener('change', e => { if (e.target.id === 'wgrav') { walkOpt.grav = e.target.checked; walkSave(); } if (e.target.id === 'wcoll') { walkOpt.coll = e.target.checked; walkSave(); } });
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
  const mv = walk.v.clone().multiplyScalar(dt), near = (walkOpt.coll || walkOpt.grav) ? nearMeshes(pos, 3 + mv.length()) : [];
  if (mv.lengthSq() > 1e-12) walkMove(pos, mv, near);
  if (u) { walk.vy = 0; walkMove(pos, new THREE.Vector3(0, u * Math.max(1.2, sp * 0.8) * dt, 0), near); }
  else if (walkOpt.grav) {
    const fl = hitDist(pos, new THREE.Vector3(0, -1, 0), 60, nearMeshes(pos, 60).filter(m => m.userData.wb.min.y < pos.y));
    if (fl === Infinity) walk.vy = 0;
    else if (fl < EH - 0.01) { if (EH - fl <= STEP_H + 0.05) pos.y += Math.min(EH - fl, 4 * dt); walk.vy = 0; }
    else if (fl > EH + 0.01) { walk.vy = Math.max(walk.vy - 9.8 * dt, -20); pos.y += Math.max(walk.vy * dt, -(fl - EH)); }
    else walk.vy = 0;
  }
  camera.position.copy(pos);
  const look = new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  controls.target.copy(pos).add(look); redraw();
  if (!walk.hudT || now - walk.hudT > 250) { walk.hudT = now; const st = $('walkhud')?.querySelector('.wstat'); if (st) st.innerHTML = '<b>' + (walkOpt.grav ? 'Walk' : 'Fly') + '</b> · ' + (+walkOpt.speed.toFixed(1)) + ' m/s' + (mul !== 1 ? ' ×' + mul : ''); }
  walk.raf = requestAnimationFrame(walkTick);
}

const walkSave = () => store.set('walk', walkOpt);

function startWalk(...a) { const r = startWalk_0(...a); if (walk) toast((walkOpt.grav ? 'Walk' : 'Fly') + ': W A S D to move, drag to look, Space for ' + (walkOpt.grav ? 'fly' : 'walk') + ', H for the guide, Esc to stop'); if (typeof navSync === 'function') navSync(); return r; }
