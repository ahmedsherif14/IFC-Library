'use strict';
/* IFC Library, part 16-display-grids.js: round 12: file colours, display settings, ambient shading, grids, Display popover, arrow keys, sheets library, Colours panel.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 12: true file colours, display settings (background, ambient shading, lighting, glass panels, faster navigation),
   grid lines with Measure snapping, arrow keys, and a sheets library with search, sorting, grouping and folders ================= */
function s2l(c) { return c <= 0.04045 ? c/12.92 : Math.pow((c + 0.055)/1.055, 2.4); }   // IFC colours are sRGB; the renderer works in linear light
function ruleText(r) { return (r.f || '?') + ' ' + (r.op || '=') + (r.op === 'exists' || r.op === 'missing' ? '' : ' ' + (r.v ?? '')); }

/* ---------- display settings ---------- */
const DSP0 = {bg:'auto', bg1:'#f4f6f8', bg2:'#c9d4dc', grad:true, ao:'still', aoQ:'high', aoK:0.7, light:1, glass:true, fastNav:'auto', grids:false, gridTop:true, gridCol:'#2563eb', gridAt:'grid', gridSnap:true};
let dsp = {...DSP0, ...store.get('display', {})};
const saveDsp = () => store.set('display', dsp);
const BGP = [['auto', 'Theme', null], ['white', 'White', ['#ffffff', '#ffffff']], ['light', 'Light grey', ['#f6f7f9', '#d9dfe4']], ['nav', 'Blue-grey', ['#e4ecf1', '#9fb2c1']],
  ['sky', 'Sky', ['#f3f8fd', '#a9c4de']], ['studio', 'Studio', ['#fbfbfb', '#bdbdbd']], ['sand', 'Warm', ['#faf6f0', '#d8cfc2']], ['dark', 'Dark', ['#39424a', '#161b1f']], ['black', 'Black', ['#000000', '#000000']]];
function bgPair() { if (dsp.bg === 'custom') return [dsp.bg1, dsp.grad ? dsp.bg2 : dsp.bg1]; return BGP.find(b => b[0] === dsp.bg)?.[2] || null; }
function applyBg() {
  const s = stage.style, pr = bgPair();
  if (!pr) { s.background = ''; s.backgroundColor = ''; document.body.classList.remove('bgdark'); return redraw(); }
  const [a, b] = pr, mid = '#' + new THREE.Color(a).lerp(new THREE.Color(b), 0.5).getHexString();
  s.background = a === b ? a : 'linear-gradient(180deg,' + a + ' 0%,' + b + ' 100%)'; s.backgroundColor = mid;   // background-color is what screenshots use
  const l = new THREE.Color(mid); document.body.classList.toggle('bgdark', 0.2126*l.r + 0.7152*l.g + 0.0722*l.b < 0.18); redraw();
}
function applyLight() { hemi.intensity = 2.0*dsp.light; sun.intensity = 1.1*dsp.light; redraw(); }
function applyGlass() { document.body.classList.toggle('glass', !!dsp.glass); }

/* ---------- ambient shading (screen-space ambient occlusion), drawn after the normal frame and multiplied over it ---------- */
const AO = {ok:null, why:'', rt:null, a:null, b:null, w:0, h:0, moving:false, sig:'', still:0, pr:null};
const aoQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), aoScene = new THREE.Scene(), aoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
aoQuad.frustumCulled = false; aoScene.add(aoQuad);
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
const aoBlurM = new THREE.ShaderMaterial({depthTest:false, depthWrite:false, uniforms:{tA:{value:null}, tND:{value:null}, dir:{value:new THREE.Vector2()}},
  vertexShader:AO_VS,
  fragmentShader:`varying vec2 vUv; uniform sampler2D tA, tND; uniform vec2 dir;
void main() {
  float z0 = texture2D(tND, vUv).w, s = 0.0, w = 0.0;
  for (int i = -4; i <= 4; i++) { vec2 uv = vUv + dir*float(i); float z = texture2D(tND, uv).w, ww = exp(-abs(z - z0)/(0.02*abs(z0) + 0.02))*(1.0 - abs(float(i))/5.0); s += texture2D(tA, uv).r*ww; w += ww; }
  gl_FragColor = vec4(vec3(s/max(w, 1e-4)), 1.0);
}`});
const aoComp = new THREE.ShaderMaterial({depthTest:false, depthWrite:false, transparent:true, blending:THREE.CustomBlending,
  blendEquation:THREE.AddEquation, blendSrc:THREE.ZeroFactor, blendDst:THREE.SrcColorFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
  uniforms:{tA:{value:null}}, vertexShader:AO_VS, fragmentShader:'varying vec2 vUv; uniform sampler2D tA; void main(){ gl_FragColor = vec4(vec3(texture2D(tA, vUv).r), 1.0); }'});
const aoSaoM = {fast:aoSao(10), high:aoSao(16)};
function aoSupported() {
  if (AO.ok != null) return AO.ok;
  AO.ok = !!renderer.capabilities.isWebGL2 && !!renderer.extensions.has('EXT_color_buffer_float');
  if (!AO.ok) AO.why = 'This browser cannot draw ambient shading (no floating-point render targets).';
  return AO.ok;
}
function aoTargets(fast) {
  const v = renderer.getDrawingBufferSize(new THREE.Vector2()), pr = Math.max(1, renderer.getPixelRatio());
  let k = (fast ? 0.5 : 1)/pr; const px = v.x*v.y*k*k, cap = fast ? 6e5 : 2.4e6; if (px > cap) k *= Math.sqrt(cap/px);   // shading is soft: screen pixels (not retina pixels) are plenty
  const w = Math.max(1, Math.round(v.x*k)), h = Math.max(1, Math.round(v.y*k));
  if (AO.rt && AO.w === w && AO.h === h) return;
  [AO.rt, AO.a, AO.b].forEach(t => t?.dispose());
  AO.rt = new THREE.WebGLRenderTarget(w, h, {type:THREE.FloatType, format:THREE.RGBAFormat, minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter, depthBuffer:true});
  const o = {type:THREE.HalfFloatType, minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter, depthBuffer:false};
  AO.a = new THREE.WebGLRenderTarget(w, h, o); AO.b = new THREE.WebGLRenderTarget(w, h, o); AO.w = w; AO.h = h;
}
function aoRadius() { const s = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 20; return Math.min(1.2, Math.max(0.12, s/120)); }
function aoRun(draw) {
  const fast = dsp.aoQ === 'fast' || dsp.ao === 'always'; aoTargets(fast);
  const hid = [];
  scene.traverse(o => { const m = o.material; if (!m || Array.isArray(m) || !m.visible) return; if (o.isSprite || o.isLine || o.isPoints || m.transparent || m.depthTest === false || m.depthWrite === false) { m.visible = false; hid.push(m); } });
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear, ov = scene.overrideMaterial;
  try {
    aoPos.clippingPlanes = activePlanes; scene.overrideMaterial = aoPos;
    renderer.setRenderTarget(AO.rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; draw(scene, camera);
  } finally { scene.overrideMaterial = ov; for (const m of hid) m.visible = true; }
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
const triCount = () => { let n = 0; for (const L of views) for (const m of L.meshes.values()) n += (m.geometry.index?.count || 0)/3; return n; };
let triN = 0;
const fastNavOn = () => dsp.fastNav === 'on' || (dsp.fastNav === 'auto' && devicePixelRatio > 1.25 && triN > 1.5e6);
const camSig = () => camera.matrixWorld.elements.map(v => v.toFixed(5)).join(',') + '|' + camera.projectionMatrix.elements[0].toFixed(6) + camera.projectionMatrix.elements[5].toFixed(6);
{
  const draw = renderer.render.bind(renderer);
  renderer.render = (sc, cam) => {
    if (sc !== scene || cam !== camera || renderer.getRenderTarget() !== null) return draw(sc, cam);
    camera.updateMatrixWorld();
    const sig = camSig(), now = performance.now();
    if (sig !== AO.sig) { AO.sig = sig; AO.moving = true; AO.still = now; clearTimeout(AO.t); AO.t = setTimeout(() => { AO.moving = false; redraw(); }, 220); }
    const lowRes = AO.moving && fastNavOn();
    if (lowRes && !AO.low) { AO.low = true; AO.pr = renderer.getPixelRatio(); if (AO.pr > 1) renderer.setPixelRatio(1); }
    else if (!lowRes && AO.low) { AO.low = false; if (AO.pr && renderer.getPixelRatio() !== AO.pr) renderer.setPixelRatio(AO.pr); }
    if (gridG.visible) gridG.traverse(o => { if (o.isSprite) spriteScale(o); });
    draw(sc, cam);
    if (dsp.ao === 'off' || !views.length || !aoSupported() || (dsp.ao === 'still' && AO.moving)) return;
    try { aoRun(draw); } catch (err) { AO.ok = false; AO.why = 'Ambient shading stopped: ' + err.message; console.warn(err); }
  };
}

/* ---------- grids: from the models (IfcGrid) or imported from a separate IFC, drawn at a chosen height, with Measure snapping ---------- */
const gridG = new THREE.Group(); gridG.visible = false; gridG.renderOrder = 990; scene.add(gridG);
let gridCache = new Map(), gridSegs = [], gridSig = '', gridImp = null;
const vv = x => x && typeof x === 'object' && !Array.isArray(x) && 'value' in x ? x.value : x;
const gl = (mid, id) => { try { return ifc.GetLine(mid, id, false); } catch { return null; } };
function lidsOf(mid, t) { const out = []; try { const v = ifc.GetLineIDsWithType(mid, t); for (let i = 0; i < v.size(); i++) out.push(v.get(i)); } catch {} return out; }
function ifcLenScale(mid) {
  const pre = {EXA:1e18, PETA:1e15, TERA:1e12, GIGA:1e9, MEGA:1e6, KILO:1e3, HECTO:100, DECA:10, DECI:0.1, CENTI:0.01, MILLI:0.001, MICRO:1e-6, NANO:1e-9};
  const si = u => u?.Name && vv(u.Name) === 'METRE' ? (pre[vv(u.Prefix)] || 1) : null;
  for (const id of lidsOf(mid, WebIFC.IFCUNITASSIGNMENT)) {
    const ua = gl(mid, id); for (const r of [].concat(ua?.Units || [])) {
      const u = gl(mid, vv(r)); if (!u || vv(u.UnitType) !== 'LENGTHUNIT') continue;
      const s = si(u); if (s) return s;
      const cf = u.ConversionFactor && gl(mid, vv(u.ConversionFactor));
      if (cf) { const k = +vv(cf.ValueComponent) || 0, uc = cf.UnitComponent && gl(mid, vv(cf.UnitComponent)); if (k) return k*(si(uc) || 1); }
      const nm = String(vv(u.Name) || '').toUpperCase(); if (nm.includes('FOOT')) return 0.3048; if (nm.includes('INCH')) return 0.0254;
    }
  }
  return 1;
}
const cpt = (mid, ref, sc) => { const p = ref != null ? gl(mid, vv(ref)) : null, c = [].concat(p?.Coordinates || []).map(x => +vv(x) || 0); return new THREE.Vector3((c[0] || 0)*sc, (c[1] || 0)*sc, (c[2] || 0)*sc); };
const cdir = (mid, ref) => { const d = ref != null ? gl(mid, vv(ref)) : null; if (!d) return null; const r = [].concat(d.DirectionRatios || []).map(x => +vv(x) || 0); const v = new THREE.Vector3(r[0] || 0, r[1] || 0, r[2] || 0); return v.lengthSq() > 1e-12 ? v.normalize() : null; };
function axis2M(mid, ref, sc) {
  const rp = ref != null ? gl(mid, vv(ref)) : null, M = new THREE.Matrix4(); if (!rp) return M;
  const z = cdir(mid, rp.Axis) || new THREE.Vector3(0, 0, 1); let x = cdir(mid, rp.RefDirection) || new THREE.Vector3(1, 0, 0);
  x.addScaledVector(z, -x.dot(z)); if (x.lengthSq() < 1e-10) x = Math.abs(z.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); x.addScaledVector(z, -x.dot(z)).normalize();
  return M.makeBasis(x, z.clone().cross(x), z).setPosition(cpt(mid, rp.Location, sc));
}
function placeM(mid, pid, sc, d = 0) {
  const M = new THREE.Matrix4(); if (pid == null || d > 40) return M;
  const pl = gl(mid, pid); if (!pl) return M;
  if (pl.PlacementRelTo != null && vv(pl.PlacementRelTo) != null) M.copy(placeM(mid, vv(pl.PlacementRelTo), sc, d + 1));
  return M.multiply(axis2M(mid, pl.RelativePlacement, sc));
}
function curvePts(mid, ref, sc, depth = 0) {
  const c = ref != null ? gl(mid, vv(ref)) : null; if (!c || depth > 4) return [];
  if (c.type === WebIFC.IFCPOLYLINE) return [].concat(c.Points || []).map(r => cpt(mid, r, sc));
  if (c.type === WebIFC.IFCLINE) { const p = cpt(mid, c.Pnt, sc), v = gl(mid, vv(c.Dir)), d = v && cdir(mid, v.Orientation), m = (+vv(v?.Magnitude) || 1)*sc; return d ? [p, p.clone().addScaledVector(d, m)] : []; }
  if (c.type === WebIFC.IFCTRIMMEDCURVE) {
    const b = gl(mid, vv(c.BasisCurve)), tr = t => { const a = [].concat(t || []); const pt = a.find(x => x?.type === 5); return pt ? {p:cpt(mid, pt, sc)} : {t:+vv(a[0]) || 0}; }, t1 = tr(c.Trim1), t2 = tr(c.Trim2);
    if (b?.type === WebIFC.IFCLINE) { const p = cpt(mid, b.Pnt, sc), v = gl(mid, vv(b.Dir)), d = v && cdir(mid, v.Orientation), m = (+vv(v?.Magnitude) || 1)*sc; if (!d) return []; const at = t => t.p || p.clone().addScaledVector(d, t.t*m); return [at(t1), at(t2)]; }
    if (b?.type === WebIFC.IFCCIRCLE) {
      const P = axis2M(mid, b.Position, sc), r = (+vv(b.Radius) || 0)*sc, c0 = new THREE.Vector3().setFromMatrixPosition(P), ang = t => t.p ? Math.atan2(t.p.clone().sub(c0).dot(new THREE.Vector3().setFromMatrixColumn(P, 1)), t.p.clone().sub(c0).dot(new THREE.Vector3().setFromMatrixColumn(P, 0))) : (Math.abs(t.t) > 2*Math.PI + 1e-6 ? t.t*Math.PI/180 : t.t);
      let a1 = ang(t1), a2 = ang(t2); if (vv(c.SenseAgreement) === false) [a1, a2] = [a2, a1]; while (a2 <= a1) a2 += 2*Math.PI;
      const out = []; for (let i = 0; i <= 32; i++) { const a = a1 + (a2 - a1)*i/32; out.push(new THREE.Vector3(r*Math.cos(a), r*Math.sin(a), 0).applyMatrix4(P)); } return out;
    }
    return [];
  }
  if (c.type === WebIFC.IFCCOMPOSITECURVE) return [].concat(c.Segments || []).flatMap(sr => { const s = gl(mid, vv(sr)); return s ? curvePts(mid, s.ParentCurve, sc, depth + 1) : []; });
  return [];
}
/* every grid of a model: axes as point lists in file coordinates (metres, IFC axes, Z up) plus the storeys and their heights */
function readGrids(mid) {
  const sc = ifcLenScale(mid), axes = [], storeys = [];
  for (const id of lidsOf(mid, WebIFC.IFCGRID)) {
    const g = gl(mid, id); if (!g) continue; const P = placeM(mid, vv(g.ObjectPlacement), sc);
    for (const [k, list] of [['U', g.UAxes], ['V', g.VAxes], ['W', g.WAxes]]) for (const r of [].concat(list || [])) {
      const a = gl(mid, vv(r)); if (!a) continue; const pts = curvePts(mid, a.AxisCurve, sc).map(p => p.applyMatrix4(P)); if (pts.length < 2) continue;
      axes.push({tag:String(vv(a.AxisTag) ?? '').trim(), dir:k, pts:pts.map(p => [+p.x.toFixed(6), +p.y.toFixed(6), +p.z.toFixed(6)])});
    }
  }
  for (const id of lidsOf(mid, WebIFC.IFCBUILDINGSTOREY)) { const s = gl(mid, id); if (!s) continue; const z = placeM(mid, vv(s.ObjectPlacement), sc).elements[14]; storeys.push({name:String(vv(s.Name) || vv(s.LongName) || 'Storey #' + id), z:+z.toFixed(6)}); }
  storeys.sort((a, b) => a.z - b.z);
  return {axes, storeys};
}
const gridDocId = p => 'grid-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);
const gridDoc = () => lookDocs.find(d => d.id === gridDocId(projOf()) && d.kind === 'grids') || null;
/* grid sources in view: each library model's own grids, plus one imported grid file for the project */
function gridSources() {
  const out = [];
  for (const L of views) if (L.role === 'view' && L.visible) {
    let g = gridCache.get(L.k); if (!g) { g = readGrids(L.modelID); gridCache.set(L.k, g); }
    if (g.axes.length) out.push({name:L.doc.name, T:L.group.matrixWorld.clone().multiply(L.coord), g});
  }
  const d = gridImp?.project === projOf() ? gridImp : gridDoc();
  if (d?.axes?.length && anchor) out.push({name:d.name || 'Imported grids', T:anchor.clone(), g:d, imported:true});
  return out;
}
const gridLine = new THREE.LineBasicMaterial({color:0x2563eb, transparent:true, opacity:0.9, depthTest:false});
function bubble(tag) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), t = String(tag || '?'), f = '600 24px Inter, system-ui, sans-serif'; x.font = f;
  const w = Math.max(44, Math.ceil(x.measureText(t).width) + 18), h = 44; c.width = w; c.height = h;
  x.fillStyle = '#fff'; x.strokeStyle = dsp.gridCol; x.lineWidth = 3; x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, (h - 4)/2); x.fill(); x.stroke();
  x.fillStyle = '#0f172a'; x.font = f; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, w/2, h/2 + 1);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, depthTest:false, sizeAttenuation:false, transparent:true})); sp.userData.px = [w/2*0.62, h/2*0.62]; sp.renderOrder = 995; sp.raycast = () => {}; spriteScale(sp); return sp;
}
function gridLevels() {   // heights (file metres) offered under "Show at"
  const lv = new Map(); for (const s of gridSources()) for (const st of s.g.storeys || []) if (!lv.has(st.name)) lv.set(st.name, st.z); return [...lv].map(([name, z]) => ({name, z}));
}
function buildGrids() {
  clearGroup(gridG); gridSegs = []; gridG.visible = !!dsp.grids && views.length > 0; if (!gridG.visible) return redraw();
  gridLine.color.set(dsp.gridCol); gridLine.depthTest = !dsp.gridTop; gridLine.needsUpdate = true;
  const atZ = dsp.gridAt === 'grid' ? null : gridLevels().find(l => l.name === dsp.gridAt)?.z ?? null;
  for (const src of gridSources()) {
    const up = IFC2W(0, 0, 1).transformDirection(src.T).normalize(), toW = p => IFC2W(p[0], p[1], atZ ?? p[2]).applyMatrix4(src.T);
    for (const a of src.g.axes) {
      const W = a.pts.map(toW), pos = []; for (let i = 1; i < W.length; i++) { pos.push(...W[i-1].toArray(), ...W[i].toArray()); const d = W[i].clone().sub(W[i-1]); d.addScaledVector(up, -d.dot(up)); if (d.lengthSq() < 1e-10) continue; d.normalize(); gridSegs.push({tag:a.tag, a:W[i-1], b:W[i], dir:d, up, n:d.clone().cross(up).normalize()}); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const l = new THREE.LineSegments(g, gridLine); l.renderOrder = 990; l.raycast = () => {}; gridG.add(l);
      if (a.tag) { const b1 = bubble(a.tag), b2 = bubble(a.tag); b1.position.copy(W[0]); b2.position.copy(W[W.length - 1]); gridG.add(b1, b2); }
    }
  }
  redraw();
}
function gridsDirty() { gridSig = ''; }
const gridSigNow = () => (dsp.grids ? '1' : '0') + views.map(L => L.k + (L.visible ? 'v' : 'h') + L.group.matrixWorld.elements.map(v => v.toFixed(4)).join(',')).join('|') + '|' + (gridDoc()?.updatedAt || '') + (gridImp?.project === projOf() ? 'i' : '') + dsp.gridAt + dsp.gridTop + dsp.gridCol;
{ const f = upgradesAfterScene; upgradesAfterScene = function (...a) { const r = f.apply(this, a); for (const k of [...gridCache.keys()]) if (!views.some(L => L.k === k)) gridCache.delete(k); gridsDirty(); return r; }; }
setInterval(() => { if (!views.length && !gridG.children.length) return; const s = gridSigNow(); if (s !== gridSig) { gridSig = s; try { buildGrids(); } catch (err) { console.warn(err); } if (!$('dsppop').hidden) renderDsp(); } }, 500);
async function importGrids(file) {
  if (!views.length) return toast('Open a model first, so the grids land in its coordinates');
  try {
    await ready; const buf = new Uint8Array(await file.arrayBuffer()); if (!/FILE_SCHEMA/.test(new TextDecoder().decode(buf.subarray(0, 4000)))) return toast('That is not an IFC file');
    const mid = ifc.OpenModel(buf, {COORDINATE_TO_ORIGIN:false}); let g; try { g = readGrids(mid); } finally { ifc.CloseModel(mid); }
    if (!g.axes.length) return toast('No grid lines (IfcGrid) in ' + file.name);
    const p = projOf(), data = {kind:'grids', project:p, name:file.name.replace(/\.ifc$/i, ''), axes:g.axes, storeys:g.storeys, updatedAt:nowISO()};
    gridImp = data; dsp.grids = true; saveDsp(); gridsDirty();
    if (ensureDb()) await db.doc('looks/' + gridDocId(p)).set(data).catch(err => toast('Shown here, but not saved: ' + err.message));
    toast(g.axes.length + ' grid lines from ' + file.name + ' (saved for ' + p + ')');
  } catch (err) { toast('Could not read grids: ' + err.message); }
}
async function removeImportedGrids() {
  const p = projOf(), d = gridDoc(); gridImp = null; gridsDirty();
  if (d && ensureDb()) await db.doc('looks/' + d.id).delete().then(() => toast('Imported grids removed'), err => toast(err.message));
}
/* snapping: near a grid line, the point slides onto it (at the point's own height); two lines near, onto their crossing */
function gridSnapOn() { return dsp.grids && dsp.gridSnap && gridSegs.length > 0; }
function gScreen(p) { const r = cv.getBoundingClientRect(), q = p.clone().project(camera); return [(q.x+1)/2*r.width + r.left, (1-q.y)/2*r.height + r.top]; }
function gridSnapPt(P, x, y) {
  const near = [];
  for (const s of gridSegs) {
    const ap = P.clone().sub(s.a), h = ap.dot(s.up), t = ap.clone().addScaledVector(s.up, -h).dot(s.dir), len = s.b.clone().sub(s.a).addScaledVector(s.up, -s.b.clone().sub(s.a).dot(s.up)).length();
    if (t < -len*0.05 - 0.5 || t > len*1.05 + 0.5) continue;
    const Q = P.clone().addScaledVector(s.n, -ap.dot(s.n)), [sx, sy] = gScreen(Q), d = Math.hypot(sx - x, sy - y);
    if (d < 11) near.push({s, Q, d, off:ap.dot(s.n)});
  }
  if (!near.length) return null;
  near.sort((a, b) => a.d - b.d); const A = near[0];
  const B = near.find(o => Math.abs(o.s.dir.dot(A.s.dir)) < 0.995);
  if (B) {   // crossing of two axes, at P's height
    const d1 = A.s.dir, n2 = B.s.n, den = d1.dot(n2);
    if (Math.abs(den) > 1e-6) { const Q = A.Q.clone().addScaledVector(d1, -A.Q.clone().sub(B.Q).dot(n2)/den); return {p:Q, n:A.s.n.clone(), tag:A.s.tag + '/' + B.s.tag, cross:true}; }
  }
  return {p:A.Q, n:A.s.n.clone(), tag:A.s.tag};
}
function rayToGrid(x, y) {
  if (!gridSegs.length) return null; const r = cv.getBoundingClientRect(); ndc.set((x-r.left)/r.width*2-1, -(y-r.top)/r.height*2+1); castRay(ndc);
  const s0 = gridSegs[0], pl = new THREE.Plane().setFromNormalAndCoplanarPoint(s0.up, s0.a); return ray.ray.intersectPlane(pl, new THREE.Vector3());
}
{ const f = snapAt; snapAt = function (x, y) {
  const s = f(x, y); if (!gridSnapOn()) return s;
  if (s && s.kind === 'vertex') return s;
  const free = !s && measureMode && !['short', 'farea', 'rad', 'vol'].includes(measureMode);
  const P = s ? s.p : free ? rayToGrid(x, y) : null; if (!P) return s;
  const g = gridSnapPt(P, x, y); if (!g) return s;
  return {...(s || {}), p:g.p, kind:'grid', n:s && measureMode !== 'perp' ? s.n : g.n, hit:s?.hit || null, grid:g};
}; }
/* Measure: lock a distance parallel or perpendicular to the nearest grid line */
const gAxisAt = p => { let best = null; for (const s of gridSegs) { const ap = p.clone().sub(s.a), d = Math.abs(ap.dot(s.n)); if (!best || d < best.d) best = {d, s}; } return best?.s || null; };
{ const f = lockPt; lockPt = function (p) {
  if ((axLock !== 'gp' && axLock !== 'gn') || !mPts.length) return f(p);
  const s = gAxisAt(mPts[0]); if (!s) return p; const a = mPts[0], ax = axLock === 'gp' ? s.dir : s.n;
  return a.clone().addScaledVector(ax, p.clone().sub(a).dot(ax));
}; }
{ const f = setAxLock; setAxLock = function (a, quiet) {
  if ((a === 'gp' || a === 'gn') && !gridSegs.length) return toast('Turn on grid lines first: View ▸ Display ▸ Grids');
  f(a, quiet || a === 'gp' || a === 'gn');
  if (!quiet && (a === 'gp' || a === 'gn')) toast('Dimension ' + (a === 'gp' ? 'parallel' : 'perpendicular') + ' to the nearest grid line — click the button again to unlock');
}; }
{ const f = buildMarkup; buildMarkup = function (mk, light) { return f(mk.ax === 'gp' || mk.ax === 'gn' ? {...mk, ax:undefined} : mk, light); }; }
{ const f = addMarkup; addMarkup = function (mk) { if (mk && (mk.ax === 'gp' || mk.ax === 'gn')) { mk = {...mk}; delete mk.ax; } return f(mk); }; }
{ const ax = document.querySelector('#mkpanel .axrow'); if (ax) ax.querySelector('[data-axl="z"]').insertAdjacentHTML('afterend', '<button data-axl="gp" class="ax-g" title="Keep the dimension parallel to the nearest grid line">∥ Grid</button><button data-axl="gn" class="ax-g" title="Keep the dimension perpendicular to the nearest grid line">⊥ Grid</button><label class="mute gsnap" title="Snap to grid lines and their crossings"><input type="checkbox" id="mkgsnap"> Snap to grids</label>'); }
if ($('mkgsnap')) { $('mkgsnap').checked = dsp.gridSnap; $('mkgsnap').onchange = e => { dsp.gridSnap = e.target.checked; saveDsp(); if (dsp.gridSnap && !dsp.grids) { dsp.grids = true; saveDsp(); gridsDirty(); toast('Grids shown'); } }; }

/* ---------- Display popover: next to the appearance style in the View tab ---------- */
const dspIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
$('xray').insertAdjacentHTML('afterend', '<button id="dspbtn" class="tb" title="Background, ambient shading, lighting, glass panels and grids">' + dspIco + '<span>Display</span></button>');
const dspPop = document.createElement('div'); dspPop.id = 'dsppop'; dspPop.className = 'dsppop'; dspPop.hidden = true; document.body.appendChild(dspPop);
function renderDsp() {
  const ae = document.activeElement; if (dspPop.contains(ae) && (ae.type === 'range' || ae.type === 'color')) return;
  const o = (v, l, c) => '<option value="' + esc(v) + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + esc(l) + '</option>';
  const srcs = views.length ? gridSources() : [], nAx = srcs.reduce((n, s) => n + s.g.axes.length, 0), imp = gridImp?.project === projOf() ? gridImp : gridDoc();
  dspPop.innerHTML = '<div class="dsphd"><b>Display</b><button class="ic" data-dx="close" aria-label="Close">✕</button></div>' +
    '<div class="dsps"><b>Background</b><div class="bgsw">' + BGP.map(([k, l, c]) => '<button data-bg="' + k + '" title="' + esc(l) + '" class="' + (dsp.bg === k ? 'on' : '') + '" style="background:' + (c ? (c[0] === c[1] ? c[0] : 'linear-gradient(180deg,' + c[0] + ',' + c[1] + ')') : 'var(--vp)') + '"><span>' + esc(l) + '</span></button>').join('') +
    '<button data-bg="custom" class="' + (dsp.bg === 'custom' ? 'on' : '') + '" style="background:linear-gradient(180deg,' + dsp.bg1 + ',' + (dsp.grad ? dsp.bg2 : dsp.bg1) + ')"><span>Custom</span></button></div>' +
    (dsp.bg === 'custom' ? '<div class="row"><label class="chk">Top <input type="color" data-dk="bg1" value="' + esc(dsp.bg1) + '"></label><label class="chk"><input type="checkbox" data-dk="grad"' + (dsp.grad ? ' checked' : '') + '> Gradient</label>' + (dsp.grad ? '<label class="chk">Bottom <input type="color" data-dk="bg2" value="' + esc(dsp.bg2) + '"></label>' : '') + '</div>' : '') + '</div>' +
    '<div class="dsps"><b>Ambient shading</b><span class="mute">Soft shadows in corners and where items meet, like Revit and Revizto.</span>' +
    '<div class="row"><div class="seg2">' + [['off', 'Off'], ['still', 'When still'], ['always', 'Always']].map(([v, l]) => '<button data-dv="ao" data-v="' + v + '"' + (dsp.ao === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>' +
    '<select data-dk="aoQ" aria-label="Shading quality" style="width:auto">' + o('high', 'High quality', dsp.aoQ) + o('fast', 'Fast', dsp.aoQ) + '</select></div>' +
    '<label class="chk">Strength <input type="range" min="20" max="150" step="5" data-dk="aoK" value="' + Math.round(dsp.aoK*100) + '"></label>' +
    (aoSupported() ? '<span class="mute">“When still” draws the shading a moment after the view stops moving, so navigation stays fast.</span>' : '<span class="mute">' + esc(AO.why) + '</span>') + '</div>' +
    '<div class="dsps"><b>Lighting</b><label class="chk">Brightness <input type="range" min="60" max="140" step="5" data-dk="light" value="' + Math.round(dsp.light*100) + '"> <span>' + Math.round(dsp.light*100) + '%</span></label></div>' +
    '<div class="dsps"><b>Panels and speed</b><label class="chk"><input type="checkbox" data-dk="glass"' + (dsp.glass ? ' checked' : '') + '> Glass-style panels (frosted, see-through)</label>' +
    '<label class="chk">Lower resolution while moving <select data-dk="fastNav" style="width:auto">' + o('auto', 'Auto (big models)', dsp.fastNav) + o('on', 'Always', dsp.fastNav) + o('off', 'Never', dsp.fastNav) + '</select></label></div>' +
    '<div class="dsps"><b>Grids</b><label class="chk"><input type="checkbox" data-dk="grids"' + (dsp.grids ? ' checked' : '') + '> Show grid lines' + (views.length ? ' <span class="mute">(' + nAx + ' line' + (nAx === 1 ? '' : 's') + (srcs.length ? ' from ' + esc(srcs.map(s => s.name).join(', ')) : '') + ')</span>' : '') + '</label>' +
    (views.length && !nAx ? '<span class="mute">The open models have no IFC grids (IfcGrid). Import them from a separate IFC, for example the architectural or grid model.</span>' : '') +
    '<div class="row"><label class="chk">Show at <select data-dk="gridAt" style="width:auto">' + o('grid', 'Grid’s own level', dsp.gridAt) + gridLevels().map(l => o(l.name, l.name + ' (' + fmtLen(l.z, true) + ')', dsp.gridAt)).join('') + '</select></label><input type="color" data-dk="gridCol" value="' + esc(dsp.gridCol) + '" title="Grid colour" aria-label="Grid colour"></div>' +
    '<label class="chk"><input type="checkbox" data-dk="gridTop"' + (dsp.gridTop ? ' checked' : '') + '> Draw over the model</label><label class="chk"><input type="checkbox" data-dk="gridSnap"' + (dsp.gridSnap ? ' checked' : '') + '> Measure snaps to grids</label>' +
    '<div class="row"><label class="f btnl" for="gridfile">Import grids from IFC…</label><input id="gridfile" type="file" accept=".ifc" hidden>' + (imp ? '<button data-dx="gridrm" title="Remove the imported grid file from ' + esc(projOf()) + '">Remove “' + esc(imp.name || 'imported') + '”</button>' : '') + '</div></div>' +
    '<div class="dsps"><b>Keys</b><span class="mute">Arrows move the view (↑ ↓ forward and back, ← → turn, Shift+arrows slide, Page Up / Down rise and drop). With Move open, arrows nudge the selected items instead.</span></div>';
  $('gridfile').onchange = e => { const f = e.target.files[0]; if (f) importGrids(f); e.target.value = ''; };
}
function placeDsp() { const b = $('dspbtn').getBoundingClientRect(), w = 320; dspPop.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left)) + 'px'; dspPop.style.top = Math.min(b.bottom + 6, innerHeight - 200) + 'px'; }
$('dspbtn').onclick = () => { dspPop.hidden = !dspPop.hidden; $('dspbtn').classList.toggle('on', !dspPop.hidden); if (!dspPop.hidden) { renderDsp(); placeDsp(); } };
dspPop.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.dx === 'close') { dspPop.hidden = true; $('dspbtn').classList.remove('on'); return; }
  if (b.dataset.dx === 'gridrm') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to remove'; return; } removeImportedGrids().then(renderDsp); return; }
  if (b.dataset.bg) { dsp.bg = b.dataset.bg; saveDsp(); applyBg(); return renderDsp(); }
  if (b.dataset.dv === 'ao') { dsp.ao = b.dataset.v; saveDsp(); redraw(); return renderDsp(); }
});
function dspSet(k, v) {
  dsp[k] = v; saveDsp();
  if (k === 'bg1' || k === 'bg2' || k === 'grad') applyBg(); else if (k === 'light') applyLight(); else if (k === 'glass') applyGlass();
  else if (k.startsWith('grid')) { gridsDirty(); if (k === 'gridSnap' && $('mkgsnap')) $('mkgsnap').checked = v; } else redraw();
}
dspPop.addEventListener('input', e => { const k = e.target.dataset.dk; if (!k) return; const t = e.target; if (t.type === 'range') { const v = +t.value/100; dspSet(k, v); const sp = t.nextElementSibling; if (sp) sp.textContent = t.value + '%'; } else if (t.type === 'color') dspSet(k, t.value); });
dspPop.addEventListener('change', e => { const k = e.target.dataset.dk; if (!k) return; const t = e.target; if (t.type === 'checkbox') dspSet(k, t.checked); else if (t.tagName === 'SELECT') dspSet(k, t.value); else return; renderDsp(); });
addEventListener('pointerdown', e => { if (!dspPop.hidden && !dspPop.contains(e.target) && !e.target.closest('#dspbtn')) { dspPop.hidden = true; $('dspbtn').classList.remove('on'); } }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !dspPop.hidden) { dspPop.hidden = true; $('dspbtn').classList.remove('on'); e.stopImmediatePropagation(); } }, true);
addEventListener('resize', () => { if (!dspPop.hidden) placeDsp(); });
applyBg(); applyLight(); applyGlass();
{ const f = upgradesAfterScene; upgradesAfterScene = function (...a) { const r = f.apply(this, a); triN = triCount(); return r; }; }

/* ---------- arrow keys: move the view like Navisworks; with Move open, nudge the selected items ---------- */
let nudgeIn = store.get('nudge', '');
const nudgeLen = () => { const v = parseLen(nudgeIn); return isFinite(v) && v > 0 ? v : units === 'mm' || units === 'm' ? 0.05 : 0.0254; };
function nudgeSel(key, big) {
  const keys = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view'); if (!keys.length) return toast('Select items to move');
  const step = nudgeLen()*(big ? 10 : 1);
  if (key === 'PageUp' || key === 'PageDown') return moveSel2(0, 0, key === 'PageUp' ? step : -step, 0);
  const A = itemAxes(keys[0]), up = new THREE.Vector3(0, 1, 0), fwd = camera.getWorldDirection(new THREE.Vector3()); fwd.addScaledVector(up, -fwd.dot(up));
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 1, 0).applyQuaternion(camera.quaternion).addScaledVector(up, -new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).dot(up));
  fwd.normalize(); const right = fwd.clone().cross(up).normalize();
  const want = key === 'ArrowUp' ? fwd : key === 'ArrowDown' ? fwd.clone().negate() : key === 'ArrowRight' ? right : right.clone().negate();
  const dx = A.x.dot(want), dy = A.y.dot(want);
  if (Math.abs(dx) >= Math.abs(dy)) moveSel2(Math.sign(dx)*step, 0, 0, 0); else moveSel2(0, Math.sign(dy)*step, 0, 0);
}
function navKey(key, shift) {
  const tgt = controls.target, pos = camera.position, dist = Math.max(pos.distanceTo(tgt), 0.05), dir = tgt.clone().sub(pos).normalize(), up = new THREE.Vector3(0, 1, 0);
  const right = dir.clone().cross(up); if (right.lengthSq() < 1e-8) right.set(1, 0, 0).applyQuaternion(camera.quaternion); right.normalize();
  const sz = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 20, step = Math.max(Math.min(dist*0.06, sz*0.05), 0.05);
  const shiftBy = v => { pos.add(v); tgt.add(v); };
  tween = null;
  if (key === 'PageUp' || key === 'PageDown') shiftBy(up.clone().multiplyScalar(key === 'PageUp' ? step : -step));
  else if (shift && (key === 'ArrowLeft' || key === 'ArrowRight')) shiftBy(right.clone().multiplyScalar(key === 'ArrowRight' ? step : -step));
  else if (shift) shiftBy((ortho ? camera.up.clone().applyQuaternion(camera.quaternion).projectOnPlane(dir).normalize() : up.clone()).multiplyScalar(key === 'ArrowUp' ? step : -step));
  else if (key === 'ArrowUp' || key === 'ArrowDown') {
    const s = key === 'ArrowUp' ? 1 : -1;
    if (ortho) { const nd = Math.max(dist*(s > 0 ? 0.9 : 1/0.9), 0.05); pos.copy(tgt).addScaledVector(dir, -nd); }
    else { const f = dir.clone().addScaledVector(up, -dir.dot(up)); if (f.lengthSq() < 1e-6) f.copy(dir); f.normalize(); shiftBy(f.multiplyScalar(s*step)); }
  } else {
    const a = (key === 'ArrowLeft' ? 1 : -1)*Math.PI/60;
    if (ortho) shiftBy(right.clone().multiplyScalar(key === 'ArrowRight' ? step : -step));
    else { const v = tgt.clone().sub(pos).applyAxisAngle(up, a); tgt.copy(pos).add(v); }
  }
  camera.lookAt(tgt); controls.update(); redraw();
}
addEventListener('keydown', e => {
  if (!/^(Arrow(Up|Down|Left|Right)|PageUp|PageDown)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || walk || !views.length) return;
  const ae = document.activeElement; if (ae && ae !== document.body && ae !== cv && !(stage.contains(ae) && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(ae.tagName))) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if (!$('mvpanel').hidden && sel.size) return nudgeSel(e.key, e.shiftKey);
  navKey(e.key, e.shiftKey);
});
{ const f = renderMovePanel; renderMovePanel = function () {
  f(); const p = $('mvpanel'); if (p.querySelector('.nudge')) return;
  const g = p.querySelector('.frgrid'); if (!g) return;
  g.insertAdjacentHTML('afterend', '<div class="mvopts nudge"><span class="mute">Arrow keys nudge by</span><input id="mvnudge" placeholder="' + esc(fmtLen(nudgeLen())) + '" value="' + esc(nudgeIn) + '" style="width:110px;flex:none;font-size:13px;padding:3px 8px"><span class="mute">Shift ×10 · Page Up / Down for Z</span></div>');
}; }
$('mvpanel').addEventListener('input', e => { if (e.target.id === 'mvnudge') { nudgeIn = e.target.value; store.set('nudge', nudgeIn); } });
$('mvpanel').addEventListener('keydown', e => { if (e.target.id === 'mvnudge' && e.key === 'Enter') e.target.blur(); });

/* ---------- sheets library: search, sort, group (project, folder, discipline, status), folders, collapsible groups ---------- */
let shq = '', shOpt = {sort:'number', group:'project', ...store.get('shOpt', {})}, shClosed = new Set(store.get('shClosed', []));
const DISC = {A:'Architectural', S:'Structural', M:'Mechanical', E:'Electrical', P:'Plumbing', FP:'Fire protection', F:'Fire protection', C:'Civil', L:'Landscape', I:'Interiors', ID:'Interior design', G:'General', T:'Telecom', Q:'Equipment', X:'Other'};
function discOf(s) { const m = String(s.number || s.name || '').trim().match(/^([A-Za-z]{1,3})(?=[\s._-]*\d)/); if (!m) return 'No discipline code'; const k = m[1].toUpperCase(); return k + ' · ' + (DISC[k] || DISC[k[0]] || 'Other'); }
const shGroupOf = s => shOpt.group === 'folder' ? (s.folder || 'No folder') : shOpt.group === 'disc' ? discOf(s) : shOpt.group === 'status' ? (sheetsOn.has(s.id) ? 'Shown over the model' : s.align ? 'Aligned' : 'Not aligned') : shOpt.group === 'none' ? '' : (s.project || UNSORTED);
const shText = s => [s.name, s.number, s.folder, s.project, ...(versionsOf(s).map(v => v.fileName))].filter(Boolean).join(' ').toLowerCase();
const shSort = (a, b) => shOpt.sort === 'name' ? String(sheetLabel(a)).localeCompare(String(sheetLabel(b)), undefined, {numeric:true}) : shOpt.sort === 'new' ? String(tipOf(b)?.addedAt || b.createdAt || '').localeCompare(String(tipOf(a)?.addedAt || a.createdAt || '')) : shOpt.sort === 'upd' ? String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) : String(a.number || a.name || '').localeCompare(String(b.number || b.name || ''), undefined, {numeric:true});
const shFolders = () => [...new Set(sheetDocs.map(s => s.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));
{ const f = renderSheets; renderSheets = function () {
  const p = $('p-sheets'); if (!p || p.hidden) return;
  if (document.activeElement?.closest?.('#p-sheets .shctl input[type=text], #p-sheets .edit')) return;
  const qFocus = document.activeElement?.id === 'shq' ? document.activeElement.selectionStart : null;
  const all = sheetDocs, q = shq.trim().toLowerCase(), list = all.filter(s => !q || q.split(/\s+/).every(w => shText(s).includes(w))).sort(shSort);
  sheetDocs = list; try { f(); } finally { sheetDocs = all; }
  /* regroup the rendered rows: each sheet's row with its open controls and edit form */
  const blocks = new Map(); let lastId = null;
  for (const el of [...p.children]) {
    if (el.matches('.shrow[data-sh]')) { lastId = el.dataset.sh; blocks.set(lastId, [el]); }
    else if (lastId && (el.dataset.sh === lastId || el.dataset.she === lastId)) blocks.get(lastId).push(el);
    else if (el.tagName === 'H3') { el.remove(); lastId = null; }
    else lastId = null;
  }
  const groups = new Map(), multiProj = new Set(list.map(s => s.project || UNSORTED)).size > 1;
  for (const s of list) { const b = blocks.get(s.id); if (!b) continue; let g = shGroupOf(s); if (multiProj && shOpt.group !== 'project' && shOpt.group !== 'none') g = (s.project || UNSORTED) + ' · ' + g; (groups.get(g) || groups.set(g, []).get(g)).push(b); }
  const cur = active?.doc.project, order = [...groups.keys()].sort((a, b) => shOpt.group === 'project' && (a === cur) !== (b === cur) ? (a === cur ? -1 : 1) : a.localeCompare(b, undefined, {numeric:true}));
  const host = document.createElement('div'); host.className = 'shlib';
  for (const g of order) {
    if (!g) { for (const b of groups.get(g)) host.append(...b); continue; }
    const d = document.createElement('details'); d.className = 'shgrp'; d.dataset.g = g; d.open = !shClosed.has(g) || [...groups.get(g)].some(b => b[0].classList.contains('cur'));
    d.innerHTML = '<summary><span>' + esc(g) + (shOpt.group === 'project' && g === cur ? ' <span class="mute">· open model</span>' : '') + '</span><span class="n">' + groups.get(g).length + '</span></summary>';
    for (const b of groups.get(g)) d.append(...b); host.append(d);
  }
  const drop = $('shdrop'); if (drop) drop.after(host); else p.append(host);
  const bar = document.createElement('div'); bar.className = 'shbar';
  const o = (v, l, c) => '<option value="' + v + '"' + (v === c ? ' selected' : '') + '>' + l + '</option>';
  bar.innerHTML = '<input id="shq" type="search" placeholder="Search sheets (name, number, folder, file)" aria-label="Search sheets" value="' + esc(shq) + '">' +
    '<label class="chk">Sort <select id="shsort">' + o('number', 'Number', shOpt.sort) + o('name', 'Name', shOpt.sort) + o('new', 'Newest revision', shOpt.sort) + o('upd', 'Recently changed', shOpt.sort) + '</select></label>' +
    '<label class="chk">Group <select id="shgroup">' + o('project', 'Project', shOpt.group) + o('folder', 'Folder', shOpt.group) + o('disc', 'Discipline (A, S, M, E…)', shOpt.group) + o('status', 'Status', shOpt.group) + o('none', 'No groups', shOpt.group) + '</select></label>' +
    (shOpt.group !== 'none' && order.length > 1 ? '<button class="ic" id="shfold">' + (order.every(g => shClosed.has(g)) ? 'Open all' : 'Close all') + '</button>' : '') +
    '<span class="mute">' + list.length + (q ? ' of ' + all.length : '') + ' sheet' + (list.length === 1 ? '' : 's') + '</span>';
  const top = p.querySelector('.scopebar') || drop; if (top) top.before(bar); else p.prepend(bar);
  if (q && !list.length) host.innerHTML = '<p class="mute">No sheets match “' + esc(shq) + '”.</p>';
  /* folder field in the edit form */
  const ed = p.querySelector('.edit[data-she]'); const es = ed && all.find(s => s.id === ed.dataset.she);
  if (es && !ed.querySelector('#shfoldin')) { const r = ed.querySelector('.row'); r?.insertAdjacentHTML('beforebegin', '<label for="shfoldin">Folder (type a new name to make one)</label><input id="shfoldin" list="shfoldl" value="' + esc(es.folder || '') + '" placeholder="e.g. Architectural / Level 2"><datalist id="shfoldl">' + shFolders().map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>'); }
  if (qFocus != null) { const i = $('shq'); i.focus(); try { i.setSelectionRange(qFocus, qFocus); } catch {} }
}; }
$('p-sheets').addEventListener('input', e => { if (e.target.id === 'shq') { shq = e.target.value; renderSheets(); } });
$('p-sheets').addEventListener('change', e => {
  if (e.target.id === 'shsort') { shOpt.sort = e.target.value; store.set('shOpt', shOpt); renderSheets(); }
  else if (e.target.id === 'shgroup') { shOpt.group = e.target.value; store.set('shOpt', shOpt); renderSheets(); }
});
$('p-sheets').addEventListener('toggle', e => { const d = e.target; if (!d.classList?.contains('shgrp')) return; d.open ? shClosed.delete(d.dataset.g) : shClosed.add(d.dataset.g); store.set('shClosed', [...shClosed].slice(-200)); }, true);
$('p-sheets').addEventListener('click', e => {
  if (e.target.id === 'shfold') { const gs = [...$('p-sheets').querySelectorAll('.shgrp')].map(d => d.dataset.g), close = !gs.every(g => shClosed.has(g)); gs.forEach(g => close ? shClosed.add(g) : shClosed.delete(g)); store.set('shClosed', [...shClosed].slice(-200)); return renderSheets(); }
  const b = e.target.closest('[data-sa="esave"]'); if (!b) return;
  const s = sheetDocs.find(x => x.id === b.closest('[data-she]')?.dataset.she), inp = $('shfoldin'); if (!s || !inp) return;
  const fo = inp.value.trim().replace(/\s+/g, ' ').slice(0, 80); if (fo !== (s.folder || '')) saveSheet(s, {folder:fo});
}, true);

/* ---------- Colours panel: profile first, then the quick colour-by, the selected-items colours and the base colours ---------- */
{ const f = renderLooks; renderLooks = function (keep) {
  f(keep); const p = $('p-look'); if (p.hidden || !views.length) return;
  const by = p.querySelector('.lkby'), ov = $('lkov'), lg = $('lklegend'), mt = p.querySelector('.mtdet'); if (!lg) return;
  if (by && by.nextElementSibling !== lg) lg.before(by);
  if (ov) { if (mt) { if (ov.nextElementSibling !== mt) mt.before(ov); } else if (p.lastElementChild !== ov) p.append(ov); }
}; }


