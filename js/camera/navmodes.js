'use strict';
/* camera/navmodes.js: more navigation modes, like Navisworks: look around, zoom, zoom window, look at, focus, walk, fly */

/* left-drag modes on top of Select / Orbit / Pan. Middle-drag still pans and Shift + middle-drag still orbits in every mode. */
const NAVX = [
  ['look', 'Look around', 'Drag to turn the camera where it stands', 'look'],
  ['zoom', 'Zoom', 'Drag up to zoom in, down to zoom out, towards the point you press on', '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3M11 8v6M8 11h6"/>'],
  ['zwin', 'Zoom window', 'Drag a box: the view zooms to fill it', '<rect x="3" y="5" width="13" height="10" rx="1" stroke-dasharray="3 2"/><path d="M14 13l7 7M17 20h4v-4"/>'],
  ['lookat', 'Look at', 'Click a point: the camera turns to face it without moving', '<circle cx="12" cy="12" r="3"/><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/>'],
  ['pivot', 'Lock pivot', 'Click a point: orbit always turns round it until you unlock it', '<circle cx="12" cy="12" r="3"/><rect x="8" y="2" width="8" height="6" rx="1"/><path d="M12 15v7M5 12a7 7 0 0014 0"/>'],
  ['front', 'Set Front from a face', 'Click a wall or face: the side it faces becomes Front on the view cube (kept for this model)', '<path d="M4 20V8l8-5 8 5v12z"/><path d="M9 20v-6h6v6"/>'],
  ['focus', 'Focus', 'Click a point: it moves to the centre of the view and becomes the orbit centre', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'],
];

let navMenu, navDrag = null;

const navIsX = () => NAVX.some(m => m[0] === navMode);

function navSync() {
  const b = $('m-nav'); if (!b) return; const m = NAVX.find(x => x[0] === navMode), more = m && !['look'].includes(m[0]);
  b.classList.toggle('on', !!more); b.querySelector('span').textContent = (more ? m[1] : 'More') + ' ▾';
  $('m-look')?.classList.toggle('on', navMode === 'look' && !walk);
  const wb = $('walk'); if (wb) { wb.classList.toggle('on', !!walk); const sp = wb.querySelector('span'); if (sp) sp.textContent = walk && !walkOpt.grav ? 'Fly' : 'Walk'; }
  if (walk) for (const k of ['sel', 'orb', 'pan']) $('m-' + k)?.classList.remove('on');
  cv.dataset.nav = m && !walk ? m[0] : '';
}

function navSet(k) {
  if (walk) stopWalk();
  if (k === 'walk' || k === 'fly') { setMeasure(null); setMode('sel'); startWalk(k === 'fly' ? true : null); navSync(); return; }
  if (k === 'sel') { setMode('sel'); navSync(); return; }
  setMeasure(null); setMode(k); navSync();
  const m = NAVX.find(x => x[0] === k); if (m) toast(m[1] + ': ' + m[2].toLowerCase() + '. Esc goes back to Select');
}

function navMenuOpen() {
  navMenu.innerHTML = '<h4>More navigation</h4>' + NAVX.slice(1).map(([k, l, t]) =>
    '<button data-nv="' + k + '" class="' + (navMode === k && !walk ? 'on' : '') + '" title="' + esc(t) + '"><b>' + esc(l) + '</b><span>' + esc(t) + '</span></button>').join('') +
    (sel.size ? '<button data-nv2="pivsel"><b>Lock pivot at the selection</b><span>Orbit turns round the centre of what is selected</span></button>' : '') +
    (pivLock ? '<button data-nv2="pivoff"><b>Unlock pivot</b><span>Orbit goes back to the point under the cursor</span></button>' : '') +
    '<hr><button data-nv2="tour"><b>' + (ftour ? 'Stop the flythrough' : 'Fly through viewpoints') + '</b><span>' + (ftour ? 'Or press Esc, or click the view' : 'Glides smoothly through this model\'s saved viewpoints in order (' + tourViews().length + ')') + '</span></button>' +
    '<button data-nv2="spin" class="' + (spin ? 'on' : '') + '"><b>' + (spin ? 'Stop turntable' : 'Turntable') + '</b><span>Turns slowly round the model, like a showroom turntable. Any click or key stops it</span></button>' +
    '<button data-nv2="flat" class="' + (orbitFlat ? 'on' : '') + '"><b>Orbit sideways only' + (orbitFlat ? ' ✓' : '') + '</b><span>Orbit turns left and right but never tips the view up or down</span></button>' +
    '<hr><button data-nv2="qr"><b>QR code to this place</b><span>A code that opens the app at this viewpoint or model on a phone</span></button>' +
    (xrOK ? '<button data-nv2="vr"><b>' + (xrSess ? 'Leave VR' : 'Enter VR') + '</b><span>See the model in a VR headset, standing here</span></button>' : '') +
    '<hr><h4>Camera slots <small>Ctrl+1…9 saves, 1…9 goes back</small></h4><div class="camslots">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const f = !!camSlots()[i]; return '<button data-slot="' + i + '" class="' + (f ? 'on' : '') + '" title="' + (f ? 'Go to camera ' + i + ' (Shift+click saves over it, right-click clears)' : 'Save this camera as ' + i) + '">' + i + '</button>'; }).join('') + '</div>' +
    '<label class="fovrow" title="How wide the perspective camera sees. 45° is the normal view; wider shows more of a room"><span>Field of view</span><input type="range" id="navfov" min="25" max="110" step="1" value="' + Math.round(camera.fov) + '"><output>' + Math.round(camera.fov) + '°</output><button data-fov0 title="Back to 45°">↺</button></label>' +
    '<div class="lensrow"><span>Lens</span>' + [24, 35, 50].map(f => '<button data-lens="' + f + '" title="Like a ' + f + ' mm lens on a full-frame camera"' + (Math.abs(lensMM() - f) < 0.6 ? ' class="on"' : '') + '>' + f + ' mm</button>').join('') + '</div>' +
    '<label class="chk twoptrow" title="Keeps vertical lines vertical, like an architectural photo: the camera stays level and the picture shifts instead of tilting"><input type="checkbox" id="twopt"' + (twoPt ? ' checked' : '') + '> 2-point perspective (straight verticals)</label>';
  popUnder(navMenu, $('m-nav'));
}

/* the point a press lands on: what is under the cursor, else the point on that ray as deep as the orbit target */
function navPoint(x, y) {
  const h = pick(x, y); if (h) return h.point.clone();
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); const D = Math.max(controls.target.clone().sub(camera.position).dot(fwd), 0.05);
  const dir = ray.ray.direction.clone(), k = D / Math.max(dir.dot(fwd), 0.05); return ray.ray.origin.clone().addScaledVector(dir, k);
}

function navLook(dx, dy) {
  const off = controls.target.clone().sub(camera.position), d = Math.max(off.length(), 1e-3), sp = new THREE.Spherical().setFromVector3(off);
  const k = 2.2 / Math.max(cv.clientHeight, 300); sp.theta -= dx * k; sp.phi = Math.max(0.02, Math.min(Math.PI - 0.02, sp.phi + dy * k)); sp.radius = d;
  controls.target.copy(camera.position).add(new THREE.Vector3().setFromSpherical(sp)); controls.update(); redraw();
}

function navZoom(P, s) {
  const off = camera.position.clone().sub(P); if (s < 1 && off.length() * s < 0.02) return;
  camera.position.copy(P).add(off.multiplyScalar(s)); controls.target.sub(P).multiplyScalar(s).add(P);
  if (!ortho) { const d = camera.position.distanceTo(controls.target); camera.near = Math.min(Math.max(d / 300, 0.0005), 0.5); }
  camera.updateProjectionMatrix(); controls.update(); redraw();
}

function navZoomWindow(x0, y0, x1, y1) {
  const r = cv.getBoundingClientRect(), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0); if (w < 8 || h < 8) return toast('Drag a bigger box');
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, s = Math.max(w / r.width, h / r.height, 0.002);
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  if (ortho) {
    camera.updateMatrixWorld(); const hh = orthoHalfH(), hw = hh * camera.aspect, nx = (cx - r.left) / r.width * 2 - 1, ny = -(cy - r.top) / r.height * 2 + 1;
    const X = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), Y = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const T = controls.target.clone().addScaledVector(X, nx * hw).addScaledVector(Y, ny * hh), off = camera.position.clone().sub(controls.target).multiplyScalar(s);
    return flyTo(T.clone().add(off), T);
  }
  const P = navPoint(cx, cy), D = Math.max(P.clone().sub(camera.position).dot(fwd), 0.05);
  flyTo(P.clone().addScaledVector(fwd, -D * s), P);
}

function wire_camera_navmodes() {
  const pan = $('m-pan'); if (!pan) return;
  /* one Navigate group on Home: Select, Orbit, Pan, Look, Walk, Fly, More ▾ (zoom, zoom window, look at, focus), Fit all, Zoom sel */
  pan.insertAdjacentHTML('afterend', tbBtn('m-look', NAVX[0][3], 'Look', 'Look around: drag to turn the camera where it stands') + tbBtn('m-nav', '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>', 'More ▾', 'More ways to navigate: zoom, zoom window, look at, focus'));
  const wb = $('walk'); if (wb) { $('m-look').after(wb); const sp = wb.querySelector('span'); if (sp) sp.textContent = 'Walk'; else wb.insertAdjacentHTML('beforeend', '<span>Walk</span>'); wb.title = 'Walk or fly through the model: Space switches between walking on the floor and flying where you look (Esc stops)'; wb.onclick = () => navSet(walk ? 'sel' : 'walk'); }
  $('m-look').onclick = () => navSet('look');
  navMenu = popNew('navmenu', {keep: '#m-nav'});
  $('m-nav').onclick = e => { e.stopPropagation(); if (navMenu.hidden) navMenuOpen(); else popClose(navMenu); };
  navMenu.addEventListener('click', e => { const b2 = e.target.closest('[data-nv2]'); if (b2) { popClose(navMenu); if (b2.dataset.nv2 === 'qr') qrHere(); else if (b2.dataset.nv2 === 'vr') xrEnter(); else if (b2.dataset.nv2 === 'pivoff') pivSet(null); else if (b2.dataset.nv2 === 'tour') tourPlay(); else if (b2.dataset.nv2 === 'spin') spinToggle(); else if (b2.dataset.nv2 === 'flat') orbitFlatSet(!orbitFlat); else { const bx = boxOf([...sel].filter(k => meshByKey.get(k)?.visible)); if (!bx.isEmpty()) pivSet(bx.getCenter(new THREE.Vector3())); } return; } const b = e.target.closest('[data-nv]'); if (!b) return; popClose(navMenu); navSet(b.dataset.nv); });
  for (const k of ['sel', 'orb', 'pan']) $('m-' + k).addEventListener('click', () => { if (walk) stopWalk(); setTimeout(navSync); });

  /* left button in the extra modes: handled here before select / orbit see it */
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || walk || !navIsX() || !views.length || measureMode || sheetPick || framePick || XF.pick || pickFace || orientPick) return;
    e.stopImmediatePropagation(); e.preventDefault(); tween = null;
    if (navMode === 'pivot') { const h = pick(e.clientX, e.clientY); pivSet(h ? h.point.clone() : navPoint(e.clientX, e.clientY)); setMode('sel'); navSync(); return; }
    if (navMode === 'front') { const h = pick(e.clientX, e.clientY); if (!h?.face) return toast('Click a face of an element'); frontFromFace(h); setMode('sel'); navSync(); return; }
    if (navMode === 'lookat' || navMode === 'focus') {
      const h = pick(e.clientX, e.clientY) || {point:navPoint(e.clientX, e.clientY)};   // empty space: the point at the current target depth
      if (navMode === 'lookat') { const d = camera.position.distanceTo(h.point); flyTo(camera.position.clone(), h.point.clone()); if (d < 1e-3) return; }
      else flyTo(camera.position.clone().add(h.point.clone().sub(controls.target)), h.point.clone());
      return;
    }
    navDrag = {id:e.pointerId, x:e.clientX, y:e.clientY, x0:e.clientX, y0:e.clientY, P:navMode === 'zoom' ? navPoint(e.clientX, e.clientY) : null};
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, {capture:true});
  addEventListener('pointermove', e => {
    if (!navDrag || e.pointerId !== navDrag.id) return; const dx = e.clientX - navDrag.x, dy = e.clientY - navDrag.y; navDrag.x = e.clientX; navDrag.y = e.clientY;
    if (navMode === 'look') navLook(dx, dy);
    else if (navMode === 'zoom') navZoom(navDrag.P, Math.exp(dy * 0.006));
    else if (navMode === 'zwin') { const r = stage.getBoundingClientRect(), rb = $('rubber'); rb.hidden = false; rb.classList.remove('cross'); Object.assign(rb.style, {left:Math.min(e.clientX, navDrag.x0) - r.left + 'px', top:Math.min(e.clientY, navDrag.y0) - r.top + 'px', width:Math.abs(e.clientX - navDrag.x0) + 'px', height:Math.abs(e.clientY - navDrag.y0) + 'px'}); }
  }, true);
  const end = e => { if (!navDrag || e.pointerId !== navDrag.id) return; const d = navDrag; navDrag = null; if (navMode === 'zwin') { $('rubber').hidden = true; if (e.type === 'pointerup') navZoomWindow(d.x0, d.y0, e.clientX, e.clientY); } };
  addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && navIsX() && !walk && !typing() && !measureMode) { if (navDrag) { navDrag = null; $('rubber').hidden = true; } setMode('sel'); navSync(); } }, true);
  navSync();
}

/* ================= pivot lock: orbit keeps one point until unlocked, with a marker and a tag to unlock ================= */
let pivLock = null, pivMark = null, pivTag;

function pivSet(p) {
  pivLock = p ? p.clone() : null;
  if (pivMark) { scene.remove(pivMark); pivMark.material.dispose(); pivMark = null; }
  if (pivLock) { pivMark = dot(pivLock, dotTex, 9); pivMark.material.color.set('#e5484d'); pivMark.renderOrder = 999; scene.add(pivMark); }
  if (pivTag) pivTag.hidden = !pivLock;
  redraw(); toast(pivLock ? 'Pivot locked: orbit turns round the red point' : 'Pivot unlocked');
}

/* Set Front from a face: the outward normal of the face, flattened, becomes the cube's Front (saved per model like Set Front) */
function frontFromFace(h) {
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize(); if (n.dot(camera.position.clone().sub(h.point)) < 0) n.negate();
  const f0 = new THREE.Vector3(0, 0, 1).applyQuaternion(FQ); f0.y = 0; n.y = 0;
  if (n.lengthSq() < 1e-6) return toast('That face is flat (a floor or roof): pick a wall or a side face');
  f0.normalize(); n.normalize(); const ang = Math.atan2(f0.clone().cross(n).y, f0.dot(n)) * 180/Math.PI;
  setFrame({rx:frame.rx, ry:frame.ry, rz:frame.rz + ang}); setView('front'); toast('Front set from that face');
}

function wire_camera_navmodes_2() {
  const pf0 = pivotFor; pivotFor = (x, y) => pivLock ? pivLock.clone() : pf0(x, y);
  pivTag = document.createElement('button'); pivTag.className = 'pivtag'; pivTag.hidden = true; pivTag.title = 'Orbit turns round the locked point. Click to unlock';
  pivTag.innerHTML = 'Pivot locked <b>✕</b>'; pivTag.onclick = () => pivSet(null); stage.appendChild(pivTag);
}

/* ================= camera slots: Ctrl+1…9 saves the camera, 1…9 goes back to it; kept per project ================= */
const camSlotKey = () => 'camSlots.' + (active?.doc.project || active?.doc.id || 'any');
const camSlots = () => store.get(camSlotKey(), {}) || {};

function camSlotSave(i) {
  const all = camSlots(); all[i] = {pos:camera.position.toArray(), target:controls.target.toArray(), ortho:!!ortho, fov:camera.fov}; store.set(camSlotKey(), all);
  toast('Camera ' + i + ' saved: press ' + i + ' to come back here');
}

function camSlotGo(i) {
  const c = camSlots()[i]; if (!c) return toast('Camera ' + i + ' is empty: Ctrl+' + i + ' saves the current view there');
  const p = new THREE.Vector3(...c.pos), t = new THREE.Vector3(...c.target);
  if (c.fov && Math.abs(c.fov - camera.fov) > 0.01) fovSet(c.fov, true);
  if (walk) { camera.position.copy(p); const d = t.clone().sub(p).normalize(); walk.yaw = Math.atan2(-d.x, -d.z); walk.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, d.y))); walk.vy = 0; if (walk.v) walk.v.set(0, 0, 0); controls.target.copy(t); redraw(); }
  else { if (!!c.ortho !== !!ortho) setOrtho(!!c.ortho); flyTo(p, t); }
  toast('Camera ' + i);
}

function camSlotClear(i) { const all = camSlots(); delete all[i]; store.set(camSlotKey(), all); toast('Camera ' + i + ' cleared'); }

/* ================= field of view ================= */
function fovSet(v, quiet) {
  v = Math.max(25, Math.min(110, +v || 45)); camera.fov = v; camera.updateProjectionMatrix(); store.set('fov', v); redraw();
  const r = navMenu && navMenu.querySelector('#navfov'); if (r) { r.value = Math.round(v); r.nextElementSibling.textContent = Math.round(v) + '°'; }
  if (navMenu) for (const b of navMenu.querySelectorAll('[data-lens]')) b.classList.toggle('on', Math.abs(lensMM() - +b.dataset.lens) < 0.6);
  if (!quiet) navSync();
}

function wire_camera_navmodes_3() {
  const f = store.get('fov', null); if (f) { camera.fov = f; camera.updateProjectionMatrix(); }
  addEventListener('keydown', e => {
    if (!/^Digit[1-9]$/.test(e.code) || e.shiftKey || e.metaKey && e.altKey || !views.length) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable || document.querySelector('dialog[open]')) return;
    const i = +e.code.slice(5), save = e.ctrlKey || e.metaKey || e.altKey;
    if (typeof keymap !== 'undefined' && keymap && keymap[comboOf(e)]) return;   // your own shortcut on that key wins
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (save) camSlotSave(i); else camSlotGo(i);
  }, true);
  navMenu.addEventListener('click', e => {
    const s = e.target.closest('[data-slot]'); if (s) { e.stopPropagation(); const i = +s.dataset.slot; if (e.shiftKey || !camSlots()[i]) camSlotSave(i); else { popClose(navMenu); camSlotGo(i); } if (!navMenu.hidden) navMenuOpen(); return; }
    if (e.target.closest('[data-fov0]')) { e.preventDefault(); e.stopPropagation(); fovSet(45); }
    const ln = e.target.closest('[data-lens]'); if (ln) { e.stopPropagation(); fovSet(lensFov(+ln.dataset.lens)); toast(ln.dataset.lens + ' mm lens'); }
  }, true);
  navMenu.addEventListener('contextmenu', e => { const s = e.target.closest('[data-slot]'); if (!s) return; e.preventDefault(); if (camSlots()[+s.dataset.slot]) { camSlotClear(+s.dataset.slot); navMenuOpen(); } });
  navMenu.addEventListener('input', e => { if (e.target.id === 'navfov') fovSet(e.target.value, true); });
  navMenu.addEventListener('change', e => { if (e.target.id === 'twopt') twoPtSet(e.target.checked); });
}

/* ================= lens presets: full-frame focal length ↔ field of view (36 × 24 mm film, across the wider side) ================= */
const lensFov = f => { const a = Math.max(1, camera.aspect || 1); return 2 * Math.atan(18 / a / f) * 180 / Math.PI; };
const lensMM = () => 18 / Math.max(1, camera.aspect || 1) / Math.tan(camera.fov * Math.PI / 360);

/* ================= 2-point perspective: the camera stays level and the picture shifts up or down instead (a shift lens), so verticals stay vertical ================= */
let twoPt = false;

function twoPtSet(on) {
  twoPt = !!on; store.set('twoPt', twoPt);
  if (!twoPt) { camera.clearViewOffset(); camera.lookAt(controls.target); }
  redraw(); toast(twoPt ? '2-point perspective: verticals stay straight' : '2-point perspective off');
}

function twoPtApply() {
  if (!twoPt || ortho || xrSess) { if (camera.view?.enabled) camera.clearViewOffset(); return; }
  const p = camera.position, t = controls.target, d = t.clone().sub(p), hz = Math.hypot(d.x, d.z);
  const W = cv.clientWidth || 1, H = cv.clientHeight || 1;
  if (hz < 1e-6 || Math.abs(Math.atan2(d.y, hz)) > 1.05) { if (camera.view?.enabled) camera.clearViewOffset(); return; }   // looking nearly straight up or down: plain view
  camera.up.set(0, 1, 0); camera.lookAt(p.x + d.x, p.y, p.z + d.z);
  const shift = (d.y / hz) / Math.tan(camera.fov * Math.PI / 360) * H / 2;
  camera.setViewOffset(W, H, 0, -shift, W, H); camera.updateMatrixWorld();
}

function wire_camera_navmodes_4() {
  twoPt = !!store.get('twoPt', false);
  const draw = renderer.render.bind(renderer);
  renderer.render = (sc, cam) => { if (cam === camera) twoPtApply(); return draw(sc, cam); };
}
