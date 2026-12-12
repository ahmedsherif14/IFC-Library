'use strict';
/* IFC Library, part 13-transform-batching.js: model transform, batched rendering, names + properties decoding, library filter, side tab drag.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= model transform (move / rotate, no scale) — saved on the model, like Navisworks Units and Transform =================
   transform.m: 4x4 (column-major) in the model's own original coordinates, Y up (viewer axes). Viewer world = anchor · m · inverse(coordination).
   Numeric fields use IFC axes (X, Y = north, Z = up). Rotation about Z is plan rotation, counter-clockwise positive. */
const xfMatrix = d => d?.transform?.m?.length === 16 ? new THREE.Matrix4().fromArray(d.transform.m) : new THREE.Matrix4();
const C_IFC = new THREE.Matrix4().set(1,0,0,0, 0,0,1,0, 0,-1,0,0, 0,0,0,1);   // IFC (x,y,z) -> viewer (x, z, -y)
const C_INV = C_IFC.clone().invert();
const XF = {L:null, m:null, saved:null, pick:null, pts:[], angle:0, base:null};
const xfGroup = new THREE.Group(); scene.add(xfGroup);
function applyXf(L, m) {
  L.group.matrix.copy(anchor).multiply(m).multiply(L.coord.clone().invert()); L.group.updateMatrixWorld(true);
  for (const mesh of L.meshes.values()) mesh.userData.wb = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  L.guids = null; L.xfKey = JSON.stringify(m.equals(new THREE.Matrix4()) ? null : m.toArray());
  for (const v of views) if (v !== L && v.doc.id === L.doc.id) { v.group.matrix.copy(anchor).multiply(m).multiply(v.coord.clone().invert()); v.group.updateMatrixWorld(true); for (const mesh of v.meshes.values()) mesh.userData.wb = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld); v.guids = null; }
  sceneBox = boxOf([...meshByKey.values()].filter(x => x.userData.L.role === 'view').map(x => x.userData.key));
  computeAnchors(); if (typeof refreshEdges === 'function' && wantEdges()) refreshEdges(); redraw();
}
/* Revit-style length entry → metres. Accepts 10'  10'-6"  10' 6 1/2"  -2'-3 3/4"  6"  6 1/2"  1/2"  10ft 6in  1 6 (=1'-6")
   3.5m  350mm  35cm, plain numbers in the current unit (ft when units are ft-in), and sums like 10' + 6" or =2*1'6"-1/4" */
function parseNum(t) {
  t = t.trim(); let m;
  if ((m = t.match(/^(\d+(?:\.\d*)?|\.\d+)\s+(\d+)\s*\/\s*(\d+)$/))) return +m[1] + m[2]/m[3];
  if ((m = t.match(/^(\d+)\s*\/\s*(\d+)$/))) return m[1]/m[2];
  if (/^(\d+(?:\.\d*)?|\.\d+)(e[+-]?\d+)?$/.test(t)) return +t;
  return NaN;
}
function parseTerm(t) {
  t = t.trim(); let m; const N = '((?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:\\s+\\d+\\s*/\\s*\\d+)?|\\d+\\s*/\\s*\\d+)';
  if ((m = t.match(new RegExp('^(?:([\\d.]+)\\s*\\*\\s*)?' + N + "\\s*(?:'|ft|feet|foot)\\s*(?:" + N + '\\s*(?:"|in|inch|inches)?)?$')))) return (m[1] ? +m[1] : 1) * (parseNum(m[2])*0.3048 + (m[3] ? parseNum(m[3])*0.0254 : 0));
  if ((m = t.match(new RegExp('^(?:([\\d.]+)\\s*\\*\\s*)?' + N + '\\s*(?:"|in|inch|inches)$')))) return (m[1] ? +m[1] : 1) * parseNum(m[2])*0.0254;
  if ((m = t.match(new RegExp('^' + N + '\\s*(mm|cm|m)$')))) return parseNum(m[1]) * {mm:0.001, cm:0.01, m:1}[m[2]];
  if (units === 'ftin' && (m = t.match(/^(\d+(?:\.\d*)?)\s+(\d+(?:\.\d*)?)$/))) return m[1]*0.3048 + m[2]*0.0254;
  const v = parseNum(t); if (isNaN(v)) return NaN;
  return v / unitScale();
}
function smartLen(str) {
  let s = String(str ?? '').toLowerCase().replace(/[’′‘`]/g, "'").replace(/[”″“]|''/g, '"').replace(/,/g, '').trim().replace(/^=/, '');
  if (!s) return NaN;
  s = s.replace(/'\s*-\s*(?=[\d.])/g, "' ");
  const terms = []; let cur = '', sign = 1;
  for (const c of s) {
    if (c === '+' || c === '-') { if (cur.trim()) { terms.push([sign, cur]); cur = ''; sign = 1; } sign *= c === '-' ? -1 : 1; }
    else cur += c;
  }
  if (cur.trim()) terms.push([sign, cur]); else return NaN;
  let total = 0; for (const [sg, t] of terms) { const v = parseTerm(t); if (isNaN(v)) return NaN; total += sg * v; }
  return total;
}
function parseAng(str) {
  let s = String(str ?? '').toLowerCase().replace(/,/g, '').trim(), m;
  if (!s) return NaN;
  if ((m = s.match(/^(-?\d+(?:\.\d*)?)\s*(?:°|d|deg)\s*(?:(\d+(?:\.\d*)?)\s*(?:'|′|m))?\s*(?:(\d+(?:\.\d*)?)\s*(?:"|″|s))?$/))) { const sg = m[1].startsWith('-') ? -1 : 1; return +m[1] + sg*((m[2] ? m[2]/60 : 0) + (m[3] ? m[3]/3600 : 0)); }
  if ((m = s.match(/^(-?\d+(?:\.\d*)?|-?\.\d+)\s*(?:°|deg|degrees?)?$/))) return +m[1];
  return NaN;
}
const fmtAng = d => +(+d).toFixed(6) + '°';
const unitScale = () => units === 'mm' ? 1000 : units === 'm' ? 1 : units === 'in' ? 1/0.0254 : 1/0.3048;
const unitLabel = () => units === 'mm' ? 'mm' : units === 'm' ? 'm' : units === 'in' ? 'in' : 'ft';
function xfParts(m) {
  const t = C_INV.clone().multiply(m).multiply(C_IFC), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); t.decompose(p, q, s);
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), r = x => +(x*180/Math.PI).toFixed(6);
  return {x:p.x, y:p.y, z:p.z, rx:r(e.x), ry:r(e.y), rz:r(e.z)};   // metres + degrees
}
function xfFromParts(o) {
  const t = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx*Math.PI/180, o.ry*Math.PI/180, o.rz*Math.PI/180, 'ZYX')).setPosition(o.x, o.y, o.z);
  return C_IFC.clone().multiply(t).multiply(C_INV);
}
/* a world-space rigid move W becomes m' = anchor^-1 · W · anchor · m */
const worldToModel = (W, m) => anchor.clone().invert().multiply(W).multiply(anchor).multiply(m);
function openXf(L) {
  if (XF.L && XF.L !== L) closeXf(true);
  XF.L = L; XF.saved = xfMatrix(L.doc); XF.m = XF.saved.clone(); XF.pick = null; XF.pts = []; XF.angle = 0; XF.base = null;
  ensureXfUi(); $('xfp').hidden = false; renderXf(); xfDraw();
}
function closeXf(revert) {
  if (!XF.L) return;
  if (revert && !XF.m.equals(XF.saved)) applyXf(XF.L, XF.saved);
  XF.L = null; XF.pick = null; XF.pts = []; cv.classList.remove('picking'); xfDraw(); if ($('xfp')) $('xfp').hidden = true; renderView();
}
function setXf(m) { XF.m = m; applyXf(XF.L, m); renderXf(); }
function ensureXfUi() {
  if ($('xfp')) return;
  const st = document.createElement('style');
  st.textContent = '#xfp{position:absolute;top:130px;right:120px;width:min(370px,calc(100% - 20px));max-height:calc(100% - 150px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;box-shadow:0 8px 24px #0003;z-index:7;display:grid;gap:8px;font-size:13px}#xfp h4{margin:0;font:600 15px "Space Grotesk",sans-serif}#xfp .g{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:4px 6px;align-items:center}#xfp input{font-size:13px;padding:4px 6px}#xfp button{min-height:30px;font-size:12px;padding:2px 9px}#xfp .sec2{border-top:1px solid var(--line);padding-top:8px;display:grid;gap:6px}#xfp input.bad{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 10%,var(--bg))}#xfp .steps{color:var(--mute)}#xfp .steps b{color:var(--acc)}#xfp.mini{top:auto;bottom:64px;right:50%;transform:translateX(50%);width:auto;max-width:calc(100% - 20px)}#xfp.mini .steps{color:var(--ink)}';
  document.head.appendChild(st);
  const p = document.createElement('div'); p.id = 'xfp'; p.hidden = true; stage.appendChild(p);
  p.addEventListener('click', xfUiClick); p.addEventListener('change', xfUiChange);
  p.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.dataset?.kind) { xfUiChange(e); xfApplyNumbers(); } else if (e.target.id === 'xfang') { xfUiChange(e); $('xfrot')?.click(); } });
}
function renderXf() {
  const p = $('xfp'); if (!p || !XF.L) return;
  const o = xfParts(XF.m), u = unitLabel(), dirty = !XF.m.equals(XF.saved), n = (k, v, lab) => { const ang = k[0] === 'r'; return '<label for="xf-' + k + '">' + lab + '</label><input id="xf-' + k + '" data-kind="' + (ang ? 'ang' : 'len') + '" type="text" autocomplete="off" spellcheck="false" value="' + esc(ang ? fmtAng(v) : fmtLen(v, true)) + '" title="' + (ang ? 'Degrees, e.g. 45, -12.5, 30d 15m' : 'e.g. 10&#39;-6 1/2&quot;, 6&quot;, 1/4&quot;, 3.5m, 350mm, 10&#39; + 6&quot;') + '">'; };
  const stepTxt = XF.pick === 'pa' ? (XF.pts.length === 0 ? 'Click the <b>base point</b> on ' + esc(XF.L.doc.name) : 'Click the <b>destination point</b> (any model)')
    : XF.pick === '3p' ? (XF.pts.length < 3 ? 'Click <b>source point ' + (XF.pts.length + 1) + ' of 3</b> on ' + esc(XF.L.doc.name) : 'Click <b>target point ' + (XF.pts.length - 2) + ' of 3</b> (where source point ' + (XF.pts.length - 2) + ' should go)') : '';
  p.classList.toggle('mini', !!XF.pick);
  if (XF.pick) { p.innerHTML = '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span class="steps">' + stepTxt + '</span><button id="' + (XF.pick === 'pa' ? 'xfpa' : 'xf3p') + '" title="Stop picking">Cancel</button></div>'; return; }
  p.innerHTML = '<div class="row" style="justify-content:space-between"><h4>Transform — ' + esc(XF.L.doc.name) + '</h4><button class="ic" id="xfx" title="Close (undo unsaved changes)">✕</button></div>' +
    '<span class="mute">Applies to every version of this model and to every view. Rigid only — no scale. Original file unchanged.</span>' +
    '<div class="sec2"><b>Numeric (IFC axes)</b> <span class="mute">type like Revit: 10&#39;-6 1/2&quot;, 6&quot;, 3.5m, 350mm, 10&#39; + 6&quot; · plain numbers = ' + u + '</span><div class="g">' + n('x', o.x, 'Move X') + n('rz', o.rz, 'Rotate Z') + n('y', o.y, 'Move Y') + n('rx', o.rx, 'Rotate X') + n('z', o.z, 'Move Z') + n('ry', o.ry, 'Rotate Y') + '</div><div class="row"><button id="xfnum">Apply numbers</button><span class="mute">Rotation is about the project origin, like Navisworks.</span></div></div>' +
    '<div class="sec2"><b>Point + angle</b> <span class="mute">(like Forma coordination)</span><div class="row"><button id="xfpa"' + (XF.pick === 'pa' ? ' class="on"' : '') + '>Pick base → destination</button><label for="xfang">Angle</label><input id="xfang" type="text" autocomplete="off" value="' + fmtAng(XF.angle) + '" style="width:90px"><button id="xfrot"' + (XF.base ? '' : ' disabled') + ' title="Rotate about the destination point, in plan">Rotate</button></div></div>' +
    '<div class="sec2"><b>3-point align</b> <span class="mute">(no scale: point 1 lands exactly, 1→2 sets the direction, 3 sets the plane)</span><div class="row"><button id="xf3p"' + (XF.pick === '3p' ? ' class="on"' : '') + '>Pick 3 source + 3 target points</button></div></div>' +
    (stepTxt ? '<div class="steps">' + stepTxt + ' · Esc cancels</div>' : '') +
    '<div class="row" style="border-top:1px solid var(--line);padding-top:8px"><button id="xfsave" class="' + (dirty ? 'on' : '') + '"' + (dirty ? '' : ' disabled') + '>Save transform</button><button id="xfundo"' + (dirty ? '' : ' disabled') + '>Undo changes</button><button id="xfreset" class="danger"' + (XF.m.equals(new THREE.Matrix4()) ? ' disabled' : '') + '>Reset to original</button></div>';
}
function xfUiChange(e) {
  const t = e.target;
  if (t.id === 'xfang') { const a = parseAng(t.value); t.classList.toggle('bad', isNaN(a)); if (!isNaN(a)) { XF.angle = a; t.value = fmtAng(a); } return; }
  if (t.dataset.kind) { const v = t.dataset.kind === 'ang' ? parseAng(t.value) : smartLen(t.value); t.classList.toggle('bad', isNaN(v)); if (!isNaN(v)) t.value = t.dataset.kind === 'ang' ? fmtAng(v) : fmtLen(v, true); }
}
function xfApplyNumbers() {
  const vals = {}; let bad = null;
  for (const k of ['x','y','z','rx','ry','rz']) { const el = $('xf-' + k), v = el.dataset.kind === 'ang' ? parseAng(el.value) : smartLen(el.value); el.classList.toggle('bad', isNaN(v)); if (isNaN(v)) bad = bad || el; vals[k] = v; }
  if (bad) { bad.focus(); return toast('A value isn’t understood — try 10’-6", 6", 3.5m, 350mm or 45'); }
  setXf(xfFromParts(vals));
}
async function xfUiClick(e) {
  const t = e.target.closest('button'); if (!t || !XF.L) return;
  if (t.id === 'xfx') return closeXf(true);
  if (t.id === 'xfnum') return xfApplyNumbers();
  if (t.id === 'xfpa' || t.id === 'xf3p') { setMeasure?.(null); XF.pick = XF.pick === (t.id === 'xfpa' ? 'pa' : '3p') ? null : (t.id === 'xfpa' ? 'pa' : '3p'); XF.pts = []; if (t.id === 'xfpa') XF.base = null; cv.classList.toggle('picking', !!XF.pick); xfDraw(); renderXf(); return; }
  if (t.id === 'xfrot' && XF.base) { const a = (XF.angle || 0)*Math.PI/180, q = XF.base; const W = new THREE.Matrix4().makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z)); setXf(worldToModel(W, XF.m)); return; }
  if (t.id === 'xfundo') return setXf(XF.saved.clone());
  if (t.id === 'xfreset') return setXf(new THREE.Matrix4());
  if (t.id === 'xfsave') {
    if (!ensureDb() || !XF.L.doc.id) return;
    const id = XF.L.doc.id, ident = XF.m.equals(new THREE.Matrix4());
    try { await db.doc('models/' + id).update({transform: ident ? null : {m:XF.m.toArray(), updatedAt:nowISO()}, updatedAt:nowISO()}); XF.saved = XF.m.clone(); XF.L.xfKey = JSON.stringify(ident ? null : XF.m.toArray()); toast('Transform saved for ' + XF.L.doc.name); renderXf(); renderView(); }
    catch (err) { toast('Could not save: ' + err.message); }
  }
}
function xfClick(x, y) {
  const s = (typeof snapAt === 'function' ? snapAt(x, y) : null) || (() => { const h = pick(x, y); return h ? {p:h.point.clone()} : null; })();
  if (!s) return toast('Click on the model');
  XF.pts.push(s.p.clone());
  if (XF.pick === 'pa' && XF.pts.length === 2) {
    const [a, b] = XF.pts, W = new THREE.Matrix4().makeTranslation(b.x - a.x, b.y - a.y, b.z - a.z);
    XF.base = b.clone(); XF.pick = null; XF.pts = []; cv.classList.remove('picking'); setXf(worldToModel(W, XF.m));
    if (XF.angle) $('xfrot')?.click(); toast('Moved. Enter an angle and press Rotate to turn it about that point.');
  } else if (XF.pick === '3p' && XF.pts.length === 6) {
    const f = (a, b, c) => { const ax = b.clone().sub(a).normalize(), n = ax.clone().cross(c.clone().sub(a)); if (n.length() < 1e-9) return null; n.normalize(); const ay = n.clone().cross(ax); return new THREE.Matrix4().makeBasis(ax, ay, n).setPosition(a); };
    const S = f(...XF.pts.slice(0, 3)), T = f(...XF.pts.slice(3));
    XF.pick = null; cv.classList.remove('picking');
    if (!S || !T) { XF.pts = []; xfDraw(); renderXf(); return toast('Points are in a straight line — pick three points that form a triangle'); }
    const W = T.multiply(S.invert()); XF.pts = []; setXf(worldToModel(W, XF.m)); toast('Aligned. Check it, then Save transform.');
  }
  xfDraw(); renderXf();
}
function xfDraw() {
  for (const o of [...xfGroup.children]) { xfGroup.remove(o); o.geometry?.dispose(); }
  if (typeof dot === 'function') XF.pts.forEach((p, i) => xfGroup.add(dot(p, typeof dotTex !== 'undefined' ? dotTex : undefined, XF.pick === '3p' && i >= 3 ? 9 : 7)));
  if (XF.pick === '3p' && XF.pts.length > 1) { const src = XF.pts.slice(0, 3); if (src.length > 1) xfGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(src), new THREE.LineBasicMaterial({color:0xff2e7e, depthTest:false}))); }
  redraw();
}

/* ================= batched rendering: each model draws as a few big meshes instead of one draw call per element =================
   Element meshes stay the source of truth (picking, visibility, materials, other tools). Just before each frame, elements are
   grouped by their current material into shared-geometry "proxy" meshes; during the draw the element meshes are switched off.
   Elements moved on screen (own matrix) or with per-element materials simply draw on their own. */
function buildStatic(L) {
  const lists = {o:[], g:[]};
  for (const m of L.meshes.values()) lists[m.userData.base === matGlass ? 'g' : 'o'].push(m);
  L.srcs = {}; L.bstate = new Map(); L.bdirty = true;
  for (const k of ['o', 'g']) {
    const list = lists[k]; if (!list.length) continue;
    let nv = 0, ni = 0; for (const m of list) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
    const pos = new Float32Array(nv*3), nor = new Float32Array(nv*3), col = new Float32Array(nv*3), idx = new Uint32Array(ni); let ov = 0, oi = 0;
    for (const m of list) {
      const g = m.geometry, a = g.attributes, gi = g.index.array;
      pos.set(a.position.array, ov*3); if (a.normal) nor.set(a.normal.array, ov*3); if (a.color) col.set(a.color.array, ov*3);
      for (let q = 0; q < gi.length; q++) idx[oi + q] = gi[q] + ov;
      m.userData.pr = {src:k, start:oi, count:gi.length}; ov += a.position.count; oi += gi.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    L.srcs[k] = {geo, idx, proxies:new Map()};
  }
}
const SHARED = ['position', 'normal', 'color'];
function makeProxy(L, src, mt, cap) {
  const g = new THREE.BufferGeometry(); for (const a of SHARED) g.setAttribute(a, src.geo.attributes[a]);
  const ia = new THREE.BufferAttribute(new Uint32Array(cap), 1); ia.setUsage(THREE.DynamicDrawUsage); g.setIndex(ia);
  g.boundingBox = src.geo.boundingBox; g.boundingSphere = src.geo.boundingSphere;
  const p = new THREE.Mesh(g, mt); p.matrixAutoUpdate = false; p.raycast = () => {}; p.visible = false; p.userData.proxy = true;
  L.group.add(p); p.updateMatrixWorld(true); src.proxies.set(mt, p); return p;
}
function dropProxy(L, src, mt, p) { L.group.remove(p); for (const a of SHARED) p.geometry.deleteAttribute(a); p.geometry.dispose(); src.proxies.delete(mt); }
const staticMesh = m => { const e = m.matrix.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };
function syncBatches(L) {
  const st = L.bstate; let changed = L.bdirty; L.bdirty = false;
  for (const m of L.meshes.values()) {
    const s = m.visible && m.userData.pr && !Array.isArray(m.material) && staticMesh(m) && m.parent === L.group ? m.material : null;
    if (st.get(m) !== s) { st.set(m, s); changed = true; }
  }
  if (!changed) return;
  const buckets = new Map();
  for (const [m, mt] of st) { if (!mt) continue; let b = buckets.get(mt); if (!b) buckets.set(mt, b = {o:[], g:[]}); b[m.userData.pr.src].push(m); }
  const keep = new Set();
  for (const [mt, b] of buckets) for (const k of ['o', 'g']) {
    const list = b[k], src = L.srcs[k]; if (!list.length || !src) continue;
    let n = 0; for (const m of list) n += m.userData.pr.count;
    let p = src.proxies.get(mt);
    if (p && p.geometry.index.array.length < n) { dropProxy(L, src, mt, p); p = null; }
    if (!p) p = makeProxy(L, src, mt, Math.max(1024, Math.ceil(n*1.25)));
    const arr = p.geometry.index.array; let o = 0;
    for (const m of list) { const pr = m.userData.pr; arr.set(src.idx.subarray(pr.start, pr.start + pr.count), o); o += pr.count; }
    const ia = p.geometry.index; ia.clearUpdateRanges(); ia.addUpdateRange(0, n); ia.needsUpdate = true;
    p.geometry.setDrawRange(0, n); keep.add(p);
  }
  for (const src of Object.values(L.srcs)) for (const [mt, p] of [...src.proxies]) if (!keep.has(p)) dropProxy(L, src, mt, p);
}
{
  const draw = renderer.render.bind(renderer);
  renderer.render = (sc, cam) => {
    if (sc !== scene || !views.length) return draw(sc, cam);
    const off = [], on = [];
    for (const L of views) {
      if (!L.srcs) continue;
      syncBatches(L);
      for (const [m, mt] of L.bstate) if (mt && m.visible) { m.visible = false; off.push(m); }
      for (const src of Object.values(L.srcs)) for (const p of src.proxies.values()) { p.visible = true; on.push(p); }
    }
    try { draw(sc, cam); } finally { for (const m of off) m.visible = true; for (const p of on) p.visible = false; }
  };
}

/* ---------- names and properties: STEP text escapes decoded, every property kind shown, fuller fallbacks for unnamed items ---------- */
function decStep(s) {
  return s.replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, h) => String.fromCharCode(...h.match(/.{4}/g).map(x => parseInt(x, 16))))
    .replace(/\\X4\\((?:[0-9A-F]{8})+)\\X0\\/gi, (_, h) => String.fromCodePoint(...h.match(/.{8}/g).map(x => parseInt(x, 16))))
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128)).replace(/\\P[A-I]\\/g, '').replace(/\\\\/g, '\\');
}
const numFmt = v => typeof v === 'number' ? +v.toFixed(6) : v;
const isRef = v => v && typeof v === 'object' && !Array.isArray(v) && (v.type === 5 || v.expressID != null);
/* one property (single, enumerated, list, bounded, table, reference value, or a quantity) as text */
function propText(q) {
  if (!q || typeof q !== 'object') return '';
  const one = k => numFmt(val(q[k])), list = k => [].concat(q[k] || []).map(x => numFmt(val(x))).filter(x => x !== '').join(', ');
  for (const k of ['NominalValue', 'LengthValue', 'AreaValue', 'VolumeValue', 'CountValue', 'WeightValue', 'TimeValue']) { const v = one(k); if (v !== '') return v; }
  if (q.EnumerationValues) return list('EnumerationValues');
  if (q.ListValues) return list('ListValues');
  if (q.UpperBoundValue || q.LowerBoundValue || q.SetPointValue) { const lo = one('LowerBoundValue'), hi = one('UpperBoundValue'), sp = one('SetPointValue'); return [lo !== '' || hi !== '' ? lo + ' – ' + hi : '', sp !== '' ? 'set point ' + sp : ''].filter(Boolean).join(', '); }
  if (q.DefiningValues) { const a = [].concat(q.DefiningValues || []), b = [].concat(q.DefinedValues || []); return a.map((x, i) => numFmt(val(x)) + ' → ' + numFmt(val(b[i]))).join('; '); }
  if (q.PropertyReference) { const r = q.PropertyReference; return isRef(r) && !r.type ? '' : val(r.Name) || val(r.Description) || (r.type ? prettyClass(r.type) : ''); }
  return '';
}
/* rows for a property set or quantity set; complex properties and complex quantities open into "Parent › Child" rows */
function propRows(items, pfx = '', d = 0) {
  const rows = [];
  for (const q of [].concat(items || [])) { if (!q || typeof q !== 'object') continue; const n = pfx + val(q.Name);
    const kids = q.HasProperties || q.HasQuantities;
    if (kids && d < 4) rows.push(...propRows(kids, n + ' › ', d + 1)); else rows.push([n, propText(q)]); }
  return rows;
}
/* every plain direct attribute of an entity (LongName, Elevation, OverallHeight, ElementType…), skipping links to other entities */
function attrRows(line, skip = []) {
  const out = [], no = new Set(['expressID', 'type', 'OwnerHistory', 'ObjectPlacement', 'Representation', 'RepresentationMaps', 'HasPropertySets', 'HasProperties', ...skip]);
  for (const [k, v] of Object.entries(line || {})) { if (no.has(k) || v == null || isRef(v)) continue;
    const t = Array.isArray(v) ? (v.some(isRef) ? '' : v.map(x => numFmt(val(x))).join(', ')) : numFmt(val(v)); if (t !== '' && t != null) out.push([k.replace(/([a-z])([A-Z])/g, '$1 $2'), t]); }
  return out;
}
/* material of an element, or of its type: layers with thickness, profiles, constituents, lists */
function matRows(L, id, ix) {
  const rel = L.matRel?.get(id) ?? (ix?.typeId != null ? L.matRel?.get(ix.typeId) : null); if (!rel) return ix?.Material ? [['Material', ix.Material]] : [];
  const rows = [], walk = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 6) return;
    if (o.ForLayerSet) return walk(o.ForLayerSet, d + 1); if (o.ForProfileSet) return walk(o.ForProfileSet, d + 1);
    if (o.MaterialLayers) { if (val(o.LayerSetName)) rows.push(['Layer set', val(o.LayerSetName)]); [].concat(o.MaterialLayers).forEach((x, i) => rows.push(['Layer ' + (i + 1), [val(x?.Material?.Name) || val(x?.Name) || '(no material)', val(x?.LayerThickness) !== '' ? numFmt(val(x.LayerThickness)) : '', val(x?.IsVentilated) === true || val(x?.IsVentilated) === 'T' ? 'ventilated' : ''].filter(v => v !== '').join(' · ')])); return; }
    if (o.MaterialProfiles) { [].concat(o.MaterialProfiles).forEach((x, i) => rows.push(['Profile ' + (i + 1), [val(x?.Material?.Name) || '(no material)', val(x?.Name), val(x?.Profile?.ProfileName)].filter(v => v !== '').join(' · ')])); return; }
    if (o.MaterialConstituents) { [].concat(o.MaterialConstituents).forEach(x => rows.push([val(x?.Name) || 'Constituent', [val(x?.Material?.Name), val(x?.Category), val(x?.Fraction) !== '' ? numFmt(val(x.Fraction)) : ''].filter(v => v !== '').join(' · ')])); return; }
    if (o.Materials) { [].concat(o.Materials).forEach((x, i) => rows.push(['Material ' + (i + 1), val(x?.Name)])); return; }
    if (val(o.Name) !== '') rows.push(['Material', val(o.Name)]); if (val(o.Category) !== '') rows.push(['Category', val(o.Category)]); };
  walk(rel); return rows.length ? rows : ix?.Material ? [['Material', ix.Material]] : [];
}
/* a tree item's label: its Name, else LongName, its type's name, ObjectType or Tag, else the class with its number */
function treeLabel(L, n) {
  const l = lineOf(L, n.expressID) || {}, ok = v => { v = String(v ?? '').trim(); return /[A-Za-z0-9\u00C0-\uFFFF]/.test(v) ? v : ''; }, nm = ok(val(l.Name)), cls = prettyClass(n.type); if (nm !== '') return nm;
  let ix = null; try { ix = buildIndex(L).get(n.expressID); } catch {}
  return ok(val(l.LongName)) || ok(ix?.Type) || ok(val(l.ObjectType)) || (ok(val(l.Tag)) ? cls + ' ' + val(l.Tag) : '') || cls + ' #' + n.expressID;
}

/* ---------- Library filter: show coordination models, models, or both (coordination models come first) ---------- */
function libFiltHtml(nc, nm) {
  return '<div class="libfilt" role="group" aria-label="Show"><button data-lf="co" aria-pressed="' + libFilt.co + '"' + (libFilt.co ? ' class="on"' : '') + ' title="Show or hide coordination models">Coordination models <em>' + nc + '</em></button>' +
    '<button data-lf="m" aria-pressed="' + libFilt.m + '"' + (libFilt.m ? ' class="on"' : '') + ' title="Show or hide models">Models <em>' + nm + '</em></button></div>';
}
$('list').addEventListener('click', e => {
  const b = e.target.closest('[data-lf]'); if (!b) return; e.stopPropagation(); e.preventDefault();
  const k = b.dataset.lf;
  libFilt = {...libFilt, [k]: !libFilt[k]};   /* each chip turns its list on or off */
  store.set('libFilt', libFilt); renderList();
}, true);

/* ================= side tabs: drag to reorder; whole side panel minimises to a rail or expands ================= */
{
  const strip = document.querySelector('.gtabs');
  const applyOrder = () => { const ord = store.get('tabOrder', []); for (const id of ord) { const b = $(id); if (b && b.parentElement === strip) strip.appendChild(b); } const c = $('cmtn'); if (c) strip.appendChild(c); };
  applyOrder();
  let dragId = null;
  strip.addEventListener('dragstart', e => { const b = e.target.closest?.('button'); if (b && b.parentElement === strip) { dragId = b.id; e.dataTransfer.setData('text/x-tab', b.id); } });
  strip.addEventListener('dragend', () => { dragId = null; strip.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore')); });
  strip.addEventListener('dragover', e => { if (!dragId) return; const b = e.target.closest('button'); e.preventDefault(); strip.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore')); if (b && b.id !== dragId) b.classList.add('dropbefore'); });
  strip.addEventListener('drop', e => {
    if (!dragId) return; e.preventDefault(); e.stopPropagation();
    const b = e.target.closest('button'), d = $(dragId); strip.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore'));
    if (d && b && b !== d) strip.insertBefore(d, b); else if (d && !b) strip.insertBefore(d, $('cmtn'));
    store.set('tabOrder', [...strip.querySelectorAll('button')].map(x => x.id)); dragId = null;
  });
  /* minimise / expand */
  let sideSize = store.get('sideSize', 'normal');
  const hdr = document.querySelector('.side>header'), win = document.createElement('span'); win.className = 'sidewin';
  win.innerHTML = '<button data-sw="min" aria-label="Minimise the side panel"></button><button data-sw="max" aria-label="Expand the side panel"></button>';
  hdr.appendChild(win);
  const arrow = () => { const right = document.body.classList.contains('sp-right'), top = document.body.classList.contains('sp-top'), bot = document.body.classList.contains('sp-bottom'); return top ? ['▴','▾'] : bot ? ['▾','▴'] : right ? ['»','«'] : ['«','»']; };
  function sizeApply() {
    document.body.classList.toggle('side-min', sideSize === 'min'); document.body.classList.toggle('side-max', sideSize === 'max');
    const [mn, rs] = arrow(), bmin = win.querySelector('[data-sw=min]'), bmax = win.querySelector('[data-sw=max]');
    bmin.textContent = sideSize === 'min' ? rs : mn; bmin.title = sideSize === 'min' ? 'Restore the side panel' : 'Minimise the side panel to a tab rail';
    bmax.textContent = sideSize === 'max' ? '⤡' : '⤢'; bmax.title = sideSize === 'max' ? 'Back to normal width' : 'Expand the side panel';
    redraw?.();
  }
  window.__sideSize = s => { sideSize = s; store.set('sideSize', s); sizeApply(); };
  win.addEventListener('click', e => { const b = e.target.closest('[data-sw]'); if (!b) return; e.stopPropagation(); const w = b.dataset.sw; __sideSize(w === 'min' ? (sideSize === 'min' ? 'normal' : 'min') : (sideSize === 'max' ? 'normal' : 'max')); });
  strip.addEventListener('click', () => { if (sideSize === 'min') __sideSize('normal'); }, true);
  new MutationObserver(sizeApply).observe(document.body, {attributes:true, attributeFilter:['class']});
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); __sideSize(sideSize === 'min' ? 'normal' : 'min'); } });
  sizeApply();
}

