'use strict';
/* analyse/point-clouds.js: point clouds on the page: worker reading (pc-worker.js), level of detail while navigating, deviation heatmap, saving with the model */

/* ---------- options and state ---------- */
let PC = null; // set in wire_analyse_point_clouds: {keep, det, mode, fill, round, hide, U, run, moving, t, busy, hidL}
const PCDET = {light:[2e6, 5e5], balanced:[5e6, 1.2e6], high:[1e7, 2.5e6]}; // points drawn when still / while moving
const pcSave = () => store.set('pcOpt', {keep:PC.keep, det:PC.det, fill:PC.fill, round:PC.round, stShow:PC.stShow, pon:PC.pon});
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
  m.onBeforeCompile = sh => { sh.uniforms.uHide = PC.U.uHide; sh.uniforms.uRound = PC.U.uRound; sh.uniforms.uCrop = PC.U.uCrop; sh.uniforms.uCMin = PC.U.uCMin; sh.uniforms.uCMax = PC.U.uCMax;
    sh.vertexShader = 'attribute float pdev;\nattribute float phide;\nuniform float uHide;\nuniform float uCrop;\nuniform vec3 uCMin;\nuniform vec3 uCMax;\n' + sh.vertexShader.replace(/}\s*$/, '  if (phide > 0.5 || (uHide > 0.0 && abs(pdev) <= uHide)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n  if (uCrop > 0.5) { vec3 wq = (modelMatrix * vec4(position, 1.0)).xyz; if (any(lessThan(wq, uCMin)) || any(greaterThan(wq, uCMax))) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }\n}\n');
    sh.fragmentShader = 'uniform float uRound;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (uRound > 0.5) { vec2 pq = 2.0 * gl_PointCoord - 1.0; if (dot(pq, pq) > 1.0) discard; }'); };
  m.customProgramCacheKey = () => 'r3pc'; r3Mats.push(m); return m;
}

function pcMake(cl) { // worker output → three.js objects
  const clsN = cl.hasCls ? new Uint32Array(256) : null;
  const leaves = cl.leaves.map(L => { const g = new THREE.BufferGeometry(), dev = new Float32Array(L.n).fill(1e9), hid = new Uint8Array(L.n);
    g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(L.n * 3), 3, true)); g.setAttribute('pdev', new THREE.BufferAttribute(dev, 1)); g.setAttribute('phide', new THREE.BufferAttribute(hid, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...L.c), L.r);
    const obj = new THREE.Points(g, pcMat()); obj.frustumCulled = false; obj.matrixAutoUpdate = false;
    const cls = cl.hasCls ? L.cls : null; if (cls) for (let i = 0; i < L.n; i++) clsN[cls[i]]++; const rec = {obj, n:L.n, rgb:L.rgb, it:L.it, cls, hid, dev, c:L.c, r:L.r, w:0}; obj.userData.pcL = rec; return rec; });
  const obj = new THREE.Group(); obj.name = 'r3cloud'; for (const L of leaves) obj.add(L.obj); const b = cl.lbox;
  return {obj, leaves, hasCol:cl.hasCol, hasInt:cl.hasInt, hasCls:!!clsN, clsN, stations:cl.stations || [], lbox:new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])), o:cl.o, n:cl.n, total:cl.total, fmt:cl.fmt};
}

function pcShow(cl, name, place) { // place: {csys, unit, nudge (16 numbers)} from a saved cloud
  r3CloudDrop(); const b = pcMake(cl); if (place) { R3.ov.csys = place.csys || 'proj'; R3.ov.unit = +place.unit || 1; }
  const al = !place?.nudge && pcRef()?.doc?.pcAlign?.[name]?.nudge;
  R3.ov.cloud = {...b, name, nudge:place?.nudge ? new THREE.Matrix4().fromArray(place.nudge) : al ? new THREE.Matrix4().fromArray(al) : null, dev:null, saved:place?.saved || null};
  { const L = pcRef(), c = R3.ov.cloud; c.refK = L?.k ?? null; c.refDoc = L ? (L.doc.id || L.doc.name) : null; c.home = {csys:R3.ov.csys, unit:R3.ov.unit}; }
  if (al) setTimeout(() => toast('Placed ' + name + ' where it was aligned on this model'), 0); R3.ov.dev = null; scene.add(b.obj);
  PC.mode = b.hasCol ? 'rgb' : b.hasInt ? 'int' : 'height'; PC.slice.at = null; PC.filt = {hid:new Set(), lo:0, hi:255}; PC.st = null; pcStMarks(R3.ov.cloud); r3CloudPlace(); pcRecolor(); pcCropApply();
}

function pcWorldBox() { const c = R3.ov.cloud; if (!c) return new THREE.Box3(); c.obj.updateMatrixWorld(true); return c.lbox.clone().applyMatrix4(c.obj.matrixWorld); }

const pcFr = new THREE.Frustum(), pcPM = new THREE.Matrix4(), pcS = new THREE.Sphere(), pcSig = new Float64Array(32);
const pcM = new THREE.Matrix4();
function pcFollow(c) { pcM.copy(r3CloudMatrix()); if (pcM.equals(c.obj.matrix)) return; setTimeout(pcCropApply, 0); c.obj.matrix.copy(pcM); c.obj.matrixWorldNeedsUpdate = true; c.obj.updateMatrixWorld(true); pcStale(c); if (PC.mode === 'height') pcRecolor(); }
function pcStale(c) { if (!c.dev) return; PC.run++; c.dev.busy = false; c.dev.stale = true; PC.busy = ''; setTimeout(() => r3Rerender('ovl'), 0); }

function pcLod(cam) {
  const c = R3.ov.cloud; if (!c) return; pcFollow(c); pcPanoFollow(); if (!c.obj.visible) return;
  const e = cam.matrixWorld.elements, pm = cam.projectionMatrix.elements; let ch = false;
  for (let i = 0; i < 16; i++) { if (pcSig[i] !== e[i]) { ch = true; pcSig[i] = e[i]; } if (pcSig[16 + i] !== pm[i]) { ch = true; pcSig[16 + i] = pm[i]; } }
  if (ch) { PC.moving = true; clearTimeout(PC.t); PC.t = setTimeout(() => { PC.moving = false; redraw(); }, 250); }
  const [still, move] = PCDET[PC.det] || PCDET.balanced, budget = PC.moving ? move : still;
  pcPM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); pcFr.setFromProjectionMatrix(pcPM);
  const H = renderer.domElement.clientHeight || 800, persp = !!cam.isPerspectiveCamera, kP = persp ? H / (2 * Math.tan(cam.fov * Math.PI / 360)) : H * cam.zoom / Math.max(1e-9, cam.top - cam.bottom), cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  const vis = []; let all = 0;
  const cb = PC.U.uCrop.value ? new THREE.Box3(PC.U.uCMin.value, PC.U.uCMax.value) : null;
  for (const L of c.leaves) { pcS.copy(L.obj.geometry.boundingSphere).applyMatrix4(c.obj.matrixWorld); if (!pcFr.intersectsSphere(pcS) || (cb && !cb.intersectsSphere(pcS))) { L.obj.visible = false; continue; }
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

/* ---------- LAS classification and intensity filter ---------- */
const PCCLS = ['Never classified', 'Unclassified', 'Ground', 'Low vegetation', 'Medium vegetation', 'High vegetation', 'Building', 'Low point (noise)', 'Model key point', 'Water', 'Rail', 'Road surface', 'Overlap', 'Wire guard', 'Wire conductor', 'Transmission tower', 'Wire connector', 'Bridge deck', 'High noise'];
const PCCLSC = [[150, 150, 150], [190, 190, 190], [166, 120, 64], [140, 200, 90], [70, 160, 60], [20, 110, 40], [230, 90, 60], [240, 40, 200], [250, 220, 60], [60, 120, 230], [120, 80, 160], [90, 90, 100], [250, 170, 60], [200, 200, 60], [240, 240, 120], [180, 60, 60], [160, 200, 220], [110, 210, 210], [255, 0, 120]];
const pcClsName = k => PCCLS[k] || 'Class ' + k;
const pcClsCol = k => PCCLSC[k] || [(k * 97) % 200 + 40, (k * 57) % 200 + 40, (k * 31) % 200 + 40];
const pcFiltOn = () => !!(PC.filt && (PC.filt.hid.size || PC.filt.lo > 0 || PC.filt.hi < 255));
function pcFilterApply(done) { // done: the change is final (not a slider still moving), so an earlier deviation check is out of date
  const c = R3.ov.cloud; if (!c) return; const f = PC.filt, on = pcFiltOn(), H = f.hid, lo = f.lo, hi = f.hi;
  for (const L of c.leaves) { const h = L.hid; if (!on) h.fill(0); else for (let i = 0; i < L.n; i++) h[i] = (L.cls && H.has(L.cls[i])) || (L.it && (L.it[i] < lo || L.it[i] > hi)) ? 1 : 0; L.obj.geometry.attributes.phide.needsUpdate = true; }
  if (done) pcStale(c); redraw();
}
function pcFiltHtml(c) { if (!c.hasCls && !c.hasInt) return ''; const f = PC.filt, pct = v => Math.round(v / 2.55) + '%';
  let h = '<p class="r3pcsub">Filter points</p>';
  if (c.hasCls) { const ks = [...c.clsN.keys()].filter(k => c.clsN[k]);
    h += '<p class="mute" style="margin:0 0 2px">Classification (untick to hide)</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 8px;margin-bottom:4px">' + ks.map(k => '<label class="chk" title="' + c.clsN[k].toLocaleString() + ' points"><input type="checkbox" data-pccls="' + k + '"' + (f.hid.has(k) ? '' : ' checked') + '><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:rgb(' + pcClsCol(k).join(',') + ');margin-right:3px"></i>' + k + ' ' + esc(pcClsName(k)) + '</label>').join('') + '</div>'; }
  if (c.hasInt) h += '<div class="r3row"><label class="mute">Intensity</label><input type="range" id="r3pcilo" min="0" max="255" value="' + f.lo + '" title="Hide points weaker than this" style="flex:1 1 60px;min-width:50px"><input type="range" id="r3pcihi" min="0" max="255" value="' + f.hi + '" title="Hide points stronger than this" style="flex:1 1 60px;min-width:50px"><span class="mute" id="r3pciv">' + pct(f.lo) + '–' + pct(f.hi) + '</span></div>';
  return h + (pcFiltOn() ? '<div class="r3row"><span class="mute">Hidden points are left out of snaps and the deviation check.</span><button data-r3pc="filtreset">Show all</button></div>' : ''); }

function pcModes(c) { return [c.hasCol && ['rgb', 'Scan colours'], c.hasInt && ['int', 'Intensity'], c.hasCls && ['cls', 'Classification'], ['height', 'Height'], ['mono', 'One colour'], c.dev && ['dev', 'Deviation from model']].filter(Boolean); }

function pcRecolor() {
  const c = R3.ov.cloud; if (!c) return; if (!pcModes(c).some(m => m[0] === PC.mode)) PC.mode = pcModes(c)[0][0];
  const mode = PC.mode, tol = c.dev?.tol || R3.ov.tol, wb = pcWorldBox(), y0 = wb.min.y, yr = (wb.max.y - wb.min.y) || 1, me = c.obj.matrixWorld.elements;
  for (const L of c.leaves) { const ca = L.obj.geometry.attributes.color, col = ca.array, n = L.n;
    if (mode === 'rgb' && L.rgb) col.set(L.rgb);
    else if (mode === 'int' && L.it) for (let i = 0; i < n; i++) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = L.it[i];
    else if (mode === 'cls' && L.cls) for (let i = 0; i < n; i++) { const r = pcClsCol(L.cls[i]); col[i * 3] = r[0]; col[i * 3 + 1] = r[1]; col[i * 3 + 2] = r[2]; }
    else if (mode === 'height') { const p = L.obj.geometry.attributes.position.array; for (let i = 0; i < n; i++) { const y = me[1] * p[i * 3] + me[5] * p[i * 3 + 1] + me[9] * p[i * 3 + 2] + me[13], r = pcRamp((y - y0) / yr); col[i * 3] = r[0]; col[i * 3 + 1] = r[1]; col[i * 3 + 2] = r[2]; } }
    else if (mode === 'dev') for (let i = 0; i < n; i++) { const r = pcDevCol(L.dev[i], tol); col[i * 3] = r[0]; col[i * 3 + 1] = r[1]; col[i * 3 + 2] = r[2]; }
    else col.fill(170);
    ca.needsUpdate = true; }
  PC.U.uHide.value = PC.hide && mode === 'dev' && c.dev ? tol : 0; redraw();
}

/* ---------- placing ---------- */
function r3CloudMatrix() { // cloud coordinates → world
  const c = R3.ov.cloud, ref = pcRef(); if (!c || !ref) return new THREE.Matrix4();
  const T = ref.group.matrixWorld.clone().multiply(ref.coord).multiply(C_IFC), S = new THREE.Matrix4().makeScale(R3.ov.unit, R3.ov.unit, R3.ov.unit), O = new THREE.Matrix4().makeTranslation(c.o[0], c.o[1], c.o[2]);
  let M = T; if (R3.ov.csys === 'map') { const mc = r3MapConv(ref); if (mc) M = T.multiply(r3McM(mc).invert()); }
  return M.multiply(S).multiply(O).premultiply(c.nudge || new THREE.Matrix4());
}

function r3CloudPlace() { const c = R3.ov.cloud; if (!c) return; c.obj.matrixAutoUpdate = false; pcFollow(c); redraw(); }

async function r3CloudLoad(f) {
  const name = f.name.toLowerCase();
  if (/\.(rcs|rcp)$/.test(name)) throw new Error('ReCap RCS / RCP is a closed Autodesk format that no browser can read. In ReCap use Export, choose E57 (or PTS), and load that file here');
  PC.busy = 'Reading'; r3Rerender('ovl');
  try { const cl = await pcRead(f); pcProg('Building detail levels'); await pcYield(); if (/\.e57$/.test(name)) R3.ov.unit = 1; pcShow(cl, f.name, null); }
  finally { PC.busy = ''; }
}

/* ---------- saved with the model: full copy in this browser (IndexedDB), thinned copy as an artifact file so it opens on other devices ---------- */
const PCMAXB = 31e6; // packed size an artifact file may have
function pcIdb(mode, fn) { return new Promise((ok, no) => { const r = indexedDB.open('ifclib-pc', 1); r.onupgradeneeded = () => r.result.createObjectStore('c'); r.onerror = () => no(r.error);
  r.onsuccess = () => { const d = r.result, t = d.transaction('c', mode), q = fn(t.objectStore('c')); t.oncomplete = () => { d.close(); ok(q?.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }; }); }
// the model the cloud is placed with: pinned when the cloud loads, so selecting an item of another model (which makes that model active) never moves the cloud
const pcRef = () => { const c = R3.ov?.cloud; if (c?.refK != null) { const vl = r3VL(), L = vl.find(v => v.k === c.refK) || (c.refDoc && vl.find(v => (v.doc.id || v.doc.name) === c.refDoc)); if (L) { c.refK = L.k; return L; } } return active?.role === 'view' ? active : r3VL()[0]; };
const pcData = c => ({leaves:c.leaves.map(L => ({pos:L.obj.geometry.attributes.position.array, rgb:L.rgb, it:L.it, cls:L.cls, n:L.n, c:L.c, r:L.r})), hasCol:c.hasCol, hasInt:c.hasInt, hasCls:c.hasCls, stations:c.stations, lbox:[...c.lbox.min.toArray(), ...c.lbox.max.toArray()], o:c.o, n:c.n, total:c.total, fmt:c.fmt});

async function pcPack(c, f) { // the first share f of every cell (cells are shuffled, so it is an even sample), positions as 16-bit steps of each cell's box
  const parts = [], meta = {v:1, o:c.o, lbox:[...c.lbox.min.toArray(), ...c.lbox.max.toArray()], hasCol:c.hasCol, hasInt:c.hasInt, hasCls:c.hasCls, stations:(c.stations || []).map(x => ({name:x.name, t:x.t, q:x.q, pano:null})), fmt:c.fmt, total:c.total, leaves:[]};
  for (const L of c.leaves) { const m = Math.max(1, Math.min(L.n, Math.ceil(L.n * f))), P = L.obj.geometry.attributes.position.array, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m * 3; i++) { const e = i % 3; if (P[i] < mn[e]) mn[e] = P[i]; if (P[i] > mx[e]) mx[e] = P[i]; }
    const q = new Uint16Array(m * 3); for (let i = 0; i < m * 3; i++) { const e = i % 3, w = mx[e] - mn[e]; q[i] = w > 0 ? Math.round(65535 * (P[i] - mn[e]) / w) : 0; }
    meta.leaves.push({m, mn, mx}); parts.push(new Uint8Array(q.buffer)); if (c.hasCol) parts.push(L.rgb.slice(0, m * 3)); if (c.hasInt) parts.push(L.it.slice(0, m)); if (c.hasCls) parts.push(L.cls.slice(0, m)); }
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
    const rgb = meta.hasCol ? u.slice(o, o + m * 3) : null; if (rgb) o += m * 3; const it = meta.hasInt ? u.slice(o, o + m) : null; if (it) o += m; const cls = meta.hasCls ? u.slice(o, o + m) : null; if (cls) o += m; n += m;
    const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2]; let r = 0; for (let i = 0; i < m * 3; i += 3) r = Math.max(r, (pos[i] - c[0]) ** 2 + (pos[i + 1] - c[1]) ** 2 + (pos[i + 2] - c[2]) ** 2);
    return {pos, rgb, it, cls, n:m, c, r:Math.sqrt(r)}; });
  return {leaves, hasCol:meta.hasCol, hasInt:meta.hasInt, hasCls:!!meta.hasCls, stations:meta.stations || [], lbox:meta.lbox, o:meta.o, n, total:meta.total, fmt:meta.fmt};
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

function r3CloudDrop() { const c = R3.ov.cloud; if (!c) return; if (PC.al?.on) pcAlStop(); pcPanoDrop(); PC.st = null; const sv = PC.stShow; PC.stShow = false; pcStMarks(c); PC.stShow = sv; PC.run++; scene.remove(c.obj); for (const L of c.leaves) { L.obj.geometry.dispose(); const i = r3Mats.indexOf(L.obj.material); if (i >= 0) r3Mats.splice(i, 1); L.obj.material.dispose(); } R3.ov.cloud = null; R3.ov.dev = null; PC.U.uHide.value = 0; PC.U.uCrop.value = 0; redraw(); }

function r3CloudOntoModel() {
  const c = R3.ov.cloud; if (!c) return; const before = c.nudge ? c.nudge.clone() : null; c.nudge = null; r3CloudPlace(); const cb = pcWorldBox(), mb = new THREE.Box3();
  for (const L of r3VL().filter(L => L.visible)) for (const mm of L.meshes.values()) if (mm.userData.wb) mb.union(mm.userData.wb); if (mb.isEmpty()) { pcSetNudge(c, before); return; }
  const a = mb.getCenter(new THREE.Vector3()), b = cb.getCenter(new THREE.Vector3()), after = new THREE.Matrix4().makeTranslation(a.x - b.x, mb.min.y - cb.min.y, a.z - b.z);
  pcSetNudge(c, after); pushUndo('Move point cloud onto model', () => pcSetNudge(c, before), () => pcSetNudge(c, after));
  toast('Moved by ' + fmtLen(Math.hypot(a.x - b.x, mb.min.y - cb.min.y, a.z - b.z)) + ' (rough fit by extents; for checking only)');
}

/* ---------- deviation: signed distance from each point to the nearest face of the visible model, refined in 16 passes so a full picture shows within seconds ---------- */
function pcAreas(A, AC) { // the 5 busiest cells of points out of tolerance, neighbours merged
  const L = [...A.values()].filter(a => a.n >= 20).sort((a, b) => b.n - a.n), out = [];
  for (const a of L) { const c = [a.x / a.n, a.y / a.n, a.z / a.n], o = out.find(b => Math.hypot(b.c[0] - c[0], b.c[1] - c[1], b.c[2] - c[2]) < AC * 2.5);
    if (o) { const n = o.n + a.n; for (let e = 0; e < 3; e++) o.c[e] = (o.c[e] * o.n + c[e] * a.n) / n; o.n = n; o.sum += a.sum; if (Math.abs(a.max) > Math.abs(o.max)) o.max = a.max; o.r = Math.max(o.r, AC); continue; }
    if (out.length < 12) out.push({c, n:a.n, sum:a.sum, max:a.max, r:AC}); }
  return out.sort((a, b) => b.n - a.n).slice(0, 5).map(a => ({...a, mean:a.sum / a.n}));
}

function pcEls(E) { // per element: points whose nearest model face belongs to it
  return [...E.values()].filter(e => e.n >= 5 && meshByKey.has(e.k)).map(e => ({k:e.k, n:e.n, mean:e.sum / e.n, max:e.max, ok:e.ok / e.n})); }
const pcNm = new Map();
function pcElName(k) { const m = meshByKey.get(k); if (!m) return {name:'(not loaded)', cls:''}; const o = pcNm.get(k); if (o?.m === m) return o; let r = {}; try { r = elRec(m.userData.L, m.userData.id) || {}; } catch {} const v = {m, name:r.name || r.cls || '#' + m.userData.id, cls:r.cls || '', guid:r.guid || '', L:m.userData.L, id:m.userData.id}; pcNm.set(k, v); return v; }
const PCSORT = {name:e => pcElName(e.k).name.toLowerCase(), n:e => -e.n, mean:e => -Math.abs(e.mean), max:e => -Math.abs(e.max), ok:e => e.ok};
function pcElsSorted(d) { const f = PCSORT[PC.esort] || PCSORT.max, v = new Map(d.els.map(e => [e, f(e)])); return [...d.els].sort((a, b) => { const x = v.get(a), y = v.get(b); return (x < y ? -1 : x > y ? 1 : 0) * PC.edir; }); }
function pcElBand(e, tol) { const a = Math.abs(e.mean); return a <= tol && e.ok >= 0.5 ? 0 : a <= 3 * tol ? 1 : 2; }

function pcElColour() { // colour the elements: green mean within tolerance, amber within 3×, red further; the rest greyed
  const d = R3.ov.cloud?.dev; if (!d?.els.length) return; r3Over.clear(); r3OverWhy = 'dev'; const M = [matPass, matWip, matFail];
  for (const e of d.els) if (meshByKey.has(e.k)) r3Over.set(e.k, M[pcElBand(e, d.tol)]);
  r3Ghost = true; paint(); r3ChipUi(); toast(d.els.length + ' elements coloured by their mean deviation'); }

function pcElHtml(d) { if (!d.els?.length) return ''; const sel2 = () => '<select id="r3pcesort" style="width:auto">' + [['max', 'Largest deviation'], ['mean', 'Mean deviation'], ['ok', 'Least in tolerance'], ['n', 'Most points'], ['name', 'Name']].map(([k, l]) => '<option value="' + k + '"' + (PC.esort === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>'; const sg = v => (v > 0 ? '+' : '') + fmtLen(v), all = pcElsSorted(d), rows = all.slice(0, PC.eall ? 500 : 30), cl = ['r3good', 'r3warn', 'r3bad'];
  const th = (k, l, t, w) => '<th data-r3pcsort="' + k + '" title="' + t + '" style="cursor:pointer;width:' + w + ';text-align:' + (k === 'name' ? 'left' : 'right') + ';padding:2px 3px;white-space:nowrap;overflow:hidden">' + l + (PC.esort === k ? (PC.edir > 0 ? ' ▾' : ' ▴') : '') + '</th>';
  return '<p style="margin:8px 0 2px"><b>By element</b> <span class="mute">(' + d.els.length + ' elements with points nearest them; click a row to zoom)</span></p>' +
    '<div class="r3row"><label class="mute">Sort ' + sel2() + '</label><button data-r3pc="elcol" title="Green: mean within tolerance, amber: within 3×, red: further. Other elements greyed">Colour elements</button></div><div class="r3row"><button data-r3pc="elcsv" title="Every element with its deviation, for Excel">Save CSV</button><button data-r3pc="elbcf" title="One BCF topic per element out of tolerance (worst first), each with its own view and picture, for Revizto, BIMcollab or Navisworks">BCF of worst</button><select id="r3pcbcfn" style="width:auto" title="How many topics">' + [10, 25, 50].map(n => '<option' + (PC.bcfN === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></div>' +
    '<div style="max-height:260px;overflow:auto"><table class="r3mono" style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:11px"><thead><tr>' + th('name', 'Element', 'Sort by name', 'auto') + th('mean', 'Mean', 'Average signed deviation (+ in front, − behind)', '25%') + th('max', 'Max', 'Largest deviation', '25%') + th('ok', 'OK', 'Share of its points within tolerance', '13%') + '<th style="width:26px"></th></tr></thead><tbody>' +
    rows.map(e => { const nm = pcElName(e.k); return '<tr data-r3pcel="' + esc(e.k) + '" style="cursor:pointer" title="' + esc(nm.name + ' · ' + nm.cls + ' · ' + e.n.toLocaleString() + ' points' + (nm.guid ? ' · ' + nm.guid : '')) + '"><td style="padding:1px 3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(nm.name) + '</td><td style="text-align:right;padding:1px 3px;overflow:hidden;white-space:nowrap" class="' + cl[pcElBand(e, d.tol)] + '">' + sg(e.mean) + '</td><td style="text-align:right;padding:1px 3px;overflow:hidden;white-space:nowrap">' + sg(e.max) + '</td><td style="text-align:right;padding:1px 3px">' + Math.round(100 * e.ok) + '%</td><td style="padding:0"><button class="ic" style="padding:0 2px;min-height:0" data-r3pc="elcmt" data-k="' + esc(e.k) + '" title="' + (e.cmt ? 'Comment #' + e.cmt + ' saved' : 'Save as a comment with this view') + '">' + (e.cmt ? '#' + e.cmt : '💬') + '</button></td></tr>'; }).join('') +
    '</tbody></table></div>' + (all.length > 30 ? '<div class="r3row"><button data-r3pc="elall">' + (PC.eall ? 'Show fewer' : 'Show all ' + Math.min(all.length, 500)) + '</button></div>' : ''); }

function pcElShow(k) { if (!meshByKey.has(k)) return toast('That element is no longer loaded'); setSel([k]); fitBox(boxOf([k])); }

async function pcElComment(k) {
  const c = R3.ov.cloud, d = c?.dev, e = d?.els.find(x => x.k === k); if (!e || !ensureDb()) return; const nm = pcElName(k), L = nm.L; if (!L) return toast('That element is no longer loaded'); if (!L.doc.id) return toast('Comments need a model saved in the library');
  pcElShow(k); await sleep(450);
  let images = []; try { const b = await captureCanvas('image/jpeg', 0.9); if (b && assets) { const a = await assets.upload(b); images = [{assetId:a.id, name:'deviation.jpg'}]; } } catch {}
  const sg = v => (v > 0 ? '+' : '') + fmtLen(v), rec = elRec(L, nm.id), els = [rec];
  const text = 'Point cloud deviation: ' + nm.name + ' [' + nm.cls + ', ' + (L.doc.name || '') + ' V' + L.n + ', GUID ' + nm.guid + ']: mean ' + sg(e.mean) + ', max ' + sg(e.max) + ', ' + Math.round(100 * e.ok) + '% of ' + e.n.toLocaleString() + ' points within ' + fmtLen(d.tol) + ' (cloud ' + c.name + '; + in front of the model, − behind). Please check.';
  const n = Math.max(nextN(L.doc.id), L === active ? comments.reduce((m, x) => Math.max(m, x.n || 0), 0) + 1 : 0);
  try {
    await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver?.fileName || '', n, text, status:'open', images, elements:els, elementCount:1,
      camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, pcDev:{cloud:c.name, guid:nm.guid, points:e.n, meanMm:+(e.mean * 1000).toFixed(1), maxMm:+(e.max * 1000).toFixed(1), withinPct:+(100 * e.ok).toFixed(1), tolMm:+(d.tol * 1000).toFixed(1)}, createdAt:nowISO()});
    e.cmt = n; toast('Saved as comment #' + n + ' on ' + (L.doc.name || 'the model')); r3Rerender('ovl');
  } catch (err) { toast('Could not save: ' + err.message); }
}

function pcReport() { const c = R3.ov.cloud, d = c?.dev; if (!d) return ''; const n = Math.max(1, d.done), pc = v => (100 * v / n).toFixed(1) + '%';
  return [d.scan ? 'Scan change report' : 'Point cloud deviation report', ...(d.scan ? ['Compared with scan: ' + d.scan] : []), 'Cloud: ' + c.name + ' (' + c.n.toLocaleString() + ' points shown' + (d.crop ? ', cropped' : '') + ')', 'Model: ' + (pcRef()?.doc?.name || ''), 'Tolerance: ' + fmtLen(d.tol), 'Checked: ' + d.done.toLocaleString() + ' points',
    'Within tolerance: ' + pc(d.within), 'Within 3× tolerance: ' + pc(d.near), 'Further: ' + pc(d.out), 'No model face nearby: ' + pc(d.far),
    ...(d.filt ? ['Filtered: hidden classes / intensity left out'] : []), 'Worst elements (by largest deviation):', ...[...(d.els || [])].sort((a, b) => Math.abs(b.max) - Math.abs(a.max)).slice(0, 10).map((e, i) => { const nm = pcElName(e.k); return '  ' + (i + 1) + '. ' + nm.name + ' [' + nm.cls + (nm.guid ? ', ' + nm.guid : '') + ']: mean ' + (e.mean > 0 ? '+' : '') + fmtLen(e.mean) + ', max ' + (e.max > 0 ? '+' : '') + fmtLen(e.max) + ', ' + Math.round(100 * e.ok) + '% within (' + e.n.toLocaleString() + ' points)'; }),
    'Worst areas:', ...(d.areas || []).map((a, i) => '  ' + (i + 1) + '. ' + a.n.toLocaleString() + ' points out, worst ' + (a.max > 0 ? '+' : '') + fmtLen(a.max) + ', average ' + (a.mean > 0 ? '+' : '') + fmtLen(a.mean) + ' (+ in front of the model, − behind)')].join('\n'); }

async function r3CloudDeviation() {
  const c = R3.ov.cloud; if (!c) return; const run = ++PC.run, tol = Math.max(0.001, +R3.ov.tol || 0.03), cell = Math.max(tol * 6, 0.2), H = new Map(), tris = [], nrm = [], tk = [];
  const cb = pcWorldBox().expandByScalar(cell), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), tb = new THREE.Box3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const L of r3VL().filter(L => L.visible)) for (const m of L.meshes.values()) { if (!m.visible || !m.userData.wb?.intersectsBox(cb)) continue; m.updateMatrixWorld();
    const p = m.geometry.attributes.position, ix = m.geometry.index?.array; if (!ix) continue;
    for (let i = 0; i < ix.length; i += 3) { if (tris.length > 9e6) break; a.fromBufferAttribute(p, ix[i]).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(p, ix[i + 1]).applyMatrix4(m.matrixWorld); d.fromBufferAttribute(p, ix[i + 2]).applyMatrix4(m.matrixWorld);
      tb.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(d); if (!tb.intersectsBox(cb)) continue;
      const t = tris.length; tris.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z); e1.subVectors(b, a).cross(e2.subVectors(d, a)).normalize(); nrm.push(e1.x, e1.y, e1.z); tk.push(m.userData.key);
      const x0 = Math.floor(tb.min.x / cell), x1 = Math.floor(tb.max.x / cell), y0 = Math.floor(tb.min.y / cell), y1 = Math.floor(tb.max.y / cell), z0 = Math.floor(tb.min.z / cell), z1 = Math.floor(tb.max.z / cell);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 4096) continue;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = x + ',' + y + ',' + z; let l = H.get(k); if (!l) H.set(k, l = []); l.push(t); } } }
  if (!tris.length) return toast('No visible model near the point cloud');
  const st = c.dev = R3.ov.dev = {within:0, near:0, out:0, far:0, done:0, tol, busy:true, stale:false, filt:pcFiltOn(), els:[], at:nowISO()}, E = new Map(); for (const L of c.leaves) { L.dev.fill(1e9); L.obj.geometry.attributes.pdev.needsUpdate = true; }
  PC.mode = 'dev'; pcRecolor(); r3Rerender('ovl');
  const T = new THREE.Triangle(), q = new THREE.Vector3(), cp = new THREE.Vector3(), bp = new THREE.Vector3(), Mw = c.obj.matrixWorld, total = c.n; let t0 = performance.now();
  const PASSES = 16, crop = PC.U.uCrop.value ? new THREE.Box3(PC.U.uCMin.value.clone(), PC.U.uCMax.value.clone()) : null, AC = Math.max(0.5, tol * 20), A = new Map(); st.crop = !!crop;
  for (let ps = 0; ps < PASSES; ps++) {
    for (const L of c.leaves) { const pos = L.obj.geometry.attributes.position, i0 = Math.floor(L.n * ps / PASSES), i1 = Math.floor(L.n * (ps + 1) / PASSES);
      for (let i = i0; i < i1; i++) { q.fromBufferAttribute(pos, i).applyMatrix4(Mw); if (L.hid[i] || (crop && !crop.containsPoint(q))) { L.dev[i] = 1e9; continue; } const cx = Math.floor(q.x / cell), cy = Math.floor(q.y / cell), cz = Math.floor(q.z / cell); let best = Infinity, bt = -1;
        for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) { const l = H.get(x + ',' + y + ',' + z); if (!l) continue;
          for (const t of l) { T.a.fromArray(tris, t); T.b.fromArray(tris, t + 3); T.c.fromArray(tris, t + 6); T.closestPointToPoint(q, cp); const dd = cp.distanceToSquared(q); if (dd < best) { best = dd; bt = t; bp.copy(cp); } } }
        let dv; if (bt < 0) { dv = 1e6; st.far++; } else { const n3 = bt / 3, sg = (q.x - bp.x) * nrm[n3] + (q.y - bp.y) * nrm[n3 + 1] + (q.z - bp.z) * nrm[n3 + 2] < 0 ? -1 : 1, dist = Math.sqrt(best); dv = sg * dist; { const ek = tk[bt / 9]; let s2 = E.get(ek); if (!s2) E.set(ek, s2 = {k:ek, n:0, ok:0, sum:0, max:0}); s2.n++; s2.sum += dv; if (dist <= tol) s2.ok++; if (dist > Math.abs(s2.max)) s2.max = dv; } if (dist > tol) { const k = Math.floor(q.x / AC) + ',' + Math.floor(q.y / AC) + ',' + Math.floor(q.z / AC); let a = A.get(k); if (!a) A.set(k, a = {n:0, x:0, y:0, z:0, max:0, sum:0}); a.n++; a.x += q.x; a.y += q.y; a.z += q.z; a.sum += dv; if (dist > Math.abs(a.max)) a.max = dv; } if (dist <= tol) st.within++; else if (dist <= tol * 3) st.near++; else st.out++; }
        L.dev[i] = dv; st.done++;
        if ((st.done & 1023) === 0 && performance.now() - t0 > 40) { await pcYield(); if (run !== PC.run || R3.ov.cloud !== c) return; t0 = performance.now(); } }
      L.obj.geometry.attributes.pdev.needsUpdate = true; }
    st.areas = pcAreas(A, AC); st.els = pcEls(E); pcProg('Checking deviation', st.done / total); if (PC.mode === 'dev') pcRecolor(); r3Rerender('ovl'); await pcYield(); if (run !== PC.run || R3.ov.cloud !== c) return; }
  st.busy = false; PC.busy = ''; r3Rerender('ovl');
}


/* ---------- align the cloud to the model from picked point pairs (cloud point, then the same point on the model) ---------- */
function pcSolve(P, level) { // P: [{c:[x,y,z] world now, m:[x,y,z] world target}] → {T: Matrix4 (world), err:[per pair], rms}
  const n = P.length, cc = [0, 0, 0], cm = [0, 0, 0]; for (const q of P) for (let e = 0; e < 3; e++) { cc[e] += q.c[e] / n; cm[e] += q.m[e] / n; }
  const R = new THREE.Matrix4();
  if (level) { let sn = 0, cs = 0; for (const q of P) { const ax = q.c[0] - cc[0], az = q.c[2] - cc[2], bx = q.m[0] - cm[0], bz = q.m[2] - cm[2]; cs += ax * bx + az * bz; sn += az * bx - ax * bz; }
    R.makeRotationY(n > 1 ? Math.atan2(sn, cs) : 0); }
  else { const S = Array.from({length:3}, () => [0, 0, 0]); for (const q of P) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += (q.c[i] - cc[i]) * (q.m[j] - cm[j]);
    const [[a, b, c], [d, e, f], [g, h, k]] = S, N = [[a + e + k, f - h, g - c, b - d], [f - h, a - e - k, b + d, g + c], [g - c, b + d, -a + e - k, f + h], [b - d, g + c, f + h, -a - e + k]];
    // largest eigenvector of the symmetric 4×4 (Horn's method), by Jacobi sweeps
    const A = N.map(r => r.slice()), V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    for (let sw = 0; sw < 60; sw++) { let off = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) off += A[i][j] ** 2; if (off < 1e-22) break;
      for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) { if (Math.abs(A[p][q]) < 1e-30) continue; const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), co = 1 / Math.sqrt(t * t + 1), si = t * co;
        for (let r = 0; r < 4; r++) { const x = A[r][p], y = A[r][q]; A[r][p] = co * x - si * y; A[r][q] = si * x + co * y; }
        for (let r = 0; r < 4; r++) { const x = A[p][r], y = A[q][r]; A[p][r] = co * x - si * y; A[q][r] = si * x + co * y; }
        for (let r = 0; r < 4; r++) { const x = V[r][p], y = V[r][q]; V[r][p] = co * x - si * y; V[r][q] = si * x + co * y; } } }
    let best = 0; for (let i = 1; i < 4; i++) if (A[i][i] > A[best][best]) best = i;
    R.makeRotationFromQuaternion(new THREE.Quaternion(V[1][best], V[2][best], V[3][best], V[0][best]).normalize()); }
  const rc = new THREE.Vector3(...cc).applyMatrix4(R), T = new THREE.Matrix4().makeTranslation(cm[0] - rc.x, cm[1] - rc.y, cm[2] - rc.z).multiply(R);
  const err = P.map(q => new THREE.Vector3(...q.c).applyMatrix4(T).distanceTo(new THREE.Vector3(...q.m)));
  return {T, err, rms:Math.sqrt(err.reduce((t, x) => t + x * x, 0) / Math.max(1, n))};
}

const pcAlMin = () => PC.al?.level ? 2 : 3;
function pcAlFit() { const a = PC.al; a.fit = a.pairs.length >= pcAlMin() ? pcSolve(a.pairs, a.level) : null; pcAlDraw(); }

function pcAlDraw() { // markers: cloud picks orange, model picks blue, a line between each pair
  const a = PC.al; if (!a) return; if (a.g) { scene.remove(a.g); a.g.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); a.g = null; } if (!a.on) return redraw();
  const P = [], C = [], Lp = [], O = [0.85, 0.47, 0.02], B = [0.15, 0.39, 0.92];
  for (const q of a.pairs) { P.push(...q.c, ...q.m); C.push(...O, ...B); Lp.push(...q.c, ...q.m); } if (a.pend) { P.push(...a.pend); C.push(...O); }
  const g = new THREE.Group(); g.name = 'r3pcalign';
  if (P.length) { const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.add(new THREE.Points(pg, new THREE.PointsMaterial({size:9, sizeAttenuation:false, vertexColors:true, depthTest:false, transparent:true}))); }
  if (Lp.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(Lp, 3)); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({color:0xe11d48, depthTest:false, transparent:true}))); }
  for (const o of g.children) { o.renderOrder = 999; o.frustumCulled = false; } a.g = g; scene.add(g); redraw();
}

function pcAlStart() { if (!R3.ov.cloud) return; setMeasure?.(null); PC.al = {on:true, wait:'cloud', pairs:[], pend:null, level:PC.al?.level ?? true, fit:null, g:PC.al?.g || null}; pcAlDraw(); toast('Click a point on the cloud, then the same point on the model'); r3Rerender('ovl'); }
function pcAlStop() { if (!PC.al) return; PC.al.on = false; PC.al.wait = null; PC.al.pend = null; pcAlDraw(); SNAP.hide(); r3Rerender('ovl'); }

function pcAlPick(x, y) { // the cloud point (cloud only) or the model point (model only, with model snaps)
  if (PC.al.wait === 'cloud') { const was = snapOpt.p; snapOpt.p = true; try { return snapCloud(x, y); } finally { snapOpt.p = was; } }
  return modelSnapAt(x, y);
}

function pcSetNudge(c, m) { if (R3.ov.cloud !== c) return; c.nudge = m ? m.clone() : null; r3CloudPlace(); pcAlKeep(c); r3Rerender('ovl'); }

function pcAlApply() {
  const a = PC.al, c = R3.ov.cloud; if (!a?.fit || !c) return; const before = c.nudge ? c.nudge.clone() : null, after = a.fit.T.clone().multiply(before || new THREE.Matrix4()), rms = a.fit.rms, n = a.pairs.length;
  pcSetNudge(c, after); pushUndo('Align point cloud', () => pcSetNudge(c, before), () => pcSetNudge(c, after)); pcAlStop();
  toast('Aligned with ' + n + ' pairs, average error ' + fmtLen(rms));
}

async function pcAlKeep(c) { // the position is kept on the model: by cloud file name, and in the saved cloud's place
  const L = pcRef(), id = L?.doc?.id; if (!id) return; const nudge = c.nudge ? c.nudge.toArray() : null, map = {...(L.doc.pcAlign || {})}; if (nudge) map[c.name] = {nudge, at:nowISO()}; else delete map[c.name];
  L.doc.pcAlign = map; const up = {pcAlign:map};
  if (L.doc.pcloud?.name === c.name) { L.doc.pcloud = {...L.doc.pcloud, place:{...(L.doc.pcloud.place || {}), nudge}}; up.pcloud = L.doc.pcloud; }
  try { const rec = await pcIdb('readonly', s => s.get('m:' + id)); if (rec && rec.name === c.name) { rec.place = {...(rec.place || {}), nudge}; await pcIdb('readwrite', s => s.put(rec, 'm:' + id)); } } catch {}
  if (db && R3.me?.edit !== false) try { await db.doc('models/' + id).update({...up, updatedAt:nowISO()}); } catch (err) { console.warn('point cloud position not saved', err); }
}

function pcAlHtml(c) {
  const a = PC.al; if (!a?.on) return '<div class="r3row"><button data-r3pc="alstart" title="Pick points on the cloud and the same points on the model; the cloud moves to fit them best">Align by points</button><button data-r3pc="onto" title="A rough move by the boxes of the cloud and the model, only for a cloud that sits far away in its own coordinates">Move onto model (rough)</button></div>';
  const P = a.pairs, f = a.fit, m = pcAlMin();
  return '<div class="r3box" style="position:static;margin:6px 0;padding:8px"><b>Align by points</b><p class="mute" style="margin:4px 0">' + (a.wait === 'cloud' ? 'Click a point on the <b style="color:#d97706">cloud</b>' : 'Now click the same point on the <b style="color:#2563eb">model</b>') + '. Pick corners far apart; ' + m + ' pairs or more. Esc cancels.</p>' +
    (P.length ? '<div class="r3mono" style="display:grid;gap:2px;margin:4px 0">' + P.map((q, i) => '<div class="r3row" style="margin:0">Pair ' + (i + 1) + ' ' + (f ? '<span class="' + (f.err[i] > 3 * Math.max(f.rms, 0.002) ? 'r3bad' : f.err[i] > 0.02 ? 'r3warn' : 'r3good') + '">' + fmtLen(f.err[i]) + '</span>' : '<span class="mute">set</span>') + '<button class="ic" data-r3pc="aldel" data-i="' + i + '" title="Remove this pair">✕</button></div>').join('') + '</div>' : '') +
    (f ? '<p style="margin:4px 0">Average error (RMS) <b>' + fmtLen(f.rms) + '</b></p>' : '<p class="mute" style="margin:4px 0">' + P.length + ' of ' + m + ' pairs</p>') +
    '<div class="r3row"><label class="chk" title="Turn about the vertical only, so a levelled scan stays level (2 pairs are enough)"><input type="checkbox" id="r3pclevel"' + (a.level ? ' checked' : '') + '> Keep level</label></div>' +
    '<div class="r3row"><button data-r3pc="alapply" class="on"' + (f ? '' : ' disabled') + '>Align</button><button data-r3pc="alundo"' + (P.length || a.pend ? '' : ' disabled') + '>Undo pick</button><button data-r3pc="alstop">Cancel</button></div></div>';
}

function wire_pc_align() {
  stage.addEventListener('pointerdown', e => {
    const a = PC.al; if (!a?.wait || !R3.ov.cloud || e.button !== 0 || e.target.closest?.('.r3box,button,input,select,label')) return; e.preventDefault(); e.stopPropagation();
    const s = pcAlPick(e.clientX, e.clientY); if (!s) return toast(a.wait === 'cloud' ? 'No cloud point there: zoom in, or untick Model' : 'Click on the model');
    if (a.wait === 'cloud') { a.pend = s.p.toArray(); a.wait = 'model'; }
    else { a.pairs.push({c:a.pend, m:s.p.toArray()}); a.pend = null; a.wait = 'cloud'; pcAlFit(); }
    pcAlDraw(); SNAP.hide(); r3Rerender('ovl');
  }, true);
  stage.addEventListener('pointermove', e => { const a = PC.al; if (!a?.wait || e.buttons || !R3.ov.cloud) return; const s = pcAlPick(e.clientX, e.clientY); s ? SNAP.show(s) : SNAP.hide(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && PC.al?.on) pcAlStop(); });
}

/* ---------- crop box and slice: points outside a world box are not drawn (shader), measured or snapped ---------- */
const PCAX = ['x', 'y', 'z'], PCAXN = ['Across X', 'Plan (height)', 'Across Y'];
function pcCropBox() { const c = R3.ov.cloud; if (!c) return null; const wb = pcWorldBox(), lo = wb.min.toArray(), hi = wb.max.toArray(), mn = [...lo], mx = [...hi];
  if (PC.crop.on) for (let e = 0; e < 3; e++) { const w = hi[e] - lo[e]; mn[e] = lo[e] + w * PC.crop.lo[e]; mx[e] = lo[e] + w * PC.crop.hi[e]; }
  if (PC.slice.on) { const e = PC.slice.axis, at = PC.slice.at ?? (lo[e] + hi[e]) / 2, h = Math.max(0.001, +PC.slice.th || 0.1) / 2; mn[e] = Math.max(mn[e], at - h); mx[e] = Math.min(mx[e], at + h); }
  return {mn, mx, lo, hi}; }
const pcCropped = (p, h) => !!(h?.object?.userData.pcL?.hid[h.index]) || PC?.U.uCrop.value > 0 && (p.x < PC.U.uCMin.value.x || p.y < PC.U.uCMin.value.y || p.z < PC.U.uCMin.value.z || p.x > PC.U.uCMax.value.x || p.y > PC.U.uCMax.value.y || p.z > PC.U.uCMax.value.z); // used by the snap engine
function pcCropApply() { const b = (PC.crop.on || PC.slice.on) && pcCropBox(); PC.U.uCrop.value = b ? 1 : 0; if (b) { PC.U.uCMin.value.fromArray(b.mn); PC.U.uCMax.value.fromArray(b.mx); } redraw(); }
function pcStoreys() { const L = pcRef(); if (!L) return []; let g = null; try { g = gridCache.get(L.k) || readGrids(L.modelID); } catch { return []; }
  const M = L.group.matrixWorld.clone().multiply(L.coord).multiply(C_IFC); return (g?.storeys || []).map(s => ({name:s.name, y:new THREE.Vector3(0, 0, s.z).applyMatrix4(M).y})); }
function pcSliceLook() { setView(['right', 'top', 'front'][PC.slice.axis]); }

function pcCropHtml() {
  const b = pcCropBox(); if (!b) return ''; const r = (id, v) => '<input type="range" id="' + id + '" title="' + (id[5] === 'l' ? 'From' : 'To') + '" min="0" max="1000" value="' + Math.round(v * 1000) + '" style="flex:1 1 70px;min-width:50px">';
  let h = '<p class="r3pcsub">Crop and slice</p><div class="r3row"><label class="chk" title="Show only the points inside a box"><input type="checkbox" id="r3pccrop"' + (PC.crop.on ? ' checked' : '') + '> Crop box</label><label class="chk" title="Show a thin slab of the cloud, like a plan or section cut"><input type="checkbox" id="r3pcslice"' + (PC.slice.on ? ' checked' : '') + '> Slice</label>' + (PC.crop.on || PC.slice.on ? '<button data-r3pc="cropreset">Reset</button>' : '') + '</div>';
  if (PC.crop.on) h += ['X', 'Height', 'Y'].map((n, e) => '<div class="r3row" style="margin:2px 0"><span class="mute" style="width:46px">' + n + '</span>' + r('r3pccl' + e, PC.crop.lo[e]) + r('r3pcch' + e, PC.crop.hi[e]) + '</div>').join('');
  if (PC.slice.on) { const e = PC.slice.axis, at = PC.slice.at ?? (b.lo[e] + b.hi[e]) / 2, st = e === 1 ? pcStoreys() : [];
    h += '<div class="r3row"><label class="mute">Slice ' + '<select id="r3pcsax" style="width:auto">' + PCAXN.map((n, i) => '<option value="' + i + '"' + (i === e ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label><label class="mute">Thickness (m) <input id="r3pcsth" type="number" min="0.005" step="0.01" value="' + PC.slice.th + '" style="width:64px;flex:none"></label></div>' +
      '<div class="r3row"><input type="range" id="r3pcsat" min="' + b.lo[e] + '" max="' + b.hi[e] + '" step="' + Math.max(0.001, (b.hi[e] - b.lo[e]) / 1000) + '" value="' + at + '" style="flex:1"><span class="mute" id="r3pcsatv">' + fmtLen(at - b.lo[e]) + ' from ' + (e === 1 ? 'the bottom' : 'the edge') + '</span></div>' +
      '<div class="r3row">' + (st.length ? '<label class="mute">At storey <select id="r3pcsst" style="width:auto"><option value="">…</option>' + st.map(s => '<option value="' + s.y + '">' + esc(s.name) + '</option>').join('') + '</select></label>' : '') + '<button data-r3pc="slook">Look straight at it</button></div>'; }
  return h;
}

function pcAreasHtml(d) { if (!d.areas?.length) return ''; const sg = v => (v > 0 ? '+' : '') + fmtLen(v);
  return '<p style="margin:6px 0 2px"><b>Worst areas</b> <span class="mute">(most points out of tolerance)</span></p>' + d.areas.map((a, i) => '<div class="r3row" style="margin:1px 0"><span>' + (i + 1) + '. ' + a.n.toLocaleString() + ' pts, worst <span class="' + (a.max > 0 ? 'r3bad' : '') + '">' + sg(a.max) + '</span>, avg ' + sg(a.mean) + '</span><button class="ic" data-r3pc="area" data-i="' + i + '">Zoom</button></div>').join('') + '<div class="r3row"><button data-r3pc="report" title="Copy a short text report to paste in an email or comment">Copy report</button></div>'; }

/* ---------- scan stations: jump to where each scan stood and look around; E57 spherical panoramas drawn as a photo bubble ---------- */
function pcStWorld(c, t) { c.obj.updateMatrixWorld(true); return new THREE.Vector3(...t).applyMatrix4(c.obj.matrixWorld); }
function pcStMarks(c) { // small orange dots where the scanner stood
  if (c.stObj) { c.obj.remove(c.stObj); c.stObj.geometry.dispose(); c.stObj.material.dispose(); c.stObj = null; } if (!c.stations?.length || !PC.stShow) return redraw();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.stations.flatMap(x => x.t), 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({color:0xf97316, size:11, sizeAttenuation:false, depthTest:false, transparent:true})); o.renderOrder = 997; o.frustumCulled = false; o.name = 'r3pcst'; c.stObj = o; c.obj.add(o); redraw(); }
function pcPanoDrop() { const p = PC.pano; if (!p) return; p.mesh.parent?.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.map?.dispose(); p.mesh.material.dispose(); PC.pano = null; redraw(); }
async function pcPanoMake(c, st) { // sphere around the scanner, mapped from the E57 spherical image (left edge at +azimuth span/2, top at +elevation span/2)
  const P = st.pano, maxT = Math.min(8192, renderer.capabilities.maxTextureSize || 4096), k = Math.min(1, maxT / Math.max(1, P.w || 1));
  const bmp = await createImageBitmap(new Blob([P.bytes], {type:P.type}), k < 1 ? {resizeWidth:Math.round(P.w * k), resizeHeight:Math.round((P.h || P.w / 2) * k), resizeQuality:'high'} : {});
  const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const azS = Math.min(2 * Math.PI, (P.pw * P.w) || 2 * Math.PI), elS = Math.min(Math.PI, (P.ph * P.h) || Math.PI), W = 96, H = 48, r = 3, pos = [], uv = [], ix = [];
  const [qw, qx, qy, qz] = P.q, q = new THREE.Quaternion(qx, qy, qz, qw).normalize(), v = new THREE.Vector3();
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { const u = i / W, t = j / H, az = azS / 2 - u * azS, el = elS / 2 - t * elS;
    v.set(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)).applyQuaternion(q).multiplyScalar(r); pos.push(v.x + P.t[0], v.y + P.t[1], v.z + P.t[2]); uv.push(u, t); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i, b = a + 1, d = a + W + 1, e = d + 1; ix.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({map:tex, side:THREE.DoubleSide, depthTest:false, depthWrite:false, transparent:true, opacity:PC.po})); m.renderOrder = 998; m.frustumCulled = false; m.name = 'r3pcpano';
  return m; }
async function pcStGo(i) {
  const c = R3.ov.cloud, st = c?.stations?.[i]; if (!st) return; pcPanoDrop(); PC.st = i;
  const p = pcStWorld(c, st.t), dir = new THREE.Vector3().subVectors(controls.target, camera.position); dir.y = 0; if (dir.lengthSq() < 1e-9) dir.set(0, 0, -1); dir.normalize();
  flyTo(p, p.clone().addScaledVector(dir, 2), 300); try { navSet('look'); } catch {}
  if (st.pano && PC.pon) { try { const m = await pcPanoMake(c, st); if (R3.ov.cloud !== c || PC.st !== i) { m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); return; } c.obj.add(m); PC.pano = {mesh:m, at:p, i}; redraw(); } catch (err) { toast('Could not show the panorama: ' + err.message); } }
  r3Rerender('ovl'); }
function pcPanoFollow() { const p = PC.pano; if (!p) return; const near = camera.position.distanceTo(p.at) < 0.3; if (p.mesh.visible !== near) { p.mesh.visible = near; setTimeout(() => r3Rerender('ovl'), 0); } }
function pcStHtml(c) { if (!c.stations?.length) return ''; const at = PC.st, P = PC.pano;
  return '<div class="r3row"><label class="chk"><input type="checkbox" id="r3pcstshow"' + (PC.stShow ? ' checked' : '') + '> Show stations</label>' + (c.stations.some(x => x.pano) ? '<label class="chk" title="Show the scanner\'s photo around you at a station"><input type="checkbox" id="r3pcpon"' + (PC.pon ? ' checked' : '') + '> Panoramas</label>' : '') + '</div>' +
    '<div style="max-height:150px;overflow:auto">' + c.stations.map((x, i) => '<div class="r3row" style="margin:1px 0"><span' + (i === at ? ' style="font-weight:600"' : '') + '>' + esc(x.name) + (x.pano ? ' <span class="mute" title="Has a panorama">📷</span>' : '') + '</span><button class="ic" data-r3pc="stgo" data-i="' + i + '" title="Stand where this scan was taken and look around">Go</button></div>').join('') + '</div>' +
    (at != null && c.stations[at] ? '<div class="r3row"><button data-r3pc="stprev"' + (at > 0 ? '' : ' disabled') + '>◀ Previous</button><button data-r3pc="stnext"' + (at < c.stations.length - 1 ? '' : ' disabled') + '>Next ▶</button><button data-r3pc="stleave">Leave</button></div>' : '') +
    (P ? '<div class="r3row"><label class="mute">Photo <input type="range" id="r3pcpo" min="0" max="100" value="' + Math.round(PC.po * 100) + '" style="width:90px;flex:none" title="Fade the photo to see the model and the cloud through it"></label>' + (P.mesh.visible ? '' : '<span class="mute">Hidden while you are away from the station</span><button data-r3pc="stback">Back</button>') + '</div>' : '') +
    '<p class="mute" style="margin:2px 0 4px">Drag to look around (Look mode). ' + (c.stations.some(x => x.pano) ? 'Panoramas come from the E57 file and are not kept when the cloud is saved for other devices.' : 'This file has no panoramas.') + '</p>'; }

/* ---------- per element: CSV and BCF issues for the worst ---------- */
/* for the clash tool's "Scan vs model" test: elements off the scan by tol (m), running the deviation check first when needed */
async function pcScanClashEls(tol, stopped, msg) {
  const c = R3.ov?.cloud; if (!c) throw new Error('Load a point cloud first (Analyse › Site overlay › Point cloud)');
  let d = c.dev; if (!d || d.busy || d.stale || d.scan || !d.els?.length || Math.abs(d.tol - tol) > 1e-6) { R3.ov.tol = tol; msg('Checking the point cloud against the model…'); await r3CloudDeviation(); d = c.dev; if (!d || d.busy || stopped()) return null; }
  return {cloud:c.name, tol, els:(d.els || []).filter(e => pcElBand(e, tol) > 0)}; }

function pcElCsv() {
  const c = R3.ov.cloud, d = c?.dev; if (!d?.els?.length) return; const B = ['within', 'near', 'out'];
  const rows = [['Element', 'IFC class', 'GUID', 'Model', 'Points', 'Mean (m)', 'Max (m)', 'Within tolerance %', 'Band', 'Tolerance (m)', 'Cloud']];
  for (const e of [...d.els].sort((a, b) => Math.abs(b.max) - Math.abs(a.max))) { const nm = pcElName(e.k); rows.push([nm.name, nm.cls, nm.guid, (nm.L?.doc.name || '') + (nm.L ? ' V' + nm.L.n : ''), e.n, e.mean.toFixed(4), e.max.toFixed(4), (100 * e.ok).toFixed(1), B[pcElBand(e, d.tol)], d.tol, c.name]); }
  const txt = toCsv(rows);
  saveFile(fnSafe('Deviation by element_' + c.name.replace(/\.[^.]+$/, '')) + '_' + today() + '.csv', txt, 'text/csv').then(ok => ok && toast(d.els.length + ' elements saved as CSV')); }
async function pcElBcf(n) { // one BCF topic per worst element, with its own view and a snapshot
  const c = R3.ov.cloud, d = c?.dev; if (!d?.els?.length) return; const sg = v => (v > 0 ? '+' : '') + fmtLen(v), dir = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
  const worst = [...d.els].filter(e => pcElBand(e, d.tol) > 0).sort((a, b) => Math.abs(b.max) - Math.abs(a.max)).slice(0, n); if (!worst.length) return toast('No element is out of tolerance');
  const list = worst.map((e, i) => { const nm = pcElName(e.k), L = nm.L, b = boxOf([e.k]), ctr = b.getCenter(new THREE.Vector3()), r = Math.max(0.5, b.getSize(new THREE.Vector3()).length() * 0.5);
    return {id:'pcdev-' + (L?.doc.id || L?.doc.name || '') + '-' + nm.guid + '-' + (d.at || ''), n:i + 1, modelId:L?.doc.id, modelName:L?.doc.name || '', version:L?.n, fileName:L?.ver?.fileName || '', project:L?.doc.project || UNSORTED, status:'open', type:'issue', priority:pcElBand(e, d.tol) > 1 ? 'high' : 'normal',
      text:'Point cloud deviation: ' + nm.name + ' [' + nm.cls + ']: mean ' + sg(e.mean) + ', max ' + sg(e.max) + ', ' + Math.round(100 * e.ok) + '% of ' + e.n.toLocaleString() + ' points within ' + fmtLen(d.tol) + ' (cloud ' + c.name + '; + in front of the model, − behind). Please check.',
      elements:[elRec(L, nm.id)], elementCount:1, camera:{pos:ctr.clone().addScaledVector(dir, r * 2.6).toArray(), target:ctr.toArray(), ortho}, createdAt:nowISO()}; });
  toast('Preparing ' + list.length + ' BCF topics…'); await exportBcf(list); }

/* ---------- change map against a second scan: distance from each point to the nearest point of the other scan ---------- */
async function pcScanCompare(f) {
  const c = R3.ov.cloud; if (!c) return; const run = ++PC.run, tol = Math.max(0.001, +R3.ov.tol || 0.03);
  PC.busy = 'Reading ' + f.name; r3Rerender('ovl'); let ref;
  try { ref = await pcRead(f); } catch (err) { PC.busy = ''; r3Rerender('ovl'); throw err; }
  if (run !== PC.run || R3.ov.cloud !== c) return;
  // the other scan is placed like this one (same coordinates, units and alignment), so registered scans line up
  const M = r3CloudMatrix().multiply(new THREE.Matrix4().makeTranslation(ref.o[0] - c.o[0], ref.o[1] - c.o[1], ref.o[2] - c.o[2]));
  const cell = Math.max(tol * 3, 0.02), R = cell, NB = 1 << 22, head = new Int32Array(NB).fill(-1); let N = 0; for (const L of ref.leaves) N += L.n;
  const P = new Float32Array(N * 3), next = new Int32Array(N), v = new THREE.Vector3(), hk = (x, y, z) => (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) & (NB - 1); let j = 0;
  PC.busy = 'Indexing ' + f.name; r3Rerender('ovl'); await pcYield();
  for (const L of ref.leaves) for (let i = 0; i < L.n; i++, j++) { v.fromArray(L.pos, i * 3).applyMatrix4(M); P[j * 3] = v.x; P[j * 3 + 1] = v.y; P[j * 3 + 2] = v.z; const h = hk(Math.floor(v.x / cell), Math.floor(v.y / cell), Math.floor(v.z / cell)); next[j] = head[h]; head[h] = j; }
  ref = null; const st = c.dev = R3.ov.dev = {within:0, near:0, out:0, far:0, done:0, tol, busy:true, stale:false, filt:pcFiltOn(), els:[], scan:f.name, at:nowISO()};
  for (const L of c.leaves) { L.dev.fill(1e9); L.obj.geometry.attributes.pdev.needsUpdate = true; } PC.mode = 'dev'; pcRecolor(); PC.busy = 'Comparing with ' + f.name; r3Rerender('ovl');
  const Mw = c.obj.matrixWorld, crop = PC.U.uCrop.value ? new THREE.Box3(PC.U.uCMin.value.clone(), PC.U.uCMax.value.clone()) : null, AC = Math.max(0.5, tol * 20), A = new Map(), PASSES = 8, R2 = R * R; let t0 = performance.now();
  for (let ps = 0; ps < PASSES; ps++) {
    for (const L of c.leaves) { const pos = L.obj.geometry.attributes.position, i0 = Math.floor(L.n * ps / PASSES), i1 = Math.floor(L.n * (ps + 1) / PASSES);
      for (let i = i0; i < i1; i++) { if (L.hid[i]) continue; v.fromBufferAttribute(pos, i).applyMatrix4(Mw); if (crop && !crop.containsPoint(v)) continue;
        const cx = Math.floor(v.x / cell), cy = Math.floor(v.y / cell), cz = Math.floor(v.z / cell); let best = R2;
        for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) for (let q = head[hk(x, y, z)]; q >= 0; q = next[q]) { const dx = P[q * 3] - v.x, dy = P[q * 3 + 1] - v.y, dz = P[q * 3 + 2] - v.z, dd = dx * dx + dy * dy + dz * dz; if (dd < best) best = dd; }
        let dv; if (best >= R2) { dv = 1e6; st.far++; } else { dv = Math.sqrt(best); if (dv <= tol) st.within++; else if (dv <= tol * 3) st.near++; else st.out++;
          if (dv > tol) { const k = Math.floor(v.x / AC) + ',' + Math.floor(v.y / AC) + ',' + Math.floor(v.z / AC); let a = A.get(k); if (!a) A.set(k, a = {n:0, x:0, y:0, z:0, max:0, sum:0}); a.n++; a.x += v.x; a.y += v.y; a.z += v.z; a.sum += dv; if (dv > a.max) a.max = dv; } }
        L.dev[i] = dv; st.done++;
        if ((st.done & 1023) === 0 && performance.now() - t0 > 40) { await pcYield(); if (run !== PC.run || R3.ov.cloud !== c) return; t0 = performance.now(); } }
      L.obj.geometry.attributes.pdev.needsUpdate = true; }
    // far points (nothing of the other scan within reach) are what is new or gone: count them into areas too
    st.areas = pcAreas(A, AC); pcProg('Comparing scans', st.done / c.n); if (PC.mode === 'dev') pcRecolor(); r3Rerender('ovl'); await pcYield(); if (run !== PC.run || R3.ov.cloud !== c) return; }
  st.busy = false; PC.busy = ''; r3Rerender('ovl'); toast('Compared with ' + f.name);
}

/* ---------- panel (Analyse > Site overlay) ---------- */
function pcPosText(c) { // where the cloud is, in words
  const moved = !!c.nudge, h = c.home || {csys:'proj', unit:1};
  if (!moved && R3.ov.csys === h.csys && R3.ov.unit === h.unit) return '<span class="r3good">As in the file</span> <span class="mute">(its own coordinates, read ' + (R3.ov.csys === 'map' ? 'as survey coordinates' : 'in the model\'s coordinates') + ')</span>';
  return '<span class="r3warn">' + (moved ? 'Moved by you' : 'Settings changed') + '</span> <span class="mute">(Reset puts it back as in the file)</span>'; }

function pcSec(k, title, body, open) { // collapsible step; open state is kept while the panel redraws
  const o = PC.open.has(k) ? true : PC.shut.has(k) ? false : open;
  return '<details class="r3pcsec" data-r3pcsec="' + k + '"' + (o ? ' open' : '') + '><summary>' + title + '</summary><div class="r3pcbody">' + body + '</div></details>'; }

function pcHtml() {
  const o = R3.ov, c = o.cloud, dv = c?.dev, sel = (id, opts, v) => '<select id="' + id + '" style="width:auto">' + opts.map(([k, l]) => '<option value="' + k + '"' + (String(v) === String(k) ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  let h = '<h3>Point cloud</h3>' + (c ? '' : '<p class="mute" style="margin:0 0 6px">E57, LAS, LAZ, PTS, XYZ, PLY or TXT, any size. From ReCap use <b>Export › E57</b> (RCS / RCP is a closed Autodesk format browsers cannot read). The cloud is an overlay on the open model, not a model of its own. Stays on this device unless you save it with the model.</p>') +
    '<div class="r3row"><label class="ic" style="cursor:pointer">' + (c ? 'Change point cloud' : 'Load point cloud') + '<input id="r3ovc" type="file" accept=".e57,.las,.laz,.pts,.xyz,.txt,.csv,.ply,.rcs,.rcp" hidden></label>' + (c ? '<button class="ic" data-r3pc="drop">Remove</button>' : '') + '</div>' +
    (c ? '<p class="mute" style="margin:0 0 4px">' + esc(c.name) + ' · ' + c.n.toLocaleString() + (c.total > c.n ? ' of ' + c.total.toLocaleString() : '') + ' points · ' + esc(c.fmt) + '</p>' : '') +
    (PC.busy ? '<p class="mute" id="r3pcbusy">' + esc(PC.busy) + '</p>' : '');
  if (!c) return h + '<div class="r3row"><label class="mute">Keep up to ' + sel('r3pckeep', [[5e6, '5 million'], [15e6, '15 million'], [30e6, '30 million']], PC.keep) + ' points <span title="More points need more memory: about 20 MB per million">ⓘ</span></label></div>';
  const vl = r3VL(), ref = pcRef(), multi = vl.length > 1;
  h += '<div class="r3row"><label class="chk"><input type="checkbox" id="r3pcshow"' + (c.obj.visible ? ' checked' : '') + '> Cloud</label><label class="chk"><input type="checkbox" id="r3pcmodel"' + (PC.hidL ? '' : ' checked') + '> Model</label><button data-r3pc="xray" class="' + (xray ? 'on' : '') + '" title="See the cloud through the model">X-ray model</button><button data-r3pc="fit">Zoom to cloud</button></div>' +
    (ref?.doc?.id ? '<div class="r3row"><button data-r3pc="save" title="Opens again with this model: all points in this browser, a lighter copy on other devices">' + (c.saved ? 'Update saved cloud' : 'Save with model') + '</button>' + (c.saved ? '<button data-r3pc="forget">Don\'t save</button><span class="mute">' + (c.saved.local ? 'Saved in this browser' : 'Saved with the model' + (c.saved.savedN ? ' (' + c.saved.savedN.toLocaleString() + ' points for other devices)' : '')) + '</span>' : '') + '</div>' : '');
  // 1. position
  h += pcSec('pos', '1. Position', '<p style="margin:2px 0 4px">' + pcPosText(c) + '</p>' +
    (multi ? '<div class="r3row"><label class="mute" title="The cloud sits in this model\'s coordinates and moves with it">Placed with ' + sel('r3pcref', vl.map(L => [L.k, esc((L.doc.name || 'Model') + ' V' + L.n)]), ref?.k) + '</label></div>' : '') +
    '<div class="r3row"><label class="mute">Coordinates ' + sel('r3ovcs', [['proj', 'Same as the model'], ['map', 'Survey (map) coordinates']], o.csys) + '</label><label class="mute">Units ' + sel('r3ovu', [[1, 'm'], [0.001, 'mm'], [0.01, 'cm'], [0.3048, 'ft']], o.unit) + '</label></div>' +
    pcAlHtml(c) + '<div class="r3row"><button data-r3pc="unnudge"' + (c.nudge || o.csys !== (c.home?.csys || 'proj') || o.unit !== (c.home?.unit || 1) ? '' : ' disabled') + ' title="Back to where the file puts it; Ctrl+Z also undoes a move">Reset position</button></div>', !c.dev);
  // 2. look
  h += pcSec('look', '2. Display', '<div class="r3row"><label class="mute">Colour ' + sel('r3pcmode', pcModes(c), PC.mode) + '</label><label class="mute">Size <input id="r3ovsz" type="range" min="1" max="8" value="' + o.size + '" style="width:70px;flex:none"></label></div>' +
    '<div class="r3row"><label class="mute">Detail ' + sel('r3pcdet', [['light', 'Light'], ['balanced', 'Balanced'], ['high', 'High']], PC.det) + '</label><label class="chk" title="Bigger points where the cloud is thinned, so surfaces stay solid"><input type="checkbox" id="r3pcfill"' + (PC.fill ? ' checked' : '') + '> Fill gaps</label><label class="chk"><input type="checkbox" id="r3pcround"' + (PC.round ? ' checked' : '') + '> Round points</label></div>', false);
  // 3. show only part
  h += pcSec('part', '3. Show part of the cloud' + (pcFiltOn() || PC.crop.on || PC.slice.on ? ' <span class="r3warn">(on)</span>' : ''), pcFiltHtml(c) + pcCropHtml(), pcFiltOn() || PC.crop.on || PC.slice.on);
  // 4. stations
  if (c.stations?.length) h += pcSec('st', '4. Scan stations (' + c.stations.length + ')', pcStHtml(c), PC.st != null);
  // 5. compare
  let cmp = '<div class="r3row"><label class="mute">Tolerance (m) <input id="r3ovtol" type="number" step="0.005" min="0.001" value="' + o.tol + '" style="width:70px;flex:none"></label>' + (dv?.busy ? '<button data-r3pc="stop">Stop</button>' : '<button data-r3pc="dev" class="on">' + (dv && !dv.scan ? 'Check again' : 'Check deviation') + '</button>') + '</div>' +
    (dv?.busy ? '' : '<div class="r3row"><label class="ic" style="cursor:pointer" title="Load another scan of the same place (same coordinates): each point is coloured by how far the other scan is, so what moved, was built or removed stands out">Compare with another scan…<input id="r3pcscan" type="file" accept=".e57,.las,.laz,.pts,.xyz,.txt,.csv,.ply" hidden></label></div>');
  if (dv) { const n = Math.max(1, dv.done), pc = v => (100 * v / n).toFixed(1) + '%', t = dv.tol;
    cmp += '<div style="margin:4px 0 2px;height:10px;border-radius:5px;background:linear-gradient(90deg,rgb(37,70,235),rgb(56,189,248) 30%,rgb(34,197,94) 30%,rgb(34,197,94) 70%,rgb(250,204,21) 70%,rgb(220,38,38))"></div>' +
      '<div class="mute" style="display:flex;justify-content:space-between;font-size:11px"><span>−' + fmtLen(3 * t) + '</span><span>−' + fmtLen(t) + '</span><span>0</span><span>+' + fmtLen(t) + '</span><span>+' + fmtLen(3 * t) + '</span></div>' +
      (dv.scan ? '<p style="margin:4px 0"><b>Change map against ' + esc(dv.scan) + '</b> <span class="mute">(distance to the nearest point of that scan; purple: nothing of it within ' + fmtLen(Math.max(dv.tol * 3, 0.02)) + ', so new or removed)</span></p>' : '') + (dv.stale ? '<p class="r3warn" style="margin:4px 0">The cloud, the model or the filter changed since this check. Press Check again.</p>' : '') +
      '<p style="margin:4px 0">' + pc(dv.within) + ' within ' + fmtLen(t) + ' <span class="mute">(green) · ' + pc(dv.near) + ' within ' + fmtLen(3 * t) + ' · ' + pc(dv.out) + ' further · ' + pc(dv.far) + (dv.scan ? ' with nothing of the other scan nearby (purple). ' + dv.done.toLocaleString() + ' points' + (dv.busy ? ' so far' : '') + '.' : ' with no model face nearby (purple). ' + dv.done.toLocaleString() + ' points' + (dv.busy ? ' so far' : '') + '. + is in front of the model face, − behind it.') + '</span></p>' +
      '<div class="r3row"><label class="chk"><input type="checkbox" id="r3pchide"' + (PC.hide ? ' checked' : '') + '> Show only points out of tolerance</label></div>' + (dv.busy ? '' : pcElHtml(dv) + pcAreasHtml(dv)); }
  h += pcSec('cmp', (c.stations?.length ? '5' : '4') + '. Compare', cmp + '<p class="mute" style="margin:4px 0 0">Tip: Section › Box or Plane cuts the cloud and the model together, for a clean slice to compare.</p>', true);
  return h + '<style>.r3pcsec{border-top:1px solid var(--line);padding:2px 0}.r3pcsec>summary{cursor:pointer;font-weight:600;padding:6px 0;list-style:none;display:flex;gap:6px;align-items:center}.r3pcsec>summary::-webkit-details-marker{display:none}.r3pcsec>summary::before{content:"▸";color:var(--mute);font-size:11px;transition:transform .15s}.r3pcsec[open]>summary::before{transform:rotate(90deg)}.r3pcbody{padding:0 0 6px}.r3pcsub{margin:6px 0 2px;font-weight:600}</style>';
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
  PC = Object.assign({keep:15e6, det:'balanced', fill:true, round:true}, store.get('pcOpt', {}), {mode:'rgb', hide:false, U:{uHide:{value:0}, uRound:{value:1}, uCrop:{value:0}, uCMin:{value:new THREE.Vector3()}, uCMax:{value:new THREE.Vector3()}}, crop:{on:false, lo:[0, 0, 0], hi:[1, 1, 1]}, slice:{on:false, axis:1, at:null, th:0.1}, run:0, moving:false, t:0, busy:'', hidL:null, drawn:0, tried:new Set(), filt:{hid:new Set(), lo:0, hi:255}, esort:'max', edir:1, eall:false, st:null, pano:null, po:1, bcfN:10, open:new Set(), shut:new Set()});
  PC.stShow ??= true; PC.pon ??= true;
  PC.keep = Math.min(3e7, Math.max(1e6, +PC.keep || 15e6)); if (!PCDET[PC.det]) PC.det = 'balanced'; PC.U.uRound.value = PC.round ? 1 : 0; wire_pc_align();
  { const f = renderer.render.bind(renderer);
    renderer.render = function (sc, cam) { if (sc === scene) { if (R3.ov?.cloud) { try { pcLod(cam); } catch (err) { console.warn('point cloud', err); } } else pcAutoOpen(); } return f(sc, cam); }; }
  $('p-more').addEventListener('change', async e => {
    const t = e.target, c = R3.ov.cloud;
    if (t.id === 'r3ovf' && t.files?.[0]) { try { await r3OvLoadPhoto(t.files[0]); } catch (err) { toast('Could not open the photo: ' + err.message); } t.value = ''; r3Rerender('ovl'); }
    else if (t.id === 'r3ovc' && t.files?.[0]) { const f = t.files[0]; t.value = ''; if (PC.busy && !R3.ov.cloud?.dev?.busy) return toast('Still reading the last point cloud; wait for it to finish'); toast('Reading the point cloud…'); try { await r3CloudLoad(f); toast(R3.ov.cloud.n.toLocaleString() + ' points loaded'); } catch (err) { toast('Could not read the point cloud: ' + err.message); } r3Rerender('ovl'); }
    else if (t.id === 'r3ovcs') { R3.ov.csys = t.value; if (t.value === 'map' && !r3MapConv(active || r3VL()[0])) toast('This model has no survey point (IfcMapConversion), so survey coordinates cannot be used'); r3CloudPlace(); r3Rerender('ovl'); }
    else if (t.id === 'r3ovu') { R3.ov.unit = +t.value; r3CloudPlace(); r3Rerender('ovl'); }
    else if (t.id === 'r3pcref' && c) { c.refK = +t.value; const L = pcRef(); c.refDoc = L ? (L.doc.id || L.doc.name) : null; r3CloudPlace(); r3Rerender('ovl'); }
    else if (t.id === 'r3ovtol') R3.ov.tol = +t.value || 0.03;
    else if (t.id === 'r3pckeep') { PC.keep = +t.value; pcSave(); }
    else if (t.id === 'r3pcdet') { PC.det = t.value; pcSave(); redraw(); }
    else if (t.id === 'r3pcfill') { PC.fill = t.checked; pcSave(); redraw(); }
    else if (t.id === 'r3pcround') { PC.round = t.checked; PC.U.uRound.value = t.checked ? 1 : 0; pcSave(); redraw(); }
    else if (t.id === 'r3pcmode' && c) { PC.mode = t.value; pcRecolor(); }
    else if (t.id === 'r3pchide') { PC.hide = t.checked; pcRecolor(); }
    else if (t.id === 'r3pcstshow' && c) { PC.stShow = t.checked; pcSave(); pcStMarks(c); }
    else if (t.id === 'r3pcpon') { PC.pon = t.checked; pcSave(); if (!t.checked) pcPanoDrop(); else if (PC.st != null) pcStGo(PC.st); r3Rerender('ovl'); }
    else if (t.id === 'r3pcbcfn') PC.bcfN = +t.value || 10;
    else if (t.id === 'r3pcscan' && t.files?.[0] && c) { const f = t.files[0]; t.value = ''; if (PC.busy) return toast('Wait for the current job to finish'); pcScanCompare(f).catch(err => { PC.busy = ''; toast('Could not compare: ' + err.message); r3Rerender('ovl'); }); }
    else if (t.id === 'r3pcesort') { PC.esort = t.value; PC.edir = 1; r3Rerender('ovl'); }
    else if (t.dataset.pccls != null && c) { const k = +t.dataset.pccls; if (t.checked) PC.filt.hid.delete(k); else PC.filt.hid.add(k); pcFilterApply(true); r3Rerender('ovl'); }
    else if ((t.id === 'r3pcilo' || t.id === 'r3pcihi') && c) { pcFilterApply(true); r3Rerender('ovl'); }
    else if (t.id === 'r3pcshow' && c) { c.obj.visible = t.checked; redraw(); }
    else if (t.id === 'r3pcmodel') pcSetModel(t.checked);
    else if (t.id === 'r3pccrop') { PC.crop.on = t.checked; pcCropApply(); r3Rerender('ovl'); }
    else if (t.id === 'r3pcslice') { PC.slice.on = t.checked; if (t.checked && PC.slice.at == null) { const b = pcCropBox(); if (b) PC.slice.at = (b.lo[PC.slice.axis] + b.hi[PC.slice.axis]) / 2; } pcCropApply(); r3Rerender('ovl'); }
    else if (t.id === 'r3pcsax') { PC.slice.axis = +t.value; const b = pcCropBox(); PC.slice.at = b ? (b.lo[PC.slice.axis] + b.hi[PC.slice.axis]) / 2 : null; pcCropApply(); r3Rerender('ovl'); }
    else if (t.id === 'r3pcsth') { PC.slice.th = Math.max(0.005, +t.value || 0.1); pcCropApply(); }
    else if (t.id === 'r3pcsst' && t.value) { PC.slice.at = +t.value + 1.2; pcCropApply(); r3Rerender('ovl'); }
    else if (t.id === 'r3pclevel' && PC.al) { PC.al.level = t.checked; pcAlFit(); r3Rerender('ovl'); }
  });
  $('p-more').addEventListener('input', e => { const t = e.target; if (t.id === 'r3ovsz' && R3.ov.cloud) { R3.ov.size = +t.value; redraw(); }
    else if (t.id === 'r3pcpo') { PC.po = +t.value / 100; if (PC.pano) { PC.pano.mesh.material.opacity = PC.po; redraw(); } }
    else if (t.id === 'r3pcilo' || t.id === 'r3pcihi') { const f = PC.filt, v = +t.value; if (t.id === 'r3pcilo') f.lo = Math.min(v, f.hi); else f.hi = Math.max(v, f.lo); const o = $('r3pciv'); if (o) o.textContent = Math.round(f.lo / 2.55) + '%–' + Math.round(f.hi / 2.55) + '%';
      if (!PC.fq) { PC.fq = true; requestAnimationFrame(() => { PC.fq = false; pcFilterApply(false); }); } }
    else if (/^r3pcc[lh]\d$/.test(t.id)) { const e2 = +t.id.slice(-1), lo = t.id[5] === 'l', v = +t.value / 1000; if (lo) PC.crop.lo[e2] = Math.min(v, PC.crop.hi[e2] - 0.001); else PC.crop.hi[e2] = Math.max(v, PC.crop.lo[e2] + 0.001); pcCropApply(); }
    else if (t.id === 'r3pcsat') { PC.slice.at = +t.value; pcCropApply(); const b = pcCropBox(), v = $('r3pcsatv'); if (b && v) v.textContent = fmtLen(PC.slice.at - b.lo[PC.slice.axis]) + ' from ' + (PC.slice.axis === 1 ? 'the bottom' : 'the edge'); } });
  $('p-more').addEventListener('click', e => {
    const sm = e.target.closest('[data-r3pcsec]>summary'); if (sm) { const d = sm.parentElement, k = d.dataset.r3pcsec; setTimeout(() => { if (d.open) { PC.open.add(k); PC.shut.delete(k); } else { PC.shut.add(k); PC.open.delete(k); } }, 0); return; }
    const so = e.target.closest('[data-r3pcsort]'); if (so) { const k = so.dataset.r3pcsort; PC.edir = PC.esort === k ? -PC.edir : 1; PC.esort = k; r3Rerender('ovl'); return; }
    const t = e.target.closest('[data-r3pc]'), row = e.target.closest('[data-r3pcel]'); if (!t && row) return pcElShow(row.dataset.r3pcel); if (!t) return; const a = t.dataset.r3pc, c = R3.ov.cloud;
    if (a === 'drop') { pcSetModel(true); r3CloudDrop(); }
    else if (a === 'onto') r3CloudOntoModel();
    else if (a === 'save') { pcSaveWithModel(); return; }
    else if (a === 'forget') { pcForget(); return; }
    else if (a === 'unnudge' && c) { const before = {n:c.nudge ? c.nudge.clone() : null, csys:R3.ov.csys, unit:R3.ov.unit}, home = c.home || {csys:'proj', unit:1}, put = v => { if (R3.ov.cloud !== c) return; R3.ov.csys = v.csys; R3.ov.unit = v.unit; pcSetNudge(c, v.n); }; put({n:null, ...home}); pushUndo('Reset point cloud position', () => put(before), () => put({n:null, ...home})); toast('Point cloud back where the file puts it'); }
    else if (a === 'alstart') pcAlStart();
    else if (a === 'filtreset') { PC.filt = {hid:new Set(), lo:0, hi:255}; pcFilterApply(true); }
    else if (a === 'elcol') { pcElColour(); return; }
    else if (a === 'elcsv') { pcElCsv(); return; }
    else if (a === 'elbcf') { pcElBcf(PC.bcfN || 10).catch(err => toast('Could not make the BCF: ' + err.message)); return; }
    else if (a === 'stgo') { pcStGo(+t.dataset.i); return; }
    else if ((a === 'stprev' || a === 'stnext') && PC.st != null) { pcStGo(PC.st + (a === 'stnext' ? 1 : -1)); return; }
    else if (a === 'stback' && PC.pano) { const dir = new THREE.Vector3().subVectors(controls.target, camera.position).normalize(); flyTo(PC.pano.at, PC.pano.at.clone().addScaledVector(dir, 2), 300); return; }
    else if (a === 'stleave') { pcPanoDrop(); PC.st = null; try { navSet('sel'); } catch {} }
    else if (a === 'elall') PC.eall = !PC.eall;
    else if (a === 'elcmt') { pcElComment(t.dataset.k); return; }
    else if (a === 'cropreset') { PC.crop = {on:false, lo:[0, 0, 0], hi:[1, 1, 1]}; PC.slice.on = false; pcCropApply(); }
    else if (a === 'slook') pcSliceLook();
    else if (a === 'area' && c?.dev?.areas) { const ar = c.dev.areas[+t.dataset.i]; if (ar) { const v = new THREE.Vector3(...ar.c); fitBox(new THREE.Box3(v.clone().subScalar(ar.r * 1.5), v.clone().addScalar(ar.r * 1.5))); } return; }
    else if (a === 'report' && c?.dev) { const txt = pcReport(); (navigator.clipboard?.writeText(txt) || Promise.reject()).then(() => toast('Report copied'), () => { prompt?.('Copy the report', txt); }); return; }
    else if (a === 'alstop') pcAlStop();
    else if (a === 'alapply') pcAlApply();
    else if (a === 'alundo' && PC.al) { if (PC.al.pend) PC.al.pend = null; else PC.al.pairs.pop(); PC.al.wait = 'cloud'; pcAlFit(); }
    else if (a === 'aldel' && PC.al) { PC.al.pairs.splice(+t.dataset.i, 1); pcAlFit(); }
    else if (a === 'fit' && c) fitBox(pcWorldBox());
    else if (a === 'xray') $('xray')?.click();
    else if (a === 'stop' && c?.dev) { PC.run++; c.dev.busy = false; PC.busy = ''; }
    else if (a === 'dev') { toast('Measuring… the picture sharpens as it goes'); r3CloudDeviation().catch(err => toast('Could not measure: ' + err.message)); return; }
    r3Rerender('ovl');
  });
}
