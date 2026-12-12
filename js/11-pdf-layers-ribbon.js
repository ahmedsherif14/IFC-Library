'use strict';
/* IFC Library, part 11-pdf-layers-ribbon.js: round 3: PDF layers, sheet on a section, sections panel, PDF measuring, ribbon, Stop banner, phone auto.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 3: line colours, PDF layers, sheets that move with a section, PDF measuring and calibration,
   one sections panel with coloured planes and arrows, ribbon tabs over the toolbar, a clear way out of every mode.
   View-side only, except: sheet display settings, calibration and alignment scale are saved on the sheet when changed. ================= */

/* ---------- PDF layers (optional content groups), grouped by name ---------- */
const pdfLayerP = new Map(), pdfLayerList = new Map();
function pdfLayers(assetId) {
  if (!pdfLayerP.has(assetId)) pdfLayerP.set(assetId, (async () => {
    const pdf = await pdfDoc(assetId), cfg = await pdf.getOptionalContentConfig(), by = new Map();
    for (const [id, g] of cfg || []) { const n = String(g?.name || '').trim() || 'Unnamed layer', x = by.get(n) || {name:n, ids:[], def:false}; x.ids.push(id); x.def = x.def || g?.visible !== false; by.set(n, x); }
    return [...by.values()];
  })().then(L => { pdfLayerList.set(assetId, L); return L; }, () => { pdfLayerList.set(assetId, []); return []; }));
  return pdfLayerP.get(assetId);
}
const lyMap = sh => Object.fromEntries((sh.lys || []).map(x => [x.n, x]));
const lumAt = (d, i) => 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];
/* the sheet as drawn: hidden layers left out, coloured layers in their colour; paper = keep the white paper (2D panel) */
async function sheetPaint(v, r, opts, sh, paper) {
  const L = await pdfLayers(v.assetId).catch(() => []), st = lyMap(sh), off = new Set(), col = [];
  for (const g of L) { const x = st[g.name] || {}, on = x.del ? false : x.off != null ? !x.off : g.def; if (!on) g.ids.forEach(i => off.add(i)); else if (x.color) col.push({g, color:x.color}); }
  const offAll = new Set([...off, ...col.flatMap(c => c.g.ids)]);
  const base = await renderPdf(v.assetId, v.page, r, {...opts, off:col.length ? offAll : off});
  const c = base.canvas, w = c.width, h = c.height, masks = [];
  if (col.length) {
    const B = c.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, w, h).data;
    for (const k of col) {
      const o2 = new Set(offAll); k.g.ids.forEach(i => o2.delete(i));
      const lay = await renderPdf(v.assetId, v.page, r, {scale:base.scale, off:o2}); if (lay.canvas.width !== w || lay.canvas.height !== h) continue;
      const D = lay.canvas.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, w, h).data, a = new Uint8Array(w*h);
      for (let i = 0, j = 0; i < D.length; i += 4, j++) { const ll = lumAt(D, i); if (lumAt(B, i) - ll > 10) a[j] = Math.min(255, (255 - ll) * 2.4); }
      masks.push({a, rgb:hexRgb(k.color)});
    }
  }
  if (!paper) tint(c, sh.mode, sh.color);
  if (masks.length) {
    const x = c.getContext('2d', {willReadFrequently:true}), im = x.getImageData(0, 0, w, h), d = im.data, clear = !paper && sh.mode !== 'paper';
    for (const {a, rgb} of masks) for (let j = 0, i = 0; j < a.length; j++, i += 4) {
      const t = a[j]; if (!t) continue;
      if (clear) { d[i] = rgb[0]; d[i+1] = rgb[1]; d[i+2] = rgb[2]; d[i+3] = Math.max(d[i+3], t); }
      else { const f = t/255; d[i] = d[i]*(1-f) + rgb[0]*f; d[i+1] = d[i+1]*(1-f) + rgb[1]*f; d[i+2] = d[i+2]*(1-f) + rgb[2]*f; }
    }
    x.putImageData(im, 0, 0);
  }
  return base;
}
/* change how a sheet is shown: saved on the sheet, redrawn in 3D and in the 2D panel */
function setShow(s, patch) {
  s.show = {...sheetShow(s), ...patch}; saveSheet(s, {show:s.show});
  sheets3D(); if (!$('sbs').hidden && sb.id === s.id) sbLoad(true);
  renderSheets(); lyRender();
}
function layersHtml(s) {
  const v = sheetVer(s); if (!v) return '';
  const L = pdfLayerList.get(v.assetId);
  if (!L) { pdfLayers(v.assetId).then(() => { renderSheets(); lyRender(); }); return '<p class="mute">Reading the layers…</p>'; }
  if (!L.length) return '<p class="mute">This PDF has no layers.</p>';
  const st = lyMap(sheetShow(s));
  const nDel = L.filter(g => st[g.name]?.del).length;
  return '<div class="lys" data-sh="' + esc(s.id) + '"><div class="row"><button data-lypick title="Click a line on the sheet (2D panel or 3D) to find its layer"' + (lyPick?.sid === s.id ? ' class="on"' : '') + '>◎ Pick a line</button>' + (nDel ? '<button data-ly-a="undel" title="Bring back the layers you deleted">Restore deleted (' + nDel + ')</button>' : '') + '</div>' + L.filter(g => !st[g.name]?.del).map(g => { const x = st[g.name] || {}, on = x.off != null ? !x.off : g.def;
    return '<div class="lyr" data-ly="' + esc(g.name) + '"><label class="chk"><input type="checkbox" data-ly-a="on"' + (on ? ' checked' : '') + '> <span title="' + esc(g.name) + '">' + esc(g.name) + '</span></label>' +
      '<input type="color" data-ly-a="col" value="' + esc(x.color || '#e11d48') + '"' + (x.color ? ' class="set"' : '') + ' title="Colour this layer" aria-label="Colour of ' + esc(g.name) + '">' +
      (x.color ? '<button data-ly-a="nocol" title="Back to the sheet colour" aria-label="Remove the colour">✕</button>' : '') + '<button data-ly-a="iso" title="Show only this layer">Isolate</button></div>'; }).join('') +
    '<div class="row"><button data-ly-a="all">Show all</button><button data-ly-a="reset">Clear colours</button></div></div>';
}
function lyAct(t, a) {
  const box = t.closest('[data-sh]'), s = box && sheetDocs.find(x => x.id === box.dataset.sh); if (!s) return;
  const v = sheetVer(s), L = pdfLayerList.get(v?.assetId) || [], name = t.closest('[data-ly]')?.dataset.ly, cur = lyMap(sheetShow(s));
  const put = (n, p) => { const x = {...(cur[n] || {}), ...p, n}; for (const k of Object.keys(x)) if (x[k] == null) delete x[k]; if (Object.keys(x).length > 1) cur[n] = x; else delete cur[n]; };
  if (a === 'on') put(name, {off:!t.checked});
  else if (a === 'col') put(name, {color:t.value});
  else if (a === 'nocol') put(name, {color:null});
  else if (a === 'iso') L.forEach(g => put(g.name, {off:g.name !== name}));
  else if (a === 'all') L.forEach(g => put(g.name, {off:null}));
  else if (a === 'reset') L.forEach(g => put(g.name, {color:null}));
  else if (a === 'undel') L.forEach(g => put(g.name, {del:null}));
  else return;
  setShow(s, {lys:Object.values(cur)});
}
document.addEventListener('change', e => { const a = e.target.dataset?.lyA; if (a === 'on' || a === 'col') lyAct(e.target, a); });
document.addEventListener('click', e => { const b = e.target.closest?.('button[data-ly-a]'); if (b) lyAct(b, b.dataset.lyA); });
/* floating layers panel (from the toolbar and the 2D panel) */
const lyPanel = document.createElement('div'); lyPanel.className = 'svpanel lypanel'; lyPanel.id = 'lypanel'; lyPanel.hidden = true; stage.appendChild(lyPanel);
let lyId = null;
function lyOpen(s) { if (!s) return; if (!lyPanel.hidden && lyId === s.id) { lyPanel.hidden = true; return; } lyId = s.id; lyPanel.hidden = false; lyRender(); }
function lyRender() {
  if (lyPanel.hidden) return; const s = sheetDocs.find(x => x.id === lyId); if (!s) { lyPanel.hidden = true; return; }
  if (lyPanel.contains(document.activeElement) && document.activeElement.type === 'color') return;
  lyPanel.innerHTML = '<div class="row" style="justify-content:space-between"><b>Layers · ' + esc(sheetLabel(s)) + '</b><button class="ic" data-lyx aria-label="Close layers">✕</button></div>' + layersHtml(s) +
    '<span class="mute">Untick to hide a layer, pick a colour to show its lines in it, Isolate to see one layer alone. Saved with the sheet.</span>';
}
lyPanel.addEventListener('click', e => { if (e.target.closest('[data-lyx]')) lyPanel.hidden = true; });

/* ---------- a sheet that moves with a section plane ---------- */
const shLink = new Map(); // sheet id → {sec, n0, d0, piv, B}
const linkable = s => sections.filter(x => !x.box && (s.align?.kind === 'plan' ? Math.abs(x.n.y) > 0.9 : Math.abs(x.n.y) < 0.9));
function linkM(s) {
  const L = shLink.get(s.id); if (!L) return null;
  if (!sections.includes(L.sec)) { shLink.delete(s.id); return null; }
  let n = L.sec.n.clone().normalize(), d = L.sec.d; if (n.dot(L.n0) < 0) { n.negate(); d = -d; }
  const q = new THREE.Quaternion().setFromUnitVectors(L.n0, n), o = 0, mv = n.clone().multiplyScalar(d + o - n.dot(L.piv)).add(L.piv);
  return new THREE.Matrix4().makeTranslation(mv.x, mv.y, mv.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-L.piv.x, -L.piv.y, -L.piv.z)).multiply(L.B);
}
function sheetWorldL(s, lift = 0) { const W = sheetWorld(s.align, lift), T = s.align && linkM(s); return T ? T.multiply(W) : W; }
function linkSheet(s, sec, quiet) {
  if (!s?.align) return;
  if (!sec) { shLink.delete(s.id); if (!quiet) toast(sheetLabel(s) + ' is back where it was aligned'); }
  else {
    const B = linkM(s) || new THREE.Matrix4(), r = sheetRect(s), piv = new THREE.Vector3((r[0]+r[2])/2, -(r[1]+r[3])/2, 0).applyMatrix4(B.clone().multiply(sheetWorld(s.align)));
    shLink.set(s.id, {sec, n0:sec.n.clone().normalize(), d0:sec.d, piv, B});
    if (!quiet) toast(sheetLabel(s) + ' now moves with “' + sec.name + '”');
  }
  secLinkMoved(); renderSheets(); renderSections();
}
function secLinkMoved() {
  if (shLink.size) for (const id of [...shLink.keys()]) { const s = sheetDocs.find(x => x.id === id), o = sheetObjs.get(id); if (s?.align && o?.mesh) placeSheet(o, s); }
  if (!$('sbs').hidden && SB) sbDraw(); redraw();
}
const linkSel = (s, attr) => '<select ' + attr + ' aria-label="Sheet moves with"><option value="">Nothing (stays where aligned)</option>' + linkable(s).map(x => '<option value="' + x.id + '"' + (shLink.get(s.id)?.sec === x ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>';
{ const f = cutAtSheet; cutAtSheet = s => { const n0 = sections.length; f(s); const sec = sections[sections.length - 1]; if (sections.length > n0 && sec) { linkSheet(s, sec, true); toast('New section “' + sec.name + '” at ' + sheetLabel(s) + ' — drag its arrows and the sheet moves with it'); } }; }
$('secpanel').addEventListener('input', () => secLinkMoved());

/* ---------- sections: one panel, a colour each, arrows to move, a preview before placing ---------- */
const SEC_COLS = ['#ff2e7e', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#dc2626', '#65a30d'];
function nextSecColor() { const used = new Set(sections.map(s => s.color)); return SEC_COLS.find(c => !used.has(c)) || SEC_COLS[sections.length % SEC_COLS.length]; }
function secColors() { const byBox = {}; for (const s of sections) if (s.box && s.color) byBox[s.box] = s.color; for (const s of sections) if (!s.color) { s.color = (s.box && byBox[s.box]) || nextSecColor(); if (s.box) byBox[s.box] = s.color; } }
const secMats = new Map();
function secMat(c, kind) {
  const k = c + kind; if (secMats.has(k)) return secMats.get(k);
  const m = kind === 'line' ? new THREE.LineBasicMaterial({color:c, transparent:true, opacity:0.85}) : kind === 'fill' ? new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:0.07, side:THREE.DoubleSide, depthWrite:false})
    : kind === 'h' ? new THREE.LineBasicMaterial({color:c, transparent:true, opacity:0.95, depthTest:false}) : kind === 'prev' ? new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:0.3, side:THREE.DoubleSide, depthTest:false, depthWrite:false})
    : new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:0.95, depthTest:false, depthWrite:false});
  secMats.set(k, m); return m;
}
{ const ap = applyPlanes; applyPlanes = () => { secColors(); ap(); }; }
{ const pg = planeGizmo; planeGizmo = s => { const g = pg(s); if (s.color && !s.box) g.traverse(o => { if (o.isLine) o.material = secMat(s.color, 'line'); else if (o.isMesh) o.material = secMat(s.color, 'fill'); }); return g; }; }
/* world size of one screen pixel at p, so handles keep a steady size on screen whatever the zoom */
function secWpp(p) { const H = Math.max(1, cv.clientHeight); if (ortho) return 2 * orthoHalfH() / H; return Math.max(1e-4, camera.position.distanceTo(p)) * 2 * Math.tan(camera.fov * Math.PI / 360) / H; }
const secPx = (p, max) => Math.min(max, secWpp(p) * 64);
let secPxRef = 0, secPxT = 0;
function secArrow(p, dir, len, col) {
  const g = new THREE.ConeGeometry(len*0.4, len, 20); g.translate(0, len/2, 0);
  const m = new THREE.Mesh(g, secMat(col, 'cone')); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); m.renderOrder = 1002; return m;
}
drawSecHandles = function () {
  clearGroup(secHG); secHandles = [];
  $('sx-box')?.classList.toggle('on', sections.some(s => s.box));
  if (showPlanes && sceneBox && !sceneBox.isEmpty()) {
    let L = secSize() * 0.06; const L0 = L, seen = new Set(); secPxRef = secWpp(controls.target);
    for (const s of sections) {
      if (!s.on) continue; const col = s.color || SEC_COLS[0], hl = secMat(col, 'h');
      if (s.box) {
        if (seen.has(s.box)) continue; seen.add(s.box);
        const G = boxGeom(s.box); if (!G) continue;
        const {ax, keys, C} = G, cs = []; L = secPx(C, L0);
        for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(); keys.forEach((k, j) => p.addScaledVector(ax[k].e, (i >> j) & 1 ? ax[k].hi : ax[k].lo)); cs.push(p); }
        const E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]], pts = []; E.forEach(([a, b]) => pts.push(cs[a], cs[b]));
        const box = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), hl); box.renderOrder = 1001; secHG.add(box);
        for (const k of keys) for (const f of [ax[k].pf, ax[k].mf]) {
          if (!f.on) continue;
          const p = C.clone().addScaledVector(ax[k].e, (f === ax[k].pf ? ax[k].lo : ax[k].hi) - (ax[k].lo + ax[k].hi)/2), out = f === ax[k].pf ? ax[k].e.clone().negate() : ax[k].e.clone();
          secHG.add(secArrow(p, out, L*0.4, col)); secHandles.push({s:f, kind:'move', p:p.clone().addScaledVector(out, L*0.2)});
        }
        continue;
      }
      const c = secHandleC(s); L = secPx(c, L0); const tip = c.clone().addScaledVector(s.n, L), back = c.clone().addScaledVector(s.n, -L), al = L*0.42;
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([back, tip]), hl); ln.renderOrder = 1001; secHG.add(ln);
      secHG.add(secArrow(tip, s.n, al, col), secArrow(back, s.n.clone().negate(), al, col), dot(c, dotTex, 7));
      secHandles.push({s, kind:'move', p:tip.clone().addScaledVector(s.n, al/2)}, {s, kind:'move', p:back.clone().addScaledVector(s.n, -al/2)}, {s, kind:'move', p:c});
      if (secRotOn && Math.abs(s.n.y) < 0.9) { const u = UP.clone().cross(s.n).normalize(), r = c.clone().addScaledVector(u, L * 2); const l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([c, r]), hl); l2.renderOrder = 1001; secHG.add(l2, dot(r, ringTex, 13)); secHandles.push({s, kind:'rot', p:r, c}); }
    }
  }
  secLinkMoved();
};
renderSections = function () {
  secColors();
  const on = sections.filter(s => s.on).length, seen = new Set(), rows = [];
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ' on)' : '');
  const linked = sec => [...shLink].filter(([, L]) => L.sec === sec).map(([id]) => sheetLabel(sheetDocs.find(x => x.id === id) || {})).join(', ');
  for (const s of sections) {
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box); const fs = boxFaces(s.box);
      rows.push('<div class="secrow secboxrow" data-box="' + esc(s.box) + '"><input type="checkbox" data-bx="on"' + (fs.every(f => f.on) ? ' checked' : '') + ' aria-label="Section box on"><input type="color" data-bx="col" value="' + esc(s.color || SEC_COLS[0]) + '" title="Box colour" aria-label="Box colour"><input class="sn" data-bx="name" value="' + esc(s.name || 'Section box') + '" aria-label="Box name"><span class="mute sl">Box</span><button data-bx="fit" title="Fit the box around the selection, or everything">Fit</button><button data-bx="rm" title="Delete the box" class="danger">✕</button></div>');
      continue;
    }
    const lk = linked(s);
    rows.push('<div class="secrow" data-s="' + s.id + '"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on"><input type="color" data-sa="col" value="' + esc(s.color || SEC_COLS[0]) + '" title="Plane colour" aria-label="Plane colour"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name" title="Rename"><span class="mute sl" title="' + esc(lk ? 'Moves sheet ' + lk : '') + '">' + (lk ? '📄 ' + esc(lk) : '') + '</span><button data-sa="flip" title="Flip which side is kept">⇄</button><button data-sa="rm" title="Delete section" class="danger">✕</button></div>');
  }
  $('seclist').innerHTML = rows.join('') || '<p class="mute" style="margin:4px 0">No sections yet. Use Plane or Box in the Section tab of the toolbar.</p>';
  $('secshow').checked = showPlanes;
  if (typeof renderRib === 'function') renderRib();
};
$('secpanel').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.sa === 'col') { const s = sections.find(x => x.id === +t.closest('.secrow')?.dataset.s); if (s) { s.color = t.value; applyPlanes(); } }
  else if (t.dataset.bx === 'col') { boxFaces(t.closest('[data-box]').dataset.box).forEach(s => s.color = t.value); applyPlanes(); }
});
$('secpanel').addEventListener('input', e => { if (e.target.dataset.sa === 'name' || e.target.dataset.bx === 'name') { if (typeof renderRib === 'function') renderRib(); } });
function secPanel(on) { on = on ?? !$('secbox').classList.contains('show'); $('secbox').classList.toggle('show', on); $('secpanel').classList.add('open'); $('sx-list').classList.toggle('on', on); }
$('sx-list').onclick = () => secPanel();
$('secx').onclick = () => secPanel(false);
{ const f = addSection; addSection = (...a) => { const r = f(...a); if (!viewExtrasPending) secPanel(true); return r; }; }
$('sx-horiz').onclick = () => { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); addSection('top', new THREE.Vector3(...SEC_KINDS.top.n).applyQuaternion(FQ).toArray()); toast('Horizontal section added — drag its arrows to move it'); };
/* preview of the plane while picking a face */
const secPrevG = new THREE.Group(); scene.add(secPrevG);
function secPrevClear() { if (secPrevG.children.length) { clearGroup(secPrevG); redraw(); } }
let spRaf = 0;
cv.addEventListener('pointermove', e => { if (!pickFace) return secPrevClear(); if (e.buttons) return; const xy = [e.clientX, e.clientY]; cancelAnimationFrame(spRaf); spRaf = requestAnimationFrame(() => secPreview(...xy)); });
function secPreview(x, y) {
  clearGroup(secPrevG); if (!pickFace) return redraw();
  const h = pick(x, y);
  if (h?.face) {
    const fn = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (fn.dot(ray.ray.direction) > 0) fn.negate();
    const sz = Math.min(secSize() * 0.09, secWpp(h.point) * 110), col = nextSecColor(), g = new THREE.PlaneGeometry(sz, sz), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fn.clone().normalize());
    const m = new THREE.Mesh(g, secMat(col, 'prev')); m.position.copy(h.point); m.quaternion.copy(q); m.renderOrder = 1003;
    const ed = new THREE.LineSegments(new THREE.EdgesGeometry(g), secMat(col, 'h')); ed.position.copy(h.point); ed.quaternion.copy(q); ed.renderOrder = 1003;
    secPrevG.add(m, ed, secArrow(h.point, fn, sz*0.3, col));
  }
  redraw();
}
$('sx-plane').onclick = () => { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); setMeasure(null); pickFace = true; cv.classList.add('picking'); };

/* ---------- saved views keep plane colours, names and sheet links ---------- */
{ const f = captureView; captureView = () => {
  const v = f(), links = [];
  if (Array.isArray(v.sections)) v.sections = v.sections.map((x, i) => sections[i] ? {...x, color:sections[i].color || null} : x);
  for (const [id, L] of shLink) { const i = sections.indexOf(L.sec); if (i >= 0) links.push({sheet:id, sec:i, n0:L.n0.toArray(), d0:L.d0, piv:L.piv.toArray(), B:L.B.elements.slice()}); }
  return {...v, sheetLinks:links};
}; }
{ const f = applyViewExtras; applyViewExtras = v => {
  f(v); if (v._keepSec) { applyPlanes(); sheets3D(); return; }
  (v.sections || []).forEach((x, i) => { if (x.color && sections[i]) sections[i].color = x.color; });
  shLink.clear(); for (const x of v.sheetLinks || []) { const sec = sections[x.sec]; if (sec) shLink.set(x.sheet, {sec, n0:V(x.n0), d0:x.d0, piv:V(x.piv), B:new THREE.Matrix4().fromArray(x.B)}); }
  applyPlanes(); sheets3D();
}; }

/* ---------- measuring and calibrating on the PDF (2D panel and alignment pane) ---------- */
const PM = {pane:null, mode:'dist', pts:[], segs:[], hover:null, geom:null, geomKey:'', shift:false, raf:0};
const pmSheet = () => PM.pane === 'alg' ? ALG.s : PM.pane === 'sb' ? sbSheet() : null;
const pmDist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function pmReal(s, a, b) { // metres between two sheet points, and where the scale comes from
  const al = s?.align, cal = s?.calib, useCal = cal?.k && (!al || String(cal.at || '') > String(al.at || ''));
  if (al && !useCal) { const M = sheetMatrix(al), p = new THREE.Vector3(a[0], -a[1], 0).applyMatrix4(M), q = new THREE.Vector3(b[0], -b[1], 0).applyMatrix4(M); return {m:p.distanceTo(q), how:'scale from the alignment'}; }
  const d = pmDist(a, b);
  if (cal?.k) return {m:d*cal.k, how:'calibrated ' + scaleText(cal.k)};
  const R = parseScale(s?.alignScale); if (R) return {m:d*R*PT_M, how:'scale ' + s.alignScale};
  return {m:d*PT_M, how:'paper size — calibrate to get real lengths', paper:true};
}
const pmText = r => fmtLen(r.m) + (r.paper ? ' on paper' : '');
function pmGeom(s) {
  if (PM.pane !== 'sb' || !s) return; const v = sb.v ? verOf(s, sb.v) : sheetVer(s); if (!v) return;
  const k = v.assetId + '#' + v.page; if (PM.geomKey === k) return; PM.geomKey = k; PM.geom = null;
  sheetGeom(v.assetId, v.page).then(g => { if (PM.geomKey === k) PM.geom = g; }).catch(() => {});
}
function pmStart(pane, mode) {
  if (PM.pane === pane && PM.mode === mode) return pmStop();
  const s = pane === 'alg' ? ALG.s : sbSheet(); if (!s) return toast('Open a sheet first');
  if (pane === 'sb') { sb.pin = false; sbPinAt = null; $('sbform').hidden = true; }
  Object.assign(PM, {pane, mode, pts:[], segs:[], hover:null}); pmGeom(s); pmBar(); pmRedraw(); pmButtons();
}
function pmStop() { if (!PM.pane) return; const p = PM.pane; Object.assign(PM, {pane:null, pts:[], segs:[], hover:null}); pmBar(); p === 'alg' ? algDraw(true) : sbDraw(); pmButtons(); }
const pmRedraw = () => PM.pane === 'alg' ? algDraw(true) : PM.pane === 'sb' ? sbDraw() : null;
function pmButtons() {
  for (const [id, p, m] of [['sbmeas', 'sb', 'dist'], ['sbcal', 'sb', 'cal'], ['algmeas', 'alg', 'dist'], ['algcal', 'alg', 'cal']]) $(id)?.classList.toggle('on', PM.pane === p && PM.mode === m);
  renderRib();
}
function pmClick(p) {
  if (!pmSheet()) return pmStop();
  if (PM.mode === 'cal' && PM.pts.length >= 2) return;
  PM.pts.push(p);
  if (PM.pts.length === 2 && PM.mode === 'dist') { PM.segs.push(PM.pts); PM.pts = []; }
  pmBar(); pmRedraw();
  if (PM.mode === 'cal' && PM.pts.length === 2) setTimeout(() => $('pmlen')?.focus(), 0);
}
function pmBar() {
  for (const [pane, wid] of [['sb', 'sbswrap'], ['alg', 'algwrap']]) {
    const w = $(wid); let b = w.querySelector('.pmbar');
    if (PM.pane !== pane) { b?.remove(); continue; }
    if (!b) {
      b = document.createElement('div'); b.className = 'pmbar'; w.appendChild(b);
      for (const ev of ['pointerdown', 'pointerup', 'wheel']) b.addEventListener(ev, e => e.stopPropagation());
      b.addEventListener('click', e => { const a = e.target.closest('[data-pm]')?.dataset.pm; if (a === 'x') pmStop(); else if (a === 'clear') { PM.segs = []; PM.pts = []; pmBar(); pmRedraw(); } else if (a === 'again') { PM.pts = []; pmBar(); pmRedraw(); } else if (a === 'set') pmSetCal(); });
      b.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pmlen') pmSetCal(); });
    }
    const s = pmSheet(); let h;
    if (PM.mode === 'cal') {
      if (PM.pts.length < 2) h = '<span><b>Calibrate:</b> click both ends of a length you know, such as a dimension line or a grid spacing. It snaps to the lines; hold Shift to click freely.</span>';
      else h = '<span><b>Calibrate:</b> ' + esc(fmtLen(pmDist(...PM.pts) * PT_M)) + ' on paper. Real length:</span><input id="pmlen" placeholder="' + esc("e.g. 24'-0\" or 7315 mm") + '" aria-label="Real length"><button data-pm="set" class="on">Set scale</button><button data-pm="again">Pick again</button>';
    } else {
      const last = PM.segs[PM.segs.length - 1], r = last && pmReal(s, last[0], last[1]);
      h = '<span><b>Measure:</b> ' + (r ? '<b>' + esc(pmText(r)) + '</b> <span class="mute">(' + esc(r.how) + ')</span>' : 'click two points on the sheet. It snaps to the lines; hold Shift to click freely.') + '</span>' + (PM.segs.length ? '<button data-pm="clear">Clear</button>' : '');
    }
    b.innerHTML = h + '<button data-pm="x" title="Stop (Esc)">Done ✕</button>';
  }
}
function pmSetCal() {
  const s = pmSheet(), inp = $('pmlen'); if (!s || !inp || PM.pts.length < 2) return;
  const m = parseLen(inp.value), d = pmDist(...PM.pts);
  if (!(m > 0) || !(d > 0)) { inp.classList.add('bad'); return toast("Type the real length, e.g. 24'-0\" or 7315 mm"); }
  let R = m / (d * PT_M); const rr = Math.round(R); if (rr > 0 && Math.abs(R - rr) / R < 0.004) R = rr;
  const k = R * PT_M, calib = {k, at:nowISO()}; s.calib = calib; saveSheet(s, {calib});
  if (PM.pane === 'alg') { $('algscale').value = '1:' + +R.toFixed(2); $('algscale').classList.remove('bad'); $('algscalefix').checked = true; algFixUI(); algUpdate(); }
  toast('Scale set to ' + scaleText(k) + (PM.pane === 'alg' ? ' and fixed for this alignment' : ' — measuring on this sheet uses it'));
  Object.assign(PM, {mode:'dist', pts:[], segs:[]}); pmBar(); pmRedraw(); pmButtons(); renderSheets();
}
function pmDraw(x, toPx, hov) {
  const s = pmSheet(), col = PM.mode === 'cal' ? '#7c3aed' : '#0f766e';
  const seg = (a, b, label) => {
    const [ax, ay] = toPx(a), [bx, by] = toPx(b); x.setLineDash([]); x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
    x.fillStyle = col; for (const [px, py] of [[ax, ay], [bx, by]]) { x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); }
    if (!label) return; x.font = '600 12px Inter, system-ui, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    const w = x.measureText(label).width + 12, mx = (ax + bx)/2, my = (ay + by)/2; x.fillStyle = col; x.beginPath(); x.roundRect(mx - w/2, my - 26, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(label, mx - w/2 + 6, my - 12);
  };
  for (const g of PM.segs) seg(g[0], g[1], pmText(pmReal(s, g[0], g[1])));
  if (PM.pts.length === 2) seg(PM.pts[0], PM.pts[1], 'known length');
  else if (PM.pts.length === 1) seg(PM.pts[0], hov?.p || PM.pts[0], hov?.p && PM.mode === 'dist' ? pmText(pmReal(s, PM.pts[0], hov.p)) : '');
  if (PM.pane === 'sb' && hov?.kind) {
    const [px, py] = toPx(hov.p); x.setLineDash([]); x.lineWidth = 4; x.strokeStyle = '#fff'; x.strokeRect(px - 6, py - 6, 12, 12); x.lineWidth = 2; x.strokeStyle = SNAP_COL; x.strokeRect(px - 6, py - 6, 12, 12);
    const t = SNAP_NAME[hov.kind] || ''; x.font = '600 12px Inter, system-ui, sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const w = x.measureText(t).width + 12;
    x.fillStyle = SNAP_COL; x.beginPath(); x.roundRect(px + 12, py + 10, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(t, px + 18, py + 24);
  }
}
function sbSnapAt(px, py, free, touch) {
  const p = sbFromPx(px, py); if (free || !snapOn || !PM.geom || !SB) return {p, kind:null};
  return sheetSnap(PM.geom, p[0], p[1], (touch ? SNAP_PX_TOUCH : SNAP_PX) / (SB.scale * SB.z)) || {p, kind:null};
}
{ const f = sbDraw; sbDraw = () => { f(); if (PM.pane === 'sb' && SB && !$('sbs').hidden) { const d = devicePixelRatio || 1, x = sbCv().getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); pmDraw(x, ([X, Y]) => sbToPx(X, Y), PM.hover); } }; }
{ const f = algDraw; algDraw = noHi => { f(noHi); if (PM.pane === 'alg' && ALG.base) { const d = devicePixelRatio || 1; algx.setTransform(d, 0, 0, d, 0, 0); pmDraw(algx, algToPx, ALG.hover); } }; }
{ const f = sbClick; sbClick = (px, py) => { if (PM.pane === 'sb') { if (SB) pmClick(sbSnapAt(px, py, PM.shift, false).p); return; } f(px, py); }; }
$('sbswrap').addEventListener('pointermove', e => {
  if (PM.pane !== 'sb' || !SB || e.buttons) return; const r = $('sbswrap').getBoundingClientRect(); PM.shift = e.shiftKey;
  PM.hover = sbSnapAt(e.clientX - r.left, e.clientY - r.top, e.shiftKey, e.pointerType === 'touch'); cancelAnimationFrame(PM.raf); PM.raf = requestAnimationFrame(() => sbDraw());
});
$('sbswrap').addEventListener('pointerleave', () => { if (PM.pane === 'sb' && PM.hover) { PM.hover = null; sbDraw(); } });
{ const f = closeAlign; closeAlign = keep => { if (PM.pane === 'alg') pmStop(); f(keep); }; }
$('algmeas').onclick = () => pmStart('alg', 'dist');
$('algcal').onclick = () => pmStart('alg', 'cal');
/* 2D panel: measure, calibrate and layers in its header; the sheet shown there follows the toolbar */
{ const f = sbHead; sbHead = () => { f(); const x = $('sbx'), s = sbSheet(); if (x && s) x.insertAdjacentHTML('beforebegin', '<button id="sbmeas"' + (PM.pane === 'sb' && PM.mode === 'dist' ? ' class="on"' : '') + ' title="Measure on the sheet">Measure</button><button id="sbcal"' + (PM.pane === 'sb' && PM.mode === 'cal' ? ' class="on"' : '') + ' title="Set the scale from a length you know">Calibrate</button><button id="sblay" title="Show, hide or colour the PDF layers">Layers</button>'); }; }
$('sbshd').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id;
  if (id === 'sbmeas') pmStart('sb', 'dist'); else if (id === 'sbcal') pmStart('sb', 'cal'); else if (id === 'sblay') lyOpen(sbSheet()); else if (id === 'sbpin' && PM.pane === 'sb') pmStop(); });
$('sbshd').addEventListener('change', e => { if (e.target.id === 'sbsel' || e.target.id === 'sbver') { if (PM.pane === 'sb') pmStop(); PM.geomKey = ''; } });
{ const f = sbOpen; sbOpen = on => { f(on); if ($('sbs').hidden && PM.pane === 'sb') pmStop(); renderRib(); }; }
function sbShow(s) {
  if (!s) return;
  if (sb.id !== s.id) { if (PM.pane === 'sb') pmStop(); sb.id = s.id; sb.v = null; sb.cmp = ''; store.set('sbsId', s.id); PM.geomKey = ''; if (!$('sbs').hidden) { sbHead(); sbLoad(); } }
  if ($('sbs').hidden) sbOpen(true);
}

/* ---------- Sheets tab controls: colour, layers, link, measuring, close ---------- */
$('p-sheets').addEventListener('click', e => {
  const t = e.target.closest('button') || e.target, a = t.dataset?.sa, s = a && sheetOf(t); if (!s) return;
  if (a === 'close') { sheetOpen = null; renderSheets(); }
  else if (a === 'meas' || a === 'cal') { if (ALG.s === s) return pmStart('alg', a === 'meas' ? 'dist' : 'cal'); sbShow(s); pmStart('sb', a === 'meas' ? 'dist' : 'cal'); }
  else if (a === 'twod') sbShow(s);
});
$('p-sheets').addEventListener('change', e => {
  const t = e.target, a = t.dataset.sa, s = a && sheetOf(t); if (!s) return;
  if (a === 'mode2') setShow(s, {mode:t.value});
  else if (a === 'col') setShow(s, {color:t.value, mode:'red'});
  else if (a === 'lnk') linkSheet(s, sections.find(x => x.id === +t.value) || null);
});
{ const f = renderSheets; renderSheets = function () { f(); renderRib(); }; }

/* ---------- ribbon: tabs over the toolbar so each set of tools has its own place ---------- */
rbHost = null; const RIB = [['home', 'Home'], ['view', 'View'], ['section', 'Section'], ['measure', 'Measure'], ['review', 'Comment'], ['all', 'All tools']];
let ribTab = store.get('rib', 'home'), rbId = null;
const ribEl = document.createElement('div'); ribEl.className = 'ribtabs'; ribEl.id = 'ribtabs'; ribEl.setAttribute('role', 'tablist'); ribEl.setAttribute('aria-label', 'Toolbar tabs');
barEl.prepend(ribEl);
rbHost = document.createElement('div'); rbHost.hidden = true; /* the toolbar has no Sheets tab now: sheets live in the side panel's Sheets tab */
function setRib(t) {
  ribTab = RIB.some(x => x[0] === t) ? t : 'home'; store.set('rib', ribTab);
  ribEl.innerHTML = RIB.map(([k, l]) => '<button role="tab" data-rib-t="' + k + '" aria-selected="' + (k === ribTab) + '"' + (k === ribTab ? ' class="on"' : '') + '>' + l + '</button>').join('');
  for (const g of barEl.querySelectorAll('.tools>[data-rib]')) g.hidden = !(ribTab === 'all' || g.dataset.rib === '*' || g.dataset.rib === ribTab);
  renderRib(); barH();
}
ribEl.addEventListener('click', e => { const b = e.target.closest('[data-rib-t]'); if (b) setRib(b.dataset.ribT); });
const rbSheet = () => sheetDocs.find(x => x.id === rbId) || sheetDocs.find(x => x.id === sheetOpen) || (!$('sbs').hidden && sbSheet()) || sbSheets().find(x => x.align) || sbSheets()[0] || null;
const rbGrp = (t, inner) => '<div class="tgp"><div class="tbs rbrow">' + inner + '</div><small>' + t + '</small></div>';
function renderRib() {
  if (!rbHost || rbHost.hidden) return;
  const ae = document.activeElement; if (rbHost.contains(ae) && (ae.type === 'range' || ae.type === 'color' || ae.tagName === 'SELECT')) return;
  const s = rbSheet(), list = sbSheets(), o = (v, l, c) => '<option value="' + esc(v) + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + esc(l) + '</option>';
  if (!s) { rbHost.innerHTML = rbGrp('Sheets', '<span class="mute rbnote">No PDF sheets in this project yet.</span><button class="rbb" data-rb="add">Add PDF…</button>'); return; }
  rbId = s.id; const sh = sheetShow(s), on = sheetsOn.has(s.id), two = !$('sbs').hidden && sb.id === s.id, pmOn = m => (PM.pane === 'sb' || PM.pane === 'alg') && PM.mode === m;
  rbHost.innerHTML =
    rbGrp('Sheet', '<select id="rbsel" aria-label="Sheet">' + (list.includes(s) ? list : [s, ...list]).map(x => o(x.id, (x.number && x.number !== x.name ? x.number + ' ' : '') + sheetLabel(x) + (x.align ? '' : ' (not aligned)'), s.id)).join('') + '</select>' +
      '<button class="rbb' + (on ? ' on' : '') + '" data-rb="on"' + (s.align ? '' : ' disabled title="Align it first"') + '>' + (on ? 'Shown in 3D' : 'Show in 3D') + '</button><button class="rbb" data-rb="align">' + (s.align ? 'Re-align' : 'Align') + '</button><button class="rbb' + (two ? ' on' : '') + '" data-rb="2d" title="Open the sheet beside the model">2D beside</button>') +
    rbGrp('Look', '<label class="rbl">Opacity <input type="range" id="rbop" min="5" max="100" value="' + Math.round(sh.opacity*100) + '"></label><select id="rbmode" aria-label="Line colours">' + o('red', 'One colour', sh.mode) + o('lines', 'Original colours', sh.mode) + o('paper', 'Paper', sh.mode) + '</select>' +
      (sh.mode === 'red' ? '<input type="color" id="rbcol" value="' + esc(sh.color || '#e11d48') + '" title="Line colour" aria-label="Line colour">' : '') + '<button class="rbb' + (!lyPanel.hidden && lyId === s.id ? ' on' : '') + '" data-rb="lay">Layers</button>') +
    (s.align ? rbGrp('Place', '<button class="rbb" data-rb="go">Go to</button><button class="rbb" data-rb="cut" title="Cut the model at the sheet; the sheet moves with the new section">Section here</button><label class="rbl">Moves with ' + linkSel(s, 'id="rblink"') + '</label>') : '') +
    rbGrp('Measure the PDF', '<button class="rbb' + (pmOn('dist') ? ' on' : '') + '" data-rb="meas">Measure</button><button class="rbb' + (pmOn('cal') ? ' on' : '') + '" data-rb="cal">Calibrate</button>');
}
rbHost.addEventListener('click', e => {
  const b = e.target.closest('[data-rb]'); if (!b) return; const a = b.dataset.rb, s = rbSheet();
  if (a === 'add') { tab('sheets'); return; } if (!s) return;
  if (a === 'on') { sheetsOn.has(s.id) ? sheetsOn.delete(s.id) : sheetsOn.add(s.id); saveSheetsOn(); sheets3D(); renderSheets(); }
  else if (a === 'align') openSheetDlg(s, 'align');
  else if (a === '2d') { if (!$('sbs').hidden && sb.id === s.id) sbOpen(false); else sbShow(s); }
  else if (a === 'lay') { lyOpen(s); renderRib(); }
  else if (a === 'go') goToSheet(s);
  else if (a === 'cut') cutAtSheet(s);
  else if (a === 'meas' || a === 'cal') { const m = a === 'meas' ? 'dist' : 'cal'; if (ALG.s) return pmStart('alg', m); if (PM.pane === 'sb' && PM.mode === m) return pmStop(); sbShow(s); pmStart('sb', m); }
});
rbHost.addEventListener('input', e => { const s = rbSheet(); if (s && e.target.id === 'rbop') { saveSheetLater(s, {show:{...sheetShow(s), opacity:+e.target.value/100}}); sheets3D(); } });
rbHost.addEventListener('change', e => {
  const t = e.target, s = rbSheet(); if (!s) return;
  if (t.id === 'rbsel') { rbId = t.value; sheetOpen = t.value; const n = sheetDocs.find(x => x.id === t.value); if (n && !$('sbs').hidden) sbShow(n); t.blur(); renderSheets(); }
  else if (t.id === 'rbmode') { t.blur(); setShow(s, {mode:t.value}); }
  else if (t.id === 'rbcol') { t.blur(); setShow(s, {color:t.value}); }
  else if (t.id === 'rblink') { t.blur(); linkSheet(s, sections.find(x => x.id === +t.value) || null); }
  else if (t.id === 'rbop') t.blur();
});

/* ---------- a clear way out: a banner with Stop for every click mode, Esc closes what is open ---------- */
const modeBar = document.createElement('div'); modeBar.className = 'shpick modebar'; modeBar.id = 'modebar'; modeBar.hidden = true; stage.appendChild(modeBar);
let mbKey = '';
function endModes() { if (pickFace) { pickFace = false; cv.classList.remove('picking'); } secPrevClear(); if (framePick) stopFramePick(); if (measureMode) setMeasure(null); mbKey = '?'; }
setInterval(() => {
  if (!pickFace && secPrevG.children.length) secPrevClear();
  const k = sheetPick ? '' : pickFace ? 'face' : framePick ? 'frame' : measureMode ? 'm:' + measureMode : '';
  if (k === mbKey) return; mbKey = k; modeBar.hidden = !k; if (!k) return;
  const txt = k === 'face' ? 'Section plane: point at a face to preview it, click to place it.' : k === 'frame' ? 'Click a face to square the axes to it.'
    : {dist:'Measuring a distance: click two points.', perp:'Measuring square to a face: click the face, then the point.', angle:'Measuring an angle: click three points.'}[measureMode] || 'Measuring: click points in the model.';
  modeBar.innerHTML = '<span>' + esc(txt) + ' Esc also stops.</span><button id="mbx">Stop</button>';
  $('mbx').onclick = endModes;
}, 300);
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (PM.pane) { e.preventDefault(); e.stopImmediatePropagation(); if (PM.pts.length) { PM.pts = []; pmBar(); pmRedraw(); } else pmStop(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement.closest('#lypanel,#rbsheets,.shctl')) return;
  if (pickFace) { e.stopImmediatePropagation(); endModes(); return; }
  if (!lyPanel.hidden) { e.stopImmediatePropagation(); lyPanel.hidden = true; renderRib(); return; }
  if (!$('svpanel').hidden) { e.stopImmediatePropagation(); $('svpanel').hidden = true; return; }
  if (sb.pin) { e.stopImmediatePropagation(); sb.pin = false; sbPinAt = null; $('sbform').hidden = true; sbHead(); sbDraw(); return; }
  if ($('secbox').classList.contains('show') && !sheetPick && !measureMode && !framePick) { secPanel(false); }
}, true);

/* ---------- side tabs: models in the scene apart from saved viewpoints ---------- */
let viewPart = store.get('viewPart', 'models');
/* side tabs by stage: Library until a model is open, then Models · Viewpoints · Tree · Search · Sheets · Review · Analyse */
if (gLast.model) { if (gLast.model === 'tree' || gLast.model === 'find') gLast[gLast.model] = gLast.model; delete gLast.model; store.set('gLast', gLast); }
{ const rv = renderView;
  renderView = function () {
    const keep = savedViewsHtml; savedViewsHtml = () => ''; try { rv(); } finally { savedViewsHtml = keep; }
    const vp = $('p-vp'), fid = document.activeElement?.closest?.('#p-vp') ? document.activeElement.id : null, st = vp.scrollTop;
    vp.innerHTML = savedViewsHtml().replace('<h3>Saved views ', '<h3>Viewpoints ').replace('＋ Save current view', '＋ Save viewpoint'); vp.scrollTop = st;
    if (fid && $(fid)) $(fid).focus();
  };
}
{ const f = tab; tab = function (n) {
  if (n === 'viewpoints') { viewPart = 'vp'; store.set('viewPart', viewPart); f('view'); $('p-view').hidden = true; $('p-vp').hidden = false; gLast.vp = 'viewpoints'; store.set('gLast', gLast); GRP.forEach(x => $('g-' + x[0]).classList.toggle('on', x[0] === 'vp')); renderView(); sideTabsUI(); return; }
  if (n === 'view') { viewPart = 'models'; store.set('viewPart', viewPart); }
  f(n); $('p-vp').hidden = true; if (n === 'view') renderView(); sideTabsUI();
}; }
setRib(ribTab);

/* only the Library tab shows until a model is open; the toolbar's "2D beside" now lives on each sheet's row */
function sideTabsUI() {
  const open = views.length > 0; let cur = null;
  for (const [id] of GRP) { const b = $('g-' + id); if (!b) continue; b.hidden = !open && id !== 'projects'; if (b.classList.contains('on')) cur = id; }
  $('app')?.classList.toggle('nomodel', !open);
  if (!open && cur && cur !== 'projects') tab('models');
}
{ const rv = renderView; renderView = function () { rv(); sideTabsUI(); }; }
{ const b = $('sbbtn'); if (b) b.style.display = 'none'; }
sideTabsUI();

/* ---------- phone mode turns on by itself on phones and tablets (a choice made with the tick box is kept on that device) ---------- */
{ const ph = store.get('phoneSet', null); if ((ph ?? touchDev()) && !document.body.classList.contains('phone')) setPhone(true, true); }

/* the add-IFC box shows only inside a project folder */
{ const f = renderList; renderList = function () { f(); document.body.classList.toggle('inproj', !!libProj); }; }
document.body.classList.toggle('inproj', !!libProj);


