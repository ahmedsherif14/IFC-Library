'use strict';
/* model/transform.js: model transform (move / rotate saved on the model), length and angle input */

/* ================= model transform (move / rotate, no scale) — saved on the model, like Navisworks Units and Transform =================
   transform.m: 4x4 (column-major) in the model's own original coordinates, Y up (viewer axes). Viewer world = anchor · m · inverse(coordination).
   Numeric fields use IFC axes (X, Y = north, Z = up). Rotation about Z is plan rotation, counter-clockwise positive. */
const xfMatrix = d => d?.transform?.m?.length === 16 ? new THREE.Matrix4().fromArray(d.transform.m) : new THREE.Matrix4();

let C_IFC;

function wire_model_transform() {
  C_IFC = new THREE.Matrix4().set(1,0,0,0, 0,0,1,0, 0,-1,0,0, 0,0,0,1);
  C_INV = C_IFC.clone().invert();
  scene.add(xfGroup);
}

   // IFC (x,y,z) -> viewer (x, z, -y)
let C_INV;

const XF = {L:null, m:null, saved:null, pick:null, pts:[], angle:0, base:null, links:new Map()};   // links: other models moved together, k → {L, saved, m}

const xfGroup = new THREE.Group();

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
  XF.L = L; XF.saved = xfMatrix(L.doc); XF.m = XF.saved.clone(); XF.pick = null; XF.pts = []; XF.angle = 0; XF.base = null; XF.links = new Map();
  ensureXfUi(); $('xfp').hidden = false; renderXf(); xfDraw();
}

function closeXf(revert) {
  if (!XF.L) return;
  if (revert && !XF.m.equals(XF.saved)) applyXf(XF.L, XF.saved);
  for (const x of XF.links.values()) if (revert && !x.m.equals(x.saved)) applyXf(x.L, x.saved);
  XF.links = new Map(); XF.L = null; XF.pick = null; XF.pts = []; cv.classList.remove('picking'); xfDraw(); if ($('xfp')) $('xfp').hidden = true; renderView();
}

/* one change of the open model; the ticked models get the same move / turn (the change, not the absolute values), all as one undo step */
function setXf(m) {
  const prev = XF.m ? XF.m.clone() : new THREE.Matrix4(), D = m.clone().multiply(prev.clone().invert()), lm = new Map();
  for (const [k, x] of XF.links) lm.set(k, D.clone().multiply(x.m));
  xfSetAll(m, lm);
}

/* set the open model to m and each ticked model to lm.get(k) (missing = unchanged) as one named undo step */
function xfSetAll(m, lm, label) {
  const L = XF.L; if (!L) return;
  const before = {m:XF.m.clone(), l:new Map([...XF.links].map(([k, x]) => [k, x.m.clone()]))}, after = {m:m.clone(), l:new Map([...XF.links].map(([k, x]) => [k, (lm.get(k) || x.m).clone()]))};
  const put = S => {
    if (XF.L === L) { XF.m = S.m.clone(); applyXf(L, XF.m); } else applyXf(L, S.m);
    for (const [k, M] of S.l) { const x = XF.L === L ? XF.links.get(k) : null; if (x) { x.m = M.clone(); applyXf(x.L, x.m); } else { const V = views.find(v => v.k === k); if (V) applyXf(V, M); } }
    try { renderXf(); } catch {}
  };
  const same = before.m.equals(after.m) && [...before.l].every(([k, M]) => M.equals(after.l.get(k)));
  put(after);
  if (!same) try { pushUndo(label || 'Model transform: ' + (L.doc?.name || 'model') + (XF.links.size ? ' + ' + plural(XF.links.size, 'model') : ''), () => put(before), () => put(after)); } catch {}
}

const xfDirty = () => XF.L && (!XF.m.equals(XF.saved) || [...XF.links.values()].some(x => !x.m.equals(x.saved)));

/* other open models (one row per model, not per version) that can move with this one */
const xfOthers = () => { const seen = new Set([XF.L?.doc.id]); return views.filter(v => v.role === 'view' && v.doc?.id && !seen.has(v.doc.id) && seen.add(v.doc.id)); };

function ensureXfUi() {
  if ($('xfp')) return;
  const st = document.createElement('style');
  st.textContent = '#xfp{position:absolute;top:130px;right:120px;width:min(370px,calc(100% - 20px));max-height:calc(100% - 150px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;box-shadow:0 8px 24px #0003;z-index:7;display:grid;gap:8px;font-size:13px}#xfp h4{margin:0;font:600 15px "Space Grotesk",sans-serif}#xfp .g{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:4px 6px;align-items:center}#xfp button{min-height:30px;font-size:12px;padding:2px 9px}#xfp .sec2{border-top:1px solid var(--line);padding-top:8px;display:grid;gap:6px}#xfp input.bad{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 10%,var(--bg))}#xfp .steps{color:var(--mute)}#xfp .steps b{color:var(--acc)}#xfp.mini{top:auto;bottom:64px;right:50%;transform:translateX(50%);width:auto;max-width:calc(100% - 20px)}#xfp.mini .steps{color:var(--ink)}';
  document.head.appendChild(st);
  const p = document.createElement('div'); p.id = 'xfp'; p.className = 'svpanel xfpanel'; p.hidden = true; stage.appendChild(p);
  p.addEventListener('click', xfUiClick); p.addEventListener('change', xfUiChange);
  p.addEventListener('change', e => { const k = e.target.dataset?.xfl; if (k == null) return; const V = views.find(v => v.k === +k); if (!V || !XF.L) return;
    if (e.target.checked) { const s = xfMatrix(V.doc); XF.links.set(V.k, {L:V, saved:s, m:s.clone()}); }
    else { const x = XF.links.get(V.k); if (x && !x.m.equals(x.saved)) { applyXf(V, x.saved); toast(V.doc.name + ' is back where it was saved'); } XF.links.delete(V.k); }
    renderXf(); });
  p.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.dataset?.kind) { xfUiChange(e); xfApplyNumbers(); } else if (e.target.id === 'xfang') { xfUiChange(e); $('xfrot')?.click(); } });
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
  if (t.id === 'xfpa' || t.id === 'xf3p' || t.id === 'xf2p') { setMeasure?.(null); const md = {xfpa:'pa', xf3p:'3p', xf2p:'2p'}[t.id]; XF.pick = XF.pick === md ? null : md; XF.pts = []; if (t.id === 'xfpa') XF.base = null; cv.classList.toggle('picking', !!XF.pick); xfDraw(); renderXf(); return; }
  if (t.id === 'xfrot' && XF.base) { const a = (XF.angle || 0)*Math.PI/180, q = XF.base; const W = new THREE.Matrix4().makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z)); setXf(worldToModel(W, XF.m)); return; }
  if (t.id === 'xfundo') return xfSetAll(XF.saved.clone(), new Map([...XF.links].map(([k, x]) => [k, x.saved.clone()])), 'Model transform: undo unsaved changes');
  if (t.id === 'xfreset') return xfSetAll(new THREE.Matrix4(), new Map([...XF.links].map(([k]) => [k, new THREE.Matrix4()])), 'Model transform: reset to original');
  if (t.id === 'xfcopy') { if (!XF.links.size) return toast('Tick the models to copy to first'); xfSetAll(XF.m.clone(), new Map([...XF.links].map(([k]) => [k, XF.m.clone()])), 'Copy transform of ' + XF.L.doc.name + ' to ' + plural(XF.links.size, 'model')); return toast('Copied to ' + plural(XF.links.size, 'model') + '. Save transform keeps it.'); }
  if (t.id === 'xfsave') {
    if (!ensureDb() || !XF.L.doc.id) return;
    const all = [{L:XF.L, m:XF.m, set:M => { XF.saved = M; }}, ...[...XF.links.values()].filter(x => !x.m.equals(x.saved) && x.L.doc.id).map(x => ({L:x.L, m:x.m, set:M => { x.saved = M; }}))];
    let n = 0;
    try {
      for (const a of all) { const ident = a.m.equals(new THREE.Matrix4()); await db.doc('models/' + a.L.doc.id).update({transform: ident ? null : {m:a.m.toArray(), updatedAt:nowISO()}, updatedAt:nowISO()}); a.set(a.m.clone()); a.L.xfKey = JSON.stringify(ident ? null : a.m.toArray()); n++; }
      toast(n > 1 ? 'Transform saved for ' + plural(n, 'model') : 'Transform saved for ' + XF.L.doc.name); renderXf(); renderView();
    } catch (err) { toast('Could not save' + (n ? ' (' + n + ' saved)' : '') + ': ' + err.message); renderXf(); }
  }
}

function xfClick(x, y) {
  const s = (typeof SNAP !== 'undefined' ? SNAP.at(x, y) : typeof snapAt === 'function' ? snapAt(x, y) : null) || (() => { const h = pick(x, y); return h ? {p:h.point.clone()} : null; })();
  if (!s) return toast('Click on the model');
  XF.pts.push(s.p.clone());
  if (XF.pick === 'pa' && XF.pts.length === 2) {
    const [a, b] = XF.pts, W = new THREE.Matrix4().makeTranslation(b.x - a.x, b.y - a.y, b.z - a.z);
    XF.base = b.clone(); XF.pick = null; XF.pts = []; cv.classList.remove('picking'); setXf(worldToModel(W, XF.m));
    if (XF.angle) $('xfrot')?.click(); toast('Moved. Enter an angle and press Rotate to turn it about that point.');
  } else if (XF.pick === '2p' && XF.pts.length === 4) {
    /* 2 point pairs, in plan: source 1 lands on target 1, the plan direction 1→2 turns onto target 1→2 (height follows point 1) */
    const [a1, a2, b1, b2] = XF.pts, h = v => new THREE.Vector3(v.x, 0, v.z), u = h(a2.clone().sub(a1)), w = h(b2.clone().sub(b1));
    XF.pick = null; XF.pts = []; cv.classList.remove('picking');
    if (u.length() < 1e-6 || w.length() < 1e-6) { xfDraw(); renderXf(); return toast('The two points of a pair are above each other — pick points apart in plan'); }
    u.normalize(); w.normalize(); const ang = Math.atan2(u.clone().cross(w).y, u.dot(w));
    const W = new THREE.Matrix4().makeTranslation(b1.x, b1.y, b1.z).multiply(new THREE.Matrix4().makeRotationY(ang)).multiply(new THREE.Matrix4().makeTranslation(-a1.x, -a1.y, -a1.z));
    setXf(worldToModel(W, XF.m)); toast('Aligned by 2 points (turned ' + (+(ang * 180 / Math.PI).toFixed(3)) + '° in plan). Check it, then Save transform.');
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
  if ((XF.pick === '3p' || XF.pick === '2p') && XF.pts.length > 1) { const src = XF.pts.slice(0, XF.pick === '2p' ? 2 : 3); if (src.length > 1) xfGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(src), new THREE.LineBasicMaterial({color:0xff2e7e, depthTest:false}))); }
  redraw();
}

function renderXf() {
  const p = $('xfp'); if (!p || !XF.L) return;
  const o = xfParts(XF.m), u = unitLabel(), dirty = xfDirty(), n = (k, v, lab) => { const ang = k[0] === 'r'; return '<label for="xf-' + k + '">' + lab + '</label><input id="xf-' + k + '" data-kind="' + (ang ? 'ang' : 'len') + '" type="text" autocomplete="off" spellcheck="false" value="' + esc(ang ? fmtAng(v) : fmtLen(v, true)) + '" title="' + (ang ? 'Degrees, e.g. 45, -12.5, 30d 15m' : 'e.g. 10&#39;-6 1/2&quot;, 6&quot;, 1/4&quot;, 3.5m, 350mm, 10&#39; + 6&quot;') + '">'; };
  const stepTxt = XF.pick === 'pa' ? (XF.pts.length === 0 ? 'Click the <b>base point</b> on ' + esc(XF.L.doc.name) : 'Click the <b>destination point</b> (any model)')
    : XF.pick === '2p' ? (XF.pts.length < 2 ? 'Click <b>source point ' + (XF.pts.length + 1) + ' of 2</b> on ' + esc(XF.L.doc.name) : 'Click <b>target point ' + (XF.pts.length - 1) + ' of 2</b> on the other model (where source point ' + (XF.pts.length - 1) + ' should go)')
    : XF.pick === '3p' ? (XF.pts.length < 3 ? 'Click <b>source point ' + (XF.pts.length + 1) + ' of 3</b> on ' + esc(XF.L.doc.name) : 'Click <b>target point ' + (XF.pts.length - 2) + ' of 3</b> (where source point ' + (XF.pts.length - 2) + ' should go)') : '';
  p.classList.toggle('mini', !!XF.pick);
  if (XF.pick) { p.innerHTML = '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span class="steps">' + stepTxt + '</span><button id="' + ({pa:'xfpa', '2p':'xf2p', '3p':'xf3p'}[XF.pick]) + '" title="Stop picking">Cancel</button></div>'; return; }
  p.innerHTML = '<div class="row" style="justify-content:space-between"><h4>' + esc(XF.L.doc.name) + '</h4><button class="ic" id="xfx" title="Close (undo unsaved changes)">✕</button></div>' +
    '<span class="mute">Applies to every version of this model and to every view. Rigid only — no scale. Original file unchanged.</span>' +
    (xfOthers().length ? '<div class="sec2"><b>Move together with</b> <span class="mute">ticked models get the same move and turn, in one undo step, and are saved with this one</span><div class="row" style="flex-wrap:wrap;gap:4px 12px">' +
      xfOthers().map(v => { const x = XF.links.get(v.k); return '<label class="chk" title="Unticking puts it back where it was saved"><input type="checkbox" data-xfl="' + v.k + '"' + (x ? ' checked' : '') + '> ' + esc(v.doc.name) + (x && !x.m.equals(x.saved) ? ' •' : '') + '</label>'; }).join('') +
      '</div><div class="row"><button id="xfcopy"' + (XF.links.size ? '' : ' disabled') + ' title="Give the ticked models exactly this model’s transform">Copy this transform to ticked</button></div></div>' : '') +
    '<div class="sec2"><b>Numeric (IFC axes)</b> <span class="mute">type like Revit: 10&#39;-6 1/2&quot;, 6&quot;, 3.5m, 350mm, 10&#39; + 6&quot; · plain numbers = ' + u + '</span><div class="g">' + n('x', o.x, 'Move X') + n('rz', o.rz, 'Rotate Z') + n('y', o.y, 'Move Y') + n('rx', o.rx, 'Rotate X') + n('z', o.z, 'Move Z') + n('ry', o.ry, 'Rotate Y') + '</div><div class="row"><button id="xfnum">Apply numbers</button><span class="mute">Rotation is about the project origin, like Navisworks.</span></div></div>' +
    '<div class="sec2"><b>Point + angle</b> <span class="mute">(like Forma coordination)</span><div class="row"><button id="xfpa"' + (XF.pick === 'pa' ? ' class="on"' : '') + '>Pick base → destination</button><label for="xfang">Angle</label><input id="xfang" type="text" autocomplete="off" value="' + fmtAng(XF.angle) + '" style="width:90px"><button id="xfrot"' + (XF.base ? '' : ' disabled') + ' title="Rotate about the destination point, in plan">Rotate</button></div></div>' +
    '<div class="sec2"><b>3-point align</b> <span class="mute">(no scale: point 1 lands exactly, 1→2 sets the direction, 3 sets the plane)</span><div class="row"><button id="xf3p"' + (XF.pick === '3p' ? ' class="on"' : '') + '>Pick 3 source + 3 target points</button><button id="xf2p" title="2 matching point pairs: point 1 lands exactly, 1→2 sets the direction in plan; no tilt">2 point pairs (plan)</button></div></div>' +
    (stepTxt ? '<div class="steps">' + stepTxt + ' · Esc cancels</div>' : '') +
    '<div class="row" style="border-top:1px solid var(--line);padding-top:8px"><button id="xfsave" class="' + (dirty ? 'on' : '') + '"' + (dirty ? '' : ' disabled') + '>Save transform</button><button id="xfundo"' + (dirty ? '' : ' disabled') + '>Undo changes</button><button id="xfreset" class="danger"' + (XF.m.equals(new THREE.Matrix4()) ? ' disabled' : '') + '>Reset to original</button></div>';
  /* location check against the reference model */
  const r = R3.loc.byModel.get(XF.L.k), isRef = R3.loc.ref?.L === XF.L;
  let h = '<div class="sec2"><b>Location check</b> <span class="mute">(it only warns; nothing moves until you save)</span><div>';
  if (!r || isRef) h += '<span class="mute">' + (isRef ? 'This is the reference model: the others are compared with it.' : 'Open two or more models to compare their locations.') + '</span>';
  else { h += '<span class="' + (r.warn ? 'r3warn' : 'r3good') + '">' + esc(r.text) + '</span>'; if (r.sugs.length) h += '<div class="row">' + r.sugs.map(s => '<button data-r3sug="' + s.key + '" title="Shows the move; press Save transform to keep it">' + esc(s.label) + '</button>').join('') + '</div>'; }
  p.querySelector('.row[style*="border-top"]')?.insertAdjacentHTML('beforebegin', h + '</div></div>');
}

function applyXf(L, m) {
  L.group.matrix.copy(anchor).multiply(m).multiply(L.coord.clone().invert()); L.group.updateMatrixWorld(true);
  for (const mesh of L.meshes.values()) mesh.userData.wb = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  L.guids = null; L.xfKey = JSON.stringify(m.equals(new THREE.Matrix4()) ? null : m.toArray());
  for (const v of views) if (v !== L && v.doc.id === L.doc.id) { v.group.matrix.copy(anchor).multiply(m).multiply(v.coord.clone().invert()); v.group.updateMatrixWorld(true); for (const mesh of v.meshes.values()) mesh.userData.wb = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld); v.guids = null; }
  sceneBox = boxOf([...meshByKey.values()].filter(x => x.userData.L.role === 'view').map(x => x.userData.key));
  computeAnchors(); if (typeof refreshEdges === 'function' && wantEdges()) refreshEdges(); redraw();
  r3LocSoon();
}
