'use strict';
/* analyse/point-clouds.js: point clouds on the page: worker reading (pc-worker.js), level of detail while navigating, deviation heatmap, saving with the model */

/* ---------- options and state ---------- */
let PC = null; // set in wire_analyse_point_clouds: {keep, det, mode, fill, round, hide, U, run, moving, t, busy, hidL}
const PCDET = {light:[2e6, 5e5], balanced:[5e6, 1.2e6], high:[1e7, 2.5e6]}; // points drawn when still / while moving
const pcSave = () => store.set('pcOpt', {keep:PC.keep, det:PC.det, fill:PC.fill, round:PC.round});
const pcYield = () => new Promise(r => setTimeout(r, 0));

function pcProg(label, frac) { PC.busy = label + (frac != null ? ' ' + Math.round(100 * Math.min(1, frac)) + '%' : ''); const el = document.getElementById('r3pcbusy'); if (el) el.textContent = PC.busy; }

/* ---------- reading runs in analyse/pc-worker.js (a Web Worker; on the page if a worker cannot start) ---------- */
const PCW_URL = () => new URL('./js/analyse/pc-worker.js', location.href).href;
let pcW = null, pcWOff = false, pcWId = 0;

async function pcRead(f) {
  if (!pcWOff) {
    try { if (!pcW) pcW = new Worker(PCW_URL(), {type:'module'});
      return await new Promise((ok, no) => { const id = ++pcWId, w = pcW;
        const done = () => { w.removeEventListener('message', on); w.removeEventListener('error', er); };
        const on = e => { const d = e.data || {}; if (d.id !== id) return; if (d.type === 'prog') return pcProg(d.label, d.frac); done(); d.type === 'done' ? ok(d.cloud) : no(new Error(d.message)); };
        const er = e => { done(); e.preventDefault?.(); w.terminate(); if (pcW === w) pcW = null; no(Object.assign(new Error('the reading worker could not start'), {worker:true})); };
        w.addEventListener('message', on); w.addEventListener('error', er); w.postMessage({file:f, keep:PC.keep, id}); }); }
    catch (e) { if (!e.worker && pcW) throw e; pcWOff = true; console.warn('Point cloud worker unavailable, reading on the page', e); } }
  return (await import(PCW_URL())).readCloud(f, PC.keep, pcProg);
}


/* ---------- xlsx (SpreadsheetML in a zip) and Revit's user-defined property set file ---------- */
function r3Col(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

/* ---------- level of detail: the cloud is cut into octree cells of up to 50k points, each shuffled, so drawing the first k points of a cell is an even sample of it ---------- */
function pcMat() {
  const m = new THREE.PointsMaterial({size:R3.ov.size, sizeAttenuation:false, vertexColors:true, clippingPlanes:activePlanes});
  m.onBeforeCompile = sh => { sh.uniforms.uHide = PC.U.uHide; sh.uniforms.uRound = PC.U.uRound;
    sh.vertexShader = 'attribute float pdev;\nuniform float uHide;\n' + sh.vertexShader.replace(/}\s*$/, '  if (uHide > 0.0 && abs(pdev) <= uHide) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}\n');
    sh.fragmentShader = 'uniform float uRound;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (uRound > 0.5) { vec2 pq = 2.0 * gl_PointCoord - 1.0; if (dot(pq, pq) > 1.0) discard; }'); };
  m.customProgramCacheKey = () => 'r3pc'; r3Mats.push(m); return m;
}

function pcMake(cl) { // worker output → three.js objects
  const leaves = cl.leaves.map(L => { const g = new THREE.BufferGeometry(), dev = new Float32Array(L.n).fill(1e9);
    g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(L.n * 3), 3, true)); g.setAttribute('pdev', new THREE.BufferAttribute(dev, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...L.c), L.r);
    const obj = new THREE.Points(g, pcMat()); obj.frustumCulled = false; obj.matrixAutoUpdate = false; return {obj, n:L.n, rgb:L.rgb, it:L.it, dev, c:L.c, r:L.r, w:0}; });
  const obj = new THREE.Group(); obj.name = 'r3cloud'; for (const L of leaves) obj.add(L.obj); const b = cl.lbox;
  return {obj, leaves, hasCol:cl.hasCol, hasInt:cl.hasInt, lbox:new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])), o:cl.o, n:cl.n, total:cl.total, fmt:cl.fmt};
}

function pcShow(cl, name, place) { // place: {csys, unit, nudge (16 numbers)} from a saved cloud
  r3CloudDrop(); const b = pcMake(cl); if (place) { R3.ov.csys = place.csys || 'proj'; R3.ov.unit = +place.unit || 1; }
  R3.ov.cloud = {...b, name, nudge:place?.nudge ? new THREE.Matrix4().fromArray(place.nudge) : null, dev:null, saved:place?.saved || null}; R3.ov.dev = null; scene.add(b.obj);
  PC.mode = b.hasCol ? 'rgb' : b.hasInt ? 'int' : 'height'; r3CloudPlace(); pcRecolor();
}

function pcWorldBox() { const c = R3.ov.cloud; if (!c) return new THREE.Box3(); c.obj.updateMatrixWorld(true); return c.lbox.clone().applyMatrix4(c.obj.matrixWorld); }

const pcFr = new THREE.Frustum(), pcPM = new THREE.Matrix4(), pcS = new THREE.Sphere(), pcSig = new Float64Array(32);
const pcM = new THREE.Matrix4();
function pcFollow(c) { pcM.copy(r3CloudMatrix()); if (pcM.equals(c.obj.matrix)) return; c.obj.matrix.copy(pcM); c.obj.matrixWorldNeedsUpdate = true; c.obj.updateMatrixWorld(true); pcStale(c); if (PC.mode === 'height') pcRecolor(); }
function pcStale(c) { if (!c.dev) return; PC.run++; c.dev.busy = false; c.dev.stale = true; PC.busy = ''; setTimeout(() => r3Rerender('ovl'), 0); }

function pcLod(cam) {
  const c = R3.ov.cloud; if (!c) return; pcFollow(c); if (!c.obj.visible) return;
  const e = cam.matrixWorld.elements, pm = cam.projectionMatrix.elements; let ch = false;
  for (let i = 0; i < 16; i++) { if (pcSig[i] !== e[i]) { ch = true; pcSig[i] = e[i]; } if (pcSig[16 + i] !== pm[i]) { ch = true; pcSig[16 + i] = pm[i]; } }
  if (ch) { PC.moving = true; clearTimeout(PC.t); PC.t = setTimeout(() => { PC.moving = false; redraw(); }, 250); }
  const [still, move] = PCDET[PC.det] || PCDET.balanced, budget = PC.moving ? move : still;
  pcPM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); pcFr.setFromProjectionMatrix(pcPM);
  const H = renderer.domElement.clientHeight || 800, persp = !!cam.isPerspectiveCamera, kP = persp ? H / (2 * Math.tan(cam.fov * Math.PI / 360)) : H * cam.zoom / Math.max(1e-9, cam.top - cam.bottom), cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  const vis = []; let all = 0;
  for (const L of c.leaves) { pcS.copy(L.obj.geometry.boundingSphere).applyMatrix4(c.obj.matrixWorld); if (!pcFr.intersectsSphere(pcS)) { L.obj.visible = false; continue; }
    const d = persp ? Math.max(pcS.center.distanceTo(cp) - pcS.radius, pcS.radius * 0.05, 1e-3) : 1, px = Math.min(pcS.radius * kP / d, H * 2); L.w = px * px; vis.push(L); all += L.n; }
  let k = Infinity; if (all > budget) { let lo = 0, hi = 1; while (vis.reduce((t, L) => t + Math.min(L.n, L.w * hi), 0) < budget && hi < 1e12) hi *= 4;
    for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (vis.reduce((t, L) => t + Math.min(L.n, L.w * m), 0) > budget) hi = m; else lo = m; } k = lo; }
  const base = R3.ov.size; // three.js multiplies by the pixel ratio itself
  for (const L of vis) { const n = Math.max(Math.min(L.n, 64), Math.min(L.n, Math.round(L.w * k))); L.obj.visible = true; L.obj.geometry.setDrawRange(0, n); L.obj.material.size = base * (PC.fill ? Math.min(3, Math.sqrt(L.n / n)) : 1); }
  PC.drawn = vis.reduce((t, L) => t + L.obj.geometry.drawRange.count, 0);
}

/* ---------- colours: RGB, intensity, height, one colour, deviation ---------- */
const PCRAMP = [[49, 54, 149], [69, 117, 180], [116, 173, 209], [171, 217, 233], [254, 224, 144], [253, 174, 97], [244, 109, 67], [215, 48, 39]];
const pcRamp = t => { t = Math.max(0, Math.min(1, t)) * (PCRAMP.length - 1); const i = Math.min(PCRAMP.length - 2, Math.floor(t)), f = t - i, a = PCRAMP[i], b = PCRAMP[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
const PCDEV = {ok:[34, 197, 94], p0:[250, 204, 21], p1:[220, 38, 38], m0:[56, 189, 248], m1:[37, 70, 235], far:[160, 30, 120], none:[150, 150, 150]};
function pcDevCol(d, tol) { if (d >= 1e8) return PCDEV.none; if (d >= 1e5) return PCDEV.far; const a = Math.abs(d); if (a <= tol) return PCDEV.ok; const t = Math.min(1, (a - tol) / (2 * tol)), [x, y] = d > 0 ? [PCDEV.p0, PCDEV.p1] : [PCDEV.m0, PCDEV.m1]; return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]; }

function pcModes(c) { return [c.hasCol && ['rgb', 'Scan colours'], c.hasInt && ['int', 'Intensity'], ['height', 'Height'], ['mono', 'One colour'], c.dev && ['dev', 'Deviation from model']].filter(Boolean); }

function pcRecolor() {
  const c = R3.ov.cloud; if (!c) return; if (!pcModes(c).some(m => m[0] === PC.mode)) PC.mode = pcModes(c)[0][0];
  const mode = PC.mode, tol = c.dev?.tol || R3.ov.tol, wb = pcWorldBox(), y0 = wb.min.y, yr = (wb.max.y - wb.min.y) || 1, me = c.obj.matrixWorld.elements;
  for (const L of c.leaves) { const ca = L.obj.geometry.attributes.color, col = ca.array, n = L.n;
    if (mode === 'rgb' && L.rgb) col.set(L.rgb);
    else if (mode === 'int' && L.it) for (let i = 0; i < n; i++) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = L.it[i];
    else if (mode === 'height') { const p = L.obj.geometry.attributes.position.array; for (let i = 0; i < n; i++) { const y = me[1] * p[i * 3] + me[5] * p[i * 3 + 1] + me[9] * p[i * 3 + 2] + me[13], r = pcRamp((y - y0) / yr); col[i * 3] = r[0]; col[i * 3 + 1] = r[1]; col[i * 3 + 2] = r[2]; } }
    else if (mode === 'dev') for (let i = 0; i < n; i++) { const r = pcDevCol(L.dev[i], tol); col[i * 3] = r[0]; col[i * 3 + 1] = r[1]; col[i * 3 + 2] = r[2]; }
    else col.fill(170);
    ca.needsUpdate = true; }
  PC.U.uHide.value = PC.hide && mode === 'dev' && c.dev ? tol : 0; redraw();
}

/* ---------- placing ---------- */
function r3CloudMatrix() { // cloud coordinates → world
  const c = R3.ov.cloud, ref = (active?.role === 'view' ? active : r3VL()[0]); if (!c || !ref) return new THREE.Matrix4();
  const T = ref.group.matrixWorld.clone().multiply(ref.coord).multiply(C_IFC), S = new THREE.Matrix4().makeScale(R3.ov.unit, R3.ov.unit, R3.ov.unit), O = new THREE.Matrix4().makeTranslation(c.o[0], c.o[1], c.o[2]);
  let M = T; if (R3.ov.csys === 'map') { const mc = r3MapConv(ref); if (mc) M = T.multiply(r3McM(mc).invert()); }
  return M.multiply(S).multiply(O).premultiply(c.nudge || new THREE.Matrix4());
}

function r3CloudPlace() { const c = R3.ov.cloud; if (!c) return; c.obj.matrixAutoUpdate = false; pcFollow(c); redraw(); }

async function r3CloudLoad(f) {
  const name = f.name.toLowerCase();
  if (/\.(rcs|rcp)$/.test(name)) throw new Error('ReCap RCS / RCP is a closed Autodesk format that no browser can read. In ReCap use Export, choose E57 (or PTS), and load that file here');
  if (/\.laz$/.test(name)) throw new Error('LAZ (compressed) files are not supported; export as E57 or LAS');
  PC.busy = 'Reading'; r3Rerender('ovl');
  try { const cl = await pcRead(f); pcProg('Building detail levels'); await pcYield(); if (/\.e57$/.test(name)) R3.ov.unit = 1; pcShow(cl, f.name, null); }
  finally { PC.busy = ''; }
}

/* ---------- saved with the model: full copy in this browser (IndexedDB), thinned copy as an artifact file so it opens on other devices ---------- */
const PCMAXB = 31e6; // packed size an artifact file may have
function pcIdb(mode, fn) { return new Promise((ok, no) => { const r = indexedDB.open('ifclib-pc', 1); r.onupgradeneeded = () => r.result.createObjectStore('c'); r.onerror = () => no(r.error);
  r.onsuccess = () => { const d = r.result, t = d.transaction('c', mode), q = fn(t.objectStore('c')); t.oncomplete = () => { d.close(); ok(q?.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }; }); }
const pcRef = () => active?.role === 'view' ? active : r3VL()[0];
const pcData = c => ({leaves:c.leaves.map(L => ({pos:L.obj.geometry.attributes.position.array, rgb:L.rgb, it:L.it, n:L.n, c:L.c, r:L.r})), hasCol:c.hasCol, hasInt:c.hasInt, lbox:[...c.lbox.min.toArray(), ...c.lbox.max.toArray()], o:c.o, n:c.n, total:c.total, fmt:c.fmt});

async function pcPack(c, f) { // the first share f of every cell (cells are shuffled, so it is an even sample), positions as 16-bit steps of each cell's box
  const parts = [], meta = {v:1, o:c.o, lbox:[...c.lbox.min.toArray(), ...c.lbox.max.toArray()], hasCol:c.hasCol, hasInt:c.hasInt, fmt:c.fmt, total:c.total, leaves:[]};
  for (const L of c.leaves) { const m = Math.max(1, Math.min(L.n, Math.ceil(L.n * f))), P = L.obj.geometry.attributes.position.array, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m * 3; i++) { const e = i % 3; if (P[i] < mn[e]) mn[e] = P[i]; if (P[i] > mx[e]) mx[e] = P[i]; }
    const q = new Uint16Array(m * 3); for (let i = 0; i < m * 3; i++) { const e = i % 3, w = mx[e] - mn[e]; q[i] = w > 0 ? Math.round(65535 * (P[i] - mn[e]) / w) : 0; }
    meta.leaves.push({m, mn, mx}); parts.push(new Uint8Array(q.buffer)); if (c.hasCol) parts.push(L.rgb.slice(0, m * 3)); if (c.hasInt) parts.push(L.it.slice(0, m)); }
  const js = new TextEncoder().encode(JSON.stringify(meta)), head = new Uint8Array(8); head.set([80, 67, 76, 49]); new DataView(head.buffer).setUint32(4, js.length, true);
  const all = new Uint8Array(8 + js.length + parts.reduce((t, x) => t + x.length, 0)); let o = 0; for (const x of [head, js, ...parts]) { all.set(x, o); o += x.length; }
  const z = await new Promise((ok, no) => { try { window.fflate.zip({'cloud.pcl':all}, {level:6}, (e, d) => e ? no(e) : ok(d)); } catch { ok(window.fflate.zipSync({'cloud.pcl':all}, {level:6})); } }); // zips in a worker when it can
  return new TextEncoder().encode(bytesToB64(z));
}

function pcUnpack(text) {
  const z = window.fflate.unzipSync(b64ToBytes(text)), u = z['cloud.pcl']; if (!u || String.fromCharCode(...u.subarray(0, 4)) !== 'PCL1') throw new Error('not a saved point cloud');
  const jl = new DataView(u.buffer, u.byteOffset, 8).getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + jl))); let o = 8 + jl, n = 0;
  const leaves = meta.leaves.map(({m, mn, mx}) => { const q = new Uint16Array(u.slice(o, o + m * 6).buffer); o += m * 6; const pos = new Float32Array(m * 3);
    for (let i = 0; i < m * 3; i++) { const e = i % 3; pos[i] = mn[e] + (mx[e] - mn[e]) * q[i] / 65535; }
    const rgb = meta.hasCol ? u.slice(o, o + m * 3) : null; if (rgb) o += m * 3; const it = meta.hasInt ? u.slice(o, o + m) : null; if (it) o += m; n += m;
    const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2]; let r = 0; for (let i = 0; i < m * 3; i += 3) r = Math.max(r, (pos[i] - c[0]) ** 2 + (pos[i + 1] - c[1]) ** 2 + (pos[i + 2] - c[2]) ** 2);
    return {pos, rgb, it, n:m, c, r:Math.sqrt(r)}; });
  return {leaves, hasCol:meta.hasCol, hasInt:meta.hasInt, lbox:meta.lbox, o:meta.o, n, total:meta.total, fmt:meta.fmt};
}

async function pcSaveWithModel() {
  const c = R3.ov.cloud, L = pcRef(); if (!c || !L?.doc?.id) return toast('Save the model in the library first'); const id = L.doc.id, savedAt = nowISO(), place = {csys:R3.ov.csys, unit:R3.ov.unit, nudge:c.nudge ? c.nudge.toArray() : null};
  PC.busy = 'Saving'; r3Rerender('ovl');
  try {
    await pcIdb('readwrite', s => s.put({savedAt, name:c.name, place, cloud:pcData(c)}, 'm:' + id));
    let rec = {name:c.name, n:c.n, savedN:0, fmt:c.fmt, place, savedAt, assetId:null}, note = 'Saved in this browser (all ' + c.n.toLocaleString() + ' points)';
    if (db && assets && R3.me?.edit !== false) {
      let f = Math.min(1, 2.5e6 / c.n), packed; for (let t = 0; t < 8; t++) { pcProg('Packing for other devices'); await pcYield(); packed = await pcPack(c, f); if (packed.length <= PCMAXB) break; f *= 0.7 * PCMAXB / packed.length; }
      pcProg('Uploading'); const a = await assets.upload(new Blob([packed], {type:'text/plain'})), old = L.doc.pcloud?.assetId;
      rec = {...rec, assetId:a.id, savedN:c.leaves.reduce((t, x) => t + Math.max(1, Math.min(x.n, Math.ceil(x.n * f))), 0), storedBytes:packed.length};
      await db.doc('models/' + id).update({pcloud:rec, updatedAt:nowISO()}); if (old && old !== a.id) assets.delete(old).catch(() => {});
      note += '; ' + rec.savedN.toLocaleString() + ' points saved with the model for other devices'; }
    L.doc.pcloud = rec; c.saved = rec; toast(note);
  } catch (err) { toast('Could not save the point cloud: ' + err.message); }
  finally { PC.busy = ''; r3Rerender('ovl'); }
}

async function pcForget() {
  const c = R3.ov.cloud, L = pcRef(); if (!L) return; const id = L.doc.id, old = L.doc.pcloud;
  try { await pcIdb('readwrite', s => s.delete('m:' + id));
    if (old && db && R3.me?.edit !== false) { await db.doc('models/' + id).update({pcloud:null, updatedAt:nowISO()}); if (old.assetId) assets?.delete(old.assetId).catch(() => {}); }
    delete L.doc.pcloud; if (c) c.saved = null; toast('The point cloud is no longer saved with this model');
  } catch (err) { toast('Could not remove it: ' + err.message); } r3Rerender('ovl');
}

async function pcOpenSaved(L) { // full copy from this browser if it matches, else the thinned copy saved with the model
  const meta = L.doc.pcloud; let rec = null; try { rec = await pcIdb('readonly', s => s.get('m:' + L.doc.id)); } catch {}
  if (rec && meta && rec.savedAt !== meta.savedAt) rec = null; if (!rec && !meta?.assetId) return;
  PC.busy = 'Opening the saved point cloud'; r3Rerender('ovl');
  try { let cl, place, name;
    if (rec) ({cloud:cl, place, name} = rec);
    else { if (!safeId(meta.assetId)) return; const res = await fetch('/_blob/' + meta.assetId); if (!res.ok) throw new Error('HTTP ' + res.status); pcProg('Unpacking'); await pcYield(); cl = pcUnpack(new Uint8Array(await res.arrayBuffer())); place = meta.place; name = meta.name; }
    if (R3.ov.cloud || pcRef() !== L) return; pcShow(cl, name, {...place, saved:meta || {savedAt:rec.savedAt, local:true}}); toast('Opened the point cloud saved with ' + (L.doc.name || 'this model'));
  } catch (err) { toast('Could not open the saved point cloud: ' + err.message); }
  finally { PC.busy = ''; r3Rerender('ovl'); }
}

function r3CloudDrop() { const c = R3.ov.cloud; if (!c) return; PC.run++; scene.remove(c.obj); for (const L of c.leaves) { L.obj.geometry.dispose(); const i = r3Mats.indexOf(L.obj.material); if (i >= 0) r3Mats.splice(i, 1); L.obj.material.dispose(); } R3.ov.cloud = null; R3.ov.dev = null; PC.U.uHide.value = 0; redraw(); }

function r3CloudOntoModel() {
  const c = R3.ov.cloud; if (!c) return; c.nudge = null; r3CloudPlace(); const cb = pcWorldBox(), mb = new THREE.Box3();
  for (const L of r3VL().filter(L => L.visible)) for (const mm of L.meshes.values()) if (mm.userData.wb) mb.union(mm.userData.wb); if (mb.isEmpty()) return;
  const a = mb.getCenter(new THREE.Vector3()), b = cb.getCenter(new THREE.Vector3()); c.nudge = new THREE.Matrix4().makeTranslation(a.x - b.x, mb.min.y - cb.min.y, a.z - b.z); r3CloudPlace();
  toast('Moved by ' + fmtLen(Math.hypot(a.x - b.x, mb.min.y - cb.min.y, a.z - b.z)) + ' (rough fit by extents; for checking only)');
}

/* ---------- deviation: signed distance from each point to the nearest face of the visible model, refined in 16 passes so a full picture shows within seconds ---------- */
async function r3CloudDeviation() {
  const c = R3.ov.cloud; if (!c) return; const run = ++PC.run, tol = Math.max(0.001, +R3.ov.tol || 0.03), cell = Math.max(tol * 6, 0.2), H = new Map(), tris = [], nrm = [];
  const cb = pcWorldBox().expandByScalar(cell), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), tb = new THREE.Box3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const L of r3VL().filter(L => L.visible)) for (const m of L.meshes.values()) { if (!m.visible || !m.userData.wb?.intersectsBox(cb)) continue; m.updateMatrixWorld();
    const p = m.geometry.attributes.position, ix = m.geometry.index?.array; if (!ix) continue;
    for (let i = 0; i < ix.length; i += 3) { if (tris.length > 9e6) break; a.fromBufferAttribute(p, ix[i]).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(p, ix[i + 1]).applyMatrix4(m.matrixWorld); d.fromBufferAttribute(p, ix[i + 2]).applyMatrix4(m.matrixWorld);
      tb.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(d); if (!tb.intersectsBox(cb)) continue;
      const t = tris.length; tris.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z); e1.subVectors(b, a).cross(e2.subVectors(d, a)).normalize(); nrm.push(e1.x, e1.y, e1.z);
      const x0 = Math.floor(tb.min.x / cell), x1 = Math.floor(tb.max.x / cell), y0 = Math.floor(tb.min.y / cell), y1 = Math.floor(tb.max.y / cell), z0 = Math.floor(tb.min.z / cell), z1 = Math.floor(tb.max.z / cell);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 4096) continue;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = x + ',' + y + ',' + z; let l = H.get(k); if (!l) H.set(k, l = []); l.push(t); } } }
  if (!tris.length) return toast('No visible model near the point cloud');
  const st = c.dev = R3.ov.dev = {within:0, near:0, out:0, far:0, done:0, tol, busy:true, stale:false}; for (const L of c.leaves) { L.dev.fill(1e9); L.obj.geometry.attributes.pdev.needsUpdate = true; }
  PC.mode = 'dev'; pcRecolor(); r3Rerender('ovl');
  const T = new THREE.Triangle(), q = new THREE.Vector3(), cp = new THREE.Vector3(), bp = new THREE.Vector3(), Mw = c.obj.matrixWorld, total = c.n; let t0 = performance.now();
  const PASSES = 16;
  for (let ps = 0; ps < PASSES; ps++) {
    for (const L of c.leaves) { const pos = L.obj.geometry.attributes.position, i0 = Math.floor(L.n * ps / PASSES), i1 = Math.floor(L.n * (ps + 1) / PASSES);
      for (let i = i0; i < i1; i++) { q.fromBufferAttribute(pos, i).applyMatrix4(Mw); const cx = Math.floor(q.x / cell), cy = Math.floor(q.y / cell), cz = Math.floor(q.z / cell); let best = Infinity, bt = -1;
        for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) { const l = H.get(x + ',' + y + ',' + z); if (!l) continue;
          for (const t of l) { T.a.fromArray(tris, t); T.b.fromArray(tris, t + 3); T.c.fromArray(tris, t + 6); T.closestPointToPoint(q, cp); const dd = cp.distanceToSquared(q); if (dd < best) { best = dd; bt = t; bp.copy(cp); } } }
        let dv; if (bt < 0) { dv = 1e6; st.far++; } else { const n3 = bt / 3, sg = (q.x - bp.x) * nrm[n3] + (q.y - bp.y) * nrm[n3 + 1] + (q.z - bp.z) * nrm[n3 + 2] < 0 ? -1 : 1, dist = Math.sqrt(best); dv = sg * dist; if (dist <= tol) st.within++; else if (dist <= tol * 3) st.near++; else st.out++; }
        L.dev[i] = dv; st.done++;
        if ((st.done & 1023) === 0 && performance.now() - t0 > 40) { await pcYield(); if (run !== PC.run || R3.ov.cloud !== c) return; t0 = performance.now(); } }
      L.obj.geometry.attributes.pdev.needsUpdate = true; }
    pcProg('Checking deviation', st.done / total); if (PC.mode === 'dev') pcRecolor(); r3Rerender('ovl'); await pcYield(); if (run !== PC.run || R3.ov.cloud !== c) return; }
  st.busy = false; PC.busy = ''; r3Rerender('ovl');
}

/* ---------- panel (Analyse > Site overlay) ---------- */
function pcHtml() {
  const o = R3.ov, c = o.cloud, dv = c?.dev, sel = (id, opts, v) => '<select id="' + id + '" style="width:auto">' + opts.map(([k, l]) => '<option value="' + k + '"' + (String(v) === String(k) ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  let h = '<h3>Point cloud</h3><p class="mute" style="margin:0 0 6px">E57, LAS, PTS, XYZ, PLY or TXT, any size. From ReCap use <b>Export › E57</b> (RCS / RCP is a closed Autodesk format browsers cannot read). Big clouds are drawn with level of detail: lighter while you move, full detail when you stop. Stays on this device.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">' + (c ? 'Change point cloud' : 'Load point cloud') + '<input id="r3ovc" type="file" accept=".e57,.las,.laz,.pts,.xyz,.txt,.csv,.ply,.rcs,.rcp" hidden></label>' + (c ? '<span class="mute">' + esc(c.name) + ' · ' + c.n.toLocaleString() + (c.total > c.n ? ' of ' + c.total.toLocaleString() : '') + ' points · ' + esc(c.fmt) + '</span><button class="ic" data-r3pc="drop">Remove</button>' : '') + '</div>' +
    (PC.busy ? '<p class="mute" id="r3pcbusy">' + esc(PC.busy) + '</p>' : '');
  if (!c) return h + '<div class="r3row"><label class="mute">Keep up to ' + sel('r3pckeep', [[5e6, '5 million'], [15e6, '15 million'], [30e6, '30 million']], PC.keep) + ' points <span title="More points need more memory: about 20 MB per million">ⓘ</span></label></div>';
  h += '<div class="r3row"><label class="mute">Coordinates ' + sel('r3ovcs', [['proj', 'Same as the model'], ['map', 'Survey (map) coordinates']], o.csys) + '</label><label class="mute">Units ' + sel('r3ovu', [[1, 'm'], [0.001, 'mm'], [0.01, 'cm'], [0.3048, 'ft']], o.unit) + '</label></div>' +
    '<div class="r3row"><label class="chk"><input type="checkbox" id="r3pcshow"' + (c.obj.visible ? ' checked' : '') + '> Cloud</label><label class="chk"><input type="checkbox" id="r3pcmodel"' + (PC.hidL ? '' : ' checked') + '> Model</label><button data-r3pc="xray" class="' + (xray ? 'on' : '') + '" title="See the cloud through the model">X-ray model</button><button data-r3pc="fit">Zoom to cloud</button></div>' +
    '<div class="r3row"><button data-r3pc="onto" title="A rough move by extents, for when the cloud is in its own coordinates">Move onto model</button>' + (c.nudge ? '<button data-r3pc="unnudge">Undo move</button>' : '') + '</div>' +
    (pcRef()?.doc?.id ? '<div class="r3row"><button data-r3pc="save" title="Opens again with this model: all points in this browser, a lighter copy on other devices">' + (c.saved ? 'Update saved cloud' : 'Save with model') + '</button>' + (c.saved ? '<button data-r3pc="forget">Don\'t save</button><span class="mute">' + (c.saved.local ? 'Saved in this browser' : 'Saved with the model' + (c.saved.savedN ? ' (' + c.saved.savedN.toLocaleString() + ' points for other devices)' : '')) + '</span>' : '') + '</div>' : '') +
    '<div class="r3row"><label class="mute">Colour ' + sel('r3pcmode', pcModes(c), PC.mode) + '</label><label class="mute">Size <input id="r3ovsz" type="range" min="1" max="8" value="' + o.size + '" style="width:70px;flex:none"></label></div>' +
    '<div class="r3row"><label class="mute">Detail ' + sel('r3pcdet', [['light', 'Light'], ['balanced', 'Balanced'], ['high', 'High']], PC.det) + '</label><label class="chk" title="Bigger points where the cloud is thinned, so surfaces stay solid"><input type="checkbox" id="r3pcfill"' + (PC.fill ? ' checked' : '') + '> Fill gaps</label><label class="chk"><input type="checkbox" id="r3pcround"' + (PC.round ? ' checked' : '') + '> Round points</label></div>' +
    '<h3>Compare with the model</h3><div class="r3row"><label class="mute">Tolerance (m) <input id="r3ovtol" type="number" step="0.005" min="0.001" value="' + o.tol + '" style="width:70px;flex:none"></label>' + (dv?.busy ? '<button data-r3pc="stop">Stop</button>' : '<button data-r3pc="dev" class="on">' + (dv ? 'Check again' : 'Check deviation') + '</button>') + '</div>';
  if (dv) { const n = Math.max(1, dv.done), pc = v => (100 * v / n).toFixed(1) + '%', t = dv.tol;
    h += '<div style="margin:4px 0 2px;height:10px;border-radius:5px;background:linear-gradient(90deg,rgb(37,70,235),rgb(56,189,248) 30%,rgb(34,197,94) 30%,rgb(34,197,94) 70%,rgb(250,204,21) 70%,rgb(220,38,38))"></div>' +
      '<div class="mute" style="display:flex;justify-content:space-between;font-size:11px"><span>−' + fmtLen(3 * t) + '</span><span>−' + fmtLen(t) + '</span><span>0</span><span>+' + fmtLen(t) + '</span><span>+' + fmtLen(3 * t) + '</span></div>' +
      (dv.stale ? '<p class="r3warn" style="margin:4px 0">The cloud or the model moved since this check. Press Check again.</p>' : '') +
      '<p style="margin:4px 0">' + pc(dv.within) + ' within ' + fmtLen(t) + ' <span class="mute">(green) · ' + pc(dv.near) + ' within ' + fmtLen(3 * t) + ' · ' + pc(dv.out) + ' further · ' + pc(dv.far) + ' with no model face nearby (purple). ' + dv.done.toLocaleString() + ' points' + (dv.busy ? ' so far' : '') + '. + is in front of the model face, − behind it.</span></p>' +
      '<div class="r3row"><label class="chk"><input type="checkbox" id="r3pchide"' + (PC.hide ? ' checked' : '') + '> Show only points out of tolerance</label></div>'; }
  return h + '<p class="mute" style="margin:4px 0 0">Tip: Section › Box or Plane cuts the cloud and the model together, for a clean slice to compare.</p>';
}

function pcSetModel(on) {
  if (!on && !PC.hidL) { PC.hidL = r3VL().filter(L => L.visible); for (const L of PC.hidL) L.visible = false; }
  else if (on && PC.hidL) { for (const L of PC.hidL) L.visible = true; PC.hidL = null; } else return;
  applyVis(); try { renderView(); } catch {} redraw();
}

function pcAutoOpen() { // once per model and session: open the cloud saved with it
  const L = pcRef(); if (!L?.doc?.id || PC.busy || PC.tried.has(L.doc.id)) return; PC.tried.add(L.doc.id); if (!L.doc.pcloud && !('indexedDB' in window)) return;
  setTimeout(() => pcOpenSaved(L).catch(err => console.warn('saved point cloud', err)), 0);
}

function wire_analyse_point_clouds() {
  PC = Object.assign({keep:15e6, det:'balanced', fill:true, round:true}, store.get('pcOpt', {}), {mode:'rgb', hide:false, U:{uHide:{value:0}, uRound:{value:1}}, run:0, moving:false, t:0, busy:'', hidL:null, drawn:0, tried:new Set()});
  PC.keep = Math.min(3e7, Math.max(1e6, +PC.keep || 15e6)); if (!PCDET[PC.det]) PC.det = 'balanced'; PC.U.uRound.value = PC.round ? 1 : 0;
  { const f = renderer.render.bind(renderer);
    renderer.render = function (sc, cam) { if (sc === scene) { if (R3.ov?.cloud) { try { pcLod(cam); } catch (err) { console.warn('point cloud', err); } } else pcAutoOpen(); } return f(sc, cam); }; }
  $('p-more').addEventListener('change', async e => {
    const t = e.target, c = R3.ov.cloud;
    if (t.id === 'r3ovf' && t.files?.[0]) { try { await r3OvLoadPhoto(t.files[0]); } catch (err) { toast('Could not open the photo: ' + err.message); } t.value = ''; r3Rerender('ovl'); }
    else if (t.id === 'r3ovc' && t.files?.[0]) { const f = t.files[0]; t.value = ''; if (PC.busy && !R3.ov.cloud?.dev?.busy) return toast('Still reading the last point cloud; wait for it to finish'); toast('Reading the point cloud…'); try { await r3CloudLoad(f); toast(R3.ov.cloud.n.toLocaleString() + ' points loaded'); } catch (err) { toast('Could not read the point cloud: ' + err.message); } r3Rerender('ovl'); }
    else if (t.id === 'r3ovcs') { R3.ov.csys = t.value; if (t.value === 'map' && !r3MapConv(active || r3VL()[0])) toast('This model has no survey point (IfcMapConversion), so survey coordinates cannot be used'); r3CloudPlace(); }
    else if (t.id === 'r3ovu') { R3.ov.unit = +t.value; r3CloudPlace(); }
    else if (t.id === 'r3ovtol') R3.ov.tol = +t.value || 0.03;
    else if (t.id === 'r3pckeep') { PC.keep = +t.value; pcSave(); }
    else if (t.id === 'r3pcdet') { PC.det = t.value; pcSave(); redraw(); }
    else if (t.id === 'r3pcfill') { PC.fill = t.checked; pcSave(); redraw(); }
    else if (t.id === 'r3pcround') { PC.round = t.checked; PC.U.uRound.value = t.checked ? 1 : 0; pcSave(); redraw(); }
    else if (t.id === 'r3pcmode' && c) { PC.mode = t.value; pcRecolor(); }
    else if (t.id === 'r3pchide') { PC.hide = t.checked; pcRecolor(); }
    else if (t.id === 'r3pcshow' && c) { c.obj.visible = t.checked; redraw(); }
    else if (t.id === 'r3pcmodel') pcSetModel(t.checked);
  });
  $('p-more').addEventListener('input', e => { if (e.target.id === 'r3ovsz' && R3.ov.cloud) { R3.ov.size = +e.target.value; redraw(); } });
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('[data-r3pc]'); if (!t) return; const a = t.dataset.r3pc, c = R3.ov.cloud;
    if (a === 'drop') { pcSetModel(true); r3CloudDrop(); }
    else if (a === 'onto') r3CloudOntoModel();
    else if (a === 'save') { pcSaveWithModel(); return; }
    else if (a === 'forget') { pcForget(); return; }
    else if (a === 'unnudge' && c) { c.nudge = null; r3CloudPlace(); }
    else if (a === 'fit' && c) fitBox(pcWorldBox());
    else if (a === 'xray') $('xray')?.click();
    else if (a === 'stop' && c?.dev) { PC.run++; c.dev.busy = false; PC.busy = ''; }
    else if (a === 'dev') { toast('Measuring… the picture sharpens as it goes'); r3CloudDeviation().catch(err => toast('Could not measure: ' + err.message)); return; }
    r3Rerender('ovl');
  });
}
