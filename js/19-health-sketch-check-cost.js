'use strict';
/* IFC Library, part 19-health-sketch-check-cost.js: model health, version timeline, sketch markups, location check, smart search UI, model check (IDS), cost.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ---------- model health ---------- */
function r3Health(L) {
  if (L.r3h) return L.r3h;
  const idx = buildIndex(L), h = {size:L.ver?.sizeBytes || 0, schema:'', els:L.meshes.size, tris:0, cls:new Set(), proxy:[], noName:[], noType:[], noStorey:[], noMat:[], noPset:[], dupe:[], heavy:[]};
  try { h.schema = String(ifc.GetModelSchema?.(L.modelID) || ''); } catch {}
  const g = new Map(), tri = [];
  for (const [id, m] of L.meshes) { const k = m.userData.key, e = idx.get(id) || {props:{}}, t = (m.geometry.index?.count || 0) / 3; h.tris += t; tri.push([k, t]);
    h.cls.add(e.Class); if (e.Class === 'IfcBuildingElementProxy') h.proxy.push(k); if (!e.Name) h.noName.push(k); if (!e.Type) h.noType.push(k); if (!e.Storey) h.noStorey.push(k); if (!e.Material) h.noMat.push(k); if (!Object.keys(e.props).length) h.noPset.push(k);
    if (e.GlobalId) (g.get(e.GlobalId) || g.set(e.GlobalId, []).get(e.GlobalId)).push(k); }
  for (const ks of g.values()) if (ks.length > 1) h.dupe.push(...ks);
  h.heavy = tri.sort((a, b) => b[1] - a[1]).slice(0, 10);
  return L.r3h = h;
}
function healthHtml() {
  const ls = r3VL(); if (!ls.length) return '<h3>Model health</h3><p class="mute">Open a model to check it.</p>';
  let h = '<h3>Model health</h3><p class="mute" style="margin:0 0 6px">File size, element and triangle counts, and items with missing information. Select buttons pick those items in the view.</p>';
  for (const L of ls) {
    const x = r3Health(L), loc = R3.loc?.byModel?.get(L.k), row = (lbl, ks, warn) => '<tr><td>' + lbl + '</td><td class="n ' + (ks.length ? (warn ? 'r3warn' : '') : 'r3good') + '">' + ks.length + '</td><td>' + (ks.length ? '<button class="ic" data-r3hs="' + L.k + '|' + lbl + '">Select</button>' : '') + '</td></tr>';
    R3.hsel = R3.hsel || new Map(); for (const [lbl, ks] of [['Proxy elements (IfcBuildingElementProxy)', x.proxy], ['No name', x.noName], ['No type', x.noType], ['Not on a level', x.noStorey], ['No material', x.noMat], ['No property sets', x.noPset], ['Duplicate GlobalIds', x.dupe]]) R3.hsel.set(L.k + '|' + lbl, ks);
    R3.hsel.set(L.k + '|heavy', x.heavy.map(y => y[0]));
    h += '<details class="r3g" open><summary>' + esc(labelOf(L)) + '</summary><table class="r3t"><tr><td>File size</td><td class="n">' + (fmtSize(x.size) || '—') + '</td><td></td></tr><tr><td>Schema</td><td class="n">' + esc(x.schema || '—') + '</td><td></td></tr>' +
      '<tr><td>Elements with geometry</td><td class="n">' + x.els.toLocaleString() + '</td><td></td></tr><tr><td>Triangles</td><td class="n">' + Math.round(x.tris).toLocaleString() + '</td><td><button class="ic" data-r3hs="' + L.k + '|heavy" title="Select the 10 heaviest items">Heaviest 10</button></td></tr><tr><td>IFC classes</td><td class="n">' + x.cls.size + '</td><td></td></tr>' +
      row('Proxy elements (IfcBuildingElementProxy)', x.proxy, true) + row('No name', x.noName) + row('No type', x.noType, true) + row('Not on a level', x.noStorey, true) + row('No material', x.noMat) + row('No property sets', x.noPset, true) + row('Duplicate GlobalIds', x.dupe, true) +
      '<tr><td>Location</td><td colspan="2" class="' + (loc?.warn ? 'r3warn' : 'r3good') + '">' + esc(loc ? loc.text : ls.length > 1 ? 'Checked when two or more models are open' : 'Only one model open') + '</td></tr></table></details>';
  }
  return h;
}
$('p-more').addEventListener('click', e => { const b = e.target.closest('[data-r3hs]'); if (!b) return; const ks = (R3.hsel?.get(b.dataset.r3hs) || []).filter(k => meshByKey.has(k)); setSel(ks); if (ks.length) fitSel(); toast(ks.length + ' selected'); });

/* ---------- version timeline: step through a model's versions; each step compares with the one before ---------- */
R3.tl = {model:null, cmp:true, play:null, counts:r3Get('tlcounts', {})};
function timelineHtml() {
  const ls = r3VL().filter(L => L.doc.id); if (!ls.length) return '<h3>Version timeline</h3><p class="mute">Open a library model to step through its versions.</p>';
  const L = ls.find(x => x.doc.id === R3.tl.model) || (active && ls.includes(active) ? active : ls[0]); R3.tl.model = L.doc.id;
  const vs = versionsOf(L.doc), cur = L.n, v = vs.find(x => x.n === cur) || {}, c = R3.tl.counts[L.doc.id + ':' + cur];
  let h = '<h3>Version timeline</h3><div class="r3row"><select id="r3tlm">' + ls.map(x => '<option value="' + esc(x.doc.id) + '"' + (x === L ? ' selected' : '') + '>' + esc(x.doc.name || '') + '</option>').join('') + '</select></div>';
  if (vs.length < 2) return h + '<p class="mute">This model has one version. The timeline appears once a second version is added.</p>';
  h += '<div class="r3row"><button id="r3tlprev"' + (cur <= vs[0].n ? ' disabled' : '') + '>◀</button><input id="r3tls" type="range" min="0" max="' + (vs.length - 1) + '" step="1" value="' + Math.max(0, vs.findIndex(x => x.n === cur)) + '" style="flex:1"><button id="r3tlnext"' + (cur >= vs[vs.length - 1].n ? ' disabled' : '') + '>▶</button><button id="r3tlplay">' + (R3.tl.play ? 'Pause' : 'Play') + '</button></div>' +
    '<div class="r3pg">' + vs.map(x => '<button data-r3tlv="' + x.n + '"' + (x.n === cur ? ' class="on"' : '') + '>V' + x.n + '</button>').join('') + '</div>' +
    '<label class="chk"><input type="checkbox" id="r3tlcmp"' + (R3.tl.cmp ? ' checked' : '') + '> Show what changed since the version before (green added, orange changed, red removed)</label>' +
    '<table class="r3t"><tr><td>Version</td><td>V' + cur + (v.rev ? ' · ' + esc(v.rev) : '') + '</td></tr><tr><td>Added</td><td>' + esc(fmtDate(v.addedAt) || '—') + '</td></tr><tr><td>File</td><td>' + esc(v.fileName || '—') + (v.sizeBytes ? ' · ' + fmtSize(v.sizeBytes) : '') + '</td></tr>' +
    (v.note ? '<tr><td>Note</td><td>' + esc(v.note) + '</td></tr>' : '') + (v.source ? '<tr><td>Source</td><td>' + esc(v.source) + '</td></tr>' : '') +
    (c ? '<tr><td>Since V' + c.base + '</td><td>' + c.add + ' added, ' + c.mod + ' changed, ' + c.del + ' removed</td></tr>' : '') + '</table>';
  return h;
}
let r3TlBusy = false;
async function r3TlGo(n) {
  const L = r3VL().find(x => x.doc.id === R3.tl.model); if (!L || r3TlBusy) return; r3TlBusy = true;
  try {
    exitCompare(true);
    if (L.n !== n) await switchVersion(L, n);
    const N = r3VL().find(x => x.doc.id === R3.tl.model) || L; active = N;
    const vs = versionsOf(N.doc), i = vs.findIndex(x => x.n === N.n);
    if (R3.tl.cmp && i > 0) { await runCompare(vs[i - 1].n); if (compare) { R3.tl.counts[N.doc.id + ':' + N.n] = {base:vs[i - 1].n, add:compare.add.size, mod:compare.mod.size, del:compare.del.size}; r3Put('tlcounts', R3.tl.counts); } }
  } finally { r3TlBusy = false; }
  tab('more:timeline');
}
$('p-more').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'r3tlm') { R3.tl.model = t.value; renderMore(); }
  else if (t.id === 'r3tlcmp') { R3.tl.cmp = t.checked; if (!t.checked) { exitCompare(); renderMore(); } }
  else if (t.id === 'r3tls') { const L = r3VL().find(x => x.doc.id === R3.tl.model), v = L && versionsOf(L.doc)[+t.value]; if (v) r3TlGo(v.n); }
});
$('p-more').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const L = r3VL().find(x => x.doc.id === R3.tl.model); if (!L) return; const vs = versionsOf(L.doc), i = vs.findIndex(x => x.n === L.n);
  if (b.dataset.r3tlv) r3TlGo(+b.dataset.r3tlv);
  else if (b.id === 'r3tlprev' && i > 0) r3TlGo(vs[i - 1].n);
  else if (b.id === 'r3tlnext' && i < vs.length - 1) r3TlGo(vs[i + 1].n);
  else if (b.id === 'r3tlplay') {
    if (R3.tl.play) { clearInterval(R3.tl.play); R3.tl.play = null; renderMore(); return; }
    if (i >= vs.length - 1) r3TlGo(vs[0].n);
    R3.tl.play = setInterval(() => { if (r3TlBusy) return; const M = r3VL().find(x => x.doc.id === R3.tl.model); if (!M) { clearInterval(R3.tl.play); R3.tl.play = null; return; } const ws = versionsOf(M.doc), j = ws.findIndex(x => x.n === M.n); if (j >= ws.length - 1) { clearInterval(R3.tl.play); R3.tl.play = null; renderMore(); return; } r3TlGo(ws[j + 1].n); }, 2500);
    renderMore();
  }
});


/* ---------- sketch markups on the 3D view: pen, arrow, cloud, text; saved with viewpoints, exported as PNG ---------- */
R3.sk = {tool:'off', color:'#e11d48', width:3, strokes:[], cam:null, text:'', cur:null, hiddenByMove:false, fromView:null};
const r3SkCv = (() => { const c = document.createElement('canvas'); c.id = 'r3sk'; stage.appendChild(c); return c; })();
const r3SkNote = r3Float('r3sknote');
function r3SkCam() { return {pos:camera.position.toArray().map(x => +x.toFixed(5)), target:controls.target.toArray().map(x => +x.toFixed(5))}; }
function r3SkSameCam(c) { if (!c) return true; const p = new THREE.Vector3(...c.pos), t = new THREE.Vector3(...c.target), d = Math.max(1e-3, p.distanceTo(t)); return p.distanceTo(camera.position) < d * 0.002 && t.distanceTo(controls.target) < d * 0.002; }
function r3SkPaint(ctx, W, H, strokes) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of strokes) {
    const P = s.pts.map(([x, y]) => [x * W, y * H]), k = Math.max(W, H) / 1000; ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = s.w * k;
    if (s.t === 'pen' && P.length) { ctx.beginPath(); ctx.moveTo(...P[0]); for (const p of P.slice(1)) ctx.lineTo(...p); ctx.stroke(); }
    else if (s.t === 'arrow' && P.length > 1) { const [a, b] = [P[0], P[P.length - 1]], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), hl = Math.max(10, s.w * 4) * k;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.beginPath(); ctx.moveTo(...b); ctx.lineTo(b[0] - hl * Math.cos(ang - 0.45), b[1] - hl * Math.sin(ang - 0.45)); ctx.lineTo(b[0] - hl * Math.cos(ang + 0.45), b[1] - hl * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill(); }
    else if (s.t === 'cloud' && P.length > 1) { const [a, b] = [P[0], P[P.length - 1]], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), r = Math.max(6, 14 * k);
      const edge = (xa, ya, xb, yb) => { const L = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(L / (2 * r))), dx = (xb - xa) / n, dy = (yb - ya) / n, ang = Math.atan2(dy, dx);
        for (let i = 0; i < n; i++) { const cx = xa + dx * (i + 0.5), cy = ya + dy * (i + 0.5), rr = Math.hypot(dx, dy) / 2; ctx.beginPath(); ctx.arc(cx, cy, rr, ang + Math.PI, ang + 2 * Math.PI); ctx.stroke(); } };
      edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0); }
    else if (s.t === 'text' && P.length && s.text) { ctx.font = '600 ' + Math.round((12 + s.w * 3) * k) + 'px system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4 * k; ctx.strokeStyle = '#fff'; ctx.strokeText(s.text, ...P[0]); ctx.fillText(s.text, ...P[0]); }
  }
}
function r3SkDraw() {
  const r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (r3SkCv.width !== W || r3SkCv.height !== H) { r3SkCv.width = W; r3SkCv.height = H; }
  const ctx = r3SkCv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const show = R3.sk.strokes.length && !R3.sk.hiddenByMove; r3SkCv.style.display = show || R3.sk.cur ? '' : 'none';
  if (show) r3SkPaint(ctx, W, H, R3.sk.strokes); if (R3.sk.cur) r3SkPaint(ctx, W, H, [R3.sk.cur]);
  r3SkNote.hidden = !(R3.sk.strokes.length && R3.sk.hiddenByMove);
  if (!r3SkNote.hidden) r3SkNote.innerHTML = '<span class="mute">Sketch hidden: the view moved.</span> <button class="ic" data-r3sk="back">Back to sketch view</button> <button class="ic" data-r3sk="clear">Clear sketch</button>';
}
controls.addEventListener('change', () => { if (!R3.sk.strokes.length || R3.sk.cur) return; const moved = !r3SkSameCam(R3.sk.cam); if (moved !== R3.sk.hiddenByMove) { R3.sk.hiddenByMove = moved; r3SkDraw(); } });
addEventListener('resize', () => r3SkDraw());
const r3SkXY = e => { const r = r3SkCv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
r3SkCv.addEventListener('pointerdown', e => {
  if (R3.sk.tool === 'off') return; e.preventDefault(); e.stopPropagation();
  if (!R3.sk.strokes.length || R3.sk.hiddenByMove) { R3.sk.strokes = R3.sk.hiddenByMove ? [] : R3.sk.strokes; R3.sk.cam = r3SkCam(); R3.sk.hiddenByMove = false; R3.sk.fromView = null; }
  const p = r3SkXY(e);
  if (R3.sk.tool === 'text') { const t = ($('r3sktext')?.value || R3.sk.text || '').trim(); if (!t) { toast('Type the text in the Sketch panel first'); $('r3sktext')?.focus(); return; } R3.sk.strokes.push({t:'text', c:R3.sk.color, w:R3.sk.width, pts:[p], text:t}); r3SkDraw(); r3Rerender('sketch'); return; }
  R3.sk.cur = {t:R3.sk.tool, c:R3.sk.color, w:R3.sk.width, pts:[p]}; r3SkCv.setPointerCapture(e.pointerId);
});
r3SkCv.addEventListener('pointermove', e => { const s = R3.sk.cur; if (!s) return; const p = r3SkXY(e); if (s.t === 'pen') s.pts.push(p); else s.pts[1] = p; r3SkDraw(); });
r3SkCv.addEventListener('pointerup', () => { const s = R3.sk.cur; if (!s) return; R3.sk.cur = null; if (s.pts.length > 1) R3.sk.strokes.push(s); r3SkDraw(); r3Rerender('sketch'); });
function r3SkSetTool(t) { R3.sk.tool = t; r3SkCv.classList.toggle('draw', t !== 'off'); if (t !== 'off') { setMeasure?.(null); } }
async function r3SkPng() {
  const b = await captureCanvas('image/png'); if (!b) return toast('Could not capture the view');
  const bmp = await createImageBitmap(b), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  if (!R3.sk.hiddenByMove) r3SkPaint(x, c.width, c.height, R3.sk.strokes);
  const out = await new Promise(r => c.toBlob(r, 'image/png'));
  saveFile(fnSafe((currentView?.name || active?.doc.name || 'view') + '_sketch') + '_' + today() + '.png', out, 'image/png').then(ok => ok && toast('Picture saved'));
}
function sketchHtml() {
  const tb = (t, l) => '<button data-r3skt="' + t + '"' + (R3.sk.tool === t ? ' class="on"' : '') + '>' + l + '</button>';
  return '<h3>Sketch on the view</h3><p class="mute" style="margin:0 0 6px">Draw over the 3D view, then save a viewpoint (the sketch is stored with it) or export a picture. If the view moves, the sketch hides until you go back.</p>' +
    '<div class="r3pg">' + tb('pen', 'Pen') + tb('arrow', 'Arrow') + tb('cloud', 'Cloud') + tb('text', 'Text') + tb('off', 'Stop drawing') + '</div>' +
    '<div class="r3row"><input id="r3sktext" placeholder="Text to place (then click in the view)" value="' + esc(R3.sk.text) + '"></div>' +
    '<div class="r3row"><label class="mute">Colour <input id="r3skc" type="color" value="' + R3.sk.color + '" style="width:40px;flex:none"></label><label class="mute">Width <input id="r3skw" type="range" min="1" max="10" value="' + R3.sk.width + '" style="width:100px;flex:none"></label></div>' +
    '<div class="r3row"><button data-r3sk="undo"' + (R3.sk.strokes.length ? '' : ' disabled') + '>Undo</button><button data-r3sk="clear"' + (R3.sk.strokes.length ? '' : ' disabled') + '>Clear</button><button data-r3sk="png">Export picture</button><button data-r3sk="save" class="on"' + (R3.sk.strokes.length ? '' : ' disabled') + '>' + (currentView ? 'Save into “' + esc(currentView.name) + '”' : 'Save as viewpoint') + '</button></div>' +
    '<p class="mute">' + R3.sk.strokes.length + ' mark' + (R3.sk.strokes.length === 1 ? '' : 's') + (R3.sk.fromView ? ' · from viewpoint “' + esc(R3.sk.fromView) + '”' : '') + '</p>';
}
document.addEventListener('click', e => {
  const t = e.target.closest?.('[data-r3skt],[data-r3sk]'); if (!t) return;
  if (t.dataset.r3skt) { r3SkSetTool(t.dataset.r3skt); r3Rerender('sketch'); return; }
  const a = t.dataset.r3sk;
  if (a === 'undo') { R3.sk.strokes.pop(); if (!R3.sk.strokes.length) R3.sk.hiddenByMove = false; }
  else if (a === 'clear') { R3.sk.strokes = []; R3.sk.hiddenByMove = false; R3.sk.fromView = null; }
  else if (a === 'back' && R3.sk.cam) { camera.position.fromArray(R3.sk.cam.pos); controls.target.fromArray(R3.sk.cam.target); camera.lookAt(controls.target); controls.update(); R3.sk.hiddenByMove = false; }
  else if (a === 'png') { r3SkPng(); return; }
  else if (a === 'save') { if (R3.sk.hiddenByMove) return toast('Go back to the sketch view first'); openSavePanel(); return; }
  r3SkDraw(); r3Rerender('sketch');
});
$('p-more').addEventListener('input', e => { const t = e.target; if (t.id === 'r3sktext') R3.sk.text = t.value; else if (t.id === 'r3skc') R3.sk.color = t.value; else if (t.id === 'r3skw') R3.sk.width = +t.value; });
{ const f = captureView; captureView = () => { const v = f(); if (R3.sk.strokes.length && !R3.sk.hiddenByMove) v.sketch = {strokes:R3.sk.strokes.slice(0, 400).map(s => ({...s, pts:s.pts.slice(0, 2000).map(p => [+p[0].toFixed(4), +p[1].toFixed(4)])})), cam:R3.sk.cam || r3SkCam(), aspect:+(stage.clientWidth / Math.max(1, stage.clientHeight)).toFixed(4)}; else v.sketch = null; return v; }; }
{ const f = applyViewExtras; applyViewExtras = function (v) {
  f(v); const s = currentView?.sketch;
  if (s?.strokes?.length) { R3.sk.strokes = s.strokes.map(x => ({...x, pts:x.pts.map(p => [...p])})); R3.sk.cam = s.cam; R3.sk.fromView = currentView.name; R3.sk.hiddenByMove = !r3SkSameCam(s.cam); }
  else if (R3.sk.fromView) { R3.sk.strokes = []; R3.sk.fromView = null; R3.sk.hiddenByMove = false; }
  r3SkDraw(); r3Rerender('sketch');
}; }

/* ---------- model location check: survey points, levels and extents against the first model; a warning only, never an automatic move ---------- */
R3.loc = {byModel:new Map(), t:0};
function r3MapConv(L) {
  const mid = L.modelID, sc = ifcLenScale(mid);
  for (const id of lidsOf(mid, WebIFC.IFCMAPCONVERSION || 0)) { const c = gl(mid, id); if (!c) continue; const ab = +vv(c.XAxisAbscissa), or = +vv(c.XAxisOrdinate), rot = isFinite(ab) && isFinite(or) && (ab || or) ? Math.atan2(or, ab) : 0;
    return {E:(+vv(c.Eastings) || 0) * sc, N:(+vv(c.Northings) || 0) * sc, H:(+vv(c.OrthogonalHeight) || 0) * sc, rot, scale:+vv(c.Scale) || 1}; }
  return null;
}
const r3McM = mc => new THREE.Matrix4().makeRotationZ(mc.rot).setPosition(mc.E, mc.N, mc.H); // IFC metres → map metres
function r3SiteLL(L) { const mid = L.modelID; for (const id of lidsOf(mid, WebIFC.IFCSITE)) { const s = gl(mid, id), dms = a => { const v = [].concat(a || []).map(x => +vv(x) || 0); if (!v.length) return null; const sg = v.some(x => x < 0) ? -1 : 1; return sg * (Math.abs(v[0]) + Math.abs(v[1] || 0) / 60 + Math.abs(v[2] || 0) / 3600 + Math.abs(v[3] || 0) / 3.6e9); }; const la = dms(s?.RefLatitude), lo = dms(s?.RefLongitude); if (la != null && lo != null && (la || lo)) return {la, lo}; } return null; }
function r3LocInfo(L) {
  const T = L.group.matrixWorld.clone().multiply(L.coord).multiply(C_IFC), sc = ifcLenScale(L.modelID), box = new THREE.Box3();
  for (const m of L.meshes.values()) if (m.userData.wb) box.union(m.userData.wb);
  const storeys = []; for (const id of lidsOf(L.modelID, WebIFC.IFCBUILDINGSTOREY)) { const s = gl(L.modelID, id); if (!s) continue; const P = placeM(L.modelID, vv(s.ObjectPlacement), sc), w = new THREE.Vector3().setFromMatrixPosition(P).applyMatrix4(T); storeys.push({name:String(vv(s.Name) || vv(s.LongName) || ''), key:String(vv(s.Name) || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), y:w.y}); }
  return {L, T, box, storeys, mc:r3MapConv(L), ll:r3SiteLL(L)};
}
const r3Median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
function r3LocCompare(A, B) { // → {warn, lines[], sugs[{key, label, W (world move)}]}
  const out = {warn:false, lines:[], sugs:[]}, an = A.L.doc.name || 'the first model';
  if (A.mc && B.mc) {
    const W = A.T.clone().multiply(r3McM(A.mc).invert()).multiply(r3McM(B.mc)).multiply(B.T.clone().invert()), t = new THREE.Vector3().setFromMatrixPosition(W), q = new THREE.Quaternion().setFromRotationMatrix(W), ang = 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI;
    if (t.length() > 0.05 || ang > 0.01) { out.warn = true; out.lines.push('By their survey points, it is ' + fmtLen(t.length()) + (ang > 0.01 ? ' and ' + ang.toFixed(2) + '°' : '') + ' away from where ' + an + ' puts it.'); out.sugs.push({key:'survey', label:'Match survey points with ' + an}); }
    if (Math.abs((A.mc.scale || 1) - (B.mc.scale || 1)) > 1e-6) out.lines.push('Their survey scale factors differ (' + A.mc.scale + ' and ' + B.mc.scale + '); only position and rotation are matched.');
  } else if (A.mc || B.mc) out.lines.push((A.mc ? an : 'This model') + ' has survey coordinates and ' + (A.mc ? 'this model does' : an + ' does') + ' not, so they cannot be compared.');
  if (A.ll && B.ll) { const dm = Math.hypot((A.ll.la - B.ll.la) * 111320, (A.ll.lo - B.ll.lo) * 111320 * Math.cos(A.ll.la * Math.PI / 180)); if (dm > 1) out.lines.push('Their site latitude and longitude differ by about ' + fmtLen(dm) + ' (information only).'); }
  const common = B.storeys.filter(s => s.key && A.storeys.some(a => a.key === s.key)).map(s => s.y - A.storeys.find(a => a.key === s.key).y);
  if (common.length) { const d = r3Median(common); if (Math.abs(d) > 0.05) { out.warn = true; out.lines.push(common.length + ' level' + (common.length === 1 ? '' : 's') + ' with the same name sit ' + fmtLen(Math.abs(d)) + (d > 0 ? ' higher' : ' lower') + ' than in ' + an + '.'); out.sugs.push({key:'levels', label:'Line up its levels with ' + an}); } }
  if (!A.box.isEmpty() && !B.box.isEmpty()) {
    const gap = Math.max(0, Math.max(A.box.min.x - B.box.max.x, B.box.min.x - A.box.max.x), Math.max(A.box.min.y - B.box.max.y, B.box.min.y - A.box.max.y), Math.max(A.box.min.z - B.box.max.z, B.box.min.z - A.box.max.z)), size = Math.max(A.box.getSize(new THREE.Vector3()).length(), B.box.getSize(new THREE.Vector3()).length());
    if (!A.box.intersectsBox(B.box) && gap > Math.max(5, 0.25 * size)) { out.warn = true; out.lines.push('It does not overlap ' + an + ' at all: the nearest edges are ' + fmtLen(gap) + ' apart.'); out.sugs.push({key:'centre', label:'Put its plan centre and base on ' + an + '’s (rough)'}); }
  }
  return out;
}
function r3LocWorldMove(key, A, B) {
  if (key === 'survey' && A.mc && B.mc) return A.T.clone().multiply(r3McM(A.mc).invert()).multiply(r3McM(B.mc)).multiply(B.T.clone().invert());
  if (key === 'levels') { const c = B.storeys.filter(s => s.key && A.storeys.some(a => a.key === s.key)).map(s => s.y - A.storeys.find(a => a.key === s.key).y); return new THREE.Matrix4().makeTranslation(0, -r3Median(c), 0); }
  if (key === 'centre') { const ca = A.box.getCenter(new THREE.Vector3()), cb = B.box.getCenter(new THREE.Vector3()); return new THREE.Matrix4().makeTranslation(ca.x - cb.x, A.box.min.y - B.box.min.y, ca.z - cb.z); }
  return null;
}
function r3LocRun() {
  const ls = r3VL().filter(L => L.visible !== false || true); R3.loc.byModel = new Map();
  if (ls.length < 2) { r3LocBanner(); return; }
  const A = r3LocInfo(ls[0]); R3.loc.ref = A;
  R3.loc.byModel.set(ls[0].k, {warn:false, text:'Reference for the location check', sugs:[]});
  for (const L of ls.slice(1)) { if (L.doc.id && L.doc.id === ls[0].doc.id) continue; const B = r3LocInfo(L), r = r3LocCompare(A, B); R3.loc.byModel.set(L.k, {...r, text:r.warn ? r.lines.join(' ') : 'Lines up with ' + (ls[0].doc.name || 'the first model') + (r.lines.length ? '. ' + r.lines.join(' ') : '')}); }
  r3LocBanner(); r3Rerender('health'); if (XF.L) renderXf();
}
const r3LocDisKey = L => (L.doc.id || L.doc.name) + '|' + (L.xfKey || '') + '|' + (R3.loc.ref?.L.doc.id || '');
function r3LocBanner() {
  const b = r3Float('r3loc'), dis = r3Get('locdis', {}), warn = r3VL().filter(L => R3.loc.byModel.get(L.k)?.warn && dis[L.doc.id || L.doc.name] !== r3LocDisKey(L));
  b.hidden = !warn.length; if (!warn.length) return;
  b.innerHTML = '<div><b>Location check:</b> ' + warn.slice(0, 3).map(L => esc(L.doc.name || 'A model') + ' looks out of place. ' + esc(R3.loc.byModel.get(L.k).lines[0] || '')).join('<br>') + '</div><div class="mute">Nothing has been moved. You can review it in the Transform tool and save a fix once; it then applies to every version of that model.</div>' +
    '<div class="r3row">' + warn.slice(0, 3).map(L => '<button class="on" data-r3loc="fix" data-k="' + L.k + '">Review ' + esc(L.doc.name || 'model') + '</button>').join('') + '<button data-r3loc="dismiss">Dismiss</button></div>';
}
document.addEventListener('click', e => {
  const t = e.target.closest?.('[data-r3loc],[data-r3sug]'); if (!t) return;
  if (t.dataset.r3loc === 'fix') { const L = views.find(v => v.k === +t.dataset.k); if (L) openXf(L); }
  else if (t.dataset.r3loc === 'dismiss') { const dis = r3Get('locdis', {}); for (const L of r3VL()) if (R3.loc.byModel.get(L.k)?.warn) dis[L.doc.id || L.doc.name] = r3LocDisKey(L); r3Put('locdis', dis); r3LocBanner(); }
  else if (t.dataset.r3sug && XF.L && R3.loc.ref) {
    const A = r3LocInfo(R3.loc.ref.L), B = r3LocInfo(XF.L), W = r3LocWorldMove(t.dataset.r3sug, A, B); if (!W) return;
    setXf(worldToModel(W, XF.m)); toast('Preview only. Check it, then press Save transform to keep it.');
  }
});
{ const f = renderXf; renderXf = function () {
  f(); const p = $('xfp'); if (!p || !XF.L || XF.pick) return;
  const r = R3.loc.byModel.get(XF.L.k), isRef = R3.loc.ref?.L === XF.L;
  let h = '<div class="sec2"><b>Location check</b> <span class="mute">(it only warns; nothing moves until you save)</span><div>';
  if (!r || isRef) h += '<span class="mute">' + (isRef ? 'This is the reference model: the others are compared with it.' : 'Open two or more models to compare their locations.') + '</span>';
  else { h += '<span class="' + (r.warn ? 'r3warn' : 'r3good') + '">' + esc(r.text) + '</span>'; if (r.sugs.length) h += '<div class="row">' + r.sugs.map(s => '<button data-r3sug="' + s.key + '" title="Shows the move; press Save transform to keep it">' + esc(s.label) + '</button>').join('') + '</div>'; }
  p.querySelector('.row[style*="border-top"]')?.insertAdjacentHTML('beforebegin', h + '</div></div>');
}; }
const r3LocSoon = () => { clearTimeout(R3.loc.t); R3.loc.t = setTimeout(() => { try { r3LocRun(); } catch (err) { console.warn('location check', err); } }, 400); };
{ const f = upgradesAfterScene; upgradesAfterScene = function () { f(); for (const k of [...r3Over.keys()]) if (!meshByKey.has(k)) r3Over.delete(k); r3LocSoon(); r3TakeoffBox(); r3SkDraw(); }; }
{ const f = applyXf; applyXf = function (L, m) { f(L, m); r3LocSoon(); }; }


/* ---------- smart search: type a sentence, matching items are selected; window.ifcSmartParse can replace the parser (e.g. an AI) ---------- */
R3.ss = {text:r3Get('sstext', ''), last:null, busy:false};
function r3SmartCtx(vs) {
  const storeys = new Set(), classes = new Set();
  for (const L of vs) { if (!L.r3blob) { let b = ''; for (const e of L.idx.values()) b += ' ' + [e.Name, e.Type, e.ObjectType, e.Tag, e.Description, e.Material].join(' ').toLowerCase(); L.r3blob = b; }
    for (const e of L.idx.values()) { if (e.Storey) storeys.add(e.Storey); if (e.Class) classes.add(e.Class); } }
  const sc = vs.length ? ifcLenScale((active?.role === 'view' ? active : vs[0]).modelID) : 1;
  return {storeys:[...storeys], fields:fieldList(), classes:[...classes], lenScale:sc, has:w => vs.some(L => L.r3blob.includes(String(w).toLowerCase()))};
}
async function r3SmartRun(text) {
  text = String(text || '').trim(); R3.ss.text = text; r3Put('sstext', text); if (!text) return;
  const vs = r3VL().filter(L => L.visible); if (!vs.length) return toast('Open a model first');
  vs.forEach(buildIndex); const ctx = r3SmartCtx(vs); R3.ss.busy = true;
  let r = null; if (typeof window.ifcSmartParse === 'function') { try { r = await window.ifcSmartParse(text, ctx); } catch (err) { console.warn('ifcSmartParse', err); r = null; } }
  const custom = !!(r && Array.isArray(r.groups)); if (!custom) r = smartParse(text, ctx); R3.ss.busy = false;
  if (!r.groups.length) { R3.ss.last = {...r, n:0, none:true, custom}; renderFind(); return; }
  const out = [];
  for (const L of vs) for (const [id, e] of L.idx) { if (!L.meshes.get(id)?.visible) continue; const get = f => fieldVal(e, f);
    if (r.groups.every(g => g.some(c => smartTest(get, c, c2 => test(e, c2))))) out.push(keyOf(L, id)); }
  R3.ss.last = {...r, n:out.length, custom}; findRes = out; setSel(out); if (out.length) fitSel();
  toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' found'); renderFind();
}
const R3FINDOPS = new Set(['=', '≠', 'contains', 'not contains', 'starts with', '>', '<', '≥', '≤', 'exists', 'missing']);
const r3SmartAsConds = r => r && r.groups.length && r.groups.every(g => g.length === 1 && R3FINDOPS.has(g[0].op));
{ const f = renderFind; renderFind = function () {
  f(); const p = $('p-find'); if (p.hidden || p.querySelector('#r3sq') || !p.querySelector('#fgo')) return;
  const r = R3.ss.last; let out = '';
  if (r) out = (r.none ? '<p class="r3warn">I could not turn that into a search. Try words like “fire-rated doors on level 2”, “external walls wider than 300”, or a quoted name.</p>'
    : '<div class="r3chips">' + r.chips.map(c => '<span>' + esc(c) + '</span>').join('') + '</div><p class="mute" style="margin:2px 0">' + r.n + ' found' + (r.custom ? ' (custom parser)' : '') + '</p>') +
    (r.ignored?.length ? '<p class="mute" style="margin:2px 0">Not used: ' + esc(r.ignored.join(', ')) + '</p>' : '') +
    (r3SmartAsConds(r) ? '<button id="r3sconds" title="Copy these into the conditions below, to edit or save as a search set">Use as conditions</button>' : '');
  p.insertAdjacentHTML('afterbegin', '<h3>Smart search</h3><div class="row"><input id="r3sq" placeholder="e.g. fire-rated doors on level 2" value="' + esc(R3.ss.text) + '" style="flex:1 1 200px"><button id="r3sgo" class="on">Search</button></div><div id="r3sout">' + out + '</div>');
}; }
$('p-find').addEventListener('keydown', e => { if (e.target.id === 'r3sq' && e.key === 'Enter') { e.preventDefault(); r3SmartRun(e.target.value).then(() => { const q = $('r3sq'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }); } });
$('p-find').addEventListener('click', e => {
  if (e.target.id === 'r3sgo') r3SmartRun($('r3sq').value);
  else if (e.target.id === 'r3sconds' && r3SmartAsConds(R3.ss.last)) { find.conds = R3.ss.last.groups.map(g => ({f:g[0].f, op:g[0].op, v:g[0].v ?? ''})); find.match = 'all'; store.set('find', find); renderFind(); toast('Copied into the conditions'); }
});

/* ---------- model check (IDS): load an .ids file or write quick rules; pass/fail per element ---------- */
R3.ids = {res:null, scope:'vis'};
R3.db = {checks:new Map(), rates:new Map(), ifcsettings:new Map()};
const r3DbDoc = col => R3.db[col].get(r3Proj()) || null;
async function r3DbSave(col, local, c) { c = {...c, updatedAt:nowISO()}; r3Put(local + '.' + r3Proj(), c); R3.db[col].set(r3Proj(), c); if (!db) return c; try { await db.doc(col + '/' + r3Proj()).set({...c, project:projOf()}); } catch (err) { toast('Saved on this device only (' + err.message + ')'); } return c; }
const r3IdsCur = () => r3DbDoc('checks') || r3Get('ids.' + r3Proj(), null) || {title:'', quick:[], specs:[], file:null};
function r3QuickToSpecs(quick) {
  return quick.filter(q => q.kind === 'name' ? q.regex : q.prop).map(q => {
    const app = [{kind:'entity', name:q.cls ? {simple:String(q.cls).toUpperCase()} : {pattern:['IFC.*']}}];
    const req = q.kind === 'name' ? [{kind:'attribute', card:'required', name:{simple:'Name'}, value:{pattern:[q.regex]}}]
      : [{kind:'property', card:'required', pset:q.pset ? {simple:q.pset} : null, name:{simple:q.prop}, value:q.value !== '' && q.value != null ? {simple:q.value} : null}];
    const name = q.kind === 'name' ? (q.cls ? r3Friendly(q.cls.replace(/^ifc/i, '')) + ' names' : 'Names') + ' match ' + q.regex : (q.cls ? r3Friendly(q.cls.replace(/^ifc/i, '')) : 'Every element') + ' has ' + (q.pset ? q.pset + '.' : '') + q.prop + (q.value ? ' = ' + q.value : '');
    return {name, desc:'', ifcVersion:'', occurs:'', app, req, quick:true};
  });
}
const r3IdsSpecs = () => { const c = r3IdsCur(); return [...(c.specs || []), ...r3QuickToSpecs(c.quick || [])]; };
const r3IdsSave = c => r3DbSave('checks', 'ids', c);
function r3IdsAcc(L, id, e) {
  const line = lineOf(L, id); let cls = ''; try { cls = String(ifc.GetNameFromTypeCode(ifc.GetLineType(L.modelID, id))).toUpperCase(); } catch {}
  return {cls, attr:n => { const v = val(line[n]); return v === '' ? null : v; }, attrNames:() => Object.keys(line).filter(k => k !== 'expressID' && k !== 'type'), props:e.props, material:e.Material, classes:[...(L.clsRef?.get(id) || []), ...(e.typeId != null ? L.clsRef?.get(e.typeId) || [] : [])]};
}
function r3IdsRun() {
  const specs = r3IdsSpecs(); if (!specs.length) return toast('Add a rule or load an IDS file first');
  const vs = r3VL().filter(L => L.visible); vs.forEach(buildIndex); const selOnly = R3.ids.scope === 'sel' ? new Set(sel) : null;
  const res = specs.map(s => ({name:s.name, desc:s.desc, app:0, pass:[], fail:[], why:new Map(), skipped:new Set()}));
  let n = 0;
  for (const L of vs) for (const [id, e] of L.idx) { const k = keyOf(L, id); if (selOnly ? !selOnly.has(k) : !L.meshes.get(id)?.visible) continue; if (++n > 200000) break;
    const acc = r3IdsAcc(L, id, e);
    specs.forEach((s, i) => { if (!idsApplies(s, acc)) return; const r = res[i], c = idsCheck(s, acc); r.app++; c.skipped.forEach(x => r.skipped.add(x)); if (c.ok) r.pass.push(k); else { r.fail.push(k); r.why.set(k, c.reasons.join('; ')); } }); }
  R3.ids.res = {at:Date.now(), rows:res, n}; r3Rerender('ids');
  toast(res.reduce((a, r) => a + r.fail.length, 0) + ' failing item(s) across ' + res.length + ' rule(s)');
}
function r3IdsColour(i) {
  const R = R3.ids.res; if (!R) return; r3Over.clear(); r3OverWhy = 'ids';
  for (const r of i == null ? R.rows : [R.rows[i]]) { for (const k of r.pass) if (!r3Over.has(k)) r3Over.set(k, matPass); for (const k of r.fail) r3Over.set(k, matFail); }
  r3Ghost = true; paint(); r3ChipUi();
}
function r3IdsCsv() {
  const R = R3.ids.res; if (!R) return; const rows = [['Rule', 'Model', 'GlobalId', 'Name', 'Class', 'Problem']];
  for (const r of R.rows) for (const k of r.fail) { const {L, id} = parseKey(k); if (!L) continue; const e = L.idx.get(id) || {}; rows.push([r.name, L.doc.name || '', e.GlobalId || '', e.Name || '', e.Class || '', r.why.get(k) || '']); }
  const csv = '﻿' + rows.map(r => r.map(x => { const s = String(x ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  saveFile(fnSafe((r3IdsCur().title || 'model-check') + '_failures') + '_' + today() + '.csv', new Blob([csv], {type:'text/csv'}), 'text/csv').then(ok => ok && toast('CSV saved'));
}
function idsHtml() {
  const c = r3IdsCur(), R = R3.ids.res, flds = fieldList().filter(f => f.includes('.'));
  let h = '<h3>Model check</h3><p class="mute" style="margin:0 0 6px">Checks that elements carry the information they should (IDS, the buildingSMART format), and that names follow your pattern. Rules are kept per project.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">Load IDS file<input id="r3idsf" type="file" accept=".ids,.xml" hidden></label>' + (c.file ? '<span class="mute">' + esc(c.file) + ' · ' + (c.specs || []).length + ' rule(s)</span><button data-r3ids="dropfile" class="ic">Remove file</button>' : '') + '</div>' +
    '<h3>Quick rules</h3><datalist id="r3idsfl">' + flds.slice(0, 1500).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>';
  (c.quick || []).forEach((q, i) => {
    h += '<div class="r3row" data-qi="' + i + '"><select data-q="kind" style="width:auto;flex:none"><option value="prop"' + (q.kind !== 'name' ? ' selected' : '') + '>Must have</option><option value="name"' + (q.kind === 'name' ? ' selected' : '') + '>Name must match</option></select>' +
      '<input data-q="cls" placeholder="Class (blank = all), e.g. IfcDoor" value="' + esc(q.cls || '') + '" style="flex:1 1 110px">' +
      (q.kind === 'name' ? '<input data-q="regex" placeholder="Pattern, e.g. [A-Z]{2}-\\d{3}" value="' + esc(q.regex || '') + '" style="flex:2 1 140px">'
        : '<input data-q="pp" list="r3idsfl" placeholder="Pset.Property" value="' + esc((q.pset ? q.pset + '.' : '') + (q.prop || '')) + '" style="flex:2 1 160px"><input data-q="value" placeholder="= value (optional)" value="' + esc(q.value || '') + '" style="flex:1 1 80px">') +
      '<button class="ic" data-r3ids="rm" data-i="' + i + '" title="Remove">✕</button></div>';
  });
  h += '<div class="r3row"><button data-r3ids="add">＋ Rule</button><select id="r3idsscope" style="width:auto;flex:none"><option value="vis"' + (R3.ids.scope === 'vis' ? ' selected' : '') + '>Visible items</option><option value="sel"' + (R3.ids.scope === 'sel' ? ' selected' : '') + '>Selection</option></select><button data-r3ids="run" class="on">Run check</button><button data-r3ids="ids" title="Download the quick rules as an IDS file">Save as IDS</button></div>';
  if (R) {
    h += '<h3>Results</h3><p class="mute" style="margin:0 0 4px">' + R.n + ' item(s) checked · ' + new Date(R.at).toLocaleTimeString() + '</p><table class="kv r3t2"><tr><th>Rule</th><th>Applies</th><th>Pass</th><th>Fail</th><th></th></tr>' +
      R.rows.map((r, i) => '<tr><td title="' + esc(r.desc || '') + '">' + esc(r.name) + (r.skipped.size ? ' <span class="mute" title="Parts of this rule are not checked here">(partly: ' + esc([...r.skipped].join(', ')) + ' not checked)</span>' : '') + '</td><td>' + r.app + '</td><td class="r3good">' + r.pass.length + '</td><td class="' + (r.fail.length ? 'r3bad' : '') + '">' + r.fail.length + '</td><td style="white-space:nowrap"><button class="ic" data-r3ids="selfail" data-i="' + i + '"' + (r.fail.length ? '' : ' disabled') + '>Select failing</button><button class="ic" data-r3ids="colour" data-i="' + i + '">Colour</button></td></tr>' +
        (r.fail.length ? '<tr><td colspan="5" class="mute">' + esc([...new Set([...r.why.values()])].slice(0, 3).join(' · ')) + '</td></tr>' : '')).join('') + '</table>' +
      '<div class="r3row"><button data-r3ids="colour">Colour all (green pass, red fail)</button><button data-r3ids="csv">Failures CSV</button></div>';
  }
  return h;
}
$('p-more').addEventListener('change', async e => {
  const t = e.target; if (t.id === 'r3idsscope') { R3.ids.scope = t.value; return; }
  if (t.id === 'r3idsf' && t.files?.[0]) { const fl = t.files[0];
    try { const doc = new DOMParser().parseFromString(await fl.text(), 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('not valid XML');
      const p = idsParseDoc(doc); if (!p.specs.length) throw new Error('no specifications found');
      await r3IdsSave({...r3IdsCur(), title:p.title || fl.name, file:fl.name, specs:p.specs}); R3.ids.res = null; toast(p.specs.length + ' rule(s) loaded'); r3Rerender('ids');
    } catch (err) { toast('Could not read that IDS file: ' + err.message); } t.value = ''; return; }
  const row = t.closest('[data-qi]'); if (row && t.dataset.q) { const c = r3IdsCur(), q = (c.quick || [])[+row.dataset.qi]; if (!q) return;
    if (t.dataset.q === 'pp') { const v = t.value.trim(), i = v.lastIndexOf('.'); q.pset = i > 0 ? v.slice(0, i) : ''; q.prop = i > 0 ? v.slice(i + 1) : v; } else q[t.dataset.q] = t.value.trim();
    await r3IdsSave(c); if (t.dataset.q === 'kind') r3Rerender('ids'); }
});
$('p-more').addEventListener('click', async e => {
  const t = e.target.closest('[data-r3ids]'); if (!t) return; const a = t.dataset.r3ids, c = r3IdsCur();
  if (a === 'add') { await r3IdsSave({...c, quick:[...(c.quick || []), {kind:'prop', cls:'', pset:'', prop:'', value:''}]}); r3Rerender('ids'); }
  else if (a === 'rm') { const q = [...(c.quick || [])]; q.splice(+t.dataset.i, 1); await r3IdsSave({...c, quick:q}); r3Rerender('ids'); }
  else if (a === 'dropfile') { await r3IdsSave({...c, specs:[], file:null}); R3.ids.res = null; r3Rerender('ids'); }
  else if (a === 'run') r3IdsRun();
  else if (a === 'selfail') { const r = R3.ids.res?.rows[+t.dataset.i]; if (r) { setSel(r.fail); fitSel(); } }
  else if (a === 'colour') r3IdsColour(t.dataset.i != null ? +t.dataset.i : null);
  else if (a === 'csv') r3IdsCsv();
  else if (a === 'ids') { const q = r3QuickToSpecs(c.quick || []); if (!q.length) return toast('No quick rules to save'); saveFile(fnSafe(projOf() + '_rules') + '.ids', new Blob([idsXml(projOf() + ' rules', q)], {type:'application/xml'}), 'application/xml').then(ok => ok && toast('IDS file saved')); }
});

/* ---------- cost: unit rates per type (or class), priced from the takeoff quantities, live total ---------- */
R3.cost = {scope:'vis', res:null, t:0};
const R3BASIS = [['count', 'each'], ['length', 'per m'], ['area', 'per m²'], ['volume', 'per m³'], ['weight', 'per t']];
const r3CostCur = () => r3DbDoc('rates') || r3Get('rates.' + r3Proj(), null) || {currency:'EGP', rows:[]};
async function r3CostSave(c) {
  c = {...c, updatedAt:nowISO()}; R3.db.rates.set(r3Proj(), c); r3Put('rates.' + r3Proj(), c);
  clearTimeout(R3.cost.t); R3.cost.t = setTimeout(() => r3DbSave('rates', 'rates', c), 600);
}
function r3RateFor(rows, q) {
  const t = String(q.type || '').toLowerCase(), c = String(q.cls || '').toLowerCase();
  return rows.find(r => r.match && r.match !== '*' && (String(r.match).toLowerCase() === t || String(r.match).toLowerCase() === c)) ||
    rows.find(r => r.match && r.match !== '*' && r.match.length > 2 && t.includes(String(r.match).toLowerCase())) || rows.find(r => r.match === '*') || null;
}
function r3CostCalc() {
  const c = r3CostCur(), keys = R3.cost.scope === 'sel' ? [...sel] : r3VL().filter(L => L.visible).flatMap(L => [...L.meshes.values()].filter(m => m.visible).map(m => m.userData.key));
  const lines = new Map(); let total = 0, unpriced = 0, est = 0; const cap = 30000;
  for (const k of keys.slice(0, cap)) { const q = r3ItemQty(k); if (!q) continue; const r = r3RateFor(c.rows, q);
    if (!r || !(+r.rate)) { unpriced++; continue; }
    const amt = {count:1, length:q.len, area:q.area, volume:q.vol, weight:q.wt != null ? q.wt / 1000 : null}[r.basis || 'count'];
    if (amt == null) { unpriced++; continue; } if (q.est[{length:'len', area:'area', volume:'vol', weight:'wt'}[r.basis]]) est++;
    const key = (r.match || '*') + '|' + q.type; let g = lines.get(key); if (!g) lines.set(key, g = {type:q.type, rule:r, qty:0, n:0, cost:0, keys:[]});
    g.qty += amt; g.n++; g.cost += amt * +r.rate; g.keys.push(k); total += amt * +r.rate; }
  R3.cost.res = {lines:[...lines.values()].sort((a, b) => b.cost - a.cost), total, unpriced, est, n:Math.min(cap, keys.length), more:Math.max(0, keys.length - cap)};
}
function costHtml() {
  const c = r3CostCur(); r3CostCalc(); const R = R3.cost.res, cur = esc(c.currency || '');
  let h = '<h3>Cost estimate</h3><p class="mute" style="margin:0 0 6px">Rates match an element’s type name (or its class, or * for anything else). Quantities come from the model’s quantity sets; where it has none they are measured from the geometry.</p>' +
    '<div class="r3row"><label class="mute">Currency <input id="r3cur" value="' + cur + '" style="width:70px;flex:none"></label><select id="r3costscope" style="width:auto;flex:none"><option value="vis"' + (R3.cost.scope === 'vis' ? ' selected' : '') + '>Visible items</option><option value="sel"' + (R3.cost.scope === 'sel' ? ' selected' : '') + '>Selection</option></select></div>' +
    '<table class="kv r3t2"><tr><th>Type or class</th><th>Basis</th><th>Rate</th><th></th></tr>' + (c.rows || []).map((r, i) => '<tr data-ri="' + i + '"><td><input data-r="match" value="' + esc(r.match || '') + '" placeholder="Type name, IfcWall or *"></td><td><select data-r="basis">' + R3BASIS.map(([b, l]) => '<option value="' + b + '"' + ((r.basis || 'count') === b ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></td><td><input data-r="rate" type="number" step="any" value="' + esc(r.rate ?? '') + '" style="width:90px"></td><td><button class="ic" data-r3cost="rm" data-i="' + i + '">✕</button></td></tr>').join('') + '</table>' +
    '<div class="r3row"><button data-r3cost="add">＋ Rate</button><button data-r3cost="fill" title="Adds a row for every type in the visible items that has no rate yet">Add rows for model types</button></div>';
  h += '<h3>Total: ' + cur + ' ' + r3Fmt(R.total, 2) + '</h3><p class="mute" style="margin:0 0 4px">' + R.n + ' item(s)' + (R.more ? ' (first 30,000 only)' : '') + (R.unpriced ? ' · ' + R.unpriced + ' without a rate or quantity' : '') + (R.est ? ' · ' + R.est + ' measured from geometry' : '') + '</p>';
  if (R.lines.length) h += '<table class="kv r3t2"><tr><th>Type</th><th>Qty</th><th>Cost</th></tr>' + R.lines.slice(0, 60).map((g, i) => '<tr><td><a href="#" data-r3cost="sel" data-i="' + i + '">' + esc(g.type) + '</a></td><td>' + r3Fmt(g.qty, 2) + ' ' + esc((R3BASIS.find(b => b[0] === (g.rule.basis || 'count')) || [])[1]?.replace('per ', '') || '') + '</td><td>' + r3Fmt(g.cost, 2) + '</td></tr>').join('') + '</table>' + (R.lines.length > 60 ? '<p class="mute">First 60 lines shown; the CSV has all.</p>' : '');
  return h + '<div class="r3row"><button data-r3cost="csv"' + (R.lines.length ? '' : ' disabled') + '>Cost CSV</button></div>';
}
$('p-more').addEventListener('change', e => {
  const t = e.target; if (t.id === 'r3costscope') { R3.cost.scope = t.value; r3Rerender('cost'); return; }
  if (t.id === 'r3cur') { r3CostSave({...r3CostCur(), currency:t.value.trim()}); r3Rerender('cost'); return; }
  const tr = t.closest('[data-ri]'); if (tr && t.dataset.r) { const c = r3CostCur(), rows = (c.rows || []).map(r => ({...r})), r = rows[+tr.dataset.ri]; if (!r) return; r[t.dataset.r] = t.dataset.r === 'rate' ? (t.value === '' ? '' : +t.value) : t.value.trim(); r3CostSave({...c, rows}); r3Rerender('cost'); }
});
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('[data-r3cost]'); if (!t) return; e.preventDefault(); const a = t.dataset.r3cost, c = r3CostCur();
  if (a === 'add') { r3CostSave({...c, rows:[...(c.rows || []), {match:'', basis:'count', rate:''}]}); r3Rerender('cost'); }
  else if (a === 'rm') { const rows = [...(c.rows || [])]; rows.splice(+t.dataset.i, 1); r3CostSave({...c, rows}); r3Rerender('cost'); }
  else if (a === 'fill') { const have = new Set((c.rows || []).map(r => String(r.match).toLowerCase())), add = [];
    for (const L of r3VL().filter(L => L.visible)) for (const m of L.meshes.values()) { if (!m.visible) continue; const e2 = entryOf(m.userData.key), ty = e2.Type || e2.ObjectType || e2.Class; if (ty && !have.has(ty.toLowerCase())) { have.add(ty.toLowerCase()); add.push({match:ty, basis:/beam|column|member|pipe|duct|rail/i.test(e2.Class) ? 'length' : /slab|roof|covering|wall|plate/i.test(e2.Class) ? 'area' : 'count', rate:''}); } if (add.length >= 300) break; }
    r3CostSave({...c, rows:[...(c.rows || []), ...add]}); toast(add.length + ' row(s) added; fill in the rates'); r3Rerender('cost'); }
  else if (a === 'sel') { const g = R3.cost.res?.lines[+t.dataset.i]; if (g) { setSel(g.keys); fitSel(); } }
  else if (a === 'csv') { const R = R3.cost.res; const rows = [['Type', 'Rate rule', 'Basis', 'Rate', 'Items', 'Quantity', 'Cost (' + (c.currency || '') + ')']];
    for (const g of R.lines) rows.push([g.type, g.rule.match, g.rule.basis || 'count', g.rule.rate, g.n, +g.qty.toFixed(4), +g.cost.toFixed(2)]); rows.push(['Total', '', '', '', '', '', +R.total.toFixed(2)]);
    const csv = '﻿' + rows.map(r => r.map(x => { const s = String(x ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
    saveFile(fnSafe(projOf() + '_cost') + '_' + today() + '.csv', new Blob([csv], {type:'text/csv'}), 'text/csv').then(ok => ok && toast('CSV saved')); }
});
{ const f = applyVis; applyVis = function (...a) { const r = f(...a); if (moreSec === 'cost') { clearTimeout(R3.cost.rt); R3.cost.rt = setTimeout(() => r3Rerender('cost'), 300); } return r; }; }

