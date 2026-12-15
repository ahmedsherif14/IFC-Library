'use strict';
/* move/moves.js: temporary on-screen moves and their report */

let edgesOf = edgesOf_0;

let moveReport = moveReport_0;

/* ================= temporary moves: move / rotate selected items on screen, report them to Claude ================= */
function parseLen(s) {
  s = String(s ?? '').trim().replace(/[′’]/g, "'").replace(/[″”]/g, '"').replace(/−/g, '-'); if (!s) return 0;
  { const v = smartLen(s); if (!isNaN(v)) return v; }   // Revit-style entry (sums, 10'-6 1/2", 1 6, 3.5m…) shared with the Transform panel
  const sign = /^-/.test(s) ? -1 : 1; s = s.replace(/^[+-]\s*/, '');
  let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*'\s*-?\s*(?:(\d+(?:\.\d+)?)?(?:\s+(\d+)\/(\d+))?\s*(?:"|in)?)?$/))) return sign*((+m[1])*12 + (+m[2] || 0) + (m[3] ? m[3]/m[4] : 0))*0.0254;
  if ((m = s.match(/^(\d+(?:\.\d+)?)?(?:\s*(\d+)\/(\d+))?\s*("|in)$/))) return sign*((+m[1] || 0) + (m[2] ? m[2]/m[3] : 0))*0.0254;
  if ((m = s.match(/^(\d*\.?\d+)\s*(mm|cm|m|ft)$/i))) return sign*(+m[1])*({mm:0.001, cm:0.01, m:1, ft:0.3048}[m[2].toLowerCase()]);
  if ((m = s.match(/^\d*\.?\d+$/))) return sign*(+s)*({mm:0.001, m:1, in:0.0254, ftin:0.3048}[units]);
  return NaN;
}

const unitHint = () => ({mm:'mm', m:'m', in:'inches', ftin:'feet'}[units]);

function setMeshMatrix_0(m, W) { const G = m.parent.matrixWorld; m.matrix.copy(G).invert().multiply(W).multiply(G); m.updateMatrixWorld(true); m.userData.wb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); }

function edgesOf_0(m) {
  const mv = moves.get(m.userData.key); if (!mv) return m.userData.edges; if (mv.edges) return mv.edges;
  const a = m.userData.edges.slice(), v = new THREE.Vector3(); for (let i = 0; i < a.length; i += 3) v.fromArray(a, i).applyMatrix4(m.matrix).toArray(a, i);
  return mv.edges = a;
}

function moveSel(t, rotDeg) {
  const keys = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view'); if (!keys.length) return toast('Select items to move');
  const piv = boxOf(keys).getCenter(new THREE.Vector3());
  const D = new THREE.Matrix4().makeTranslation(piv.x + t.x, piv.y + t.y, piv.z + t.z).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0,1,0), rotDeg*Math.PI/180)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
  for (const k of keys) {
    const m = meshByKey.get(k); let mv = moves.get(k);
    if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.rot += rotDeg; mv.edges = null; setMeshMatrix(m, mv.W);
  }
  afterMoves();
}

function resetMoves_0(keys) { for (const k of keys) { const m = meshByKey.get(k); if (m && moves.has(k)) { moves.delete(k); setMeshMatrix(m, new THREE.Matrix4()); } else moves.delete(k); } afterMoves(); }

function afterMoves_0() { applyVis(); if (lookUses('Moved')) scheduleLooks(); updateSelUI(); if (!$('mvpanel').hidden) renderMovePanel(); }

const mmS = v => (v >= 0 ? '+' : '−') + Math.abs(v*1000).toFixed(1) + ' mm';

const normDeg = a => { a = ((a % 360) + 540) % 360 - 180; return Math.abs(a) < 1e-9 ? 0 : a; };

function moveReport_0(k) {
  const mv = moves.get(k), {L, id} = parseKey(k); if (!mv || !L) return null;
  const c1 = mv.c0.clone().applyMatrix4(mv.W), d = c1.sub(mv.c0), l = lineOf(L, id);
  return {L, id, guid:val(l.GlobalId), name:val(l.Name) || ifcClass(L, id) + ' #' + id, cls:ifcClass(L, id), dX:+(d.x*1000).toFixed(1), dY:+(-d.z*1000).toFixed(1), dZ:+(d.y*1000).toFixed(1), rotZ:+normDeg(mv.rot).toFixed(3)};
}

function moveText_0(list) {
  return 'Moved on screen in the viewer (not yet in the file). Please apply these to the IFC:\n' + list.map((r, i) => (i+1) + '. ' + r.name + ' (' + r.cls + ', GUID ' + r.guid + '): ' +
    (r.rotZ ? 'rotate ' + Math.abs(r.rotZ) + '° ' + (r.rotZ > 0 ? 'counterclockwise' : 'clockwise') + ' seen from above, about its own centre, then ' : '') +
    'move its centre ΔX ' + mmS(r.dX/1000) + ', ΔY ' + mmS(r.dY/1000) + ', ΔZ ' + mmS(r.dZ/1000) + '.').join('\n') +
    '\nDirections are the file\'s own X, Y and Z (Z up).';
}

function renderMovePanel() {
  const p = $('mvpanel'), n = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view').length, turned = frame.rx || frame.ry || frame.rz;
  const list = [...moves.keys()].map(moveReport).filter(Boolean);
  p.innerHTML = '<b>Move on screen</b><span class="mute">Try out a change: only this viewer moves; the IFC file is not touched until Claude applies it.</span>' +
    '<div class="frgrid"><label>ΔX <input id="mvx" placeholder="0" value="' + esc(moveIn.x) + '"></label><label>ΔY <input id="mvy" placeholder="0" value="' + esc(moveIn.y) + '"></label><label>ΔZ <input id="mvz" placeholder="0" value="' + esc(moveIn.z) + '"></label><label>Rotate <input id="mvr" placeholder="0" value="' + esc(moveIn.r) + '">° (about Z)</label></div>' +
    '<span class="mute">Plain numbers are in ' + unitHint() + '; you can also type 450 mm, 1.2 m, 6", or 2\'-3 1/2". Along the ' + (turned ? 'turned working axes' : 'file axes') + '. Rotation turns counterclockwise seen from above, around the centre of the selection.</span>' +
    '<div class="row"><button id="mvgo" class="on"' + (n ? '' : ' disabled') + '>Move ' + n + ' selected</button><button id="mvrs"' + ([...sel].some(k => moves.has(k)) ? '' : ' disabled') + '>Reset selected</button><button id="mvra"' + (moves.size ? '' : ' disabled') + ' class="danger">Reset all</button><button id="mvx2">Close</button></div>' +
    (list.length ? '<div class="mvlist">' + list.slice(0, 40).map(r => '<div><b>' + esc(r.name) + '</b> <span class="mute">' + esc(r.cls) + ' · ΔX ' + mmS(r.dX/1000) + ' ΔY ' + mmS(r.dY/1000) + ' ΔZ ' + mmS(r.dZ/1000) + (r.rotZ ? ' · ' + r.rotZ + '°' : '') + '</span></div>').join('') + (list.length > 40 ? '<div class="mute">…and ' + (list.length - 40) + ' more</div>' : '') + '</div>' +
      '<textarea id="mvnote" rows="2" placeholder="Note for Claude (optional)"></textarea><div class="row"><button id="mvsend" class="on">Send to Claude to apply</button></div><span class="mute">Saves a comment with each item\'s GlobalId and exact move, so Claude can apply it to the file as the next version.</span>' : '');
}

function wire_move_moves() {
  $('mv').onclick = () => { const p = $('mvpanel'); p.hidden = !p.hidden; if (!p.hidden) { $('frpanel').hidden = true; renderMovePanel(); } };
  $('mvpanel').addEventListener('input', e => { const k = {mvx:'x', mvy:'y', mvz:'z', mvr:'r'}[e.target.id]; if (k) moveIn[k] = e.target.value; });
  $('mvpanel').addEventListener('click', async e => {
    const t = e.target;
    if (t.id === 'mvx2') $('mvpanel').hidden = true;
    else if (t.id === 'mvgo') {
      const dx = parseLen(moveIn.x), dy = parseLen(moveIn.y), dz = parseLen(moveIn.z), r = +String(moveIn.r || 0).replace('°', '').replace('−', '-');
      if ([dx, dy, dz, r].some(v => !isFinite(v))) return toast('One of the values could not be read; try 450 mm or 2\'-3"');
      if (!dx && !dy && !dz && !r) return toast('Type a distance or an angle first');
      moveSel(fAxis('x').multiplyScalar(dx).add(fAxis('y').multiplyScalar(dy)).add(fAxis('z').multiplyScalar(dz)), r);
    }
    else if (t.id === 'mvrs') resetMoves([...sel]);
    else if (t.id === 'mvra') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } resetMoves([...moves.keys()]); }
    else if (t.id === 'mvsend') {
      if (!ensureDb()) return;
      const by = new Map(); for (const k of moves.keys()) { const r = moveReport(k); if (!r || !r.L.doc.id || (!r.dX && !r.dY && !r.dZ && !r.rotZ)) continue; (by.get(r.L) || by.set(r.L, []).get(r.L)).push(r); }
      if (!by.size) return toast('Nothing has moved in a library model');
      const note = $('mvnote').value.trim(); t.disabled = true;
      try {
        let n = comments.reduce((m, c) => Math.max(m, c.n || 0), 0), made = 0;
        for (const [L, list] of by) {
          const rows = list.slice(0, 500);
          await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver.fileName || '', n:++n,
            text:(note ? note + '\n\n' : '') + moveText(rows), status:'open', images:[], elements:rows.map(r => ({id:r.id, guid:r.guid, name:r.name, cls:r.cls})), elementCount:list.length,
            moves:rows.map(r => ({guid:r.guid, name:r.name, cls:r.cls, dX:r.dX, dY:r.dY, dZ:r.dZ, rotZ:r.rotZ, units:'mm, degrees about Z'})),
            camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, markups:markupData(), createdAt:nowISO()});
          made++;
        }
        toast(made > 1 ? made + ' comments saved for Claude' : 'Comment saved — Claude will apply it to the file'); tab('cmts'); renderMovePanel();
      } catch (err) { t.disabled = false; toast('Could not save: ' + err.message); }
    }
  });
}

/* ---------- wiring into the rest of the app ---------- */
function setMeshMatrix(m, W) { const _setMM = setMeshMatrix_0; const o = xpl.get(m.userData.key); _setMM(m, o ? new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(W) : W); }

function edgesOf_1(m) { const _edges = edgesOf_0;
    if (!xpl.has(m.userData.key)) { if (m.userData.xe) { m.userData.xe = null; if (moves.get(m.userData.key)) moves.get(m.userData.key).edges = null; } return _edges(m); }
    const sig = xplStamp + ':' + m.matrix.elements.join(','), c = m.userData.xe; if (c && c.sig === sig) return c.a;
    const a = m.userData.edges.slice(), v = new THREE.Vector3(); for (let i = 0; i < a.length; i += 3) v.fromArray(a, i).applyMatrix4(m.matrix).toArray(a, i);
    m.userData.xe = {sig, a}; return a;
  }

function wire_move_moves_2() {
  edgesOf = edgesOf_1;
}

/* ================= move and rotate: in file axes, project axes, or each item's own axes ================= */
let mvOpt;

function wire_move_moves_3() {
  mvOpt = store.get('mvOpt', {sys:'file', rax:'z', piv:'sel'});
  moveReport = moveReport_1;
  { const f = renderMovePanel; renderMovePanel = function () {
    f(); const p = $('mvpanel'), g = p.querySelector('.frgrid'); if (!g) return;
    const seg = (k, opts) => '<div class="seg2">' + opts.map(([v, l, t]) => '<button data-mvo="' + k + '" data-v="' + v + '"' + (mvOpt[k] === v ? ' class="on"' : '') + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>').join('') + '</div>';
    g.insertAdjacentHTML('beforebegin', '<div class="mvopts"><span class="mute">Axes</span>' + seg('sys', [['file', 'File (global)', 'The IFC file’s own X, Y, Z'], ['proj', 'Project', 'The working axes (turn them with Axes…)'], ['local', 'Each item', 'Each item’s own placement axes, e.g. along a wall']]) +
      '<button class="ic" data-axes title="Set up the project axes">Axes…</button></div><div class="mvopts"><span class="mute">Rotate about</span>' + seg('rax', [['z', 'Z'], ['x', 'X'], ['y', 'Y']]) + '<span class="mute">through</span>' + seg('piv', [['sel', 'Selection centre'], ['each', 'Each item centre']]) + '</div>');
    g.querySelectorAll('label').forEach(l => { const c = {'ΔX':'#e5484d', 'ΔY':'#2f9e44', 'ΔZ':'#2563eb'}[l.firstChild?.textContent?.trim()]; if (c) l.style.color = c; });
    const rl = $('mvr')?.parentElement; if (rl) rl.lastChild.textContent = '° (about ' + mvOpt.rax.toUpperCase() + ')';
    const note = [...p.querySelectorAll('span.mute')].find(s => s.textContent.startsWith('Plain numbers')); if (note) note.textContent = 'Plain numbers are in ' + unitHint() + '; you can also type 450 mm, 1.2 m, 6", or 2\'-3 1/2". Along the ' + ({file:'file’s own axes', proj:'project (working) axes', local:'own axes of each item'}[mvOpt.sys]) + '. Rotation is counterclockwise looking down the axis.';
  }; }
  $('mvpanel').addEventListener('click', e => {
    const o = e.target.closest('[data-mvo]'); if (o) { mvOpt[o.dataset.mvo] = o.dataset.v; if (o.dataset.mvo === 'sys' && o.dataset.v === 'local' && mvOpt.piv === 'sel') mvOpt.piv = 'each'; store.set('mvOpt', mvOpt); return renderMovePanel(); }
    if (e.target.id !== 'mvgo') return; e.stopImmediatePropagation();
    const dx = parseLen(moveIn.x), dy = parseLen(moveIn.y), dz = parseLen(moveIn.z), r = +String(moveIn.r || 0).replace('°', '').replace('−', '-');
    if ([dx, dy, dz, r].some(v => !isFinite(v))) return toast('One of the values could not be read; try 450 mm or 2\'-3"');
    if (!dx && !dy && !dz && !r) return toast('Type a distance or an angle first');
    moveSel2(dx, dy, dz, r);
  }, true);
}

function plRot(L, pid, depth = 0) {
  const M = new THREE.Matrix4(); if (pid == null || depth > 30) return M;
  let pl; try { pl = ifc.GetLine(L.modelID, pid, false); } catch { return M; }
  if (pl.PlacementRelTo?.value) M.copy(plRot(L, pl.PlacementRelTo.value, depth + 1));
  let rp = null; try { rp = pl.RelativePlacement?.value ? ifc.GetLine(L.modelID, pl.RelativePlacement.value, false) : null; } catch {}
  const dir = ref => { if (!ref?.value) return null; try { const d = ifc.GetLine(L.modelID, ref.value, false), r = (d.DirectionRatios || []).map(v => +(v?.value ?? v)); return new THREE.Vector3(r[0] || 0, r[1] || 0, r[2] || 0); } catch { return null; } };
  const z = (dir(rp?.Axis) || new THREE.Vector3(0, 0, 1)).normalize(); let x = (dir(rp?.RefDirection) || new THREE.Vector3(1, 0, 0));
  x.addScaledVector(z, -x.dot(z)); if (x.lengthSq() < 1e-10) x = Math.abs(z.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); x.addScaledVector(z, -x.dot(z)).normalize();
  return M.multiply(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
}

function itemAxes(k) {
  const m = meshByKey.get(k), L = m?.userData.L;
  if (mvOpt.sys === 'proj') return {x:fAxis('x'), y:fAxis('y'), z:fAxis('z')};
  if (mvOpt.sys === 'local' && L) { try { const pid = ifc.GetLine(L.modelID, parseKey(k).id, false).ObjectPlacement?.value; if (pid != null) { const R = plRot(L, pid), G = m.parent.matrixWorld, e = R.elements; const w = (i) => IFC2W(e[i], e[i+1], e[i+2]).transformDirection(G); return {x:w(0), y:w(4), z:w(8)}; } } catch {} }
  const G = m?.parent?.matrixWorld || new THREE.Matrix4();
  return {x:IFC2W(1, 0, 0).transformDirection(G), y:IFC2W(0, 1, 0).transformDirection(G), z:IFC2W(0, 0, 1).transformDirection(G)};
}

function moveSel2(dx, dy, dz, deg) {
  const keys = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view'); if (!keys.length) return toast('Select items to move');
  const selC = boxOf(keys).getCenter(new THREE.Vector3()), upW = new THREE.Vector3(0, 1, 0);
  for (const k of keys) {
    const m = meshByKey.get(k), A = itemAxes(k), t = A.x.clone().multiplyScalar(dx).addScaledVector(A.y, dy).addScaledVector(A.z, dz), axis = A[mvOpt.rax].clone().normalize();
    const piv = mvOpt.piv === 'each' ? m.userData.wb.getCenter(new THREE.Vector3()) : selC;
    const D = new THREE.Matrix4().makeTranslation(piv.x + t.x, piv.y + t.y, piv.z + t.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, deg*Math.PI/180)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
    let mv = moves.get(k); if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.edges = null;
    if (deg) { const up = axis.dot(upW); if (Math.abs(up) > 0.9999) mv.rot += deg * Math.sign(up); else (mv.rots ||= []).push({axis:[+axis.x.toFixed(6), +(-axis.z).toFixed(6), +axis.y.toFixed(6)], deg, about:mvOpt.piv === 'each' ? 'its own centre' : 'the centre of the selection'}); }
    setMeshMatrix(m, mv.W);
  }
  afterMoves();
}

function moveReport_1(k) { const f = moveReport_0; const r = f(k), mv = moves.get(k); if (r && mv?.rots?.length) r.rots = mv.rots; return r; }

function moveText_1(list) { const f = moveText_0; const t = f(list), extra = list.filter(r => r.rots?.length).map(r => '- ' + r.name + ' (GUID ' + r.guid + '): also ' + r.rots.map(x => 'rotate ' + (+x.deg.toFixed(4)) + '° about axis (' + x.axis.join(', ') + ') in file X, Y, Z through ' + x.about).join(', then ') + '.'); return extra.length ? t + '\nOther rotations (right-hand rule, applied in order):\n' + extra.join('\n') : t; }

function resetMoves_1(keys) { const f = resetMoves_0; for (const k of keys) { const mv = moves.get(k); if (mv) mv.rots = []; } return f(keys); }

function wire_move_moves_4() {
  { const f = renderMovePanel; renderMovePanel = function () {
    f(); const p = $('mvpanel'); if (p.querySelector('.nudge')) return;
    const g = p.querySelector('.frgrid'); if (!g) return;
    g.insertAdjacentHTML('afterend', '<div class="mvopts nudge"><span class="mute">Arrow keys nudge by</span><input id="mvnudge" placeholder="' + esc(fmtLen(nudgeLen())) + '" value="' + esc(nudgeIn) + '" style="width:110px;flex:none;font-size:13px;padding:3px 8px"><span class="mute">Shift ×10 · Page Up / Down for Z</span></div>');
  }; }
}

function afterMoves(...a) { const f = afterMoves_0; const r = f(...a); gzSoon(); return r; }

function wire_move_moves_5() {
  /* ================= Move: colour the moved items (on-screen moves and saved model transforms) ================= */
  { const p = $('mvpanel'); const add = () => { if (p.querySelector('[data-mvcol]')) return; const g = p.querySelector('.frgrid') || p.lastElementChild; g?.insertAdjacentHTML('beforebegin', '<label class="chk mvcol"><input type="checkbox" data-mvcol' + (lookSel === 'p:moved' ? ' checked' : '') + '> Colour moved items (orange)</label>'); };
    { const f = renderMovePanel; renderMovePanel = function (...a) { const r = f(...a); add(); return r; }; }
    p.addEventListener('change', e => { if (e.target.dataset?.mvcol === undefined) return; setLook(e.target.checked ? 'p:moved' : ''); toast(e.target.checked ? 'Moved items are orange, the rest faded (Colours tab)' : 'Colours back to normal'); }); }
}

function moveReport_2(k) { const f = moveReport_1; const r = f(k), mv = moves.get(k); if (r && mv?.sc?.length) r.sc = mv.sc; return r; }

function wire_move_moves_6() {
  moveReport = moveReport_2;
}

function moveText(list) { const f = moveText_1; const t = f(list), ex = list.filter(r => r.sc?.length).map(r => '- ' + r.name + ' (GUID ' + r.guid + '): also scale ' + r.sc.map(s => '×' + s.f.join(' / ×') + ' along axes X(' + s.axes[0].join(', ') + ') Y(' + s.axes[1].join(', ') + ') Z(' + s.axes[2].join(', ') + ') in file coordinates, about ' + s.about).join(', then ') + '.'); return ex.length ? t + '\nScaling (applied after the moves above, in order):\n' + ex.join('\n') : t; }

function resetMoves(keys) { const f = resetMoves_1; for (const k of keys) { const mv = moves.get(k); if (mv) mv.sc = []; } return f(keys); }

function wire_move_moves_7() {
  mvp.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'mvra') { e.stopPropagation(); if (!moves.size) return toast('Nothing was transformed'); resetMoves([...moves.keys()]); afterMoves(); toast('Every on-screen change reset. Ctrl+Z brings it back.'); return; }
    if (t.dataset.mvq) { e.stopPropagation(); const d = +t.dataset.d * nudgeLen(), a = t.dataset.mvq; moveSel2(a === 'x' ? d : 0, a === 'y' ? d : 0, a === 'z' ? d : 0, 0); }
  }, true);
}

function wire_move_moves_8() {
  try { if (!mvp.hidden) renderMovePanel(); } catch {}
}
