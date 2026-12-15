'use strict';
/* camera/projection.js: perspective / orthographic camera */

/* ================= camera projection: perspective / orthographic / perspective with ortho faces =================
   One camera object serves both: in orthographic mode its projection is replaced by an orthographic one whose
   half-height equals distance-to-target × tan(fov/2), so switching keeps the target plane the same size and the
   existing pan, orbit, fit and wheel code keep working. Nothing here touches the IFC files. */
let perspUPM;

function wire_camera_projection() {
  perspUPM = camera.updateProjectionMatrix.bind(camera);
  camera.updateProjectionMatrix = function () {
    if (!ortho) return perspUPM();
    const hh = orthoHalfH(), hw = hh * this.aspect, F = orthoDepth();
    this.projectionMatrix.makeOrthographic(-hw, hw, hh, -hh, -F, F);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  };
  $('proj').value = projMode;
  $('proj').onchange = () => setProj($('proj').value);
  if (projMode === 'ortho') setOrtho(true);
}

const orthoHalfH = () => Math.max(camera.position.distanceTo(controls.target), 1e-3) * Math.tan(camera.fov*Math.PI/360);

function orthoDepth() { const s = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 100, far = sceneBox && !sceneBox.isEmpty() ? sceneBox.distanceToPoint(camera.position) : 0; return 2*s + far + camera.position.distanceTo(controls.target) + 10; }

function castRay(n) {
  if (!ortho) return ray.setFromCamera(n, camera);
  camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  ray.ray.origin.set(n.x, n.y, -1).unproject(camera);
  ray.ray.direction.set(0, 0, -1).transformDirection(camera.matrixWorld);
  ray.camera = camera;
}

function orthoFrame() {
  if (!ortho) return;
  camera.updateProjectionMatrix();
  const hh = orthoHalfH(); if (Math.abs(hh - orthoHH) > hh*0.002) { orthoHH = hh; rescaleSprites(); }
}

function setOrtho(on) {
  on = !!on; if (on === ortho) return;
  ortho = on; orthoHH = 0; camera.updateProjectionMatrix(); rescaleSprites(); redraw();
  $('cube').classList.toggle('ortho', ortho);
}

function setProj(mode, quiet) {
  projMode = ['persp','ortho','auto'].includes(mode) ? mode : 'persp'; store.set('proj', projMode); $('proj').value = projMode;
  setOrtho(projMode === 'ortho');
  if (!quiet) toast(projMode === 'ortho' ? 'Orthographic view' : projMode === 'auto' ? 'Perspective; view cube faces snap to orthographic' : 'Perspective view');
}

function autoProj(v) { if (projMode === 'auto') setOrtho(v !== 'home'); }

function toggleOrtho() { if (projMode === 'auto') { setOrtho(!ortho); toast(ortho ? 'Orthographic' : 'Perspective'); } else setProj(projMode === 'ortho' ? 'persp' : 'ortho'); }

/* wheel in orthographic: scale the view around the point under the cursor */
function orthoWheel(e) {
  const px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaMode === 2 ? e.deltaY*400 : e.deltaY, n = Math.min(Math.abs(px)/100, 3) || 1, f = e.ctrlKey ? 0.12 : 0.2;
  const s = px < 0 ? Math.pow(1 - f, n) : Math.pow(1 + f, n);
  const r = cv.getBoundingClientRect(), nx = (e.clientX - r.left)/r.width*2 - 1, ny = -(e.clientY - r.top)/r.height*2 + 1;
  camera.updateMatrixWorld(); const hh = orthoHalfH(), hw = hh*camera.aspect;
  const X = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), Y = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const P = controls.target.clone().addScaledVector(X, nx*hw).addScaledVector(Y, ny*hh), off = camera.position.clone().sub(controls.target);
  if (s < 1 && off.length()*s < 0.01) return;
  const T = controls.target.clone().lerp(P, 1 - s);
  controls.target.copy(T); camera.position.copy(T).add(off.multiplyScalar(s));
  camera.updateProjectionMatrix(); controls.update(); redraw();
}
