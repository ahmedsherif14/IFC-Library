'use strict';
/* sections/cut.js: section cut faces and hatch */

let cutLook = cutLook_0;

function cutAtSheet_0(s) {
  if (!anchor || !s.align) return;
  const M = sheetWorldL(s), P0 = new THREE.Vector3().setFromMatrixPosition(M);
  if (s.align.kind === 'plan') { addSection('top', [0,-1,0], -(P0.y + 1.2192), 'Plan cut · ' + sheetLabel(s)); toast("Model cut 4'-0\" above the sheet — drag its slider in Sections to move it"); }
  else { const n = V(s.align.N).transformDirection(anchor).negate(); addSection('face', n.toArray(), n.dot(P0) - 0.01, 'Sheet cut · ' + sheetLabel(s)); toast('Model cut at the sheet plane — use Flip in Sections to keep the other side'); }
}

function cutAtSheet(s) { const f = cutAtSheet_0; const n0 = sections.length; f(s); const sec = sections[sections.length - 1]; if (sections.length > n0 && sec) { linkSheet(s, sec, true); toast('New section “' + sec.name + '” at ' + sheetLabel(s) + ' — drag its arrows and the sheet moves with it'); } }

/* cut faces: fill where a plane cuts through solids (stencil), solid or hatched */
let CUT;

function wire_sections_cut() {
  CUT = Object.assign({mode:'off', fill:'#cfd5dc', line:'#3f4b5b'}, store.get('secCut', {}));
  cutBack = stOp(THREE.BackSide, THREE.IncrementWrapStencilOp);
  cutFront = stOp(THREE.FrontSide, THREE.DecrementWrapStencilOp);
  cutScene = new THREE.Scene();
  cutCap = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), cutCapMat);
}

const stOp = (side, op) => new THREE.MeshBasicMaterial({side, colorWrite:false, depthWrite:false, depthTest:false, stencilWrite:true, stencilFunc:THREE.AlwaysStencilFunc, stencilFail:op, stencilZFail:op, stencilZPass:op});

let cutBack, cutFront;

const cutCapMat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide, stencilWrite:true, stencilRef:0, stencilFunc:THREE.NotEqualStencilFunc, stencilFail:THREE.ReplaceStencilOp, stencilZFail:THREE.ReplaceStencilOp, stencilZPass:THREE.ReplaceStencilOp});

let cutScene, cutCap;

let cutCam = null, cutBusy = false;

function cutLook_0() {
  cutCapMat.map?.dispose(); cutCapMat.map = null;
  if (CUT.mode === 'hatch' || CUT.mode === 'cross') {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.fillStyle = CUT.fill; x.fillRect(0, 0, 64, 64); x.strokeStyle = CUT.line; x.lineWidth = 3;
    const ln = (a, b, cc, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(cc, d); x.stroke(); };
    for (const o of [-64, 0, 64]) { ln(o, 64, o + 64, 0); if (CUT.mode === 'cross') ln(o, 0, o + 64, 64); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; cutCapMat.map = t; cutCapMat.color.set('#ffffff');
  } else cutCapMat.color.set(CUT.fill);
  cutCapMat.needsUpdate = true; redraw();
}

function cutSet(k, v) { CUT[k] = v; store.set('secCut', CUT); cutLook(); }

function drawCuts(draw) {
  const planes = activePlanes.slice(), secs = sections.filter(s => planes.includes(s.plane)); if (!secs.length || !views.length) return;
  if (!cutCam) cutCam = camera.clone(); cutCam.copy(camera);
  const groups = new Set(views.map(L => L.group)), hid = [];
  for (const o of scene.children) if (o.visible && !groups.has(o)) { o.visible = false; hid.push(o); }
  for (const g of groups) g.traverse(o => { if (o.visible && (o.isLine || o.isPoints || o.isSprite)) { o.visible = false; hid.push(o); } });
  const ac = renderer.autoClear, ov = scene.overrideMaterial, size = Math.max(secSize(), 1) * 3, step = Math.max(secSize(), 1) / 160;
  renderer.autoClear = false;
  try {
    for (const s of secs) {
      renderer.clearStencil();
      cutBack.clippingPlanes = cutFront.clippingPlanes = [s.plane];
      scene.overrideMaterial = cutBack; draw(scene, cutCam);
      scene.overrideMaterial = cutFront; draw(scene, cutCam);
      scene.overrideMaterial = ov;
      cutCapMat.clippingPlanes = planes.filter(p => p !== s.plane);
      cutCap.position.copy(secCenter(s)); cutCap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.n.clone().normalize()); cutCap.scale.set(size, size, 1); cutCap.updateMatrixWorld();
      if (cutCapMat.map) cutCapMat.map.repeat.set(size / step / 8, size / step / 8);
      draw(cutScene, camera);
    }
  } finally { scene.overrideMaterial = ov; renderer.autoClear = ac; for (const o of hid) o.visible = true; }
}

/* ================= every frame: section cut faces, and the move handles kept the same size on screen ================= */
let cutOKv = null;

const cutOK = () => cutOKv ??= (() => { try { return !!renderer.getContext().getContextAttributes?.()?.stencil; } catch { return false; } })();

/* ================= cut hatch: crisp 45° lines in screen pixels ================= */
const HU = {uHM:{value:0}, uSp:{value:8}, uLn:{value:new THREE.Vector3(0.25, 0.29, 0.36)}, uLw:{value:1}};

function wire_sections_cut_2() {
  CUT.sp = +CUT.sp || 8;
  cutCapMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, HU);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHM; uniform float uSp; uniform vec3 uLn; uniform float uLw;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (uHM > 0.5) { float h = step(mod(gl_FragCoord.x + gl_FragCoord.y, uSp), uLw); if (uHM > 1.5) h = max(h, step(mod(gl_FragCoord.x - gl_FragCoord.y + 4096.0, uSp), uLw)); gl_FragColor.rgb = mix(gl_FragColor.rgb, uLn, h); }');
  };
  cutCapMat.customProgramCacheKey = () => 'cuthatch';
  cutLook = cutLook_1;
  { const sp = $('sxw-sp'); if (sp) { sp.value = String(CUT.sp); sp.onchange = e => cutSet('sp', +e.target.value); } }
  cutLook();
}

const hex3 = h => { const n = parseInt(String(h).replace('#', ''), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

function cutLook_1() {
  cutCapMat.map?.dispose(); cutCapMat.map = null; cutCapMat.color.set(CUT.fill);
  const pr = renderer.getPixelRatio();
  HU.uHM.value = CUT.mode === 'hatch' ? 1 : CUT.mode === 'cross' ? 2 : 0; HU.uSp.value = (+CUT.sp || 8) * pr; HU.uLw.value = Math.max(1, pr); HU.uLn.value.copy(hex3(CUT.line));
  cutCapMat.needsUpdate = true; redraw();
}
