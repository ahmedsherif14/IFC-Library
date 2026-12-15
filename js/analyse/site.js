'use strict';
/* analyse/site.js: site photo overlay and location check */

/* ---------- camera match from 2D-3D point pairs (DLT, Hartley-normalised) ---------- */
function r3Jacobi(A) { // symmetric n×n (array of rows) → {vals, vecs (columns)}
  const n = A.length, a = A.map(r => r.slice()), v = A.map((r, i) => r.map((_, j) => i === j ? 1 : 0));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue; const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  return {vals:a.map((r, i) => r[i]), vecs:v};
}

const r3MM = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));

function r3Inv3(m) { const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2], A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C; if (Math.abs(det) < 1e-300) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]]; }

const r3Det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

function r3RQ(M) { // M (3×3) = K·R, K upper triangular with positive diagonal, R orthonormal (Gram–Schmidt from the bottom row)
  const r3 = M[2].slice(), n3 = Math.hypot(...r3); const R3 = r3.map(x => x / n3);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const k23 = dot(M[1], R3), r2 = M[1].map((x, i) => x - k23 * R3[i]), n2 = Math.hypot(...r2), R2 = r2.map(x => x / n2);
  const k13 = dot(M[0], R3), k12 = dot(M[0], R2), r1 = M[0].map((x, i) => x - k13 * R3[i] - k12 * R2[i]), n1 = Math.hypot(...r1), R1 = r1.map(x => x / n1);
  return {K:[[n1, k12, k13], [0, n2, k23], [0, 0, n3]], R:[R1, R2, R3]};
}

function dltSolve(pairs) { // pairs: [{u, v, X:[x,y,z]}] (u right, v down, pixels) → {P, K, R (rows: right, down, forward), C, rms, perPoint}
  const n = pairs.length; if (n < 6) throw new Error('Need at least 6 point pairs');
  const mu = [0, 0], mX = [0, 0, 0]; for (const p of pairs) { mu[0] += p.u / n; mu[1] += p.v / n; for (let k = 0; k < 3; k++) mX[k] += p.X[k] / n; }
  let s2 = 0, s3 = 0; for (const p of pairs) { s2 += Math.hypot(p.u - mu[0], p.v - mu[1]) / n; s3 += Math.hypot(p.X[0] - mX[0], p.X[1] - mX[1], p.X[2] - mX[2]) / n; }
  if (s2 < 1e-9 || s3 < 1e-9) throw new Error('The points are all in one spot');
  const k2 = Math.SQRT2 / s2, k3 = Math.sqrt(3) / s3, T = [[k2, 0, -k2 * mu[0]], [0, k2, -k2 * mu[1]], [0, 0, 1]], U = [[k3, 0, 0, -k3 * mX[0]], [0, k3, 0, -k3 * mX[1]], [0, 0, k3, -k3 * mX[2]], [0, 0, 0, 1]];
  const AtA = Array.from({length:12}, () => new Array(12).fill(0));
  for (const p of pairs) {
    const u = k2 * (p.u - mu[0]), v = k2 * (p.v - mu[1]), X = [k3 * (p.X[0] - mX[0]), k3 * (p.X[1] - mX[1]), k3 * (p.X[2] - mX[2]), 1];
    const r1 = [...X, 0, 0, 0, 0, ...X.map(x => -u * x)], r2 = [0, 0, 0, 0, ...X, ...X.map(x => -v * x)];
    for (const r of [r1, r2]) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) AtA[i][j] += r[i] * r[j];
  }
  const {vals, vecs} = r3Jacobi(AtA); let mi = 0; for (let i = 1; i < 12; i++) if (vals[i] < vals[mi]) mi = i;
  const h = vecs.map(r => r[mi]), Pn = [h.slice(0, 4), h.slice(4, 8), h.slice(8, 12)];
  const Ti = r3Inv3(T); let P = r3MM(r3MM(Ti, Pn), U);
  if (r3Det3(P.map(r => r.slice(0, 3))) < 0) P = P.map(r => r.map(x => -x));
  const M = P.map(r => r.slice(0, 3)), Mi = r3Inv3(M); if (!Mi) throw new Error('The points do not fix a camera (are they all on one line or plane?)');
  const C = Mi.map(r => -(r[0] * P[0][3] + r[1] * P[1][3] + r[2] * P[2][3]));
  let {K, R} = r3RQ(M); const sc = K[2][2]; K = K.map(r => r.map(x => x / sc));
  let se = 0; const perPoint = pairs.map(p => { const X = [...p.X, 1], w = P[2].reduce((s, x, i) => s + x * X[i], 0), u = P[0].reduce((s, x, i) => s + x * X[i], 0) / w, v = P[1].reduce((s, x, i) => s + x * X[i], 0) / w, e = Math.hypot(u - p.u, v - p.v); se += e * e; return {u, v, err:e, front:w > 0}; });
  return {P, K, R, C, rms:Math.sqrt(se / n), perPoint, behind:perPoint.filter(x => !x.front).length};
}

function r3MapConv(L) {
  const mid = L.modelID, sc = ifcLenScale(mid);
  for (const id of lidsOf(mid, WebIFC.IFCMAPCONVERSION || 0)) { const c = gl(mid, id); if (!c) continue; const ab = +vv(c.XAxisAbscissa), or = +vv(c.XAxisOrdinate), rot = isFinite(ab) && isFinite(or) && (ab || or) ? Math.atan2(or, ab) : 0;
    return {E:(+vv(c.Eastings) || 0) * sc, N:(+vv(c.Northings) || 0) * sc, H:(+vv(c.OrthogonalHeight) || 0) * sc, rot, scale:+vv(c.Scale) || 1}; }
  return null;
}

const r3McM = mc => new THREE.Matrix4().makeRotationZ(mc.rot).setPosition(mc.E, mc.N, mc.H);

 // IFC metres → map metres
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

function wire_analyse_site() {
  document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-r3loc],[data-r3sug]'); if (!t) return;
    if (t.dataset.r3loc === 'fix') { const L = views.find(v => v.k === +t.dataset.k); if (L) openXf(L); }
    else if (t.dataset.r3loc === 'dismiss') { const dis = r3Get('locdis', {}); for (const L of r3VL()) if (R3.loc.byModel.get(L.k)?.warn) dis[L.doc.id || L.doc.name] = r3LocDisKey(L); r3Put('locdis', dis); r3LocBanner(); }
    else if (t.dataset.r3sug && XF.L && R3.loc.ref) {
      const A = r3LocInfo(R3.loc.ref.L), B = r3LocInfo(XF.L), W = r3LocWorldMove(t.dataset.r3sug, A, B); if (!W) return;
      setXf(worldToModel(W, XF.m)); toast('Preview only. Check it, then press Save transform to keep it.');
    }
  });
}

const r3LocSoon = () => { clearTimeout(R3.loc.t); R3.loc.t = setTimeout(() => { try { r3LocRun(); } catch (err) { console.warn('location check', err); } }, 400); };

function wire_analyse_site_2() {
  /* ---------- schedule: Primavera XER / P6 XML / MS Project XML linked to elements; a date slider shows progress ---------- */
  R3.sch = {proj:null, acts:[], file:'', field:'', manual:{}, date:null, play:0, on:false, link:null};
}

function wire_analyse_site_3() {
  /* ---------- site overlay: a site photo matched to the 3D camera, and point clouds (PLY, LAS, XYZ) with a deviation check ---------- */
  R3.ov = {img:null, url:'', name:'', op:0.5, pairs:[], wait:null, pend:null, fit:null, cloud:null, tol:0.03, dev:null, csys:'proj', unit:1, size:2};
  r3OvEl = (() => { const d = document.createElement('div'); d.id = 'r3ovl'; d.hidden = true; d.innerHTML = '<img alt=""><svg></svg>'; r3Stage().appendChild(d); return d; })();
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
}

let r3OvEl;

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

function wire_analyse_site_4() {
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
}

function wire_analyse_site_5() {
  /* ---------- COBie 2.4 spreadsheet from the visible models ---------- */
  R3.cobie = r3Get('cobie', {email:'', company:'', all:false});
}

function wire_analyse_site_6() {
  $('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'r3cbe') R3.cobie.email = t.value.trim(); else if (t.id === 'r3cbc') R3.cobie.company = t.value.trim(); else if (t.id === 'r3cba') R3.cobie.all = t.checked; else return; r3Put('cobie', R3.cobie); });
}

function wire_analyse_site_7() {
  /* ---------- clearer properties (single item): grouped, friendly names, units, type values merged in, empty and repeated rows hidden, pins, copy ----------
     Values are always this element's own; nothing is combined across elements. */
  R3.pv = {mode:r3Get('propmode', 'clear'), empty:false};
  { const bx = document.querySelector('.propq'); if (bx) bx.insertAdjacentHTML('beforeend', '<select id="r3pmode" title="How properties are shown" style="width:auto;flex:none"><option value="clear"' + (R3.pv.mode === 'clear' ? ' selected' : '') + '>Clear</option><option value="ifc"' + (R3.pv.mode === 'ifc' ? ' selected' : '') + '>IFC</option></select>'); }
}

function wire_analyse_site_8() {
  /* ---------- IFC settings per project: the parameters you care about (pins, CSV columns) and a Revit → IFC property set mapping ---------- */
  R3.ifs = {q:'', show:60};
  $('p-more').addEventListener('input', e => { if (e.target.id === 'r3ifq') { R3.ifs.q = e.target.value; R3.ifs.show = 60; const pos = e.target.selectionStart; r3Rerender('ifcset'); const q = $('r3ifq'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } } });
}
