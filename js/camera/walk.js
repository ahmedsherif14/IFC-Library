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
const EYE_H = 1.6, STEP_H = 0.4, RAD_W = 0.3, wray = new THREE.Raycaster();

function nearMeshes(p, r) { const out = [], b = new THREE.Box3(p.clone().subScalar(r), p.clone().addScalar(r)); for (const m of meshByKey.values()) if (m.visible && m.userData.wb && m.userData.wb.intersectsBox(b)) out.push(m); return out; }

function hitDist(from, dir, far, list) { if (!list.length) return Infinity; wray.set(from, dir); wray.far = far; const h = wray.intersectObjects(list, false).find(x => !clipped(x.point)); return h ? h.distance : Infinity; }

/* the body: rays from the head, the chest and the knees (walking) or from the head only (flying),
   each from the centre and from both shoulders, so corners, columns and door frames stop you too */
function walkBlocked(pos, dir, L, near) {
  if (!near.length) return false;
  const EH = walkOpt.eye || EYE_H, far = L + RAD_W, up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
  const hs = walkOpt.grav ? [0, -EH * 0.45, -(EH - walkStep() - 0.05)] : [0, -0.35], ls = Math.abs(dir.y) > 0.9 ? [0, RAD_W * 0.7, -RAD_W * 0.7] : [0, RAD_W * 0.75, -RAD_W * 0.75];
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

function stopWalk() {
  if (!walk) return; cancelAnimationFrame(walk.raf); walk = null; $('walk').classList.remove('on'); $('walkhud').hidden = true; stage.classList.remove('walking'); document.body.classList.remove('walkon'); wmapShow();
  const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3); controls.update(); redraw();
  if (typeof navSync === 'function') navSync();
}

/* ---------- the guide: a keyboard picture over the 3D view; keys light up while you press them ---------- */
const WKC = [['q', 'Q', 'down'], ['w', 'W', 'forward'], ['e', 'E', 'up'], ['a', 'A', 'left'], ['s', 'S', 'back'], ['d', 'D', 'right']];
const WMORE = [['⇧ Shift', 'run ×3', 'shift'], ['Ctrl', 'slow ×0.3', 'control'], ['Space', 'walk ⇄ fly', ''], ['+ / −', 'speed', ''], ['← →', 'turn', ''], ['PgUp / PgDn', 'storey up / down', ''], ['Double-click', 'go to that floor', ''], ['M', 'map', ''], ['H', 'hide guide', ''], ['Esc', 'stop', '']];

const walkHud = () =>
  '<div class="wguide"><div class="wgh"><b class="wgt"></b><button class="wib" data-wk2="guide" title="Hide the guide (H). Show it again from the Walk group in the toolbar" aria-label="Hide the guide">✕</button></div>' +
  '<div class="wgb"><div class="wkb">' + WKC.map(([k, c, t]) => '<span class="kc" data-kc="' + k + '"><b>' + c + '</b><i>' + t + '</i></span>').join('') + '</div>' +
  '<div class="wms"><span class="wmi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 2.5v6M6 9h12"/><path d="M6.5 8.5V8a5.5 5.5 0 015.5-5.5v6z" fill="currentColor" opacity=".35"/></svg></span><span><b>Drag</b> look around<br><b>Wheel</b> step</span></div></div>' +
  '<div class="wmore">' + WMORE.map(([k, t, id]) => '<span' + (id ? ' data-kc="' + id + '"' : '') + '><kbd>' + k + '</kbd> ' + t + '</span>').join('') + '</div></div>' +
  '<div class="wpad"><span></span><button data-wk="f" aria-label="Forward">▲</button><button data-wk="u" aria-label="Up">↑</button><button data-wk="l" aria-label="Turn left">◀</button><button data-wk="b" aria-label="Back">▼</button><button data-wk="r" aria-label="Turn right">▶</button><span></span><span></span><button data-wk="d" aria-label="Down">↓</button></div>';

/* the HUD is the guide (and the touch pad on a phone); hidden when the guide is off on a computer */
function walkHudShow() { const h = $('walkhud'); if (!h) return; const g = h.querySelector('.wguide'); if (g) g.hidden = !walkOpt.guide; h.hidden = !walk || (!walkOpt.guide && !zPhone()); }

function walkGuide(on) {
  walkOpt.guide = on == null ? !walkOpt.guide : !!on; walkSave(); walkHudShow(); walkRib();
}

/* step you can climb when walking (stairs, kerbs) */
const walkStep = () => walkOpt.step != null && isFinite(walkOpt.step) ? walkOpt.step : STEP_H;

function walkStepSet(v) {
  if (!isFinite(v) || v < 0 || v > 1.2) { toast('Type a step height between ' + fmtLen(0) + ' and ' + fmtLen(1.2)); v = walkStep(); }
  walkOpt.step = v; walkSave(); walkRib();
}

/* speed grows with the size of the model (a site is bigger than a room): your speed is multiplied by this when Auto is on */
function walkScale() {
  if (walkOpt.auto === false || !sceneBox || sceneBox.isEmpty()) return 1;
  const d = sceneBox.getSize(new THREE.Vector3()).length();
  return walkOpt.grav ? Math.max(1, Math.min(4, d / 80)) : Math.max(1, Math.min(20, d / 40));
}

function walkEye(v) {
  const old = walkOpt.eye || EYE_H; if (!isFinite(v) || v < 0.3 || v > 3) { toast('Type an eye height between ' + fmtLen(0.3) + ' and ' + fmtLen(3)); v = old; }
  walkOpt.eye = v; walkSave(); walkRib();
  if (walk && walkOpt.grav) { camera.position.y += v - old; walk.vy = 0; }   // stay on the same floor
}

/* Walk and Fly are one mode with two states: Walk keeps you on the floor at eye height, Fly goes where you look. Space switches. */
function walkFly(fly) { if (walkOpt.grav === !fly) return; walkOpt.grav = !fly; walkSave(); if (walk) walk.vy = 0; walkRib(); if (typeof navSync === 'function') navSync(); toast(fly ? 'Fly: W goes where you look (Space to walk)' : 'Walk: on the floor at eye height (Space to fly)'); }

/* ---------- Walk group in the top toolbar (shown on every tab while walking or flying) ---------- */
let walkGrp;

function walkRib() {
  if (!walkGrp) return; const q = s => walkGrp.querySelector(s);
  const eye = q('#weye'); if (eye && document.activeElement !== eye) eye.value = fmtLen(walkOpt.eye || EYE_H);
  q('[data-wk2=walk]').classList.toggle('on', !!walkOpt.grav); q('[data-wk2=fly]').classList.toggle('on', !walkOpt.grav); q('#wcoll').checked = !!walkOpt.coll;
  const k = walkScale(); q('#wspd').textContent = (+(walkOpt.speed * k).toFixed(1)) + ' m/s';
  const au = q('[data-wk2=auto]'); if (au) { au.classList.toggle('on', walkOpt.auto !== false); au.title = walkOpt.auto === false ? 'Auto speed is off: click so speed grows with the size of the model' : 'Auto speed: ×' + k.toFixed(1) + ' for this model\'s size (click to turn off)'; }
  const stp = q('#wstep'); if (stp && document.activeElement !== stp) stp.value = fmtLen(walkStep());
  q('[data-wk2=guide]').classList.toggle('on', !!walkOpt.guide); q('[data-wk2=map]')?.classList.toggle('on', wmapOn());
  q('small').textContent = walkOpt.grav ? 'Walk' : 'Fly';
  const t = $('walkhud')?.querySelector('.wgt'); if (t) t.textContent = (walkOpt.grav ? 'Walk' : 'Fly') + ' controls';
}

/* keys must reach the walk, not a checkbox or button that kept the focus */
function walkUnfocus() { const a = document.activeElement; if (a && a !== document.body && !walkTyping()) a.blur?.(); }
const walkTyping = () => { const a = document.activeElement; if (!a) return false; if (a.isContentEditable || a.tagName === 'TEXTAREA') return true; return a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/i.test(a.type || 'text'); };

function wire_camera_walk_rib() {
  walkGrp = ribGroup('*', '<div class="wrg"><div class="wrr"><label class="weye" title="Eye height above the floor when walking. Standard: ' + esc(fmtLen(EYE_H)) + '">Eye <input id="weye" aria-label="Eye height"></label>' +
    '<button class="wib" data-wk2="eye0" title="Back to the standard eye height (' + esc(fmtLen(EYE_H)) + ')" aria-label="Standard eye height">↺</button>' +
    '<span class="wsp"><button class="wib" data-wk2="slow" title="Slower (−)" aria-label="Slower">−</button><span id="wspd"></span><button class="wib" data-wk2="fast" title="Faster (+)" aria-label="Faster">+</button><button class="wib wauto" data-wk2="auto" aria-label="Auto speed">Auto</button></span>' +
    '<label class="weye wstep" title="Highest step you walk up without stopping (stairs, kerbs). Standard: ' + esc(fmtLen(STEP_H)) + '">Step <input id="wstep" aria-label="Step height"></label></div>' +
    '<div class="wrr"><span class="seg2 wmode" title="Walk keeps you on the floor at eye height. Fly goes where you look. Space switches"><button data-wk2="walk">Walk</button><button data-wk2="fly">Fly</button></span><kbd class="wsk">Space</kbd><label class="chk" title="Stops you going through walls"><input type="checkbox" id="wcoll"> Collision</label></div></div>' +
    '<button class="tb" data-wk2="guide" title="Show or hide the controls guide (H)">' + SVG('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>') + '<span>Guide</span></button>' +
    '<button class="tb" data-wk2="map" title="Show or hide the map of the storey you are on (M); click the map to go there">' + SVG('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>') + '<span>Map</span></button>' +
    '<button class="tb" data-wk2="stop" title="Stop walking (Esc)">' + SVG('<path d="M6 6l12 12M18 6L6 18"/>') + '<span>Stop</span></button>', 'Walk', $('m-sel')?.closest('.tgp')?.nextElementSibling);
  walkGrp.classList.add('walkgrp');
  walkGrp.addEventListener('click', e => {
    const a = e.target.closest('[data-wk2]')?.dataset.wk2; if (!a) return;
    if (a === 'walk' || a === 'fly') walkFly(a === 'fly'); else if (a === 'guide') walkGuide(); else if (a === 'map') wmapToggle(); else if (a === 'eye0') walkEye(EYE_H); else if (a === 'auto') { walkOpt.auto = walkOpt.auto === false; walkSave(); walkRib(); toast(walkOpt.auto ? 'Auto speed on: ×' + walkScale().toFixed(1) + ' for this model' : 'Auto speed off'); } else if (a === 'stop') stopWalk();
    else if (a === 'slow' || a === 'fast') { walkOpt.speed = a === 'fast' ? Math.min(20, +(walkOpt.speed * 1.25).toFixed(2)) : Math.max(0.2, +(walkOpt.speed / 1.25).toFixed(2)); walkSave(); walkRib(); }
    e.target.closest('button')?.blur();
  });
  walkGrp.addEventListener('change', e => {
    const t = e.target; if (t.id === 'weye') { walkEye(parseLen(t.value)); t.blur(); return; } if (t.id === 'wstep') { walkStepSet(parseLen(t.value)); t.blur(); return; }
    if (t.id === 'wcoll') walkOpt.coll = t.checked; walkSave(); walkRib(); t.blur();
  });
  walkGrp.addEventListener('keydown', e => { if (e.target.id !== 'weye' && e.target.id !== 'wstep') return; e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = fmtLen(e.target.id === 'wstep' ? walkStep() : walkOpt.eye || EYE_H); e.target.blur(); } });
  $('walkhud').addEventListener('click', e => { if (e.target.closest('[data-wk2=guide]')) walkGuide(false); });
  cv.addEventListener('pointerdown', () => { if (walk) walkUnfocus(); }, true);
  walkRib();
}

function walkWheel(e) {
  const d = walkOpt.grav ? new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)) : new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  const pos = camera.position.clone(); walkMove(pos, d.multiplyScalar(e.deltaY < 0 ? 0.5 : -0.5), walkOpt.coll ? nearMeshes(pos, 3) : []); camera.position.copy(pos);
}

/* single-key shortcuts that fight the walk camera (orthographic, fit, measure, comment): ignored while walking */
const WALKBLOCK = new Set(['o', 'f', 'c']);

const WALKKEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'h', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'escape', 'm']);

function wire_camera_walk_2() {
  addEventListener('keydown', e => { if (!walk || walkTyping()) return; const k = e.key.toLowerCase(); if (WALKBLOCK.has(k) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); return; } if (!WALKKEYS.has(k)) return; e.preventDefault(); e.stopImmediatePropagation(); if (k === 'escape') stopWalk(); else if (k === 'h') { if (!e.repeat) walkGuide(); } else if (k === 'm') { if (!e.repeat) wmapToggle(); } else walk.keys.add(k); }, {capture:true});
}

function wire_camera_walk_3() {
  /* ================= walk like Enscape: smooth speed, Space for fly / gravity, Ctrl slow, Shift fast, + / − speed ================= */
  if (walkOpt.speed == null) walkOpt.speed = 1.5;
  if (walkOpt.eye == null) walkOpt.eye = EYE_H;
  WALKKEYS.add('control');
  addEventListener('keydown', e => {
    if (!walk || walkTyping()) return; const k = e.key;
    if (k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); walkFly(walkOpt.grav); }
    else if (k === '+' || k === '=') { e.preventDefault(); walkOpt.speed = Math.min(20, +(walkOpt.speed * 1.25).toFixed(2)); walkSave(); walkRib(); }
    else if (k === '-' || k === '_') { e.preventDefault(); walkOpt.speed = Math.max(0.2, +(walkOpt.speed / 1.25).toFixed(2)); walkSave(); walkRib(); }
  }, true);
}

/* ================= storeys: PgUp / PgDn jump a level, double-click a floor to go there ================= */
function walkStoreys() { // → [{name, y}] low to high, levels of every model in view merged when within 0.3 m
  const all = [];
  for (const L of r3VL()) { try { for (const s of r3LocInfo(L).storeys) if (isFinite(s.y)) all.push({name:s.name || 'Unnamed level', y:s.y}); } catch (e) {} }
  all.sort((a, b) => a.y - b.y); const out = [];
  for (const s of all) { const l = out[out.length - 1]; if (l && s.y - l.y < 0.3) { if (!l.name.split(' / ').includes(s.name)) l.name += ' / ' + s.name; } else out.push({...s}); }
  return out;
}

function walkStoreyAt(feet, st) { let i = -1; st.forEach((s, j) => { if (s.y <= feet + 0.3) i = j; }); return i; }

function walkTag(txt) {
  let t = stage.querySelector('.wstorey'); if (!t) { t = document.createElement('div'); t.className = 'wstorey'; t.setAttribute('role', 'status'); stage.appendChild(t); }
  t.textContent = txt; t.classList.remove('gone'); clearTimeout(walkTag.t); walkTag.t = setTimeout(() => t.classList.add('gone'), 1800);
}

/* land on the real floor near height y (slab tops sit a little above or below the storey's level) */
function walkLand(x, y, z) {
  const EH = walkOpt.eye || EYE_H, top = new THREE.Vector3(x, y + 0.6, z), near = nearMeshes(top, 3).filter(m => m.userData.wb.min.y < top.y), d = hitDist(top, new THREE.Vector3(0, -1, 0), 1.4, near);
  camera.position.set(x, (d < Infinity ? top.y - d : y) + EH, z); walk.vy = 0; if (walk.v) walk.v.set(0, 0, 0); redraw();
}

function walkStorey(dir) {
  const st = walk.st || (walk.st = walkStoreys());
  if (!st.length) { toast('This model has no storeys to jump between'); return; }
  const feet = camera.position.y - (walkOpt.eye || EYE_H), i = walkStoreyAt(feet, st), j = dir < 0 && i >= 0 && feet - st[i].y > 4 ? i : i + dir; // high above a level (flying): PgDn lands on it first
  if (j < 0 || j >= st.length) { walkTag(dir > 0 ? 'Top storey: ' + st[st.length - 1].name : 'Lowest storey: ' + st[0].name); return; }
  walkLand(camera.position.x, st[j].y, camera.position.z); walkTag(st[j].name);
}

function walkTeleport(e) {
  if (!walk) return; e.preventDefault(); e.stopImmediatePropagation();
  const h = pick(e.clientX, e.clientY); if (!h) return;
  const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null;
  if (n && n.dot(camera.position.clone().sub(h.point)) < 0) n.negate();
  if (!n || n.y < 0.5) { toast('Double-click a floor to go there'); return; }
  camera.position.set(h.point.x, h.point.y + (walkOpt.eye || EYE_H), h.point.z); walk.vy = 0; if (walk.v) walk.v.set(0, 0, 0); redraw();
  const st = walk.st || (walk.st = walkStoreys()), i = walkStoreyAt(h.point.y, st); walkTag(i >= 0 ? st[i].name : 'Teleported');
}

function wire_camera_walk_storey() {
  addEventListener('keydown', e => { if (!walk || walkTyping() || (e.key !== 'PageUp' && e.key !== 'PageDown')) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) walkStorey(e.key === 'PageUp' ? 1 : -1); }, true);
  cv.addEventListener('dblclick', walkTeleport, true);
}

/* gamepad while walking: left stick moves, right stick looks, triggers go down / up (fly), A switches Walk ⇄ Fly, B stops */
function walkGamepad(dt) {
  const out = {f:0, s:0, u:0}, gp = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected && g.axes.length >= 4); if (!gp) return out;
  const dz = v => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85, ax = gp.axes.map(dz), btn = i => !!gp.buttons[i]?.pressed, val = i => gp.buttons[i]?.value || 0;
  out.f = -ax[1]; out.s = ax[0]; out.u = (val(7) > 0.1 ? val(7) : 0) - (val(6) > 0.1 ? val(6) : 0);
  walk.yaw -= ax[2] * 2.2 * dt; walk.pitch = Math.max(-1.45, Math.min(1.45, walk.pitch - ax[3] * 1.6 * dt));
  const was = walk.gpb || {}, now = {a:btn(0), b:btn(1)}; walk.gpb = now;
  if (now.a && !was.a) walkFly(walkOpt.grav); if (now.b && !was.b) setTimeout(stopWalk);
  if (!walk.gpSeen) { walk.gpSeen = true; toast('Gamepad: left stick moves, right stick looks, triggers down / up, A walk ⇄ fly, B stops'); }
  return out;
}

function walkTick(now) {
  if (!walk) return; const dt = Math.min(0.1, (now - walk.t)/1000); walk.t = now;
  const k = walk.keys, p = walk.pad, mul = k.has('shift') ? 3 : k.has('control') ? 0.3 : 1, sp = walkOpt.speed * walkScale() * mul, EH = walkOpt.eye || EYE_H;
  let f = 0, s = 0, u = 0;
  if (k.has('w') || k.has('arrowup') || p.has('f')) f += 1; if (k.has('s') || k.has('arrowdown') || p.has('b')) f -= 1;
  if (k.has('d')) s += 1; if (k.has('a')) s -= 1;
  if (k.has('arrowleft') || p.has('l')) walk.yaw += 1.6 * dt; if (k.has('arrowright') || p.has('r')) walk.yaw -= 1.6 * dt;
  if (k.has('e') || p.has('u')) u += 1; if (k.has('q') || p.has('d')) u -= 1;
  const gp = walkGamepad(dt); f += gp.f; s += gp.s; u += gp.u;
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
    else if (fl < EH - 0.01) { if (EH - fl <= walkStep() + 0.05) pos.y += Math.min(EH - fl, 4 * dt); walk.vy = 0; }
    else if (fl > EH + 0.01) { walk.vy = Math.max(walk.vy - 9.8 * dt, -20); pos.y += Math.max(walk.vy * dt, -(fl - EH)); }
    else walk.vy = 0;
  }
  camera.position.copy(pos);
  const look = new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  controls.target.copy(pos).add(look); redraw();
  if (!walk.hudT || now - walk.hudT > 120) { walk.hudT = now; const h = $('walkhud'); if (h && !h.hidden) for (const el of h.querySelectorAll('[data-kc]')) el.classList.toggle('on', k.has(el.dataset.kc) || (el.dataset.kc === 'w' && k.has('arrowup')) || (el.dataset.kc === 's' && k.has('arrowdown'))); wmapTick(); const sp2 = walkGrp?.querySelector('#wspd'); if (sp2) sp2.textContent = (+(walkOpt.speed * walkScale()).toFixed(1)) + ' m/s' + (mul !== 1 ? ' ×' + mul : ''); }
  walk.raf = requestAnimationFrame(walkTick);
}

const walkSave = () => store.set('walk', walkOpt);

function startWalk(fly) {
  if (!walk && views.length) {
    if (ortho) setOrtho(false); tween = null;
    if (fly != null) { walkOpt.grav = !fly; walkSave(); }
    const d = controls.target.clone().sub(camera.position).normalize();
    walk = {st:null, yaw:Math.atan2(-d.x, -d.z), pitch:Math.asin(Math.max(-0.99, Math.min(0.99, d.y))), keys:new Set(), vy:0, t:performance.now(), look:null, pad:new Set()};
    camera.near = 0.05; camera.updateProjectionMatrix();
    $('walk').classList.add('on'); $('walkhud').innerHTML = walkHud(); walkHudShow(); stage.classList.add('walking'); document.body.classList.add('walkon'); walkRib(); walkUnfocus(); wmapShow();
    walk.raf = requestAnimationFrame(walkTick);
  }
  if (walk && !walkOpt.guide) toast((walkOpt.grav ? 'Walk' : 'Fly') + ': W A S D to move, drag to look, H shows the guide, Esc to stop');
  if (typeof navSync === 'function') navSync();
}
