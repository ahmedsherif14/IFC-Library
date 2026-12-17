'use strict';
/* camera/project-axes.js: global or project axes, project origin */

/* ================= global or project axes ================= */
let axSys;

function wire_camera_project_axes() {
  axSys = store.get('axSys', 'project');
  projFrame = {...frame};
}

let projFrame;

const F0 = {rx:0, ry:0, rz:0};

const axUserT = () => performance.now() - (typeof dkUserT === 'number' ? dkUserT : 0) < 900;

function setAxSys(s, quiet) {
  axSys = s === 'global' ? 'global' : 'project'; store.set('axSys', axSys);
  const keep = projFrame; setFrame(keep, false); projFrame = keep;
  orgDraw();
  axUI(); renderMarkups(); if (!$('mvpanel').hidden) renderMovePanel(); if (!$('frpanel').hidden) renderFramePanel();
  if (!quiet) toast(axSys === 'global' ? 'Working in Global axes (the file’s own, never changed)' : 'Working in Project axes');
}

/* project axes are saved on the project's record in the library database (axes: {frame, origin}), so every model of the
   project and every device shares them. This device's storage keeps a copy and is the fallback when the library is
   unavailable or read-only. Axes saved only on this device are moved to the project the first time its model opens. */
const axPDoc = () => { const n = active?.doc?.project || UNSORTED; return (Array.isArray(projDocs) && projDocs.find(p => p.name === n)) || null; };

const axMig = new Set();

function axWrite(p, rec) { p.axes = rec; if (!db) return; db.doc('projects/' + p.id).update({axes:rec, updatedAt:nowISO()}).catch(() => {}); }

/* a model opened from a file (not in the library) has no id: its axes live in memory until it is closed */
const axMem = {};

function axRec(did) {
  if (!did) return {frame:axMem.frame || null, origin:axMem.origin || null, crs:axMem.crs || null, sys:axMem.sys || null, north:axMem.north || 0};
  const loc = {frame:did ? store.get('frame.' + did, null) : null, origin:did ? store.get('origin.' + did, null) : null, crs:did ? store.get('crs.' + did, null) : null, sys:did ? store.get('sys.' + did, null) : null, north:did ? store.get('north.' + did, 0) : 0};
  const p = axPDoc(); if (!p) return loc;
  if (p.axes) return {frame:p.axes.frame || null, origin:p.axes.origin || null, crs:p.axes.crs || null, sys:p.axes.sys || null, north:+p.axes.north || 0};
  const f = loc.frame; if (did && !axMig.has(p.id) && ((f && (f.rx || f.ry || f.rz)) || loc.origin)) { axMig.add(p.id); axWrite(p, loc); }
  return loc;
}

function axPut(part, v) { const did = active?.doc?.id; if (!did) { if (views.length) axMem[part] = v; return; } store.set(part + '.' + did, v); const p = axPDoc(); if (p) axWrite(p, {...axRec(did), [part]:v}); }

const axFrameOf = did => (did && axRec(did).frame) || {rx:0, ry:0, rz:0};

/* the project origin: a point the project coordinates are measured from (the file's own origin stays as it is) */
const orgKey = () => active?.doc?.id ? 'origin.' + active.doc.id : null;

const orgOf = () => views.length ? axRec(active?.doc?.id).origin : null;

function fileToWorld(f) { const L = active || views.find(v => v.role === 'view'); const M = anchor ? anchor.clone().multiply(xfMatrix(L?.doc)) : new THREE.Matrix4(); return new THREE.Vector3(f[0], f[2], -f[1]).applyMatrix4(M); }

const axProj = () => axSys === 'project' && (!!orgOf() || !!(frame.rx || frame.ry || frame.rz));

/* a small X, Y, Z marker at the project origin */
const orgG = new THREE.Group();

function wire_camera_project_axes_2() {
  orgG.visible = false;
  scene.add(orgG);
  addEventListener('pointerdown', e => {
    if (!orgPick || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
    const s = snapAt(e.clientX, e.clientY); orgPick = false; cv.classList.remove('picking');
    if (!s) return toast('Click on the model to place the project origin');
    const L = active || views.find(v => v.role === 'view'); const M = anchor ? anchor.clone().multiply(xfMatrix(L?.doc)).invert() : new THREE.Matrix4(); const q = s.p.clone().applyMatrix4(M);
    orgSet([q.x, -q.z, q.y], 'Project origin placed. Points and elevations now measure from it.');
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && orgPick) { e.stopImmediatePropagation(); orgPick = false; cv.classList.remove('picking'); toast('Origin pick cancelled'); } }, true);
}

function orgDraw() {
  clearGroup(orgG); const o = orgOf(); orgG.visible = !!o && axSys === 'project' && views.length > 0; if (!orgG.visible) return redraw();
  const O = fileToWorld(o), ax = new THREE.Group(); ax.position.copy(O); ax.userData.orgAx = true; orgG.add(ax);
  for (const [a, c] of [['x', '#e5484d'], ['y', '#2f9e44'], ['z', '#2563eb']]) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), fAxis(a)]), new THREE.LineBasicMaterial({color:new THREE.Color(c), depthTest:false})); l.renderOrder = 999; ax.add(l); }
  axTick(true);
  const L = labelSprite('Project origin', false, '#0f172a'); L.position.copy(O); orgG.add(L); redraw();
}

let orgPick = false;

function orgSet(f, msg) { if (!views.length) return; const was = orgOf(); if (JSON.stringify(was) !== JSON.stringify(f || null)) { pushUndo(f ? 'Move project origin' : 'Reset project origin', () => orgSet(was), () => orgSet(f)); if (!UND.busy && axRec(active?.doc?.id).crs) axPut('crs', null); } axPut('origin', f ? f.map(v => +(+v).toFixed(6)) : null); if (axSys !== 'project') setAxSys('project', true); orgDraw(); renderMarkups(); if (!$('frpanel').hidden) renderFramePanel(); if (msg) toast(msg); }

/* the switch: on the toolbar (View and Items tabs), on the on-screen tag, and in the panel */
const axSeg = id => '<div class="seg2 axseg" data-axseg="' + id + '" title="Which axes the workspace follows"><button data-axs="global">Global</button><button data-axs="project">Project</button></div>';

function axUI() {
  document.querySelectorAll('[data-axseg] [data-axs]').forEach(b => b.classList.toggle('on', b.dataset.axs === axSys));
  const tg = $('frtag'); if (!tg) return;
  const turned = projFrame.rx || projFrame.ry || projFrame.rz, o = orgOf();
  tg.hidden = !views.length; tg.classList.add('axtag');
  tg.innerHTML = '<b>' + (axSys === 'global' ? 'Global axes' : 'Project axes') + '</b>' + (axSys === 'project' && (turned || o) ? ' <span>' + [projFrame.rz ? 'Z ' + projFrame.rz + '°' : '', projFrame.rx ? 'X ' + projFrame.rx + '°' : '', projFrame.ry ? 'Y ' + projFrame.ry + '°' : '', o ? 'own origin' : ''].filter(Boolean).join(' · ') + '</span>' : '');
  tg.title = 'Click to switch to ' + (axSys === 'global' ? 'Project' : 'Global') + ' axes';
}

function wire_camera_project_axes_3() {
  $('frtag')?.addEventListener('click', () => setAxSys(axSys === 'global' ? 'project' : 'global'));
  document.addEventListener('click', e => { const b = e.target.closest('[data-axseg] [data-axs]'); if (b) { e.stopPropagation(); setAxSys(b.dataset.axs); } });
  { const fb = $('frbtn'); if (fb) { const sp = fb.querySelector('span'); if (sp) sp.textContent = 'Project axes'; fb.title = 'Set up the project axes: turn them and place a project origin. The global (file) axes never change.'; fb.closest('.tgp')?.querySelector('.tbs')?.insertAdjacentHTML('beforeend', '<label class="tsel axsel">' + axSeg('view') + '<span>Axes</span></label>'); } }
  { const pm = PANELS.find(q => q.k === 'move'); if (pm) pm.t = 'Transform'; const Tm = typeof TOOLW !== 'undefined' && TOOLW.find(t => t.k === 'move'); if (Tm) Tm.t = 'Transform'; }
  { const p = PANELS.find(q => q.k === 'axes'); if (p) p.t = 'Project axes'; const T = typeof TOOLW !== 'undefined' && TOOLW.find(t => t.k === 'axes'); if (T) { T.t = 'Project axes'; T.empty = 'Project axes are closed.'; T.act[0] = 'Open Project axes'; const h = $('tw-axes'); if (h) h.querySelector('.twempty').innerHTML = '<span>Project axes are closed.</span> <button type="button" data-twact>Open Project axes</button>'; } }
}

function wire_camera_project_axes_4() {
  $('frpanel').addEventListener('click', e => {
    if (e.target.id === 'orgpick') { if (lpk) lpStop(); if (p3k) p3Stop(); orgPick = true; cv.classList.add('picking'); toast('Click a point on the model for the project origin (Esc cancels)'); }
    else if (e.target.id === 'orgrst') orgSet(null, 'The project origin is back at the file’s own origin');
  });
  /* the change handler of the angle boxes reads all three; in Global mode they hold the project values */
  $('frpanel').addEventListener('change', e => { if (/^fr[xyz]$/.test(e.target.id) && axSys === 'global') { axSys = 'project'; store.set('axSys', axSys); } }, true);
}

/* ================= survey point and true north from the IFC file =================
   IfcMapConversion: map = Rz(rot)·file + (E, N, H), so project axes turned -rot about Z with the origin at the file point
   that maps to (0, 0, 0) make project coordinates read as eastings, northings and height. Without one: true north from the
   model's geometric context turns the plan so Y points north, and IfcSite RefElevation sets the height datum. */
function axFromIfc() {
  const L = active || views.find(v => v.role === 'view'); if (!L || L.modelID == null) return toast('Open a model first');
  const mid = L.modelID, d = 180/Math.PI, r6 = v => +v.toFixed(6);
  let frame = null, origin = null, crs = null;
  const mc = typeof r3MapConv === 'function' ? r3MapConv(L) : null;
  if (mc) {
    let name = '';
    for (const id of lidsOf(mid, WebIFC.IFCMAPCONVERSION || 0)) { const c = gl(mid, id), t = c && gl(mid, vv(c.TargetCRS)); name = String(vv(t?.Name) || '') + (vv(t?.Description) ? ' · ' + vv(t.Description) : ''); break; }
    const c = Math.cos(-mc.rot), s = Math.sin(-mc.rot);
    frame = {rx:0, ry:0, rz:r6(-mc.rot*d)}; origin = [r6(-(c*mc.E - s*mc.N)), r6(-(s*mc.E + c*mc.N)), r6(-mc.H)];
    crs = {name:name || 'Map conversion (no CRS name)', src:'map', scale:mc.scale};
  } else {
    let tn = null;
    for (const id of lidsOf(mid, WebIFC.IFCGEOMETRICREPRESENTATIONCONTEXT)) { const c = gl(mid, id), t = c && gl(mid, vv(c.TrueNorth)), r = [].concat(t?.DirectionRatios || []).map(x => +vv(x) || 0); if (r.length >= 2 && (r[0] || r[1])) { tn = r; break; } }
    let el = 0, ll = typeof r3SiteLL === 'function' ? r3SiteLL(L) : null;
    for (const id of lidsOf(mid, WebIFC.IFCSITE)) { const s = gl(mid, id), e = +vv(s?.RefElevation); if (isFinite(e) && e) { el = e * ifcLenScale(mid); break; } }
    if (!tn && !el && !ll) return toast('This file has no survey point, true north or site location to read');
    frame = {rx:0, ry:0, rz:tn ? r6(Math.atan2(-tn[0], tn[1])*d) : 0}; origin = el ? [0, 0, r6(-el)] : null;
    crs = {name:ll ? 'Site ' + ll.la.toFixed(5) + '°, ' + ll.lo.toFixed(5) + '°' : 'True north from the file', src:'site'};
  }
  const north = frame.rz, was = {frame:{...(projFrame || F0)}, origin:orgOf(), crs:axRec(active?.doc?.id).crs, north:axRec(active?.doc?.id).north};
  const apply = r => { UND.busy = true; try { axPut('crs', r.crs); axPut('north', r.north || 0); setFrame(r.frame); orgSet(r.origin); } finally { UND.busy = false; } };
  apply({frame, origin, crs, north}); pushUndo('Project axes from the IFC file', () => apply(was), () => apply({frame, origin, crs, north}));
  toast(crs.src === 'map' ? 'Project axes follow the survey point: ' + crs.name : 'Plan turned to true north' + (origin ? ', heights from the site elevation' : ''));
}

function wire_camera_project_axes_5() {
  $('frpanel').addEventListener('click', e => { if (e.target.id === 'axifc') axFromIfc(); });
}

/* ================= named coordinate systems (saved with the project), coordinates readout, north arrow ================= */
const axSysList = () => axRec(active?.doc?.id).sys || [];

function axSysSave(name) {
  name = String(name || '').trim(); if (!name) return toast('Type a name for this coordinate system');
  const cur = axRec(active?.doc?.id), list = axSysList().filter(s => s.name !== name);
  list.push({name, frame:{...(projFrame || F0)}, origin:orgOf(), crs:cur.crs || null}); list.sort((a, b) => a.name.localeCompare(b.name));
  axPut('sys', list); renderFramePanel(); toast('Saved “' + name + '”');
}

function axSysUse(name) {
  const s = axSysList().find(x => x.name === name); if (!s) return;
  const was = {frame:{...(projFrame || F0)}, origin:orgOf(), crs:axRec(active?.doc?.id).crs};
  const apply = r => { UND.busy = true; try { axPut('crs', r.crs || null); setFrame(r.frame || F0); orgSet(r.origin || null); } finally { UND.busy = false; } };
  apply(s); pushUndo('Use ' + name, () => apply(was), () => apply(s)); toast('Using “' + name + '”');
}

function axSysDel(name) { axPut('sys', axSysList().filter(s => s.name !== name)); renderFramePanel(); toast('Removed “' + name + '”'); }

/* hover the model with the window open: the point in project (or global) coordinates; click pins it with Copy */
let axHov = null, axPin = null;
const axFmt = v => v.map((x, i) => 'XYZ'[i] + ' ' + fmtLen(x, true)).join('   ');

function axCoordAt(x, y, pin) {
  const s = snapAt(x, y) || (h => h && {p:h.point})(pick(x, y)), el = $('axcoord'); if (!el) return;
  if (!s) { if (!pin) el.textContent = axPin ? axFmt(axPin) : 'Hover the model'; return; }
  const v = fileXYZ(s.p); if (pin) { axPin = v; $('axcopy') && ($('axcopy').disabled = false); }
  el.textContent = axFmt(v);
}

/* the loop: north arrow direction and the origin marker size follow the camera */
let axLastS = 0;
function axTick(force) {
  const ax = orgG.children.find(c => c.userData.orgAx);
  if (ax && orgG.visible) { const s = Math.max(0.05, 0.06 * (camera.isOrthographicCamera ? (camera.top - camera.bottom) / camera.zoom : camera.position.distanceTo(ax.position))); if (force || Math.abs(s - axLastS) > axLastS * 0.04) { ax.scale.setScalar(s); axLastS = s; redraw(); } }
  const n = $('axnorth'); if (!n) return;
  const show = views.length > 0 && !$('cube')?.hidden && store.get('axNorthShow', true);
  n.hidden = !show; if (!show) return;
  const nd = +axRec(active?.doc?.id).north || 0, a = nd * Math.PI/180, N = IFC2W(-Math.sin(a), Math.cos(a), 0);
  const t = controls.target.clone(), p0 = t.clone().project(camera), p1 = t.clone().add(N).project(camera), ang = Math.atan2(p1.x - p0.x, p1.y - p0.y) * 180/Math.PI;
  n.firstChild.style.transform = 'rotate(' + ang.toFixed(1) + 'deg)';
  n.title = 'True north: ' + (nd ? nd + '° from the global Y axis' : 'the global Y axis') + '. Set it in Project axes; right-click to hide.';
}

function wire_camera_project_axes_6() {
  $('cube')?.insertAdjacentHTML('beforeend', '<div id="axnorth" hidden style="position:absolute;left:-30px;top:52px;width:26px;height:26px;pointer-events:auto;cursor:help"><svg viewBox="0 0 26 26" style="width:26px;height:26px;display:block"><circle cx="13" cy="13" r="12" fill="var(--panel)" stroke="var(--line)"/><path d="M13 3l5 13-5-3-5 3z" fill="#e5484d"/><text x="13" y="24" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor">N</text></svg></div>');
  $('axnorth')?.addEventListener('contextmenu', e => { e.preventDefault(); store.set('axNorthShow', false); toast('North arrow hidden. Show it again from Project axes'); if (!$('frpanel').hidden) renderFramePanel(); });
  $('frpanel').addEventListener('change', e => {
    if (e.target.id === 'axnshow') { store.set('axNorthShow', e.target.checked); return; }
    if (e.target.id !== 'axnorthdeg') return;
    let v = +e.target.value || 0; v = ((v % 360) + 540) % 360 - 180; v = +v.toFixed(4); const was = +axRec(active?.doc?.id).north || 0; if (v === was) return;
    const set = x => { axPut('north', x); if (!$('frpanel').hidden) renderFramePanel(); };
    set(v); pushUndo('Set true north', () => set(was), () => set(v));
  });
  const loop = () => { try { axTick(); } catch {} requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  let raf = 0, down = null;
  cv.addEventListener('pointermove', e => { if ($('frpanel').hidden || orgPick || lpk) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => axCoordAt(e.clientX, e.clientY, false)); });
  cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', e => { if ($('frpanel').hidden || orgPick || lpk || !down || e.button !== 0 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; axCoordAt(e.clientX, e.clientY, true); });
  $('frpanel').addEventListener('click', e => {
    const id = e.target.id;
    if (id === 'axcopy' && axPin) { const t = axFmt(axPin); (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toast('Copied ' + t), () => { const el = $('axcoord'); getSelection().selectAllChildren(el); toast('Press Ctrl+C to copy'); }); }
    else if (id === 'axsyssave') axSysSave($('axsysname').value);
    else if (id === 'axsysdel') { const v = $('axsyspick').value; if (v) axSysDel(v); }
  });
  $('frpanel').addEventListener('change', e => { if (e.target.id === 'axsyspick' && e.target.value) axSysUse(e.target.value); });
  $('frpanel').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'axsysname') axSysSave(e.target.value); });
}

/* ================= one undo step for a change of direction, origin (and optionally CRS / named systems) ================= */
function axApplyAll(r, label) {
  const cur = axRec(active?.doc?.id), was = {frame:{...(projFrame || F0)}, origin:orgOf(), crs:cur.crs || null, sys:cur.sys || null, north:+cur.north || 0};
  const apply = x => { UND.busy = true; try { if ('sys' in x) axPut('sys', x.sys || null); if ('north' in x) axPut('north', +x.north || 0); axPut('crs', x.crs || null); setFrame(x.frame || F0); orgSet(x.origin || null); } finally { UND.busy = false; } };
  apply(r); pushUndo(label, () => apply(was), () => apply(r));
}

/* pick 3 points: origin, a point along X, a point on the XY plane */
let p3k = null;
const p3G = new THREE.Group();
const p3File = p => { const L = active || views.find(v => v.role === 'view'); const M = anchor ? anchor.clone().multiply(xfMatrix(L?.doc)).invert() : new THREE.Matrix4(); const q = p.clone().applyMatrix4(M); return [q.x, -q.z, q.y]; };
const p3At = (x, y) => (typeof SNAP !== 'undefined' ? SNAP.at(x, y) : snapAt(x, y)) || (h => h && {p:h.point.clone()})(pick(x, y));
function p3Stop() { p3k = null; cv.classList.remove('picking'); clearGroup(p3G); try { SNAP.hide(); } catch {} redraw(); }
function p3Draw() { clearGroup(p3G); if (!p3k?.pts.length) return redraw(); const c = ['#ff2e7e', '#e5484d', '#2f9e44']; p3k.pts.forEach((p, i) => { const L = labelSprite(String(i + 1), false, c[i]); L.position.copy(p); p3G.add(L); }); if (p3k.pts.length > 1) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p3k.pts), new THREE.LineBasicMaterial({color:0xff2e7e, depthTest:false})); l.renderOrder = 1002; p3G.add(l); } redraw(); }

function p3Finish() {
  const [o, a, b] = p3k.pts.map(p3File).map(v => new THREE.Vector3(...v)); p3Stop();
  const X = a.clone().sub(o); if (X.lengthSq() < 1e-10) return toast('The first two points are the same; try again');
  X.normalize(); const Y = b.clone().sub(o); Y.addScaledVector(X, -Y.dot(X)); if (Y.lengthSq() < 1e-10) return toast('The third point is on the X line; pick one off it'); Y.normalize();
  const Z = X.clone().cross(Y); if (Z.z < 0) { Z.negate(); Y.negate(); }
  const eu = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z), 'ZYX'), deg = v => +(v * 180/Math.PI).toFixed(4);
  axApplyAll({frame:{rx:deg(eu.x), ry:deg(eu.y), rz:deg(eu.z)}, origin:[o.x, o.y, o.z].map(v => +v.toFixed(6)), crs:null}, 'Project axes from 3 points');
  toast('Project axes set from 3 points');
}

/* export / import as JSON (direction, origin, CRS and the named systems) */
async function axExport() {
  const cur = axRec(active?.doc?.id), data = {type:'ifc-library-project-axes', version:1, project:active?.doc?.project || '', frame:{...(projFrame || F0)}, origin:orgOf(), crs:cur.crs || null, north:+cur.north || 0, systems:cur.sys || []};
  if (await saveFile(String(data.project || 'project').replace(/[^\w.-]+/g, '_') + '-axes.json', JSON.stringify(data, null, 2), 'application/json')) toast('Project axes exported');
}

function axImport(file) {
  file.text().then(t => { const d = JSON.parse(t); if (d?.type !== 'ifc-library-project-axes') throw new Error('not a project axes file');
    const num3 = v => Array.isArray(v) && v.length === 3 && v.every(x => isFinite(+x)) ? v.map(Number) : null, fr = f => ({rx:+f?.rx || 0, ry:+f?.ry || 0, rz:+f?.rz || 0});
    const sys = (Array.isArray(d.systems) ? d.systems : []).filter(s => s?.name).map(s => ({name:String(s.name), frame:fr(s.frame), origin:num3(s.origin), crs:s.crs || null}));
    axApplyAll({frame:fr(d.frame), origin:num3(d.origin), crs:d.crs || null, north:+d.north || 0, sys}, 'Import project axes'); toast('Imported project axes' + (sys.length ? ' and ' + sys.length + ' saved systems' : ''));
  }).catch(e => toast('Could not import: ' + e.message));
}

function wire_camera_project_axes_7() {
  scene.add(p3G);
  addEventListener('pointermove', e => { if (!p3k || e.target !== cv) return; const h = p3At(e.clientX, e.clientY); try { h ? SNAP.show(h) : SNAP.hide(); } catch {} }, true);
  addEventListener('pointerdown', e => {
    if (!p3k || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
    const h = p3At(e.clientX, e.clientY); if (!h) return toast('Click on the model');
    p3k.pts.push(h.p.clone()); p3Draw();
    if (p3k.pts.length === 3) return p3Finish();
    toast(p3k.pts.length === 1 ? 'Now click a point along the X axis' : 'Now click any point on the XY plane');
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && p3k) { e.stopImmediatePropagation(); p3Stop(); toast('Cancelled'); } }, true);
  new MutationObserver(() => { if ($('frpanel').hidden && p3k) p3Stop(); }).observe($('frpanel'), {attributes:true, attributeFilter:['hidden']});
  $('frpanel').addEventListener('click', e => {
    const t = e.target, id = t.id;
    if (id === 'p3pick') { if (lpk) lpStop(); orgPick = false; p3k = {pts:[]}; cv.classList.add('picking'); toast('Click the origin point (Esc cancels)'); }
    else if (t.dataset.axrot) { const pf = projFrame || F0; setFrame({...pf, rz:((pf.rz + +t.dataset.axrot) % 360 + 540) % 360 - 180}); }
    else if (t.dataset.axz != null) { const pf = projFrame || F0; setFrame({...pf, rz:+t.dataset.axz}); }
    else if (id === 'axexp') axExport();
    else if (id === 'aximp') $('aximpf').click();
  });
  $('frpanel').addEventListener('change', e => { if (e.target.id === 'aximpf' && e.target.files?.[0]) { axImport(e.target.files[0]); e.target.value = ''; } });
}

const AXC2 = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'};
