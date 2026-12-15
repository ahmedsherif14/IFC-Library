'use strict';
/* camera/dims.js: X / Y / Z lock and legs for dimensions */

let legsFor = legsFor_0;

/* ================= dimensions: lock to X, Y or Z with the keys, and show X, Y, Z legs ================= */
const AXC = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'};

let axMat;

function wire_camera_dims() {
  axMat = {x:new THREE.LineBasicMaterial({color:AXC.x, depthTest:false, transparent:true}), y:new THREE.LineBasicMaterial({color:AXC.y, depthTest:false, transparent:true}), z:new THREE.LineBasicMaterial({color:AXC.z, depthTest:false, transparent:true})};
  $('mkpanel').addEventListener('click', e => { const b = e.target.closest('[data-axl]'); if (b) { e.stopPropagation(); setAxLock(axLock === b.dataset.axl ? null : b.dataset.axl); } });
  $('mklegs').checked = showLegs;
  $('mklegs').onchange = () => { showLegs = $('mklegs').checked; store.set('xyzLegs', showLegs); renderMarkups(); };
}

function lockPt_0(p) { if (!axLock || !mPts.length) return p; const a = mPts[0], ax = fAxis(axLock); return a.clone().addScaledVector(ax, p.clone().sub(a).dot(ax)); }

function setAxLock_0(a, quiet) {
  axLock = a || null;
  document.querySelectorAll('[data-axl]').forEach(b => b.classList.toggle('on', b.dataset.axl === axLock));
  if (!quiet) toast(axLock ? 'Dimension locked to ' + axLock.toUpperCase() + (frame.rx || frame.ry || frame.rz ? ' (turned axes)' : '') + ' — press ' + axLock.toUpperCase() + ' again to unlock' : 'Axis lock off');
  if (measureMode && hoverXY) updatePreview(snapAt(...hoverXY));
}

function legsFor_0(mk, g, light) {
  const p = mk.pts.map(V), d = frameIFC(p[1].clone().sub(p[0])); let c = p[0].clone();
  ['x','y','z'].forEach((a, i) => {
    if (Math.abs(d[i]) < 1e-5) return;
    const nx = c.clone().addScaledVector(fAxis(a), d[i]), l = seg([c, nx], axMat[a]); g.add(l);
    if (!light) { const L = labelSprite(a.toUpperCase() + ' ' + fmtLen(d[i], true), false, AXC[a]); L.position.copy(c).lerp(nx, 0.5); g.add(L); }
    c = nx;
  });
}

function lockPt(p) { const f = lockPt_0;
  if ((axLock !== 'gp' && axLock !== 'gn') || !mPts.length) return f(p);
  const s = gAxisAt(mPts[0]); if (!s) return p; const a = mPts[0], ax = axLock === 'gp' ? s.dir : s.n;
  return a.clone().addScaledVector(ax, p.clone().sub(a).dot(ax));
}

function setAxLock_1(a, quiet) { const f = setAxLock_0;
  if ((a === 'gp' || a === 'gn') && !gridSegs.length) return toast('Turn on grid lines first: View ▸ Display ▸ Grids');
  f(a, quiet || a === 'gp' || a === 'gn');
  if (!quiet && (a === 'gp' || a === 'gn')) toast('Dimension ' + (a === 'gp' ? 'parallel' : 'perpendicular') + ' to the nearest grid line — click the button again to unlock');
}

function legsFor_1(mk, g, light) { const f = legsFor_0; return f(mk, g, light || (mk.id != null && mk.id !== mkSel)); } /* legs on every distance; their labels only on the selected one */

function wire_camera_dims_2() {
  legsFor = legsFor_1;
}

function setAxLock_2(...a) { const f = setAxLock_1; const r = f(...a); mkGridUI(); return r; }

function setAxLock(k, ...a) { const f = setAxLock_2; const r = f(k, ...a); if (k === 'gp' || k === 'gn') gridsOnForMeasure(); return r; }

/* ---------- 5. dimension guide lines are dashed (X / Y / Z legs and the perpendicular's helper line) ---------- */
function legsFor_2(mk, g, light) { const f = legsFor_1; const n0 = g.children.length; const r = f(mk, g, light); for (let i = n0; i < g.children.length; i++) if (g.children[i].isLine) { g.children[i].userData.guide = true; g.children[i].userData.gMat = g.children[i].material; } return r; }

function wire_camera_dims_3() {
  legsFor = legsFor_2;
}
