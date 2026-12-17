/* analyse/pc-worker.js: reads point cloud files and cuts them into level-of-detail cells, away from the page.
   A module file, NOT in loader.js PARTS. It runs two ways (same pattern as model/geo-worker.js):
   - as a Web Worker (point-clouds.js starts it): message {file, keep} → {type:'prog', label, frac} … then {type:'done', cloud} or {type:'error', message};
   - imported on the page when a worker cannot start: point-clouds.js calls readCloud(file, keep, onProg).
   cloud = {leaves:[{pos Float32Array, rgb Uint8Array|null, it Uint8Array|null, cls Uint8Array|null (LAS classification), n, c:[x,y,z], r}], hasCol, hasInt, hasCls, stations:[{name, t (cloud coords), q [w,x,y,z], pano:{bytes, type, w, h, pw, ph, t, q}|null}], lbox:[6], o:[3], n, total, fmt}.
   Each leaf is shuffled, so its first k points are an even sample of it. Positions are relative to o. */

let KEEP = 15e6, PROG = () => {};
const pcProg = (label, frac) => PROG(label, frac);
const pcYield = () => new Promise(r => setTimeout(r, 0));

/* a small XML reader for the E57 header (workers have no DOMParser): elements with localName, attrs, children, text */
const XENT = {lt:'<', gt:'>', amp:'&', quot:'"', apos:"'"};
const xdec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : XENT[e] ?? m);
function xmlParse(s) {
  const root = {localName:'#root', attrs:{}, children:[], text:''}, st = [root], re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][\s\S]*?>|<\/[^>]*>|<([^\s>\/]+)([^>]*?)(\/?)>|([^<]+)/g; let m;
  while ((m = re.exec(s))) { const top = st[st.length - 1];
    if (m[1] != null) top.text += m[1];
    else if (m[2]) { const el = {localName:m[2].replace(/^.*:/, ''), attrs:{}, children:[], text:''}, ar = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let a; while ((a = ar.exec(m[3]))) el.attrs[a[1].replace(/^.*:/, '')] = xdec(a[3] ?? a[4]); top.children.push(el); if (!m[4]) st.push(el); }
    else if (m[5] != null) top.text += xdec(m[5]);
    else if (m[0].startsWith('</') && st.length > 1) st.pop(); }
  return {documentElement:root.children[0] || root};
}
const ga = (el, n) => el.attrs[n] ?? null;

/* ---------- sink: keeps an even sample of at most KEEP points while a file streams in ---------- */
function pcSink(total) { const cap = Math.max(1000, Math.round(KEEP)), step = Math.max(1, Math.ceil((total || 0) / cap)), m = Math.min(cap, Math.max(1000, Math.ceil((total || 0) / step) + 16));
  return {step, cap, m, i:0, k:0, o:null, pos:new Float32Array(m * 3), col:new Uint16Array(m * 3), it:new Float32Array(m), cls:new Uint8Array(m), hasCol:false, hasInt:false, hasCls:false, total:total || 0}; }

function pcGrow(s) { const m = Math.min(s.cap, s.m * 2), g = (A, w) => { const B = new A.constructor(m * w); B.set(A.subarray(0, s.k * w)); return B; }; s.pos = g(s.pos, 3); s.col = g(s.col, 3); s.it = g(s.it, 1); s.cls = g(s.cls, 1); s.m = m; }

function pcAdd(s, x, y, z) { // returns the slot for colour / intensity, or -1
  if (!(isFinite(x) && isFinite(y) && isFinite(z))) return -1;
  if (s.k >= s.m && s.m < s.cap) pcGrow(s); // the count was a guess: make room
  if (s.k >= s.m) { // at the limit: keep every other point and double the step
    const h = Math.ceil(s.k / 2); for (let j = 0; j < h; j++) { const a = j * 3, b = j * 6; s.pos[a] = s.pos[b]; s.pos[a + 1] = s.pos[b + 1]; s.pos[a + 2] = s.pos[b + 2]; s.col[a] = s.col[b]; s.col[a + 1] = s.col[b + 1]; s.col[a + 2] = s.col[b + 2]; s.it[j] = s.it[j * 2]; s.cls[j] = s.cls[j * 2]; }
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
  const s = pcSink(n); s.hasCol = rgbAt != null; s.hasInt = true; s.hasCls = true; s.fmt = 'LAS 1.' + minor; const per = Math.max(1, Math.floor((32 << 20) / len));
  for (let i0 = 0; i0 < n; i0 += per) {
    const i1 = Math.min(n, i0 + per), v = new DataView(await f.slice(off + i0 * len, off + i1 * len).arrayBuffer());
    for (let i = i0; i < i1; i++) { if (s.i++ % s.step) continue; const b = (i - i0) * len, k = pcAdd(s, v.getInt32(b, true) * sx + ox, v.getInt32(b + 4, true) * sy + oy, v.getInt32(b + 8, true) * sz + oz); if (k < 0) continue;
      s.it[k] = v.getUint16(b + 12, true); s.cls[k] = fmt < 6 ? v.getUint8(b + 15) & 31 : v.getUint8(b + 16); if (rgbAt != null) { const j = k * 3; s.col[j] = v.getUint16(b + rgbAt, true); s.col[j + 1] = v.getUint16(b + rgbAt + 2, true); s.col[j + 2] = v.getUint16(b + rgbAt + 4, true); } }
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
  const xml = xmlParse(new TextDecoder().decode((await pcE57Reader(f, xmlOff, page).read(xmlLen)).slice()));
  const kid = (el, n) => el && el.children.find(c => c.localName === n), num = (el, d = 0) => el ? +el.text : d;
  const d3 = kid(xml.documentElement, 'data3D'), scans = d3 ? d3.children.filter(c => c.localName === 'vectorChild') : []; if (!scans.length) throw new Error('This E57 file has no 3D scans (only images?)');
  const total = scans.reduce((t, sc) => t + (+kid(sc, 'points')?.attrs.recordCount || 0), 0), s = pcSink(total); s.fmt = 'E57 · ' + scans.length + ' scan' + (scans.length > 1 ? 's' : '');
  let doneAll = 0; s.stations = [];
  const quat = el => { const R = kid(el, 'rotation'); return [num(kid(R, 'w'), 1), num(kid(R, 'x')), num(kid(R, 'y')), num(kid(R, 'z'))]; }, trans = el => { const T = kid(el, 'translation'); return [num(kid(T, 'x')), num(kid(T, 'y')), num(kid(T, 'z'))]; };
  for (const sc of scans) { const pose = kid(sc, 'pose'); s.stations.push({name:kid(sc, 'name')?.text.trim() || 'Scan ' + (s.stations.length + 1), guid:kid(sc, 'guid')?.text.trim() || '', t:pose ? trans(pose) : [0, 0, 0], q:pose ? quat(pose) : [1, 0, 0, 0], pano:null}); }
  // spherical panoramas (images2D with a sphericalRepresentation JPEG or PNG), matched to their scan by GUID
  const i2 = kid(xml.documentElement, 'images2D'), imgs = i2 ? i2.children.filter(c => c.localName === 'vectorChild') : [];
  for (const im of imgs) { const sp = kid(im, 'sphericalRepresentation'), blob = sp && (kid(sp, 'jpegImage') || kid(sp, 'pngImage')); if (!blob) continue;
    const ag = kid(im, 'associatedData3DGuid')?.text.trim(), st = s.stations.find(x => x.guid && x.guid === ag) || (s.stations.length === 1 ? s.stations[0] : null); if (!st || st.pano) continue;
    const len = +blob.attrs.length || 0, off = +blob.attrs.fileOffset; if (!len || len > 120e6 || !(off >= 0)) continue;
    try { const rd = pcE57Reader(f, off, page); await rd.read(16); const pose = kid(im, 'pose');
      st.pano = {bytes:(await rd.read(len)).slice(), type:blob.localName === 'pngImage' ? 'image/png' : 'image/jpeg', w:num(kid(sp, 'imageWidth')), h:num(kid(sp, 'imageHeight')), pw:num(kid(sp, 'pixelWidth')), ph:num(kid(sp, 'pixelHeight')), t:pose ? trans(pose) : st.t, q:pose ? quat(pose) : st.q}; } catch (err) { console.warn('E57 panorama', err); } }
  for (const sc of scans) {
    const pts = kid(sc, 'points'), N = +pts.attrs.recordCount || 0, at = +pts.attrs.fileOffset; if (!N) continue;
    const pose = kid(sc, 'pose'), R = kid(pose, 'rotation'), T = kid(pose, 'translation'), qw = num(kid(R, 'w'), 1), qx = num(kid(R, 'x')), qy = num(kid(R, 'y')), qz = num(kid(R, 'z')), tx = num(kid(T, 'x')), ty = num(kid(T, 'y')), tz = num(kid(T, 'z'));
    const ql = Math.hypot(qw, qx, qy, qz) || 1, w = qw / ql, x = qx / ql, y = qy / ql, z = qz / ql;
    const M = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    const F = kid(pts, 'prototype').children.map((c, idx) => { const t = ga(c, 'type'), mn = +(ga(c, 'minimum') ?? 0), mx = +(ga(c, 'maximum') ?? 0);
      return {name:c.localName, idx, float:t === 'Float', size:ga(c, 'precision') === 'single' ? 4 : 8, min:mn, max:mx, scale:+(ga(c, 'scale') ?? 1), off:+(ga(c, 'offset') ?? 0), bits:t === 'Float' ? 0 : Math.ceil(Math.log2(mx - mn + 1)), carry:new Uint8Array(0), bit:0}; });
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

/* ---------- PLY: header from the first 64 KB, then vertices read in 32 MB slices (binary) or 16 MB (ascii) ---------- */
async function pcReadPly(f) {
  const u8 = new Uint8Array(await f.slice(0, 65536).arrayBuffer()); let hend = -1;
  for (let i = 0; i < u8.length - 10; i++) if (u8[i] === 101 && String.fromCharCode(...u8.subarray(i, i + 10)) === 'end_header') { hend = i + 10; while (u8[hend] === 13 || u8[hend] === 32) hend++; if (u8[hend] === 10) hend++; break; }
  if (hend < 0) throw new Error('Not a PLY file (no header)');
  const head = new TextDecoder().decode(u8.subarray(0, hend)).split(/\r?\n/), els = []; let format = 'ascii';
  for (const l of head) { const w = l.trim().split(/\s+/); if (w[0] === 'format') format = w[1]; else if (w[0] === 'element') els.push({name:w[1], n:+w[2], props:[]}); else if (w[0] === 'property' && els.length) els[els.length - 1].props.push(w[1] === 'list' ? {list:true, ct:w[2], it:w[3], name:w[4]} : {t:w[1], name:w[2]}); }
  const vi = els.findIndex(e => e.name === 'vertex'); if (vi < 0) throw new Error('PLY has no vertices');
  const V = els[vi], P = n => V.props.findIndex(p => p.name === n), ix = P('x'), iy = P('y'), iz = P('z'), ir = Math.max(P('red'), P('r'), P('diffuse_red')), ig = Math.max(P('green'), P('g'), P('diffuse_green')), ib = Math.max(P('blue'), P('b'), P('diffuse_blue')), ii = Math.max(P('intensity'), P('scalar_intensity'), P('scalar_Intensity'));
  if (ix < 0 || iy < 0 || iz < 0) throw new Error('PLY vertices have no x, y, z');
  const s = pcSink(V.n), hasC = ir >= 0 && ig >= 0 && ib >= 0; s.hasCol = hasC; s.hasInt = ii >= 0; s.fmt = 'PLY ' + format;
  const SZ = {char:1, uchar:1, int8:1, uint8:1, short:2, ushort:2, int16:2, uint16:2, int:4, uint:4, int32:4, uint32:4, float:4, float32:4, double:8, float64:8};
  let cmax = 0; const put = (k, get) => { if (hasC) { const j = k * 3; for (let e = 0; e < 3; e++) { const v = get([ir, ig, ib][e]); s.col[j + e] = v; if (v > cmax) cmax = v; } } if (ii >= 0) s.it[k] = get(ii); };
  if (format === 'ascii') {
    if (els.slice(0, vi).some(e => e.n)) throw new Error('This ASCII PLY lists other elements before its vertices; save it as binary PLY');
    const CH = 16 << 20, dec = new TextDecoder(); let carry = '', row = 0;
    for (let o = hend; o < f.size && row < V.n; o += CH) { const last = o + CH >= f.size, lines = (carry + dec.decode(await f.slice(o, o + CH).arrayBuffer(), {stream:!last})).split('\n'); carry = last ? '' : lines.pop();
      for (const l of lines) { if (row >= V.n) break; const t = l.trim(); if (!t) continue; row++; if (s.i++ % s.step) continue; const w = t.split(/\s+/), k = pcAdd(s, +w[ix], +w[iy], +w[iz]); if (k >= 0) put(k, c => +w[c] || 0); }
      pcProg('Reading', (o - hend + CH) / (f.size - hend)); await pcYield(); }
  } else {
    const le = format === 'binary_little_endian', rd = (dv, o, t) => { switch (t) { case 'char': case 'int8': return dv.getInt8(o); case 'uchar': case 'uint8': return dv.getUint8(o); case 'short': case 'int16': return dv.getInt16(o, le); case 'ushort': case 'uint16': return dv.getUint16(o, le); case 'int': case 'int32': return dv.getInt32(o, le); case 'uint': case 'uint32': return dv.getUint32(o, le); case 'float': case 'float32': return dv.getFloat32(o, le); default: return dv.getFloat64(o, le); } };
    let o = hend; for (const el of els.slice(0, vi)) { if (el.props.some(p => p.list)) throw new Error('This PLY has variable-length elements before its vertices; save it with vertices only'); o += el.n * el.props.reduce((t, p) => t + (SZ[p.t] || 4), 0); }
    if (V.props.some(p => p.list)) throw new Error('PLY vertices with list properties are not supported');
    const offs = []; let rec = 0; for (const p of V.props) { offs.push(rec); rec += SZ[p.t] || 4; } const per = Math.max(1, Math.floor((32 << 20) / rec)), n = Math.min(V.n, Math.floor((f.size - o) / rec));
    for (let i0 = 0; i0 < n; i0 += per) { const i1 = Math.min(n, i0 + per), dv = new DataView(await f.slice(o + i0 * rec, o + i1 * rec).arrayBuffer());
      for (let i = i0; i < i1; i++) { if (s.i++ % s.step) continue; const b = (i - i0) * rec, g = c => rd(dv, b + offs[c], V.props[c].t), k = pcAdd(s, g(ix), g(iy), g(iz)); if (k >= 0) put(k, g); }
      pcProg('Reading', i1 / n); await pcYield(); }
  }
  if (hasC && cmax <= 1.0001) for (let i = 0; i < s.k * 3; i++) s.col[i] = Math.round(s.col[i] * 255); // colours stored 0–1
  return s;
}


/* ---------- LAZ through laz-perf (WebAssembly, js/analyse/vendor): the whole file goes into its memory, points are decoded in order ---------- */
async function pcReadLaz(f) {
  if (f.size > 1.5e9) throw new Error('This LAZ file is over 1.5 GB; save it as LAS or E57, or split it');
  const hd = new DataView(await f.slice(0, 400).arrayBuffer()); if (String.fromCharCode(hd.getUint8(0), hd.getUint8(1), hd.getUint8(2), hd.getUint8(3)) !== 'LASF') throw new Error('Not a LAZ file');
  const minor = hd.getUint8(25), sx = hd.getFloat64(131, true), sy = hd.getFloat64(139, true), sz = hd.getFloat64(147, true), ox = hd.getFloat64(155, true), oy = hd.getFloat64(163, true), oz = hd.getFloat64(171, true);
  pcProg('Starting the LAZ reader'); const M = await (await import('./vendor/laz-perf.js')).default({locateFile:n => new URL('./vendor/' + n, import.meta.url).href});
  const buf = new Uint8Array(await f.arrayBuffer()), fp = M._malloc(buf.length); if (!fp) throw new Error('not enough memory for this LAZ file'); M.HEAPU8.set(buf, fp);
  const z = new M.LASZip(); let pp = 0;
  try {
    z.open(fp, buf.length); const n = z.getCount(), len = z.getPointLength(), fmt = z.getPointFormat() & 0x3f, rgbAt = {2:20, 3:28, 5:28, 7:30, 8:30, 10:30}[fmt]; pp = M._malloc(len);
    const s = pcSink(n); s.hasCol = rgbAt != null; s.hasInt = true; s.hasCls = true; s.fmt = 'LAZ 1.' + minor; let dv = new DataView(M.HEAPU8.buffer), t0 = performance.now();
    for (let i = 0; i < n; i++) { z.getPoint(pp); if (s.i++ % s.step) continue; if (dv.buffer !== M.HEAPU8.buffer) dv = new DataView(M.HEAPU8.buffer);
      const k = pcAdd(s, dv.getInt32(pp, true) * sx + ox, dv.getInt32(pp + 4, true) * sy + oy, dv.getInt32(pp + 8, true) * sz + oz); if (k < 0) continue;
      s.it[k] = dv.getUint16(pp + 12, true); s.cls[k] = fmt < 6 ? dv.getUint8(pp + 15) & 31 : dv.getUint8(pp + 16); if (rgbAt != null) { const j = k * 3; s.col[j] = dv.getUint16(pp + rgbAt, true); s.col[j + 1] = dv.getUint16(pp + rgbAt + 2, true); s.col[j + 2] = dv.getUint16(pp + rgbAt + 4, true); }
      if ((i & 65535) === 0 && performance.now() - t0 > 200) { pcProg('Reading', i / n); await pcYield(); t0 = performance.now(); } }
    return s;
  } finally { try { z.delete(); } catch {} if (pp) M._free(pp); M._free(fp); }
}

/* ---------- level-of-detail cells ---------- */
function pcLeaf(pos, rgb, it, n, cls) { let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; let r = 0; for (let i = 0; i < n * 3; i += 3) { const d = (pos[i] - c[0]) ** 2 + (pos[i + 1] - c[1]) ** 2 + (pos[i + 2] - c[2]) ** 2; if (d > r) r = d; }
  return {pos, rgb, it, cls, n, c, r:Math.sqrt(r)}; }

function pcPartition(s) {
  const N = s.k, P = s.pos, idx = new Uint32Array(N), tmp = new Uint32Array(N), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < N; i++) { idx[i] = i; for (let e = 0; e < 3; e++) { const v = P[i * 3 + e]; if (v < mn[e]) mn[e] = v; if (v > mx[e]) mx[e] = v; } }
  let cmax = 0; if (s.hasCol) for (let i = 0; i < N * 3; i++) if (s.col[i] > cmax) cmax = s.col[i]; const hasCol = s.hasCol && cmax > 0, ck = cmax > 255 ? 257 : 1;
  let i0 = 0, i1 = 1; if (s.hasInt) { let a = Infinity, b = -Infinity; for (let i = 0; i < N; i++) { const v = s.it[i]; if (v < a) a = v; if (v > b) b = v; }
    if (b > a) { const H = new Uint32Array(1024), w = (b - a) / 1023; for (let i = 0; i < N; i++) H[Math.round((s.it[i] - a) / w)]++; let c = 0, lo = 0, hi = 1023; for (; lo < 1023 && (c += H[lo]) < N * 0.01; lo++); c = 0; for (; hi > 0 && (c += H[hi]) < N * 0.01; hi--); i0 = a + lo * w; i1 = a + Math.max(hi, lo + 1) * w; } }
  const hasInt = s.hasInt && i1 > i0, leaves = [], LEAF = 50000; let hasCls = false; if (s.hasCls) for (let i = 1; i < N; i++) if (s.cls[i] !== s.cls[0]) { hasCls = true; break; }
  const leaf = (lo, hi) => { const n = hi - lo; for (let i = hi - 1; i > lo; i--) { const j = lo + Math.floor(Math.random() * (i - lo + 1)), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    const pos = new Float32Array(n * 3), rgb = hasCol ? new Uint8Array(n * 3) : null, it = hasInt ? new Uint8Array(n) : null, cls = hasCls ? new Uint8Array(n) : null;
    for (let a = 0; a < n; a++) { const p = idx[lo + a], b = p * 3, c = a * 3; pos[c] = P[b]; pos[c + 1] = P[b + 1]; pos[c + 2] = P[b + 2]; if (rgb) { rgb[c] = s.col[b] / ck; rgb[c + 1] = s.col[b + 1] / ck; rgb[c + 2] = s.col[b + 2] / ck; } if (it) it[a] = Math.max(0, Math.min(255, 255 * (s.it[p] - i0) / (i1 - i0))); if (cls) cls[a] = s.cls[p]; }
    leaves.push(pcLeaf(pos, rgb, it, n, cls)); };
  const part = (lo, hi, a, b, d) => {
    if (hi - lo <= LEAF || d >= 18) return leaf(lo, hi);
    const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], oc = i => { const p = idx[i] * 3; return (P[p] >= c[0] ? 1 : 0) | (P[p + 1] >= c[1] ? 2 : 0) | (P[p + 2] >= c[2] ? 4 : 0); };
    const st = new Array(9).fill(0); for (let i = lo; i < hi; i++) st[oc(i) + 1]++; st[0] = lo; for (let o = 0; o < 8; o++) st[o + 1] += st[o]; const w = st.slice(0, 8);
    for (let i = lo; i < hi; i++) tmp[w[oc(i)]++] = idx[i]; idx.set(tmp.subarray(lo, hi), lo);
    for (let o = 0; o < 8; o++) if (st[o + 1] > st[o]) part(st[o], st[o + 1], [o & 1 ? c[0] : a[0], o & 2 ? c[1] : a[1], o & 4 ? c[2] : a[2]], [o & 1 ? b[0] : c[0], o & 2 ? b[1] : c[1], o & 4 ? b[2] : c[2]], d + 1);
  };
  if (N) part(0, N, mn, mx, 0);
  const stations = (s.stations || []).map(x => ({...x, t:s.o ? [x.t[0] - s.o[0], x.t[1] - s.o[1], x.t[2] - s.o[2]] : x.t, pano:x.pano && {...x.pano, t:s.o ? [x.pano.t[0] - s.o[0], x.pano.t[1] - s.o[1], x.pano.t[2] - s.o[2]] : x.pano.t}}));
  return {leaves, hasCol, hasInt, hasCls, stations, lbox:[...mn, ...mx], o:s.o, n:N, total:Math.max(s.total, s.i), fmt:s.fmt || ''};
}


/* ---------- entry ---------- */
export async function readCloud(f, keep, onProg) {
  KEEP = Math.max(1000, +keep || 15e6); PROG = onProg || (() => {}); const name = f.name.toLowerCase(); let s;
  if (/\.e57$/.test(name)) s = await pcReadE57(f); else if (/\.laz$/.test(name)) s = await pcReadLaz(f); else if (/\.las$/.test(name)) s = await pcReadLas(f); else if (/\.ply$/.test(name)) s = await pcReadPly(f); else s = await pcReadText(f);
  if (!s.k) throw new Error('no points found');
  pcProg('Building detail levels'); await pcYield();
  return pcPartition(s);
}

export const cloudTransfer = c => [...c.leaves.flatMap(L => [L.pos.buffer, L.rgb?.buffer, L.it?.buffer, L.cls?.buffer]), ...(c.stations || []).map(x => x.pano?.bytes.buffer)].filter(Boolean);

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async e => { const {file, keep, id} = e.data || {};
    try { const c = await readCloud(file, keep, (label, frac) => self.postMessage({type:'prog', id, label, frac})); self.postMessage({type:'done', id, cloud:c}, cloudTransfer(c)); }
    catch (err) { self.postMessage({type:'error', id, message:String(err?.message || err)}); } };
}
