'use strict';
/* sections/planes.js: section planes: add, apply, gizmo */

let activePlanes = [];

const clipped = p => activePlanes.some(pl => pl.distanceToPoint(p) < -1e-4);

const _c = new THREE.Vector3();

const boxClipped = b => activePlanes.some(pl => { for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z); if (pl.distanceToPoint(_c) >= 0) return false; } return true; });

/* ---------- section planes: keep the side where n·p >= d; slider 0 = nothing cut, 1 = all cut ---------- */
let sections, secSeq, showPlanes, pickFace;

function wire_sections_planes() {
  sections = [];
  secSeq = 0;
  showPlanes = store.get('showPlanes', true);
  pickFace = false;
}

const allMats = () => [matOpaque, matGlass, matSel, matX, matGhost, matMono, matHL, matHLGlass, matAdd, matMod, matDel, lmDark, lmMono, lmGhost, lmBlue, ...lookMatCache.values()];

const gizLine = new THREE.LineBasicMaterial({color:0xff2e7e, transparent:true, opacity:0.8}), gizFill = new THREE.MeshBasicMaterial({color:0xff2e7e, transparent:true, opacity:0.06, side:THREE.DoubleSide, depthWrite:false});

function section() { applyPlanes(); }

function wire_sections_planes_5() {
  $('secpanel').addEventListener('change', e => { const row = e.target.closest('[data-box]'); if (row && e.target.dataset.bx === 'on') { boxFaces(row.dataset.box).forEach(s => s.on = e.target.checked); applyPlanes(); } });
}

/* the outline and light fill of a plane (a box's faces draw nothing here: the box has its own handles) */
function planeGizmo(s) {
  if (s.box) { const g = new THREE.Group(); scene.add(g); return g; }
  const b = sceneBox && !sceneBox.isEmpty() ? sceneBox : new THREE.Box3(new THREE.Vector3(-1,-1,-1), new THREE.Vector3(1,1,1));
  const n = s.n.clone().normalize(), c = b.getCenter(new THREE.Vector3()); c.addScaledVector(n, s.d - n.dot(c));
  const u = new THREE.Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(), v = n.clone().cross(u).normalize(), sz = b.getSize(new THREE.Vector3());
  let hu = 0, hv = 0; for (let i = 0; i < 8; i++) { _c.set(i&1?b.max.x:b.min.x, i&2?b.max.y:b.min.y, i&4?b.max.z:b.min.z).sub(c); hu = Math.max(hu, Math.abs(_c.dot(u))); hv = Math.max(hv, Math.abs(_c.dot(v))); }
  hu *= 1.05; hv *= 1.05;
  const pts = [[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b2]) => c.clone().addScaledVector(u, a*hu).addScaledVector(v, b2*hv));
  const g = new THREE.Group();
  g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), gizLine));
  const fg = new THREE.BufferGeometry().setFromPoints([pts[0],pts[1],pts[2],pts[0],pts[2],pts[3]]); g.add(new THREE.Mesh(fg, gizFill));
  if (s.color) g.traverse(o => { if (o.isLine) o.material = secMat(s.color, 'line'); else if (o.isMesh) o.material = secMat(s.color, 'fill'); });
  scene.add(g); return g;
}

/* one set of icons per row: colour, flip, look, delete (the on/off tick sits first) */
const SX_RI_P = {
  flip:'<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
  fit:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  del:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'
};
const sxRi = k => SVG(k === 'look' ? ICN.look : SX_RI_P[k]);   // look: the toolbar's own Look at icon   // built on use: SVG comes from ui/toolbar.js, which loads later

function wire_sections_planes_7() {
  
  $('secpanel').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.sa === 'col') { const s = sections.find(x => x.id === +t.closest('.secrow')?.dataset.s); if (s) { s.color = t.value; applyPlanes(); } }
    else if (t.dataset.bx === 'col') { boxFaces(t.closest('[data-box]').dataset.box).forEach(s => s.color = t.value); applyPlanes(); }
  });
}

/* add a section plane, or a face of a section box (extra.box) */
function addSection(kind, n, d, name, extra) {
  /* a face picked from a plane's right-click menu re-aligns that plane instead of adding one */
  const g = sxRealign; sxRealign = null;
  if (g && kind === 'face' && sections.includes(g)) { let nn = new THREE.Vector3(...n).normalize(), dd = d; if (nn.dot(g.n) < 0) { nn.negate(); dd = -dd; } g.n.copy(nn); g.d = dd; g.rot = {x:0, y:0, z:0}; sxBox = null; sxAct = g.id; sxApply(g); setTimeout(() => toast(g.name + ' now lies on that face'), 0); return; }
  if (extra?.box) makeSec(kind, n, d, name, {box:extra.box, axis:extra.axis});
  else {
    n = new THREE.Vector3(...n).normalize(); const [lo, hi] = secRange(n);
    sections.push({id:++secSeq, kind, name: name || (SEC_KINDS[kind]?.name || 'From face') + ' ' + (sections.filter(x => x.kind === kind).length + 1), n, d: d ?? (lo + (hi-lo)*0.5), on:true, plane:new THREE.Plane(), helper:null});
  }
  applyPlanes(); $('secpanel').classList.add('open');
  if (!viewExtrasPending && !sxRestoring) secPanel(true);
  const t = sections[sections.length - 1]; if (t?.box) { sxBox = t.box; } else { sxBox = null; sxAct = t?.id ?? null; } try { renderSections(); drawSecHandles(); } catch {}
}

/* turn the sections into clipping planes on every material, and redraw their gizmos, handles and list */
function applyPlanes() {
  secColors();
  for (const s of sections) { s.plane.normal.copy(s.n); s.plane.constant = -s.d; }
  activePlanes = sections.filter(s => s.on).map(s => s.plane);
  for (const m of allMats()) { m.clippingPlanes = activePlanes; m.needsUpdate = true; }
  const size = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 10;
  for (const s of sections) {
    if (s.helper) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = null; }
    if (showPlanes && s.on) s.helper = planeGizmo(s);
  }
  computeAnchors(); renderSections(); redraw();
  drawSecHandles();
  for (const m of r3Mats) { m.clippingPlanes = activePlanes; m.needsUpdate = true; } redraw();
  if (sxSolo) sxSoloApply();
  sxSave(); sxUSoon();
}

function wire_sections_planes_13() {
  renderSections();
}

/* the Sections list: boxes and planes, each with colour, flip, look and delete; click a row to select it, double-click the name to rename */
function renderSections() {
  secColors();
  const on = sections.filter(s => s.on).length, seen = new Set(), rows = [];
  $('secbtn').textContent = 'Sections' + (sections.length ? ' (' + on + '/' + sections.length + ' on)' : '');
  const linked = sec => [...shLink].filter(([, L]) => L.sec === sec).map(([id]) => sheetLabel(sheetDocs.find(x => x.id === id) || {})).join(', ');
  for (const s of sections) {
    if (s.box) {
      if (seen.has(s.box)) continue; seen.add(s.box); const fs = boxFaces(s.box);
      rows.push('<div class="secrow secboxrow" data-box="' + esc(s.box) + '"><input type="checkbox" data-bx="on"' + (fs.every(f => f.on) ? ' checked' : '') + ' aria-label="Section box on" title="Cut on or off"><input class="sn" data-bx="name" value="' + esc(s.name || 'Section box') + '" aria-label="Box name"><span class="mute sl">Box</span><span class="sxri">' + (s.lvl ? '<button class="ic" data-bx="lvp" title="Level below">‹</button><button class="ic" data-bx="lvn" title="Level above">›</button>' : '') + '<input type="color" data-bx="col" value="' + esc(s.color || SEC_COLS[0]) + '" title="Box colour" aria-label="Box colour"><button class="ic" data-bx="fit" title="Fit the box around the selection, or everything">' + sxRi('fit') + '</button><button class="ic" data-bx="look" title="Look at the box">' + sxRi('look') + '</button><button class="ic danger" data-bx="rm" title="Delete the box">' + sxRi('del') + '</button></span></div>');
      continue;
    }
    const lk = linked(s);
    rows.push('<div class="secrow" data-s="' + s.id + '"><input type="checkbox" data-sa="on"' + (s.on ? ' checked' : '') + ' aria-label="Section on" title="Cut on or off"><input class="sn" data-sa="name" value="' + esc(s.name) + '" aria-label="Section name" title="Rename"><span class="mute sl" title="' + esc(lk ? 'Moves sheet ' + lk : '') + '">' + (lk ? '📄 ' + esc(lk) : '') + '</span><span class="sxri"><input type="color" data-sa="col" value="' + esc(s.color || SEC_COLS[0]) + '" title="Plane colour" aria-label="Plane colour"><button class="ic" data-sa="flip" title="Flip: keep the other side">' + sxRi('flip') + '</button><button class="ic" data-sa="look" title="Look at it (same as Look at in the toolbar)">' + sxRi('look') + '</button><button class="ic danger" data-sa="rm" title="Delete it (Ctrl+Z brings it back)">' + sxRi('del') + '</button></span></div>');
  }
  $('seclist').innerHTML = rows.join('') || '<p class="mute" style="margin:4px 0">No sections yet. Use Plane or Box in the Section tab of the toolbar.</p>';
  $('secshow').checked = showPlanes;
  if (typeof renderRib === 'function') renderRib();
  try { sxUI(); } catch {}
  const cur = sxCur();
  for (const row of $('seclist').querySelectorAll('.secrow')) { const on = row.dataset.box ? row.dataset.box === sxBox : !sxBox && cur && +row.dataset.s === cur.id; row.classList.toggle('cur', !!on); row.title = on ? 'Selected: the tools above work on this one' : 'Click to select it'; }
  const keep = sxEdit && document.activeElement?.closest?.(sxEdit) ? null : sxEdit;
  for (const i of $('seclist').querySelectorAll('.secrow .sn')) { i.readOnly = true; i.tabIndex = -1; i.title = 'Double-click to rename'; }
  if (keep) sxEditOn();
  const e = $('seclist').querySelector('p.mute'); if (e) e.textContent = 'No sections yet. Use ＋ Add section.';
  sxTbSync();
}

/* the Sections list: add, all on/off, clear, flip, delete, name, show planes (moved from core/visibility.js) */
function wire_sections_list() {
  $('secbtn').onclick = () => $('secpanel').classList.toggle('open');
  $('secpanel').addEventListener('click', e => {
    const t = e.target, row = t.closest('.secrow'), s = row && sections.find(x => x.id === +row.dataset.s), a = t.dataset.sa, add = t.dataset.add;
    if (add === 'face') { pickFace = true; cv.classList.add('picking'); toast('Click a face in the model to place a section parallel to it'); return; }
    if (add) { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); return addSection(add, new THREE.Vector3(...SEC_KINDS[add].n).applyQuaternion(FQ).toArray()); }
    const lb = t.closest('[data-bx=lvp],[data-bx=lvn]'); if (lb) return sxLevelStep(lb.closest('[data-box]').dataset.box, lb.dataset.bx === 'lvn' ? 1 : -1);
    if (t.closest('[data-sxlvl]')) return sxLevelBox();
    if (t.id === 'secoff') { const any = sections.some(x => x.on); sections.forEach(x => x.on = !any); return applyPlanes(); }
    if (t.id === 'secclear') { sections.forEach(x => x.helper && scene.remove(x.helper)); sections = []; return applyPlanes(); }
    if (!s) return;
    if (a === 'flip') { s.n.negate(); s.d = -s.d; applyPlanes(); }
    else if (a === 'rm') { if (s.helper) scene.remove(s.helper); sections = sections.filter(x => x !== s); applyPlanes(); }
  });
  $('secpanel').addEventListener('input', e => {
    const t = e.target, row = t.closest('.secrow'), s = row && sections.find(x => x.id === +row.dataset.s);
    if (t.id === 'secshow') { showPlanes = t.checked; store.set('showPlanes', showPlanes); return applyPlanes(); }
    if (!s) return;
    if (t.dataset.sa === 'pos') { const [lo, hi] = secRange(s.n); s.d = lo + (hi-lo) * (+t.value/1000); s.plane.constant = -s.d; if (s.helper) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; } computeAnchors(); redraw(); }
    else if (t.dataset.sa === 'name') s.name = t.value;
    else if (t.dataset.sa === 'on') { s.on = t.checked; applyPlanes(); }
  });
}

/* ---------- planes and the box are kept per model, so they come back on reload and on other devices ----------
   One model from the library: saved on its record (models/<id>.sections), like project axes on the project record, so
   they follow the model to other devices and people; this browser keeps a copy as a fallback (no edit access, offline,
   a file opened from disk, or several models together, which are keyed by their ids here only).
   Viewpoints keep their own copy (library/views.js). On opening another model its saved planes replace the current
   ones; a model with nothing saved keeps whatever is there. */
let sxRestoring = false, sxKeyDone = null, sxSaveT = 0, sxDbT = 0, sxDbLast = null;

const sxStoreKey = () => views.length ? 'secs.' + views.map(L => String(L.doc?.id || L.doc?.name || L.k)).sort().join('+') : null;

const sxDocId = () => views.length === 1 && views[0].doc?.id && (docs || []).some(d => d.id === views[0].doc.id) ? views[0].doc.id : null;

function sxPack() {
  return sections.map(x => ({kind:x.kind, name:x.name, n:x.n.toArray(), d:x.d, on:x.on !== false, color:x.color || null, rot:x.rot || null, box:x.box || null, axis:x.axis || null, ...(x.lvl ? {lvl:x.lvl} : {}), ...(x.slices ? {slices:x.slices, si:x.si ?? 0, slm:x.slm || null} : {})}));
}

function sxSave() {
  const k = sxStoreKey(); if (!k || sxRestoring || sxKeyDone !== k) return;
  clearTimeout(sxSaveT); sxSaveT = setTimeout(() => { if (sxStoreKey() === k) store.set(k, sxPack()); }, 300);
  const id = sxDocId(); if (!id || !db) return;
  clearTimeout(sxDbT); sxDbT = setTimeout(() => {
    if (sxDocId() !== id) return; const pack = sxPack(), j = JSON.stringify(pack); if (j === sxDbLast) return; sxDbLast = j;
    db.doc('models/' + id).update({sections:pack}).catch(() => {});   // no updatedAt: moving a plane is not a model change
  }, 1500);
}

function sxRestore(list) {
  sxRestoring = true;
  try {
    sections.forEach(x => x.helper && scene.remove(x.helper)); sections = []; shLink.clear();
    for (const x of list) {
      addSection(x.kind, x.n, x.d, x.name, x.box ? {box:x.box, axis:x.axis} : null);
      const t = sections[sections.length - 1]; if (!t) continue;
      t.on = x.on !== false; if (x.color) t.color = x.color; if (x.rot) t.rot = {...x.rot}; if (x.lvl) t.lvl = x.lvl; if (Array.isArray(x.slices)) { t.slices = x.slices.slice(); t.si = x.si ?? 0; if (x.slm) t.slm = x.slm; }
    }
    sxBox = null; sxAct = sections.find(x => !x.box)?.id ?? null;
  } finally { sxRestoring = false; }
  sxUQuiet = true; try { applyPlanes(); } finally { sxUQuiet = false; }
}

function wire_sections_store() {
  setInterval(() => {
    const k = sxStoreKey(); if (k === sxKeyDone) return;
    if (!k) { sxKeyDone = null; return; }
    if (viewExtrasPending || !sceneBox || sceneBox.isEmpty()) return;   // still loading, or a viewpoint is setting the planes
    sxKeyDone = k;
    const id = sxDocId(), rec = id ? (docs || []).find(d => d.id === id)?.sections : null, saved = Array.isArray(rec) ? rec : store.get(k, null);
    sxDbLast = Array.isArray(rec) ? JSON.stringify(rec) : null;
    if (Array.isArray(saved) && saved.length) { sxRestore(saved); toast('Sections restored for this model (' + saved.filter(x => !x.box).length + ' planes' + (saved.some(x => x.box) ? ' and a box' : '') + ')'); }
    else sxSave();
  }, 600);
  $('secpanel').addEventListener('change', () => { sxSave(); sxUSoon(); });   // names, sliders: changes that skip applyPlanes
  $('secpanel').addEventListener('focusout', () => { sxSave(); sxUSoon(); });
}

/* ---------- undo: each change to the planes or the box is one named step ("Move Top 1", "Add section box") ----------
   applyPlanes() ends every change, so it compares the planes with the last step and names what changed. A drag holds
   the timed snapshot (UND.busy, as move/gizmo.js does) so the whole drag is one step. Undo puts back the full list,
   rotation totals and the selected row included; the shared snapshot only knows planes, so it joins this step. */
let sxUBase = null, sxUT = 0, sxUHeld = false, sxUQuiet = false;

function sxUHold(on) {
  if (on) { if (!UND.busy) { UND.busy = true; sxUHeld = true; } }
  else if (sxUHeld) { UND.busy = false; sxUHeld = false; }
}

function sxUState() {
  const b = sxBox, a = sections.findIndex(x => x.id === sxAct);
  return {list:sxPack(), act:a, box:b ? sections.findIndex(x => x.box === b) : -1};
}

function sxUSoon() {
  const quiet = sxUQuiet || sxRestoring || viewExtrasPending || (UND.busy && !sxUHeld) || !views.length;
  clearTimeout(sxUT);
  if (quiet) { sxUBase = null; sxUT = setTimeout(() => { sxUBase = sxUState(); }, 0); return; }
  if (sxUHeld) return;   // a drag: noted when it ends
  sxUT = setTimeout(sxUNote, 0);
}

function sxUNote() {
  const now = sxUState(), was = sxUBase; sxUBase = now;
  if (!was || UND.busy) return;
  const label = sxULabel(was.list, now.list); if (!label) return;
  try { pushUndo(label, () => sxUApply(was), () => sxUApply(now)); } catch (e) { console.warn('sections undo', e); }
}

function sxUApply(st) {
  sxRestore(st.list);
  const t = sections[st.act], bx = sections[st.box];
  sxBox = bx?.box || null; sxAct = t ? t.id : (sections.find(x => !x.box)?.id ?? null);
  try { sxUI(); renderSections(); drawSecHandles(); } catch {}
  clearTimeout(sxUT); sxUBase = sxUState();
}

function sxULabel(a, b) {
  const same = (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 1e-6);
  if (b.length > a.length) { const add = b.slice(a.length); return add.some(x => x.box) ? 'Add section box' : add.length > 1 ? 'Add ' + add.length + ' planes' : 'Add ' + add[0].name; }
  if (b.length < a.length) {
    if (!b.length) return 'Clear sections';
    const gone = a.filter(x => !b.some(y => y.name === x.name && y.box === x.box && y.axis === x.axis));
    return gone.some(x => x.box) ? 'Delete section box' : 'Delete ' + (gone[0]?.name || 'plane');
  }
  const lv = L => L.find(x => x.lvl)?.lvl || '';
  if (lv(b) && lv(a) !== lv(b)) return 'Section box at ' + lv(b);
  const ch = a.map((x, i) => [x, b[i]]).filter(([x, y]) => JSON.stringify(x) !== JSON.stringify(y));
  if (!ch.length) return null;
  const boxOnly = ch.every(([x]) => x.box) && new Set(ch.map(([x]) => x.box)).size === 1, [x, y] = ch[0], who = boxOnly ? 'section box' : x.name;
  if (ch.length > 1 && !boxOnly) return ch.every(([p, q]) => p.on !== q.on) ? 'Turn ' + ch.length + ' sections ' + (y.on ? 'on' : 'off') : 'Change ' + ch.length + ' sections';
  if (x.on !== y.on) return 'Turn ' + who + (y.on ? ' on' : ' off');
  if (x.color !== y.color) return 'Colour ' + who;
  if (x.name !== y.name) return 'Rename ' + x.name + ' to ' + y.name;
  if (same(x.n, y.n.map(v => -v)) && Math.abs(x.d + y.d) < 1e-6) return 'Flip ' + who;
  if (same(x.n, y.n)) return boxOnly ? (ch.length > 1 ? 'Fit section box' : 'Move section box face') : 'Move ' + who;
  return 'Turn ' + who;
}

/* ---------- section box for a level: from one storey's elevation to the next, across the whole model ----------
   Storey heights come from IfcBuildingStorey placements of the open models (world Y). The box sits a little below
   each level (SX_LVL_DROP) so the floor slab of that level shows and the next one does not. ‹ › on the box row step
   to the level below or above; the faces can still be dragged afterwards. */
const SX_LVL_DROP = 0.2, sxLvCache = new Map();

function sxStoreys() {
  const out = new Map();
  for (const L of views) {
    if (L.role !== 'view' || L.visible === false || L.modelID == null) continue;
    let a = sxLvCache.get(L.k);
    if (!a) { a = []; try { const sc = ifcLenScale(L.modelID); for (const id of lidsOf(L.modelID, WebIFC.IFCBUILDINGSTOREY)) { const st = gl(L.modelID, id); if (!st) continue; a.push({name:String(vv(st.Name) || vv(st.LongName) || 'Level #' + id), P:new THREE.Vector3().setFromMatrixPosition(placeM(L.modelID, vv(st.ObjectPlacement), sc))}); } } catch (e) { console.warn('levels', e); } sxLvCache.set(L.k, a); }
    const T = L.group.matrixWorld.clone().multiply(L.coord).multiply(C_IFC);
    for (const st of a) if (!out.has(st.name)) out.set(st.name, st.P.clone().applyMatrix4(T).y);
  }
  return [...out].map(([name, y]) => ({name, y})).sort((p, q) => p.y - q.y);
}

function sxLevelBox(i, keepId) {
  const lv = sxStoreys(); if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first');
  if (!lv.length) return toast('No levels (IfcBuildingStorey) in the open models');
  if (i == null) { const y = controls.target.y; i = 0; lv.forEach((l, k) => { if (l.y <= y + 0.01) i = k; }); }
  i = Math.max(0, Math.min(lv.length - 1, i));
  const b = sceneBox, E = {x:new THREE.Vector3(1,0,0).applyQuaternion(FQ), z:new THREE.Vector3(0,0,1).applyQuaternion(FQ)}, c = new THREE.Vector3(), B = {};
  const pad = Math.max(b.getSize(new THREE.Vector3()).length() * 0.01, 0.01);
  for (const k of ['x','z']) { let lo = Infinity, hi = -Infinity; for (let j = 0; j < 8; j++) { c.set(j&1?b.max.x:b.min.x, j&2?b.max.y:b.min.y, j&4?b.max.z:b.min.z); const d = E[k].dot(c); lo = Math.min(lo, d); hi = Math.max(hi, d); } B[k] = {e:E[k], lo:lo - pad, hi:hi + pad}; }
  B.y = {e:new THREE.Vector3(0, 1, 0), lo:i === 0 ? Math.min(lv[0].y - SX_LVL_DROP, b.min.y - pad) : lv[i].y - SX_LVL_DROP, hi:i < lv.length - 1 ? lv[i + 1].y - SX_LVL_DROP : b.max.y + pad};
  const old = sections.find(x => x.box), col = old?.color || null, id = keepId || uid('b-'), name = 'Level: ' + lv[i].name;
  for (const x of sections.filter(x => x.box)) if (x.helper) scene.remove(x.helper);
  sections = sections.filter(x => !x.box);
  for (const k of ['x','y','z']) { makeSec('box', B[k].e.toArray(), B[k].lo, name, {box:id, axis:k + '+'}); makeSec('box', B[k].e.clone().negate().toArray(), -B[k].hi, name, {box:id, axis:k + '-'}); }
  for (const x of sections) if (x.box === id) { x.lvl = lv[i].name; if (col) x.color = col; }
  sxBox = id; $('secpanel').classList.add('open'); secPanel(true);
  try { sxApply(); } catch { applyPlanes(); }
  toast(name + (lv.length > 1 ? ' (' + (i + 1) + ' of ' + lv.length + '): ‹ › on its row step between levels' : ''));
}

function sxLevelStep(box, dir) {
  const lv = sxStoreys(), cur = sections.find(x => x.box === box)?.lvl, i = lv.findIndex(l => l.name === cur);
  if (i < 0) return sxLevelBox(null, box);
  if (i + dir < 0 || i + dir >= lv.length) return toast(dir > 0 ? 'This is the top level' : 'This is the lowest level');
  sxLevelBox(i + dir, box);
}

/* ---------- section sets for viewpoints, comments and BCF ----------
   sxPack() is the set (planes, box, colours, rotation totals, level); sxViewApply() puts one back.
   BCF keeps only geometry: each plane is a ClippingPlane whose Direction points to the hidden side (-n here). */
function sxViewApply(list) { sxRestore(Array.isArray(list) ? list : []); try { renderSections(); } catch {} }

function sxToBcf(list, W2I, D2I) {
  const xyz = (t, v) => '<' + t + '><X>' + v.x.toFixed(6) + '</X><Y>' + v.y.toFixed(6) + '</Y><Z>' + v.z.toFixed(6) + '</Z></' + t + '>';
  const on = (list || []).filter(x => x.on !== false); if (!on.length) return '';
  return '<ClippingPlanes>' + on.map(x => { const n = new THREE.Vector3(...x.n); return '<ClippingPlane>' + xyz('Location', W2I(n.clone().multiplyScalar(x.d))) + xyz('Direction', D2I(n.clone().negate()).normalize()) + '</ClippingPlane>'; }).join('') + '</ClippingPlanes>';
}

function sxFromBcf(vpx, I2W, I2Wd) {
  const out = [], v = (el, t) => { const e = el.getElementsByTagName(t)[0]; return e ? new THREE.Vector3(...['X','Y','Z'].map(k => +(e.getElementsByTagName(k)[0]?.textContent || 0))) : null; };
  for (const cp of vpx?.getElementsByTagName('ClippingPlane') || []) {
    const p = v(cp, 'Location'), d = v(cp, 'Direction'); if (!p || !d || d.lengthSq() < 1e-12) continue;
    const n = I2Wd(d.normalize()).negate().normalize(), w = I2W(p);
    out.push({kind:'face', name:'BCF cut ' + (out.length + 1), n:n.toArray(), d:n.dot(w), on:true});
  }
  return out;
}
