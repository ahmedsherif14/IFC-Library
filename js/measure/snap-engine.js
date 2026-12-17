'use strict';
/* measure/snap-engine.js: ONE snapping engine for every tool that picks a point in 3D.
   snapAt(x, y) → {p, kind, n, hit} | null. Kinds: vertex, mid, center, edge, face, grid, gridx (measure/snapping.js),
   plus cloud (a point of a point cloud) and secv / sec (corner / edge of a section cut).
   Other tools (Move, Sheets, Project axes, …) call SNAP.at(x, y) and SNAP.show(s) / SNAP.hide() for the glyph. */

const SNAP = {
  at:(x, y) => snapAt(x, y),
  show:s => snapGlyphShow(s),
  hide:() => { if (snapGlyph) snapGlyph.hidden = true; if (snapTag) snapTag.hidden = true; },
  screen:p => scrOf(p, cv.getBoundingClientRect()),
};

const snapScrD = (p, x, y) => { const s = SNAP.screen(p); return s[2] > 1 ? Infinity : Math.hypot(s[0] - x, s[1] - y); };

/* ---------- section cut edges: where the model's triangles meet an active section plane ---------- */
const SEC_SEG = new WeakMap();   // mesh → {sig, segs:Float32Array (6 per segment)}

function secSegs(m, pl) {
  const sig = pl.normal.toArray().map(v => v.toFixed(6)).join(',') + ',' + pl.constant.toFixed(6) + ',' + m.matrixWorld.elements.join(',');
  let c = SEC_SEG.get(m); if (c && c.sig === sig) return c.segs;
  const T = triWorld(m), out = [], n = pl.normal, k = pl.constant, v = [0, 0, 0];
  for (let i = 0; i < T.length; i += 9) {
    for (let j = 0; j < 3; j++) v[j] = n.x * T[i + j*3] + n.y * T[i + j*3 + 1] + n.z * T[i + j*3 + 2] + k;
    const pts = [];
    for (let j = 0; j < 3; j++) { const a = j, b = (j + 1) % 3; if ((v[a] > 0) === (v[b] > 0)) continue; const t = v[a] / (v[a] - v[b]); for (let q = 0; q < 3; q++) pts.push(T[i + a*3 + q] + t * (T[i + b*3 + q] - T[i + a*3 + q])); }
    if (pts.length === 6) out.push(...pts);
  }
  const segs = new Float32Array(out); SEC_SEG.set(m, {sig, segs}); return segs;
}

function snapSection(x, y) {
  if (!snapOpt.s || typeof activePlanes === 'undefined' || !activePlanes.length) return null;
  const r = cv.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); castRay(ndc);
  let best = null; const A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Vector3();
  for (const pl of activePlanes) {
    if (!ray.ray.intersectPlane(pl, Q) || clipped(Q.clone().addScaledVector(pl.normal, 1e-4))) continue;
    const tol = secWpp(Q) * 40, box = new THREE.Box3(Q.clone().subScalar(tol), Q.clone().addScalar(tol));
    let n = 0;
    for (const m of meshByKey.values()) {
      if (!m.visible || !m.userData.wb?.intersectsBox(box)) continue; if (++n > 40) break;
      const S = secSegs(m, pl);
      for (let i = 0; i < S.length; i += 6) {
        A.set(S[i], S[i+1], S[i+2]); B.set(S[i+3], S[i+4], S[i+5]);
        for (const P of [A, B]) { const d = snapScrD(P, x, y); if (d < 12 && (!best || best.kind !== 'secv' || d < best.d)) best = {p:P.clone(), d, kind:'secv', n:pl.normal.clone()}; }
        if (best?.kind === 'secv') continue;
        const a = SNAP.screen(A), b = SNAP.screen(B), dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx*dx + dy*dy; if (!L2) continue;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)), d = Math.hypot(a[0] + t*dx - x, a[1] + t*dy - y);
        if (d < 8 && (!best || d < best.d)) best = {p:A.clone().lerp(B, t), d, kind:'sec', n:pl.normal.clone()};
      }
    }
  }
  return best;
}

/* ---------- point clouds: the cloud point nearest the cursor ---------- */
const snapCloudRay = new THREE.Raycaster();

function snapCloud(x, y) {
  if (!snapOpt.p) return null;
  const objs = []; scene.traverseVisible(o => { if (o.isPoints && o.parent?.name === 'r3cloud') objs.push(o); }); if (!objs.length) return null;
  const r = cv.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); snapCloudRay.setFromCamera(ndc, camera);
  const c = new THREE.Vector3(); objs[0].parent.getWorldPosition(c);
  snapCloudRay.params.Points = {threshold:secWpp(c) * 8};
  const hs = snapCloudRay.intersectObjects(objs, false).filter(h => !clipped(h.point) && !(typeof pcCropped === 'function' && pcCropped(h.point, h))).slice(0, 200);
  let best = null;
  for (const h of hs) { const d = snapScrD(h.point, x, y); if (d < 8 && (!best || d < best.d - 0.5 || (Math.abs(d - best.d) <= 0.5 && h.distance < best.dist))) best = {p:h.point.clone(), d, dist:h.distance, kind:'cloud', n:snapCloudRay.ray.direction.clone().negate()}; }
  return best;
}

/* ---------- the engine: model snaps first, then section edges and cloud points when they are nearer on screen ---------- */
function snapAt(x, y) {
  let s = modelSnapAt(x, y);
  const base = s && s.kind !== 'face' ? snapScrD(s.p, x, y) : Infinity;
  for (const c of [snapSection(x, y), snapCloud(x, y)]) {
    if (!c) continue;
    if (s?.hit && c.kind === 'cloud' && s.hit.distance < c.dist - secWpp(c.p) * 4) continue;   // the model is in front of the cloud
    if (c.d < base || (c.kind === 'secv' && s?.kind !== 'vertex')) { s = {p:c.p, kind:c.kind, n:c.n, hit:s?.hit || null}; }
  }
  if (measureMode && s && /^(cloud|secv|sec)$/.test(s.kind)) { snapTagAt(s, x, y); snapGlyphShow(s); }
  return s;
}

function snapGlyphShow(s) {
  if (!snapGlyph) return;
  if (!s || s.kind === 'face' || !GLYPH[s.kind]) { snapGlyph.hidden = true; return; }
  const r = cv.getBoundingClientRect(), p = scrOf(s.p, r), k = SNAPN[s.kind] || SNAPN.face;
  snapGlyph.innerHTML = '<svg viewBox="0 0 20 20" style="stroke:' + k[2] + '">' + GLYPH[s.kind] + '</svg>';
  snapGlyph.style.left = p[0] + 'px'; snapGlyph.style.top = p[1] + 'px'; snapGlyph.hidden = false;
}

function wire_measure_snap_engine() {
  snapOpt = Object.assign({p:true, s:true}, snapOpt);
  Object.assign(SNAPN, {cloud:['•', 'Cloud point', '#d97706'], secv:['□', 'Section corner', '#e11d48'], sec:['✕', 'Section edge', '#e11d48']});
  Object.assign(GLYPH, {cloud:'<circle cx="10" cy="10" r="3"/><circle cx="10" cy="10" r="7.5"/>', secv:'<rect x="3" y="3" width="14" height="14"/><path d="M3 17 17 3"/>', sec:'<path d="M4 4l12 12M16 4 4 16"/><path d="M2 10h16"/>'});
  /* Snap to: Cloud points and Section edges */
  const l = document.querySelector('#mkpanel .mksnapl');
  if (l && !l.querySelector('[data-snp3]')) {
    l.insertAdjacentHTML('beforeend', [['p', 'Cloud points', 'Points of a loaded point cloud'], ['s', 'Section edges', 'Corners and edges where a section plane cuts the model']].map(([k, t, ti]) => '<label class="chk" title="' + ti + '"><input type="checkbox" data-snp3="' + k + '"' + (snapOpt[k] ? ' checked' : '') + '> ' + t + '</label>').join(''));
    l.dispatchEvent(new Event('change'));
  }
  document.addEventListener('change', e => { const k = e.target.dataset?.snp3; if (!k) return; snapOpt[k] = e.target.checked; store.set('snapOpt', snapOpt); toast((e.target.checked ? 'Snapping to ' : 'Not snapping to ') + (k === 'p' ? 'cloud points' : 'section edges')); });
}
