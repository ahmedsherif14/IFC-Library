'use strict';
/* camera/dims.js: X / Y / Z lock and legs for dimensions */

/* ================= dimensions: lock to X, Y or Z with the keys, and show X, Y, Z legs ================= */
const AXC = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'};

let axMat;

function wire_camera_dims() {
  axMat = {x:new THREE.LineBasicMaterial({color:AXC.x, depthTest:false, transparent:true}), y:new THREE.LineBasicMaterial({color:AXC.y, depthTest:false, transparent:true}), z:new THREE.LineBasicMaterial({color:AXC.z, depthTest:false, transparent:true})};
  $('mkpanel').addEventListener('click', e => { const b = e.target.closest('[data-axl]'); if (b) { e.stopPropagation(); setAxLock(axLock === b.dataset.axl ? null : b.dataset.axl); } });
  $('mklegs').checked = showLegs;
  $('mklegs').onchange = () => { showLegs = $('mklegs').checked; store.set('xyzLegs', showLegs); renderMarkups(); };
}

function lockPt(p) {
  if (!axLock || !mPts.length) return p;
  const a = mPts[0];
  if (axLock === 'gp' || axLock === 'gn') {
    const s = gAxisAt(a); if (!s) return p; const ax = axLock === 'gp' ? s.dir : s.n;
    return a.clone().addScaledVector(ax, p.clone().sub(a).dot(ax));
  }
  const ax = fAxis(axLock); return a.clone().addScaledVector(ax, p.clone().sub(a).dot(ax));
}

function setAxLock(a, quiet) {
  const grid = a === 'gp' || a === 'gn', q = quiet || grid;
  if (grid && !gridSegs.length) toast('Turn on grid lines first: View ▸ Display ▸ Grids');
  else {
    axLock = a || null;
    document.querySelectorAll('[data-axl]').forEach(b => b.classList.toggle('on', b.dataset.axl === axLock));
    if (!q) toast(axLock ? 'Dimension locked to ' + axLock.toUpperCase() + (frame.rx || frame.ry || frame.rz ? ' (turned axes)' : '') + ' — press ' + axLock.toUpperCase() + ' again to unlock' : 'Axis lock off');
    if (measureMode && hoverXY) updatePreview(snapAt(...hoverXY));
    if (!quiet && grid) toast('Dimension ' + (a === 'gp' ? 'parallel' : 'perpendicular') + ' to the nearest grid line — click the button again to unlock');
  }
  mkGridUI();
  if (grid) gridsOnForMeasure();
}

/* ---------- 5. dimension guide lines are dashed (X / Y / Z legs and the perpendicular's helper line) ---------- */
function legsFor(mk, g, light) {
  light = light || (mk.id != null && mk.id !== mkSel);
  const n0 = g.children.length;
  const p = mk.pts.map(V), d = frameIFC(p[1].clone().sub(p[0])); let c = p[0].clone();
  ['x','y','z'].forEach((a, i) => {
    if (Math.abs(d[i]) < 1e-5) return;
    const nx = c.clone().addScaledVector(fAxis(a), d[i]), l = seg([c, nx], axMat[a]); g.add(l);
    if (!light) { const L = labelSprite(a.toUpperCase() + ' ' + fmtLen(d[i], true), false, AXC[a]); L.position.copy(c).lerp(nx, 0.5); g.add(L); }
    c = nx;
  });
  for (let i = n0; i < g.children.length; i++) if (g.children[i].isLine) { g.children[i].userData.guide = true; g.children[i].userData.gMat = g.children[i].material; }
}

