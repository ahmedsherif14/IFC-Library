'use strict';
/* sections/planes.js: section planes: add, apply, gizmo */

let applyPlanes = applyPlanes_0;

let planeGizmo = planeGizmo_0;

let renderSections = renderSections_0;

let activePlanes = [];

const clipped = p => activePlanes.some(pl => pl.distanceToPoint(p) < -1e-4);

const _c = new THREE.Vector3();

const boxClipped = b => activePlanes.some(pl => { for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); if (pl.distanceToPoint(_c) >= 0) return false; } return true; });

/* ---------- section planes: keep the side where n·p >= d; slider 0 = nothing cut, 1 = all cut ---------- */
let sections, secSeq, showPlanes, pickFace;

function wire_sections_planes() {
  sections = [];
  secSeq = 0;
  showPlanes = store.get('showPlanes', true);
  pickFace = false;
}

const allMats = () => [matOpaque, matGlass, matSel, matX, matGhost, matMono, matHL, matHLGlass, matAdd, matMod, matDel, lmDark, lmMono, lmGhost, lmBlue, ...lookMatCache.values()];

function addSection_0(kind, n, d, name) {
  n = new THREE.Vector3(...n).normalize(); const [lo, hi] = secRange(n);
  const s = {id:++secSeq, kind, name: name || (SEC_KINDS[kind]?.name || 'From face') + ' ' + (sections.filter(x => x.kind === kind).length + 1), n, d: d ?? (lo + (hi-lo)*0.5), on:true, plane:new THREE.Plane(), helper:null};
  sections.push(s); applyPlanes(); $('secpanel').classList.add('open');
}

function applyPlanes_0() {
  for (const s of sections) { s.plane.normal.copy(s.n); s.plane.constant = -s.d; }
  activePlanes = sections.filter(s => s.on).map(s => s.plane);
  for (const m of allMats()) { m.clippingPlanes = activePlanes; m.needsUpdate = true; }
  const size = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 10;
  for (const s of sections) {
    if (s.helper) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = null; }
    if (showPlanes && s.on) s.helper = planeGizmo(s);
  }
  computeAnchors(); renderSections(); redraw();
}

const gizLine = new THREE.LineBasicMaterial({color:0xff2e7e, transparent:true, opacity:0.8}), gizFill = new THREE.MeshBasicMaterial({color:0xff2e7e, transparent:true, opacity:0.06, side:THREE.DoubleSide, depthWrite:false});

function planeGizmo_0(s) {
  const b = sceneBox && !sceneBox.isEmpty() ? sceneBox : new THREE.Box3(new THREE.Vector3(-1,-1,-1), new THREE.Vector3(1,1,1));
  const n = s.n.clone().normalize(), c = b.getCenter(new THREE.Vector3()); c.addScaledVector(n, s.d - n.dot(c));
  const u = new THREE.Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(), v = n.clone().cross(u).normalize(), sz = b.getSize(new THREE.Vector3());
  let hu = 0, hv = 0; for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z).sub(c); hu = Math.max(hu, Math.abs(_c.dot(u))); hv = Math.max(hv, Math.abs(_c.dot(v))); }
  hu *= 1.05; hv *= 1.05;
  const pts = [[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b2]) => c.clone().addScaledVector(u, a*hu).addScaledVector(v, b2*hv));
  const g = new THREE.Group();
  g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), gizLine));
  const fg = new THREE.BufferGeometry().setFromPoints([pts[0],pts[1],pts[2],pts[0],pts[2],pts[3]]); g.add(new THREE.Mesh(fg, gizFill));
  scene.add(g); return g;
}

function renderSections_0() {
  const on = sections.filter(s => s.on).length;
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ')' : '');
  $('seclist').innerHTML = sections.map(s => { const [lo, hi] = secRange(s.n), v = hi > lo ? Math.round((s.d - lo)/(hi - lo)*1000) : 0;
    return '<div class="secrow" data-s="' + s.id + '"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name"><input type="range" min="0" max="1000" value="' + v + '" data-sa="pos" aria-label="Section position"><button data-sa="flip" title="Flip which side is kept">⇄</button><button data-sa="rm" title="Delete section" class="danger">✕</button></div>'; }).join('') || '<p class="mute" style="margin:4px 0">No section planes yet.</p>';
  $('secshow').checked = showPlanes;
}

function section() { applyPlanes(); }

function addSection_1(kind, n, d, name, extra) {
  if (!extra?.box) return _addSec0(kind, n, d, name);
  makeSec(kind, n, d, name, {box:extra.box, axis:extra.axis}); applyPlanes(); $('secpanel').classList.add('open');
}

function planeGizmo_1(s) { if (!s.box) return _planeGizmo0(s); const g = new THREE.Group(); scene.add(g); return g; }

function wire_sections_planes_2() {
  planeGizmo = planeGizmo_1;
}

function applyPlanes_1() { _applyPlanes0(); drawSecHandles(); }

function wire_sections_planes_3() {
  applyPlanes = applyPlanes_1;
}

function renderSections_1() {
  const on = sections.filter(s => s.on).length, seen = new Set(), rows = [];
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ')' : '');
  for (const s of sections) {
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box); const fs = boxFaces(s.box);
      rows.push('<div class="secrow secboxrow" data-box="' + esc(s.box) + '"><input type="checkbox" data-bx="on"' + (fs.every(f => f.on) ? ' checked' : '') + ' aria-label="Section box on"><input class="sn" data-bx="name" value="' + esc(s.name || 'Section box') + '" aria-label="Box name"><span class="mute" style="font-size:12px">Box · drag the dots on its faces</span><button data-bx="fit" title="Fit the box around the selection, or everything">Fit</button><button data-bx="rm" title="Delete the box" class="danger">✕</button></div>');
      continue;
    }
    const [lo, hi] = secRange(s.n), v = hi > lo ? Math.round((s.d - lo)/(hi - lo)*1000) : 0;
    rows.push('<div class="secrow" data-s="' + s.id + '"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name"><input type="range" min="0" max="1000" value="' + v + '" data-sa="pos" aria-label="Section position"><button data-sa="flip" title="Flip which side is kept">⇄</button><button data-sa="rm" title="Delete section" class="danger">✕</button></div>');
  }
  $('seclist').innerHTML = rows.join('') || '<p class="mute" style="margin:4px 0">No sections yet. Use Plane or Box in the toolbar, then drag the handles in the model.</p>';
  $('secshow').checked = showPlanes;
}

function wire_sections_planes_4() {
  renderSections = renderSections_1;
}

function wire_sections_planes_5() {
  $('secpanel').addEventListener('change', e => { const row = e.target.closest('[data-box]'); if (row && e.target.dataset.bx === 'on') { boxFaces(row.dataset.box).forEach(s => s.on = e.target.checked); applyPlanes(); } });
}

function applyPlanes_2() { const ap = applyPlanes_1; secColors(); ap(); }

function wire_sections_planes_6() {
  applyPlanes = applyPlanes_2;
  planeGizmo = planeGizmo_2;
}

function planeGizmo_2(s) { const pg = planeGizmo_1; const g = pg(s); if (s.color && !s.box) g.traverse(o => { if (o.isLine) o.material = secMat(s.color, 'line'); else if (o.isMesh) o.material = secMat(s.color, 'fill'); }); return g; }

function renderSections_2() {
  secColors();
  const on = sections.filter(s => s.on).length, seen = new Set(), rows = [];
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ' on)' : '');
  const linked = sec => [...shLink].filter(([, L]) => L.sec === sec).map(([id]) => sheetLabel(sheetDocs.find(x => x.id === id) || {})).join(', ');
  for (const s of sections) {
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box); const fs = boxFaces(s.box);
      rows.push('<div class="secrow secboxrow" data-box="' + esc(s.box) + '"><input type="color" data-bx="col" value="' + esc(s.color || SEC_COLS[0]) + '" title="Box colour" aria-label="Box colour"><input class="sn" data-bx="name" value="' + esc(s.name || 'Section box') + '" aria-label="Box name"><span class="mute sl">Box</span><span class="sxri"><button class="ic" data-bx="fit" title="Fit the box around the selection, or everything">' + sxRi('fit') + '</button><button class="ic" data-bx="look" title="Look at the box">' + sxRi('look') + '</button><label class="sxeye" title="Turn the box on or off"><input type="checkbox" data-bx="on"' + (fs.every(f => f.on) ? ' checked' : '') + ' aria-label="Section box on">' + sxRi('eye') + '</label><button class="ic danger" data-bx="rm" title="Delete the box">' + sxRi('del') + '</button></span></div>');
      continue;
    }
    const lk = linked(s);
    rows.push('<div class="secrow" data-s="' + s.id + '"><input type="color" data-sa="col" value="' + esc(s.color || SEC_COLS[0]) + '" title="Plane colour" aria-label="Plane colour"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name" title="Rename"><span class="mute sl" title="' + esc(lk ? 'Moves sheet ' + lk : '') + '">' + (lk ? '📄 ' + esc(lk) : '') + '</span><span class="sxri"><button class="ic" data-sa="flip" title="Flip: keep the other side">' + sxRi('flip') + '</button><button class="ic" data-sa="look" title="Look straight at it">' + sxRi('look') + '</button><label class="sxeye" title="Turn it on or off"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on">' + sxRi('eye') + '</label><button class="ic danger" data-sa="rm" title="Delete it (Ctrl+Z brings it back)">' + sxRi('del') + '</button></span></div>');
  }
  $('seclist').innerHTML = rows.join('') || '<p class="mute" style="margin:4px 0">No sections yet. Use Plane or Box in the Section tab of the toolbar.</p>';
  $('secshow').checked = showPlanes;
  if (typeof renderRib === 'function') renderRib();
}

/* one set of icons per row: flip, look, on/off, delete (the window has no second copy) */
const SX_RI_P = {
  flip:'<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
  look:'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  eye:'<path class="sxeye-on" d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle class="sxeye-on" cx="12" cy="12" r="2.5"/><path class="sxeye-off" d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.6M6.6 6.6C3.8 8.4 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.3-1"/>',
  fit:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  del:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'
};
const sxRi = k => SVG(SX_RI_P[k]);   // built on use: SVG comes from ui/toolbar.js, which loads later

function wire_sections_planes_7() {
  renderSections = renderSections_2;
  $('secpanel').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.sa === 'col') { const s = sections.find(x => x.id === +t.closest('.secrow')?.dataset.s); if (s) { s.color = t.value; applyPlanes(); } }
    else if (t.dataset.bx === 'col') { boxFaces(t.closest('[data-box]').dataset.box).forEach(s => s.color = t.value); applyPlanes(); }
  });
}

function addSection_2(...a) { const f = addSection_1; const r = f(...a); if (!viewExtrasPending) secPanel(true); return r; }

function applyPlanes_3() { const f = applyPlanes_2; f(); for (const m of r3Mats) { m.clippingPlanes = activePlanes; m.needsUpdate = true; } redraw(); }

function wire_sections_planes_8() {
  applyPlanes = applyPlanes_3;
}

function renderSections_3(...a) { const f = renderSections_2; const r = f(...a); try { sxUI(); } catch {} return r; }

function wire_sections_planes_9() {
  renderSections = renderSections_3;
}

function addSection(...a) {
  /* a face picked from a plane's right-click menu re-aligns that plane instead of adding one */
  const g = sxRealign; sxRealign = null;
  if (g && a[0] === 'face' && sections.includes(g)) { let n = new THREE.Vector3(...a[1]).normalize(), d = a[2]; if (n.dot(g.n) < 0) { n.negate(); d = -d; } g.n.copy(n); g.d = d; sxBox = null; sxAct = g.id; sxApply(g); setTimeout(() => toast(g.name + ' now lies on that face'), 0); return; }
  const f = addSection_2; const r = f(...a); const t = sections[sections.length - 1]; if (t?.box) { sxBox = t.box; } else { sxBox = null; sxAct = t?.id ?? null; } try { renderSections(); drawSecHandles(); } catch {} return r; }

function applyPlanes_4(...a) { const f = applyPlanes_3; const r = f(...a); if (sxSolo) sxSoloApply(); return r; }

function wire_sections_planes_10() {
  applyPlanes = applyPlanes_4;
}

function renderSections_4(...a) { const f = renderSections_3;
  const r = f(...a), cur = sxCur();
  for (const row of $('seclist').querySelectorAll('.secrow')) { const on = row.dataset.box ? row.dataset.box === sxBox : !sxBox && cur && +row.dataset.s === cur.id; row.classList.toggle('cur', !!on); row.title = on ? 'Selected: the tools above work on this one' : 'Click to select it'; }
  return r;
}

function wire_sections_planes_11() {
  renderSections = renderSections_4;
}

/* list rows: click anywhere to select; double-click the name to rename */
function renderSections_5(...a) { const f = renderSections_4;
  const r = f(...a);
  const keep = sxEdit && document.activeElement?.closest?.(sxEdit) ? null : sxEdit;
  for (const i of $('seclist').querySelectorAll('.secrow .sn')) { i.readOnly = true; i.tabIndex = -1; i.title = 'Double-click to rename'; }
  if (keep) sxEditOn();
  const e = $('seclist').querySelector('p.mute'); if (e) e.textContent = 'No sections yet. Use ＋ Add section.';
  return r;
}

function wire_sections_planes_12() {
  renderSections = renderSections_5;
}

function wire_sections_planes_13() {
  renderSections();
}

function renderSections_6(...a) { const f = renderSections_5; const r = f(...a); sxTbSync(); return r; }

function wire_sections_planes_14() {
  renderSections = renderSections_6;
}
