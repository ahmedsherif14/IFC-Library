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
  CUT = Object.assign({mode:'off', fill:'#cfd5dc', line:'#3f4b5b', ol:false, olc:'#1f2937', olw:2}, store.get('secCut', {}));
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
      if (CUT.mode !== 'lines') draw(cutScene, camera);
    }
    if (CUT.mode === 'lines' || CUT.ol) cutOutline(draw, secs, planes);
  } finally { scene.overrideMaterial = ov; renderer.autoClear = ac; for (const o of hid) o.visible = true; }
}

/* ================= cut outline (round 34): the edge of every cut, in its own colour and weight =================
   The cut shapes are drawn white into an off-screen mask (with the model's depth, so nearer parts still hide them),
   then one full-screen pass draws the mask's inner edge, CUT.olw pixels wide, over the view. */
let cutRT = null, cutEdge = null, cutEdgeScene = null, cutEdgeCam = null;
const cutDepthMat = new THREE.MeshBasicMaterial({colorWrite:false});
const cutMaskMat = new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide, stencilWrite:true, stencilRef:0, stencilFunc:THREE.NotEqualStencilFunc, stencilFail:THREE.ReplaceStencilOp, stencilZFail:THREE.ReplaceStencilOp, stencilZPass:THREE.ReplaceStencilOp});

function cutOutline(draw, secs, planes) {
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (!cutRT) cutRT = new THREE.WebGLRenderTarget(sz.x, sz.y, {depthBuffer:true, stencilBuffer:true});
  else if (cutRT.width !== sz.x || cutRT.height !== sz.y) cutRT.setSize(sz.x, sz.y);
  if (!cutEdge) {
    cutEdgeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cutEdgeScene = new THREE.Scene();
    cutEdge = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms:{tMask:{value:null}, uPx:{value:new THREE.Vector2()}, uW:{value:2}, uCol:{value:new THREE.Color()}},
      vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader:'uniform sampler2D tMask; uniform vec2 uPx; uniform float uW; uniform vec3 uCol; varying vec2 vUv;\n' +
        'void main(){ if (texture2D(tMask, vUv).r < 0.5) discard; float e = 0.0;\n' +
        ' for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; vec2 d = vec2(cos(a), sin(a)) * uPx;\n' +
        '  for (int r = 1; r <= 8; r++) { if (float(r) > uW) break; if (texture2D(tMask, vUv + d * float(r)).r < 0.5) e = 1.0; } }\n' +
        ' if (e < 0.5) discard; gl_FragColor = vec4(uCol, 1.0); }',
      depthTest:false, depthWrite:false, transparent:false}));
    cutEdge.frustumCulled = false; cutEdgeScene.add(cutEdge);
  }
  const prev = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ov = scene.overrideMaterial, capMat = cutCap.material;
  try {
    renderer.setRenderTarget(cutRT); renderer.setClearColor(0x000000, 0); renderer.clear(true, true, true);
    cutDepthMat.clippingPlanes = planes; scene.overrideMaterial = cutDepthMat; draw(scene, cutCam);
    cutCap.material = cutMaskMat;
    for (const s of secs) {
      renderer.clearStencil();
      cutBack.clippingPlanes = cutFront.clippingPlanes = [s.plane];
      scene.overrideMaterial = cutBack; draw(scene, cutCam);
      scene.overrideMaterial = cutFront; draw(scene, cutCam);
      scene.overrideMaterial = ov;
      cutMaskMat.clippingPlanes = planes.filter(p => p !== s.plane);
      const size = Math.max(secSize(), 1) * 3;
      cutCap.position.copy(secCenter(s)); cutCap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.n.clone().normalize()); cutCap.scale.set(size, size, 1); cutCap.updateMatrixWorld();
      draw(cutScene, camera);
    }
  } finally { scene.overrideMaterial = ov; cutCap.material = capMat; renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); }
  const U = cutEdge.material.uniforms; U.tMask.value = cutRT.texture; U.uPx.value.set(1 / sz.x, 1 / sz.y); U.uW.value = Math.max(1, Math.min(8, (+CUT.olw || 2) * renderer.getPixelRatio())); U.uCol.value.set(CUT.olc || '#1f2937');
  draw(cutEdgeScene, cutEdgeCam);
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
