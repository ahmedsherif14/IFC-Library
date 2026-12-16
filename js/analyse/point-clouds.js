'use strict';
/* analyse/point-clouds.js: point clouds: read E57 / LAS / PTS / XYZ / PLY in chunks, level of detail while navigating, deviation heatmap against the model */

/* ---------- options and state ---------- */
let PC = null; // set in wire_analyse_point_clouds: {keep, det, mode, fill, round, hide, U, run, moving, t, busy, hidL}
const PCDET = {light:[2e6, 5e5], balanced:[5e6, 1.2e6], high:[1e7, 2.5e6]}; // points drawn when still / while moving
const pcSave = () => store.set('pcOpt', {keep:PC.keep, det:PC.det, fill:PC.fill, round:PC.round});
const pcYield = () => new Promise(r => setTimeout(r, 0));

function pcProg(label, frac) { PC.busy = label + (frac != null ? ' ' + Math.round(100 * Math.min(1, frac)) + '%' : ''); const el = document.getElementById('r3pcbusy'); if (el) el.textContent = PC.busy; }

/* ---------- a sink that keeps an even sample of at most `keep` points while a file streams in ---------- */
function pcSink(total) { const cap = Math.max(1000, Math.round(PC.keep)), step = Math.max(1, Math.ceil((total || 0) / cap)), m = Math.min(cap, Math.max(1000, Math.ceil((total || 0) / step) + 16));
  return {step, cap, m, i:0, k:0, o:null, pos:new Float32Array(m * 3), col:new Uint16Array(m * 3), it:new Float32Array(m), hasCol:false, hasInt:false, total:total || 0}; }

function pcGrow(s) { const m = Math.min(s.cap, s.m * 2), g = (A, w) => { const B = new A.constructor(m * w); B.set(A.subarray(0, s.k * w)); return B; }; s.pos = g(s.pos, 3); s.col = g(s.col, 3); s.it = g(s.it, 1); s.m = m; }

function pcAdd(s, x, y, z) { // returns the slot for colour / intensity, or -1
  if (!(isFinite(x) && isFinite(y) && isFinite(z))) return -1;
  if (s.k >= s.m && s.m < s.cap) pcGrow(s); // the count was a guess: make room
  if (s.k >= s.m) { // at the limit: keep every other point and double the step
    const h = Math.ceil(s.k / 2); for (let j = 0; j < h; j++) { const a = j * 3, b = j * 6; s.pos[a] = s.pos[b]; s.pos[a + 1] = s.pos[b + 1]; s.pos[a + 2] = s.pos[b + 2]; s.col[a] = s.col[b]; s.col[a + 1] = s.col[b + 1]; s.col[a + 2] = s.col[b + 2]; s.it[j] = s.it[j * 2]; }
    s.k = h; s.step *= 2; if ((s.i - 1) % s.step) return -1; }
  if (!s.o) s.o = [x, y, z]; const k = s.k++, j = k * 3; s.pos[j] = x - s.o[0]; s.pos[j + 1] = y - s.o[1]; s.pos[j + 2] = z - s.o[2]; return k;
}

/* ---------- LAS 1.0–1.4 (not LAZ), read in 32 MB slices so files of any size open ---------- */
async function pcReadLas(f) {
  const dv = new DataView(await f.slice(0, 400).arrayBuffer()), sig = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)); if (sig !== 'LASF') throw new Error('Not a LAS file');
  const minor = dv.getUint8(25), off = dv.getUint32(96, true), fmtRaw = dv.getUint8(104), fmt = fmtRaw & 0x3f, len = dv.getUint16(105, true);
  if (fmtRaw & 0x80) throw new Error('This LAS file is compressed (LAZ). Save it uncompressed (LAS) or as E57, and load it again.');
  let n = dv.getUint32(107, true); if (!n && minor >= 4 && dv.byteLength > 255) n = Number(dv.getBigUint64(247, true));
  const sx = dv.getFloat64(131, true), sy = dv.getFloat64(139, true), sz = dv.getFloat64(147, true), ox = dv.getFloat64(155, true), oy = dv.getFloat64(163, true), oz = dv.getFloat64(171, true);
  const rgbAt = {2:20, 3:28, 5:28, 7:30, 8:30, 10:30}[fmt]; n = Math.min(n, Math.floor((f.size - off) / len));
  const s = pcSink(n); s.hasCol = rgbAt != null; s.hasInt = true; s.fmt = 'LAS 1.' + minor; const per = Math.max(1, Math.floor((32 << 20) / len));
  for (let i0 = 0; i0 < n; i0 += per) {
    const i1 = Math.min(n, i0 + per), v = new DataView(await f.slice(off + i0 * len, off + i1 * len).arrayBuffer());
    for (let i = i0; i < i1; i++) { if (s.i++ % s.step) continue; const b = (i - i0) * len, k = pcAdd(s, v.getInt32(b, true) * sx + ox, v.getInt32(b + 4, true) * sy + oy, v.getInt32(b + 8, true) * sz + oz); if (k < 0) continue;
      s.it[k] = v.getUint16(b + 12, true); if (rgbAt != null) { const j = k * 3; s.col[j] = v.getUint16(b + rgbAt, true); s.col[j + 1] = v.getUint16(b + rgbAt + 2, true); s.col[j + 2] = v.getUint16(b + rgbAt + 4, true); } }
    pcProg('Reading', i1 / n); await pcYield(); }
  return s;
}

/* ---------- PTS (ReCap export), XYZ, TXT, CSV: x y z [intensity] [r g b], read in 16 MB slices ---------- */
async function pcReadText(f) {
  const CH = 16 << 20, dec = new TextDecoder(); let carry = '', s = null, rgb = -1, ii = -1, count = 0;
  for (let o = 0; o < f.size; o += CH) {
    const last = o + CH >= f.size, txt = carry + dec.decode(await f.slice(o, o + CH).arrayBuffer(), {stream:!last}), lines = txt.split('\n'); carry = last ? '' : lines.pop();
    for (const raw of lines) { const l = raw.trim(); if (!l) continue;
      if (!s) { if (!/^[-+.\d]/.test(l)) continue; const w = l.split(/[\s,;]+/);
        if (w.length === 1) { count += +w[0] || 0; continue; } // PTS: a count line first
        const cols = w.length; if (cols < 3) throw new Error('Expected lines of x y z numbers'); rgb = cols >= 7 ? 4 : cols === 6 ? 3 : -1; ii = cols === 4 || cols >= 7 ? 3 : -1;
        s = pcSink(count || Math.round(f.size / Math.max(12, txt.length / Math.max(1, lines.length)))); s.hasCol = rgb >= 0; s.hasInt = ii >= 0; s.fmt = /\.pts$/i.test(f.name) ? 'PTS' : 'XYZ text'; }
      if (s.i++ % s.step) continue; const w = l.split(/[\s,;]+/); if (w.length < 3) continue; const k = pcAdd(s, +w[0], +w[1], +w[2]); if (k < 0) continue;
      if (ii >= 0) s.it[k] = +w[ii] || 0; if (rgb >= 0) { const j = k * 3; s.col[j] = +w[rgb] || 0; s.col[j + 1] = +w[rgb + 1] || 0; s.col[j + 2] = +w[rgb + 2] || 0; } }
    pcProg('Reading', (o + CH) / f.size); await pcYield(); }
  if (s && !count) s.total = s.i; // no count line: the real count, not the guess
  return s || pcSink(0);
}

/* ---------- E57 (ASTM E2807; what ReCap, Cyclone, Trimble and most scanners export) ---------- */
function pcE57Reader(f, phys, page) { // logical bytes from a physical offset: every page ends with a 4-byte checksum that is skipped
  const PL = page - 4; let next = phys, buf = new Uint8Array(0), at = 0;
  const more = async () => {
    if (next >= f.size) throw new Error('the E57 file ends early'); const start = next, end = Math.min(f.size, Math.floor(start / page) * page + page * 8192), raw = new Uint8Array(await f.slice(start, end).arrayBuffer()); next = end;
    const out = new Uint8Array(raw.length); let w = 0;
    for (let p = start; p < end;) { const pg = Math.floor(p / page) * page, e = Math.min(pg + PL, end); if (e > p) { out.set(raw.subarray(p - start, e - start), w); w += e - p; } p = pg + page; }
    const rest = buf.subarray(at), nb = new Uint8Array(rest.length + w); nb.set(rest); nb.set(out.subarray(0, w), rest.length); buf = nb; at = 0; };
  return {async read(n) { while (buf.length - at < n) await more(); const r = buf.subarray(at, at + n); at += n; return r; }};
}

const PCP2 = Array.from({length:64}, (_, i) => 2 ** i);
function pcBits(u, bit, n) { let v = 0, k = 0, byte = bit >>> 3, sh = bit & 7; while (k < n) { const take = Math.min(8 - sh, n - k); v += ((u[byte] >> sh) & ((1 << take) - 1)) * PCP2[k]; k += take; byte++; sh = 0; } return v; }

async function pcReadE57(f) {
  const hd = new DataView(await f.slice(0, 48).arrayBuffer()), sig = new TextDecoder().decode(new Uint8Array(hd.buffer, 0, 8)); if (sig !== 'ASTM-E57') throw new Error('Not an E57 file');
  const xmlOff = Number(hd.getBigUint64(24, true)), xmlLen = Number(hd.getBigUint64(32, true)), page = Number(hd.getBigUint64(40, true)) || 1024;
  const xml = new DOMParser().parseFromString(new TextDecoder().decode((await pcE57Reader(f, xmlOff, page).read(xmlLen)).slice()), 'application/xml');
  const kid = (el, n) => el && [...el.children].find(c => c.localName === n), num = (el, d = 0) => el ? +el.textContent : d;
  const d3 = kid(xml.documentElement, 'data3D'), scans = d3 ? [...d3.children].filter(c => c.localName === 'vectorChild') : []; if (!scans.length) throw new Error('This E57 file has no 3D scans (only images?)');
  const total = scans.reduce((t, sc) => t + (+kid(sc, 'points')?.getAttribute('recordCount') || 0), 0), s = pcSink(total); s.fmt = 'E57 · ' + scans.length + ' scan' + (scans.length > 1 ? 's' : '');
  let doneAll = 0;
  for (const sc of scans) {
    const pts = kid(sc, 'points'), N = +pts.getAttribute('recordCount') || 0, at = +pts.getAttribute('fileOffset'); if (!N) continue;
    const pose = kid(sc, 'pose'), R = kid(pose, 'rotation'), T = kid(pose, 'translation'), qw = num(kid(R, 'w'), 1), qx = num(kid(R, 'x')), qy = num(kid(R, 'y')), qz = num(kid(R, 'z')), tx = num(kid(T, 'x')), ty = num(kid(T, 'y')), tz = num(kid(T, 'z'));
    const ql = Math.hypot(qw, qx, qy, qz) || 1, w = qw / ql, x = qx / ql, y = qy / ql, z = qz / ql;
    const M = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    const F = [...kid(pts, 'prototype').children].map((c, idx) => { const t = c.getAttribute('type'), mn = +(c.getAttribute('minimum') ?? 0), mx = +(c.getAttribute('maximum') ?? 0);
      return {name:c.localName, idx, float:t === 'Float', size:c.getAttribute('precision') === 'single' ? 4 : 8, min:mn, max:mx, scale:+(c.getAttribute('scale') ?? 1), off:+(c.getAttribute('offset') ?? 0), bits:t === 'Float' ? 0 : Math.ceil(Math.log2(mx - mn + 1)), carry:new Uint8Array(0), bit:0}; });
    const by = n => F.find(q => q.name === n), cart = !!by('cartesianX'), XYZ = cart ? ['cartesianX', 'cartesianY', 'cartesianZ'].map(by) : ['sphericalRange', 'sphericalAzimuth', 'sphericalElevation'].map(by);
    if (XYZ.some(q => !q)) throw new Error('an E57 scan has no x, y, z');
    const C = ['colorRed', 'colorGreen', 'colorBlue'].map(by), hasC = C.every(Boolean), I = by('intensity'), BAD = by(cart ? 'cartesianInvalidState' : 'sphericalInvalidState'), use = [...XYZ, ...(hasC ? C : []), ...(I ? [I] : []), ...(BAD ? [BAD] : [])];
    if (hasC) s.hasCol = true; if (I) s.hasInt = true;
    for (const q of use) if (!q.float && q.bits > 52) throw new Error('an E57 field (' + q.name + ') uses more than 52 bits');
    const cRange = hasC ? C.map(q => q.float ? [q.min, (q.max - q.min) || 1] : [q.min, (q.max - q.min) || 1]) : null;
    const rd = new Uint8Array(await pcE57Reader(f, at, page).read(32)), sv = new DataView(rd.buffer, rd.byteOffset, 32); if (rd[0] !== 1) throw new Error('E57 point data not found');
    const data = pcE57Reader(f, Number(sv.getBigUint64(16, true)), page); let done = 0;
    const val = (q, r) => { if (q.float) return q.dv[q.size === 4 ? 'getFloat32' : 'getFloat64'](r * q.size, true); const raw = q.bits ? pcBits(q.carry, q.bit + r * q.bits, q.bits) : 0; return (raw + q.min) * q.scale + q.off; };
    while (done < N) {
      const h = await data.read(4), type = h[0], plen = (h[2] | (h[3] << 8)) + 1, body = await data.read(plen - 4); if (type !== 1) continue; // index or empty packet
      const bv = new DataView(body.buffer, body.byteOffset, body.length), cnt = bv.getUint16(0, true); let p = 2 + cnt * 2;
      for (let b = 0; b < cnt; b++) { const L = bv.getUint16(2 + b * 2, true), q = F[b]; if (q && use.includes(q)) { const nb = new Uint8Array(q.carry.length + L); nb.set(q.carry); nb.set(body.subarray(p, p + L), q.carry.length); q.carry = nb; } p += L; }
      let nrec = N - done; for (const q of use) { if (q.float) nrec = Math.min(nrec, Math.floor(q.carry.length / q.size)); else if (q.bits) nrec = Math.min(nrec, Math.floor((q.carry.length * 8 - q.bit) / q.bits)); }
      if (nrec <= 0) continue;
      for (const q of use) if (q.float) q.dv = new DataView(q.carry.buffer, q.carry.byteOffset, q.carry.length);
      for (let r = 0; r < nrec; r++) {
        if (s.i++ % s.step) continue; if (BAD && val(BAD, r)) continue;
        let a = val(XYZ[0], r), b = val(XYZ[1], r), c = val(XYZ[2], r); if (!cart) { const ce = Math.cos(c); [a, b, c] = [a * ce * Math.cos(b), a * ce * Math.sin(b), a * Math.sin(c)]; }
        const k = pcAdd(s, M[0] * a + M[1] * b + M[2] * c + tx, M[3] * a + M[4] * b + M[5] * c + ty, M[6] * a + M[7] * b + M[8] * c + tz); if (k < 0) continue;
        if (hasC) for (let e = 0; e < 3; e++) s.col[k * 3 + e] = Math.max(0, Math.min(255, Math.round(255 * (val(C[e], r) - cRange[e][0]) / cRange[e][1])));
        if (I) s.it[k] = val(I, r); }
      for (const q of use) { if (q.float) q.carry = q.carry.slice(nrec * q.size); else if (q.bits) { const end = q.bit + nrec * q.bits; q.carry = q.carry.slice(end >>> 3); q.bit = end & 7; } q.dv = null; }
      done += nrec; pcProg('Reading', (doneAll + done) / Math.max(1, total)); await pcMaybeYield(); }
    doneAll += N; }
  return s;
}
let pcYT = 0;
async function pcMaybeYield() { const t = performance.now(); if (t - pcYT > 60) { pcYT = t; await pcYield(); } }

/* ---------- PLY (whole file) ---------- */
function r3Cloud(n, hasCol) { const step = Math.max(1, Math.ceil(n / PC.keep)), m = Math.ceil(n / step); return {step, m, pos:new Float64Array(m * 3), col:hasCol ? new Float32Array(m * 3) : null, k:0}; }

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

function pcFromPly(cl) { const s = pcSink(cl.n); s.fmt = cl.fmt; s.hasCol = !!cl.col;
  for (let i = 0; i < cl.n; i++) { s.i++; const j = i * 3, k = pcAdd(s, cl.pos[j], cl.pos[j + 1], cl.pos[j + 2]); if (k >= 0 && cl.col) { s.col[k * 3] = cl.col[j] * 255; s.col[k * 3 + 1] = cl.col[j + 1] * 255; s.col[k * 3 + 2] = cl.col[j + 2] * 255; } }
  s.total = cl.total; return s; }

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

function pcBuild(s) {
  const N = s.k, P = s.pos, idx = new Uint32Array(N), tmp = new Uint32Array(N), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < N; i++) { idx[i] = i; for (let e = 0; e < 3; e++) { const v = P[i * 3 + e]; if (v < mn[e]) mn[e] = v; if (v > mx[e]) mx[e] = v; } }
  let cmax = 0; if (s.hasCol) for (let i = 0; i < N * 3; i++) if (s.col[i] > cmax) cmax = s.col[i]; const hasCol = s.hasCol && cmax > 0, ck = cmax > 255 ? 257 : 1;
  let i0 = 0, i1 = 1; if (s.hasInt) { let a = Infinity, b = -Infinity; for (let i = 0; i < N; i++) { const v = s.it[i]; if (v < a) a = v; if (v > b) b = v; }
    if (b > a) { const H = new Uint32Array(1024), w = (b - a) / 1023; for (let i = 0; i < N; i++) H[Math.round((s.it[i] - a) / w)]++; let c = 0, lo = 0, hi = 1023; for (; lo < 1023 && (c += H[lo]) < N * 0.01; lo++); c = 0; for (; hi > 0 && (c += H[hi]) < N * 0.01; hi--); i0 = a + lo * w; i1 = a + Math.max(hi, lo + 1) * w; } }
  const hasInt = s.hasInt && i1 > i0, leaves = [], LEAF = 50000;
  const leaf = (lo, hi) => { const n = hi - lo; for (let i = hi - 1; i > lo; i--) { const j = lo + Math.floor(Math.random() * (i - lo + 1)), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    const pos = new Float32Array(n * 3), rgb = hasCol ? new Uint8Array(n * 3) : null, it = hasInt ? new Uint8Array(n) : null;
    for (let a = 0; a < n; a++) { const p = idx[lo + a], b = p * 3, c = a * 3; pos[c] = P[b]; pos[c + 1] = P[b + 1]; pos[c + 2] = P[b + 2]; if (rgb) { rgb[c] = s.col[b] / ck; rgb[c + 1] = s.col[b + 1] / ck; rgb[c + 2] = s.col[b + 2] / ck; } if (it) it[a] = Math.max(0, Math.min(255, 255 * (s.it[p] - i0) / (i1 - i0))); }
    const g = new THREE.BufferGeometry(), dev = new Float32Array(n).fill(1e9); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 3), 3, true)); g.setAttribute('pdev', new THREE.BufferAttribute(dev, 1)); g.computeBoundingBox(); g.computeBoundingSphere();
    const obj = new THREE.Points(g, pcMat()); obj.frustumCulled = false; obj.matrixAutoUpdate = false; leaves.push({obj, n, rgb, it, dev, w:0}); };
  const part = (lo, hi, a, b, d) => {
    if (hi - lo <= LEAF || d >= 18) return leaf(lo, hi);
    const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], oc = i => { const p = idx[i] * 3; return (P[p] >= c[0] ? 1 : 0) | (P[p + 1] >= c[1] ? 2 : 0) | (P[p + 2] >= c[2] ? 4 : 0); };
    const st = new Array(9).fill(0); for (let i = lo; i < hi; i++) st[oc(i) + 1]++; st[0] = lo; for (let o = 0; o < 8; o++) st[o + 1] += st[o]; const w = st.slice(0, 8);
    for (let i = lo; i < hi; i++) tmp[w[oc(i)]++] = idx[i]; idx.set(tmp.subarray(lo, hi), lo);
    for (let o = 0; o < 8; o++) if (st[o + 1] > st[o]) part(st[o], st[o + 1], [o & 1 ? c[0] : a[0], o & 2 ? c[1] : a[1], o & 4 ? c[2] : a[2]], [o & 1 ? b[0] : c[0], o & 2 ? b[1] : c[1], o & 4 ? b[2] : c[2]], d + 1);
  };
  if (N) part(0, N, mn, mx, 0);
  const obj = new THREE.Group(); obj.name = 'r3cloud'; for (const L of leaves) obj.add(L.obj);
  return {obj, leaves, hasCol, hasInt, lbox:new THREE.Box3(new THREE.Vector3(...mn), new THREE.Vector3(...mx))};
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
  const name = f.name.toLowerCase(); let s;
  if (/\.(rcs|rcp)$/.test(name)) throw new Error('ReCap RCS / RCP is a closed Autodesk format that no browser can read. In ReCap use Export, choose E57 (or PTS), and load that file here');
  if (/\.laz$/.test(name)) throw new Error('LAZ (compressed) files are not supported; export as E57 or LAS');
  PC.busy = 'Reading'; r3Rerender('ovl');
  try {
    if (/\.e57$/.test(name)) s = await pcReadE57(f); else if (/\.las$/.test(name)) s = await pcReadLas(f); else if (/\.ply$/.test(name)) s = pcFromPly(parsePly(await f.arrayBuffer())); else s = await pcReadText(f);
    if (!s.k) throw new Error('no points found');
    pcProg('Building detail levels'); await pcYield();
    r3CloudDrop(); const b = pcBuild(s);
    R3.ov.cloud = {...b, o:s.o, n:s.k, total:Math.max(s.total, s.i), fmt:s.fmt || '', name:f.name, nudge:null, dev:null}; R3.ov.dev = null; scene.add(b.obj);
    if (/\.e57$/.test(name)) R3.ov.unit = 1; PC.mode = b.hasCol ? 'rgb' : b.hasInt ? 'int' : 'height'; r3CloudPlace(); pcRecolor();
  } finally { PC.busy = ''; }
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

function wire_analyse_point_clouds() {
  PC = Object.assign({keep:15e6, det:'balanced', fill:true, round:true}, store.get('pcOpt', {}), {mode:'rgb', hide:false, U:{uHide:{value:0}, uRound:{value:1}}, run:0, moving:false, t:0, busy:'', hidL:null, drawn:0});
  PC.keep = Math.min(3e7, Math.max(1e6, +PC.keep || 15e6)); if (!PCDET[PC.det]) PC.det = 'balanced'; PC.U.uRound.value = PC.round ? 1 : 0;
  { const f = renderer.render.bind(renderer);
    renderer.render = function (sc, cam) { if (sc === scene && R3.ov?.cloud) { try { pcLod(cam); } catch (err) { console.warn('point cloud', err); } } return f(sc, cam); }; }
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
    else if (a === 'unnudge' && c) { c.nudge = null; r3CloudPlace(); }
    else if (a === 'fit' && c) fitBox(pcWorldBox());
    else if (a === 'xray') $('xray')?.click();
    else if (a === 'stop' && c?.dev) { PC.run++; c.dev.busy = false; PC.busy = ''; }
    else if (a === 'dev') { toast('Measuring… the picture sharpens as it goes'); r3CloudDeviation().catch(err => toast('Could not measure: ' + err.message)); return; }
    r3Rerender('ovl');
  });
}
