'use strict';
/* analyse/point-clouds.js: point clouds: read LAS / PLY / XYZ, place, deviation */

/* ---------- point clouds: PLY (ascii, binary LE/BE), LAS 1.0–1.4 (not LAZ), XYZ/PTS/TXT/CSV ---------- */
const R3MAXPTS = 3000000;

function r3Cloud(n, hasCol) { const step = Math.max(1, Math.ceil(n / R3MAXPTS)), m = Math.ceil(n / step); return {step, m, pos:new Float64Array(m * 3), col:hasCol ? new Float32Array(m * 3) : null, k:0}; }

function parseLas(buf) {
  const dv = new DataView(buf), sig = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)); if (sig !== 'LASF') throw new Error('Not a LAS file');
  const minor = dv.getUint8(25), off = dv.getUint32(96, true), fmtRaw = dv.getUint8(104), fmt = fmtRaw & 0x3f, len = dv.getUint16(105, true);
  if (fmtRaw & 0x80) throw new Error('This LAS file is compressed (LAZ). Save it uncompressed (LAS), or as PLY or XYZ, and load it again.');
  let n = dv.getUint32(107, true); if (!n && minor >= 4 && buf.byteLength > 255) n = Number(dv.getBigUint64(247, true));
  const sx = dv.getFloat64(131, true), sy = dv.getFloat64(139, true), sz = dv.getFloat64(147, true), ox = dv.getFloat64(155, true), oy = dv.getFloat64(163, true), oz = dv.getFloat64(171, true);
  const rgbAt = {2:20, 3:28, 5:28, 7:30, 8:30, 10:30}[fmt]; n = Math.min(n, Math.floor((buf.byteLength - off) / len));
  const c = r3Cloud(n, rgbAt != null); let maxc = 0;
  for (let i = 0; i < n; i += c.step) { const b = off + i * len, j = c.k * 3; c.pos[j] = dv.getInt32(b, true) * sx + ox; c.pos[j + 1] = dv.getInt32(b + 4, true) * sy + oy; c.pos[j + 2] = dv.getInt32(b + 8, true) * sz + oz;
    if (c.col) { const r = dv.getUint16(b + rgbAt, true), g = dv.getUint16(b + rgbAt + 2, true), bl = dv.getUint16(b + rgbAt + 4, true); c.col[j] = r; c.col[j + 1] = g; c.col[j + 2] = bl; if (r > maxc) maxc = r; if (g > maxc) maxc = g; if (bl > maxc) maxc = bl; } c.k++; }
  if (c.col) { const k = maxc > 255 ? 65535 : 255; for (let i = 0; i < c.col.length; i++) c.col[i] /= k; if (!maxc) c.col = null; }
  return {pos:c.pos.subarray(0, c.k * 3), col:c.col?.subarray(0, c.k * 3) || null, n:c.k, total:n, fmt:'LAS 1.' + minor};
}

function parsePly(buf) {
  const u8 = new Uint8Array(buf); let hend = -1; const scan = Math.min(u8.length, 65536);
  for (let i = 0; i < scan - 10; i++) if (u8[i] === 101 && String.fromCharCode(...u8.subarray(i, i + 10)) === 'end_header') { hend = i + 10; while (u8[hend] === 13 || u8[hend] === 32) hend++; if (u8[hend] === 10) hend++; break; }
  if (hend < 0) throw new Error('Not a PLY file (no header)');
  const head = new TextDecoder().decode(u8.subarray(0, hend)).split(/\r?\n/), els = []; let format = 'ascii';
  for (const l of head) { const w = l.trim().split(/\s+/); if (w[0] === 'format') format = w[1]; else if (w[0] === 'element') els.push({name:w[1], n:+w[2], props:[]}); else if (w[0] === 'property' && els.length) els[els.length - 1].props.push(w[1] === 'list' ? {list:true, ct:w[2], it:w[3], name:w[4]} : {t:w[1], name:w[2]}); }
  const vi = els.findIndex(e => e.name === 'vertex'); if (vi < 0) throw new Error('PLY has no vertices');
  const V = els[vi], P = n => V.props.findIndex(p => p.name === n), ix = P('x'), iy = P('y'), iz = P('z'), ir = Math.max(P('red'), P('r'), P('diffuse_red')), ig = Math.max(P('green'), P('g'), P('diffuse_green')), ib = Math.max(P('blue'), P('b'), P('diffuse_blue'));
  if (ix < 0 || iy < 0 || iz < 0) throw new Error('PLY vertices have no x, y, z');
  const c = r3Cloud(V.n, ir >= 0 && ig >= 0 && ib >= 0), SZ = {char:1, uchar:1, int8:1, uint8:1, short:2, ushort:2, int16:2, uint16:2, int:4, uint:4, int32:4, uint32:4, float:4, float32:4, double:8, float64:8};
  let maxc = 0;
  if (format === 'ascii') {
    const lines = new TextDecoder().decode(u8.subarray(hend)).split(/\r?\n/); let li = 0;
    for (let e = 0; e < vi; e++) li += els[e].n;
    for (let i = 0; i < V.n; i++, li++) { if (i % c.step) continue; const w = (lines[li] || '').trim().split(/\s+/).map(Number), j = c.k * 3; c.pos[j] = w[ix]; c.pos[j + 1] = w[iy]; c.pos[j + 2] = w[iz]; if (c.col) { c.col[j] = w[ir]; c.col[j + 1] = w[ig]; c.col[j + 2] = w[ib]; maxc = Math.max(maxc, w[ir], w[ig], w[ib]); } c.k++; }
  } else {
    const le = format === 'binary_little_endian', dv = new DataView(buf); let o = hend;
    const rd = (t) => { let v; switch (t) { case 'char': case 'int8': v = dv.getInt8(o); o += 1; break; case 'uchar': case 'uint8': v = dv.getUint8(o); o += 1; break; case 'short': case 'int16': v = dv.getInt16(o, le); o += 2; break; case 'ushort': case 'uint16': v = dv.getUint16(o, le); o += 2; break; case 'int': case 'int32': v = dv.getInt32(o, le); o += 4; break; case 'uint': case 'uint32': v = dv.getUint32(o, le); o += 4; break; case 'float': case 'float32': v = dv.getFloat32(o, le); o += 4; break; default: v = dv.getFloat64(o, le); o += 8; } return v; };
    const skipEl = el => { const fixed = el.props.every(p => !p.list); if (fixed) { o += el.n * el.props.reduce((s, p) => s + (SZ[p.t] || 4), 0); return; } for (let i = 0; i < el.n; i++) for (const p of el.props) { if (p.list) { const k = rd(p.ct); o += k * (SZ[p.it] || 4); } else o += SZ[p.t] || 4; } };
    for (let e = 0; e < vi; e++) skipEl(els[e]);
    const offs = []; let rec = 0, fixed = true; for (const p of V.props) { if (p.list) fixed = false; offs.push(rec); rec += SZ[p.t] || 4; }
    for (let i = 0; i < V.n; i++) {
      if (fixed) { if (i % c.step) { o += rec; continue; } const b = o, j = c.k * 3, at = k => { o = b + offs[k]; return rd(V.props[k].t); }; c.pos[j] = at(ix); c.pos[j + 1] = at(iy); c.pos[j + 2] = at(iz); if (c.col) { c.col[j] = at(ir); c.col[j + 1] = at(ig); c.col[j + 2] = at(ib); maxc = Math.max(maxc, c.col[j], c.col[j + 1], c.col[j + 2]); } o = b + rec; c.k++; continue; }
      const vals = V.props.map(p => p.list ? (o += rd(p.ct) * (SZ[p.it] || 4), 0) : rd(p.t)); if (i % c.step) continue; const j = c.k * 3; c.pos[j] = vals[ix]; c.pos[j + 1] = vals[iy]; c.pos[j + 2] = vals[iz]; if (c.col) { c.col[j] = vals[ir]; c.col[j + 1] = vals[ig]; c.col[j + 2] = vals[ib]; maxc = Math.max(maxc, vals[ir], vals[ig], vals[ib]); } c.k++;
    }
  }
  if (c.col) { const k = maxc > 1.0001 ? (maxc > 255 ? 65535 : 255) : 1; for (let i = 0; i < c.k * 3; i++) c.col[i] /= k; }
  return {pos:c.pos.subarray(0, c.k * 3), col:c.col?.subarray(0, c.k * 3) || null, n:c.k, total:V.n, fmt:'PLY ' + format};
}

function parseXyz(text) {
  const lines = String(text).split(/\r?\n/); let start = 0;
  while (start < lines.length && !/^\s*-?\d/.test(lines[start])) start++;
  const first = lines[start]?.trim().split(/[\s,;]+/) || []; if (first.length === 1 && lines[start + 1]) start++; // PTS: a count line first
  const cols = (lines[start] || '').trim().split(/[\s,;]+/).length; if (cols < 3) throw new Error('Expected lines of x y z numbers');
  const rgb = cols >= 7 ? 4 : cols === 6 ? 3 : -1, n = lines.length - start, c = r3Cloud(n, rgb >= 0); let maxc = 0;
  for (let i = start; i < lines.length; i++) { if ((i - start) % c.step) continue; const w = lines[i].trim().split(/[\s,;]+/); if (w.length < 3) continue; const x = +w[0], y = +w[1], z = +w[2]; if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue; const j = c.k * 3; c.pos[j] = x; c.pos[j + 1] = y; c.pos[j + 2] = z; if (c.col) { c.col[j] = +w[rgb] || 0; c.col[j + 1] = +w[rgb + 1] || 0; c.col[j + 2] = +w[rgb + 2] || 0; maxc = Math.max(maxc, c.col[j], c.col[j + 1], c.col[j + 2]); } c.k++; }
  if (c.col) { const k = maxc > 1.0001 ? (maxc > 255 ? 65535 : 255) : 1; for (let i = 0; i < c.k * 3; i++) c.col[i] /= k; }
  return {pos:c.pos.subarray(0, c.k * 3), col:c.col?.subarray(0, c.k * 3) || null, n:c.k, total:n, fmt:'XYZ text'};
}

/* ---------- xlsx (SpreadsheetML in a zip) and Revit's user-defined property set file ---------- */
function r3Col(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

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

function wire_analyse_point_clouds() {
  $('p-more').addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'r3ovf' && t.files?.[0]) { try { await r3OvLoadPhoto(t.files[0]); } catch (err) { toast('Could not open the photo: ' + err.message); } t.value = ''; r3Rerender('ovl'); }
    else if (t.id === 'r3ovc' && t.files?.[0]) { toast('Reading the point cloud…'); try { await r3CloudLoad(t.files[0]); toast(R3.ov.cloud.n.toLocaleString() + ' points loaded'); } catch (err) { toast('Could not read the point cloud: ' + err.message); } t.value = ''; r3Rerender('ovl'); }
    else if (t.id === 'r3ovcs') { R3.ov.csys = t.value; if (t.value === 'map' && !r3MapConv(active || r3VL()[0])) toast('This model has no survey point (IfcMapConversion), so survey coordinates cannot be used'); r3CloudPlace(); }
    else if (t.id === 'r3ovu') { R3.ov.unit = +t.value; r3CloudPlace(); }
    else if (t.id === 'r3ovtol') R3.ov.tol = +t.value || 0.03;
  });
}
