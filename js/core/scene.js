'use strict';
/* core/scene.js: three.js scene, camera, renderer, fit / fly, view directions */

/* ================= 3D scene ================= */
let cv, stage;

function wire_core_scene() {
  cv = $('cv');
  stage = $('stage');
  renderer = new THREE.WebGLRenderer({canvas:cv, antialias:true, alpha:true, stencil:true});
     /* stencil: for filled section cuts (round 15) */
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.localClippingEnabled = true;
  camera.position.set(20,15,20);
  controls = new OrbitControls(camera, cv);
  controls.enableDamping = true;
  controls.dampingFactor = 0.15;
  controls.zoomToCursor = true;
  controls.screenSpacePanning = true;
  controls.mouseButtons = {LEFT:-1, MIDDLE:THREE.MOUSE.PAN, RIGHT:THREE.MOUSE.ROTATE};
  cv.addEventListener('contextmenu', e => e.preventDefault());
  scene.add(hemi);
  sun.position.set(30,50,20);
  scene.add(sun);
  matOpaque = mat({vertexColors:true, ...PO});
  matGlass = new THREE.MeshPhongMaterial({side:THREE.DoubleSide, clippingPlanes:activePlanes, vertexColors:true, transparent:true, opacity:0.4, depthWrite:false, specular:0x666666, shininess:90, ...SP, ...PO});
  matSel = mat({color:0xff2e7e, emissive:0x55001f});
  matX = mat({color:0x7fa9b8, transparent:true, opacity:0.1, depthWrite:false, ...SP});
  matGhost = mat({color:0xb4bec3, transparent:true, opacity:0.3, depthWrite:true, ...SP, ...PO});
  matMono = mat({color:0xeceae6, ...PO});
  matHL = new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide, clippingPlanes:activePlanes, ...PO});
  matHLGlass = new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide, clippingPlanes:activePlanes, transparent:true, opacity:0.5, depthWrite:false, ...SP, ...PO});
  lmDark = lineMat(0x1b2a30);
  lmMono = lineMat(0x4d5a60);
  lmGhost = lineMat(0xb4bec3);
  lmBlue = lineMat(0x1d4ed8);
  matAdd = mat({color:0x22b45a, emissive:0x0a3a1c});
  matMod = mat({color:0xf59e0b, emissive:0x3a2400});
  matDel = mat({color:0xe11d48, transparent:true, opacity:0.45, depthWrite:false, ...SP});
  meshByKey = new Map();
  sel = new Set();
  hidden = new Set();
  isoSet = null;
  classes = new Map();
  xray = false;
  appear = store.get('appear', 'shaded');
  expandedK = null;
  currentView = null;
  currentCoord = null;
  coordDocs = [];
  addOpen = false;
  viewsLoaded = false;
  coordsLoaded = false;
  ortho = false;
  orthoHH = 0;
  projMode = store.get('proj', 'persp');
  frame = {rx:0, ry:0, rz:0};
  framePick = false;
  axLock = null;
  showLegs = store.get('xyzLegs', false);
  libFilt = store.get('libFilt', {co: true, m: true});
  seqHide = new Set();
  seqMat = new Map();
  xpl = new Map();
  xplStamp = 0;
  walk = null;
  allCmts = [];
  team = store.get('team', ['Ahmed', 'Nesreen', 'Tony', 'Sohaila']);
  lookDocs = [];
  lookSel = '';
  lookChosen = false;
  lkDraft = null;
  legend = null;
  matOn = store.get('matOn', true);
  matBy = store.get('matBy', 'Material');
  matLocal = null;
  controls.addEventListener('change', redraw);
  ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();
  renderer.setAnimationLoop(now => {
    if (tween) { const k = tween.ms ? Math.min(1,(now-tween.s)/tween.ms) : 1, e = 1-(1-k)**3; camera.position.lerpVectors(tween.p0,tween.p1,e); controls.target.lerpVectors(tween.t0,tween.t1,e); if (k >= 1) tween = null; }
    const moved = controls.update();
    if (!tween && !moved && !dirty) return;
    dirty = false; orthoFrame(); renderer.render(scene, camera); drawCube(); drawPins();
  });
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
  flipY = new THREE.Matrix4().makeScale(1,-1,1);
  cubeM = new THREE.Matrix4();
}

let renderer;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45,1,0.05,5000);

let controls;

const hemi = new THREE.HemisphereLight(0xffffff,0xbdbdbd,2.0);

const sun = new THREE.DirectionalLight(0xffffff,1.1);

const mat = o => new THREE.MeshLambertMaterial({side:THREE.DoubleSide, clippingPlanes:activePlanes, ...o});

const SP = {forceSinglePass:true}, PO = {polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1};

let matOpaque, matGlass;

let matSel, matX;

let matGhost;

let matMono, matHL, matHLGlass;

const lineMat = c => new THREE.LineBasicMaterial({color:c, clippingPlanes:activePlanes, transparent:true, opacity:1});

let lmDark, lmMono, lmGhost, lmBlue;

let matAdd, matMod, matDel;

/* loaded models ("views"), keyed meshes "k:expressID" */
let lastSelK = null;

let views = [], active = null, anchor = null, kSeq = 0, compare = null;

let meshByKey, sel, hidden, isoSet, classes, xray, appear, expandedK, currentView, currentCoord, coordDocs, addOpen, viewsLoaded, coordsLoaded;

const parseKey = key => { const [k, id] = key.split(':'); return {L: views.find(v => v.k === +k), id: +id}; };

const keyOf = (L, id) => L.k + ':' + id;

/* upgrades state: projection, working frame, axis lock, temporary moves, colours */
let ortho, orthoHH, projMode, frame, framePick, axLock, showLegs;

const FQ = new THREE.Quaternion(), FQi = new THREE.Quaternion(), frameM = new THREE.Matrix4();

const moves = new Map(), moveIn = {x:'', y:'', z:'', r:''};

const lookMap = new Map(), lookHide = new Set(), lookMatCache = new Map();

/* more tools state (sequence, explode, walk, all comments, team) */
let libFilt;

let seqHide, seqMat, xpl, xplStamp, walk, allCmts, team;

let lookDocs, lookSel, lookChosen, lkDraft, legend, matOn, matBy, matLocal;

let dirty = true;

const redraw = () => { dirty = true; };

const resize = () => { const w = cv.clientWidth || stage.clientWidth, h = cv.clientHeight || stage.clientHeight; renderer.setSize(w,h,false); camera.aspect = w/Math.max(h,1); camera.updateProjectionMatrix(); window.__rescale?.(); redraw(); };

let ro;

let tween = null;

function flyTo(pos, tgt, ms = 380) { if (reduced) ms = 0; tween = {p0:camera.position.clone(), t0:controls.target.clone(), p1:pos.clone(), t1:tgt.clone(), s:performance.now(), ms}; }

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

function setView_0(v) { const dir = new THREE.Vector3(...VIEWS[v]).applyQuaternion(FQ).normalize(), dist = camera.position.distanceTo(controls.target); autoProj(v); if (v === 'home') return fitAll(dir); flyTo(controls.target.clone().add(dir.multiplyScalar(dist)), controls.target.clone()); }

const FACES = {front:[[0,0,1],[1,0,0],[0,1,0]], back:[[0,0,-1],[1,0,0],[0,1,0]], right:[[1,0,0],[0,0,1],[0,1,0]], left:[[-1,0,0],[0,0,1],[0,1,0]], top:[[0,1,0],[1,0,0],[0,0,1]], bottom:[[0,-1,0],[1,0,0],[0,0,1]]};

let flipY, cubeM;

function drawCube() { if ($('cube').hidden) return; cubeM.extractRotation(camera.matrixWorldInverse).multiply(frameM).premultiply(flipY).multiply(flipY); $('cubec').style.transform = 'translateZ(-60px) matrix3d(' + cubeM.elements.map(v => v.toFixed(5)).join(',') + ')'; }

function setView(v) { const f = setView_0; if (v === 'home') { const h = store.get(homeKey(), null); if (h) { autoProj(v); return flyTo(new THREE.Vector3(...h.pos), new THREE.Vector3(...h.target)); } } return f(v); }
