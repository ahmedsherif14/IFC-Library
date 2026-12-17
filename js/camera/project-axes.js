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

function axRec(did) {
  const loc = {frame:did ? store.get('frame.' + did, null) : null, origin:did ? store.get('origin.' + did, null) : null, crs:did ? store.get('crs.' + did, null) : null};
  const p = axPDoc(); if (!p) return loc;
  if (p.axes) return {frame:p.axes.frame || null, origin:p.axes.origin || null, crs:p.axes.crs || null};
  const f = loc.frame; if (did && !axMig.has(p.id) && ((f && (f.rx || f.ry || f.rz)) || loc.origin)) { axMig.add(p.id); axWrite(p, loc); }
  return loc;
}

function axPut(part, v) { const did = active?.doc?.id; if (!did) return; store.set(part + '.' + did, v); const p = axPDoc(); if (p) axWrite(p, {...axRec(did), [part]:v}); }

const axFrameOf = did => (did && axRec(did).frame) || {rx:0, ry:0, rz:0};

/* the project origin: a point the project coordinates are measured from (the file's own origin stays as it is) */
const orgKey = () => active?.doc?.id ? 'origin.' + active.doc.id : null;

const orgOf = () => active?.doc?.id ? axRec(active.doc.id).origin : null;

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
  const O = fileToWorld(o), s = 1.2;
  for (const [a, c] of [['x', '#e5484d'], ['y', '#2f9e44'], ['z', '#2563eb']]) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([O, O.clone().addScaledVector(fAxis(a), s)]), new THREE.LineBasicMaterial({color:new THREE.Color(c), depthTest:false})); l.renderOrder = 999; orgG.add(l); }
  const L = labelSprite('Project origin', false, '#0f172a'); L.position.copy(O); orgG.add(L); redraw();
}

let orgPick = false;

function orgSet(f, msg) { const k = orgKey(); if (!k) return; const was = orgOf(); if (JSON.stringify(was) !== JSON.stringify(f || null)) { pushUndo(f ? 'Move project origin' : 'Reset project origin', () => orgSet(was), () => orgSet(f)); if (!UND.busy && axRec(active?.doc?.id).crs) axPut('crs', null); } axPut('origin', f ? f.map(v => +(+v).toFixed(6)) : null); if (axSys !== 'project') setAxSys('project', true); orgDraw(); renderMarkups(); if (!$('frpanel').hidden) renderFramePanel(); if (msg) toast(msg); }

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
    if (e.target.id === 'orgpick') { if (lpk) lpStop(); orgPick = true; cv.classList.add('picking'); toast('Click a point on the model for the project origin (Esc cancels)'); }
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
  const was = {frame:{...(projFrame || F0)}, origin:orgOf(), crs:axRec(active?.doc?.id).crs};
  const apply = r => { UND.busy = true; try { axPut('crs', r.crs); setFrame(r.frame); orgSet(r.origin); } finally { UND.busy = false; } };
  apply({frame, origin, crs}); pushUndo('Project axes from the IFC file', () => apply(was), () => apply({frame, origin, crs}));
  toast(crs.src === 'map' ? 'Project axes follow the survey point: ' + crs.name : 'Plan turned to true north' + (origin ? ', heights from the site elevation' : ''));
}

function wire_camera_project_axes_5() {
  $('frpanel').addEventListener('click', e => { if (e.target.id === 'axifc') axFromIfc(); });
}

const AXC2 = {x:'#e5484d', y:'#2f9e44', z:'#2563eb'};
