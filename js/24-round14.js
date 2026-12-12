'use strict';
/* IFC Library, part 24-round14.js: round 14 fixes from the test checklist: loading bar, Ctrl+H toggle, richer Select same, measurements (pick from list or 3D, legs for the selected one, shaded areas, bigger snap, movable window). */
/* ================= round 14 ================= */

/* ---------- loading bar: a slim strip under the top bar while a model downloads and builds (runs on the GPU side, so it keeps moving while geometry is built) ---------- */
const ldBar = document.createElement('div'); ldBar.className = 'ldbar'; ldBar.hidden = true;
ldBar.innerHTML = '<div class="ldtrack"><i></i></div><span></span>'; stage.appendChild(ldBar);
{ const f = veil; veil = function (title, sub, pct) {
  f(title, sub, pct);
  const busy = !!title && /…\s*$/.test(title); ldBar.hidden = !busy; if (!busy) return;
  ldBar.querySelector('span').textContent = title.replace(/…\s*$/, '…') + (sub ? '  ' + sub : '') + (pct != null ? '  ' + Math.round(pct * 100) + '%' : '');
  ldBar.classList.toggle('ind', pct == null); if (pct != null) ldBar.querySelector('i').style.width = Math.max(2, Math.round(pct * 100)) + '%';
}; }

/* ---------- Hide (H, Ctrl+H) toggles: hidden items stay selected, so pressing it again shows them back ---------- */
$('hide').onclick = () => {
  if (!sel.size) return;
  const back = [...sel].every(k => hidden.has(k));
  for (const k of sel) back ? hidden.delete(k) : hidden.add(k);
  paint(); applyVis(); updateSelUI(); renderProps();
  toast(back ? 'Shown again' : 'Hidden. They stay selected: press Ctrl+H again to show them');
};

/* ---------- Select same: attributes and every property, tick one or several, match all or any ---------- */
sameMenu = function (x, y) {
  const P = parseKey([...sel][0]); let e = null; try { e = buildIndex(P.L).get(P.id); } catch {}
  if (!e) return toast('No properties for this item');
  const F = ['Class', 'Type', 'Name', 'ObjectType', 'PredefinedType', 'Material', 'Storey', 'Tag', 'Description', 'Model'].filter(f => e[f] !== '' && e[f] != null).map(f => [f, e[f]]);
  const PR = Object.entries(e.props || {}).filter(([, v]) => v !== '' && v != null).sort((a, b) => a[0].localeCompare(b[0]));
  const row = ([f, v]) => '<label class="smrow" title="' + esc(f + ' = ' + v) + '"><input type="checkbox" data-smf="' + esc(f) + '" data-smv="' + esc(String(v)) + '"><span class="smf">' + esc(f) + '</span><span class="zst">' + esc(String(v).slice(0, 50)) + '</span></label>';
  ctx3.innerHTML = '<h4>Select all with the same…</h4><p class="mute smhint">Tick one or more, then Select. Double-click a line to use it alone.</p>' +
    '<div class="smlist">' + F.map(row).join('') + (PR.length ? '<div class="smsub">Properties (' + PR.length + ')</div><input class="smq" placeholder="Filter properties">' + '<div class="smprops">' + PR.map(row).join('') + '</div>' : '') + '</div>' +
    '<div class="smgo"><button data-smgo="all" class="on">Select: match all ticked</button><button data-smgo="any">Match any</button></div>';
  ctx3.hidden = false; ctx3.classList.add('smmenu'); ctx3.style.left = Math.min(x, innerWidth - 340) + 'px'; ctx3.style.top = Math.min(y, innerHeight - 420) + 'px';
  (ctx3.querySelector('[data-smf="Type"]') || ctx3.querySelector('[data-smf="Class"]'))?.click();
};
function smRun(conds, match) {
  if (!conds.length) return toast('Tick at least one line');
  find = {conds, match, scope: find.scope === 'sel' ? 'view' : find.scope}; store.set('find', find);
  views.filter(L => L.role === 'view' && !L.idx).forEach(buildIndex); runFind(find);
  ctx3.hidden = true; ctx3.classList.remove('smmenu');
}
ctx3.addEventListener('click', e => { const b = e.target.closest('[data-smgo]'); if (!b) return; e.stopPropagation(); smRun([...ctx3.querySelectorAll('[data-smf]:checked')].map(c => ({f: c.dataset.smf, op: '=', v: c.dataset.smv})), b.dataset.smgo); });
ctx3.addEventListener('dblclick', e => { const r = e.target.closest('.smrow'); if (!r) return; const c = r.querySelector('input'); smRun([{f: c.dataset.smf, op: '=', v: c.dataset.smv}], 'all'); });
ctx3.addEventListener('input', e => { if (!e.target.classList.contains('smq')) return; const q = e.target.value.trim().toLowerCase(); ctx3.querySelectorAll('.smprops .smrow').forEach(r => r.hidden = !!q && !r.textContent.toLowerCase().includes(q)); });
ctx3.addEventListener('keydown', e => { if (e.target.classList?.contains('smq')) e.stopPropagation(); });

/* ---------- measurements: select one (list or 3D) to fly to it and see its X, Y, Z legs; shaded areas; bigger snap marks ---------- */
let mkSel = null;
const mkPts = mk => (mk.pts || []).map(V);
function mkSelect(id, fly) {
  mkSel = id; const mk = markups.find(m => m.id === id);
  renderMarkups();
  if (!mk || !fly) return;
  const b = new THREE.Box3().setFromPoints(mkPts(mk)), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).length();
  const dir = camera.position.clone().sub(controls.target).normalize(), d = Math.max(s * 1.6, 2.5);
  flyTo(c.clone().addScaledVector(dir, d), c);
}
{ const f = legsFor; legsFor = function (mk, g, light) { if (light || mk.id === mkSel) return f(mk, g, light); }; }
const mkFill = new THREE.MeshBasicMaterial({color: 0xff2e7e, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false});
const mkFillLight = new THREE.MeshBasicMaterial({color: 0xff2e7e, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false});
function areaFill(pts, light) {
  if (pts.length < 3) return null;
  const n = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y); }
  if (n.lengthSq() < 1e-12) return null; n.normalize();
  const u = pts[1].clone().sub(pts[0]); u.addScaledVector(n, -u.dot(n)).normalize(); const w = n.clone().cross(u);
  const p2 = pts.map(p => { const q = p.clone().sub(pts[0]); return new THREE.Vector2(q.dot(u), q.dot(w)); });
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(p2, []); } catch { return null; }
  if (!tris.length) return null;
  const geo = new THREE.BufferGeometry().setFromPoints(pts); geo.setIndex(tris.flat());
  const m = new THREE.Mesh(geo, light ? mkFillLight : mkFill); m.renderOrder = 998; return m;
}
{ const f = buildMarkup; buildMarkup = function (mk, light) {
  const g = f(mk, light);
  if (mk.type === 'area') { const m = areaFill(mkPts(mk), light); if (m) g.add(m); }
  if (!light && mk.id != null) g.userData.mid = mk.id;
  return g;
}; }
{ const f = dot; dot = function (p, tex, px = 7) { return f(p, tex, Math.round(px * 1.4)); }; }
{ const f = renderMarkupList; renderMarkupList = function (...a) {
  const r = f(...a);
  for (const row of $('mklist').querySelectorAll('.mkrow')) {
    const on = +row.dataset.m === mkSel; row.classList.toggle('sel', on);
    const mu = row.querySelector('span:nth-child(2) .mute'); if (mu && !on) mu.textContent = mu.textContent.split(' · ')[0];
    row.title = on ? 'Selected: X, Y, Z legs show in 3D when "XYZ legs" is on' : 'Click to select and fly to it';
  }
  return r;
}; }
$('mklist').addEventListener('click', e => { if (e.target.closest('[data-mrm]')) return; const row = e.target.closest('.mkrow'); if (!row) return; const id = +row.dataset.m; mkSelect(mkSel === id ? null : id, mkSel !== id); });
/* pick a measurement by its label in the 3D view */
{ const rc = new THREE.Raycaster(); let down = null;
  cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }, true);
  cv.addEventListener('click', e => {
    if (measureMode || !showMarkups || !markups.length || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = cv.getBoundingClientRect(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera); rc.camera = camera;
    let hit = null; try { hit = rc.intersectObjects(markGroup.children, true).find(h => h.object.isSprite); } catch {}
    if (!hit) { if (mkSel != null) mkSelect(null); return; }
    let o = hit.object; while (o && o.userData.mid == null) o = o.parent; if (!o) return;
    e.stopImmediatePropagation(); e.preventDefault(); mkSelect(o.userData.mid, false); $('mkpanel').classList.remove('mkcol'); $('mkpanel').classList.add('open');
    $('mklist').querySelector('.mkrow.sel')?.scrollIntoView({block: 'nearest'});
  }, true); }
/* a ring that follows the cursor at once while measuring, so picking feels immediate even when snapping takes a moment */
{ const ring = document.createElement('div'); ring.className = 'mkcur'; ring.hidden = true; document.body.appendChild(ring);
  cv.addEventListener('pointermove', e => { if (!measureMode || e.buttons) { ring.hidden = true; return; } ring.hidden = false; ring.style.transform = 'translate(' + (e.clientX - 9) + 'px,' + (e.clientY - 9) + 'px)'; });
  cv.addEventListener('pointerleave', () => ring.hidden = true); }
/* units and precision: a ruler icon instead of the gear-like one */
$('mkopt').innerHTML = SVG('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'); $('mkopt').title = 'Units, precision, axis lock, XYZ legs, screenshot';
/* the measurements window: drag it by its header, resize it from its corner */
{ const box = $('mkbox'), hd = box.querySelector('.mkhd'), P = store.get('mkPos', null);
  const place = (x, y) => { const s = stage.getBoundingClientRect(); box.classList.add('mkfree'); box.style.left = Math.min(Math.max(0, x), s.width - 80) + 'px'; box.style.top = Math.min(Math.max(0, y), s.height - 40) + 'px'; };
  if (P) { place(P.x, P.y); if (P.w) box.style.width = P.w + 'px'; if (P.h) box.style.height = P.h + 'px'; }
  hd.title = 'Drag to move the window. Double-click to put it back.';
  hd.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return; e.preventDefault();
    const s = stage.getBoundingClientRect(), r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => place(ev.clientX - s.left - dx, ev.clientY - s.top - dy);
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); const b = box.getBoundingClientRect(); store.set('mkPos', {x: b.left - s.left, y: b.top - s.top, w: Math.round(b.width), h: box.style.height ? Math.round(b.height) : null}); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  hd.addEventListener('dblclick', e => { if (e.target.closest('button')) return; box.classList.remove('mkfree'); Object.assign(box.style, {left: '', top: '', width: '', height: ''}); store.set('mkPos', null); });
  new ResizeObserver(() => { if (!box.classList.contains('mkfree') || box.hidden) return; const p = store.get('mkPos', null); if (!p) return; const b = box.getBoundingClientRect(); if (!b.width) return; store.set('mkPos', {...p, w: Math.round(b.width), h: Math.round(b.height)}); }).observe(box);
}
