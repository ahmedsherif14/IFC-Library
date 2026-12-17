'use strict';
/* display/ambient.js: ambient occlusion shading */

/* ---------- ambient shading (screen-space ambient occlusion), drawn after the normal frame and multiplied over it ---------- */
const AO = {ok:null, why:'', rt:null, a:null, b:null, w:0, h:0, moving:false, sig:'', still:0, pr:null};

const aoQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), aoScene = new THREE.Scene(), aoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const aoPos = new THREE.ShaderMaterial({side:THREE.DoubleSide, clipping:true,
  vertexShader:'varying vec3 vV;\n#include <clipping_planes_pars_vertex>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\nvV = mvPosition.xyz;\n#include <clipping_planes_vertex>\n}',
  fragmentShader:'varying vec3 vV;\n#include <clipping_planes_pars_fragment>\nvoid main(){\n#include <clipping_planes_fragment>\nvec3 n = normalize(cross(dFdx(vV), dFdy(vV))); if (n.z < 0.0) n = -n;\ngl_FragColor = vec4(n, vV.z);\n}'});

const AO_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const aoSao = n => new THREE.ShaderMaterial({defines:{N:n}, depthTest:false, depthWrite:false,
  uniforms:{tND:{value:null}, invP:{value:new THREE.Matrix4()}, P:{value:new THREE.Matrix4()}, res:{value:new THREE.Vector2()}, radius:{value:0.6}, k:{value:0.7}, maxPx:{value:90}},
  vertexShader:AO_VS,
  fragmentShader:`varying vec2 vUv; uniform sampler2D tND; uniform mat4 invP, P; uniform vec2 res; uniform float radius, k, maxPx;
vec3 vpos(vec2 uv, float z) { vec4 a = invP*vec4(uv*2.0-1.0, -1.0, 1.0); a.xyz /= a.w; vec4 b = invP*vec4(uv*2.0-1.0, 1.0, 1.0); b.xyz /= b.w; return mix(a.xyz, b.xyz, (z - a.z)/(b.z - a.z)); }
void main() {
  vec4 c = texture2D(tND, vUv); if (dot(c.xyz, c.xyz) < 0.25) { gl_FragColor = vec4(1.0); return; }
  vec3 n = normalize(c.xyz), p = vpos(vUv, c.w);
  float px = P[3][3] > 0.5 ? radius*P[1][1]*0.5*res.y : radius*P[1][1]*0.5*res.y/max(-p.z, 1e-3);
  px = clamp(px, 3.0, maxPx);
  float rot = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))*6.2831853, occ = 0.0;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + 0.5)/float(N), a = rot + t*7.0*6.2831853;
    vec2 uv = vUv + vec2(cos(a), sin(a))*t*px/res;
    vec4 s = texture2D(tND, uv); if (dot(s.xyz, s.xyz) < 0.25) continue;
    vec3 v = vpos(uv, s.w) - p; float d = length(v); if (d < 1e-5) continue;
    occ += max(dot(n, v/d) - 0.12, 0.0)*(1.0 - smoothstep(0.35*radius, radius, d));
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - k*1.6*occ/float(N), 0.0, 1.0)), 1.0);
}`});

let aoBlurM;

function wire_display_ambient() {
  aoBlurM = new THREE.ShaderMaterial({depthTest:false, depthWrite:false, uniforms:{tA:{value:null}, tND:{value:null}, dir:{value:new THREE.Vector2()}},
  vertexShader:AO_VS,
  fragmentShader:`varying vec2 vUv; uniform sampler2D tA, tND; uniform vec2 dir;
void main() {
  float z0 = texture2D(tND, vUv).w, s = 0.0, w = 0.0;
  for (int i = -4; i <= 4; i++) { vec2 uv = vUv + dir*float(i); float z = texture2D(tND, uv).w, ww = exp(-abs(z - z0)/(0.02*abs(z0) + 0.02))*(1.0 - abs(float(i))/5.0); s += texture2D(tA, uv).r*ww; w += ww; }
  gl_FragColor = vec4(vec3(s/max(w, 1e-4)), 1.0);
}`});
  aoComp = new THREE.ShaderMaterial({depthTest:false, depthWrite:false, transparent:true, blending:THREE.CustomBlending,
  blendEquation:THREE.AddEquation, blendSrc:THREE.ZeroFactor, blendDst:THREE.SrcColorFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
  uniforms:{tA:{value:null}}, vertexShader:AO_VS, fragmentShader:'varying vec2 vUv; uniform sampler2D tA; void main(){ gl_FragColor = vec4(vec3(texture2D(tA, vUv).r), 1.0); }'});
  aoSaoM = {fast:aoSao(10), high:aoSao(16)};
  {
    const draw = renderer.render.bind(renderer);
    renderer.render = (sc, cam) => {
      if (sc !== scene || cam !== camera || renderer.getRenderTarget() !== null) return draw(sc, cam);
      camera.updateMatrixWorld();
      const sig = camSig(), now = performance.now();
      if (sig !== AO.sig) { AO.sig = sig; AO.moving = true; AO.still = now; clearTimeout(AO.t); AO.t = setTimeout(() => { AO.moving = false; redraw(); }, 220); }
      const lowRes = AO.moving && fastNavOn();
      if (lowRes && !AO.low) { AO.low = true; AO.pr = renderer.getPixelRatio(); const lo = perfLvl >= 3 ? 0.75 : 1; if (AO.pr > lo) renderer.setPixelRatio(lo); }
      else if (!lowRes && AO.low) { AO.low = false; if (AO.pr && renderer.getPixelRatio() !== AO.pr) renderer.setPixelRatio(AO.pr); }
      if (gridG.visible) gridG.traverse(o => { if (o.isSprite) spriteScale(o); }); if (levG.visible) levG.traverse(o => { if (o.isSprite) spriteScale(o); });
      draw(sc, cam);
      const slow = AO.moving && perfLvl >= 1, wantAO = dsp.ao !== 'off' && !(dsp.ao === 'still' && AO.moving) && !slow, wantE = !!dsp.edges && !(AO.moving && dsp.edgeMove !== 'keep') && !slow;
      if (!views.length || (!wantAO && !wantE) || !aoSupported()) return;
      try { aoND(draw, !!dsp.edges); if (wantAO) aoShade(draw); if (wantE) edgeRun(draw); } catch (err) { AO.ok = false; AO.why = 'Ambient shading and edges stopped: ' + err.message; console.warn(err); }
    };
  }
}

let aoComp;

let aoSaoM;

function aoSupported() {
  if (AO.ok != null) return AO.ok;
  AO.ok = !!renderer.capabilities.isWebGL2 && !!renderer.extensions.has('EXT_color_buffer_float');
  if (!AO.ok) AO.why = 'This browser cannot draw ambient shading (no floating-point render targets).';
  return AO.ok;
}

function aoTargets(fast, sharp) {   // sharp: edges need one texel per screen pixel
  const v = renderer.getDrawingBufferSize(new THREE.Vector2()), pr = Math.max(1, renderer.getPixelRatio());
  let k = (fast && !sharp ? 0.5 : 1)/pr; const px = v.x*v.y*k*k, cap = sharp ? 6e6 : fast ? 6e5 : 2.4e6; if (px > cap) k *= Math.sqrt(cap/px);   // shading is soft: screen pixels (not retina pixels) are plenty
  const w = Math.max(1, Math.round(v.x*k)), h = Math.max(1, Math.round(v.y*k));
  if (AO.rt && AO.w === w && AO.h === h) return;
  [AO.rt, AO.a, AO.b].forEach(t => t?.dispose());
  AO.rt = new THREE.WebGLRenderTarget(w, h, {type:THREE.FloatType, format:THREE.RGBAFormat, minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter, depthBuffer:true});
  const o = {type:THREE.HalfFloatType, minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter, depthBuffer:false};
  AO.a = new THREE.WebGLRenderTarget(w, h, o); AO.b = new THREE.WebGLRenderTarget(w, h, o); AO.w = w; AO.h = h;
}

function aoRadius() { const s = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 20; return Math.min(1.2, Math.max(0.12, s/120)); }

const aoFast = () => dsp.aoQ === 'fast' || dsp.ao === 'always';

/* normals and depth of the visible model (no lines, labels or see-through items) into AO.rt: shared by ambient shading and edges */
function aoND(draw, sharp) {
  aoTargets(aoFast(), sharp);
  const hid = [];
  scene.traverse(o => { const m = o.material; if (!m || Array.isArray(m) || !m.visible) return; if (o.isSprite || o.isLine || o.isPoints || m.transparent || m.depthTest === false || m.depthWrite === false) { m.visible = false; hid.push(m); } });
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear, ov = scene.overrideMaterial;
  try {
    aoPos.clippingPlanes = activePlanes; scene.overrideMaterial = aoPos;
    renderer.setRenderTarget(AO.rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; draw(scene, camera);
  } finally { scene.overrideMaterial = ov; for (const m of hid) m.visible = true; renderer.setRenderTarget(null); renderer.autoClear = ac; renderer.setClearColor(cc, ca); }
}

function aoShade(draw) {
  const fast = aoFast(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
  try {
    const S = aoSaoM[fast ? 'fast' : 'high'], u = S.uniforms;
    u.tND.value = AO.rt.texture; u.P.value.copy(camera.projectionMatrix); u.invP.value.copy(camera.projectionMatrix).invert(); u.res.value.set(AO.w, AO.h);
    u.radius.value = aoRadius(); u.k.value = dsp.aoK; u.maxPx.value = fast ? 48 : 96;
    aoQuad.material = S; renderer.setRenderTarget(AO.a); draw(aoScene, aoCam);
    const B = aoBlurM.uniforms; B.tND.value = AO.rt.texture;
    aoQuad.material = aoBlurM; B.tA.value = AO.a.texture; B.dir.value.set(1/AO.w, 0); renderer.setRenderTarget(AO.b); draw(aoScene, aoCam);
    B.tA.value = AO.b.texture; B.dir.value.set(0, 1/AO.h); renderer.setRenderTarget(AO.a); draw(aoScene, aoCam);
    aoQuad.material = aoComp; aoComp.uniforms.tA.value = AO.a.texture; renderer.setRenderTarget(null); renderer.autoClear = false; draw(aoScene, aoCam);
  } finally { renderer.setRenderTarget(null); renderer.autoClear = ac; renderer.setClearColor(cc, ca); }
}

/* ================= edges: outlines and creases drawn from the normals / depth target, a screen-space pass (cheap on big models,
   no extra geometry). A pixel is an edge where a neighbour `px` away is background (silhouette), faces another way by more than
   the crease angle, or lies off this pixel's plane (a step in depth). ================= */
const edgeM = new THREE.ShaderMaterial({depthTest:false, depthWrite:false, transparent:true, blending:THREE.NormalBlending,
  uniforms:{tND:{value:null}, invP:{value:new THREE.Matrix4()}, res:{value:new THREE.Vector2()}, px:{value:1}, cosA:{value:0.87}, col:{value:new THREE.Color()}, op:{value:0.85}},
  vertexShader:AO_VS,
  fragmentShader:`varying vec2 vUv; uniform sampler2D tND; uniform mat4 invP; uniform vec2 res; uniform float px, cosA, op; uniform vec3 col;
vec3 vpos(vec2 uv, float z) { vec4 a = invP*vec4(uv*2.0-1.0, -1.0, 1.0); a.xyz /= a.w; vec4 b = invP*vec4(uv*2.0-1.0, 1.0, 1.0); b.xyz /= b.w; return mix(a.xyz, b.xyz, (z - a.z)/(b.z - a.z)); }
float probe(vec4 c, vec3 n, vec3 p, vec2 o, float bgEdge) {
  vec4 s = texture2D(tND, vUv + o/res); if (dot(s.xyz, s.xyz) < 0.25) return bgEdge;
  vec3 m = normalize(s.xyz); if (dot(n, m) < cosA) return 1.0;
  vec3 q = vpos(vUv + o/res, s.w); return abs(dot(n, q - p)) > 0.01*abs(p.z) + 2e-3 ? 1.0 : 0.0;
}
void main() {
  vec4 c = texture2D(tND, vUv); if (dot(c.xyz, c.xyz) < 0.25) { gl_FragColor = vec4(0.0); return; }
  vec3 n = normalize(c.xyz), p = vpos(vUv, c.w);
  float e = max(max(probe(c, n, p, vec2(px, 0.0), 1.0), probe(c, n, p, vec2(-px, 0.0), 1.0)), max(probe(c, n, p, vec2(0.0, px), 1.0), probe(c, n, p, vec2(0.0, -px), 1.0)));
  if (e < 0.5) { gl_FragColor = vec4(0.0); return; }
  // busy areas (far-away bricks, mesh, fine detail) would turn solid: fade lines where most of a ring around the pixel is also an edge
  float busy = 0.0, r = 3.0*max(px, 1.0);
  for (int i = 0; i < 8; i++) { float a = float(i)*0.7853982; busy += probe(c, n, p, vec2(cos(a), sin(a))*r, 0.0); }   // background around thin items does not count
  gl_FragColor = vec4(col, op*(1.0 - 0.92*smoothstep(1.0, 4.0, busy)));
}`});

function edgeRun(draw) {
  const u = edgeM.uniforms, ac = renderer.autoClear;
  u.tND.value = AO.rt.texture; u.invP.value.copy(camera.projectionMatrix).invert(); u.res.value.set(AO.w, AO.h);
  const v = renderer.getDrawingBufferSize(new THREE.Vector2()), cssToTex = AO.w/Math.max(1, v.x/Math.max(1, renderer.getPixelRatio()));
  u.px.value = Math.max(0.75, (+dsp.edgeW || 1)*0.75*cssToTex); u.cosA.value = Math.cos((+dsp.edgeA || 30)*Math.PI/180);
  u.col.value.set(dsp.edgeCol || '#1f2937'); u.op.value = 0.85;
  try { aoQuad.material = edgeM; renderer.setRenderTarget(null); renderer.autoClear = false; draw(aoScene, aoCam); }
  finally { renderer.autoClear = ac; }
}
