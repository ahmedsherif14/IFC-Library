'use strict';
/* measure/list.js: Measurements window: rows, names, isolate, sort, menus */

let mkRow = mkRow_0;

function wire_measure_list() {
  /* ================= measurements window: header with count, list folds, options behind ⚙ ================= */
  { const p = $('mkpanel'), row0 = p.querySelector(':scope > .row'), body = p.querySelector('.mkbody'), note = body.querySelector('p.mute');
    const hd = document.createElement('div'); hd.className = 'mkhd';
    hd.innerHTML = '<button id="mktog" class="mkt" title="Fold or unfold the list"><span class="car">▾</span> <b>Measurements</b> <span id="mkn" class="mute"></span></button>' +
      '<button class="ic" id="mkopt" title="Units, precision, axis lock, legs, screenshot">' + SVG('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>') + '</button>' +
      '<button class="ic" id="mkeye" title="Show or hide the measurements in the 3D view">' + SVG(ICN.show) + '</button>' +
      '<button class="ic" id="mkdel" title="Delete all measurements">' + SVG('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>') + '</button>';
    p.prepend(hd);
    const opt = document.createElement('div'); opt.className = 'mkopts'; opt.hidden = !store.get('mkOpt', false);
    const r1 = document.createElement('div'); r1.className = 'row'; r1.append($('mkunits'), $('mkprec'), $('mkshot')); opt.append(r1, body.querySelector('.axrow'));
    if (note) { note.textContent = 'Kept as markups: saved with views and comments.'; opt.append(note); }
    hd.after(opt); row0.hidden = true;
    const lastRow = $('mkshow').closest('.row'); lastRow.hidden = true;
    p.classList.toggle('mkcol', store.get('mkCol', false));
    $('mktog').onclick = () => { p.classList.toggle('mkcol'); store.set('mkCol', p.classList.contains('mkcol')); };
    $('mkopt').onclick = () => { opt.hidden = !opt.hidden; store.set('mkOpt', !opt.hidden); $('mkopt').classList.toggle('on', !opt.hidden); };
    $('mkopt').classList.toggle('on', !opt.hidden);
    $('mkeye').onclick = () => { $('mkshow').click(); $('mkeye').classList.toggle('off', !$('mkshow').checked); };
    $('mkdel').onclick = () => { const b = $('mkdel'); if (!markups.length) return; if (!b.dataset.sure) { b.dataset.sure = 1; b.classList.add('sure'); toast('Click again to delete all ' + markups.length + ' measurements (Ctrl+Z brings them back)'); setTimeout(() => { delete b.dataset.sure; b.classList.remove('sure'); }, 3000); return; } delete b.dataset.sure; b.classList.remove('sure'); $('mkclear').click(); };
  }
}

function mkState() { const b = $('mkbox'); if (!b) return; $('mkn').textContent = markups.length ? '(' + markups.length + ')' : ''; b.classList.toggle('mkempty', !markups.length && !measureMode);
  /* with no measurements yet the window still shows its options (units, snapping, lock), not an empty note */
  const o = document.querySelector('#mkpanel .mkopts'); if (o && !markups.length) { o.hidden = false; $('mkopt')?.classList.add('on'); } }

function wire_measure_list_2() {
  mkState();
}

function wire_measure_list_3() {
  ldBar.className = 'ldbar';
  ldBar.hidden = true;
  ldBar.innerHTML = '<div class="ldtrack"><i></i></div><span></span>';
  stage.appendChild(ldBar);
}

function smRun(conds, match) {
  if (!conds.length) return toast('Tick at least one line');
  find = {conds, match, scope: find.scope === 'sel' ? 'view' : find.scope}; store.set('find', find);
  views.filter(L => L.role === 'view' && !L.idx).forEach(buildIndex); runFind(find);
  ctx3.hidden = true; ctx3.classList.remove('smmenu');
}

function wire_measure_list_4() {
  ctx3.addEventListener('click', e => { const b = e.target.closest('[data-smgo]'); if (!b) return; e.stopPropagation(); smRun([...ctx3.querySelectorAll('[data-smf]:checked')].map(c => ({f: c.dataset.smf, op: '=', v: c.dataset.smv})), b.dataset.smgo); });
  ctx3.addEventListener('dblclick', e => { const r = e.target.closest('.smrow'); if (!r) return; const c = r.querySelector('input'); smRun([{f: c.dataset.smf, op: '=', v: c.dataset.smv}], 'all'); });
  ctx3.addEventListener('input', e => { if (!e.target.classList.contains('smq')) return; const q = e.target.value.trim().toLowerCase(); ctx3.querySelectorAll('.smprops .smrow').forEach(r => r.hidden = !!q && !r.textContent.toLowerCase().includes(q)); });
  ctx3.addEventListener('keydown', e => { if (e.target.classList?.contains('smq')) e.stopPropagation(); });
}

/* ---------- measurements: select one (list or 3D) to fly to it and see its X, Y, Z legs; shaded areas; bigger snap marks ---------- */
let mkSel = null;

const mkPts = mk => (mk.pts || []).map(V);

function mkSelect_0(id, fly) {
  mkSel = id; const mk = markups.find(m => m.id === id);
  renderMarkups();
  if (!mk || !fly) return;
  const b = new THREE.Box3().setFromPoints(mkPts(mk)), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).length();
  const dir = camera.position.clone().sub(controls.target).normalize(), d = Math.max(s * 1.6, 2.5);
  flyTo(c.clone().addScaledVector(dir, d), c);
}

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

function wire_measure_list_5() {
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
  $('mkopt').innerHTML = SVG('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>');
  $('mkopt').title = 'Units, precision, axis lock, XYZ legs, screenshot';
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
}

/* ================= measurements: names, folders, isolate, sort, an icon per type ================= */
let mkIso, mkSort, mkFold, mkBuilding;

function wire_measure_list_6() {
  mkIso = null;
  mkSort = store.get('mkSort', 'made');
  mkFold = new Set(store.get('mkFold', []));
  mkBuilding = null;
  MKEYE = '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
  MKEYEOFF = MKEYE + '<path d="M3 3l18 18"/>';
}

let MKEYE, MKEYEOFF;

const MKICO = {dist:'<path d="M4 12h16M4 8v8M20 8v8"/>', perp:'<path d="M4 20h16M12 20V5"/><path d="M12 16h4v4"/>', ref:'<path d="M3 20h18" stroke-width="3"/><path d="M8 20V8M16 20V4"/>',
  angle:'<path d="M4 20h16M4 20L16 6"/><path d="M11 20a7 7 0 00-2.2-5.1"/>', short:'<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 8l8 8"/>',
  pt:'<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>', elev:'<path d="M4 20h16"/><path d="M12 20V6M8 10l4-4 4 4"/>', poly:'<path d="M4 18l5-10 6 6 5-9"/>',
  area:'<path d="M5 18l3-12 11 3-3 9z"/>', farea:'<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M5 12h14M12 5v14"/>', rad:'<circle cx="12" cy="12" r="8"/><path d="M12 12l6-5"/>',
  vol:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'};

const mkIcon = m => '<svg class="mkico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (MKICO[m.ref ? 'ref' : m.type] || MKICO.dist) + '</svg>';

const mkTypeName = m => m.ref ? 'Perp. to reference face' : MNAME[m.type] || m.type;

const mkShown = m => !m.hid && (!mkIso || mkIso.has(m.id));

const mkVal = m => { try { const v = measureValue(m); return isFinite(v) ? v : +m.n || 0; } catch { return +m.n || 0; } };

function mkSorted(list) {
  const s = [...list], by = (a, b) => a.no - b.no;
  if (mkSort === 'type') s.sort((a, b) => mkTypeName(a).localeCompare(mkTypeName(b)) || by(a, b));
  else if (mkSort === 'value') s.sort((a, b) => mkTypeName(a).localeCompare(mkTypeName(b)) || mkVal(b) - mkVal(a));
  else if (mkSort === 'name') s.sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || String(a.name || '').localeCompare(String(b.name || '')) || by(a, b));
  else s.sort(by);
  return s;
}

/* angles: an arc and a faint fill at the corner, so they read in 3D */
function angleArc(mk, g, light) {
  const p = mk.pts.map(V); if (p.length < 3) return;
  const a = p[0].clone().sub(p[1]), b = p[2].clone().sub(p[1]), la = a.length(), lb = b.length(); if (la < 1e-9 || lb < 1e-9) return;
  const u = a.normalize(), th = u.angleTo(b.clone().normalize()); if (th < 1e-4) return;
  const w = b.clone().addScaledVector(u, -b.dot(u)); if (w.lengthSq() < 1e-14) return; w.normalize();
  const r = Math.min(la, lb) * 0.3, N = Math.max(8, Math.ceil(th / 0.08)), arc = [];
  for (let i = 0; i <= N; i++) { const t = th * i / N; arc.push(p[1].clone().addScaledVector(u, r * Math.cos(t)).addScaledVector(w, r * Math.sin(t))); }
  { const s = seg(arc, light ? mLineLight : mLine); s.userData.guide = true; g.add(s); } /* the arc is a guide: dashed */
  const pos = [p[1], ...arc], geo = new THREE.BufferGeometry().setFromPoints(pos), idx = []; for (let i = 1; i < pos.length - 1; i++) idx.push(0, i, i + 1); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, mkFillLight); m.renderOrder = 998; g.add(m);
}

let mkTools;

function wire_measure_list_7() {
  mkTools = document.createElement('div');
  mkTools.className = 'mktools';
  $('mklist').before(mkTools);
}

function mkRow_0(m) {
  const on = m.id === mkSel;
  return '<div class="mkrow' + (on ? ' sel' : '') + (m.hid ? ' mkhid' : '') + (mkIso && !mkIso.has(m.id) ? ' mkout' : '') + '" data-m="' + m.id + '" title="' + (on ? 'Selected: X, Y, Z legs show in 3D when “XYZ legs” is on' : 'Click to select and fly to it') + '">' +
    '<span class="no">' + m.no + '</span>' + mkIcon(m) + '<span class="mktx">' + (m.name ? '<i class="mkname">' + esc(m.name) + '</i> ' : '') + '<b>' + fmtMk(m) + '</b> <span class="mute">' + esc(mkTypeName(m)) + (on && m.type === 'dist' ? ' · ' + deltas(m) : '') + '</span></span>' +
    '<button class="ic mkb" data-mx="eye" title="' + (m.hid ? 'Show it in 3D' : 'Hide it in 3D') + '" aria-label="Show or hide">' + SVG(m.hid ? MKEYEOFF : MKEYE) + '</button>' +
    '<button class="ic mkb" data-mx="menu" title="Name, show only this, folder, delete" aria-label="More">⋯</button>' +
    '<button class="ic danger mkb" data-mrm aria-label="Delete measurement" title="Delete">✕</button></div>';
}

const mkFind = id => markups.find(m => m.id === +id);

const mkSaveFold = () => store.set('mkFold', [...mkFold]);

function wire_measure_list_8() {
  mkTools.addEventListener('change', e => { if (e.target.dataset.mx === 'sort') { mkSort = e.target.value; store.set('mkSort', mkSort); renderMarkupList(); } });
  mkTools.addEventListener('click', e => {
    const b = e.target.closest('[data-mx]'); if (!b) return;
    if (b.dataset.mx === 'all') { mkIso = null; renderMarkups(); }
    else if (b.dataset.mx === 'unhide') { markups.forEach(m => delete m.hid); renderMarkups(); }
  });
  $('mklist').addEventListener('click', e => {
    const b = e.target.closest('[data-mx],[data-mrm]'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const fd = b.closest('[data-mf]')?.dataset.mf, m = mkFind(b.closest('.mkrow')?.dataset.m), a = b.dataset.mx;
    if (b.hasAttribute('data-mrm')) { if (m) { markups = markups.filter(x => x !== m); if (mkSel === m.id) mkSel = null; renderMarkups(); } return; }
    if (a === 'eye' && m) { m.hid = !m.hid; if (!m.hid) delete m.hid; renderMarkups(); }
    else if (a === 'menu' && m) mkMenu(m, b);
    else if (a === 'fold' && fd != null) { mkFold.has(fd) ? mkFold.delete(fd) : mkFold.add(fd); mkSaveFold(); renderMarkupList(); }
    else if (a === 'fiso' && fd != null) { mkIso = new Set(markups.filter(x => x.folder === fd).map(x => x.id)); renderMarkups(); toast('Showing only the folder ' + fd); }
    else if (a === 'feye' && fd != null) { const list = markups.filter(x => x.folder === fd), hide = !list.every(x => x.hid); list.forEach(x => { if (hide) x.hid = true; else delete x.hid; }); renderMarkups(); }
  }, true);
  mkPop = document.createElement('div');
  mkPop.className = 'mkpop zpop';
  mkPop.hidden = true;
  document.body.appendChild(mkPop);
  mkPop.addEventListener('keydown', e => {
    e.stopPropagation(); const t = e.target;
    if (e.key === 'Escape') return mkPopClose();
    if (e.key !== 'Enter') return;
    if (t.dataset.mm === 'name') { mkSetName(t.value); mkPopClose(); }
    else if (t.dataset.mm === 'newf') { const v = t.value.trim().slice(0, 60); if (!v || !mkPopM) return; mkPopM.folder = v; mkFold.delete(v); mkSaveFold(); renderMarkups(); mkPopClose(); toast('Moved to the folder ' + v); }
  });
  mkPop.addEventListener('change', e => { if (e.target.dataset.mm === 'name') mkSetName(e.target.value); });
  mkPop.addEventListener('click', e => {
    const b = e.target.closest('button[data-mm]'), m = mkPopM; if (!b || !m) return;
    const a = b.dataset.mm;
    if (a === 'iso') { mkIso = mkIso && mkIso.size === 1 && mkIso.has(m.id) ? null : new Set([m.id]); renderMarkups(); }
    else if (a === 'hide') { if (m.hid) delete m.hid; else m.hid = true; renderMarkups(); }
    else if (a === 'fold') { if (b.dataset.f) m.folder = b.dataset.f; else delete m.folder; renderMarkups(); }
    else if (a === 'del') { markups = markups.filter(x => x !== m); if (mkSel === m.id) mkSel = null; renderMarkups(); toast('Deleted (Ctrl+Z brings it back)'); }
    mkPopClose();
  });
  addEventListener('pointerdown', e => { if (!mkPop.hidden && !mkPop.contains(e.target)) { const i = mkPop.querySelector('[data-mm="name"]'); if (i) mkSetName(i.value); mkPopClose(); } }, true);
}

/* the ⋯ menu of a measurement */
let mkPop;

let mkPopM = null;

function mkMenu_0(m, at) {
  mkPopM = m; const folders = [...new Set(markups.filter(x => x.folder).map(x => x.folder))].sort((a, b) => a.localeCompare(b));
  mkPop.innerHTML = '<h4>' + mkIcon(m) + ' #' + m.no + ' ' + esc(mkTypeName(m)) + ' · ' + fmtMk(m) + '</h4>' +
    '<label class="mkpl">Name or label<input data-mm="name" value="' + esc(m.name || '') + '" placeholder="e.g. Slab edge to grid A" maxlength="80"></label>' +
    '<button data-mm="iso">' + (mkIso && mkIso.size === 1 && mkIso.has(m.id) ? 'Show all again' : 'Show only this one') + '</button>' +
    '<button data-mm="hide">' + (m.hid ? 'Show it in 3D' : 'Hide it in 3D') + '</button><hr>' +
    '<h4>Folder</h4>' + folders.map(f => '<button data-mm="fold" data-f="' + esc(f) + '"' + (m.folder === f ? ' class="on"' : '') + '>' + esc(f) + '</button>').join('') +
    (m.folder ? '<button data-mm="fold" data-f="">Take out of the folder</button>' : '') +
    '<label class="mkpl"><input data-mm="newf" placeholder="New folder name, then Enter" maxlength="60"></label><hr>' +
    '<button data-mm="del" class="danger">Delete this measurement</button>';
  mkPop.hidden = false;
  const r = at.getBoundingClientRect(), w = mkPop.offsetWidth, h = mkPop.offsetHeight;
  mkPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px'; mkPop.style.top = Math.max(6, Math.min(innerHeight - h - 6, r.bottom + 4)) + 'px';
  mkPop.querySelector('[data-mm="name"]').focus();
}

const mkPopClose = () => { mkPop.hidden = true; mkPopM = null; };

function mkSetName(v) { const m = mkPopM; if (!m) return; v = String(v || '').trim().slice(0, 80); if ((m.name || '') === v) return; if (v) m.name = v; else delete m.name; renderMarkups(); }

function wire_measure_list_9() {
  { const rc = new THREE.Raycaster();
    addEventListener('pointerup', e => {
      if (e.button !== 0 || e.target !== cv || measureMode || !showMarkups || !markups.length || !drag || drag.box) return;
      const r = cv.getBoundingClientRect(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera); rc.camera = camera;
      let hit = null; try { hit = rc.intersectObjects(markGroup.children, true).find(h => h.object.isSprite); } catch {}
      if (hit) { drag = null; $('rubber').hidden = true; }   // the measurement's own click handler selects it; the item behind is left alone
    }, true); }
}

function mkSelect(id, fly) { const f = mkSelect_0; const r = f(id, fly); if (id != null) toast('Measurement #' + (markups.find(m => m.id === id)?.no ?? '') + ' selected (orange)'); return r; }

/* ================= measurement ⋯ menu: shorter, Isolate, folder dropdown, Appearance ================= */
function mkMenu(m, at) {
  mkPopM = m;
  const folders = [...new Set([...mkFolders, ...markups.filter(x => x.folder).map(x => x.folder)])].sort((a, b) => a.localeCompare(b));
  const isoOne = mkIso && mkIso.size === 1 && mkIso.has(m.id);
  mkPop.innerHTML = '<h4>' + mkIcon(m) + ' #' + m.no + ' · ' + fmtMk(m) + ' <span class="mute">' + esc(mkTypeName(m)) + '</span></h4>' +
    '<label class="mkpl">Name<input data-mm="name" value="' + esc(m.name || '') + '" placeholder="e.g. Slab edge to grid A" maxlength="80"></label>' +
    '<div class="mkpbtns"><button data-mm="iso">' + (isoOne ? 'Show all' : 'Isolate') + '</button><button data-mm="hide">' + (m.hid ? 'Show' : 'Hide') + '</button></div>' +
    '<label class="mkpl">Folder<select data-mm3="fold"><option value="">No folder</option>' + folders.map(f => '<option value="' + esc(f) + '"' + (m.folder === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '<option value="\u0001">＋ New folder…</option></select></label>' +
    '<h4>Appearance</h4><div class="mkpcol"><label>Colour <input type="color" data-mm2="col" value="' + esc(m.col || mkColOf(m) || '#ff2e7e') + '"></label>' + (m.col ? '<button data-mm2="nocol" title="Use the folder colour, or the default pink">Reset</button>' : '') + '</div>' +
    '<label class="chk mkplab" title="When off, the 3D label shows only the value"><input type="checkbox" data-mm2="lab"' + (m.nolab ? '' : ' checked') + '> Number and name on the 3D label</label><hr>' +
    '<button data-mm="del" class="danger">Delete</button>';
  mkPop.hidden = false;
  const r = at.getBoundingClientRect(), w = mkPop.offsetWidth, h = mkPop.offsetHeight;
  mkPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px'; mkPop.style.top = Math.max(6, Math.min(innerHeight - h - 6, r.bottom + 4)) + 'px';
  mkPop.querySelector('[data-mm="name"]').focus();
}

function wire_measure_list_10() {
  mkPop.addEventListener('change', e => {
    if (e.target.dataset.mm3 !== 'fold' || !mkPopM) return; const m = mkPopM, v = e.target.value;
    if (v === '\u0001') { mkPopClose(); mkNewFolder([m]); return; }
    if (v) { m.folder = v; mkFold.delete(v); mkSaveFold(); } else delete m.folder;
    renderMarkups(); toast(v ? 'Moved to “' + v + '”' : 'Taken out of the folder');
  });
}

function wire_measure_list_11() {
  if (markups.length) renderMarkupList();
}

function wire_measure_list_12() {
  mkSnapFold();
  { const p = document.querySelector('#mkpanel .mkopts p.mute'); if (p) { p.remove(); } }
  mkRow = mkRow_1;
  $('mklist').addEventListener('click', e => { const b = e.target.closest('[data-mx3="iso"]'); if (!b) return; e.stopPropagation(); e.preventDefault(); const m = mkFind(b.closest('.mkrow')?.dataset.m); if (!m) return; mkIso = mkIso && mkIso.size === 1 && mkIso.has(m.id) ? null : new Set([m.id]); renderMarkups(); }, true);
  $('mklist').addEventListener('click', e => { if (e.target.closest('.mkcolb')) e.stopPropagation(); }, true);
  $('mklist').addEventListener('input', e => { if (e.target.dataset.mx3 !== 'col') return; const m = mkFind(e.target.closest('.mkrow')?.dataset.m); if (!m) return; m.col = e.target.value; clearTimeout(mkColT); mkColT = setTimeout(renderMarkups, 150); });
  document.addEventListener('dragend', () => document.querySelectorAll('.mkdrop,.mkdragging').forEach(x => x.classList.remove('mkdrop', 'mkdragging')));
  document.addEventListener('drop', () => setTimeout(() => document.querySelectorAll('.mkdrop,.mkdragging').forEach(x => x.classList.remove('mkdrop', 'mkdragging')), 0));
  if (markups.length) renderMarkupList();
}

const MKISO_SVG = '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>';

function mkRow_1(m) { const f = mkRow_0;
  const h = f(m), iso = mkIso && mkIso.size === 1 && mkIso.has(m.id);
  return h.replace('<button class="ic mkb" data-mx="eye"', '<button class="ic mkb mkx' + (iso ? ' on' : '') + '" data-mx3="iso" title="' + (iso ? 'Show all again' : 'Isolate this one') + '">' + SVG(MKISO_SVG) + '</button><label class="mkb mkx mkcolb" title="Colour"><input type="color" data-mx3="col" value="' + esc(m.col || mkColOf(m) || '#ff2e7e') + '"></label><button class="ic mkb" data-mx="eye"');
}

function wire_measure_list_13() {
  /* ================= Measurements ================= */
  /* Snap to: a box that looks like a dropdown, so it is clear it can be changed */
  { const d = document.querySelector('#mkpanel .mksnapd'), row = d?.closest('.mko');
    if (d && row && !row.querySelector(':scope > .mkol')) row.insertAdjacentHTML('afterbegin', '<span class="mkol">Snap to</span>');
    if (d) { const s = d.querySelector('summary'), upd = () => { const on = [...d.querySelectorAll('.mksnapl input:checked')].map(i => i.closest('label').textContent.trim()); s.innerHTML = '<span class="snsum">' + (on.length ? esc(on.join(', ')) : 'Nothing') + '</span><span class="snchev">▾</span>'; s.title = 'Click to choose what points snap to'; };
      upd(); d.querySelector('.mksnapl').addEventListener('change', upd); d.classList.add('snapdd'); } }
  /* the screenshot button */
  { const b = $('mkshot'); if (b) { b.textContent = 'Save image'; b.title = 'Save a PNG image of the view with the measurements'; } }
}

/* a palette instead of the bare colour picker */
const MK_PAL = ['#e5484d', '#f76b15', '#f5a524', '#ffd60a', '#30a46c', '#12a594', '#0090ff', '#3e63dd', '#8e4ec6', '#d6409f', '#ff2e7e', '#8d6e63', '#111827', '#6b7280', '#cbd5e1', '#ffffff'];

function wire_measure_list_14() {
  colPop.className = 'zpop colpop';
  colPop.hidden = true;
  document.body.appendChild(colPop);
  colPop.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) colDone(b.dataset.c); });
  colPop.addEventListener('change', e => { if (e.target.type === 'color') colDone(e.target.value); });
  addEventListener('pointerdown', e => { if (!colPop.hidden && !colPop.contains(e.target) && !e.target.closest('.mkcolb,[data-mm2="col"]')) { colPop.hidden = true; colCb = null; } }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !colPop.hidden) { colPop.hidden = true; colCb = null; e.stopImmediatePropagation(); } }, true);
  mkRow = mkRow_2;
  $('mklist').addEventListener('click', e => {
    const b = e.target.closest('[data-mx3="colp"]'); if (!b) return; e.stopPropagation(); e.preventDefault();
    const m = mkFind(b.closest('.mkrow')?.dataset.m); if (!m) return;
    colPick(b, m.col || mkColOf(m), c => { if (c) m.col = c; else delete m.col; renderMarkups(); }, 'Default');
  }, true);
  /* the same palette in the measurement ⋯ menu */
  mkPop.addEventListener('click', e => {
    const i = e.target.closest('[data-mm2="col"]'); if (!i || !mkPopM) return; e.preventDefault(); e.stopPropagation(); const m = mkPopM;
    colPick(i, m.col || mkColOf(m), c => { if (c) m.col = c; else delete m.col; renderMarkups(); mkMenu(m, i); }, 'Default');
  }, true);
  if (markups.length) renderMarkupList();
}

/* the row: a colour box first, then isolate, eye, menu, delete */
function mkRow_2(m) { const f = mkRow_1;
  let h = f(m); const c = m.col || mkColOf(m) || '#ff2e7e';
  h = h.replace(/<label class="mkb mkx mkcolb"[^>]*>.*?<\/label>/, '');
  return h.replace('<button class="ic mkb mkx', '<button class="mkb mkcolb" data-mx3="colp" title="Colour" aria-label="Colour" style="--c:' + esc(c) + '"></button><button class="ic mkb mkx');
}
