'use strict';
/* measure/markups.js: measurements and markups: draw, label, units, precision, picking points */

let rescaleSprites = rescaleSprites_0;

let labelSprite = labelSprite_0;

let dot = dot_0;

let buildMarkup = buildMarkup_0;

let renderMarkups = renderMarkups_0;

let setMarkups = setMarkups_0;

let renderMarkupList = renderMarkupList_0;

/* ================= measure + markups (kept in 3D, saved with views and comments) ================= */
let markups, mSeq, measureMode, mPts, mFace, showMarkups, units;

function wire_measure_markups() {
  markups = [];
  mSeq = 0;
  measureMode = null;
  mPts = [];
  mFace = null;
  showMarkups = true;
  units = store.get('units', 'ftin');
  markGroup.renderOrder = 999;
  scene.add(markGroup);
  scene.add(tmpGroup);
  MC = 0xff2e7e;
  mLine = new THREE.LineBasicMaterial({color:MC, depthTest:false, transparent:true});
  mLineLight = new THREE.LineBasicMaterial({color:MC, depthTest:false, transparent:true, opacity:0.4});
  precs = store.get('precs', {ftin:'exact', in:'exact', mm:'exact', m:'exact'});
  window.__rescale = () => rescaleSprites();
  dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(16,16,14,0,7); x.fill(); x.fillStyle = '#ff2e7e'; x.beginPath(); x.arc(16,16,10,0,7); x.fill(); const t = new THREE.CanvasTexture(c); return t; })();
  ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.strokeStyle = '#ff2e7e'; x.lineWidth = 4; x.beginPath(); x.arc(16,16,12,0,7); x.stroke(); return new THREE.CanvasTexture(c); })();
  ['dist','perp','angle'].forEach(k => $('ms-'+k).onclick = () => setMeasure(measureMode === k ? null : k));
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
}

const markGroup = new THREE.Group(), tmpGroup = new THREE.Group();

let MC, mLine, mLineLight;

/* precision per unit: fractions of an inch (2…256), decimal steps, or 'exact' (no rounding beyond float precision) */
const PREC = {ftin:[['exact','Exact (0.0001")'],['256','1/256"'],['128','1/128"'],['64','1/64"'],['32','1/32"'],['16','1/16"'],['8','1/8"'],['4','1/4"'],['2','1/2"']],
  in:[['exact','Exact (0.0001")'],['256','1/256"'],['128','1/128"'],['64','1/64"'],['32','1/32"'],['16','1/16"'],['8','1/8"'],['4','1/4"']],
  mm:[['exact','Exact (0.001 mm)'],['0.01','0.01 mm'],['0.1','0.1 mm'],['1','1 mm']], m:[['exact','Exact (0.000001 m)'],['0.0001','0.0001 m'],['0.001','0.001 m'],['0.01','0.01 m']]};

let precs;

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

function measureValue_0(mk) {
  const p = mk.pts.map(V);
  if (mk.type === 'dist') return p[0].distanceTo(p[1]);
  if (mk.type === 'perp') return p[1].distanceTo(p[2]);
  if (mk.type === 'angle') return p[0].clone().sub(p[1]).angleTo(p[2].clone().sub(p[1])) * 180/Math.PI;
}

const fmtMk = mk => (typeof MXF !== 'undefined' && MXF[mk.type]) ? MXF[mk.type](mk) : mk.type === 'angle' ? measureValue(mk).toFixed(prec() === 'exact' ? 4 : 2) + '°' : fmtLen(measureValue(mk));

function deltas(mk) { const d = frameIFC(V(mk.pts[1]).sub(V(mk.pts[0]))); return ['<span style="color:#e5484d">ΔX ' + fmtLen(d[0], true) + '</span>', '<span style="color:#2f9e44">ΔY ' + fmtLen(d[1], true) + '</span>', '<span style="color:#2563eb">ΔZ ' + fmtLen(d[2], true) + '</span>'].join(' · ') + (frame.rx || frame.ry || frame.rz ? ' (turned axes)' : ''); }

function spriteScale(sp) { const H = cv.clientHeight || 600, k = (ortho ? 2*orthoHalfH() : 2*Math.tan(camera.fov*Math.PI/360))/H; sp.scale.set(sp.userData.px[0]*k, sp.userData.px[1]*k, 1); }

function rescaleSprites_0() { [markGroup, tmpGroup].forEach(g => g.traverse(o => { if (o.isSprite) spriteScale(o); })); }

function labelSprite_0(text, light, bg) {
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

let dotTex;

let ringTex;

function dot_0(p, tex = dotTex, px = 7) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, depthTest:false, sizeAttenuation:false, transparent:true})); sp.position.copy(p); sp.userData.px = [px, px]; sp.renderOrder = 1001; spriteScale(sp); return sp; }

const seg = (pts, m = mLine) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m); l.renderOrder = 999; return l; };

function buildMarkup_0(mk, light) {
  const g = new THREE.Group(), p = mk.pts.map(V), lab = (light ? '' : '#' + mk.no + '  ') + (mk.ax ? mk.ax.toUpperCase() + ' ' : '') + fmtMk(mk);
  if (mk.type === 'dist' && showLegs && !mk.ax) legsFor(mk, g, light);
  if (mk.type === 'dist') { g.add(seg([p[0], p[1]], mk.ax ? axMat[mk.ax] : light ? mLineLight : mLine), dot(p[0]), dot(p[1])); const L = labelSprite(lab, light, mk.ax ? {x:'#e5484d', y:'#2f9e44', z:'#2563eb'}[mk.ax] : undefined); L.position.copy(p[0]).lerp(p[1], 0.5); g.add(L); }
  if (mk.type === 'perp') { g.add(seg([p[1], p[2]]), seg([p[0], p[2]], mLineLight), dot(p[0], ringTex, 9), dot(p[1]), dot(p[2])); const L = labelSprite(lab + ' perp.', light); L.position.copy(p[1]).lerp(p[2], 0.5); g.add(L); }
  if (mk.type === 'angle') { g.add(seg([p[0], p[1], p[2]]), dot(p[0]), dot(p[1]), dot(p[2])); const L = labelSprite(lab, light); L.position.copy(p[1]); g.add(L); }
  return g;
}

function clearGroup(g) { for (const o of [...g.children]) { g.remove(o); o.traverse(x => { x.geometry?.dispose(); if (x.isSprite) { x.material.map !== dotTex && x.material.map !== ringTex && x.material.map?.dispose(); x.material.dispose(); } }); } }

function renderMarkups_0() { clearGroup(markGroup); if (showMarkups) for (const mk of markups) markGroup.add(buildMarkup(mk)); renderMarkupList(); redraw(); }

const markupData = () => markups.map(m => ({type:m.type, pts:m.pts, ...(m.n ? {n:m.n} : {}), ...(m.ax ? {ax:m.ax} : {}), ...(m.raw ? {raw:m.raw} : {}), ...(m.name ? {name:m.name} : {}), ...(m.folder ? {folder:m.folder} : {}), ...(m.hid ? {hid:true} : {}), ...(m.ref ? {ref:true} : {})}));

function setMarkups_0(list) { markups = (list || []).map((m, i) => ({...m, id:++mSeq, no:i+1})); renderMarkups(); }

function addMarkup_0(mk) { markups.push({...mk, id:++mSeq, no:(markups[markups.length-1]?.no || 0) + 1}); showMarkups = true; renderMarkups(); $('mkpanel').classList.add('open'); }

const MNAME = {dist:'Distance', perp:'Perpendicular', angle:'Angle'};

function renderMarkupList_0() {
  $('mkbtn').textContent = 'Measurements' + (markups.length ? ' (' + markups.length + ')' : '');
  $('mklist').innerHTML = markups.length ? markups.map(m => '<div class="mkrow" data-m="' + m.id + '"><span class="no">' + m.no + '</span><span><b>' + fmtMk(m) + '</b> <span class="mute">' + MNAME[m.type] + (m.type === 'dist' ? ' · ' + deltas(m) : '') + '</span></span><button class="ic danger" data-mrm aria-label="Delete measurement">✕</button></div>').join('') : '<p class="mute" style="margin:4px 0">Pick Distance, Perpendicular or Angle, then click points on the model. Snaps to corners and edges.</p>';
  $('mkunits').value = units; $('mkshow').checked = showMarkups;
  $('mkprec').innerHTML = PREC[units].map(([v,l]) => '<option value="' + v + '"' + (v === prec() ? ' selected' : '') + '>' + l + '</option>').join('');
}

function setMeasure_0(m) {
  measureMode = m; mPts = []; mFace = null; updatePreview(null);
  ['dist','perp','angle'].forEach(k => $('ms-'+k).classList.toggle('on', k === m));
  cv.classList.toggle('picking', !!m);
  if (m) { controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; ['sel','orb','pan'].forEach(k => $('m-'+k).classList.remove('on')); $('mkpanel').classList.add('open'); toast(m === 'perp' ? 'Click a face, then the point to measure to it' : m === 'angle' ? 'Click three points: start, corner, end' : 'Click two points (snaps to corners and edges). Press X, Y or Z to lock an axis. Esc to stop.'); }
  else { setMode(navMode); if (axLock) setAxLock(null, true); }
}

function measureClick_0(x, y) {
  const s = snapAt(x, y); if (!s) return toast('Click on the model');
  if (measureMode === 'perp') {
    if (!mFace) { mFace = {p:s.p.clone(), n:s.n.clone()}; mPts = [s.p]; toast('Face picked — now click the point to measure from'); return updatePreview(s); }
    const dd = mFace.n.dot(s.p.clone().sub(mFace.p)), foot = s.p.clone().addScaledVector(mFace.n, -dd);
    addMarkup({type:'perp', pts:[mFace.p.toArray(), s.p.toArray(), foot.toArray()], n:mFace.n.toArray()}); mFace = null; mPts = []; return updatePreview(null);
  }
  mPts.push(measureMode === 'dist' && mPts.length === 1 ? lockPt(s.p) : s.p);
  const need = measureMode === 'angle' ? 3 : 2;
  if (mPts.length === need) { addMarkup({type:measureMode, pts:mPts.map(v => v.toArray()), ...(measureMode === 'dist' && axLock ? {ax:axLock, raw:s.p.toArray()} : {})}); mPts = []; }
  updatePreview(s);
}

function updatePreview_0(s) {
  clearGroup(tmpGroup);
  if (measureMode && s) {
    tmpGroup.add(dot(s.p, s.kind === 'face' ? ringTex : dotTex, s.kind === 'vertex' ? 9 : 7));
    if (measureMode === 'perp' && mFace) { const dd = mFace.n.dot(s.p.clone().sub(mFace.p)), foot = s.p.clone().addScaledVector(mFace.n, -dd); tmpGroup.add(buildMarkup({type:'perp', pts:[mFace.p.toArray(), s.p.toArray(), foot.toArray()]}, true)); }
    else if (mPts.length) { const lp = measureMode === 'dist' && mPts.length === 1 ? lockPt(s.p) : s.p, pts = [...mPts, lp]; if (pts.length >= 2) tmpGroup.add(buildMarkup(measureMode === 'angle' && pts.length === 3 ? {type:'angle', pts:pts.map(v => v.toArray())} : {type:'dist', pts:pts.slice(-2).map(v => v.toArray()), ...(measureMode === 'dist' && axLock ? {ax:axLock, raw:s.p.toArray()} : {})}, true)); if (lp !== s.p) tmpGroup.add(dot(lp)); }
    for (const p of mPts) tmpGroup.add(dot(p));
  }
  redraw();
}

let hoverT = 0, hoverXY = null;

function captureCanvas(type, q) {
  return new Promise(res => {
    const bg = getComputedStyle(stage).backgroundColor; renderer.setClearColor(new THREE.Color(bg), 1); renderer.render(scene, camera);
    cv.toBlob(b => { renderer.setClearColor(0x000000, 0); redraw(); res(b); }, type, q);
  });
}

function rescaleSprites_1() { _rescale0(); secHG.traverse(o => { if (o.isSprite) spriteScale(o); }); }

function wire_measure_markups_2() {
  rescaleSprites = rescaleSprites_1;
}

function measureValue(mk) { const f = measureValue_0; const p = mk.pts.map(V); if (mk.type === 'short') return p[0].distanceTo(p[1]); if (mk.type === 'poly') return polyLen(p); if (mk.type === 'area') return polyArea(p); if (mk.type === 'farea' || mk.type === 'vol') return +mk.n || 0; if (mk.type === 'rad') return p[0].distanceTo(p[1]); if (mk.type === 'elev') return fileXYZ(p[0])[2]; return f(mk); }

function buildMarkup_1(mk, light) { const f = buildMarkup_0;
  if (!MXF[mk.type]) return f(mk, light);
  const g = new THREE.Group(), p = mk.pts.map(V), lab = (light ? '' : '#' + mk.no + '  ') + MXF[mk.type](mk), lm = light ? mLineLight : mLine;
  if (mk.type === 'short') { g.add(seg([p[0], p[1]], lm), dot(p[0]), dot(p[1])); const L = labelSprite(lab + ' shortest', light); L.position.copy(p[0]).lerp(p[1], 0.5); g.add(L); }
  else if (mk.type === 'pt' || mk.type === 'elev' || mk.type === 'farea' || mk.type === 'vol') { g.add(dot(p[0], mk.type === 'farea' ? ringTex : dotTex, 8), upLabel(lab, light, p[0], mk.type === 'elev' ? '#2563eb' : undefined)); }
  else if (mk.type === 'poly' || mk.type === 'area') {
    const loop = mk.type === 'area' && p.length > 2 ? [...p, p[0]] : p; g.add(seg(loop, lm)); p.forEach(q => g.add(dot(q)));
    if (!light && mk.type === 'poly') for (let i = 1; i < p.length; i++) { const s = labelSprite(fmtLen(p[i].distanceTo(p[i-1])), true); s.position.copy(p[i-1]).lerp(p[i], 0.5); g.add(s); }
    const at = mk.type === 'area' ? p.reduce((a, q) => a.add(q), new THREE.Vector3()).multiplyScalar(1/p.length) : p[p.length - 1];
    if (p.length > 1) { const L = mk.type === 'area' ? labelSprite(lab, light) : upLabel(lab, light, at); L.position.copy(at); g.add(L); }
  }
  else if (mk.type === 'rad') {
    const c = p[0], r = c.distanceTo(p[1]), n = p[2] ? p[2].clone().sub(c).normalize() : new THREE.Vector3(0, 1, 0), u = p[1].clone().sub(c).normalize(), w = n.clone().cross(u).normalize(), pts = [];
    for (let i = 0; i <= 64; i++) { const a = i/64*Math.PI*2; pts.push(c.clone().addScaledVector(u, Math.cos(a)*r).addScaledVector(w, Math.sin(a)*r)); }
    g.add(seg(pts, lm), seg([c, p[1]], lm), dot(c, ringTex, 8), dot(p[1])); const L = labelSprite(lab, light); L.position.copy(c).lerp(p[1], 0.5); g.add(L);
  }
  return g;
}

function wire_measure_markups_3() {
  buildMarkup = buildMarkup_1;
}

function setMeasure_1(m) { const f = setMeasure_0;
  f(MX.includes(m) ? 'dist' : m); if (MX.includes(m)) { measureMode = m; $('ms-dist').classList.remove('on'); toast(MHINT[m]); }
  mShortA = null; for (const k of MX) $('ms-' + k)?.classList.toggle('on', k === measureMode);
}

function measureClick_1(x, y) { const f = measureClick_0;
  if (!MX.includes(measureMode)) return f(x, y);
  const s = snapAt(x, y);
  if (measureMode === 'short') {
    if (!s) return toast('Click an element');
    const k = s.hit.object.userData.key;
    if (!mShortA) { mShortA = k; toast('First: ' + (meshByKey.get(k)?.userData.cls || 'element') + ' — now click the second element'); return updatePreview(s); }
    if (k === mShortA) return toast('Pick a different element');
    const r = shortestBetween(meshByKey.get(mShortA), meshByKey.get(k)); mShortA = null;
    if (!r.a) return toast('Could not measure between these');
    addMarkup({type:'short', pts:[r.a.toArray(), r.b.toArray()]}); if (r.d < 1e-6) toast('They touch or overlap'); return updatePreview(null);
  }
  if (!s) return toast('Click on the model');
  if (measureMode === 'pt' || measureMode === 'elev') return addMarkup({type:measureMode, pts:[s.p.toArray()]});
  if (measureMode === 'farea') { const a = faceArea(s.hit); if (!a) return toast('No flat face there'); return addMarkup({type:'farea', pts:[s.hit.point.toArray()], n:+a.toFixed(9)}); }
  if (measureMode === 'rad') {
    if (!mPts.length) { const c = cylFit(s.hit.object, s.hit.point); if (c) return addMarkup({type:'rad', pts:[c.c, c.p, c.n].map(v => v.toArray())}); }
    mPts.push(s.p); if (mPts.length < 3) { toast('Point ' + mPts.length + ' of 3 on the round edge'); return updatePreview(s); }
    const c = circle3(...mPts); mPts = []; if (!c) { toast('Those points are in a line — try again'); return updatePreview(null); }
    addMarkup({type:'rad', pts:[c.c, c.p, c.n].map(v => v.toArray())}); return updatePreview(null);
  }
  if (measureMode === 'area' && mPts.length >= 3) { const r = cv.getBoundingClientRect(), q = mPts[0].clone().project(camera), sx = (q.x+1)/2*r.width + r.left, sy = (1-q.y)/2*r.height + r.top; if (Math.hypot(sx - x, sy - y) < 10) return mxFinish(); }
  const last = mPts[mPts.length - 1]; if (last && last.distanceTo(s.p) < 1e-7) return;
  mPts.push(s.p); updatePreview(s);
}

function updatePreview_1(s) { const f = updatePreview_0;
  if (!MX.includes(measureMode)) return f(s);
  clearGroup(tmpGroup);
  if (s) {
    tmpGroup.add(dot(s.p, s.kind === 'face' ? ringTex : dotTex, s.kind === 'vertex' ? 9 : 7));
    if (measureMode === 'pt' || measureMode === 'elev') tmpGroup.add(buildMarkup({type:measureMode, pts:[s.p.toArray()]}, true));
    if ((measureMode === 'poly' || measureMode === 'area') && mPts.length) tmpGroup.add(buildMarkup({type:measureMode, pts:[...mPts, s.p].map(v => v.toArray())}, true));
    if (measureMode === 'short' && mShortA) { const b = meshByKey.get(mShortA)?.userData.wb; if (b) { const h = new THREE.Box3Helper(b, MC); h.material.depthTest = false; h.renderOrder = 999; tmpGroup.add(h); } }
  }
  for (const p of mPts) tmpGroup.add(dot(p));
  redraw();
}

function buildMarkup_2(mk, light) { const f = buildMarkup_1; return f(mk.ax === 'gp' || mk.ax === 'gn' || !mkAxOk(mk) ? {...mk, ax:undefined} : mk, light); }

/* a distance locked to X, Y or Z under other working axes is no longer along the current axis: draw it as a normal distance */
function mkAxOk(mk) {
  if (mk.type !== 'dist' || !mk.ax || !mk.pts || mk.pts.length < 2) return true;
  try { const d = V(mk.pts[1]).sub(V(mk.pts[0])); if (d.lengthSq() < 1e-12) return true; return Math.abs(d.normalize().dot(fAxis(mk.ax))) > 0.9999; } catch { return true; }
}

function wire_measure_markups_4() {
  buildMarkup = buildMarkup_2;
}

function addMarkup(mk) { const f = addMarkup_0; if (mk && (mk.ax === 'gp' || mk.ax === 'gn')) { mk = {...mk}; delete mk.ax; } return f(mk); }

function renderMarkups_1(...a) { const f = renderMarkups_0; const r = f(...a); const was = $('mkbox').classList.contains('mkempty'); mkState(); if (was && markups.length) { $('mkpanel').classList.remove('mkcol'); } return r; }

function wire_measure_markups_5() {
  renderMarkups = renderMarkups_1;
}

function setMeasure_2(...a) { const f = setMeasure_1; const r = f(...a); mkState(); return r; }

function buildMarkup_3(mk, light) { const f = buildMarkup_2;
  const g = f(mk, light);
  if (mk.type === 'area') { const m = areaFill(mkPts(mk), light); if (m) g.add(m); }
  if (!light && mk.id != null) g.userData.mid = mk.id;
  return g;
}

function wire_measure_markups_6() {
  buildMarkup = buildMarkup_3;
  dot = dot_1;
  renderMarkupList = renderMarkupList_1;
}

function dot_1(p, tex, px = 7) { const f = dot_0; return f(p, tex, Math.round(px * 1.4)); }

function renderMarkupList_1(...a) { const f = renderMarkupList_0;
  const r = f(...a);
  for (const row of $('mklist').querySelectorAll('.mkrow')) {
    const on = +row.dataset.m === mkSel; row.classList.toggle('sel', on);
    const mu = row.querySelector('span:nth-child(2) .mute'); if (mu && !on) mu.textContent = mu.textContent.split(' · ')[0];
    row.title = on ? 'Selected: X, Y, Z legs show in 3D when "XYZ legs" is on' : 'Click to select and fly to it';
  }
  return r;
}

function buildMarkup_4(mk, light) { const f = buildMarkup_3;
  if (!light && mk.id != null && !mkShown(mk)) return new THREE.Group();
  mkBuilding = light ? null : mk;
  try { const g = f(mk, light); if (mk.type === 'angle') angleArc(mk, g, light); return g; } finally { mkBuilding = null; }
}

function wire_measure_markups_7() {
  buildMarkup = buildMarkup_4;
  labelSprite = labelSprite_1;
  setMarkups = setMarkups_1;
}

/* a measurement's name shows on its 3D label: "#3  Slab edge: 12'-6"" */
function labelSprite_1(text, light, bg) { const f = labelSprite_0; const m = mkBuilding; if (m?.name && /^#\d+\s+/.test(text)) text = text.replace(/^(#\d+\s+)/, '$1' + m.name + ': '); return f(text, light, bg); }

function setMarkups_1(...a) { const f = setMarkups_0; mkIso = null; return f(...a); }

function renderMarkupList_2(...a) { const f = renderMarkupList_1;
  const r = f(...a);
  if (!markups.length) { mkTools.hidden = true; mkIso = null; return r; }
  if (mkIso) { for (const id of [...mkIso]) if (!markups.some(m => m.id === id)) mkIso.delete(id); if (!mkIso.size) mkIso = null; }
  const nIso = mkIso ? markups.filter(m => mkIso.has(m.id)).length : 0, nHid = markups.filter(m => m.hid).length;
  mkTools.hidden = false;
  mkTools.innerHTML = '<label class="mute">Sort <select data-mx="sort" aria-label="Sort measurements">' + [['made', 'Order made'], ['type', 'Type'], ['value', 'Type, then size'], ['name', 'Name']].map(([v, l]) => '<option value="' + v + '"' + (mkSort === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' +
    (mkIso ? '<span class="mkisob">Showing only ' + nIso + ' <button data-mx="all">Show all</button></span>' : nHid ? '<span class="mkisob">' + nHid + ' hidden <button data-mx="unhide">Show all</button></span>' : '');
  const loose = mkSorted(markups.filter(m => !m.folder)), folders = [...new Set(markups.filter(m => m.folder).map(m => m.folder))].sort((a, b) => a.localeCompare(b));
  let h = ''; /* folders first, then loose measurements, all in one list */
  for (const fd of folders) {
    const list = mkSorted(markups.filter(m => m.folder === fd)), shut = mkFold.has(fd), allHid = list.every(m => m.hid);
    h += '<div class="mkfold' + (shut ? ' shut' : '') + '" data-mf="' + esc(fd) + '"><button class="mkft" data-mx="fold" title="Fold or unfold this folder"><span class="car">▾</span> ' + SVG('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') + ' <b>' + esc(fd) + '</b> <span class="mute">' + list.length + '</span></button>' +
      '<button class="ic mkb" data-mx="fiso" title="Show only this folder">' + SVG('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>') + '</button><button class="ic mkb" data-mx="feye" title="' + (allHid ? 'Show' : 'Hide') + ' this folder in 3D">' + SVG(allHid ? MKEYEOFF : MKEYE) + '</button></div>' +
      (shut ? '' : '<div class="mkfin">' + list.map(mkRow).join('') + '</div>');
  }
  h += loose.map(mkRow).join('');
  $('mklist').innerHTML = h;
  return r;
}

function wire_measure_markups_8() {
  renderMarkupList = renderMarkupList_2;
}

function setMeasure_3(m) { const f = setMeasure_2;
  if (m === 'ref' && measureMode === 'ref') { if (refFace) { refFace = null; updatePreview(null); toast('Click a new reference face'); return; } m = null; }
  if (m !== 'ref') { refFace = null; const r = f(m); $('ms-ref')?.classList.remove('on'); return r; }
  const r = f('perp'); measureMode = 'ref'; refFace = null; $('ms-perp').classList.remove('on'); $('ms-ref').classList.add('on');
  toast('Click the reference face. Then click as many points as you like: each is measured square to that face. Esc to stop.'); try { mkState(); } catch {} return r;
}

function measureClick_2(x, y) { const f = measureClick_1;
  if (measureMode !== 'ref') return f(x, y);
  const s = snapAt(x, y); if (!s) return toast('Click on the model');
  if (!refFace) { if (!s.n) return toast('Click on a face, not an edge or a corner'); refFace = {p:s.p.clone(), n:s.n.clone().normalize()}; toast('Reference face set. Now click points to measure to it (click Ref. face again to pick another face)'); return updatePreview(s); }
  const dd = refFace.n.dot(s.p.clone().sub(refFace.p)), foot = s.p.clone().addScaledVector(refFace.n, -dd);
  addMarkup({type:'perp', ref:true, pts:[refFace.p.toArray(), s.p.toArray(), foot.toArray()], n:refFace.n.toArray()}); updatePreview(s);
}

function updatePreview_2(s) { const f = updatePreview_1;
  const r = f(s); if (measureMode !== 'ref') return r;
  if (refFace) tmpGroup.add(refMarker(refFace, false)); else if (s?.n) tmpGroup.add(refMarker({p:s.p, n:s.n}, true));
  if (refFace && s) { const dd = refFace.n.dot(s.p.clone().sub(refFace.p)), foot = s.p.clone().addScaledVector(refFace.n, -dd); tmpGroup.add(buildMarkup({type:'perp', pts:[refFace.p.toArray(), s.p.toArray(), foot.toArray()]}, true)); }
  redraw(); return r;
}

function setMeasure_4(...a) { const f = setMeasure_3; const r = f(...a); if (!measureMode) snapTag.hidden = true; return r; }

function labelSprite_2(text, light, bg) { const f = labelSprite_1;
  const m = mkBuilding; if (m && !light) { if (m.id === mkSel) bg = MKSEL; else if (mkColOf(m)) bg = mkColOf(m); }
  const sp = f(text, light, bg); if (m && !light) sp.userData.mkLabel = true; return sp;
}

function wire_measure_markups_9() {
  labelSprite = labelSprite_2;
  buildMarkup = buildMarkup_5;
}

function buildMarkup_5(mk, light) { const f = buildMarkup_4;
  const g = f(mk, light); if (light || mk.id == null) return g;
  const selOn = mk.id === mkSel, col = mkColOf(mk);
  if (selOn || col) g.traverse(o => { if (o.isLine) o.material = selOn ? mkSelLine : mkLineMat(col); });
  if (selOn) g.traverse(o => { if (o.isSprite && !o.userData.mkLabel && o.userData.px) { o.userData.px = o.userData.px.map(v => v * 1.35); spriteScale(o); } });
  if (mk.nolab) { const rm = []; g.traverse(o => { if (o.userData.mkLabel) rm.push(o); }); rm.forEach(o => o.parent.remove(o)); }
  return g;
}

function renderMarkupList_3(...a) { const f = renderMarkupList_2;
  const r = f(...a); if (!markups.length) return r;
  if (!mkTools.querySelector('[data-mx2="newf"]')) mkTools.insertAdjacentHTML('beforeend', '<button data-mx2="newf" title="Make a folder; then drag measurements onto it, or use right-click">＋ Folder</button>');
  const used = new Set(markups.filter(m => m.folder).map(m => m.folder));
  for (const fd of mkFolders.filter(x => !used.has(x))) { let last = [...$('mklist').querySelectorAll(':scope > .mkfold')].pop(); if (last?.nextElementSibling?.classList.contains('mkfin')) last = last.nextElementSibling; (last || $('mklist')).insertAdjacentHTML(last ? 'afterend' : 'afterbegin', '<div class="mkfold mkempty" data-mf="' + esc(fd) + '"><button class="mkft" title="Empty folder"><span class="car">▾</span> ' + SVG('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') + ' <b>' + esc(fd) + '</b> <span class="mute">0</span></button><button class="ic mkb" data-mx2="rmf" title="Remove this empty folder">✕</button></div><div class="mkfin"><p class="mute mkfempty">Empty: drag measurements here</p></div>'); }
  for (const el of $('mklist').querySelectorAll('.mkfold')) {
    const fd = el.dataset.mf, hd = el.querySelector(':scope > .mkft')?.parentElement === el ? el : el; if (el.querySelector('[data-mx2="fcol"]')) continue;
    const c = mkFolderCol[fd] || '#ff2e7e', tgt = el.querySelector('.mkft') || el.querySelector('.mkfhd');
    tgt?.insertAdjacentHTML('afterend', '<label class="mkfcol" title="Colour of everything in this folder"><input type="color" data-mx2="fcol" value="' + esc(c) + '"></label>');
  }
  for (const row of $('mklist').querySelectorAll('.mkrow')) { row.draggable = true; const m = mkFind(row.dataset.m); if (mkColOf(m)) row.style.setProperty('--mkc', mkColOf(m)); if (m?.nolab) row.classList.add('mknolab'); }
  return r;
}

function wire_measure_markups_10() {
  renderMarkupList = renderMarkupList_3;
}

function setMeasure_5(...a) { const f = setMeasure_4; const r = f(...a); if (!measureMode) snapGlyph.hidden = true; return r; }

/* the label switch hides only the number and name; the value always shows */
function buildMarkup_6(mk, light) { const f = buildMarkup_5;
  if (!mk.nolab || light) return f(mk, light);
  delete mk.nolab; mk._nl = true;
  try { return f(mk, light); } finally { mk.nolab = true; delete mk._nl; }
}

function wire_measure_markups_11() {
  buildMarkup = buildMarkup_6;
  labelSprite = labelSprite_3;
  renderMarkupList = renderMarkupList_4;
}

function labelSprite_3(text, light, bg) { const f = labelSprite_2; if (!light && mkBuilding?._nl) text = String(text).replace(/^#\d+\s+/, ''); return f(text, light, bg); }

/* the list: one name for the command everywhere ("Isolate"), half-toned hidden rows */
function renderMarkupList_4(...a) { const f = renderMarkupList_3;
  const r = f(...a);
  for (const b of $('mklist').querySelectorAll('[data-mx="fiso"]')) b.title = 'Isolate this folder';
  for (const b of $('mklist').querySelectorAll('[data-mx="menu"]')) b.title = 'Name, isolate, folder, appearance, delete';
  const ib = mkTools.querySelector('.mkisob'); if (ib && mkIso) ib.firstChild.textContent = 'Isolated: ' + markups.filter(m => mkIso.has(m.id)).length + ' ';
  return r;
}

function setMeasure_6(m, ...a) { const f = setMeasure_5; const r = f(m, ...a); if (m) { twShut.delete('measure'); twSync('measure'); if (pMode('measure') === 'float') pFront('measure'); else if (pMode('measure') === 'dock') zShow('measure'); } return r; }

function setMeasure(m, ...a) { const f = setMeasure_6; refA = null; const r = f(m, ...a); if (measureMode === 'ref') toast('Click the reference face. Then click two points at a time: each pair is measured square to that face. Esc stops.'); return r; }

function measureClick(x, y) { const f = measureClick_2;
  if (measureMode !== 'ref' || !refFace) return f(x, y);
  const s = snapAt(x, y); if (!s) return toast('Click on the model');
  if (!refA) { refA = s.p.clone(); toast('First point set. Click the second point.'); return updatePreview(s); }
  const A = refA, B = s.p.clone(), n = refFace.n.clone().normalize(), dd = n.dot(A.clone().sub(B)), foot = A.clone().addScaledVector(n, -dd);
  addMarkup({type:'perp', ref:true, pts:[B.toArray(), A.toArray(), foot.toArray()], n:n.toArray()});
  refA = null; updatePreview(s);
}

function updatePreview(s) { const f = updatePreview_2;
  if (measureMode !== 'ref' || !refFace) return f(s);
  const r = f(null); clearGroup(tmpGroup); tmpGroup.add(refMarker(refFace, false));
  if (refA) { tmpGroup.add(dot(refA)); if (s) { const n = refFace.n.clone().normalize(), dd = n.dot(refA.clone().sub(s.p)), foot = refA.clone().addScaledVector(n, -dd); tmpGroup.add(buildMarkup({type:'perp', pts:[s.p.toArray(), refA.toArray(), foot.toArray()]}, true)); } }
  else if (s) tmpGroup.add(dot(s.p));
  redraw(); return r;
}

/* guide lines are dashed on every dimension type: X / Y / Z legs of a distance, the perpendicular's helper line,
   the arc of an angle, the circle of a radius. The dimension line itself stays solid. Dash length follows the line's whole length. */
const mkDashMats = new Map();

function mkDash(line) {
  const pos = line.geometry.attributes.position; if (!pos || pos.count < 2) return;
  const a = new THREE.Vector3(), b = new THREE.Vector3(); let len = 0;
  for (let i = 1; i < pos.count; i++) { a.fromBufferAttribute(pos, i - 1); b.fromBufferAttribute(pos, i); len += a.distanceTo(b); }
  if (!(len > 0)) return;
  const d = +Math.max(Math.min(len / 24, 0.3), 0.02).toPrecision(2), m0 = line.material, op = m0.opacity ?? 1, k = m0.color.getHexString() + '|' + d + '|' + op;
  let m = mkDashMats.get(k); if (!m) { m = new THREE.LineDashedMaterial({color:m0.color.clone(), dashSize:d, gapSize:d * 0.7, depthTest:false, transparent:true, opacity:op}); mkDashMats.set(k, m); }
  line.material = m; line.computeLineDistances();
}

function buildMarkup_7(mk, light) { const f = buildMarkup_6;
  const g = f(mk, light); /* the live preview's guides are dashed too */
  try {
    /* a locked distance: a dashed guide from the locked end to the exact point you picked */
    if (mk.type === 'dist' && mk.ax && mk.raw && mk.pts?.length > 1) { const a = V(mk.pts[1]), b = V(mk.raw); if (a.distanceTo(b) > 1e-6) { const l = seg([a, b], light ? mLineLight : mLine); l.userData.guide = true; g.add(l); } }
    let p0 = null; if (mk.type === 'perp' && mk.pts?.length > 2) p0 = V(mk.pts[0]);
    g.traverse(o => {
      if (!o.isLine) return;
      if (o.userData.guide) { if (o.userData.gMat) o.material = o.userData.gMat; return mkDash(o); } /* X / Y / Z legs keep their axis colour when selected */
      const pos = o.geometry.attributes.position; if (!pos) return;
      if (mk.type === 'rad' && pos.count > 2) return mkDash(o); /* the circle; the radius line stays solid */
      if (p0 && pos.count === 2) { const a = new THREE.Vector3().fromBufferAttribute(pos, 0); if (a.distanceTo(p0) < 1e-6) mkDash(o); }
    });
  } catch (e) { console.warn('dash', e); }
  return g;
}

function wire_measure_markups_12() {
  buildMarkup = buildMarkup_7;
  try { renderMarkups(); } catch {}
}
