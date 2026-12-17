'use strict';
/* camera/minimap.js: while walking, a plan of the storey you are on with your position and view direction; click it to go there (M) */

let wmap = null;   // {el, cv (plan picture), ov (overlay), cam, floorY, cut, img (classes per pixel), N}
const WMAP_N = 256, WMAP_CUT = 1.2;

function wmapOn() { return walkOpt.map !== false; }

function wmapToggle(on) {
  walkOpt.map = on == null ? !wmapOn() : !!on; walkSave(); wmapShow(); walkRib();
  toast(wmapOn() ? 'Map on (M hides it)' : 'Map hidden (M shows it)');
}

function wmapShow() {
  const show = !!walk && wmapOn() && views.length > 0;
  if (!wmap) { if (!show) return; wmapBuild(); }
  wmap.el.hidden = !show; if (show) { wmap.floorY = null; wmapTick(true); }
}

function wmapBuild() {
  const el = document.createElement('div'); el.className = 'wmap'; el.hidden = true;
  el.innerHTML = '<div class="wmh"><b></b><button class="wib" title="Hide the map (M)" aria-label="Hide the map">✕</button></div><div class="wmc"><canvas width="' + WMAP_N + '" height="' + WMAP_N + '"></canvas><canvas width="' + WMAP_N + '" height="' + WMAP_N + '"></canvas></div>';
  stage.appendChild(el); const [c1, c2] = el.querySelectorAll('canvas');
  wmap = {el, cv:c1, ov:c2, cam:new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2), floorY:null, img:null, N:WMAP_N};
  el.querySelector('.wmh button').onclick = () => wmapToggle(false);
  c2.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); wmapClick(e); });
  for (const t of ['wheel', 'dblclick', 'contextmenu']) el.addEventListener(t, e => e.stopPropagation());
}

/* plan picture: everything between half a metre under the floor and the cut height, seen from above; near (high) = solid, far = floor */
function wmapRender(floorY) {
  const box = sceneBox && !sceneBox.isEmpty() ? sceneBox : null; if (!box) return false;
  const fz = new THREE.Vector3(0, 0, 1).applyQuaternion(FQ); fz.y = 0; if (fz.lengthSq() < 1e-6) fz.set(0, 0, 1); fz.normalize();
  const fx = new THREE.Vector3(fz.z, 0, -fz.x);   // plan right, so Front sits at the bottom of the map
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, 0, i & 2 ? box.max.z : box.min.z), u = p.dot(fx), v = p.dot(fz); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const half = Math.max(u1 - u0, v1 - v0, 2) / 2 * 1.06, c = fx.clone().multiplyScalar((u0 + u1) / 2).addScaledVector(fz, (v0 + v1) / 2), cam = wmap.cam, top = floorY + WMAP_CUT;
  Object.assign(cam, {left:-half, right:half, top:half, bottom:-half, near:0, far:WMAP_CUT + 0.5});
  cam.up.copy(fz).negate(); cam.position.set(c.x, top, c.z); cam.lookAt(c.x, top - 1, c.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const N = WMAP_N, rt = wmap.rt || (wmap.rt = new THREE.WebGLRenderTarget(N, N)), mat = wmap.mat || (wmap.mat = new THREE.MeshDepthMaterial({side:THREE.DoubleSide}));
  const ms = []; for (const L of views) if (L.role === 'view') L.group.traverse(o => { if (o.isMesh) ms.push(o); });   // element meshes and their batched proxies
  const prev = {bg:scene.background, ov:scene.overrideMaterial, cc:renderer.getClearColor(new THREE.Color()), ca:renderer.getClearAlpha(), rt:renderer.getRenderTarget()};
  const px = new Uint8Array(N * N * 4);
  try {
    for (const m of ms) m.layers.enable(7); cam.layers.set(7);
    scene.background = null; scene.overrideMaterial = mat; renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
  } finally {
    for (const m of ms) m.layers.disable(7);
    scene.background = prev.bg; scene.overrideMaterial = prev.ov; renderer.setRenderTarget(prev.rt); renderer.setClearColor(prev.cc, prev.ca);
  }
  const g = wmap.cv.getContext('2d'), id = g.createImageData(N, N), cls = new Uint8Array(N * N), far = cam.far;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const s = ((N - 1 - y) * N + x) * 4, o = (y * N + x) * 4; let k = 0;
    if (px[s + 3]) { const hgt = WMAP_CUT - (1 - px[s] / 255) * far; k = hgt > 0.3 ? 2 : 1; }   // 2 = wall or object, 1 = floor
    cls[y * N + x] = k; const col = k === 2 ? [52, 60, 74, 255] : k === 1 ? [226, 231, 238, 255] : [0, 0, 0, 0];
    id.data.set(col, o);
  }
  g.putImageData(id, 0, 0); wmap.img = cls; redraw(); return true;
}

function wmapFloor() {
  const feet = camera.position.y - (walkOpt.eye || EYE_H), st = walk.st || (walk.st = walkStoreys()), i = walkStoreyAt(feet, st);
  if (i >= 0 && feet - st[i].y < 4) return {y:st[i].y, name:st[i].name};
  return {y:Math.round(feet * 2) / 2, name:'At ' + fmtLen(feet)};
}

/* every tick: re-draw the plan when you change floors, and your position and view cone over it */
function wmapTick(force) {
  if (!walk || !wmap || wmap.el.hidden) return;
  const f = wmapFloor();
  if (force || wmap.floorY == null || Math.abs(f.y - wmap.floorY) > 0.25) { wmap.floorY = f.y; wmap.el.querySelector('.wmh b').textContent = f.name; if (!wmapRender(f.y)) return; }
  const N = WMAP_N, g = wmap.ov.getContext('2d'), p = camera.position.clone().project(wmap.cam), x = (p.x + 1) / 2 * N, y = (1 - p.y) / 2 * N;
  const fwd = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)).add(camera.position).project(wmap.cam), a = Math.atan2(-(fwd.y - p.y), fwd.x - p.x), w = camera.fov * Math.PI / 360 * camera.aspect;
  g.clearRect(0, 0, N, N); if (x > -40 && y > -40 && x < N + 40 && y < N + 40) { g.fillStyle = 'rgba(43,108,176,.28)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 40, a - Math.min(w, 1.4), a + Math.min(w, 1.4)); g.closePath(); g.fill(); }
  const out = x < 6 || y < 6 || x > N - 6 || y > N - 6, cx = Math.max(7, Math.min(N - 7, x)), cy = Math.max(7, Math.min(N - 7, y));   // off the plan: a hollow dot at the edge
  g.fillStyle = '#e53e3e'; g.strokeStyle = out ? '#e53e3e' : '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); if (!out) g.fill(); g.stroke();
}

function wmapClick(e) {
  if (!walk || !wmap.img) return; const r = wmap.ov.getBoundingClientRect(), N = WMAP_N, x = (e.clientX - r.left) / r.width * N, y = (e.clientY - r.top) / r.height * N;
  const k = wmap.img[Math.floor(y) * N + Math.floor(x)];
  if (k !== 1) return toast(k === 2 ? 'That spot is inside a wall or object: click open floor' : 'No floor there');
  const p = new THREE.Vector3(x / N * 2 - 1, 1 - y / N * 2, -1).unproject(wmap.cam);
  walkLand(p.x, wmap.floorY, p.z); walkTag(wmap.el.querySelector('.wmh b').textContent); wmapTick();
}
