'use strict';
/* sections/cut.js: section cut faces and hatch */

function cutAtSheet(s) {
  if (!anchor || !s.align) return;
  const n0 = sections.length;
  const M = sheetWorldL(s), P0 = new THREE.Vector3().setFromMatrixPosition(M);
  if (s.align.kind === 'plan') { addSection('top', [0,-1,0], -(P0.y + 1.2192), 'Plan cut · ' + sheetLabel(s)); toast("Model cut 4'-0\" above the sheet — drag its slider in Sections to move it"); }
  else { const n = V(s.align.N).transformDirection(anchor).negate(); addSection('face', n.toArray(), n.dot(P0) - 0.01, 'Sheet cut · ' + sheetLabel(s)); toast('Model cut at the sheet plane — use Flip in Sections to keep the other side'); }
  const sec = sections[sections.length - 1];
  if (sections.length > n0 && sec) { linkSheet(s, sec, true); toast('New section “' + sec.name + '” at ' + sheetLabel(s) + ' — drag its arrows and the sheet moves with it'); }
}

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
    if (CUT.mode === 'elem') { cutFillSync(secs, planes); draw(cutFillScene, camera); }
    else for (const s of secs) {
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
  
  { const sp = $('sxw-sp'); if (sp) { sp.value = String(CUT.sp); sp.onchange = e => cutSet('sp', +e.target.value); } }
  cutLook();
}

const hex3 = h => { const n = parseInt(String(h).replace('#', ''), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

function cutLook() {
  cutCapMat.map?.dispose(); cutCapMat.map = null; cutCapMat.color.set(CUT.fill);
  const pr = renderer.getPixelRatio();
  HU.uHM.value = CUT.mode === 'hatch' ? 1 : CUT.mode === 'cross' ? 2 : 0; HU.uSp.value = (+CUT.sp || 8) * pr; HU.uLw.value = Math.max(1, pr); HU.uLn.value.copy(hex3(CUT.line));
  cutCapMat.needsUpdate = true; redraw();
}

/* ================= cut fill in each element's colour (Fill › By element colour) =================
   The stencil caps above fill every cut with one colour. Here each cut element's outline is built on the CPU instead:
   its triangles meeting the plane (secSegs in measure/snap-engine.js) are chained into closed loops, holes found by
   containment, triangulated, and filled with the colour the element shows now, so a Colours profile carries into the cut.
   Rebuilt only when the planes, the visible elements or their materials change. */
let cutFillScene = null, cutFillSig = '';
const cutFillMats = new Map();

function cutElemColour(m) {
  const mt = Array.isArray(m.material) ? m.material[0] : m.material;
  if (mt?.vertexColors && m.geometry.attributes.color) { const c = m.geometry.attributes.color; return new THREE.Color().setRGB(c.getX(0), c.getY(0), c.getZ(0)).getHex(); }
  return mt?.color ? mt.color.getHex() : 0xcfd5dc;
}

function cutLoops(S, u, v, tol) {   // segments (6 floats each, world) → closed 2D loops on the plane
  const key = (x, y) => Math.round(x / tol) + ',' + Math.round(y / tol), adj = new Map(), pts = [];
  for (let i = 0; i < S.length; i += 6) {
    const a = [S[i]*u.x + S[i+1]*u.y + S[i+2]*u.z, S[i]*v.x + S[i+1]*v.y + S[i+2]*v.z], b = [S[i+3]*u.x + S[i+4]*u.y + S[i+5]*u.z, S[i+3]*v.x + S[i+4]*v.y + S[i+5]*v.z];
    const ka = key(...a), kb = key(...b); if (ka === kb) continue;
    if (!adj.has(ka)) { adj.set(ka, []); pts[ka] = a; } if (!adj.has(kb)) { adj.set(kb, []); pts[kb] = b; }
    adj.get(ka).push(kb); adj.get(kb).push(ka);
  }
  const used = new Set(), loops = [], ek = (p, q) => p < q ? p + '|' + q : q + '|' + p;
  for (const [k0, nb0] of adj) for (const k1 of nb0) {
    if (used.has(ek(k0, k1))) continue;
    const loop = [pts[k0]]; let prev = k0, cur = k1; used.add(ek(k0, k1));
    for (let n = 0; n < 100000 && cur !== k0; n++) {
      loop.push(pts[cur]); const nx = adj.get(cur).find(k => k !== prev && !used.has(ek(cur, k))); if (nx == null) break;
      used.add(ek(cur, nx)); prev = cur; cur = nx;
    }
    if (cur === k0 && loop.length > 2) loops.push(loop);
  }
  return loops;
}

const cutArea = L => { let a = 0; for (let i = 0, j = L.length - 1; i < L.length; j = i++) a += (L[j][0] - L[i][0]) * (L[j][1] + L[i][1]); return a / 2; };
const cutInside = (p, L) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) if ((L[i][1] > p[1]) !== (L[j][1] > p[1]) && p[0] < (L[j][0] - L[i][0]) * (p[1] - L[i][1]) / (L[j][1] - L[i][1]) + L[i][0]) c = !c; return c; };

function cutFillSync(secs, planes) {
  if (!cutFillScene) cutFillScene = new THREE.Scene();
  const ms = [...meshByKey.values()].filter(m => m.visible && m.userData.wb);
  const sig = secs.map(s => s.n.toArray().join(',') + ':' + s.d).join('|') + '#' + ms.length + '#' + ms.reduce((t, m) => t + ((Array.isArray(m.material) ? m.material[0] : m.material)?.id || 0), 0) + '#' + planes.length;
  if (sig === cutFillSig) return; cutFillSig = sig;
  for (const o of [...cutFillScene.children]) { cutFillScene.remove(o); o.geometry.dispose(); o.material.dispose(); }
  const tol = Math.max(secSize(), 1) * 1e-6, eps = Math.max(secSize(), 1) * 2e-5;
  for (const s of secs) {
    const {u, v} = cvBasis(s.n), byCol = new Map(), others = planes.filter(p => p !== s.plane);
    for (const m of ms) {
      const wb = m.userData.wb, c = wb.getCenter(new THREE.Vector3()), r = wb.getSize(new THREE.Vector3()).length() / 2; if (Math.abs(s.n.dot(c) - s.d) > r) continue;
      const S = secSegs(m, s.plane); if (!S.length) continue;
      const loops = cutLoops(S, u, v, tol); if (!loops.length) continue;
      /* even-odd: a loop inside an odd number of others is a hole of the smallest one holding it */
      const info = loops.map(L => ({L, a:Math.abs(cutArea(L))})).sort((p, q) => q.a - p.a);
      for (const it of info) { const hold = info.filter(o => o !== it && o.a > it.a && cutInside(it.L[0], o.L)); it.depth = hold.length; it.par = hold.sort((p, q) => p.a - q.a)[0] || null; }
      const tris = byCol.get(cutElemColour(m)) || []; byCol.set(cutElemColour(m), tris);
      for (const it of info) {
        if (it.depth % 2) continue;
        const holes = info.filter(h => h.par === it && h.depth % 2).map(h => h.L.map(p => new THREE.Vector2(...p)));
        const cont = it.L.map(p => new THREE.Vector2(...p)); let fs; try { fs = THREE.ShapeUtils.triangulateShape(cont, holes); } catch { continue; }
        const all = cont.concat(...holes);
        for (const f of fs) for (const i of f) { const p = all[i]; tris.push(u.x*p.x + v.x*p.y - s.n.x*eps + s.n.x*s.d, u.y*p.x + v.y*p.y - s.n.y*eps + s.n.y*s.d, u.z*p.x + v.z*p.y - s.n.z*eps + s.n.z*s.d); }
      }
    }
    for (const [col, tris] of byCol) {
      if (!tris.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
      let mt = cutFillMats.get(col); if (!mt) { mt = new THREE.MeshBasicMaterial({color:col, side:THREE.DoubleSide}); cutFillMats.set(col, mt); }
      const msh = new THREE.Mesh(g, mt.clone()); msh.material.clippingPlanes = others; msh.raycast = () => {}; cutFillScene.add(msh);
    }
  }
}
