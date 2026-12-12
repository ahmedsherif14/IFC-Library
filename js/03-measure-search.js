'use strict';
/* IFC Library, part 03-measure-search.js: measure + markups, search (find items) + sets.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= measure + markups (kept in 3D, saved with views and comments) ================= */
let markups = [], mSeq = 0, measureMode = null, mPts = [], mFace = null, showMarkups = true, units = store.get('units', 'ftin');
const markGroup = new THREE.Group(), tmpGroup = new THREE.Group(); markGroup.renderOrder = 999; scene.add(markGroup); scene.add(tmpGroup);
const MC = 0xff2e7e, mLine = new THREE.LineBasicMaterial({color:MC, depthTest:false, transparent:true}), mLineLight = new THREE.LineBasicMaterial({color:MC, depthTest:false, transparent:true, opacity:0.4});
/* precision per unit: fractions of an inch (2…256), decimal steps, or 'exact' (no rounding beyond float precision) */
const PREC = {ftin:[['exact','Exact (0.0001")'],['256','1/256"'],['128','1/128"'],['64','1/64"'],['32','1/32"'],['16','1/16"'],['8','1/8"'],['4','1/4"'],['2','1/2"']],
  in:[['exact','Exact (0.0001")'],['256','1/256"'],['128','1/128"'],['64','1/64"'],['32','1/32"'],['16','1/16"'],['8','1/8"'],['4','1/4"']],
  mm:[['exact','Exact (0.001 mm)'],['0.01','0.01 mm'],['0.1','0.1 mm'],['1','1 mm']], m:[['exact','Exact (0.000001 m)'],['0.0001','0.0001 m'],['0.001','0.001 m'],['0.01','0.01 m']]};
let precs = store.get('precs', {ftin:'exact', in:'exact', mm:'exact', m:'exact'});
const prec = () => precs[units] || 'exact';
function fracIn(x, den) { let w = Math.floor(x + 1e-9), f = Math.round((x - w)*den); if (f === den) { w++; f = 0; } if (!f) return String(w); let n = f, d = den; while (n % 2 === 0) { n /= 2; d /= 2; } return (w ? w + ' ' : '') + n + '/' + d; }
function fmtLen(m, signed) {
  const neg = signed && m < 0 ? '−' : ''; m = Math.abs(m); const p = prec();
  if (units === 'mm') { const v = m*1000; return neg + (p === 'exact' ? v.toFixed(3) : (Math.round(v/+p)*+p).toFixed(Math.max(0, -Math.floor(Math.log10(+p))))) + ' mm'; }
  if (units === 'm') return neg + (p === 'exact' ? m.toFixed(6) : (Math.round(m/+p)*+p).toFixed(-Math.floor(Math.log10(+p)))) + ' m';
  const inches = m/0.0254;
  if (p === 'exact') {
    if (units === 'in') return neg + inches.toFixed(4) + '"';
    const ft = Math.floor(inches/12 + 1e-9), r = inches - ft*12; return neg + ft + "'-" + r.toFixed(4) + '"';
  }
  const den = +p, tin = Math.round(inches*den)/den;
  if (units === 'in') return neg + fracIn(tin, den) + '"';
  const ft = Math.floor(tin/12 + 1e-9), inch = tin - ft*12, fi = fracIn(inch, den); return neg + ft + "'-" + (inch > 0 && inch < 1 ? '0 ' + fi : fi) + '"';
}
const V = a => new THREE.Vector3().fromArray(a);
function measureValue(mk) {
  const p = mk.pts.map(V);
  if (mk.type === 'dist') return p[0].distanceTo(p[1]);
  if (mk.type === 'perp') return p[1].distanceTo(p[2]);
  if (mk.type === 'angle') return p[0].clone().sub(p[1]).angleTo(p[2].clone().sub(p[1])) * 180/Math.PI;
}
const fmtMk = mk => (typeof MXF !== 'undefined' && MXF[mk.type]) ? MXF[mk.type](mk) : mk.type === 'angle' ? measureValue(mk).toFixed(prec() === 'exact' ? 4 : 2) + '°' : fmtLen(measureValue(mk));
function deltas(mk) { const d = frameIFC(V(mk.pts[1]).sub(V(mk.pts[0]))); return ['<span style="color:#e5484d">ΔX ' + fmtLen(d[0], true) + '</span>', '<span style="color:#2f9e44">ΔY ' + fmtLen(d[1], true) + '</span>', '<span style="color:#2563eb">ΔZ ' + fmtLen(d[2], true) + '</span>'].join(' · ') + (frame.rx || frame.ry || frame.rz ? ' (turned axes)' : ''); }
function spriteScale(sp) { const H = cv.clientHeight || 600, k = (ortho ? 2*orthoHalfH() : 2*Math.tan(camera.fov*Math.PI/360))/H; sp.scale.set(sp.userData.px[0]*k, sp.userData.px[1]*k, 1); }
window.__rescale = () => rescaleSprites();
function rescaleSprites() { [markGroup, tmpGroup].forEach(g => g.traverse(o => { if (o.isSprite) spriteScale(o); })); }
function labelSprite(text, light, bg) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = '600 26px Inter, system-ui, sans-serif', fn = '700 18px Inter, system-ui, sans-serif';
  const mm = /^#(\d+)\s+/.exec(text); let no = null; if (mm) { no = mm[1]; text = text.slice(mm[0].length); }
  x.font = fn; const nw = no ? Math.max(26, Math.ceil(x.measureText(no).width) + 12) : 0; x.font = f;
  const h = 40, x0 = no ? nw + 5 : 0, w = Math.ceil(x.measureText(text).width) + 24 + x0; c.width = w; c.height = h;
  const col = bg || (light ? 'rgba(255,46,126,0.75)' : '#ff2e7e');
  if (no) { x.fillStyle = '#fff'; x.strokeStyle = col; x.lineWidth = 2.5; x.beginPath(); x.roundRect(1.5, 8.5, nw - 3, h - 17, (h - 17)/2); x.fill(); x.stroke(); x.fillStyle = col; x.font = fn; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(no, nw/2, h/2 + 1); }
  x.fillStyle = col; x.beginPath(); x.roundRect(x0, 0, w - x0, h, 10); x.fill();
  x.fillStyle = '#fff'; x.font = f; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(text, x0 + 12, h/2 + 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:t, depthTest:false, sizeAttenuation:false, transparent:true}));
  sp.userData.px = [w/2, h/2]; sp.renderOrder = 1000; spriteScale(sp); return sp;
}

const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(16,16,14,0,7); x.fill(); x.fillStyle = '#ff2e7e'; x.beginPath(); x.arc(16,16,10,0,7); x.fill(); const t = new THREE.CanvasTexture(c); return t; })();
const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.strokeStyle = '#ff2e7e'; x.lineWidth = 4; x.beginPath(); x.arc(16,16,12,0,7); x.stroke(); return new THREE.CanvasTexture(c); })();
function dot(p, tex = dotTex, px = 7) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, depthTest:false, sizeAttenuation:false, transparent:true})); sp.position.copy(p); sp.userData.px = [px, px]; sp.renderOrder = 1001; spriteScale(sp); return sp; }
const seg = (pts, m = mLine) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m); l.renderOrder = 999; return l; };
function buildMarkup(mk, light) {
  const g = new THREE.Group(), p = mk.pts.map(V), lab = (light ? '' : '#' + mk.no + '  ') + (mk.ax ? mk.ax.toUpperCase() + ' ' : '') + fmtMk(mk);
  if (mk.type === 'dist' && showLegs && !mk.ax) legsFor(mk, g, light);
  if (mk.type === 'dist') { g.add(seg([p[0], p[1]], mk.ax ? axMat[mk.ax] : light ? mLineLight : mLine), dot(p[0]), dot(p[1])); const L = labelSprite(lab, light, mk.ax ? {x:'#e5484d', y:'#2f9e44', z:'#2563eb'}[mk.ax] : undefined); L.position.copy(p[0]).lerp(p[1], 0.5); g.add(L); }
  if (mk.type === 'perp') { g.add(seg([p[1], p[2]]), seg([p[0], p[2]], mLineLight), dot(p[0], ringTex, 9), dot(p[1]), dot(p[2])); const L = labelSprite(lab + ' perp.', light); L.position.copy(p[1]).lerp(p[2], 0.5); g.add(L); }
  if (mk.type === 'angle') { g.add(seg([p[0], p[1], p[2]]), dot(p[0]), dot(p[1]), dot(p[2])); const L = labelSprite(lab, light); L.position.copy(p[1]); g.add(L); }
  return g;
}
function clearGroup(g) { for (const o of [...g.children]) { g.remove(o); o.traverse(x => { x.geometry?.dispose(); if (x.isSprite) { x.material.map !== dotTex && x.material.map !== ringTex && x.material.map?.dispose(); x.material.dispose(); } }); } }
function renderMarkups() { clearGroup(markGroup); if (showMarkups) for (const mk of markups) markGroup.add(buildMarkup(mk)); renderMarkupList(); redraw(); }
const markupData = () => markups.map(m => ({type:m.type, pts:m.pts, ...(m.n ? {n:m.n} : {}), ...(m.ax ? {ax:m.ax} : {})}));
function setMarkups(list) { markups = (list || []).map((m, i) => ({...m, id:++mSeq, no:i+1})); renderMarkups(); }
function addMarkup(mk) { markups.push({...mk, id:++mSeq, no:(markups[markups.length-1]?.no || 0) + 1}); showMarkups = true; renderMarkups(); $('mkpanel').classList.add('open'); }
const MNAME = {dist:'Distance', perp:'Perpendicular', angle:'Angle'};
function renderMarkupList() {
  $('mkbtn').textContent = 'Measurements' + (markups.length ? ' (' + markups.length + ')' : '');
  $('mklist').innerHTML = markups.length ? markups.map(m => '<div class="mkrow" data-m="' + m.id + '"><span class="no">' + m.no + '</span><span><b>' + fmtMk(m) + '</b> <span class="mute">' + MNAME[m.type] + (m.type === 'dist' ? ' · ' + deltas(m) : '') + '</span></span><button class="ic danger" data-mrm aria-label="Delete measurement">✕</button></div>').join('') : '<p class="mute" style="margin:4px 0">Pick Distance, Perpendicular or Angle, then click points on the model. Snaps to corners and edges.</p>';
  $('mkunits').value = units; $('mkshow').checked = showMarkups;
  $('mkprec').innerHTML = PREC[units].map(([v,l]) => '<option value="' + v + '"' + (v === prec() ? ' selected' : '') + '>' + l + '</option>').join('');
}
function setMeasure(m) {
  measureMode = m; mPts = []; mFace = null; updatePreview(null);
  ['dist','perp','angle'].forEach(k => $('ms-'+k).classList.toggle('on', k === m));
  cv.classList.toggle('picking', !!m);
  if (m) { controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; ['sel','orb','pan'].forEach(k => $('m-'+k).classList.remove('on')); $('mkpanel').classList.add('open'); toast(m === 'perp' ? 'Click a face, then the point to measure to it' : m === 'angle' ? 'Click three points: start, corner, end' : 'Click two points (snaps to corners and edges). Press X, Y or Z to lock an axis. Esc to stop.'); }
  else { setMode(navMode); if (axLock) setAxLock(null, true); }
}
['dist','perp','angle'].forEach(k => $('ms-'+k).onclick = () => setMeasure(measureMode === k ? null : k));
function snapAt(x, y) {
  const h = pick(x, y); if (!h) return null;
  const r = cv.getBoundingClientRect(), m = h.object, pos = m.geometry.attributes.position;
  const P = [h.face.a, h.face.b, h.face.c].map(i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  const S = P.map(p => { const v = p.clone().project(camera); return [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; });
  let best = null;
  P.forEach((p, i) => { const d = Math.hypot(S[i][0]-x, S[i][1]-y); if (d < 12 && (!best || d < best.d)) best = {p:p.clone(), d, kind:'vertex'}; });
  if (!best) for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i+1)%3], dx = b[0]-a[0], dy = b[1]-a[1], L2 = dx*dx + dy*dy; if (!L2) continue; const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (y-a[1])*dy)/L2)), d = Math.hypot(a[0]+t*dx-x, a[1]+t*dy-y); if (d < 7 && (!best || d < best.d)) best = {p:P[i].clone().lerp(P[(i+1)%3], t), d, kind:'edge'}; }
  const n = h.face.normal.clone().transformDirection(m.matrixWorld); if (n.dot(ray.ray.direction) > 0) n.negate();
  return {p:best ? best.p : h.point.clone(), kind:best ? best.kind : 'face', n, hit:h};
}
function measureClick(x, y) {
  const s = snapAt(x, y); if (!s) return toast('Click on the model');
  if (measureMode === 'perp') {
    if (!mFace) { mFace = {p:s.p.clone(), n:s.n.clone()}; mPts = [s.p]; toast('Face picked — now click the point to measure from'); return updatePreview(s); }
    const dd = mFace.n.dot(s.p.clone().sub(mFace.p)), foot = s.p.clone().addScaledVector(mFace.n, -dd);
    addMarkup({type:'perp', pts:[mFace.p.toArray(), s.p.toArray(), foot.toArray()], n:mFace.n.toArray()}); mFace = null; mPts = []; return updatePreview(null);
  }
  mPts.push(measureMode === 'dist' && mPts.length === 1 ? lockPt(s.p) : s.p);
  const need = measureMode === 'angle' ? 3 : 2;
  if (mPts.length === need) { addMarkup({type:measureMode, pts:mPts.map(v => v.toArray()), ...(measureMode === 'dist' && axLock ? {ax:axLock} : {})}); mPts = []; }
  updatePreview(s);
}
function updatePreview(s) {
  clearGroup(tmpGroup);
  if (measureMode && s) {
    tmpGroup.add(dot(s.p, s.kind === 'face' ? ringTex : dotTex, s.kind === 'vertex' ? 9 : 7));
    if (measureMode === 'perp' && mFace) { const dd = mFace.n.dot(s.p.clone().sub(mFace.p)), foot = s.p.clone().addScaledVector(mFace.n, -dd); tmpGroup.add(buildMarkup({type:'perp', pts:[mFace.p.toArray(), s.p.toArray(), foot.toArray()]}, true)); }
    else if (mPts.length) { const lp = measureMode === 'dist' && mPts.length === 1 ? lockPt(s.p) : s.p, pts = [...mPts, lp]; if (pts.length >= 2) tmpGroup.add(buildMarkup(measureMode === 'angle' && pts.length === 3 ? {type:'angle', pts:pts.map(v => v.toArray())} : {type:'dist', pts:pts.slice(-2).map(v => v.toArray()), ...(measureMode === 'dist' && axLock ? {ax:axLock} : {})}, true)); if (lp !== s.p) tmpGroup.add(dot(lp)); }
    for (const p of mPts) tmpGroup.add(dot(p));
  }
  redraw();
}
let hoverT = 0, hoverXY = null;
cv.addEventListener('pointermove', e => { if (!measureMode || e.buttons) return; hoverXY = [e.clientX, e.clientY]; cancelAnimationFrame(hoverT); hoverT = requestAnimationFrame(() => updatePreview(snapAt(...hoverXY))); });
cv.addEventListener('pointerleave', () => { if (measureMode) updatePreview(null); });
$('mkbtn').onclick = () => $('mkpanel').classList.toggle('open');
$('mkpanel').addEventListener('click', async e => {
  const t = e.target, row = t.closest('.mkrow');
  if (row && t.closest('[data-mrm]')) { markups = markups.filter(m => m.id !== +row.dataset.m); renderMarkups(); }
  else if (t.id === 'mkclear') { markups = []; renderMarkups(); }
  else if (t.id === 'mkshot') {
    if (!downloads) return toast('Downloads are not available in this view');
    const b = await captureCanvas('image/png'); if (!b) return;
    const name = ((currentView?.name || active?.doc.name || 'view') + '').replace(/[^\w.-]+/g, '_') + '_' + new Date().toISOString().slice(0,10) + '.png';
    try { await downloads.save({filename:name, data:b}); } catch (err) { if (err?.code !== 'declined') toast('Screenshot failed: ' + (err.message || err.code)); }
  }
});
$('mkpanel').addEventListener('change', e => {
  if (e.target.id === 'mkunits') { units = e.target.value; store.set('units', units); renderMarkups(); }
  if (e.target.id === 'mkprec') { precs[units] = e.target.value; store.set('precs', precs); renderMarkups(); }
  if (e.target.id === 'mkshow') { showMarkups = e.target.checked; renderMarkups(); }
});
function captureCanvas(type, q) {
  return new Promise(res => {
    const bg = getComputedStyle(stage).backgroundColor; renderer.setClearColor(new THREE.Color(bg), 1); renderer.render(scene, camera);
    cv.toBlob(b => { renderer.setClearColor(0x000000, 0); redraw(); res(b); }, type, q);
  });
}

/* ================= search (find items) + sets ================= */
const ATTRS = ['Class','Name','Type','Material','ObjectType','Tag','Storey','Model','PredefinedType','Description','GlobalId'];
const QV = ['NominalValue','LengthValue','AreaValue','VolumeValue','CountValue','WeightValue','TimeValue'];
function buildIndex(L) {
  if (L.idx) return L.idx;
  const M = L.modelID, idx = new Map(), cache = new Map();
  for (const [id, m] of L.meshes) { const l = lineOf(L, id); idx.set(id, {Class:m.userData.cls, Name:val(l.Name), ObjectType:val(l.ObjectType), Tag:val(l.Tag), Description:val(l.Description), PredefinedType:val(l.PredefinedType), GlobalId:val(l.GlobalId), Model:L.doc.name || '', Type:'', Material:'', Storey:'', props:{}}); }
  const ids = t => { try { const v = ifc.GetLineIDsWithType(M, t), o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); return o; } catch { return []; } };
  const readPset = pid => { if (cache.has(pid)) return cache.get(pid); let kv = null; try { const p = ifc.GetLine(M, pid, true), nm = val(p.Name) || 'Properties'; kv = {}; for (const [k, v] of propRows(p.HasProperties || p.Quantities || [])) { if (k) kv[nm + '.' + k] = v ?? ''; } } catch {} cache.set(pid, kv); return kv; };
  for (const rid of ids(WebIFC.IFCRELDEFINESBYPROPERTIES)) { let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const kv = r.RelatingPropertyDefinition && readPset(r.RelatingPropertyDefinition.value); if (!kv) continue; for (const o of [].concat(r.RelatedObjects || [])) { const e = idx.get(o.value); if (e) Object.assign(e.props, kv); } }
  /* materials: IfcMaterial, layer sets (and usages), profile sets, constituent sets, lists; types pass theirs to their items */
  const matRel = L.matRel = new Map();
  const matOf = new Map(), mn = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 6) return []; if (o.ForLayerSet) return mn(o.ForLayerSet, d+1); if (o.ForProfileSet) return mn(o.ForProfileSet, d+1);
    if (o.MaterialLayers) return [].concat(o.MaterialLayers).flatMap(x => mn(x?.Material, d+1)); if (o.MaterialProfiles) return [].concat(o.MaterialProfiles).flatMap(x => mn(x?.Material, d+1));
    if (o.MaterialConstituents) return [].concat(o.MaterialConstituents).flatMap(x => mn(x?.Material, d+1)); if (o.Materials) return [].concat(o.Materials).flatMap(x => mn(x, d+1)); const n = val(o.Name); return n ? [n] : []; };
  for (const rid of ids(WebIFC.IFCRELASSOCIATESMATERIAL)) { let r; try { r = ifc.GetLine(M, rid, true); } catch { continue; } const nm = [...new Set(mn(r.RelatingMaterial))].join(' / '); if (!nm) continue; for (const o of [].concat(r.RelatedObjects || [])) { const oid = o?.expressID ?? o?.value; if (oid == null) continue; matOf.set(oid, nm); matRel.set(oid, r.RelatingMaterial); const e = idx.get(oid); if (e) e.Material = nm; } }
  for (const rid of ids(WebIFC.IFCRELDEFINESBYTYPE)) { let r, t; try { r = ifc.GetLine(M, rid, false); t = ifc.GetLine(M, r.RelatingType.value, false); } catch { continue; } const tp = {}; for (const ps of [].concat(t.HasPropertySets || [])) { const kv = ps && readPset(ps.value); if (kv) Object.assign(tp, kv); } for (const o of [].concat(r.RelatedObjects || [])) { const e = idx.get(o.value); if (e) { e.Type = val(t.Name); e.typeId = r.RelatingType.value; if (!e.Material && matOf.get(r.RelatingType.value)) e.Material = matOf.get(r.RelatingType.value); for (const k in tp) if (!(k in e.props)) e.props[k] = tp[k]; } } }
  for (const rid of ids(WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE)) { let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const sn = val(lineOf(L, r.RelatingStructure?.value).Name); for (const o of [].concat(r.RelatedElements || [])) { const e = idx.get(o.value); if (e) e.Storey = sn; } }
  const clsRef = L.clsRef = new Map();
  for (const rid of ids(WebIFC.IFCRELASSOCIATESCLASSIFICATION)) { let r; try { r = ifc.GetLine(M, rid, true); } catch { continue; } const c = r.RelatingClassification; if (!c) continue;
    const src = val(c.ReferencedSource?.Name), t = [val(c.Identification) || val(c.ItemReference), val(c.Name)].filter(x => x !== '').join(' ') + (src ? ' (' + src + ')' : '') || val(c.Edition);
    if (t) for (const o of [].concat(r.RelatedObjects || [])) { const oid = o?.expressID ?? o?.value; if (oid != null) clsRef.set(oid, [...(clsRef.get(oid) || []), t]); } }
  L.idx = idx; return idx;
}
const fieldVal = (e, f) => ATTRS.includes(f) ? e[f] : e.props[f];
const num = v => (typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && !isNaN(+v)) ? +v : null);
function test(e, c) {
  const v = fieldVal(e, c.f), has = v !== undefined && v !== '' && v !== null;
  if (c.op === 'exists') return has; if (c.op === 'missing') return !has; if (!has) return c.op === '≠' || c.op === 'not contains';
  const a = num(v), b = num(c.v), sv = String(v).toLowerCase(), sc = String(c.v ?? '').toLowerCase();
  switch (c.op) {
    case '=': return a != null && b != null ? Math.abs(a - b) < 1e-6 : sv === sc;
    case '≠': return a != null && b != null ? Math.abs(a - b) >= 1e-6 : sv !== sc;
    case 'contains': return sv.includes(sc); case 'not contains': return !sv.includes(sc);
    case 'starts with': return sv.startsWith(sc);
    case '>': return a != null && b != null && a > b; case '<': return a != null && b != null && a < b;
    case '≥': return a != null && b != null && a >= b; case '≤': return a != null && b != null && a <= b;
  } return false;
}
let find = store.get('find', {conds:[{f:'Class', op:'=', v:''}], match:'all', scope:'view'}), findRes = null, sets = [];
const scopeModels = sc => views.filter(v => v.role === 'view' && v.visible && true);
function runFind(q = find, how = 'replace') {
  const conds = q.conds.filter(c => c.f && (c.op === 'exists' || c.op === 'missing' || String(c.v ?? '') !== ''));
  if (!conds.length) return toast('Add at least one condition with a value');
  const out = []; const selOnly = q.scope === 'sel' ? new Set(sel) : null;
  for (const L of scopeModels(q.scope)) { const idx = buildIndex(L); for (const [id, e] of idx) { const k = keyOf(L, id); if (selOnly && !selOnly.has(k)) continue; if (!L.meshes.get(id)?.visible && q.scope !== 'all') continue; const ok = q.match === 'any' ? conds.some(c => test(e, c)) : conds.every(c => test(e, c)); if (ok) out.push(k); } }
  findRes = out; setSel(out, how); if (out.length) fitSel(); toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' found'); if (!$('p-find').hidden) renderFind();
  return out;
}
function fieldList() {
  const f = new Set(ATTRS), vals = {};
  for (const L of scopeModels('view')) { if (!L.idx) continue; for (const e of L.idx.values()) for (const k in e.props) f.add(k); }
  return [...f];
}
function valuesFor(f) {
  const s = new Set(); for (const L of scopeModels('view')) { if (!L.idx) continue; for (const e of L.idx.values()) { const v = fieldVal(e, f); if (v !== '' && v != null) s.add(String(v)); if (s.size > 300) break; } } return [...s].sort();
}
function renderFind() {
  const p = $('p-find'); if (p.hidden) return;
  const vs = views.filter(v => v.role === 'view');
  if (!vs.length) { p.innerHTML = '<p class="mute">Open a model to search it.</p>' + setsHtml(); return; }
  const unindexed = vs.filter(L => !L.idx);
  if (unindexed.length) { p.innerHTML = '<p class="mute">Indexing properties…</p>'; setTimeout(() => { unindexed.forEach(buildIndex); renderFind(); }, 20); return; }
  const fields = fieldList(), ops = ['=','≠','contains','not contains','starts with','>','<','≥','≤','exists','missing'];
  p.innerHTML = '<h3>Find items</h3><div class="row"><select id="fmatch" style="flex:0 1 auto;width:auto"><option value="all"' + (find.match === 'all' ? ' selected' : '') + '>Match all</option><option value="any"' + (find.match === 'any' ? ' selected' : '') + '>Match any</option></select><select id="fscope" style="flex:1 1 140px"><option value="view"' + (find.scope === 'view' ? ' selected' : '') + '>Visible models</option><option value="sel"' + (find.scope === 'sel' ? ' selected' : '') + '>Within selection</option><option value="all"' + (find.scope === 'all' ? ' selected' : '') + '>Include hidden items</option></select></div>' +
    '<datalist id="fflds">' + fields.map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>' +
    find.conds.map((c,i) => '<div class="cond" data-i="' + i + '"><input list="fflds" data-c="f" value="' + esc(c.f) + '" placeholder="Property (e.g. Pset_WallCommon.FireRating)" aria-label="Property"><select data-c="op" aria-label="Operator">' + ops.map(o => '<option' + (o === c.op ? ' selected' : '') + '>' + o + '</option>').join('') + '</select><input list="fv' + i + '" data-c="v" value="' + esc(c.v ?? '') + '" placeholder="Value" aria-label="Value"' + (c.op === 'exists' || c.op === 'missing' ? ' disabled' : '') + '><datalist id="fv' + i + '">' + valuesFor(c.f).slice(0,200).map(v => '<option value="' + esc(v) + '">').join('') + '</datalist><button class="ic" data-crm="' + i + '" aria-label="Remove condition">✕</button></div>').join('') +
    '<div class="row"><button id="fadd">＋ Condition</button><button id="fgo" class="on">Find</button><button id="fgoadd" title="Add results to the current selection">Find + add</button></div>' +
    (findRes ? '<p class="mute">' + findRes.length + ' found · <a href="#" id="fiso">Isolate</a> · <a href="#" id="fhide">Hide</a></p>' : '') +
    '<div class="row"><input id="setname" placeholder="Set name" style="flex:1 1 140px"><button id="savesearch" title="Re-runs the conditions each time — picks up new versions">Save search set</button><button id="savesel"' + (sel.size ? '' : ' disabled') + ' title="Stores the selected items by GUID">Save selection set</button></div>' + setsHtml();
}
function setsHtml() {
  if (!sets.length) return '<h3>Sets</h3><p class="mute">No sets yet. Search sets re-run their conditions; selection sets keep the exact items.</p>';
  const by = {}; sets.forEach(s => (by[s.project || UNSORTED] ||= []).push(s));
  return '<h3>Sets</h3>' + Object.keys(by).sort().map(p => '<div class="mute" style="font-weight:600;margin:6px 0 2px">' + esc(p) + '</div>' + by[p].map(s => '<div class="setrow" data-set="' + esc(s.id) + '"><button class="op" data-srun title="Select these items"><b>' + (s.kind === 'search' ? '⌕ ' : '▣ ') + esc(s.name) + '</b><span class="mute">' + (s.kind === 'search' ? (s.conds || []).map(c => c.f + ' ' + c.op + ' ' + (c.v ?? '')).join(s.match === 'any' ? ' OR ' : ' AND ') : Object.values(s.items || {}).reduce((a,b) => a + b.length, 0) + ' items') + '</span></button>' + (s.kind === 'search' ? '<button class="ic" data-sload title="Load into the editor">Edit</button>' : '') + '<button class="ic" data-sdel title="Delete set">✕</button></div>').join('')).join('');
}
$('p-find').addEventListener('input', e => {
  const t = e.target, row = t.closest('.cond');
  if (row) { const c = find.conds[+row.dataset.i]; c[t.dataset.c] = t.value; store.set('find', find); if (t.dataset.c !== 'v') { const keep = document.activeElement === t; if (t.dataset.c === 'op' || e.inputType === 'insertReplacementText' || !e.inputType) { renderFind(); } } }
  if (t.id === 'fmatch') { find.match = t.value; store.set('find', find); } if (t.id === 'fscope') { find.scope = t.value; store.set('find', find); }
});
$('p-find').addEventListener('change', e => { if (e.target.dataset.c === 'f' || e.target.dataset.c === 'op') renderFind(); });
$('p-find').addEventListener('click', async e => {
  const t = e.target, sr = t.closest('.setrow'), st = sr && sets.find(x => x.id === sr.dataset.set);
  if (t.id === 'fadd') { find.conds.push({f:'', op:'=', v:''}); renderFind(); }
  else if (t.dataset.crm != null) { find.conds.splice(+t.dataset.crm, 1); if (!find.conds.length) find.conds.push({f:'', op:'=', v:''}); store.set('find', find); renderFind(); }
  else if (t.id === 'fgo') runFind(find); else if (t.id === 'fgoadd') runFind(find, 'add');
  else if (t.id === 'fiso') { e.preventDefault(); $('iso').click(); } else if (t.id === 'fhide') { e.preventDefault(); $('hide').click(); }
  else if (t.id === 'savesearch' || t.id === 'savesel') {
    if (!ensureDb()) return; const name = $('setname').value.trim(); if (!name) { $('setname').focus(); return toast('Name the set first'); }
    const project = active?.doc.project || UNSORTED, id = uid('s-');
    try {
      if (t.id === 'savesearch') await db.doc('sets/' + id).set({name, project, kind:'search', match:find.match, scope:find.scope === 'sel' ? 'view' : find.scope, conds:find.conds.filter(c => c.f), createdAt:nowISO()});
      else { const items = {}; for (const k of sel) { const {L, id:eid} = parseKey(k); if (!L?.doc.id || L.role !== 'view') continue; (items[L.doc.id] ||= []).push(val(lineOf(L, eid).GlobalId)); } for (const k in items) items[k] = items[k].slice(0, 5000); await db.doc('sets/' + id).set({name, project, kind:'selection', items, createdAt:nowISO()}); }
      toast('Set saved');
    } catch (err) { toast('Could not save: ' + err.message); }
  }
  else if (st && t.closest('[data-srun]')) {
    if (st.kind === 'search') runFind({conds:st.conds || [], match:st.match || 'all', scope:st.scope || 'view'}, e.ctrlKey || e.metaKey ? 'add' : 'replace');
    else { const out = []; for (const [mid, gs] of Object.entries(st.items || {})) { const L = views.find(v => v.doc.id === mid && v.role === 'view'); if (!L) continue; const G = guidMap(L); for (const g of gs) { const h = G.get(g); if (h) out.push(h.key); } } setSel(out, e.ctrlKey || e.metaKey ? 'add' : 'replace'); if (out.length) fitSel(); toast(out.length ? out.length + ' items selected' : 'None of these items are in the current view'); }
  }
  else if (st && t.closest('[data-sload]')) { find = {conds:JSON.parse(JSON.stringify(st.conds || [])), match:st.match || 'all', scope:st.scope || 'view'}; store.set('find', find); renderFind(); }
  else if (st && t.closest('[data-sdel]')) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Sure?'; return; } try { await db.doc('sets/' + st.id).delete(); } catch (err) { toast(err.message); } }
});
/* "find similar" from the properties panel */
function findSimilar(f, v, add) {
  const c = {f, op:'=', v:String(v)};
  if (add) find.conds.push(c); else find = {conds:[c], match:'all', scope:find.scope === 'sel' ? 'view' : find.scope};
  store.set('find', find); views.filter(L => L.role === 'view' && !L.idx).forEach(buildIndex); runFind(find);
  if (typeof zoneOf === 'function' && zoneOf('search') && zoneOf('search') !== zoneOf('props')) tab('find');
}

