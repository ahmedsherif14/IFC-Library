'use strict';
/* sheets/align.js: align a PDF sheet to the model (split screen) */

/* ---------- split-screen sheet alignment: three point pairs, any order, re-pick, scale and distortion check ---------- */
const ALG = {s:null, slots:[{}, {}, {}], act:0, base:null, patch:null, z:1, ox:0, oy:0, drag:null, job:0, orig:null, res:null, err:'', hiT:0, geom:null, geomState:'', hover:null, mxy:null, hovT:0};

let algc, algx;

function wire_sheets_align() {
  algc = $('algcv');
  algx = algc.getContext('2d');
  _sheetMatrix0 = sheetMatrix;
}

const algPairs = () => ALG.slots.map((sl, i) => ({...sl, i})).filter(sl => sl.s && sl.m);

const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

/* sPts: sheet points [x, y]; mPts / nrm: model points and face normals (or null) in model coordinates; R: known scale 1:R or null; fix: stretch to fit */
function solveAlignN(kind, sPts, mPts, nrm, R, fix) {
  const n = mPts.length; let O, U, Vv, N;
  if (kind === 'plan') { O = new THREE.Vector3(0, mean(mPts.map(p => p.y)), 0); U = new THREE.Vector3(1,0,0); Vv = new THREE.Vector3(0,0,-1); N = new THREE.Vector3(0,1,0); }
  else {
    Vv = new THREE.Vector3(0,1,0);
    const mx = mean(mPts.map(p => p.x)), mz = mean(mPts.map(p => p.z)); let sxx = 0, sxz = 0, szz = 0;
    for (const p of mPts) { const a = p.x - mx, b = p.z - mz; sxx += a*a; sxz += a*b; szz += b*b; }
    const th = 0.5 * Math.atan2(2*sxz, sxx - szz), dir = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
    const spread = Math.sqrt(mean(mPts.map(p => ((p.x - mx)*dir.x + (p.z - mz)*dir.z) ** 2))), hgt = Math.max(...mPts.map(p => p.y)) - Math.min(...mPts.map(p => p.y));
    if (n > 1 && spread > Math.max(0.02, 0.05 * (hgt + spread))) {
      U = dir; const sx = sPts.map(p => p[0]), ms = mean(sx); let cor = 0;
      mPts.forEach((p, i) => cor += (sx[i] - ms) * ((p.x - mx)*U.x + (p.z - mz)*U.z));
      if (cor < 0) U.negate();
    } else {
      const f = nrm.find(v => v && Math.hypot(v.x, v.z) > 0.3); if (!f) throw new Error('Click on a vertical face of the model, or pick points side by side');
      U = Vv.clone().cross(f.clone().setY(0).normalize());
    }
    N = U.clone().cross(Vv).normalize(); O = new THREE.Vector3(mx, 0, mz);
  }
  const w = mPts.map(P => { const q = P.clone().sub(O); return [q.dot(U), q.dot(Vv)]; }), z = sPts.map(([x, y]) => [x, -y]);
  const zb = [mean(z.map(p => p[0])), mean(z.map(p => p[1]))], wb = [mean(w.map(p => p[0])), mean(w.map(p => p[1]))];
  const zc = z.map(p => cSub(p, zb)), wc = w.map(p => cSub(p, wb)), sz = zc.reduce((a, p) => a + p[0]*p[0] + p[1]*p[1], 0);
  let re = 0, im = 0; zc.forEach((p, i) => { re += p[0]*wc[i][0] + p[1]*wc[i][1]; im += p[0]*wc[i][1] - p[1]*wc[i][0]; });
  let c;
  if (R) { const k = R * PT_M, m = Math.hypot(re, im); c = kind === 'vert' || n < 2 || !m ? [k, 0] : [k*re/m, k*im/m]; }
  else {
    if (n < 2 || sz < 1e-9) throw new Error('The sheet points are on top of each other — pick points far apart');
    c = kind === 'vert' ? [re/sz, 0] : [re/sz, im/sz];
    if (Math.hypot(...c) < 1e-9) throw new Error('The model points are on top of each other — pick points far apart');
  }
  if (c[0] <= 0 && kind === 'vert') throw new Error('Those points run opposite ways on the sheet and the model — check the order');
  let t = cSub(wb, cMul(c, zb)), A = null, aff = null;
  if (n >= 3) { // least-squares affine fit: how far the sheet is from a true scaled drawing
    let a11 = 0, a12 = 0, a22 = 0, b11 = 0, b12 = 0, b21 = 0, b22 = 0;
    zc.forEach((p, i) => { a11 += p[0]*p[0]; a12 += p[0]*p[1]; a22 += p[1]*p[1]; b11 += wc[i][0]*p[0]; b12 += wc[i][0]*p[1]; b21 += wc[i][1]*p[0]; b22 += wc[i][1]*p[1]; });
    const det = a11*a22 - a12*a12;
    if (det > 1e-6 * sz * sz) {
      const i11 = a22/det, i12 = -a12/det, i22 = a11/det, M = [b11*i11 + b12*i12, b11*i12 + b12*i22, b21*i11 + b22*i12, b21*i12 + b22*i22];
      const E = (M[0] + M[3])/2, F = (M[0] - M[3])/2, G = (M[2] + M[1])/2, H = (M[2] - M[1])/2, Q = Math.hypot(E, H), Rr = Math.hypot(F, G), s1 = Q + Rr, s2 = Math.abs(Q - Rr);
      const ex = [M[0], M[2]], ey = [M[1], M[3]], sx = Math.hypot(...ex), sy = Math.hypot(...ey);
      aff = {sx, sy, aniso: s2 > 1e-12 ? s1/s2 - 1 : Infinity, mirror: M[0]*M[3] - M[1]*M[2] < 0, shear: Math.abs(90 - Math.acos(Math.max(-1, Math.min(1, (ex[0]*ey[0] + ex[1]*ey[1]) / (sx*sy || 1)))) * 180/Math.PI)};
      if (fix && !aff.mirror) { A = M; t = [wb[0] - (M[0]*zb[0] + M[1]*zb[1]), wb[1] - (M[2]*zb[0] + M[3]*zb[1])]; }
    }
  }
  const map = p => A ? [A[0]*p[0] + A[1]*p[1] + t[0], A[2]*p[0] + A[3]*p[1] + t[1]] : cSub(cMul(c, p), [-t[0], -t[1]]);
  const res = z.map((p, i) => Math.hypot(...cSub(map(p), w[i])));
  return {kind, O:O.toArray(), U:U.toArray(), V:Vv.toArray(), N:N.toArray(), c, t, err:Math.max(0, ...res), res, aff, ...(A ? {A} : {})};
}

/* a stretched sheet: sheet (x, −y) → U·(A z) + V·(A z) */
let _sheetMatrix0;

/* model point → where the current fit puts it on the sheet */
function algToSheet(r, P) {
  const q = toIfc(P).sub(V(r.O)), w = [q.dot(V(r.U)) - r.t[0], q.dot(V(r.V)) - r.t[1]];
  let z; if (r.A) { const [a, b, c, d] = r.A, det = a*d - b*c; if (!det) return null; z = [(d*w[0] - b*w[1])/det, (a*w[1] - c*w[0])/det]; } else z = cDiv(w, r.c);
  return [z[0], -z[1]];
}

function algAlignObj(r, P) {
  return {kind:r.kind, O:r.O, U:r.U, V:r.V, N:r.N, c:r.c, t:r.t, err:r.err, s:P.map(p => [+p.s[0].toFixed(3), +p.s[1].toFixed(3)]), m:P.map(p => toIfc(p.m).toArray()),
    ref:active?.doc.id || null, at:nowISO(), ...(r.A ? {A:r.A} : {}), ...(r.aff ? {fit:{sx:r.aff.sx, sy:r.aff.sy, aniso:r.aff.aniso, mirror:r.aff.mirror}} : {})};
}

function algSolve() {
  ALG.res = null; ALG.err = '';
  const P = algPairs(), R = $('algscalefix').checked ? parseScale($('algscale').value) : null;
  if (anchor && P.length >= (R ? 1 : 2)) {
    try { ALG.res = solveAlignN($('algkind').value, P.map(p => p.s), P.map(p => toIfc(p.m)), P.map(p => p.n ? dirToIfc(p.n) : null), R, $('algfix').checked); }
    catch (err) { ALG.err = err.message; }
  }
  const s = ALG.s; if (!s) return;
  if (ALG.res) { s.align = {...algAlignObj(ALG.res, P)}; sheetsOn.add(s.id); }
  else { s.align = ALG.orig?.align; if (!ALG.orig?.on) sheetsOn.delete(s.id); }
  sheets3D();
}

function algAdvance() {
  const sl = ALG.slots[ALG.act]; if (!sl.s || !sl.m) return;
  for (let k = 1; k <= 3; k++) { const i = (ALG.act + k) % 3; if (!ALG.slots[i].s || !ALG.slots[i].m) { ALG.act = i; return; } }
}

const fmtOff = m => m < 0.0005 ? 'exact' : fmtLen(m);

function algRender() {
  const r = ALG.res, P = algPairs(), span = P.length > 1 ? Math.max(...P.map(a => Math.max(...P.map(b => a.m.distanceTo(b.m))))) : 0, bad = m => m > Math.max(0.025, span * 0.004);
  $('algpts').innerHTML = '<table class="aptab"><tr><th></th><th>On the sheet</th><th>In the model</th><th>Off by</th></tr>' + ALG.slots.map((sl, i) => {
    const pi = P.findIndex(p => p.i === i), off = r && pi >= 0 ? r.res[pi] : null;
    return '<tr data-ai="' + i + '"' + (i === ALG.act ? ' class="act"' : '') + '><td><button class="no" data-ap="act" title="Work on point ' + (i+1) + '">' + (i+1) + '</button></td>' +
      '<td>' + (sl.s ? '<span class="ok">✓</span> <button data-ap="s" title="Clear and click it again on the sheet">Re-pick</button>' : '<span class="need">' + (i === ALG.act ? 'Click it on the sheet' : 'Not set') + '</span>') + '</td>' +
      '<td>' + (sl.m ? '<span class="ok">✓</span> <button data-ap="m" title="Clear and click it again in the model">Re-pick</button>' : '<span class="need">' + (i === ALG.act ? 'Click it in the model' : 'Not set') + '</span>') + '</td>' +
      '<td' + (off != null && bad(off) ? ' class="bad"' : '') + '>' + (off == null ? '' : esc(fmtOff(off))) + '</td></tr>';
  }).join('') + '</table>';
  const need = 3 - P.length, lines = [];
  if (ALG.err) lines.push('<b class="bad">' + esc(ALG.err) + '</b>');
  if (r) {
    lines.push('Scale ' + esc(scaleText(Math.hypot(...r.c))) + (P.length > 1 ? ' · worst point off by ' + esc(fmtOff(r.err)) : ''));
    if (r.aff) {
      const pct = r.aff.aniso * 100, sx = scaleText(r.aff.sx).split(' ')[0], sy = scaleText(r.aff.sy).split(' ')[0];
      if (r.aff.mirror) lines.push('<b class="bad">The three points come out mirrored — two of them are probably swapped between the sheet and the model.</b>');
      else lines.push((pct > 1 || r.aff.shear > 1 ? '<b class="bad">Scale distortion ' + pct.toFixed(1) + '%</b>' : 'Scale distortion ' + pct.toFixed(2) + '%') + ' · across ' + esc(sx) + ', up the sheet ' + esc(sy) + (r.aff.shear > 0.2 ? ' · skew ' + r.aff.shear.toFixed(1) + '°' : '') + (r.A ? ' · stretched to fit' : pct > 1 ? ' — check the points, or tick Stretch if the sheet is a scan' : ''));
    }
  }
  if (need > 0) lines.push('Set ' + need + ' more point' + (need > 1 ? 's' : '') + ' — all 3 are needed to confirm. Click a point on the sheet and the same spot in the model, in any order.');
  else if (r && !ALG.err) lines.push('The sheet is shown over the model as a preview. Check it, then confirm.');
  $('algstat').innerHTML = lines.join('<br>');
  $('algok').disabled = !(r && P.length === 3 && !ALG.err && !r.aff?.mirror);
}

function algUpdate() { algSolve(); algRender(); algDraw(); if (sheetPick?.alg) { sheetPickBanner(); sheetPickPreview(null); } }

function algMsg(t) { $('algmsg').textContent = t || ''; $('algmsg').hidden = !t; }

function algSize() { const r = $('algwrap').getBoundingClientRect(), d = devicePixelRatio || 1; algc.width = Math.max(1, Math.round(r.width*d)); algc.height = Math.max(1, Math.round(r.height*d)); algc.style.width = r.width + 'px'; algc.style.height = r.height + 'px'; algDraw(); }

function algFit() { if (!ALG.base) return; const r = $('algwrap').getBoundingClientRect(); ALG.z = Math.min(r.width/ALG.base.w, r.height/ALG.base.h) * 0.96; ALG.ox = (r.width - ALG.base.w*ALG.z)/2; ALG.oy = (r.height - ALG.base.h*ALG.z)/2; ALG.patch = null; algDraw(); }

const algToPt = (cx, cy) => { const r = algc.getBoundingClientRect(); return [(cx - r.left - ALG.ox)/ALG.z, (cy - r.top - ALG.oy)/ALG.z]; };

const algToPx = ([x, y]) => [x*ALG.z + ALG.ox, y*ALG.z + ALG.oy];

function algDraw_0(noHi) {
  const x = algx; if (!x?.setTransform) return; const d = devicePixelRatio || 1;
  x.setTransform(1,0,0,1,0,0); x.clearRect(0, 0, algc.width, algc.height); if (!ALG.base) return;
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.setTransform(d*ALG.z/ALG.base.scale, 0, 0, d*ALG.z/ALG.base.scale, d*ALG.ox, d*ALG.oy); x.drawImage(ALG.base.canvas, 0, 0);
  const P = ALG.patch; if (P && P.z === ALG.z) { x.setTransform(d*ALG.z/P.scale, 0, 0, d*ALG.z/P.scale, d*(ALG.ox + P.r[0]*ALG.z), d*(ALG.oy + P.r[1]*ALG.z)); x.drawImage(P.canvas, 0, 0); }
  x.setTransform(d, 0, 0, d, 0, 0);
  const r = ALG.res;
  ALG.slots.forEach((sl, i) => {
    const act = i === ALG.act, col = act ? '#ff2e7e' : '#06222e';
    if (r && sl.m) { // where the model point lands on the sheet with the current fit
      const q = algToSheet(r, sl.m); if (q) { const [px, py] = algToPx(q); x.strokeStyle = '#2563eb'; x.lineWidth = 2; x.setLineDash([4, 3]); x.beginPath(); x.arc(px, py, 9, 0, 7); x.stroke();
        if (sl.s) { const [sx, sy] = algToPx(sl.s); x.beginPath(); x.moveTo(sx, sy); x.lineTo(px, py); x.stroke(); } x.setLineDash([]); }
    }
    if (!sl.s) return;
    const [px, py] = algToPx(sl.s); x.strokeStyle = col; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px-14, py); x.lineTo(px-4, py); x.moveTo(px+4, py); x.lineTo(px+14, py); x.moveTo(px, py-14); x.lineTo(px, py-4); x.moveTo(px, py+4); x.lineTo(px, py+14); x.stroke();
    x.beginPath(); x.arc(px, py, 6, 0, 7); x.stroke();
    x.fillStyle = col; x.beginPath(); x.roundRect(px+8, py-28, 22, 20, 6); x.fill(); x.fillStyle = '#fff'; x.font = '600 12px Inter, sans-serif'; x.fillText(String(i+1), px+15, py-14);
  });
  algDrawSnap(x);
  if (!noHi) { clearTimeout(ALG.hiT); ALG.hiT = setTimeout(algHiRes, 220); }
}

async function algHiRes() {
  if (!ALG.base || !ALG.s) return;
  const d = devicePixelRatio || 1, need = ALG.z*d; if (need <= ALG.base.scale*1.05) { ALG.patch = null; return; }
  const r = algc.getBoundingClientRect(), a = algToPt(r.left, r.top), b = algToPt(r.right, r.bottom);
  const rect = [Math.max(0, a[0]), Math.max(0, a[1]), Math.min(ALG.base.w, b[0]), Math.min(ALG.base.h, b[1])]; if (rect[2] <= rect[0] || rect[3] <= rect[1]) return;
  const job = ++ALG.job, z = ALG.z, v = sheetVer(ALG.s);
  try { const out = await renderPdf(v.assetId, v.page, rect, {scale:need, thin:thinLines}); if (job === ALG.job && z === ALG.z) { ALG.patch = {canvas:out.canvas, scale:out.scale, r:rect, z}; algDraw(true); } } catch {}
}

function wire_sheets_align_2() {
  algc.addEventListener('wheel', e => {
    e.preventDefault(); if (!ALG.base) return;
    const r = algc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaY;
    const f = Math.exp(-Math.max(-300, Math.min(300, px)) * 0.0022), z = Math.max(0.05, Math.min(ALG.z*f, 400));
    ALG.ox = mx - (mx - ALG.ox) * z/ALG.z; ALG.oy = my - (my - ALG.oy) * z/ALG.z; ALG.z = z; ALG.hover = null; algDraw(); algHover();
  }, {passive:false});
}

function wire_sheets_align_3() {
  algc.addEventListener('pointermove', e => { const g = ALG.drag; if (!g) { if (e.pointerType !== 'touch') { ALG.mxy = {x:e.clientX, y:e.clientY, shift:e.shiftKey}; algHover(); } return; } if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4) g.moved = true; if (!g.moved) return; ALG.ox = g.ox + e.clientX - g.x; ALG.oy = g.oy + e.clientY - g.y; ALG.hover = null; algDraw(); });
  algc.addEventListener('pointerleave', () => { ALG.mxy = null; algHover(); });
  algc.addEventListener('pointerup', e => {
    const g = ALG.drag; ALG.drag = null; if (!g || !ALG.s) return;
    if (e.pointerType !== 'touch') ALG.mxy = {x:e.clientX, y:e.clientY, shift:e.shiftKey};
    if (g.moved || g.btn !== 0) { algDraw(); return algHover(); }
    if (PM.pane === 'alg') { pmClick(algSnap(e.clientX, e.clientY, e.shiftKey, e.pointerType === 'touch').p); return algHover(); }
    ALG.slots[ALG.act].s = algSnap(e.clientX, e.clientY, e.shiftKey, e.pointerType === 'touch').p; algAdvance(); algUpdate(); algHover();
  });
  new ResizeObserver(() => { if (ALG.s) algSize(); }).observe($('algwrap'));
  $('algpts').addEventListener('click', e => {
    const b = e.target.closest('button'), tr = e.target.closest('tr[data-ai]'); if (!tr) return;
    const i = +tr.dataset.ai; ALG.act = i;
    if (b?.dataset.ap === 's') ALG.slots[i].s = null;
    if (b?.dataset.ap === 'm') { ALG.slots[i].m = null; ALG.slots[i].n = null; }
    algUpdate();
  });
  $('algkind').onchange = algUpdate;
  $('algscale').oninput = () => { const t = $('algscale').value.trim(); $('algscale').classList.toggle('bad', !!t && !parseScale(t)); $('algscalefix').checked = !!t; algFixUI(); algUpdate(); };
  $('algscalefix').onchange = () => { algFixUI(); algUpdate(); };
  $('algfix').onchange = algUpdate;
  $('algfit').onclick = algFit;
}

function algFixUI() { const f = $('algscalefix').checked; if (f) $('algfix').checked = false; $('algfix').disabled = f; $('algfix').parentElement.title = f ? 'Off while the scale is fixed' : ''; }

/* snapping on the sheet side: on by default, the box or F3 turns it off, Shift clicks freely */
function algSnapUI() {
  const c = $('algsnap'); if (!c) return; c.checked = snapOn;
  $('algsnapst').textContent = !snapOn ? '' : ALG.geomState === 'loading' ? '(reading lines…)' : ALG.geomState === 'none' ? '(no lines in this PDF)' : ALG.geomState === 'err' ? '(could not read lines)' : '';
}

function algLoadGeom(s, v) {
  ALG.geom = null; ALG.geomState = 'loading'; algSnapUI();
  sheetGeom(v.assetId, v.page).then(g => { if (ALG.s !== s) return; ALG.geom = g; ALG.geomState = g.ns || g.np ? 'ok' : 'none'; algSnapUI(); algHover(); })
    .catch(() => { if (ALG.s === s) { ALG.geomState = 'err'; algSnapUI(); } });
}

/* where a click at screen (cx, cy) lands on the sheet: snapped unless snapping is off, the lines are not read yet, or Shift is held */
function algSnap(cx, cy, free, touch) {
  const p = algToPt(cx, cy);
  if (free || !snapOn || !ALG.geom) return {p, kind:null, segs:[]};
  return sheetSnap(ALG.geom, p[0], p[1], (touch ? SNAP_PX_TOUCH : SNAP_PX) / ALG.z) || {p, kind:null, segs:[]};
}

function algHover() {
  cancelAnimationFrame(ALG.hovT); const m = ALG.mxy;
  if (!m || !ALG.base || ALG.drag) { if (ALG.hover) { ALG.hover = null; algDraw(true); } return; }
  ALG.hovT = requestAnimationFrame(() => { ALG.hover = algSnap(m.x, m.y, m.shift); algDraw(true); });
}

function algDrawSnap(x) {
  const h = ALG.hover; if (!h || !h.kind) return;
  const S = ALG.geom?.S;
  if (S && h.segs?.length) { x.strokeStyle = 'rgba(0,179,122,.75)'; x.lineWidth = 3; x.beginPath(); for (const k of h.segs) { const a = algToPx([S[k*5], S[k*5+1]]), b = algToPx([S[k*5+2], S[k*5+3]]); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); } x.stroke(); }
  const [px, py] = algToPx(h.p), r = 7;
  const shape = () => {
    x.beginPath();
    if (h.kind === 'end') x.rect(px - r, py - r, 2*r, 2*r);
    else if (h.kind === 'mid') { x.moveTo(px, py - r - 1); x.lineTo(px + r + 1, py + r); x.lineTo(px - r - 1, py + r); x.closePath(); }
    else if (h.kind === 'int') { x.moveTo(px - r, py - r); x.lineTo(px + r, py + r); x.moveTo(px + r, py - r); x.lineTo(px - r, py + r); }
    else if (h.kind === 'ctr') { x.arc(px, py, r, 0, 7); x.moveTo(px - r - 3, py); x.lineTo(px + r + 3, py); x.moveTo(px, py - r - 3); x.lineTo(px, py + r + 3); }
    else { x.moveTo(px - r, py - r); x.lineTo(px + r, py - r); x.lineTo(px - r, py + r); x.lineTo(px + r, py + r); x.closePath(); }
  };
  x.lineWidth = 4; x.strokeStyle = '#fff'; shape(); x.stroke(); x.lineWidth = 2; x.strokeStyle = SNAP_COL; shape(); x.stroke();
  const t = SNAP_NAME[h.kind]; x.font = '600 12px Inter, sans-serif'; const w = x.measureText(t).width + 12;
  x.fillStyle = SNAP_COL; x.beginPath(); x.roundRect(px + 12, py + 10, w, 20, 6); x.fill(); x.fillStyle = '#fff'; x.fillText(t, px + 18, py + 24);
}

function wire_sheets_align_4() {
  addEventListener('keyup', e => { if (e.key === 'Shift' && ALG.s && ALG.mxy) { ALG.mxy.shift = false; algHover(); } });
  $('algclr').onclick = () => { ALG.slots = [{}, {}, {}].map(() => ({s:null, m:null, n:null})); ALG.act = 0; algUpdate(); };
}

function algDraw(noHi) { const f = algDraw_0; f(noHi); if (PM.pane === 'alg' && ALG.base) { const d = devicePixelRatio || 1; algx.setTransform(d, 0, 0, d, 0, 0); pmDraw(algx, algToPx, ALG.hover); } }
