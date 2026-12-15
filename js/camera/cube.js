'use strict';
/* camera/cube.js: view cube: right-click menu, your own home and front */

function wire_camera_cube() {
  /* ================= view cube: perspective look, small home button, right-click menu, your own home view and front ================= */
  $('home').innerHTML = SVG('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>');
  $('home').setAttribute('aria-label', 'Home view');
  $('home').title = 'Home view (right-click the cube to set your own)';
  cubeMenu = document.createElement('div');
  cubeMenu.className = 'zpop cubemenu';
  cubeMenu.hidden = true;
  document.body.appendChild(cubeMenu);
  $('cube').addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); cubeMenuOpen(e.clientX, e.clientY); });
  $('home').addEventListener('contextmenu', e => { e.preventDefault(); cubeMenuOpen(e.clientX, e.clientY); });
  cubeMenu.addEventListener('click', e => {
    const b = e.target.closest('[data-cv]'); if (!b) return; const a = b.dataset.cv; cubeMenu.hidden = true;
    if (a === 'home') setView('home');
    else if (a === 'sethome') { store.set(homeKey(), {pos:camera.position.toArray(), target:controls.target.toArray()}); toast('Home view set'); }
    else if (a === 'rsthome') { store.set(homeKey(), null); toast('Home is back to the default'); }
    else if (a === 'front') { const f0 = new THREE.Vector3(0, 0, 1).applyQuaternion(FQ), f1 = camera.position.clone().sub(controls.target); f0.y = 0; f1.y = 0; if (f1.lengthSq() < 1e-9) return toast('Look from the side first, not straight down'); f0.normalize(); f1.normalize();
      const ang = Math.atan2(f0.clone().cross(f1).y, f0.dot(f1)) * 180/Math.PI; setFrame({rx:frame.rx, ry:frame.ry, rz:frame.rz + ang}); toast('Front set to this view'); }
    else if (a === 'rstfront') setFrame({rx:frame.rx, ry:frame.ry, rz:0});
    else if (a.startsWith('v:')) setView(a.slice(2));
    else if (a.startsWith('iso:')) { const q = a.slice(4), d = new THREE.Vector3(q.includes('e') ? 1 : -1, 0.8, q.includes('s') ? 1 : -1).applyQuaternion(FQ).normalize(), dist = camera.position.distanceTo(controls.target); autoProj('home'); flyTo(controls.target.clone().addScaledVector(d, dist), controls.target.clone()); }
    else if (a === 'face') { orientPick = true; cv.classList.add('picking'); toast('Click a face to look straight at it (Esc to cancel)'); }
    else if (a.startsWith('sec:')) { const s = sections.find(x => x.id === +a.slice(4)); if (s) sxLook(s); }
    else if (a === 'proj') toggleOrtho(); else if (a === 'fit') fitAll(); else if (a === 'hidecube') { uiSet('cube', false); uiSet('home', false); toast('View cube hidden: View ▸ Panels brings it back'); }
  });
  addEventListener('pointerdown', e => { if (!cubeMenu.hidden && !cubeMenu.contains(e.target)) cubeMenu.hidden = true; }, true);
  addEventListener('pointerdown', e => {
    if (!orientPick || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
    orientPick = false; cv.classList.remove('picking'); const h = pick(e.clientX, e.clientY); if (!h?.face) return toast('No face there');
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize(); if (n.dot(camera.position.clone().sub(h.point)) < 0) n.negate();
    const dist = Math.max(camera.position.distanceTo(h.point), 2); flyTo(h.point.clone().addScaledVector(n, dist), h.point.clone());
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && orientPick) { orientPick = false; cv.classList.remove('picking'); } if (e.key === 'Escape' && !cubeMenu.hidden) cubeMenu.hidden = true; }, true);
}

const homeKey = () => 'homeView.' + (currentCoord || active?.doc.id || 'any');

let cubeMenu;

function cubeMenuOpen(x, y) {
  const b = (a, l, t) => '<button data-cv="' + a + '"' + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>', hasHome = !!store.get(homeKey(), null);
  cubeMenu.innerHTML = '<h4>View cube</h4>' + b('home', 'Go home') + b('sethome', 'Set the current view as Home') + (hasHome ? b('rsthome', 'Reset Home to the default') : '') + '<hr>' +
    b('front', 'Set Front to the current view', 'Turns the cube (and the working axes in plan) so the side you are looking at becomes Front') + (frame.rz ? b('rstfront', 'Reset Front') : '') + '<hr>' +
    '<h4>Orient</h4><div class="zr cubegrid">' + [['top', 'Top'], ['bottom', 'Bottom'], ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right']].map(([v, l]) => '<button data-cv="v:' + v + '">' + l + '</button>').join('') + '</div>' +
    '<div class="zr cubegrid">' + [['ne', 'NE iso'], ['nw', 'NW iso'], ['se', 'SE iso'], ['sw', 'SW iso']].map(([v, l]) => '<button data-cv="iso:' + v + '">' + l + '</button>').join('') + '</div>' +
    b('face', 'Orient to a face…', 'Click a face: the view looks straight at it') + sxPlanes().map(s => b('sec:' + s.id, 'Orient to section “' + esc(s.name) + '”')).join('') + '<hr>' +
    b('proj', ortho ? 'Switch to perspective' : 'Switch to orthographic') + b('fit', 'Fit all') + b('hidecube', 'Hide the view cube');
  cubeMenu.hidden = false; const w = cubeMenu.offsetWidth, h = cubeMenu.offsetHeight;
  cubeMenu.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - w)) + 'px'; cubeMenu.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px';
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
