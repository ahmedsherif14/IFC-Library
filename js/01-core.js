'use strict';
/* IFC Library, part 01-core.js: helpers, 3D scene, visibility / selection / paint, custom orbit, section planes.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= helpers ================= */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtSize = b => !b ? '' : b > 1048576 ? (b/1048576).toFixed(1)+' MB' : Math.max(1,Math.round(b/1024))+' KB';
const fmtDate = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}); };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const store = { get(k,d){ try { const v = localStorage.getItem('ifclib.'+k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k,v){ try { localStorage.setItem('ifclib.'+k, JSON.stringify(v)); } catch {} } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
function toast(t) { document.querySelectorAll('.toast').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2800); }
const use = n => Promise.resolve(window.claude?.use?.(n)).catch(() => null);
const UNSORTED = 'Unsorted';
const safeId = s => /^[A-Za-z0-9_-]+$/.test(s || '');
const nowISO = () => new Date().toISOString();

/* versions: legacy docs carry a single file at top level */
const versionsOf = d => d?.versions?.length ? d.versions : d?.assetId ? [{n:1, assetId:d.assetId, fileName:d.fileName, sizeBytes:d.sizeBytes, addedAt:d.addedAt, source:d.source}] : [];
const tipOf = d => { const v = versionsOf(d); return v[v.length-1]; };
const verOf = (d, n) => versionsOf(d).find(v => v.n === n) || tipOf(d);
const baseName = d => (versionsOf(d)[0]?.fileName || d.name || 'model').replace(/\.ifc$/i,'').replace(/[_ -]*Rev\d+$/i,'').replace(/[^\w.-]+/g,'_');

/* ================= 3D scene ================= */
const cv = $('cv'), stage = $('stage');
const renderer = new THREE.WebGLRenderer({canvas:cv, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45,1,0.05,5000);
camera.position.set(20,15,20);
const controls = new OrbitControls(camera, cv);
controls.enableDamping = true; controls.dampingFactor = 0.15;
controls.zoomToCursor = true; controls.screenSpacePanning = true;
controls.mouseButtons = {LEFT:-1, MIDDLE:THREE.MOUSE.PAN, RIGHT:THREE.MOUSE.ROTATE};
cv.addEventListener('contextmenu', e => e.preventDefault());
const hemi = new THREE.HemisphereLight(0xffffff,0xbdbdbd,2.0); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff,1.1); sun.position.set(30,50,20); scene.add(sun);
let activePlanes = [];
const mat = o => new THREE.MeshLambertMaterial({side:THREE.DoubleSide, clippingPlanes:activePlanes, ...o});
const SP = {forceSinglePass:true}, PO = {polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1};
const matOpaque = mat({vertexColors:true, ...PO}), matGlass = new THREE.MeshPhongMaterial({side:THREE.DoubleSide, clippingPlanes:activePlanes, vertexColors:true, transparent:true, opacity:0.4, depthWrite:false, specular:0x666666, shininess:90, ...SP, ...PO});
const matSel = mat({color:0xff2e7e, emissive:0x55001f}), matX = mat({color:0x7fa9b8, transparent:true, opacity:0.1, depthWrite:false, ...SP});
const matGhost = mat({color:0xb4bec3, transparent:true, opacity:0.3, depthWrite:true, ...SP, ...PO});
const matMono = mat({color:0xeceae6, ...PO}), matHL = new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide, clippingPlanes:activePlanes, ...PO}), matHLGlass = new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide, clippingPlanes:activePlanes, transparent:true, opacity:0.5, depthWrite:false, ...SP, ...PO});
const lineMat = c => new THREE.LineBasicMaterial({color:c, clippingPlanes:activePlanes, transparent:true, opacity:1});
const lmDark = lineMat(0x1b2a30), lmMono = lineMat(0x4d5a60), lmGhost = lineMat(0xb4bec3), lmBlue = lineMat(0x1d4ed8);
const clipped = p => activePlanes.some(pl => pl.distanceToPoint(p) < -1e-4);
const _c = new THREE.Vector3();
const boxClipped = b => activePlanes.some(pl => { for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); if (pl.distanceToPoint(_c) >= 0) return false; } return true; });
const matAdd = mat({color:0x22b45a, emissive:0x0a3a1c}), matMod = mat({color:0xf59e0b, emissive:0x3a2400}), matDel = mat({color:0xe11d48, transparent:true, opacity:0.45, depthWrite:false, ...SP});

/* loaded models ("views"), keyed meshes "k:expressID" */
let lastSelK = null;
let views = [], active = null, anchor = null, kSeq = 0, compare = null;
let meshByKey = new Map(), sel = new Set(), hidden = new Set(), isoSet = null, classes = new Map(), xray = false, appear = store.get('appear', 'shaded'), expandedK = null, currentView = null, currentCoord = null, coordDocs = [], addOpen = false, viewsLoaded = false, coordsLoaded = false;
const parseKey = key => { const [k, id] = key.split(':'); return {L: views.find(v => v.k === +k), id: +id}; };
const keyOf = (L, id) => L.k + ':' + id;
/* upgrades state: projection, working frame, axis lock, temporary moves, colours */
let ortho = false, orthoHH = 0, projMode = store.get('proj', 'persp'), frame = {rx:0, ry:0, rz:0}, framePick = false, axLock = null, showLegs = store.get('xyzLegs', false);
const FQ = new THREE.Quaternion(), FQi = new THREE.Quaternion(), frameM = new THREE.Matrix4();
const moves = new Map(), moveIn = {x:'', y:'', z:'', r:''};
const lookMap = new Map(), lookHide = new Set(), lookMatCache = new Map();
/* more tools state (sequence, explode, walk, all comments, team) */
let libFilt = store.get('libFilt', {co: true, m: true});
let seqHide = new Set(), seqMat = new Map(), xpl = new Map(), xplStamp = 0, walk = null, allCmts = [], team = store.get('team', ['Ahmed', 'Nesreen', 'Tony', 'Sohaila']);
let lookDocs = [], lookSel = '', lookChosen = false, lkDraft = null, legend = null, matOn = store.get('matOn', true), matBy = store.get('matBy', 'Material'), matLocal = null;

let dirty = true; const redraw = () => { dirty = true; };
const resize = () => { const w = cv.clientWidth || stage.clientWidth, h = cv.clientHeight || stage.clientHeight; renderer.setSize(w,h,false); camera.aspect = w/Math.max(h,1); camera.updateProjectionMatrix(); window.__rescale?.(); redraw(); };
controls.addEventListener('change', redraw);
const ro = new ResizeObserver(resize); ro.observe(stage); resize();

let tween = null;
function flyTo(pos, tgt, ms = 380) { if (reduced) ms = 0; tween = {p0:camera.position.clone(), t0:controls.target.clone(), p1:pos.clone(), t1:tgt.clone(), s:performance.now(), ms}; }
renderer.setAnimationLoop(now => {
  if (tween) { const k = tween.ms ? Math.min(1,(now-tween.s)/tween.ms) : 1, e = 1-(1-k)**3; camera.position.lerpVectors(tween.p0,tween.p1,e); controls.target.lerpVectors(tween.t0,tween.t1,e); if (k >= 1) tween = null; }
  const moved = controls.update();
  if (!tween && !moved && !dirty) return;
  dirty = false; orthoFrame(); renderer.render(scene, camera); drawCube(); drawPins();
});

function fitBox(box, dir) {
  if (!box || box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length()/2 || 1, d = r / Math.sin(camera.fov*Math.PI/360) * 1.05;
  dir = (dir || camera.position.clone().sub(controls.target)).normalize();
  camera.near = Math.max(d/2000, 0.01); camera.far = d*40; camera.updateProjectionMatrix();
  flyTo(c.clone().add(dir.multiplyScalar(d)), c);
}
const boxOf = keys => { const b = new THREE.Box3(); for (const k of keys) { const m = meshByKey.get(k); if (m) b.union(m.userData.wb); } return b; };
const visKeys = () => [...meshByKey.values()].filter(m => m.visible).map(m => m.userData.key);
const fitAll = dir => fitBox(boxOf(visKeys()), dir);
const fitSel = () => sel.size ? fitBox(boxOf(sel)) : fitAll();

/* view cube */
const VIEWICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
const VIEWS = {front:[0,0,1], back:[0,0,-1], right:[1,0,0], left:[-1,0,0], top:[0,1,1e-4], bottom:[0,-1,1e-4], home:[1,0.8,1]};
function setView(v) { const dir = new THREE.Vector3(...VIEWS[v]).applyQuaternion(FQ).normalize(), dist = camera.position.distanceTo(controls.target); autoProj(v); if (v === 'home') return fitAll(dir); flyTo(controls.target.clone().add(dir.multiplyScalar(dist)), controls.target.clone()); }
const FACES = {front:[[0,0,1],[1,0,0],[0,1,0]], back:[[0,0,-1],[1,0,0],[0,1,0]], right:[[1,0,0],[0,0,1],[0,1,0]], left:[[-1,0,0],[0,0,1],[0,1,0]], top:[[0,1,0],[1,0,0],[0,0,1]], bottom:[[0,-1,0],[1,0,0],[0,0,1]]};
$('cube').addEventListener('click', e => {
  const r = $('cube').getBoundingClientRect(), px = e.clientX-r.left-r.width/2, py = e.clientY-r.top-r.height/2;
  const R = new THREE.Matrix4().extractRotation(camera.matrixWorldInverse).multiply(frameM), h = 32; let best = null;
  for (const [k,[n,u,v]] of Object.entries(FACES)) {
    const N = new THREE.Vector3(...n).applyMatrix4(R); if (N.z <= 0.05) continue;
    const pts = [[1,1],[1,-1],[-1,-1],[-1,1]].map(([a,b]) => { const p = new THREE.Vector3(...n).multiplyScalar(h).addScaledVector(new THREE.Vector3(...u),a*h).addScaledVector(new THREE.Vector3(...v),b*h).applyMatrix4(R); return [p.x,-p.y]; });
    let inside = true, sign = 0;
    for (let i = 0; i < 4; i++) { const [x1,y1] = pts[i], [x2,y2] = pts[(i+1)%4], c = (x2-x1)*(py-y1)-(y2-y1)*(px-x1); if (c) { if (sign && Math.sign(c) !== sign) inside = false; sign = Math.sign(c); } }
    if (inside && (!best || N.z > best.z)) best = {k, z:N.z};
  }
  if (best) setView(best.k);
});
$('home').onclick = () => setView('home');
const flipY = new THREE.Matrix4().makeScale(1,-1,1), cubeM = new THREE.Matrix4();
function drawCube() { if ($('cube').hidden) return; cubeM.extractRotation(camera.matrixWorldInverse).multiply(frameM).premultiply(flipY).multiply(flipY); $('cubec').style.transform = 'translateZ(-60px) matrix3d(' + cubeM.elements.map(v => v.toFixed(5)).join(',') + ')'; }

/* ================= visibility, selection, paint ================= */
function applyVis() {
  for (const L of views) for (const m of L.meshes.values()) {
    const key = m.userData.key;
    m.visible = compare && L === compare.base ? compare.showDel && compare.del.has(key)
      : (!compare || L === compare.head) && L.visible && classes.get(m.userData.cls)?.on !== false && !hidden.has(key) && !lookHide.has(key) && !seqHide.has(key) && (!isoSet || isoSet.has(key));
  }
  computeAnchors(); if (wantEdges()) refreshEdges(); redraw();
}
const baseMat = m => appear === 'mono' ? matMono : appear === 'hidden' || appear === 'blue' ? (m.userData.base === matGlass ? matHLGlass : matHL) : m.userData.base;
function paint() {
  for (const L of views) for (const m of L.meshes.values()) {
    const key = m.userData.key;
    m.material = sel.has(key) ? matSel
      : compare && L === compare.head ? (compare.add.has(key) ? matAdd : compare.mod.has(key) ? matMod : matGhost)
      : compare && L === compare.base ? matDel
      : xray ? matX : L.ghost ? matGhost : (seqMat.get(key) || lookMat(key) || baseMat(m));
  }
  refreshEdges(); redraw();
}
/* edges: one merged LineSegments per model, rebuilt from cached per-element edges when visibility changes */
const wantEdges = () => appear !== 'shaded';
let edgeTimer = 0;
function refreshEdges() { cancelAnimationFrame(edgeTimer); edgeTimer = requestAnimationFrame(buildEdges); }
function buildEdges() {
  for (const L of views) {
    if (L.edges) { L.group.remove(L.edges); L.edges.geometry.dispose(); L.edges = null; }
    if (!wantEdges() || !L.visible || (compare && L === compare.base)) continue;
    const parts = []; let n = 0;
    for (const m of L.meshes.values()) {
      if (!m.visible) continue;
      if (!m.userData.edges) m.userData.edges = new THREE.EdgesGeometry(m.geometry, 30).attributes.position.array;
      const ea = edgesOf(m); parts.push(ea); n += ea.length;
    }
    if (!n) continue;
    const arr = new Float32Array(n); let o = 0; for (const p of parts) { arr.set(p, o); o += p.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    L.edges = new THREE.LineSegments(g, L.ghost ? lmGhost : appear === 'mono' ? lmMono : appear === 'blue' ? lmBlue : lmDark); L.edges.matrixAutoUpdate = false;
    L.group.add(L.edges);
  }
  redraw();
}
function setAppear(a) { appear = a; store.set('appear', a); $('appear').value = a; paint(); }
function setSel(keys, how = 'replace') {
  if (how === 'replace') sel = new Set(keys);
  else for (const k of keys) { if (how === 'add') sel.add(k); else if (how === 'remove') sel.delete(k); else if (how === 'toggle') sel.has(k) ? sel.delete(k) : sel.add(k); }
  const first = [...sel][0]; if (first) { const L = parseKey(first).L; if (L && L.k !== lastSelK) { lastSelK = L.k; expandedK = L.k; if (L.role === 'view') active = L; renderView(); } } else lastSelK = null;
  if (cEdit && !$('p-cmts').hidden) renderComments();
  revealSoon(); if (!$('p-find').hidden && document.activeElement?.closest?.('#p-find') == null) renderFind();
  paint(); updateSelUI(); renderProps();
}
function updateSelUI() {
  ['fitsel','hide','iso','cmt'].forEach(b => $(b).disabled = !sel.size); $('mv').disabled = !sel.size && !moves.size; if (!$('mvpanel').hidden) renderMovePanel();
  document.querySelectorAll('.tree [data-key]').forEach(el => el.parentElement.classList.toggle('sel', sel.has(el.dataset.key)));
}
$('fit').onclick = () => fitAll(); $('fitsel').onclick = fitSel;
$('hide').onclick = () => { sel.forEach(k => hidden.add(k)); sel = new Set(); paint(); applyVis(); updateSelUI(); renderProps(); };
$('iso').onclick = () => { if (!sel.size) return; isoSet = new Set(sel); applyVis(); fitSel(); };
$('reset').onclick = () => { hidden.clear(); isoSet = null; classes.forEach(c => c.on = true); renderClasses(); applyVis(); };
$('xray').onclick = () => { xray = !xray; $('xray').classList.toggle('on', xray); paint(); };
$('appear').value = appear; $('appear').onchange = () => setAppear($('appear').value);
$('saveview').onclick = () => openSavePanel();
$('cmt').onclick = () => compose();

let navMode = 'sel';
function setMode(m) { navMode = m; ['sel','orb','pan'].forEach(k => $('m-'+k).classList.toggle('on', k === m)); controls.mouseButtons.LEFT = m === 'orb' ? THREE.MOUSE.ROTATE : m === 'pan' ? THREE.MOUSE.PAN : -1; }
['sel','orb','pan'].forEach(k => $('m-'+k).onclick = () => { setMeasure(null); setMode(k); });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(x, y) {
  const r = cv.getBoundingClientRect(); ndc.set((x-r.left)/r.width*2-1, -(y-r.top)/r.height*2+1); castRay(ndc);
  return ray.intersectObjects([...meshByKey.values()].filter(m => m.visible), false).find(h => !clipped(h.point)) || null;
}
/* ---------- custom orbit (pivot = selection centre, else point under cursor) + relative zoom ---------- */
controls.enableRotate = false;   // we orbit ourselves so the pivot can move without the view jumping
let orbit = null, pivotSprite = null, touchIds = new Set();
const UP = new THREE.Vector3(0,1,0);
function isRotateGesture(e) {
  const mod = e.ctrlKey || e.metaKey || e.shiftKey;
  if (e.pointerType === 'touch') return touchIds.size === 1;
  if (e.button === 2) return !mod;
  if (e.button === 1) return mod;
  if (e.button === 0) return controls.mouseButtons.LEFT === THREE.MOUSE.ROTATE && !mod;
  return false;
}
function pivotFor(x, y) {
  if (sel.size) { const b = boxOf([...sel].filter(k => meshByKey.get(k)?.visible)); if (!b.isEmpty()) return b.getCenter(new THREE.Vector3()); }
  const h = pick(x, y); if (h) return h.point.clone();
  return controls.target.clone();
}
function orbitBy(p, yaw, pitch) {
  camera.updateMatrixWorld();
  const qy = new THREE.Quaternion().setFromAxisAngle(UP, yaw), r = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const both = new THREE.Quaternion().setFromAxisAngle(r, pitch).premultiply(qy);
  const rot = q => [camera.position.clone().sub(p).applyQuaternion(q).add(p), controls.target.clone().sub(p).applyQuaternion(q).add(p)];
  let [pos, tgt] = rot(both);
  if (Math.abs(tgt.clone().sub(pos).normalize().y) > 0.995) [pos, tgt] = rot(qy);
  camera.position.copy(pos); controls.target.copy(tgt); camera.lookAt(tgt); controls.update(); redraw();
}
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch') touchIds.add(e.pointerId);
  if (e.pointerType === 'touch' && touchIds.size > 1) { orbit = null; hidePivot(); return; }
  if (!views.length || !isRotateGesture(e)) return;
  tween = null;
  orbit = {id:e.pointerId, x:e.clientX, y:e.clientY, p:pivotFor(e.clientX, e.clientY)};
  showPivot(orbit.p);
});
addEventListener('pointermove', e => {
  if (!orbit || e.pointerId !== orbit.id) return;
  const dx = e.clientX - orbit.x, dy = e.clientY - orbit.y; orbit.x = e.clientX; orbit.y = e.clientY;
  const k = 2*Math.PI / Math.max(cv.clientHeight, 300);
  if (projMode === 'auto' && ortho && (dx || dy)) setOrtho(false);
  orbitBy(orbit.p, -dx*k, -dy*k);
});
const endOrbit = e => { if (e.pointerType === 'touch') touchIds.delete(e.pointerId); if (orbit && e.pointerId === orbit.id) { orbit = null; hidePivot(); } };
addEventListener('pointerup', endOrbit); addEventListener('pointercancel', endOrbit);
function showPivot(p) { hidePivot(); pivotSprite = dot(p, dotTex, 6); scene.add(pivotSprite); redraw(); }
function hidePivot() { if (pivotSprite) { scene.remove(pivotSprite); pivotSprite.material.dispose(); pivotSprite = null; redraw(); } }
/* wheel: move along the cursor ray by a fraction of the distance to what is under it — never past it */
stage.addEventListener('wheel', e => {
  if (e.target !== cv || !views.length) return;
  if (walk) { e.preventDefault(); e.stopPropagation(); walkWheel(e); return; }
  e.preventDefault(); e.stopPropagation(); tween = null;
  if (ortho) return orthoWheel(e);
  const h = pick(e.clientX, e.clientY), dir = ray.ray.direction.clone();
  let d;
  if (h) d = h.distance;
  else if (sel.size) { const b = boxOf([...sel].filter(k => meshByKey.get(k)?.visible)); d = b.isEmpty() ? 0 : Math.max(b.distanceToPoint(camera.position), b.getSize(new THREE.Vector3()).length()*0.05); }
  if (!d) d = camera.position.distanceTo(controls.target);
  d = Math.max(d, 0.02);
  const px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaMode === 2 ? e.deltaY*400 : e.deltaY, n = Math.min(Math.abs(px)/100, 3) || 1, f = e.ctrlKey ? 0.12 : 0.2;
  const move = px < 0 ? d * (1 - Math.pow(1 - f, n)) : -d * (Math.pow(1 + f, n) - 1);
  camera.position.addScaledVector(dir, move);
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const depth = Math.max((d - move) * Math.max(fwd.dot(dir), 0.2), 0.02);
  controls.target.copy(camera.position).addScaledVector(fwd, depth);
  camera.near = Math.min(Math.max(depth/300, 0.0005), 0.5); camera.far = Math.max(camera.far, depth*60); camera.updateProjectionMatrix();
  controls.update(); redraw();
}, {capture:true, passive:false});
let drag = null, lastMid = 0;
cv.addEventListener('pointerdown', e => {
  if (e.button === 1) { const t = performance.now(); if (t - lastMid < 350) fitAll(); lastMid = t; return; }
  if (e.button === 0) drag = {x:e.clientX, y:e.clientY, box:false};
});
cv.addEventListener('pointermove', e => {
  if (!drag || navMode !== 'sel' || measureMode || sheetPick) return;
  const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
  if (!drag.box && Math.hypot(dx,dy) > 6) drag.box = true;
  if (drag.box) { const r = stage.getBoundingClientRect(), rb = $('rubber'); rb.hidden = false; rb.classList.toggle('cross', dx < 0); Object.assign(rb.style, {left:Math.min(e.clientX,drag.x)-r.left+'px', top:Math.min(e.clientY,drag.y)-r.top+'px', width:Math.abs(dx)+'px', height:Math.abs(dy)+'px'}); }
});
addEventListener('pointerup', e => {
  if (!drag || e.button !== 0) return;
  const d = drag; drag = null; $('rubber').hidden = true; if (!views.length) return;
  const how = e.ctrlKey || e.metaKey ? 'add' : e.shiftKey ? 'remove' : 'replace';
  if (d.box) return boxSelect(d.x, d.y, e.clientX, e.clientY, e.clientX < d.x, how);
  if (Math.hypot(e.clientX-d.x, e.clientY-d.y) > 6 || e.target !== cv) return;
  if (sheetPick) { sheetPickClick(e.clientX, e.clientY); return; }
  if (framePick) { framePickClick(e.clientX, e.clientY); return; }
  if (XF.pick) { xfClick(e.clientX, e.clientY); return; }
  if (measureMode) { measureClick(e.clientX, e.clientY); return; }
  const h = pick(e.clientX, e.clientY);
  if (pickFace) { pickFace = false; cv.classList.remove('picking'); if (h?.face) { const fn = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (fn.dot(ray.ray.direction) > 0) fn.negate(); const n = fn.negate(); addSection('face', n.toArray(), n.dot(h.point) - 0.001); toast('Section placed on the face — use its slider to move it'); } else toast('No face there — try again from the Sections panel'); return; }
  if (h) setSel([h.object.userData.key], how === 'add' ? 'toggle' : how); else if (how === 'replace') setSel([]);
});
cv.addEventListener('dblclick', e => { const h = pick(e.clientX, e.clientY); if (!h) return; const dl = h.point.clone().sub(controls.target); flyTo(camera.position.clone().add(dl), h.point.clone()); });
function boxSelect(x0, y0, x1, y1, crossing, how) {
  const r = cv.getBoundingClientRect(), L = Math.min(x0,x1)-r.left, R = Math.max(x0,x1)-r.left, T = Math.min(y0,y1)-r.top, B = Math.max(y0,y1)-r.top, v = new THREE.Vector3(), out = [];
  for (const m of meshByKey.values()) {
    if (!m.visible) continue; const bb = m.userData.wb; if (boxClipped(bb)) continue;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity, behind = false;
    for (let i = 0; i < 8; i++) { v.set(i&1?bb.max.x:bb.min.x, i&2?bb.max.y:bb.min.y, i&4?bb.max.z:bb.min.z).project(camera); if (v.z > 1) { behind = true; break; } const sx = (v.x+1)/2*r.width, sy = (1-v.y)/2*r.height; a = Math.min(a,sx); b = Math.max(b,sx); c = Math.min(c,sy); d = Math.max(d,sy); }
    if (behind) continue;
    if (crossing ? (b >= L && a <= R && d >= T && c <= B) : (a >= L && b <= R && c >= T && d <= B)) out.push(m.userData.key);
  }
  setSel(out, how);
}
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey || !views.length || $('lb').open || $('shdlg').open) return;
  const k = e.key.toLowerCase();
  if (k === 'escape' && sheetPick) { stopSheetPick(true); return; }
  if (k === 'escape' && framePick) { stopFramePick(); toast('Cancelled'); return; }
  if (measureMode === 'dist' && (k === 'x' || k === 'y' || k === 'z')) { setAxLock(axLock === k ? null : k); return; }
  if (k === 'o') { toggleOrtho(); return; }
  if (k === 'escape' && XF.pick) { XF.pick = null; XF.pts = []; cv.classList.remove('picking'); xfDraw(); renderXf(); return; }
  if (k === 'escape' && measureMode) { if (mPts.length || mFace) { mPts = []; mFace = null; updatePreview(null); } else setMeasure(null); return; }
  if (k === 'm') return setMeasure(measureMode === 'dist' ? null : 'dist');
  if (k === 'escape') setSel([]); else if (k === 'f') fitSel(); else if (k === 'h' && sel.size) $('hide').click(); else if (k === 'i' && sel.size) $('iso').click();
  else if (k === 'r') $('reset').click(); else if (k === 'x') $('xray').click(); else if (k === 'c' && sel.size) { e.preventDefault(); compose(); }
});
let sceneBox = null;
/* ---------- section planes: keep the side where n·p >= d; slider 0 = nothing cut, 1 = all cut ---------- */
let sections = [], secSeq = 0, showPlanes = store.get('showPlanes', true), pickFace = false;
const SEC_KINDS = {top:{name:'Horizontal', n:[0,-1,0]}, front:{name:'Front–back', n:[0,0,-1]}, side:{name:'Left–right', n:[-1,0,0]}};
const allMats = () => [matOpaque, matGlass, matSel, matX, matGhost, matMono, matHL, matHLGlass, matAdd, matMod, matDel, lmDark, lmMono, lmGhost, lmBlue, ...lookMatCache.values()];
function secRange(n) { const b = sceneBox && !sceneBox.isEmpty() ? sceneBox : new THREE.Box3(new THREE.Vector3(-1,-1,-1), new THREE.Vector3(1,1,1)); let lo = Infinity, hi = -Infinity; for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); const d = n.dot(_c); lo = Math.min(lo,d); hi = Math.max(hi,d); } return [lo, hi]; }
function addSection(kind, n, d, name) {
  n = new THREE.Vector3(...n).normalize(); const [lo, hi] = secRange(n);
  const s = {id:++secSeq, kind, name: name || (SEC_KINDS[kind]?.name || 'From face') + ' ' + (sections.filter(x => x.kind === kind).length + 1), n, d: d ?? (lo + (hi-lo)*0.5), on:true, plane:new THREE.Plane(), helper:null};
  sections.push(s); applyPlanes(); $('secpanel').classList.add('open');
}
function applyPlanes() {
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
function planeGizmo(s) {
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
function renderSections() {
  const on = sections.filter(s => s.on).length;
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ')' : '');
  $('seclist').innerHTML = sections.map(s => { const [lo, hi] = secRange(s.n), v = hi > lo ? Math.round((s.d - lo)/(hi - lo)*1000) : 0;
    return '<div class="secrow" data-s="' + s.id + '"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name"><input type="range" min="0" max="1000" value="' + v + '" data-sa="pos" aria-label="Section position"><button data-sa="flip" title="Flip which side is kept">⇄</button><button data-sa="rm" title="Delete section" class="danger">✕</button></div>'; }).join('') || '<p class="mute" style="margin:4px 0">No section planes yet.</p>';
  $('secshow').checked = showPlanes;
}
$('secbtn').onclick = () => $('secpanel').classList.toggle('open');
$('secpanel').addEventListener('click', e => {
  const t = e.target, row = t.closest('.secrow'), s = row && sections.find(x => x.id === +row.dataset.s), a = t.dataset.sa, add = t.dataset.add;
  if (add === 'face') { pickFace = true; cv.classList.add('picking'); toast('Click a face in the model to place a section parallel to it'); return; }
  if (add) { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); return addSection(add, new THREE.Vector3(...SEC_KINDS[add].n).applyQuaternion(FQ).toArray()); }
  if (t.id === 'secoff') { const any = sections.some(x => x.on); sections.forEach(x => x.on = !any); return applyPlanes(); }
  if (t.id === 'secclear') { sections.forEach(x => x.helper && scene.remove(x.helper)); sections = []; return applyPlanes(); }
  if (!s) return;
  if (a === 'flip') { s.n.negate(); s.d = -s.d; applyPlanes(); }
  else if (a === 'rm') { if (s.helper) scene.remove(s.helper); sections = sections.filter(x => x !== s); applyPlanes(); }
});
$('secpanel').addEventListener('input', e => {
  const t = e.target, row = t.closest('.secrow'), s = row && sections.find(x => x.id === +row.dataset.s);
  if (t.id === 'secshow') { showPlanes = t.checked; store.set('showPlanes', showPlanes); return applyPlanes(); }
  if (!s) return;
  if (t.dataset.sa === 'pos') { const [lo, hi] = secRange(s.n); s.d = lo + (hi-lo) * (+t.value/1000); s.plane.constant = -s.d; if (s.helper) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; } computeAnchors(); redraw(); }
  else if (t.dataset.sa === 'name') s.name = t.value;
  else if (t.dataset.sa === 'on') { s.on = t.checked; applyPlanes(); }
});
function section() { applyPlanes(); }

