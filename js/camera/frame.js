'use strict';
/* camera/frame.js: working frame: turned X, Y, Z axes for views and sections */

/* ================= working frame: rotate the X, Y, Z axes used by the view cube, views, sections,
   dimension axes and moves. View only: never written to the IFC. Angles are about the file's own axes. ================= */
const IFC2W = (x, y, z) => new THREE.Vector3(x, z, -y);

            // file axes (Z up) to viewer world (Y up)
const fAxis = a => (a === 'x' ? IFC2W(1,0,0) : a === 'y' ? IFC2W(0,1,0) : IFC2W(0,0,1)).applyQuaternion(FQ);

const toFrame = w => w.clone().applyQuaternion(FQi);

                 // world vector to frame, still Y up
const frameIFC = w => { const v = toFrame(w); return [v.x, -v.z, v.y]; };

   // world vector to frame X, Y, Z (Z up)
/* turns the working axes; setFrame picks project or global axes first */
function applyFrame(f, save = true) {
  const d = Math.PI/180, n = x => { x = +x || 0; x = ((x % 360) + 540) % 360 - 180; return Math.abs(x) < 1e-9 ? 0 : +x.toFixed(4); };
  frame = {rx:n(f?.rx), ry:n(f?.ry), rz:n(f?.rz)};
  const qx = new THREE.Quaternion().setFromAxisAngle(IFC2W(1,0,0), frame.rx*d), qy = new THREE.Quaternion().setFromAxisAngle(IFC2W(0,1,0), frame.ry*d), qz = new THREE.Quaternion().setFromAxisAngle(IFC2W(0,0,1), frame.rz*d);
  FQ.copy(qz).multiply(qy).multiply(qx); FQi.copy(FQ).invert(); frameM.makeRotationFromQuaternion(FQ);
  camera.up.set(0,1,0).applyQuaternion(FQ); UP.copy(camera.up); camera.lookAt(controls.target); controls.update();
  if (save) axPut('frame', frame);
  const rot = frame.rx || frame.ry || frame.rz, tg = $('frtag');
  tg.hidden = !rot || !views.length; tg.textContent = 'Axes turned' + (frame.rz ? ' Z ' + frame.rz + '°' : '') + (frame.rx ? ' X ' + frame.rx + '°' : '') + (frame.ry ? ' Y ' + frame.ry + '°' : '');
  if (!$('frpanel').hidden) renderFramePanel();
  renderMarkups(); if (!$('mvpanel').hidden) renderMovePanel();
}

function wire_camera_frame() {
  $('frbtn').onclick = () => { const p = $('frpanel'); p.hidden = !p.hidden; if (!p.hidden) { $('mvpanel').hidden = true; renderFramePanel(); } };
  $('frpanel').addEventListener('change', e => { if (/^fr[xyz]$/.test(e.target.id)) { const sn = v => { v = +v || 0; const q = Math.round(v / 15) * 15; return Math.abs(v - q) <= 0.5 ? q : v; }; setFrame({rx:sn($('frx').value), ry:sn($('fry').value), rz:sn($('frz').value)}); } });
  $('frpanel').addEventListener('click', e => {
    const t = e.target;
    if (t.id === 'frok') $('frpanel').hidden = true;
    else if (t.id === 'frrst') setFrame({rx:0, ry:0, rz:0});
    else if (t.id === 'frpick') { framePick = true; cv.classList.add('picking'); toast('Click a face in the model to square the axes to it (Esc to cancel)'); }
  });
}

function stopFramePick() { framePick = false; cv.classList.remove('picking'); }

function framePickClick(x, y) {
  stopFramePick(); const h = pick(x, y); if (!h?.face) return toast('No face there — try Align to a face again');
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  if (Math.hypot(n.x, n.z) < 0.05) return toast('That face is flat; pick a wall or other upright face');
  let a = Math.atan2(n.x, n.z) * 180/Math.PI; a = ((a % 90) + 135) % 90 - 45;     // closest square turn, within ±45°
  setFrame({rx:frame.rx, ry:frame.ry, rz:a}); toast('Axes turned ' + (+a.toFixed(2)) + '° in plan. The view cube now squares to that face.');
}

/* ================= working axes: numbered steps and what is set now ================= */
function wire_camera_frame_3() {
  if (!$('frpanel').hidden) renderFramePanel();
}

function setFrame(f, save = true) {
  const nf = {rx:+f?.rx || 0, ry:+f?.ry || 0, rz:+f?.rz || 0}, was = {...(projFrame || F0)};
  if (save && (was.rx !== nf.rx || was.ry !== nf.ry || was.rz !== nf.rz)) { pushUndo(nf.rx || nf.ry || nf.rz ? 'Turn project axes' : 'Reset project axes', () => setFrame(was), () => setFrame(nf)); if (!UND.busy && axRec(active?.doc?.id).crs) axPut('crs', null); }
  projFrame = nf;
  if (save && axSys === 'global' && axUserT()) { axSys = 'project'; store.set('axSys', axSys); toast('Switched to Project axes'); }
  if (axSys === 'global') { applyFrame(F0, false); if (save) axPut('frame', nf); }
  else applyFrame(nf, save);
  axUI();
}

/* the Project axes panel: the switch, clearer steps, tidy angle boxes, and the project origin */
/* ================= Project axes window (Round 33): one Direction option with a method picker, a small
   illustration per method, Reset inside each section, the project origin kept separate. Built fresh each time. ================= */
const AXFIG = {
  lines:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M20 50l40-14 40 14-40 12z" fill="none" stroke="currentColor" stroke-opacity=".35"/><path d="M20 50V18l40-14v32M60 4l40 14v32" fill="none" stroke="currentColor" stroke-opacity=".35"/><path d="M20 50l40-14" stroke="#e5484d" stroke-width="3"/><path d="M60 36V4" stroke="#2563eb" stroke-width="3"/><path d="M60 36l40 14" stroke="#2f9e44" stroke-width="2" stroke-dasharray="4 3"/><text x="30" y="40" fill="#e5484d" font-size="10" font-weight="700">1</text><text x="64" y="18" fill="#2563eb" font-size="10" font-weight="700">2</text><text x="88" y="40" fill="#2f9e44" font-size="9">auto</text></svg>',
  angles:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M30 54H110M30 54V4" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/><path d="M30 54l72-30" stroke="#e5484d" stroke-width="3"/><path d="M30 54l-18-44" stroke="#2f9e44" stroke-width="3"/><path d="M70 54a40 40 0 0 0-3-16" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="74" y="50" fill="currentColor" font-size="10">Z°</text><text x="104" y="24" fill="#e5484d" font-size="10" font-weight="700">X</text><text x="6" y="12" fill="#2f9e44" font-size="10" font-weight="700">Y</text></svg>',
  points:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M14 52l50-14 46 10-50 14z" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"/><path d="M14 52l50-14" stroke="#e5484d" stroke-width="3"/><circle cx="14" cy="52" r="4" fill="#ff2e7e"/><circle cx="64" cy="38" r="4" fill="#e5484d"/><circle cx="96" cy="50" r="4" fill="#2f9e44"/><path d="M14 52V10" stroke="#2563eb" stroke-width="2" stroke-dasharray="4 3"/><text x="8" y="44" font-size="9" font-weight="700" fill="#ff2e7e">1</text><text x="60" y="32" font-size="9" font-weight="700" fill="#e5484d">2</text><text x="98" y="44" font-size="9" font-weight="700" fill="#2f9e44">3</text></svg>',
  origin:'<svg viewBox="0 0 120 64" aria-hidden="true"><path d="M8 58h18M8 58V40" stroke="currentColor" stroke-opacity=".45" stroke-width="2"/><text x="10" y="36" fill="currentColor" fill-opacity=".6" font-size="8">file</text><path d="M26 58C50 50 60 40 70 32" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/><circle cx="72" cy="30" r="3" fill="#ff2e7e"/><path d="M72 30h30" stroke="#e5484d" stroke-width="3"/><path d="M72 30V4" stroke="#2f9e44" stroke-width="3"/><text x="78" y="46" fill="#ff2e7e" font-size="9" font-weight="700">project</text></svg>'};

function renderFramePanel() {
  const p = $('frpanel'); if (!p) return;
  const esc = t => String(t).replace(/[<&"]/g, c => ({'<':'&lt;', '&':'&amp;', '"':'&quot;'})[c]), sysl = axRec(active?.doc?.id).sys || [], crs = axRec(active?.doc?.id).crs, pf = projFrame || F0, turned = !!(pf.rx || pf.ry || pf.rz), o = orgOf(), m = ['angles', 'points'].includes(store.get('axMeth', 'lines')) ? store.get('axMeth') : 'lines';
  const ang = [['frz', 'rz', 'About Z (plan)'], ['frx', 'rx', 'Tilt about X'], ['fry', 'ry', 'Tilt about Y']];
  const dir = turned ? 'Turned ' + [pf.rz ? 'Z ' + pf.rz + '°' : '', pf.rx ? 'X ' + pf.rx + '°' : '', pf.ry ? 'Y ' + pf.ry + '°' : ''].filter(Boolean).join(' · ') : 'Same as global';
  const body = m === 'points'
    ? '<span class="mute">Click the origin, then a point along X, then any point on the XY plane. Snaps to corners and edges.</span><div class="row"><button id="p3pick" class="on">Start picking</button></div>'
    : m === 'lines'
    ? '<span class="mute">Click an edge for the first axis, then one for the second. The third axis follows.</span><div class="row lprow"><select id="lp1" aria-label="First edge gives"><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select><span class="mute">then</span><select id="lp2" aria-label="Second edge gives"><option value="y">Y</option><option value="z">Z</option><option value="x">X</option></select><button id="lppick" class="on">Start picking</button></div>'
    : '<span class="mute">Degrees about the global axes. Press Enter to apply.</span><div class="frgrid frang">' + ang.map(([id, k, l]) => '<label><span>' + l + '</span><span class="frin"><input type="number" step="any" id="' + id + '" value="' + (+pf[k] || 0) + '"><i>°</i></span></label>').join('') + '</div>' +
      '<div class="row axquick" style="flex-wrap:wrap;gap:4px"><button data-axrot="-90" title="Turn the plan 90° clockwise">↻ −90°</button><button data-axrot="90" title="Turn the plan 90° anticlockwise">↺ +90°</button>' + [0, 15, 30, 45, 90].map(a => '<button data-axz="' + a + '"' + (+pf.rz === a ? ' class="on"' : '') + ' title="Set About Z to ' + a + '°">' + a + '°</button>').join('') + '</div><span class="mute">Typed angles within 0.5° of a 15° step snap to it.</span>';
  p.innerHTML = '<b>Project axes</b>' +
    '<div class="axnote">You are editing the <b>project</b> axes. The global (shared / file) axes and origin never change.</div>' +
    '<div class="axsw"><span>Workspace follows</span>' + axSeg('panel') + '</div>' +
    '<div class="row axsys"><select id="axsyspick" aria-label="Saved coordinate systems" title="Saved coordinate systems of this project: pick one to use it"><option value="">' + (sysl.length ? 'Saved systems (' + sysl.length + ')…' : 'No saved systems') + '</option>' + sysl.map(s => '<option>' + esc(s.name) + '</option>').join('') + '</select>' + (sysl.length ? '<button id="axsysdel" title="Remove the system chosen in the list">✕</button>' : '') + '<input id="axsysname" placeholder="Name" aria-label="Name for the current system" style="flex:1;min-width:70px"><button id="axsyssave" title="Save the current direction and origin under this name, with the project">Save</button></div>' +
    '<div class="row axnrow" style="align-items:center;gap:6px;flex-wrap:wrap"><span>True north</span><span class="frin"><input type="number" step="any" id="axnorthdeg" style="width:64px" value="' + (+axRec(active?.doc?.id).north || 0) + '" title="Angle of true north from the global Y axis, anticlockwise. 0 = global Y"><i>°</i></span><label style="display:flex;gap:4px;align-items:center;font-size:12px"><input type="checkbox" id="axnshow"' + (store.get('axNorthShow', true) ? ' checked' : '') + '> Show N arrow</label></div>' +
    '<div class="row axio"><button id="axexp" title="Save the project axes, origin and named systems as a JSON file">Export…</button><button id="aximp" title="Load project axes, origin and named systems from a JSON file">Import…</button><input type="file" id="aximpf" accept=".json,application/json" hidden></div>' +
    '<div class="row axifc"><button id="axifc" title="Read the survey point (IfcMapConversion) or true north and site elevation from the file and set the project axes from them">From the IFC file</button><span class="mute">' + (crs ? crs.name.replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;') : 'Survey point and true north') + '</span></div>' +
    '<section class="axsec"><div class="axhd"><b>Direction</b><span class="axst">' + dir + '</span>' + (turned ? '<button id="frrst" class="axrst" title="Reset the project direction to match the global axes">Reset</button>' : '') + '</div>' +
      '<div class="seg2 axmeth" role="tablist" aria-label="Method">' + [['lines', '2 edges'], ['points', '3 points'], ['angles', 'Angles']].map(([k, t]) => '<button data-axm="' + k + '"' + (k === m ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>' +
      '<div class="axfig">' + AXFIG[m] + '<div class="axbody">' + body + '</div></div></section>' +
    '<section class="axsec"><div class="axhd"><b>Project origin</b><span class="axst">' + (o ? 'Own origin' : 'At the file origin') + '</span>' + (o ? '<button id="orgrst" class="axrst" title="Put the project origin back at the file’s own origin">Reset</button>' : '') + '</div>' +
      '<div class="axfig">' + AXFIG.origin + '<div class="axbody"><span class="mute">Type X, Y, Z (file coordinates) or pick a point. Points and elevations measure from it; the global origin stays.</span>' +
      '<div class="frgrid frang orgxyz">' + ['X', 'Y', 'Z'].map((a, i) => '<label><span style="font-weight:600">' + a + '</span><span class="frin"><input type="text" inputmode="decimal" style="width:110px" id="org' + a.toLowerCase() + '" value="' + fmtLen(o ? o[i] : 0, true).replace('−', '-') + '"></span></label>').join('') + '</div>' +
      '<div class="row"><button id="orgpick">Pick a point</button></div></div></div></section>' +
    '<section class="axsec"><div class="axhd"><b>Coordinates</b><span class="axst">' + (axSys === 'project' ? 'Project' : 'Global') + '</span><button id="axcopy" class="axrst"' + (axPin ? '' : ' disabled') + ' title="Copy the clicked point">Copy</button></div><span class="mute">Hover the model to read a point; click to keep it.</span><code id="axcoord" style="font-size:12px;user-select:text">' + (axPin ? axFmt(axPin) : 'Hover the model') + '</code></section>';
  axUI();
}

function wire_camera_frame_6() {
  $('frpanel').addEventListener('click', e => { const b = e.target.closest('[data-axm]'); if (!b) return; store.set('axMeth', b.dataset.axm); renderFramePanel(); });
  /* origin X, Y, Z boxes: typed values move the project origin; Pick a point fills them (the panel re-renders) */
  $('frpanel').addEventListener('change', e => {
    if (!/^org[xyz]$/.test(e.target.id)) return;
    const o = orgOf() || [0, 0, 0], i = 'xyz'.indexOf(e.target.id[3]), v = o.slice(); v[i] = parseLen(e.target.value);
    if (isNaN(v[i])) { toast('Type a length, e.g. 2.5 m or 1200 mm'); return renderFramePanel(); }
    orgSet(v.every(x => Math.abs(x) < 1e-9) ? null : v, 'Project origin moved');
  });
  new MutationObserver(() => { if (!$('frpanel').hidden) return; if (typeof lpk !== 'undefined' && lpk) lpStop(); if (orgPick) { orgPick = false; cv.classList.remove('picking'); } }).observe($('frpanel'), {attributes:true, attributeFilter:['hidden']});
  $('frpanel').addEventListener('keydown', e => { if (e.key === 'Enter' && /^org[xyz]$/.test(e.target.id)) e.target.blur(); });
}
