'use strict';
/* camera/cube.js: view cube: right-click menu, your own home and front */

function wire_camera_cube() {
  /* ================= view cube: perspective look, small home button, right-click menu, your own home view and front ================= */
  $('home').innerHTML = SVG('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>');
  $('home').setAttribute('aria-label', 'Home view');
  $('home').title = 'Home view (right-click the cube to set your own)';
  cubeMenu = popNew('cubemenu');
  $('cube').addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); cubeMenuOpen(e.clientX, e.clientY); });
  $('home').addEventListener('contextmenu', e => { e.preventDefault(); cubeMenuOpen(e.clientX, e.clientY); });
  cubeMenu.addEventListener('click', e => {
    const b = e.target.closest('[data-cv]'); if (!b) return; const a = b.dataset.cv; popClose(cubeMenu);
    if (a === 'home') setView('home');
    else if (a === 'sethome') { store.set(homeKey(), {pos:camera.position.toArray(), target:controls.target.toArray()}); toast('Home view set'); }
    else if (a === 'rsthome') { store.set(homeKey(), null); toast('Home is back to the default'); }
    else if (a === 'front') { const f0 = new THREE.Vector3(0, 0, 1).applyQuaternion(FQ), f1 = camera.position.clone().sub(controls.target); f0.y = 0; f1.y = 0; if (f1.lengthSq() < 1e-9) return toast('Look from the side first, not straight down'); f0.normalize(); f1.normalize();
      const ang = Math.atan2(f0.clone().cross(f1).y, f0.dot(f1)) * 180/Math.PI; setFrame({rx:frame.rx, ry:frame.ry, rz:frame.rz + ang}); toast('Front set to this view'); }
    else if (a === 'frontface') navSet('front');
    else if (a === 'rstfront') setFrame({rx:frame.rx, ry:frame.ry, rz:0});
    else if (a.startsWith('v:')) setView(a.slice(2));
    else if (a.startsWith('iso:')) { const q = a.slice(4), d = new THREE.Vector3(q.includes('e') ? 1 : -1, 0.8, q.includes('s') ? 1 : -1).applyQuaternion(FQ).normalize(), dist = camera.position.distanceTo(controls.target); autoProj('home'); flyTo(controls.target.clone().addScaledVector(d, dist), controls.target.clone()); }
    else if (a === 'face') { orientPick = true; cv.classList.add('picking'); toast('Click a face to look straight at it (Esc to cancel)'); }
    else if (a.startsWith('sec:')) { const s = sections.find(x => x.id === +a.slice(4)); if (s) sxLook(s); }
    else if (a === 'proj') toggleOrtho(); else if (a === 'fit') fitAll(); else if (a === 'hidecube') { uiSet('cube', false); uiSet('home', false); toast('View cube hidden: View ▸ Panels brings it back'); }
  });
  addEventListener('pointerdown', e => {
    if (!orientPick || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
    orientPick = false; cv.classList.remove('picking'); const h = pick(e.clientX, e.clientY); if (!h?.face) return toast('No face there');
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize(); if (n.dot(camera.position.clone().sub(h.point)) < 0) n.negate();
    const dist = Math.max(camera.position.distanceTo(h.point), 2); flyTo(h.point.clone().addScaledVector(n, dist), h.point.clone());
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && orientPick) { orientPick = false; cv.classList.remove('picking'); } }, true);
}

const homeKey = () => 'homeView.' + (currentCoord || active?.doc.id || 'any');

let cubeMenu;

function cubeMenuOpen(x, y) {
  const b = (a, l, t) => '<button data-cv="' + a + '"' + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>', hasHome = !!store.get(homeKey(), null);
  cubeMenu.innerHTML = '<h4>View cube</h4>' + b('home', 'Go home') + b('sethome', 'Set the current view as Home') + (hasHome ? b('rsthome', 'Reset Home to the default') : '') + '<hr>' +
    b('front', 'Set Front to the current view', 'Turns the cube (and the working axes in plan) so the side you are looking at becomes Front') + b('frontface', 'Set Front from a face…', 'Click a wall: the side it faces becomes Front') + (frame.rz ? b('rstfront', 'Reset Front') : '') + '<hr>' +
    '<h4>Orient</h4><div class="zr cubegrid">' + [['top', 'Top'], ['bottom', 'Bottom'], ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right']].map(([v, l]) => '<button data-cv="v:' + v + '">' + l + '</button>').join('') + '</div>' +
    '<div class="zr cubegrid">' + [['ne', 'NE iso'], ['nw', 'NW iso'], ['se', 'SE iso'], ['sw', 'SW iso']].map(([v, l]) => '<button data-cv="iso:' + v + '">' + l + '</button>').join('') + '</div>' +
    b('face', 'Orient to a face…', 'Click a face: the view looks straight at it') + sxPlanes().map(s => b('sec:' + s.id, 'Orient to section “' + esc(s.name) + '”')).join('') + '<hr>' +
    b('proj', ortho ? 'Switch to perspective' : 'Switch to orthographic') + b('fit', 'Fit all') + b('hidecube', 'Hide the view cube');
  popAt(cubeMenu, x, y, {right: true});
}

/* ================= keep the view cube (and Home, project axes tag) at the top-right of the 3D area you can see:
   panels docked or pinned over the right edge of the view push it left instead of covering it ================= */
let cubeOff = -1;

function cubeFit() {
  if (typeof stage === 'undefined' || !stage) return; const st = stage.getBoundingClientRect(); if (!st.width) return;
  const bc = document.body.classList, els = [$('dkR'), document.querySelector('#dkMin .dkpins'), $('rail')];
  if (!bc.contains('sidefloat')) els.push(document.querySelector('.side'));
  let lim = st.right;
  for (const el of els) {
    if (!el || el.hidden) continue; const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
    if (r.bottom < st.top + 20 || r.top > st.top + 220) continue;                 // not beside the cube
    if (r.left >= st.right - 1 || r.right < st.right - 160 || r.left <= st.left + 120) continue;   // not over the right edge of the view
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    lim = Math.min(lim, r.left);
  }
  const off = Math.max(0, Math.round(st.right - lim)); if (off === cubeOff) return;
  cubeOff = off; stage.style.setProperty('--cubeoff', off + 'px');
}

function wire_camera_cube_2() {
  cubeFit(); addEventListener('resize', cubeFit); setInterval(cubeFit, 400);
  if (window.ResizeObserver) new ResizeObserver(cubeFit).observe(stage);
  new MutationObserver(cubeFit).observe(document.body, {attributes:true, attributeFilter:['class']});
}

/* ================= view cube edges and corners: the outer band of a face turns to the edge or corner view (faces stay in scene.js) ================= */
function cubeHit(e) { // → direction in frame coords, or null when the click is on the middle of a face
  const r = $('cube').getBoundingClientRect(), px = e.clientX - r.left - r.width/2, py = e.clientY - r.top - r.height/2;
  const R = new THREE.Matrix4().extractRotation(camera.matrixWorldInverse).multiply(frameM), h = 32; let best = null;
  for (const [n, u, v] of Object.values(FACES)) {
    const N = new THREE.Vector3(...n).applyMatrix4(R); if (N.z <= 0.05) continue;
    const C = new THREE.Vector3(...n).multiplyScalar(h).applyMatrix4(R), U = new THREE.Vector3(...u).multiplyScalar(h).applyMatrix4(R), V = new THREE.Vector3(...v).multiplyScalar(h).applyMatrix4(R);
    const x = px - C.x, y = -py - C.y, det = U.x*V.y - U.y*V.x; if (Math.abs(det) < 1e-6) continue;   // screen y is down, cube y is up
    const a = (x*V.y - y*V.x) / det, b = (U.x*y - U.y*x) / det; if (Math.abs(a) > 1.02 || Math.abs(b) > 1.02) continue;
    if (!best || N.z > best.z) best = {z:N.z, n, u, v, a, b};
  }
  if (!best) return null; const E = 0.6, d = new THREE.Vector3(...best.n);
  if (Math.abs(best.a) > E) d.addScaledVector(new THREE.Vector3(...best.u), Math.sign(best.a));
  if (Math.abs(best.b) > E) d.addScaledVector(new THREE.Vector3(...best.v), Math.sign(best.b));
  return d.manhattanLength() > 1.01 ? d.normalize() : null;
}

function wire_camera_cube_3() {
  const cb = $('cube'); if (!cb) return;
  cb.addEventListener('click', e => {
    if (e.target.closest('#axnorth')) return; const d = cubeHit(e); if (!d) return;
    e.stopImmediatePropagation(); if (walk) stopWalk();
    const dir = d.applyQuaternion(FQ).normalize(), dist = camera.position.distanceTo(controls.target); autoProj('home');
    flyTo(controls.target.clone().addScaledVector(dir, dist), controls.target.clone());
  }, true);
  cb.addEventListener('pointermove', e => { const d = cubeHit(e); cb.classList.toggle('cubeedge', !!d); });
  cb.addEventListener('pointerleave', () => cb.classList.remove('cubeedge'));
}
