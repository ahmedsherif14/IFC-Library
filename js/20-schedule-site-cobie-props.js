'use strict';
/* IFC Library, part 20-schedule-site-cobie-props.js: schedule link, site photo + point clouds, share, COBie, Arabic PDF lines, clearer properties, IFC settings, live settings.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ---------- schedule: Primavera XER / P6 XML / MS Project XML linked to elements; a date slider shows progress ---------- */
R3.sch = {proj:null, acts:[], file:'', field:'', manual:{}, date:null, play:0, on:false, link:null};
function r3SchSync() { const p = r3Proj(); if (R3.sch.proj === p) return; const s = r3Get('sch.' + p, null); Object.assign(R3.sch, {proj:p, acts:s?.acts || [], file:s?.file || '', field:r3Get('schf.' + p, ''), manual:r3Get('schm.' + p, {}), date:null, link:null}); }
function r3SchLink() { // element key → activity
  r3SchSync();
  const A = R3.sch.acts, byCode = new Map(), byName = new Map(), out = new Map(); for (const a of A) { if (a.code) byCode.set(String(a.code).toLowerCase(), a); if (a.id) byCode.set(String(a.id).toLowerCase(), a); if (a.name) byName.set(String(a.name).toLowerCase(), a); }
  const f = R3.sch.field;
  for (const L of r3VL()) { buildIndex(L); for (const [id, e] of L.idx) { const k = keyOf(L, id); let a = R3.sch.manual[e.GlobalId] ? byCode.get(String(R3.sch.manual[e.GlobalId]).toLowerCase()) : null;
    if (!a && f) { const v = fieldVal(e, f); if (v != null && v !== '') { const s = String(v).toLowerCase(); a = byCode.get(s) || byName.get(s) || null; } } if (a) out.set(k, a); } }
  R3.sch.link = out; return out;
}
function r3SchRange() { let lo = Infinity, hi = -Infinity; for (const a of R3.sch.acts) { if (a.start != null) lo = Math.min(lo, a.start); if (a.end != null) hi = Math.max(hi, a.end); } return isFinite(lo) && isFinite(hi) ? [lo, hi] : null; }
function r3SchApply() {
  if (!R3.sch.on) return; const link = R3.sch.link || r3SchLink(), d = R3.sch.date; r3Over.clear(); r3OverWhy = 'sched'; r3Ghost = false;
  let done = 0, wip = 0, todo = 0;
  for (const [k, a] of link) { if (!meshByKey.has(k)) continue; if (a.end != null && a.end <= d) done++; else if (a.start != null && a.start <= d) { wip++; r3Over.set(k, matWip); } else { todo++; r3Over.set(k, matGhost); } }
  R3.sch.counts = {done, wip, todo}; paint(); r3ChipUi();
}
function r3SchStop() { clearInterval(R3.sch.play); R3.sch.play = 0; }
const r3D = t => t == null ? '' : new Date(t).toISOString().slice(0, 10);
function schedHtml() {
  r3SchSync();
  const A = R3.sch.acts, rg = r3SchRange(), link = A.length ? (R3.sch.link || r3SchLink()) : new Map(), flds = fieldList();
  let h = '<h3>Schedule</h3><p class="mute" style="margin:0 0 6px">Load a Primavera (.xer or P6 .xml) or Microsoft Project (.xml) schedule, link activities to elements, then move through the dates. Kept on this device for this project.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">Load schedule<input id="r3schf" type="file" accept=".xer,.xml" hidden></label>' + (A.length ? '<span class="mute">' + esc(R3.sch.file) + ' · ' + A.length + ' activities</span>' : '') + '</div>';
  if (!A.length) return h;
  h += '<h3>Link</h3><div class="r3row"><label class="mute" style="flex:1 1 100%">Property holding the activity ID or name <input id="r3schfld" list="r3schfl" value="' + esc(R3.sch.field) + '" placeholder="e.g. Identity Data.Phase or Pset.ActivityID"></label><datalist id="r3schfl">' + flds.slice(0, 1500).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="r3row"><select id="r3scha" style="flex:1 1 200px">' + A.slice(0, 3000).map((a, i) => '<option value="' + i + '">' + esc((a.code || a.id || '') + ' · ' + a.name) + '</option>').join('') + '</select><button data-r3sch="assign"' + (sel.size ? '' : ' disabled') + '>Assign selection</button><button data-r3sch="unassign"' + (sel.size ? '' : ' disabled') + '>Unassign</button></div>' +
    '<p class="mute">' + link.size + ' element(s) linked to ' + new Set(link.values()).size + ' activit' + (new Set(link.values()).size === 1 ? 'y' : 'ies') + '.</p>';
  if (rg && link.size) { if (R3.sch.date == null) R3.sch.date = rg[0]; const day = 864e5, c = R3.sch.counts;
    h += '<h3>Progress on ' + r3D(R3.sch.date) + '</h3><div class="r3row"><input id="r3schd" type="range" min="' + Math.floor(rg[0] / day) + '" max="' + Math.ceil(rg[1] / day) + '" value="' + Math.round(R3.sch.date / day) + '" style="flex:1 1 200px"><input id="r3schdi" type="date" value="' + r3D(R3.sch.date) + '" style="width:auto;flex:none"></div>' +
      '<div class="r3row"><button data-r3sch="show" class="' + (R3.sch.on ? 'on' : '') + '">' + (R3.sch.on ? 'Showing' : 'Show on model') + '</button><button data-r3sch="play">' + (R3.sch.play ? 'Pause' : 'Play') + '</button><button data-r3sch="off"' + (R3.sch.on ? '' : ' disabled') + '>Stop</button></div>' +
      (R3.sch.on && c ? '<p class="mute">Built: ' + c.done + ' · in progress: ' + c.wip + ' (orange) · not started: ' + c.todo + ' (grey)</p>' : '');
    const now = A.filter(a => a.start != null && a.start <= R3.sch.date && (a.end == null || a.end > R3.sch.date)).slice(0, 12);
    if (now.length) h += '<table class="kv r3t2"><tr><th>Under way</th><th>Finish</th></tr>' + now.map(a => '<tr><td>' + esc((a.code || '') + ' ' + a.name) + '</td><td>' + r3D(a.end) + '</td></tr>').join('') + '</table>'; }
  else if (!rg) h += '<p class="r3warn">The activities have no dates.</p>';
  return h;
}
$('p-more').addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'r3schf' && t.files?.[0]) { const fl = t.files[0];
    try { const tx = await fl.text(); let acts; if (/\.xer$/i.test(fl.name) || tx.startsWith('ERMHDR')) acts = parseXer(tx); else { const doc = new DOMParser().parseFromString(tx, 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('not valid XML'); acts = parseSchedXml(doc); }
      if (!acts.length) throw new Error('no activities found'); R3.sch.acts = acts; R3.sch.file = fl.name; R3.sch.link = null; R3.sch.date = null; r3Put('sch.' + r3Proj(), {file:fl.name, acts:acts.slice(0, 20000)}); toast(acts.length + ' activities loaded'); r3Rerender('sched');
    } catch (err) { toast('Could not read that schedule: ' + err.message); } t.value = ''; }
  else if (t.id === 'r3schfld') { R3.sch.field = t.value.trim(); r3Put('schf.' + r3Proj(), R3.sch.field); R3.sch.link = null; if (R3.sch.on) { r3SchLink(); r3SchApply(); } r3Rerender('sched'); }
  else if (t.id === 'r3schdi' && t.value) { R3.sch.date = Date.parse(t.value + 'T12:00:00Z'); r3SchApply(); r3Rerender('sched'); }
});
$('p-more').addEventListener('input', e => { if (e.target.id === 'r3schd') { R3.sch.date = +e.target.value * 864e5 + 432e5; const di = $('r3schdi'); if (di) di.value = r3D(R3.sch.date); r3SchApply(); clearTimeout(R3.sch.rt); R3.sch.rt = setTimeout(() => r3Rerender('sched'), 250); } });
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('[data-r3sch]'); if (!t) return; const a = t.dataset.r3sch;
  if (a === 'assign' || a === 'unassign') { const act = R3.sch.acts[+$('r3scha').value]; let n = 0; for (const k of sel) { const g = entryOf(k).GlobalId; if (!g) continue; if (a === 'assign' && act) R3.sch.manual[g] = act.code || act.id; else delete R3.sch.manual[g]; n++; }
    r3Put('schm.' + r3Proj(), R3.sch.manual); R3.sch.link = null; toast(n + ' element(s) ' + (a === 'assign' ? 'linked' : 'unlinked')); if (R3.sch.on) { r3SchLink(); r3SchApply(); } }
  else if (a === 'show') { if (typeof seqStop === 'function' && seqSt) seqStop(); R3.sch.on = true; r3SchLink(); r3SchApply(); }
  else if (a === 'off') { r3SchStop(); R3.sch.on = false; r3ClearColours(true); }
  else if (a === 'play') { if (R3.sch.play) r3SchStop(); else { const rg = r3SchRange(); if (!rg) return; if (!R3.sch.on) { R3.sch.on = true; r3SchLink(); } if (R3.sch.date >= rg[1]) R3.sch.date = rg[0];
    const step = Math.max(864e5, (rg[1] - rg[0]) / 120); R3.sch.play = setInterval(() => { R3.sch.date = Math.min(rg[1], R3.sch.date + step); r3SchApply(); r3Rerender('sched'); if (R3.sch.date >= rg[1]) { r3SchStop(); r3Rerender('sched'); } }, 400); } }
  r3Rerender('sched');
});
{ const f = r3ClearColours; r3ClearColours = function (q) { if (r3OverWhy === 'sched') { r3SchStop(); R3.sch.on = false; } return f(q); }; }


/* ---------- site overlay: a site photo matched to the 3D camera, and point clouds (PLY, LAS, XYZ) with a deviation check ---------- */
R3.ov = {img:null, url:'', name:'', op:0.5, pairs:[], wait:null, pend:null, fit:null, cloud:null, tol:0.03, dev:null, csys:'proj', unit:1, size:2};
const r3OvEl = (() => { const d = document.createElement('div'); d.id = 'r3ovl'; d.hidden = true; d.innerHTML = '<img alt=""><svg></svg>'; r3Stage().appendChild(d); return d; })();
function r3OvRect() { // where the photo sits on the stage (object-fit: contain)
  const im = R3.ov.img, W = stage.clientWidth, H = stage.clientHeight; if (!im) return null; const k = Math.min(W / im.naturalWidth, H / im.naturalHeight);
  return {x:(W - im.naturalWidth * k) / 2, y:(H - im.naturalHeight * k) / 2, k, w:im.naturalWidth * k, h:im.naturalHeight * k};
}
function r3OvDraw() {
  const im = r3OvEl.querySelector('img'), svg = r3OvEl.querySelector('svg'); r3OvEl.hidden = !R3.ov.img; if (!R3.ov.img) return;
  im.style.opacity = R3.ov.op; r3OvEl.classList.toggle('pick', R3.ov.wait === 'photo');
  const r = r3OvRect(); if (!r) return; svg.setAttribute('viewBox', '0 0 ' + stage.clientWidth + ' ' + stage.clientHeight);
  svg.innerHTML = R3.ov.pairs.map((p, i) => { const x = r.x + p.u * r.k, y = r.y + p.v * r.k; return '<circle cx="' + x + '" cy="' + y + '" r="6" fill="none" stroke="#e11d48" stroke-width="2"/><text x="' + (x + 8) + '" y="' + (y - 6) + '" fill="#e11d48" font-size="12" font-weight="700">' + (i + 1) + '</text>'; }).join('') +
    (R3.ov.pend ? '<circle cx="' + (r.x + R3.ov.pend.u * r.k) + '" cy="' + (r.y + R3.ov.pend.v * r.k) + '" r="7" fill="#e11d48" opacity="0.7"/>' : '');
}
addEventListener('resize', () => r3OvDraw());
r3OvEl.addEventListener('pointerdown', e => {
  if (R3.ov.wait !== 'photo') return; e.preventDefault(); e.stopPropagation(); const r = r3OvRect(), b = stage.getBoundingClientRect(); if (!r) return;
  const u = (e.clientX - b.left - r.x) / r.k, v = (e.clientY - b.top - r.y) / r.k; if (u < 0 || v < 0 || u > R3.ov.img.naturalWidth || v > R3.ov.img.naturalHeight) return toast('Click inside the photo');
  R3.ov.pend = {u, v}; R3.ov.wait = 'model'; r3OvDraw(); toast('Now click the same point on the model'); r3Rerender('ovl');
});
stage.addEventListener('pointerdown', e => {
  if (R3.ov.wait !== 'model' || e.target.closest?.('#r3ovl,.r3box,button,input,select')) return; e.preventDefault(); e.stopPropagation();
  const s = snapAt(e.clientX, e.clientY); if (!s) return toast('Click on the model');
  R3.ov.pairs.push({...R3.ov.pend, X:s.p.toArray()}); R3.ov.pend = null; R3.ov.wait = 'photo'; r3OvDraw(); r3Rerender('ovl');
  toast('Point ' + R3.ov.pairs.length + ' set' + (R3.ov.pairs.length < 6 ? '; ' + (6 - R3.ov.pairs.length) + ' more needed' : '; you can match now'));
}, true);
function r3OvSolve() {
  const P = R3.ov.pairs; if (P.length < 6) return toast('Pick at least 6 point pairs (spread out, not all on one wall)');
  let s; try { s = dltSolve(P); } catch (err) { return toast('Could not match: ' + err.message); }
  if (!s || !isFinite(s.rms)) return toast('Could not match these points; spread them out more');
  if (ortho) setProj('persp', true);
  const [right, down, fwd] = s.R, C = new THREE.Vector3(...s.C), r = r3OvRect(), fy = s.K[1][1];
  camera.position.copy(C); camera.up.set(-down[0], -down[1], -down[2]).normalize();
  const dist = Math.max(1, controls.target.distanceTo(camera.position)); controls.target.copy(C).add(new THREE.Vector3(...fwd).multiplyScalar(dist));
  camera.fov = 2 * Math.atan((stage.clientHeight / r.k / 2) / fy) * 180 / Math.PI; camera.updateProjectionMatrix(); camera.lookAt(controls.target); controls.update(); redraw();
  R3.ov.fit = {rms:s.rms, behind:s.behind, worst:Math.max(...s.perPoint.map(p => p.err)), right};
  toast('Matched: average error ' + s.rms.toFixed(1) + ' px'); r3Rerender('ovl');
}
async function r3OvLoadPhoto(f) {
  if (R3.ov.url) URL.revokeObjectURL(R3.ov.url); const url = URL.createObjectURL(f), im = r3OvEl.querySelector('img');
  await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('not a picture this browser can show')); im.src = url; });
  R3.ov.img = im; R3.ov.url = url; R3.ov.name = f.name; R3.ov.pairs = []; R3.ov.fit = null; R3.ov.wait = null; r3OvDraw();
}
/* point cloud */
function r3CloudMatrix() { // cloud coordinates → world
  const c = R3.ov.cloud, ref = (active?.role === 'view' ? active : r3VL()[0]); if (!c || !ref) return new THREE.Matrix4();
  const T = ref.group.matrixWorld.clone().multiply(ref.coord).multiply(C_IFC), S = new THREE.Matrix4().makeScale(R3.ov.unit, R3.ov.unit, R3.ov.unit), O = new THREE.Matrix4().makeTranslation(c.o[0], c.o[1], c.o[2]);
  let M = T; if (R3.ov.csys === 'map') { const mc = r3MapConv(ref); if (mc) M = T.multiply(r3McM(mc).invert()); }
  return M.multiply(S).multiply(O).premultiply(c.nudge || new THREE.Matrix4());
}
function r3CloudPlace() { const c = R3.ov.cloud; if (!c) return; c.obj.matrixAutoUpdate = false; c.obj.matrix.copy(r3CloudMatrix()); c.obj.matrixWorldNeedsUpdate = true; c.obj.updateMatrixWorld(true); redraw(); }
async function r3CloudLoad(f) {
  const name = f.name.toLowerCase(); let cl;
  if (/\.laz$/.test(name)) throw new Error('LAZ (compressed) files are not supported; export as LAS or PLY');
  if (/\.las$/.test(name)) cl = parseLas(await f.arrayBuffer()); else if (/\.ply$/.test(name)) cl = parsePly(await f.arrayBuffer()); else cl = parseXyz(await f.text());
  if (!cl.n) throw new Error('no points found');
  r3CloudDrop(); const o = [cl.pos[0], cl.pos[1], cl.pos[2]], p32 = new Float32Array(cl.n * 3);
  for (let i = 0; i < cl.n * 3; i += 3) { p32[i] = cl.pos[i] - o[0]; p32[i + 1] = cl.pos[i + 1] - o[1]; p32[i + 2] = cl.pos[i + 2] - o[2]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p32, 3));
  const col = new Float32Array(cl.n * 3); if (cl.col) col.set(cl.col.subarray(0, cl.n * 3)); else col.fill(0.55); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingBox(); g.computeBoundingSphere();
  const m = new THREE.PointsMaterial({size:R3.ov.size, sizeAttenuation:false, vertexColors:true, clippingPlanes:activePlanes}); r3Mats.push(m);
  const obj = new THREE.Points(g, m); obj.frustumCulled = false; obj.name = 'r3cloud'; scene.add(obj);
  // IFC point clouds are Z-up; the viewer is Y-up through the model's own matrix, so cloud points go in the model's IFC frame
  R3.ov.cloud = {obj, o, n:cl.n, total:cl.total, fmt:cl.fmt, name:f.name, orig:col.slice(), nudge:null}; R3.ov.dev = null; r3CloudPlace();
}
function r3CloudDrop() { const c = R3.ov.cloud; if (!c) return; scene.remove(c.obj); c.obj.geometry.dispose(); const i = r3Mats.indexOf(c.obj.material); if (i >= 0) r3Mats.splice(i, 1); c.obj.material.dispose(); R3.ov.cloud = null; R3.ov.dev = null; redraw(); }
function r3CloudOntoModel() {
  const c = R3.ov.cloud; if (!c) return; c.nudge = null; r3CloudPlace(); const cb = new THREE.Box3().setFromBufferAttribute(c.obj.geometry.attributes.position).applyMatrix4(c.obj.matrixWorld), mb = new THREE.Box3();
  for (const L of r3VL().filter(L => L.visible)) for (const mm of L.meshes.values()) if (mm.userData.wb) mb.union(mm.userData.wb); if (mb.isEmpty()) return;
  const a = mb.getCenter(new THREE.Vector3()), b = cb.getCenter(new THREE.Vector3()); c.nudge = new THREE.Matrix4().makeTranslation(a.x - b.x, mb.min.y - cb.min.y, a.z - b.z); r3CloudPlace();
  toast('Moved by ' + fmtLen(Math.hypot(a.x - b.x, mb.min.y - cb.min.y, a.z - b.z)) + ' (rough fit by extents; for checking only)');
}
function r3CloudDeviation() { // distance from each point to the nearest triangle of the visible model (sampled)
  const c = R3.ov.cloud; if (!c) return; const tol = Math.max(0.001, +R3.ov.tol || 0.03), cell = Math.max(tol * 6, 0.2), H = new Map(), tris = [];
  const pos = c.obj.geometry.attributes.position, Mw = c.obj.matrixWorld, cb = new THREE.Box3().setFromBufferAttribute(pos).applyMatrix4(Mw).expandByScalar(cell);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), tb = new THREE.Box3();
  for (const L of r3VL().filter(L => L.visible)) for (const m of L.meshes.values()) { if (!m.visible || !m.userData.wb?.intersectsBox(cb)) continue; m.updateMatrixWorld();
    const p = m.geometry.attributes.position, ix = m.geometry.index?.array; if (!ix) continue;
    for (let i = 0; i < ix.length; i += 3) { if (tris.length > 6e6) break; a.fromBufferAttribute(p, ix[i]).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(p, ix[i + 1]).applyMatrix4(m.matrixWorld); d.fromBufferAttribute(p, ix[i + 2]).applyMatrix4(m.matrixWorld);
      const t = tris.length; tris.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z); tb.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(d);
      const x0 = Math.floor(tb.min.x / cell), x1 = Math.floor(tb.max.x / cell), y0 = Math.floor(tb.min.y / cell), y1 = Math.floor(tb.max.y / cell), z0 = Math.floor(tb.min.z / cell), z1 = Math.floor(tb.max.z / cell);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 4096) continue;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = x + ',' + y + ',' + z; let l = H.get(k); if (!l) H.set(k, l = []); l.push(t); } } }
  if (!tris.length) return toast('No visible model near the point cloud');
  const T = new THREE.Triangle(), q = new THREE.Vector3(), cp = new THREE.Vector3(), col = c.obj.geometry.attributes.color, n = c.n, step = Math.max(1, Math.ceil(n / 400000));
  let within = 0, near = 0, out = 0, done = 0; const rgb = [[0.13, 0.77, 0.37], [0.96, 0.62, 0.04], [0.94, 0.27, 0.27]];
  for (let i = 0; i < n; i += step) { q.fromBufferAttribute(pos, i).applyMatrix4(Mw); const cx = Math.floor(q.x / cell), cy = Math.floor(q.y / cell), cz = Math.floor(q.z / cell); let best = Infinity;
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) { const l = H.get(x + ',' + y + ',' + z); if (!l) continue;
      for (const t of l) { T.a.fromArray(tris, t); T.b.fromArray(tris, t + 3); T.c.fromArray(tris, t + 6); T.closestPointToPoint(q, cp); const dd = cp.distanceToSquared(q); if (dd < best) best = dd; } }
    const dist = Math.sqrt(best), band = dist <= tol ? 0 : dist <= tol * 3 ? 1 : 2; if (band === 0) within++; else if (band === 1) near++; else out++; done++;
    for (let j = i; j < Math.min(n, i + step); j++) col.setXYZ(j, ...rgb[band]); }
  col.needsUpdate = true; R3.ov.dev = {within, near, out, done, tol}; redraw(); r3Rerender('ovl');
}
function ovlHtml() {
  const o = R3.ov, c = o.cloud, P = o.pairs.length;
  let h = '<h3>Site photo</h3><p class="mute" style="margin:0 0 6px">Lay a site photo over the model to compare what was built with the design. Pick 6 or more matching points (photo, then model) and the camera lines up with the photo.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">' + (o.img ? 'Change photo' : 'Load photo') + '<input id="r3ovf" type="file" accept="image/*" hidden></label>' + (o.img ? '<span class="mute">' + esc(o.name) + '</span><button class="ic" data-r3ov="drop">Remove</button>' : '') + '</div>';
  if (o.img) h += '<div class="r3row"><label class="mute">See-through <input id="r3ovop" type="range" min="0" max="1" step="0.05" value="' + o.op + '" style="width:120px;flex:none"></label></div>' +
    '<div class="r3row"><button data-r3ov="pick" class="' + (o.wait ? 'on' : '') + '">' + (o.wait === 'model' ? 'Click the point on the model…' : o.wait === 'photo' ? 'Click a point on the photo…' : 'Pick point pairs') + '</button>' + (o.wait ? '<button data-r3ov="stop">Done picking</button>' : '') + '<button data-r3ov="undo"' + (P ? '' : ' disabled') + '>Undo point</button><button data-r3ov="solve" class="on"' + (P >= 6 ? '' : ' disabled') + '>Match camera (' + P + '/6)</button></div>' +
    (o.fit ? '<p class="' + (o.fit.rms < 8 && !o.fit.behind ? 'r3good' : 'r3warn') + '">Average error ' + o.fit.rms.toFixed(1) + ' px, worst ' + o.fit.worst.toFixed(1) + ' px' + (o.fit.behind ? '; ' + o.fit.behind + ' point(s) came out behind the camera, so check the pairs' : '') + '. The camera is now perspective; orbiting will move it off the photo.</p>' : '');
  h += '<h3>Point cloud</h3><p class="mute" style="margin:0 0 6px">PLY, LAS (not LAZ), XYZ, PTS or TXT. Up to ' + (R3MAXPTS / 1e6) + ' million points are shown; bigger files are thinned evenly. Stays on this device.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">' + (c ? 'Change point cloud' : 'Load point cloud') + '<input id="r3ovc" type="file" accept=".ply,.las,.laz,.xyz,.pts,.txt,.csv" hidden></label>' + (c ? '<span class="mute">' + esc(c.name) + ' · ' + c.n.toLocaleString() + (c.total > c.n ? ' of ' + c.total.toLocaleString() : '') + ' points</span><button class="ic" data-r3ov="cdrop">Remove</button>' : '') + '</div>';
  if (c) h += '<div class="r3row"><label class="mute">Coordinates <select id="r3ovcs" style="width:auto"><option value="proj"' + (o.csys === 'proj' ? ' selected' : '') + '>Same as the model</option><option value="map"' + (o.csys === 'map' ? ' selected' : '') + '>Survey (map) coordinates</option></select></label><label class="mute">Units <select id="r3ovu" style="width:auto">' + [[1, 'm'], [0.001, 'mm'], [0.01, 'cm'], [0.3048, 'ft']].map(([v, l]) => '<option value="' + v + '"' + (+o.unit === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label><label class="mute">Point size <input id="r3ovsz" type="range" min="1" max="8" value="' + o.size + '" style="width:80px;flex:none"></label></div>' +
    '<div class="r3row"><button data-r3ov="onto" title="A rough move by extents, for when the cloud is in its own coordinates">Move onto model</button>' + (c.nudge ? '<button data-r3ov="unnudge">Undo move</button>' : '') + '<button data-r3ov="fit">Zoom to cloud</button></div>' +
    '<div class="r3row"><label class="mute">Tolerance (m) <input id="r3ovtol" type="number" step="0.005" min="0.001" value="' + o.tol + '" style="width:80px;flex:none"></label><button data-r3ov="dev" class="on">Check deviation</button>' + (o.dev ? '<button data-r3ov="orig">Original colours</button>' : '') + '</div>' +
    (o.dev ? '<p>' + (100 * o.dev.within / o.dev.done).toFixed(1) + '% of points within ' + fmtLen(o.dev.tol) + ' of the model <span class="mute">(green); ' + (100 * o.dev.near / o.dev.done).toFixed(1) + '% within 3× (orange); ' + (100 * o.dev.out / o.dev.done).toFixed(1) + '% further (red). ' + o.dev.done.toLocaleString() + ' points measured.</span></p>' : '');
  return h;
}
$('p-more').addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'r3ovf' && t.files?.[0]) { try { await r3OvLoadPhoto(t.files[0]); } catch (err) { toast('Could not open the photo: ' + err.message); } t.value = ''; r3Rerender('ovl'); }
  else if (t.id === 'r3ovc' && t.files?.[0]) { toast('Reading the point cloud…'); try { await r3CloudLoad(t.files[0]); toast(R3.ov.cloud.n.toLocaleString() + ' points loaded'); } catch (err) { toast('Could not read the point cloud: ' + err.message); } t.value = ''; r3Rerender('ovl'); }
  else if (t.id === 'r3ovcs') { R3.ov.csys = t.value; if (t.value === 'map' && !r3MapConv(active || r3VL()[0])) toast('This model has no survey point (IfcMapConversion), so survey coordinates cannot be used'); r3CloudPlace(); }
  else if (t.id === 'r3ovu') { R3.ov.unit = +t.value; r3CloudPlace(); }
  else if (t.id === 'r3ovtol') R3.ov.tol = +t.value || 0.03;
});
$('p-more').addEventListener('input', e => { const t = e.target; if (t.id === 'r3ovop') { R3.ov.op = +t.value; r3OvDraw(); } else if (t.id === 'r3ovsz' && R3.ov.cloud) { R3.ov.size = +t.value; R3.ov.cloud.obj.material.size = R3.ov.size; redraw(); } });
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('[data-r3ov]'); if (!t) return; const a = t.dataset.r3ov, o = R3.ov;
  if (a === 'drop') { if (o.url) URL.revokeObjectURL(o.url); r3OvEl.querySelector('img').removeAttribute('src'); Object.assign(o, {img:null, url:'', name:'', pairs:[], wait:null, pend:null, fit:null}); r3OvDraw(); }
  else if (a === 'pick') { o.wait = 'photo'; setMeasure?.(null); r3OvDraw(); toast('Click a point on the photo'); }
  else if (a === 'stop') { o.wait = null; o.pend = null; r3OvDraw(); }
  else if (a === 'undo') { if (o.pend) o.pend = null; else o.pairs.pop(); if (o.wait === 'model') o.wait = 'photo'; r3OvDraw(); }
  else if (a === 'solve') { o.wait = null; o.pend = null; r3OvSolve(); r3OvDraw(); }
  else if (a === 'cdrop') r3CloudDrop();
  else if (a === 'onto') r3CloudOntoModel();
  else if (a === 'unnudge' && o.cloud) { o.cloud.nudge = null; r3CloudPlace(); }
  else if (a === 'fit' && o.cloud) fitBox(new THREE.Box3().setFromBufferAttribute(o.cloud.obj.geometry.attributes.position).applyMatrix4(o.cloud.obj.matrixWorld));
  else if (a === 'dev') { toast('Measuring…'); setTimeout(() => { try { r3CloudDeviation(); } catch (err) { toast('Could not measure: ' + err.message); } }, 30); return; }
  else if (a === 'orig' && o.cloud) { o.cloud.obj.geometry.attributes.color.array.set(o.cloud.orig); o.cloud.obj.geometry.attributes.color.needsUpdate = true; o.dev = null; redraw(); }
  r3Rerender('ovl');
});

/* ---------- share: what this person can do, and how view-only / comment-only sharing works ---------- */
R3.me = {role:'unknown', owner:false, edit:true, write:true};
(async () => { try { const u = await use('user'); if (!u) return; const call = async f => { try { return typeof u[f] === 'function' ? await u[f]() : u[f]; } catch { return null; } };
  const owner = await call('isOwner'), edit = await call('canEdit'); let write = null; try { write = typeof u.can === 'function' ? await u.can('data.write') : null; } catch {}
  R3.me = {owner:owner === true, edit:edit !== false, write:write !== false, role:owner ? 'owner' : edit === false ? 'viewer' : 'editor', known:owner != null || edit != null};
  if (!R3.me.edit) { const b = document.createElement('div'); b.className = 'r3box'; b.id = 'r3ro'; b.innerHTML = '<b>View only.</b> <span class="mute">You can look, measure and search' + (R3.me.write ? ' and add comments' : '') + '. Other changes are not saved.</span><button class="ic" data-r3rox>✕</button>'; b.addEventListener('click', ev => { if (ev.target.closest('[data-r3rox]')) b.remove(); }); r3Stage().appendChild(b); }
  r3Rerender('share'); } catch (err) { console.warn('user', err); } })();
function shareHtml() {
  const m = R3.me, you = !m.known ? 'I could not tell what access you have here.' : m.owner ? 'You own this library.' : m.edit ? 'You can edit this library.' : 'You have view-only access' + (m.write ? ', and you can add comments.' : '.');
  return '<h3>Share with your team</h3><p>' + esc(you) + '</p>' +
    '<p>Sharing is done from Claude’s own Share button on this page (top right, outside the app). Pick each person’s access there:</p>' +
    '<table class="kv r3t2"><tr><th>Access in Share</th><th>What they can do here</th></tr><tr><td>Viewer</td><td>Open models, views and sheets, measure, search and export. Nothing they do is saved to the library.</td></tr><tr><td>Contributor</td><td>Everything a viewer can, plus add and reply to comments. Models, views, sets, sheets, rates and settings stay read-only for them.</td></tr><tr><td>Editor</td><td>Everything, including adding versions and changing views.</td></tr></table>' +
    '<p class="mute">The library enforces these limits itself, so a viewer or contributor cannot change models or settings even by mistake. The app cannot invite people or make links for you; that stays in Claude’s Share menu.</p>' +
    (sel.size || currentView ? '<div class="r3row">' + (currentView ? '<button data-r3sh="view">Copy link to this viewpoint</button>' : '') + (sel.size ? '<button data-r3sh="sel">Copy link to the selection</button>' : '') + '</div><p class="mute">A link only opens for people the library is shared with.</p>' : '');
}
$('p-more').addEventListener('click', e => { const t = e.target.closest('[data-r3sh]'); if (!t) return; if (t.dataset.r3sh === 'sel') selectionLink(); else if (currentView) { const u = location.href.split('#')[0] + '#' + currentView.id; navigator.clipboard?.writeText(u).then(() => toast('Link copied'), () => toast(u)); } });

/* ---------- COBie 2.4 spreadsheet from the visible models ---------- */
R3.cobie = r3Get('cobie', {email:'', company:'', all:false});
const R3COBIE_COMP = /^Ifc(Door|Window|Furniture|FurnishingElement|SystemFurnitureElement|Flow|Energy|Air|Sanitary|Light|Lamp|Valve|Pump|Fan|Boiler|Chiller|Coil|Compressor|Condenser|CoolingTower|Damper|Electric|Alarm|Sensor|Actuator|Controller|Unitary|Tank|Transformer|Motor|Outlet|Switching|Protective|Fire|Medical|Communications|Audio|Distribution|Space ?Heater|Burner|Humidifier|Evaporat|HeatExchanger|Filter|Interceptor|StackTerminal|WasteTerminal|BuildingElementProxy|Transport)/i;
function r3Cobie() {
  const by = R3.cobie.email.trim(), on = nowISO().slice(0, 19), vs = r3VL().filter(L => L.visible); if (!vs.length) throw new Error('open a model first');
  const ext = 'IFC Library', sheets = {Contact:[['Email', 'CreatedBy', 'CreatedOn', 'Category', 'Company', 'Phone', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'Department', 'OrganizationCode', 'GivenName', 'FamilyName', 'Street', 'PostalBox', 'Town', 'StateRegion', 'PostalCode', 'Country']],
    Facility:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'ProjectName', 'SiteName', 'LinearUnits', 'AreaUnits', 'VolumeUnits', 'CurrencyUnit', 'AreaMeasurement', 'ExternalSystem', 'ExternalProjectObject', 'ExternalProjectIdentifier', 'ExternalSiteObject', 'ExternalSiteIdentifier', 'ExternalFacilityObject', 'ExternalFacilityIdentifier', 'Description', 'ProjectDescription', 'SiteDescription', 'Phase']],
    Floor:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'Description', 'Elevation', 'Height']],
    Space:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'FloorName', 'Description', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'RoomTag', 'UsableHeight', 'GrossArea', 'NetArea']],
    Zone:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'SpaceNames', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'Description']],
    Type:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'Description', 'AssetType', 'Manufacturer', 'ModelNumber', 'WarrantyGuarantorParts', 'WarrantyDurationParts', 'WarrantyGuarantorLabor', 'WarrantyDurationLabor', 'WarrantyDurationUnit', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'ReplacementCost', 'ExpectedLife', 'DurationUnit', 'NominalLength', 'NominalWidth', 'NominalHeight', 'ModelReference', 'Shape', 'Size', 'Color', 'Finish', 'Grade', 'Material', 'Constituents', 'Features', 'AccessibilityPerformance', 'CodePerformance', 'SustainabilityPerformance']],
    Component:[['Name', 'CreatedBy', 'CreatedOn', 'TypeName', 'Space', 'Description', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'SerialNumber', 'InstallationDate', 'WarrantyStartDate', 'TagNumber', 'BarCode', 'AssetIdentifier']],
    System:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'ComponentNames', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'Description']],
    Attribute:[['Name', 'CreatedBy', 'CreatedOn', 'Category', 'SheetName', 'RowName', 'Value', 'Unit', 'ExtSystem', 'ExtObject', 'ExtIdentifier', 'Description', 'AllowedValues']]};
  if (by) sheets.Contact.push([by, by, on, 'Author', R3.cobie.company || 'n/a', 'n/a', ext, 'IfcPersonAndOrganization', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', 'n/a']);
  const who = by || 'n/a', na = v => v === '' || v == null ? 'n/a' : v, pv = (e, ...ns) => { for (const k in e.props) { const p = k.slice(k.indexOf('.') + 1).toLowerCase(); if (ns.includes(p) && e.props[k] !== '') return e.props[k]; } return 'n/a'; };
  const types = new Map(), spaceNames = new Set(); let attrs = 0;
  for (const L of vs) { buildIndex(L); const mid = L.modelID, sc = ifcLenScale(mid), cls = t => { try { return prettyClass(ifc.GetNameFromTypeCode(ifc.GetLineType(mid, t))); } catch { return ''; } };
    const nm = (o, id) => String(val(o?.Name) || val(o?.LongName) || cls(id) + ' ' + id);
    if (L === vs[0]) for (const id of lidsOf(mid, WebIFC.IFCBUILDING)) { const b = gl(mid, id), pj = gl(mid, lidsOf(mid, WebIFC.IFCPROJECT)[0]), st = gl(mid, lidsOf(mid, WebIFC.IFCSITE)[0]);
      sheets.Facility.push([nm(b, id), who, on, 'n/a', na(val(pj?.Name) || projOf()), na(val(st?.Name)), 'meters', 'square meters', 'cubic meters', 'n/a', 'n/a', ext, 'IfcProject', na(val(pj?.GlobalId)), 'IfcSite', na(val(st?.GlobalId)), 'IfcBuilding', na(val(b?.GlobalId)), na(val(b?.Description)), na(val(pj?.Description)), na(val(st?.Description)), na(val(pj?.Phase))]); break; }
    for (const id of lidsOf(mid, WebIFC.IFCBUILDINGSTOREY)) { const s = gl(mid, id); sheets.Floor.push([nm(s, id), who, on, 'Floor', ext, 'IfcBuildingStorey', na(val(s?.GlobalId)), na(val(s?.Description)), val(s?.Elevation) !== '' ? +(+val(s.Elevation) * sc).toFixed(4) : 'n/a', 'n/a']); }
    for (const id of lidsOf(mid, WebIFC.IFCSPACE)) { const s = gl(mid, id), e = L.idx.get(id) || {props:{}}; spaceNames.add(nm(s, id));
      sheets.Space.push([nm(s, id), who, on, na(pv(e, 'category', 'occupancytype')), na(e.Storey), na(val(s?.LongName) || val(s?.Description)), ext, 'IfcSpace', na(val(s?.GlobalId)), 'n/a', 'n/a', na(pv(e, 'grossfloorarea', 'grossarea')), na(pv(e, 'netfloorarea', 'netarea'))]); }
    for (const id of lidsOf(mid, WebIFC.IFCZONE)) { const z = gl(mid, id), rel = lidsOf(mid, WebIFC.IFCRELASSIGNSTOGROUP).map(r => gl(mid, r)).find(r => vv(r?.RelatingGroup) === id); const sp = [].concat(rel?.RelatedObjects || []).map(o => nm(gl(mid, vv(o)), vv(o)));
      sheets.Zone.push([nm(z, id), who, on, na(val(z?.ObjectType)), sp.join(',') || 'n/a', ext, 'IfcZone', na(val(z?.GlobalId)), na(val(z?.Description))]); }
    for (const t of [WebIFC.IFCSYSTEM, WebIFC.IFCDISTRIBUTIONSYSTEM].filter(Boolean)) for (const id of lidsOf(mid, t)) { const z = gl(mid, id), rel = lidsOf(mid, WebIFC.IFCRELASSIGNSTOGROUP).map(r => gl(mid, r)).find(r => vv(r?.RelatingGroup) === id); const cs = [].concat(rel?.RelatedObjects || []).slice(0, 400).map(o => nm(gl(mid, vv(o)), vv(o)));
      sheets.System.push([nm(z, id), who, on, na(val(z?.ObjectType) || val(z?.PredefinedType)), cs.join(',') || 'n/a', ext, cls(id) || 'IfcSystem', na(val(z?.GlobalId)), na(val(z?.Description))]); }
    for (const [id, e] of L.idx) { if (!L.meshes.get(id)?.visible || !(R3.cobie.all || R3COBIE_COMP.test(e.Class))) continue; const tn = e.Type || e.ObjectType || e.Class;
      if (!types.has(tn)) { const tl = e.typeId != null ? gl(mid, e.typeId) : null; types.set(tn, [tn, who, on, e.Class.replace(/^Ifc/, ''), na(val(tl?.Description)), 'Fixed', na(pv(e, 'manufacturer')), na(pv(e, 'modelnumber', 'model', 'modellabel')), 'n/a', 'n/a', 'n/a', 'n/a', 'year', ext, tl ? cls(e.typeId) : 'n/a', na(val(tl?.GlobalId)), 'n/a', 'n/a', 'year', 'n/a', 'n/a', 'n/a', na(pv(e, 'modelreference')), 'n/a', 'n/a', 'n/a', 'n/a', 'n/a', na(e.Material), 'n/a', 'n/a', 'n/a', 'n/a', 'n/a']); }
      const rn = (e.Name || tn) + (e.Tag ? ' ' + e.Tag : '');
      sheets.Component.push([rn, who, on, tn, spaceNames.has(e.Storey) ? e.Storey : 'n/a', na(e.Description), ext, e.Class, na(e.GlobalId), na(pv(e, 'serialnumber')), 'n/a', 'n/a', na(e.Tag), na(pv(e, 'barcode')), na(pv(e, 'assetidentifier'))]);
      for (const k in e.props) { if (attrs >= 60000) break; const v = e.props[k]; if (v === '' || v == null) continue; sheets.Attribute.push([k.slice(k.indexOf('.') + 1), who, on, 'Submitted', 'Component', rn, String(v), 'n/a', ext, k.slice(0, k.indexOf('.')), 'n/a', 'n/a', 'n/a']); attrs++; } }
  }
  sheets.Type.push(...types.values());
  return {bytes:makeXlsx(Object.entries(sheets).map(([name, rows]) => ({name, rows})), window.fflate.zipSync), counts:Object.fromEntries(Object.entries(sheets).map(([k, r]) => [k, r.length - 1])), attrs};
}
{ const f = exportHtml; exportHtml = function () {
  return f() + '<h3>COBie spreadsheet</h3><p class="mute" style="margin:0 0 6px">COBie 2.4 (Excel) from the visible models: facility, floors, spaces, zones, systems, types, components and their attributes. Fields the model does not hold are written as n/a.</p>' +
    '<div class="r3row"><input id="r3cbe" type="email" placeholder="Your email (for CreatedBy)" value="' + esc(R3.cobie.email) + '" style="flex:1 1 160px"><input id="r3cbc" placeholder="Company" value="' + esc(R3.cobie.company) + '" style="flex:1 1 120px"></div>' +
    '<label class="chk"><input type="checkbox" id="r3cba"' + (R3.cobie.all ? ' checked' : '') + '> Every element as a component (not just doors, windows, furniture and equipment)</label><div class="row"><button id="r3cbgo" class="on">Export COBie</button></div>';
}; }
$('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'r3cbe') R3.cobie.email = t.value.trim(); else if (t.id === 'r3cbc') R3.cobie.company = t.value.trim(); else if (t.id === 'r3cba') R3.cobie.all = t.checked; else return; r3Put('cobie', R3.cobie); });
$('p-more').addEventListener('click', e => { if (e.target.id !== 'r3cbgo') return; if (!R3.cobie.email) { toast('Add your email first (COBie needs a CreatedBy contact)'); $('r3cbe')?.focus(); return; }
  try { const r = r3Cobie(); saveFile(fnSafe(projOf() + '_COBie') + '_' + today() + '.xlsx', new Blob([r.bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').then(ok => ok && toast('COBie saved: ' + r.counts.Component + ' components, ' + r.counts.Type + ' types, ' + r.counts.Space + ' spaces')); }
  catch (err) { toast('Could not build COBie: ' + err.message); } });

/* ---------- PDF: lines with Arabic (or other text Helvetica cannot draw) become small pictures, so they no longer print as “?” ---------- */
let r3PdfCv = null;
function r3PdfLine(s, size, bold, grey, W) { // → {bytes, w, h} JPEG of one line, 3 px per point
  const k = 3, c = r3PdfCv || (r3PdfCv = document.createElement('canvas')), x = c.getContext('2d'), font = (bold ? '700 ' : '400 ') + size * k + 'px "Segoe UI", Tahoma, "Noto Naskh Arabic", "Noto Sans Arabic", Arial, sans-serif';
  x.font = font; const rtl = r3IsRtl(s), tw = Math.min(W * k, Math.ceil(x.measureText(s).width) + 4), w = rtl ? W * k : tw, h = Math.ceil(size * 1.45 * k);
  c.width = Math.max(4, w); c.height = h; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, h); x.font = font; x.fillStyle = grey ? '#6b6b6b' : '#000'; x.textBaseline = 'alphabetic'; x.direction = rtl ? 'rtl' : 'ltr'; x.textAlign = rtl ? 'right' : 'left';
  x.fillText(s, rtl ? c.width - 2 : 2, Math.round(size * 1.1 * k));
  const b64 = c.toDataURL('image/jpeg', 0.9).split(',')[1], bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return {bytes, w:c.width, h:c.height, pw:c.width / k, ph:h / k};
}
function r3WrapCanvas(s, size, width, bold) {
  const c = r3PdfCv || (r3PdfCv = document.createElement('canvas')), x = c.getContext('2d'); x.font = (bold ? '700 ' : '400 ') + size + 'px "Segoe UI", Tahoma, "Noto Naskh Arabic", Arial, sans-serif';
  const out = []; for (const para of String(s || '').split('\n')) { let line = ''; for (const w of para.split(/ +/)) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > width && line) { out.push(line); line = w; } else line = t; } out.push(line); } return out;
}
pdfLayout = function () {
  const M = 40, W = 595 - 2 * M, pages = [], imgs = []; let pg = null, y = 0;
  const newPage = () => { pg = {ops:[], imgs:[]}; pages.push(pg); y = 842 - M; };
  const need = h => { if (!pg || y - h < M) newPage(); };
  const text = (s, size = 10, {bold = false, grey = false, indent = 0, gap = 2} = {}) => {
    for (const para of String(s ?? '').split('\n')) {
      if (!r3NeedsRaster(para, winCode)) { for (const l of wrapText(para, size, W - indent, bold)) { need(size + gap); y -= size + gap; pg.ops.push((grey ? '0.42 g ' : '0 g ') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + (M + indent).toFixed(1) + ' ' + y.toFixed(1) + ' Td ' + pdfStr(l) + ' Tj ET'); } continue; }
      for (const l of r3WrapCanvas(para, size, W - indent, bold)) { const im = r3PdfLine(l, size, bold, grey, W - indent), lh = Math.max(size + gap, im.ph * 0.8); need(lh); y -= lh;
        const id = imgs.push({bytes:im.bytes, w:im.w, h:im.h}) - 1; pg.imgs.push(id); const x0 = M + indent, yb = y - (im.ph - size * 1.1);
        pg.ops.push('q ' + im.pw.toFixed(2) + ' 0 0 ' + im.ph.toFixed(2) + ' ' + x0.toFixed(1) + ' ' + yb.toFixed(1) + ' cm /Im' + id + ' Do Q'); }
    }
  };
  const space = h => { y -= h; if (pg && y < M) newPage(); };
  const rule = () => { need(8); y -= 6; pg.ops.push('0.85 G 0.6 w ' + M + ' ' + y.toFixed(1) + ' m ' + (M + W) + ' ' + y.toFixed(1) + ' l S'); y -= 4; };
  const image = (im, maxH = 300) => { const k = Math.min(W / im.w, maxH / im.h, 1), w = im.w * k, h = im.h * k; need(h + 6); y -= h + 4; const id = imgs.push(im) - 1; pg.imgs.push(id); pg.ops.push('q ' + w.toFixed(1) + ' 0 0 ' + h.toFixed(1) + ' ' + M + ' ' + y.toFixed(1) + ' cm /Im' + id + ' Do Q'); y -= 2; };
  newPage(); return {text, space, rule, image, done:() => makePdf(pages, imgs)};
};


/* ---------- clearer properties (single item): grouped, friendly names, units, type values merged in, empty and repeated rows hidden, pins, copy ----------
   Values are always this element's own; nothing is combined across elements. */
R3.pv = {mode:r3Get('propmode', 'clear'), empty:false};
const r3IfsCur = () => r3DbDoc('ifcsettings') || r3Get('ifs.' + r3Proj(), null) || {fav:[], cols:[], useCols:false, maps:[]};
let r3IfsT = 0;
function r3IfsSave(c, now) { c = {...c, updatedAt:nowISO()}; R3.db.ifcsettings.set(r3Proj(), c); r3Put('ifs.' + r3Proj(), c); clearTimeout(r3IfsT); r3IfsT = setTimeout(() => r3DbSave('ifcsettings', 'ifs', c), now ? 0 : 700); }
function r3ValText(q, U) { // a property or quantity → [text, unit kind]
  const nv = q.NominalValue, lab = String(nv?.label || nv?.constructor?.name || '').toUpperCase();
  const one = (v, kind) => { const n = +v; if (v === '' || v == null || !isFinite(n)) return [String(v ?? ''), '']; return kind === 'len' ? [r3L(n * U.LENGTHUNIT), kind] : kind === 'area' ? [r3A(n * U.AREAUNIT), kind] : kind === 'vol' ? [r3V(n * U.VOLUMEUNIT), kind] : kind === 'wt' ? [r3W(n * U.MASSUNIT), kind] : [String(+n.toFixed(6)), '']; };
  if (q.LengthValue != null) return one(val(q.LengthValue), 'len'); if (q.AreaValue != null) return one(val(q.AreaValue), 'area'); if (q.VolumeValue != null) return one(val(q.VolumeValue), 'vol'); if (q.WeightValue != null) return one(val(q.WeightValue), 'wt'); if (q.CountValue != null) return one(val(q.CountValue), '');
  if (nv) { const v = val(nv); if (/BOOLEAN|LOGICAL/.test(lab) || typeof v === 'boolean') { const b = r3Bool(v); if (b != null) return [b ? 'Yes' : 'No', '']; }
    if (/POSITIVELENGTH|LENGTHMEASURE|NONNEGATIVELENGTH/.test(lab)) return one(v, 'len'); if (/AREAMEASURE/.test(lab)) return one(v, 'area'); if (/VOLUMEMEASURE/.test(lab)) return one(v, 'vol'); if (/MASSMEASURE/.test(lab)) return one(v, 'wt'); }
  const t = propText(q); return [typeof t === 'number' ? String(+t.toFixed(6)) : String(t ?? ''), ''];
}
function r3PsetRows(s, src, U, out, pre = '') {
  const ps = val(s.Name) || 'Properties', isQ = !!s.Quantities;
  const walk = (items, p) => { for (const q of [].concat(items || [])) { if (!q || typeof q !== 'object') continue; const n = p + val(q.Name), kids = q.HasProperties || q.HasQuantities; if (kids) { walk(kids, n + ' › '); continue; }
    const [v] = r3ValText(q, U); out.push({pset:ps, g:isQ ? 'Quantities' : ps, label:r3Friendly(n.replace(/ › /g, ' ')), raw:n, f:ps + '.' + n, v, src}); } };
  walk(s.HasProperties || s.Quantities, pre);
}
const r3GroupRank = g => g === 'Pinned' ? 0 : g === 'Element' ? 1 : g === 'Identity' ? 2 : /^(Pset_|Qto_|COBie)/.test(g) ? 4 : g === 'Quantities' ? 5 : g === 'Material' ? 6 : g === 'Classification' ? 7 : 3;
async function r3ClearProps(L, id) {
  const line = lineOf(L, id), e = buildIndex(L).get(id) || {props:{}}, U = r3UnitSet(L), rows = [], key = keyOf(L, id), cfg = r3IfsCur(), fav = new Set(cfg.fav || []);
  const A = (g, label, v, f) => { if (v !== '' && v != null) rows.push({g, label, v:String(v), f:f || null, src:'inst'}); };
  A('Element', 'Name', val(line.Name), 'Name'); A('Element', 'Category', r3Friendly(String(e.Class || ifcClass(L, id)).replace(/^Ifc/, '')), 'Class'); A('Element', 'Type', e.Type, 'Type'); A('Element', 'Level', e.Storey, 'Storey');
  A('Element', 'Material', e.Material, 'Material'); A('Element', 'Model', labelOf(L) + (L.role === 'base' ? ' (removed in V' + compare?.head.n + ')' : ''), L.role === 'view' ? 'Model' : null);
  if (compare && L === compare.head) A('Element', 'Compare', compare.add.has(key) ? 'Added in V' + L.n : compare.mod.has(key) ? 'Changed since V' + compare.base.n : 'Unchanged');
  A('Identity', 'Description', val(line.Description), 'Description'); A('Identity', 'Object type', val(line.ObjectType), 'ObjectType'); A('Identity', 'Tag', val(line.Tag), 'Tag'); A('Identity', 'Predefined type', val(line.PredefinedType), 'PredefinedType');
  A('Identity', 'IFC class', ifcClass(L, id), 'Class'); A('Identity', 'GlobalId', val(line.GlobalId), 'GlobalId'); A('Identity', 'Express ID', id);
  for (const [k, v] of attrRows(line, ['Name', 'GlobalId', 'Description', 'ObjectType', 'Tag', 'PredefinedType'])) A('Identity', r3Friendly(k.replace(/ /g, '')), v);
  const sets = await ifc.properties.getPropertySets(L.modelID, id, true); let types = []; try { types = await ifc.properties.getTypeProperties(L.modelID, id, true); } catch {}
  for (const s of sets) r3PsetRows(s, 'inst', U, rows);
  const have = new Set(rows.filter(r => r.f).map(r => r.f));
  for (const t of types) for (const s of (t.HasPropertySets || [])) { const tmp = []; r3PsetRows(s, 'type', U, tmp); for (const r of tmp) if (!have.has(r.f)) { rows.push(r); have.add(r.f); } }
  for (const [k, v] of matRows(L, id, e)) if (k !== 'Material') A('Material', k, v);
  const cref = [...new Set([...(L.clsRef?.get(id) || []), ...(e.typeId != null ? L.clsRef?.get(e.typeId) || [] : [])])]; cref.forEach((c, i) => A('Classification', i ? '' : 'Reference', c));
  for (const f of fav) { const v = fieldVal(e, f); if (v !== '' && v != null) rows.push({g:'Pinned', label:r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f), v:String(r3Bool(v) != null && typeof v !== 'number' ? (r3Bool(v) ? 'Yes' : 'No') : v), f, src:'inst', pset:f.includes('.') ? f.slice(0, f.indexOf('.')) : ''}); }
  const groups = new Map(); let hiddenN = 0;
  for (const r of rows) { const blank = r.v === '' || r.v === 'null' || r.v === 'undefined'; if (blank && !R3.pv.empty) { hiddenN++; continue; } const g = groups.get(r.g) || groups.set(r.g, []).get(r.g);
    if (r.g !== 'Pinned' && g.some(x => x.label.toLowerCase() === r.label.toLowerCase() && x.v === r.v)) { hiddenN++; continue; } g.push(r); }
  // the same value under the same name in two property sets shows once (Revit often writes it twice)
  const seen = new Map(); for (const [g, rs] of groups) if (g !== 'Pinned' && g !== 'Element' && g !== 'Identity') for (let i = rs.length - 1; i >= 0; i--) { const k2 = rs[i].label.toLowerCase() + '\u0000' + rs[i].v; if (seen.has(k2)) { rs.splice(i, 1); hiddenN++; } else seen.set(k2, g); }
  const row = r => '<tr><td title="' + esc(r.f || r.label) + '">' + esc(r.label) + (r.src === 'type' ? ' <span class="r3tag" title="Value comes from the element’s type">type</span>' : '') + '</td><td>' + esc(r.v) +
    '<span class="r3pa">' + (r.f ? '<button class="ic r3pin' + (fav.has(r.f) ? ' on' : '') + '" data-r3pin="' + esc(r.f) + '" title="' + (fav.has(r.f) ? 'Unpin' : 'Pin to the top for this project') + '">' + (fav.has(r.f) ? '★' : '☆') + '</button>' : '') + '<button class="ic" data-r3cp="' + esc(r.v) + '" title="Copy value">⧉</button>' + (r.f && r.v !== '' ? '<button class="sim" data-f="' + esc(r.f) + '" data-v="' + esc(fieldVal(e, r.f) ?? r.v) + '" title="Find items with the same value">≈</button>' : '') + '</span></td></tr>';
  let h = '<h3>' + esc(val(line.Name) || ifcClass(L, id)) + '</h3>' + selBtns();
  for (const [g, rs] of [...groups].sort((a, b) => r3GroupRank(a[0]) - r3GroupRank(b[0]) || a[0].localeCompare(b[0]))) { if (!rs.length) continue; const title = g === 'Pinned' ? '★ Pinned' : r3PsetTitle(g);
    h += '<h3 title="' + esc(g) + '">' + esc(title) + '</h3><table class="kv r3kv">' + rs.map(row).join('') + '</table>'; }
  h += '<p class="mute" style="margin-top:8px">' + (hiddenN ? hiddenN + ' empty or repeated value' + (hiddenN === 1 ? '' : 's') + ' hidden · ' : '') + '<a href="#" data-r3pe>' + (R3.pv.empty ? 'Hide empty values' : 'Show empty values') + '</a> · <a href="#" data-r3pm="ifc">Original IFC view</a></p>';
  return h;
}
{ const bx = document.querySelector('.propq'); if (bx) bx.insertAdjacentHTML('beforeend', '<select id="r3pmode" title="How properties are shown" style="width:auto;flex:none"><option value="clear"' + (R3.pv.mode === 'clear' ? ' selected' : '') + '>Clear</option><option value="ifc"' + (R3.pv.mode === 'ifc' ? ' selected' : '') + '>IFC</option></select>'); }
$('r3pmode')?.addEventListener('change', e => { R3.pv.mode = e.target.value; r3Put('propmode', R3.pv.mode); renderProps(); });
{ const f = renderProps; renderProps = async function () {
  if (R3.pv.mode !== 'clear' || sel.size !== 1 || composing || !views.length) return f();
  const {L, id} = parseKey([...sel][0]); if (!L) return f(); renderSelPanel(); zBadges();
  const p = $('p-props'), tok = ++propsToken; p.innerHTML = '<p class="mute">Loading properties…</p>';
  try { const h = await r3ClearProps(L, id); if (tok === propsToken) { p.innerHTML = h; propFilter(); } }
  catch (err) { console.warn('properties', err); if (tok === propsToken) { R3.pv.mode = 'ifc'; try { await f(); } finally { R3.pv.mode = r3Get('propmode', 'clear'); } } }
}; }
$('p-props').addEventListener('click', e => {
  const t = e.target.closest('[data-r3pin],[data-r3cp],[data-r3pe],[data-r3pm]'); if (!t) return; e.preventDefault(); e.stopPropagation();
  if (t.dataset.r3pin) { const c = r3IfsCur(), s = new Set(c.fav || []), f = t.dataset.r3pin; if (s.has(f)) s.delete(f); else s.add(f); r3IfsSave({...c, fav:[...s]}); renderProps(); r3Rerender('ifcset'); }
  else if (t.dataset.r3cp != null) navigator.clipboard?.writeText(t.dataset.r3cp).then(() => toast('Copied'), () => toast('Copy did not work here'));
  else if (t.dataset.r3pe != null) { R3.pv.empty = !R3.pv.empty; renderProps(); }
  else if (t.dataset.r3pm) { R3.pv.mode = 'ifc'; r3Put('propmode', 'ifc'); const s = $('r3pmode'); if (s) s.value = 'ifc'; renderProps(); }
}, true);

/* ---------- IFC settings per project: the parameters you care about (pins, CSV columns) and a Revit → IFC property set mapping ---------- */
R3.ifs = {q:'', show:60};
function r3GuessType(f) { let n = 0, b = 0, s = 0; for (const L of r3VL()) { if (!L.idx) continue; for (const e of L.idx.values()) { const v = fieldVal(e, f); if (v === '' || v == null) continue; if (typeof v === 'number' || (!isNaN(+v) && String(v).trim() !== '')) n++; else if (r3Bool(v) != null) b++; else s++; if (n + b + s > 40) break; } }
  return b > n && b > s ? 'Boolean' : n > s ? (/(length|width|height|depth|thickness|elevation|offset|perimeter|diameter|radius)$/i.test(f) ? 'Length' : /area$/i.test(f) ? 'Area' : /volume$/i.test(f) ? 'Volume' : /count|number$/i.test(f) ? 'Integer' : 'Real') : 'Text'; }
function ifcsetHtml() {
  const c = r3IfsCur(), fav = new Set(c.fav || []), cols = c.cols || [], q = R3.ifs.q.toLowerCase(), vs = r3VL(); vs.forEach(L => { if (!L.idx) buildIndex(L); });
  const all = fieldList(), list = all.filter(f => !q || f.toLowerCase().includes(q) || r3Friendly(f).toLowerCase().includes(q));
  let h = '<h3>IFC settings · ' + esc(projOf()) + '</h3><p class="mute" style="margin:0 0 6px">Choose the parameters this project cares about. Pinned ones show first in Properties; ticked ones become the CSV columns. The mapping below says which Revit parameter goes to which IFC property, ready for the exporter.</p>';
  h += '<h3>Parameters</h3><div class="r3row"><input id="r3ifq" type="search" placeholder="Search ' + all.length + ' parameters" value="' + esc(R3.ifs.q) + '" style="flex:1 1 200px"></div>' + (vs.length ? '' : '<p class="mute">Open a model of this project to list its parameters.</p>') +
    '<table class="kv r3t2"><tr><th>Parameter</th><th title="Pin in Properties">★</th><th title="CSV column">CSV</th></tr>' + list.slice(0, R3.ifs.show).map(f => '<tr><td title="' + esc(f) + '">' + esc(r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f)) + (f.includes('.') ? ' <span class="mute">' + esc(r3PsetTitle(f.slice(0, f.indexOf('.')))) + '</span>' : '') + '</td><td><button class="ic r3pin' + (fav.has(f) ? ' on' : '') + '" data-r3if="fav" data-f="' + esc(f) + '">' + (fav.has(f) ? '★' : '☆') + '</button></td><td><input type="checkbox" data-r3if="col" data-f="' + esc(f) + '"' + (cols.includes(f) ? ' checked' : '') + '></td></tr>').join('') + '</table>' +
    (list.length > R3.ifs.show ? '<button data-r3if="more">Show more (' + (list.length - R3.ifs.show) + ')</button>' : '');
  h += '<h3>CSV columns (' + cols.length + ')</h3>' + (cols.length ? '<table class="kv r3t2">' + cols.map((f, i) => '<tr><td title="' + esc(f) + '">' + esc(r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f)) + '</td><td style="white-space:nowrap"><button class="ic" data-r3if="up" data-i="' + i + '"' + (i ? '' : ' disabled') + '>↑</button><button class="ic" data-r3if="down" data-i="' + i + '"' + (i < cols.length - 1 ? '' : ' disabled') + '>↓</button><button class="ic" data-r3if="uncol" data-i="' + i + '">✕</button></td></tr>').join('') + '</table>' : '<p class="mute">Tick parameters above.</p>') +
    '<label class="chk"><input type="checkbox" id="r3ifuse"' + (c.useCols ? ' checked' : '') + (cols.length ? '' : ' disabled') + '> Use these columns in Export CSV (model, version, GlobalId, name and class come first)</label>';
  const maps = c.maps || [];
  h += '<h3>Revit → IFC property sets</h3><table class="kv r3t2"><tr><th>Revit parameter</th><th>Property set</th><th>IFC property</th><th>Type</th><th>IFC classes</th><th>On</th><th></th></tr>' + maps.map((m, i) => '<tr data-mi="' + i + '"><td><input data-m="revit" value="' + esc(m.revit || '') + '"></td><td><input data-m="pset" value="' + esc(m.pset || '') + '" placeholder="e.g. ACME_Common"></td><td><input data-m="prop" value="' + esc(m.prop || '') + '"></td><td><select data-m="type">' + R3RVT_TYPES.map(t => '<option' + ((m.type || 'Text') === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></td><td><input data-m="cls" value="' + esc(m.cls || '') + '" placeholder="IfcWall,IfcDoor (blank = all)"></td><td><select data-m="level"><option value="I"' + (m.level !== 'T' ? ' selected' : '') + '>Instance</option><option value="T"' + (m.level === 'T' ? ' selected' : '') + '>Type</option></select></td><td><button class="ic" data-r3if="mrm" data-i="' + i + '">✕</button></td></tr>').join('') + '</table>' +
    '<div class="r3row"><button data-r3if="madd">＋ Mapping</button><button data-r3if="mfill"' + (cols.length || fav.size ? '' : ' disabled') + ' title="Adds a row for each pinned or ticked parameter not mapped yet">Add rows from chosen parameters</button></div>' +
    '<div class="r3row"><button data-r3if="json" class="on">Download settings (JSON)</button><button data-r3if="txt"' + (maps.length ? '' : ' disabled') + '>Download Revit property set file (.txt)</button><label class="ic" style="cursor:pointer">Load settings<input id="r3ifload" type="file" accept=".json" hidden></label></div>' +
    '<p class="mute">The .txt file is the “user defined property sets” file that Revit’s IFC exporter reads. The JSON keeps everything for the export plug-in later.</p>';
  return h;
}
function r3IfsJson() { const c = r3IfsCur(), fav = new Set(c.fav || []), cols = c.cols || [], fs = [...new Set([...fav, ...cols])];
  return {format:'ifc-library-export-settings', version:1, project:projOf(), createdAt:nowISO(),
    parameters:fs.map(f => ({field:f, propertySet:f.includes('.') ? f.slice(0, f.indexOf('.')) : null, name:f.includes('.') ? f.slice(f.indexOf('.') + 1) : f, label:r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f), favourite:fav.has(f), csvColumn:cols.includes(f)})),
    csvColumns:cols, useCsvColumns:!!c.useCols,
    psetMapping:(c.maps || []).filter(m => m.pset && m.prop).map(m => ({revitParameter:m.revit || m.prop, propertySet:m.pset, property:m.prop, dataType:m.type || 'Text', ifcClasses:String(m.cls || '').split(/[,\s]+/).filter(Boolean), level:m.level === 'T' ? 'type' : 'instance'}))}; }
$('p-more').addEventListener('input', e => { if (e.target.id === 'r3ifq') { R3.ifs.q = e.target.value; R3.ifs.show = 60; const pos = e.target.selectionStart; r3Rerender('ifcset'); const q = $('r3ifq'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } } });
$('p-more').addEventListener('change', async e => {
  const t = e.target, c = r3IfsCur();
  if (t.dataset.r3if === 'col') { const cols = [...(c.cols || [])], f = t.dataset.f; if (t.checked && !cols.includes(f)) cols.push(f); else if (!t.checked) cols.splice(cols.indexOf(f), 1); r3IfsSave({...c, cols}); r3Rerender('ifcset'); }
  else if (t.id === 'r3ifuse') r3IfsSave({...c, useCols:t.checked});
  else if (t.closest('[data-mi]') && t.dataset.m) { const maps = (c.maps || []).map(m => ({...m})), m = maps[+t.closest('[data-mi]').dataset.mi]; if (m) { m[t.dataset.m] = t.value.trim(); r3IfsSave({...c, maps}); } }
  else if (t.id === 'r3ifload' && t.files?.[0]) { try { const j = JSON.parse(await t.files[0].text()); if (j.format !== 'ifc-library-export-settings') throw new Error('not an IFC Library settings file');
      r3IfsSave({fav:(j.parameters || []).filter(p => p.favourite).map(p => p.field), cols:j.csvColumns || [], useCols:!!j.useCsvColumns, maps:(j.psetMapping || []).map(m => ({revit:m.revitParameter, pset:m.propertySet, prop:m.property, type:m.dataType, cls:(m.ifcClasses || []).join(','), level:m.level === 'type' ? 'T' : 'I'}))}, true);
      toast('Settings loaded into ' + projOf()); r3Rerender('ifcset'); renderProps(); } catch (err) { toast('Could not load: ' + err.message); } t.value = ''; }
});
$('p-more').addEventListener('click', e => {
  const t = e.target.closest('[data-r3if]'); if (!t || t.type === 'checkbox') return; const a = t.dataset.r3if, c = r3IfsCur();
  if (a === 'fav') { const s = new Set(c.fav || []), f = t.dataset.f; if (s.has(f)) s.delete(f); else s.add(f); r3IfsSave({...c, fav:[...s]}); renderProps(); }
  else if (a === 'more') R3.ifs.show += 200;
  else if (a === 'up' || a === 'down' || a === 'uncol') { const cols = [...(c.cols || [])], i = +t.dataset.i; if (a === 'uncol') cols.splice(i, 1); else { const j = a === 'up' ? i - 1 : i + 1; [cols[i], cols[j]] = [cols[j], cols[i]]; } r3IfsSave({...c, cols}); }
  else if (a === 'madd') r3IfsSave({...c, maps:[...(c.maps || []), {revit:'', pset:'', prop:'', type:'Text', cls:'', level:'I'}]});
  else if (a === 'mrm') { const maps = [...(c.maps || [])]; maps.splice(+t.dataset.i, 1); r3IfsSave({...c, maps}); }
  else if (a === 'mfill') { const have = new Set((c.maps || []).map(m => m.revit + '|' + m.prop)), add = [];
    for (const f of [...new Set([...(c.fav || []), ...(c.cols || [])])]) { if (!f.includes('.')) continue; const ps = f.slice(0, f.indexOf('.')), pr = f.slice(f.indexOf('.') + 1); if (have.has(pr + '|' + pr)) continue; add.push({revit:pr, pset:/^(Pset_|Qto_)/.test(ps) ? ps : projOf().replace(/[^A-Za-z0-9]+/g, '').slice(0, 12) + '_' + ps.replace(/[^A-Za-z0-9]+/g, ''), prop:pr, type:r3GuessType(f), cls:'', level:'I'}); }
    r3IfsSave({...c, maps:[...(c.maps || []), ...add]}); toast(add.length + ' mapping row(s) added; check the names'); }
  else if (a === 'json') { saveFile(fnSafe(projOf() + '_ifc-settings') + '.json', new Blob([JSON.stringify(r3IfsJson(), null, 2)], {type:'application/json'}), 'application/json').then(ok => ok && toast('Settings saved')); return; }
  else if (a === 'txt') { saveFile(fnSafe(projOf() + '_ifc-property-sets') + '.txt', new Blob([revitPsetTxt(c.maps || [])], {type:'text/plain'}), 'text/plain').then(ok => ok && toast('Revit file saved')); return; }
  r3Rerender('ifcset');
});
{ const f = exportCsv; exportCsv = function () {
  const c = r3IfsCur(); if (!c.useCols || !(c.cols || []).length) return f();
  const keys = scopeKeys(exp.scope); if (!keys.length) return toast('No items in ' + scopeName(exp.scope).toLowerCase());
  const head = ['Model', 'Version', 'GlobalId', 'Name', 'Class', ...c.cols.map(x => r3Friendly(x.includes('.') ? x.slice(x.indexOf('.') + 1) : x) + (x.includes('.') ? ' (' + x.slice(0, x.indexOf('.')) + ')' : ''))];
  const out = [head, ...keys.map(k => { const {L} = parseKey(k), e = entryOf(k); return [L?.doc.name || '', 'V' + (L?.n ?? ''), e.GlobalId || '', e.Name || '', e.Class || '', ...c.cols.map(x => fieldVal(e, x) ?? '')]; })];
  saveFile(fnSafe((active?.doc.name || 'model') + '_' + scopeName(exp.scope)) + '_' + today() + '.csv', toCsv(out), 'text/csv').then(ok => ok && toast(keys.length + ' rows exported with ' + c.cols.length + ' chosen columns'));
}; }

/* ---------- live updates of the shared settings (model check rules, rates, IFC settings) ---------- */
function r3Boot() {
  for (const col of ['checks', 'rates', 'ifcsettings']) db.collection(col).onSnapshot(s => { const m = new Map(); for (const d of s.docs) m.set(d.id, d.data()); R3.db[col] = m;
    r3Rerender({checks:'ids', rates:'cost', ifcsettings:'ifcset'}[col]); if (col === 'ifcsettings' && R3.pv.mode === 'clear' && sel.size === 1) renderProps(); }, () => {});
}


