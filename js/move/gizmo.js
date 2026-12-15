'use strict';
/* move/gizmo.js: 3D move / rotate / scale handles */

let gzBuild = gzBuild_0;

let gzBoxUI = gzBoxUI_0;

/* ================= move handles in 3D: arrows to slide, rings to turn, a value box to type ================= */
const gzG = new THREE.Group();

function wire_move_gizmo() {
  gzG.visible = false;
  scene.add(gzG);
  gzBox = document.createElement('div');
  gzBox.className = 'gzbox';
  gzBox.hidden = true;
  stage.appendChild(gzBox);
  gzBox.addEventListener('keydown', e => {
    e.stopPropagation(); if (e.key !== 'Enter' || e.target.dataset.gz !== 'v' || !gz) return;
    const ax = gzBox.querySelector('[data-gz="ax"]').value, kind = gzBox.querySelector('[data-gz="kind"]').value; gzLast = {ax, kind};
    if (kind === 'rot') { const a = +String(e.target.value).replace('°', '').replace('−', '-'); if (!isFinite(a) || !a) return toast('Type an angle, e.g. 15 or -90'); gzRotate(a, ax, gzPivots(gz.keys)); toast('Turned ' + a + '° about ' + ax.toUpperCase()); }
    else { const v = parseLen(e.target.value); if (!isFinite(v) || !v) return toast('Type a distance, e.g. 450 mm or 2\'-3"'); moveSel2(ax === 'x' ? v : 0, ax === 'y' ? v : 0, ax === 'z' ? v : 0, 0); toast('Moved ' + fmtLen(v, true) + ' along ' + ax.toUpperCase()); }
    e.target.value = '';
  });
  gzBox.addEventListener('change', e => { if (e.target.dataset.gz === 'ax' || e.target.dataset.gz === 'kind') gzLast = {ax:gzBox.querySelector('[data-gz="ax"]').value, kind:gzBox.querySelector('[data-gz="kind"]').value}; if (e.target.dataset.gz === 'kind') gzBoxUI(); });
  gzBox.addEventListener('pointerdown', e => e.stopPropagation());
  cv.addEventListener('pointermove', e => {
    if (gzDrag || e.buttons || !gz) return;
    const h = gzHit(e.clientX, e.clientY), k = h ? h.ax + h.kind : '', was = gzHov ? gzHov.ax + gzHov.kind : '';
    if (k !== was) { gzHov = h; gzBuild(); cv.style.cursor = h ? (h.kind === 'rot' ? 'grab' : 'move') : ''; cv.title = h ? (h.kind === 'rot' ? 'Drag to turn about ' : 'Drag to move along ') + h.ax.toUpperCase() + ' (Shift snaps)' : ''; redraw(); }
  });
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !gz || measureMode) return; const h = gzHit(e.clientX, e.clientY); if (!h) return;
    e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
    const d = gz.A[h.ax].clone(), C0 = gz.C.clone(), keys = [...gz.keys];
    gzDrag = {ax:h.ax, kind:h.kind, d, C0, keys, applied:0, rl:new Map(keys.map(k => [k, moves.get(k)?.rots?.length || 0]))};
    if (h.kind === 'move') gzDrag.t0 = gzAlong(e.clientX, e.clientY, C0, d) ?? 0;
    else { const R = gzRay(e.clientX, e.clientY), den = d.dot(R.direction), t = Math.abs(den) > 1e-6 ? d.dot(C0.clone().sub(R.origin)) / den : 0, p = R.origin.clone().addScaledVector(R.direction, t).sub(C0); p.addScaledVector(d, -p.dot(d)); gzDrag.v0 = p.lengthSq() > 1e-12 ? p.normalize() : gzBasis(d)[0]; gzDrag.prev = 0; gzDrag.tot = 0; gzDrag.piv = gzPivots(keys); }
    gzLast = {ax:h.ax, kind:h.kind}; gzBoxUI(true);
    let raf = 0, last = null;
    const step = () => {
      raf = 0; if (!gzDrag || !last) return; const D = gzDrag;
      let total;
      if (D.kind === 'move') { const t = gzAlong(last.x, last.y, D.C0, D.d); if (t == null) return; total = t - D.t0; if (last.shift) { const s = gzStep(); total = Math.round(total / s) * s; } }
      else { const a = gzAngle(last.x, last.y, D.C0, D.d, D.v0); if (a == null) return; let da = a - D.prev; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; D.prev = a; D.tot += da; total = D.tot * 180 / Math.PI; if (last.shift) total = Math.round(total / 15) * 15; }
      const delta = total - D.applied; if (Math.abs(delta) < 1e-9) return;
      if (D.kind === 'move') moveSel2(D.ax === 'x' ? delta : 0, D.ax === 'y' ? delta : 0, D.ax === 'z' ? delta : 0, 0); else gzRotate(delta, D.ax, D.piv);
      D.applied = total; gzBoxUI(true);
    };
    const mv = ev => { last = {x:ev.clientX, y:ev.clientY, shift:ev.shiftKey}; if (!raf) raf = requestAnimationFrame(step); };
    const end = (cancel) => {
      removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('keydown', key, true); cancelAnimationFrame(raf);
      const D = gzDrag; if (!D) return;
      if (cancel && Math.abs(D.applied) > 1e-9) { if (D.kind === 'move') moveSel2(D.ax === 'x' ? -D.applied : 0, D.ax === 'y' ? -D.applied : 0, D.ax === 'z' ? -D.applied : 0, 0); else gzRotate(-D.applied, D.ax, D.piv); }
      /* one line in the change report per drag, not one per mouse step */
      for (const k of D.keys) { const r = moves.get(k)?.rots; const i0 = D.rl.get(k) || 0; if (r && r.length > i0 + 1) { const add = r.splice(i0); const sum = add.reduce((s, x) => s + x.deg, 0); if (Math.abs(sum) > 1e-9) r.push({...add[0], deg:+sum.toFixed(6)}); } else if (r && cancel) r.splice(i0); }
      if (!cancel && Math.abs(D.applied) > 1e-9) toast((D.kind === 'rot' ? 'Turned ' : 'Moved ') + gzFmt(D.kind, D.applied) + ' ' + (D.kind === 'rot' ? 'about ' : 'along ') + D.ax.toUpperCase());
      gzDrag = null; controls.enabled = true; gzBoxUI(); gzSoon();
      const eat = ev => { ev.stopImmediatePropagation(); ev.preventDefault(); }; addEventListener('click', eat, {capture:true, once:true}); setTimeout(() => removeEventListener('click', eat, true), 400);
    };
    const up = ev => { ev.stopImmediatePropagation(); end(false); };
    const key = ev => { if (ev.key === 'Escape') { ev.stopImmediatePropagation(); end(true); toast('Drag undone'); } };
    addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); addEventListener('keydown', key, true);
  }, true);
  { const f = renderMovePanel; renderMovePanel = function (...a) { const r = f(...a); gzSoon(); return r; }; }
  try { new MutationObserver(gzSoon).observe($('mvpanel'), {attributes:true, attributeFilter:['hidden']}); } catch {}
}

const GZC = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'}, GZH = '#f59e0b', gzMats = new Map();

const gzM = (c, kind) => { const k = c + kind; if (!gzMats.has(k)) gzMats.set(k, kind === 'l' ? new THREE.LineBasicMaterial({color:c, depthTest:false, transparent:true}) : new THREE.MeshBasicMaterial({color:c, depthTest:false, depthWrite:false, transparent:true, side:THREE.DoubleSide})); return gzMats.get(k); };

let gz = null, gzHov = null, gzDrag = null, gzLast = {ax:'x', kind:'move'}, gzRaf = 0;

let gzBox;

const gzKeys = () => [...sel].filter(k => { const m = meshByKey.get(k); return m?.visible && m.userData.L?.role === 'view'; });

const gzBasis = d => { const a = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), u = a.clone().cross(d).normalize(); return [u, d.clone().cross(u).normalize()]; };

const GZ_R = 0.62, GZ_A0 = 0.16, GZ_A1 = 1;

function gzBuild_0() {
  clearGroup(gzG); if (!gz) { gzG.visible = false; return; }
  for (const ax of ['x', 'y', 'z']) {
    const d = gz.A[ax], hm = gzHov?.ax === ax, c = hm ? GZH : GZC[ax];
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([d.clone().multiplyScalar(GZ_A0), d.clone().multiplyScalar(GZ_A1)]), gzM(hm && gzHov.kind === 'move' ? GZH : GZC[ax], 'l')); ln.renderOrder = 1006;
    const cg = new THREE.ConeGeometry(0.06, 0.2, 16); cg.translate(0, 0.1, 0); const cone = new THREE.Mesh(cg, gzM(hm && gzHov.kind === 'move' ? GZH : GZC[ax], 'm'));
    cone.position.copy(d).multiplyScalar(GZ_A1); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); cone.renderOrder = 1006;
    const [u, w] = gzBasis(d), pts = []; for (let i = 0; i <= 64; i++) { const t = i / 64 * Math.PI * 2; pts.push(u.clone().multiplyScalar(GZ_R * Math.cos(t)).addScaledVector(w, GZ_R * Math.sin(t))); }
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gzM(hm && gzHov.kind === 'rot' ? GZH : c === GZH ? GZC[ax] : c, 'l')); ring.renderOrder = 1006;
    gzG.add(ln, cone, ring);
  }
  gzG.position.copy(gz.C); gzG.visible = true;
}

function gzRefresh() {
  gzRaf = 0;
  const keys = $('mvpanel').hidden || walk ? [] : gzKeys();
  if (!keys.length) { if (gz || gzG.visible) { gz = null; gzBuild(); gzBox.hidden = true; redraw(); } return; }
  const A = itemAxes(keys[0]), N = v => v.clone().normalize();
  gz = {keys, C:boxOf(keys).getCenter(new THREE.Vector3()), A:{x:N(A.x), y:N(A.y), z:N(A.z)}};
  gzBuild(); gzBoxUI(); redraw();
}

function gzSoon() { if (!gzRaf) gzRaf = requestAnimationFrame(gzRefresh); }

const gzScale = () => gz ? secWpp(gz.C) * 90 : 1;

function gzScr(p) { const r = cv.getBoundingClientRect(), v = p.clone().project(camera); return [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top]; }

function gzSegD(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0; return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y); }

function gzHit_0(x, y) {
  if (!gz || !gzG.visible) return null; const S = gzScale(); let best = null;
  for (const ax of ['x', 'y', 'z']) {
    const d = gz.A[ax], a = gzScr(gz.C.clone().addScaledVector(d, GZ_A0 * S)), b = gzScr(gz.C.clone().addScaledVector(d, (GZ_A1 + 0.2) * S)), dm = gzSegD(x, y, a, b);
    if (dm < 11 && (!best || dm < best.d)) best = {ax, kind:'move', d:dm};
    const [u, w] = gzBasis(d); let prev = null;
    for (let i = 0; i <= 48; i++) { const t = i / 48 * Math.PI * 2, q = gzScr(gz.C.clone().addScaledVector(u, GZ_R * S * Math.cos(t)).addScaledVector(w, GZ_R * S * Math.sin(t))); if (prev) { const dr = gzSegD(x, y, prev, q); if (dr < 9 && (!best || dr < best.d)) best = {ax, kind:'rot', d:dr}; } prev = q; }
  }
  return best;
}

function gzRay(x, y) { const r = cv.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), camera); return rc.ray; }

/* how far along the axis line the mouse ray passes closest */
function gzAlong(x, y, C, d) { const R = gzRay(x, y), w0 = C.clone().sub(R.origin), b = d.dot(R.direction), dd = d.dot(w0), e = R.direction.dot(w0), den = 1 - b * b; return den < 1e-6 ? null : (b * e - dd) / den; }

function gzAngle(x, y, C, d, v0) { const R = gzRay(x, y), den = d.dot(R.direction); if (Math.abs(den) < 1e-6) return null; const t = d.dot(C.clone().sub(R.origin)) / den, p = R.origin.clone().addScaledVector(R.direction, t).sub(C); p.addScaledVector(d, -p.dot(d)); if (p.lengthSq() < 1e-12) return null; return Math.atan2(v0.clone().cross(p).dot(d), v0.dot(p)); }

/* turn the selection about a fixed point, so a long drag does not drift */
function gzRotate(deg, axKey, pivots) {
  const upW = new THREE.Vector3(0, 1, 0);
  for (const k of gzDrag ? gzDrag.keys : gz.keys) {
    const m = meshByKey.get(k); if (!m) continue; const A = itemAxes(k), axis = A[axKey].clone().normalize(), piv = pivots.get(k);
    const D = new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, deg * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
    let mv = moves.get(k); if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.edges = null;
    const up = axis.dot(upW); if (Math.abs(up) > 0.9999) mv.rot += deg * Math.sign(up); else (mv.rots ||= []).push({axis:[+axis.x.toFixed(6), +(-axis.z).toFixed(6), +axis.y.toFixed(6)], deg, about:mvOpt.piv === 'each' ? 'its own centre' : 'the centre of the selection'});
    setMeshMatrix(m, mv.W);
  }
  afterMoves();
}

const gzPivots = keys => { const C = boxOf(keys).getCenter(new THREE.Vector3()), P = new Map(); for (const k of keys) P.set(k, mvOpt.piv === 'each' ? meshByKey.get(k).userData.wb.getCenter(new THREE.Vector3()) : C.clone()); return P; };

const gzStep = () => { try { return sxStep(); } catch { return 0.0254; } };

const gzFmt = (kind, v) => kind === 'rot' ? (+v.toFixed(2)) + '°' : fmtLen(v, true);

function gzBoxUI_0(live) {
  if (!gz) { gzBox.hidden = true; return; }
  gzBox.hidden = false;
  if (live) { gzBox.innerHTML = '<b style="color:' + GZC[gzDrag.ax] + '">' + gzDrag.ax.toUpperCase() + '</b> ' + (gzDrag.kind === 'rot' ? 'turn ' : 'move ') + '<b>' + gzFmt(gzDrag.kind, gzDrag.applied) + '</b>' + (gzDrag.kind === 'rot' ? '' : '') + '<span class="mute"> · Shift snaps · Esc undoes</span>'; return; }
  const L = gzLast;
  gzBox.innerHTML = '<select data-gz="ax" aria-label="Axis">' + ['x', 'y', 'z'].map(a => '<option value="' + a + '"' + (L.ax === a ? ' selected' : '') + '>' + a.toUpperCase() + '</option>').join('') + '</select>' +
    '<select data-gz="kind" aria-label="Move or turn"><option value="move"' + (L.kind === 'move' ? ' selected' : '') + '>Move</option><option value="rot"' + (L.kind === 'rot' ? ' selected' : '') + '>Turn °</option></select>' +
    '<input data-gz="v" placeholder="' + (L.kind === 'rot' ? '15' : esc(unitHint())) + '" aria-label="Value" title="Type a distance or angle and press Enter"><span class="mute">Enter</span>';
}

function wire_move_gizmo_2() {
  { const f = renderer.render.bind(renderer);
    renderer.render = function (sc, c) {
      if (sc === scene && gzG.visible && gz) { gzG.scale.setScalar(gzScale()); gzG.updateMatrixWorld(true); }
      const r = f(sc, c);
      if (sc === scene && c === camera && !cutBusy && CUT.mode !== 'off' && activePlanes.length && renderer.getRenderTarget() === null && cutOK()) {
        cutBusy = true;
        try { drawCuts(f); } catch (e) { CUT.mode = 'off'; store.set('secCut', CUT); try { sxUI(); } catch {} toast('Cut faces could not be drawn here, so they are off'); console.warn(e); }
        finally { cutBusy = false; }
      }
      if (sc === scene && gz && !gzDrag && !gzBox.hidden) gzBoxPlace();
      return r;
    };
  }
}

function gzBoxPlace() { const r = stage.getBoundingClientRect(), [x, y] = gzScr(gz.C.clone().addScaledVector(gz.A.x, GZ_A1 * gzScale() * 0.5)); gzBox.style.left = Math.max(4, Math.min(r.width - 240, x - r.left + 24)) + 'px'; gzBox.style.top = Math.max(4, Math.min(r.height - 40, y - r.top + 18)) + 'px'; }

const gzTab = () => ($('mvpanel')?.dataset.trt || trTab || 'move');

const GZ_SC = 0.085;

function gzBuild_1() {
  clearGroup(gzG); if (!gz) { gzG.visible = false; return; }
  const tab = gzTab(), hv = (ax, kind) => gzHov && gzHov.ax === ax && gzHov.kind === kind;
  for (const ax of ['x', 'y', 'z']) {
    const d = gz.A[ax];
    if (tab === 'move' || tab === 'sc') {
      const kind = tab === 'move' ? 'move' : 'sc', col = hv(ax, kind) ? GZH : GZC[ax];
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([d.clone().multiplyScalar(GZ_A0), d.clone().multiplyScalar(GZ_A1)]), gzM(col, 'l')); ln.renderOrder = 1006; gzG.add(ln);
      if (tab === 'move') { const cg = new THREE.ConeGeometry(0.06, 0.2, 16); cg.translate(0, 0.1, 0); const cone = new THREE.Mesh(cg, gzM(col, 'm')); cone.position.copy(d).multiplyScalar(GZ_A1); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); cone.renderOrder = 1006; gzG.add(cone); }
      else { const cube = new THREE.Mesh(new THREE.BoxGeometry(GZ_SC, GZ_SC, GZ_SC), gzM(col, 'm')); cube.position.copy(d).multiplyScalar(GZ_A1); cube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); cube.renderOrder = 1006; gzG.add(cube); }
    } else {
      const col = hv(ax, 'rot') ? GZH : GZC[ax], [u, w] = gzBasis(d), pts = [];
      for (let i = 0; i <= 64; i++) { const t = i / 64 * Math.PI * 2; pts.push(u.clone().multiplyScalar(GZ_R * Math.cos(t)).addScaledVector(w, GZ_R * Math.sin(t))); }
      const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gzM(col, 'l')); ring.renderOrder = 1006; gzG.add(ring);
    }
  }
  if (tab === 'sc') { const c = new THREE.Mesh(new THREE.BoxGeometry(GZ_SC * 1.5, GZ_SC * 1.5, GZ_SC * 1.5), gzM(hv('u', 'sc') ? GZH : '#94a3b8', 'm')); c.renderOrder = 1007; gzG.add(c); }
  gzG.position.copy(gz.C); gzG.visible = true;
}

function wire_move_gizmo_3() {
  gzBuild = gzBuild_1;
  /* the hover hint for scale handles */
  cv.addEventListener('pointermove', e => { if (gzDrag || sxDragSc || e.buttons || !gz || gzTab() !== 'sc') return; const h = gzHit(e.clientX, e.clientY); cv.style.cursor = h ? 'nwse-resize' : ''; cv.title = h ? (h.ax === 'u' ? 'Drag to scale the same on all axes' : 'Drag to scale along ' + h.ax.toUpperCase()) + ' (Shift snaps to 0.1)' : ''; });
  addEventListener('pointerdown', e => {
    if (e.target !== cv || e.button !== 0 || !gz || measureMode || gzTab() !== 'sc') return;
    const h = gzHit(e.clientX, e.clientY); if (!h) return;
    e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
    const keys = [...gz.keys], C0 = gz.C.clone(), d = h.ax === 'u' ? null : gz.A[h.ax].clone(), S = gzScale(), c = gzScr(C0);
    const D = sxDragSc = {ax:h.ax, keys, C0, d, P:gzPivots(keys), f:1, n0:new Map(keys.map(k => [k, moves.get(k)?.sc?.length || 0])), id:e.pointerId,
      t0:d ? (gzAlong(e.clientX, e.clientY, C0, d) ?? GZ_A1 * S) : null, r0:Math.max(8, Math.hypot(e.clientX - c[0], e.clientY - c[1])), cs:c};
    if (d && Math.abs(D.t0) < 1e-6) D.t0 = GZ_A1 * S;
    let raf = 0, last = null;
    const step = () => {
      raf = 0; if (!last || sxDragSc !== D) return;
      let f;
      if (D.d) { const t = gzAlong(last.x, last.y, D.C0, D.d); if (t == null) return; f = t / D.t0; }
      else f = Math.hypot(last.x - D.cs[0], last.y - D.cs[1]) / D.r0;
      if (!isFinite(f)) return; f = Math.max(0.02, f); if (last.shift) f = Math.max(0.1, Math.round(f * 10) / 10);
      const r = f / D.f; if (Math.abs(r - 1) < 1e-6) return;
      scaleKeys(D.keys, D.ax === 'u' ? [r, r, r] : ['x', 'y', 'z'].map(a => a === D.ax ? r : 1), D.P); D.f = f;
      gzBox.hidden = false; gzBox.innerHTML = '<b style="color:' + (GZC[D.ax] || 'inherit') + '">' + (D.ax === 'u' ? 'All axes' : D.ax.toUpperCase()) + '</b> scale <b>×' + (+f.toFixed(3)) + '</b><span class="mute">Shift snaps · Esc undoes</span>';
    };
    const mv = ev => { last = {x:ev.clientX, y:ev.clientY, shift:ev.shiftKey}; if (!raf) raf = requestAnimationFrame(step); };
    const end = cancel => {
      removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('keydown', key, true); cancelAnimationFrame(raf);
      if (sxDragSc !== D) return; sxDragSc = null; controls.enabled = true;
      if (cancel && Math.abs(D.f - 1) > 1e-9) { const r = 1 / D.f; scaleKeys(D.keys, D.ax === 'u' ? [r, r, r] : ['x', 'y', 'z'].map(a => a === D.ax ? r : 1), D.P); }
      /* one line in the change report per drag */
      for (const k of D.keys) { const s = moves.get(k)?.sc, i0 = D.n0.get(k) || 0; if (!s || s.length <= i0) continue; const add = s.splice(i0); if (cancel) continue; const f3 = [0, 1, 2].map(i => add.reduce((p, x) => p * x.f[i], 1)); if (f3.some(v => Math.abs(v - 1) > 1e-9)) s.push({...add[0], f:f3.map(v => +v.toFixed(6))}); }
      if (!cancel && Math.abs(D.f - 1) > 1e-9) toast('Scaled ×' + (+D.f.toFixed(3)) + (D.ax === 'u' ? ' on all axes' : ' along ' + D.ax.toUpperCase())); else if (cancel) toast('Scale undone');
      gzBoxUI(); gzSoon();
      const eat = ev => { ev.stopImmediatePropagation(); ev.preventDefault(); }; addEventListener('click', eat, {capture:true, once:true}); setTimeout(() => removeEventListener('click', eat, true), 400);
    };
    const up = ev => { if (ev.pointerId !== D.id) return; ev.stopImmediatePropagation(); end(false); };
    const key = ev => { if (ev.key === 'Escape') { ev.stopImmediatePropagation(); end(true); } };
    addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); addEventListener('keydown', key, true);
  }, true);
  gzBoxUI = gzBoxUI_1;
}

function gzHit(x, y) { const f = gzHit_0;
  if (!gz || !gzG.visible) return null; const tab = gzTab();
  const S = gzScale(); let best = null;
  if (tab === 'move') { for (const ax of ['x', 'y', 'z']) { const d = gz.A[ax], dm = gzSegD(x, y, gzScr(gz.C.clone().addScaledVector(d, GZ_A0 * S)), gzScr(gz.C.clone().addScaledVector(d, (GZ_A1 + 0.2) * S))); if (dm < 11 && (!best || dm < best.d)) best = {ax, kind:'move', d:dm}; } return best; }
  if (tab === 'rot') { for (const ax of ['x', 'y', 'z']) { const [u, w] = gzBasis(gz.A[ax]); let prev = null; for (let i = 0; i <= 48; i++) { const t = i / 48 * Math.PI * 2, q = gzScr(gz.C.clone().addScaledVector(u, GZ_R * S * Math.cos(t)).addScaledVector(w, GZ_R * S * Math.sin(t))); if (prev) { const dr = gzSegD(x, y, prev, q); if (dr < 9 && (!best || dr < best.d)) best = {ax, kind:'rot', d:dr}; } prev = q; } } return best; }
  const c = gzScr(gz.C);
  const dc = Math.hypot(c[0] - x, c[1] - y); if (dc < 13) best = {ax:'u', kind:'sc', d:dc};
  for (const ax of ['x', 'y', 'z']) { const a = gzScr(gz.C.clone().addScaledVector(gz.A[ax], GZ_A0 * S)), b = gzScr(gz.C.clone().addScaledVector(gz.A[ax], GZ_A1 * S)), dm = gzSegD(x, y, a, b); if (dm < 10 && (!best || dm < best.d)) best = {ax, kind:'sc', d:dm}; }
  return best;
}

/* scale by dragging a handle */
function scaleKeys(keys, fv, P) {
  for (const k of keys) {
    const m = meshByKey.get(k); if (!m) continue; const A = itemAxes(k), ax = ['x', 'y', 'z'].map(a => A[a].clone().normalize());
    const B = new THREE.Matrix4().makeBasis(ax[0], ax[1], ax[2]), M = B.clone().multiply(new THREE.Matrix4().makeScale(fv[0], fv[1], fv[2])).multiply(B.clone().invert());
    const pv = P.get(k), D = new THREE.Matrix4().makeTranslation(pv.x, pv.y, pv.z).multiply(M).multiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z));
    let mv = moves.get(k); if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.edges = null;
    (mv.sc ||= []).push({f:fv.map(v => +v.toFixed(6)), axes:ax.map(v => [+v.x.toFixed(6), +(-v.z).toFixed(6), +v.y.toFixed(6)]), about:mvOpt.piv === 'each' ? 'its own centre' : 'the centre of the selection'});
    setMeshMatrix(m, mv.W);
  }
  afterMoves();
}

/* the value box: what it types follows the tab (move a distance, turn an angle, scale a factor) */
function gzBoxUI_1(live) { const f = gzBoxUI_0;
  if (live || !gz) return f(live);
  const tab = gzTab(); gzLast.kind = tab === 'rot' ? 'rot' : tab === 'sc' ? 'sc' : 'move';
  if (tab !== 'sc') { f(live); const k = gzBox.querySelector('[data-gz="kind"]'); if (k) k.hidden = true; return; }
  gzBox.hidden = false;
  gzBox.innerHTML = '<select data-gz="ax" aria-label="Axis"><option value="u">All</option>' + ['x', 'y', 'z'].map(a => '<option value="' + a + '"' + (gzLast.ax === a ? ' selected' : '') + '>' + a.toUpperCase() + '</option>').join('') + '</select><input data-gz="v" placeholder="×1.5" aria-label="Scale factor" title="Type a factor and press Enter"><span class="mute">Enter</span>';
}
