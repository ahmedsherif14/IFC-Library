'use strict';
/* camera/axes-from-lines.js: working axes picked from two lines */

let orientPick = false;

/* ================= working axes from two picked lines (e.g. a wall edge for X and a column edge for Z) ================= */
let lpk = null;

const lpG = new THREE.Group();

function wire_camera_axes_from_lines() {
  scene.add(lpG);
  addEventListener('pointermove', e => { if (lpk && e.target === cv) lpDraw(edgeAt(e.clientX, e.clientY)); });
  addEventListener('pointerdown', e => {
    if (!lpk || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
    const ed = edgeAt(e.clientX, e.clientY); if (!ed) return toast('Click on an edge of the model');
    const w = ed.b.clone().sub(ed.a); if (w.lengthSq() < 1e-12) return;
    if (!lpk.d1) { lpk.d1 = w.normalize(); lpk.d1pts = [ed.a.clone(), ed.b.clone()]; lpDraw(null); return toast('Now click an edge for the ' + lpk.a2.toUpperCase() + ' axis'); }
    const ifc = v => new THREE.Vector3(v.x, -v.z, v.y), A = ifc(lpk.d1).normalize(); let B = ifc(w).normalize(); B.addScaledVector(A, -B.dot(A));
    if (B.lengthSq() < 1e-6) { toast('The two lines are parallel; pick another'); return; } B.normalize();
    const E = {}; E[lpk.a1] = A; E[lpk.a2] = B; const miss = ['x', 'y', 'z'].find(k => !E[k]);
    if (miss === 'z') E.z = E.x.clone().cross(E.y); else if (miss === 'x') E.x = E.y.clone().cross(E.z); else E.y = E.z.clone().cross(E.x);
    if (E.z.z < 0) { E.z.negate(); E.y.negate(); }
    if (E.x.x < 0 && Math.abs(E.z.z) > 0.9) { E.x.negate(); E.y.negate(); }
    const M = new THREE.Matrix4().makeBasis(E.x, E.y, E.z), eu = new THREE.Euler().setFromRotationMatrix(M, 'ZYX'), deg = v => +(v*180/Math.PI).toFixed(4);
    lpStop(); setFrame({rx:deg(eu.x), ry:deg(eu.y), rz:deg(eu.z)}); toast('Axes set from the two lines');
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && lpk) { e.stopImmediatePropagation(); lpStop(); toast('Cancelled'); } }, true);
}

const lpMat = new THREE.LineBasicMaterial({color:0xff2e7e, depthTest:false}), lpMat2 = new THREE.LineBasicMaterial({color:0x2563eb, depthTest:false});

function edgeAt(x, y) {
  const h = pick(x, y); if (!h?.face) return null;
  const r = cv.getBoundingClientRect(), m = h.object, pos = m.geometry.attributes.position, P = [h.face.a, h.face.b, h.face.c].map(i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  const S = P.map(p => { const v = p.clone().project(camera); return [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; });
  let best = null; for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i+1)%3], dx = b[0]-a[0], dy = b[1]-a[1], L2 = dx*dx + dy*dy; if (!L2) continue; const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (y-a[1])*dy)/L2)), d = Math.hypot(a[0]+t*dx-x, a[1]+t*dy-y); if (!best || d < best.d) best = {d, a:P[i], b:P[(i+1)%3]}; }
  return best;
}

function lpDraw(e) { clearGroup(lpG); if (lpk?.d1) lpG.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(lpk.d1pts), lpMat2)); if (e) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([e.a, e.b]), lpMat); l.renderOrder = 1002; lpG.add(l); } redraw(); }

function lpStart(a1, a2) { orgPick = false; if (p3k) p3Stop(); lpk = {a1, a2, d1:null}; cv.classList.add('picking'); toast('Click an edge for the ' + a1.toUpperCase() + ' axis (Esc to cancel)'); }

function lpStop() { lpk = null; cv.classList.remove('picking'); clearGroup(lpG); redraw(); }

function wire_camera_axes_from_lines_2() {
  $('frpanel').addEventListener('click', e => { if (e.target.id !== 'lppick') return; const a1 = $('lp1').value, a2 = $('lp2').value; if (a1 === a2) return toast('Pick two different axes'); lpStart(a1, a2); });
}
