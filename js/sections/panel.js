'use strict';
/* sections/panel.js: Sections window, toolbar Section tab, rotation handle */

let sxUI = sxUI_0;

/* ================= sections: add from the window, move the window, rotation handle on demand, active-plane tools ================= */
var secRotOn;

function wire_sections_panel() {
  secRotOn = store.get('secRot', false);
  { const ad = document.querySelector('#secpanel .secadd'); if (ad) ad.insertAdjacentHTML('beforeend', '<button data-addbox title="Section box around the selection, or everything">＋ Box</button>'); }
  $('secpanel').addEventListener('click', e => { if (e.target.closest('[data-addbox]')) { if (sections.some(s => s.box)) return toast('There is already a section box; use its row to change it'); addSectionBox(); } });
  { const box = $('secbox'), hd = box.querySelector('.sechd'), pos = store.get('secPos', null);
    const place = p => { if (!p) { box.style.left = box.style.top = ''; box.style.bottom = ''; return; } box.style.left = p.x + 'px'; box.style.top = p.y + 'px'; box.style.bottom = 'auto'; };
    place(pos);
    hd.title = 'Drag here to move this window; double-click to put it back';
    hd.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button,input,select')) return; e.preventDefault();
      const st = box.parentElement.getBoundingClientRect(), r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const mv = ev => place({x:Math.max(0, Math.min(st.width - 80, ev.clientX - st.left - dx)), y:Math.max(0, Math.min(st.height - 40, ev.clientY - st.top - dy))});
      addEventListener('pointermove', mv);
      addEventListener('pointerup', () => { removeEventListener('pointermove', mv); store.set('secPos', {x:parseInt(box.style.left), y:parseInt(box.style.top)}); }, {once:true});
    });
    hd.addEventListener('dblclick', e => { if (e.target.closest('button,input')) return; store.set('secPos', null); place(null); });
  }
  $('sx-box').insertAdjacentHTML('afterend', tbBtn('sx-rot', 'rot', 'Rotate', 'Switch the handles in the model between Move (arrows) and Rotate (rings) (T)'));
  $('sx-rot').classList.toggle('on', secRotOn);
  $('sx-rot').onclick = () => secRotSet(!secRotOn);
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing() && sections.length && !walk) { e.preventDefault(); secRotSet(!secRotOn); } });
  sxRotAx = store.get('sxRotAx', 'auto');
  sxGroup = ribGroup('section', '<label class="tsel"><select id="sxs" aria-label="Plane"></select><span>Plane</span></label>' +
  '<label class="tsel sxn"><input id="sxp" aria-label="Position"><span id="sxpl">Position</span></label>' +
  '<div class="sxst"><button class="ic" id="sxdn" title="Move back by the step">◀</button><input id="sxst" aria-label="Step" title="Step for the arrows (Revit style: 1\' 6&quot;, 450 mm…)"><button class="ic" id="sxup" title="Move forward by the step">▶</button><small>Step</small></div>' +
  '<label class="tsel sxn"><input id="sxr" placeholder="0°" aria-label="Turn by degrees" title="Turn the plane by this angle about the vertical (horizontal planes tilt about X), through the handle point; press Enter"><span>Turn °</span></label>' +
  tbBtn('sxfl', 'M7 7h13l-4-4M17 17H4l4 4', 'Flip', 'Keep the other side') + tbBtn('sxlk', 'look', 'Look at', 'Look straight at the cut') + tbBtn('sxon', 'show', 'On/off', 'Turn this plane on or off') + tbBtn('sxdel', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', 'Delete', 'Delete this plane'), 'Active plane');
  $('sxst').value = store.get('sxStep', units === 'mm' || units === 'm' ? '100 mm' : '1"');
}

function secRotSet_0(on) { secRotOn = on; store.set('secRot', on); $('sx-rot')?.classList.toggle('on', on); try { drawSecHandles(); } catch {} toast(on ? 'Rotate: drag a ring to turn the plane about project X (red), Y (green) or Z (blue). Shift snaps to 5°. T goes back to Move.' : 'Move: drag the arrows to slide the plane. T switches to Rotate.'); }

/* active plane: position, nudge by a step, turn by an angle, flip, look at, on/off, delete */
let sxAct = null;

var sxBox = null;

   /* round 15: a section box can be the selected one too (then the plane tools are off) */
const sxPlanes = () => sections.filter(s => !s.box);

const sxCur = () => sxBox && boxFaces(sxBox).length ? null : sxPlanes().find(s => s.id === sxAct) || sxPlanes()[sxPlanes().length - 1] || null;

function sxPos(s) {
  const p0 = s.n.clone().multiplyScalar(s.d), f = fileXYZ(p0);
  if (Math.abs(s.n.y) > 0.99) return {lab:'Elevation', v:f[2], e:new THREE.Vector3(0, 1, 0)};
  const fn = [s.n.x, -s.n.z, s.n.y], v = f[0]*fn[0] + f[1]*fn[1] + f[2]*fn[2], ax = Math.abs(fn[0]) > 0.999 ? 'X' : Math.abs(fn[1]) > 0.999 ? 'Y' : null;
  return {lab:ax ? ax + ' (file)' : 'Offset', v:ax ? f[ax === 'X' ? 0 : 1] : v, e:ax ? IFC2W(ax === 'X' ? 1 : 0, ax === 'Y' ? 1 : 0, 0) : s.n.clone()};
}

/* turning a plane: about the project X, Y or Z (round 15), or 'auto' = vertical for upright planes, X for flat ones */
var sxRotAx;

function sxTurnAxis(s) { if (sxRotAx === 'auto') return Math.abs(s.n.y) > 0.99 ? fAxis('x') : new THREE.Vector3(0, 1, 0); const v = fAxis(sxRotAx).normalize(); return Math.abs(v.dot(s.n)) > 0.999 ? null : v; }

function sxApply(s) { applyPlanes(); try { drawSecHandles(); } catch {} try { secLinkMoved(); } catch {} sxUI(); }

function sxMoveBy(s, delta) { const P = sxPos(s); s.d += s.n.dot(P.e) * delta; sxApply(s); }

let sxGroup;

function sxUI_0() {
  const s = sxCur(), list = sxPlanes(), sel1 = $('sxs');
  if (sxBox && !boxFaces(sxBox).length) sxBox = null;
  const bxs = [...new Set(sections.filter(x => x.box).map(x => x.box))];
  const html = list.length || bxs.length ? list.map(p => '<option value="' + p.id + '"' + (p === s ? ' selected' : '') + '>' + esc(p.name) + (p.on ? '' : ' (off)') + '</option>').join('') + bxs.map(b => { const f = boxFaces(b)[0]; return '<option value="b:' + esc(b) + '"' + (b === sxBox ? ' selected' : '') + '>' + esc(f?.name || 'Section box') + ' (box)' + (boxFaces(b).every(x => x.on) ? '' : ' (off)') + '</option>'; }).join('') : '<option>No planes</option>';
  if (sel1.innerHTML !== html) sel1.innerHTML = html;
  for (const id of ['sxp', 'sxdn', 'sxup', 'sxr', 'sxfl']) $(id).disabled = !s;
  for (const id of ['sxlk', 'sxon', 'sxdel', 'sxs']) $(id).disabled = !s && !sxBox;
  if (s && document.activeElement !== $('sxp')) { const P = sxPos(s); $('sxp').value = fmtLen(P.v, true); $('sxpl').textContent = P.lab; }
  if (!s) $('sxp').value = '';
}

function wire_sections_panel_2() {
  $('sxs').onchange = e => { const v = String(e.target.value); if (v.startsWith('b:')) { sxBox = v.slice(2); } else { sxBox = null; sxAct = +v; } sxApply(); };
  $('sxp').addEventListener('keydown', e => { if (e.key !== 'Enter') return; const s = sxCur(); if (!s) return; const v = parseLen($('sxp').value); if (!isFinite(v)) return toast('Could not read that; try 12\'-6" or 3.8 m'); sxMoveBy(s, v - sxPos(s).v); $('sxp').blur(); });
  $('sxst').addEventListener('change', e => store.set('sxStep', e.target.value));
  $('sxup').onclick = () => { const s = sxCur(); if (s) sxMoveBy(s, sxStep()); };
  $('sxdn').onclick = () => { const s = sxCur(); if (s) sxMoveBy(s, -sxStep()); };
  $('sxr').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; const s = sxCur(), a = +String($('sxr').value).replace('°', '').replace('−', '-'); if (!s || !isFinite(a) || !a) return;
    const c = secHandleC(s), ax = sxTurnAxis(s); if (!ax) return toast('That axis is square to this plane, so turning about it changes nothing. Pick another axis.');
    s.n.applyAxisAngle(ax, a*Math.PI/180).normalize(); s.d = s.n.dot(c); if (sxRotAx !== 'auto') sxAddRot(s, sxRotAx, a); sxApply(s); toast('Turned ' + a + '° about ' + (sxRotAx === 'auto' ? (Math.abs(s.n.y) > 0.99 ? 'X' : 'Z') : sxRotAx.toUpperCase()));
  });
  $('sxfl').onclick = () => { const s = sxCur(); if (!s) return; s.n.negate(); s.d = -s.d; sxApply(s); };
  $('sxon').onclick = () => { if (sxBox) { const fs = boxFaces(sxBox), on = !fs.every(x => x.on); fs.forEach(x => x.on = on); return sxApply(); } const s = sxCur(); if (!s) return; s.on = !s.on; sxApply(s); };
  $('sxdel').onclick = () => { if (sxBox) { const b = sxBox; boxFaces(b).forEach(x => x.helper && scene.remove(x.helper)); sections = sections.filter(x => x.box !== b); sxBox = null; sxApply(); return toast('Box deleted (Ctrl+Z brings it back)'); } const s = sxCur(); if (!s) return; if (s.helper) scene.remove(s.helper); sections = sections.filter(x => x !== s); sxAct = null; sxApply(s); toast('Plane deleted (Ctrl+Z brings it back)'); };
  $('sxlk').onclick = () => { if (sxBox) { const G = boxGeom(sxBox); if (G) { const sz = Math.max(...G.keys.map(k => G.ax[k].hi - G.ax[k].lo)), dir = camera.position.clone().sub(controls.target).normalize(); flyTo(G.C.clone().addScaledVector(dir, sz * 1.6), G.C); } return; } const s = sxCur(); if (s) sxLook(s); };
  sxUI();
}

const sxStep = () => { const v = parseLen($('sxst').value); return isFinite(v) && v > 0 ? v : 0.0254; };

function sxLook(s) { const c = secHandleC(s), dist = Math.max(camera.position.distanceTo(controls.target), 3); flyTo(c.clone().addScaledVector(s.n, -dist), c); }

/* ================= sections: one selected plane or box, the window and the top bar in step, cut fill ================= */
let sxSolo, sxHSel;

function wire_sections_panel_3() {
  sxSolo = store.get('sxSolo', false);
  sxHSel = store.get('sxHSel', false);
}

const sxActive = () => sxBox ? boxFaces(sxBox) : [sxCur()].filter(Boolean);

const sxMats = () => { const a = allMats(); try { a.push(...r3Mats); } catch {} return a; };

function sxSoloApply() {
  const keep = new Set(sxActive().filter(s => s.on).map(s => s.plane)); if (!keep.size) return;
  const next = activePlanes.filter(p => keep.has(p)); if (next.length === activePlanes.length) return;
  activePlanes.splice(0, activePlanes.length, ...next);
  for (const m of sxMats()) m.needsUpdate = true;
  for (const s of sections) if (!keep.has(s.plane) && s.helper) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = null; }
  redraw();
}

function sxSet(k, v) {
  if (k === 'solo') { sxSolo = v; store.set('sxSolo', v); toast(v ? 'Only the selected plane or box cuts the model' : 'Every plane that is on cuts the model again'); }
  else if (k === 'hsel') { sxHSel = v; store.set('sxHSel', v); }
  else if (k === 'show') { showPlanes = v; store.set('showPlanes', v); }
  else if (k === 'rot') { secRotSet(v); }
  sxApply();
}

function wire_sections_panel_4() {
  /* top bar: turn axis, only the selected one, show planes */
  $('sxr').closest('label').insertAdjacentHTML('afterend', '<label class="tsel"><select id="sxax" aria-label="Turn about" title="Axis to turn the plane about (project axes)"><option value="auto">Auto</option><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select><span>About</span></label>');
  $('sxr').title = 'Turn the plane by this angle about the axis on the right, through its handle point; press Enter';
  $('sxdel').insertAdjacentHTML('afterend', tbBtn('sxsolo', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', 'Only this', 'Only the selected plane or box cuts the model (the others stay in the list)') + tbBtn('sxshw', 'show', 'Planes', 'Show or hide the plane outlines and handles'));
  $('sxax').onchange = e => { sxRotAx = e.target.value; store.set('sxRotAx', sxRotAx); sxUI(); };
  $('sxsolo').onclick = () => sxSet('solo', !sxSolo);
  $('sxshw').onclick = () => sxSet('show', !showPlanes);
  /* the Sections window: the same controls on top, options, cut fill, one Add button */
  { const pan = $('secpanel'), hd = pan.querySelector('.sechd'), body = pan.querySelector('.secbody');
    const w = document.createElement('div'); w.className = 'sxwin';
    w.innerHTML = '<div class="sxw-r sxw-hide"><select id="sxw-s" aria-label="Selected plane or box"></select></div>' +
      '<div class="sxh sxsel"><span>Selected</span><b id="sxw-nm">Nothing</b><span class="seg2 sxmode" role="group" aria-label="Tool in the model"><button data-sxm="move" title="Move tool: arrows in the model slide the plane (T switches)">Move</button><button data-sxm="rot" title="Rotate tool: rings in the model turn the plane about X, Y or Z (T switches)">Rotate</button></span></div>' +
      '<details class="sxw-tr"><summary>Transform</summary>' +
      '<div class="sxtp" data-sxp="move">' +
        '<div class="trrow"><b id="sxw-pl">Elevation</b><span class="frin"><input id="sxw-p" aria-label="Position of the plane centre" title="Where the plane centre is: elevation for flat planes, offset along X or Y for upright ones. Type a value and press Enter."></span><button id="sxw-dn" title="Move back by the step">−</button><button id="sxw-up" title="Move forward by the step">+</button></div>' +
        '<div class="trrow"><b>Step</b><span class="frin"><input id="sxw-st" aria-label="Step" title="Step for − and + (Revit style: 1\' 6&quot;, 450 mm…)"></span></div>' +
      '</div>' +
      '<div class="sxtp" data-sxp="rot" hidden>' + ['x', 'y', 'z'].map(k => '<div class="trrow"><b style="color:' + SEC_AXC[k] + '">About ' + k.toUpperCase() + '</b><span class="frin"><input data-sxrot="' + k + '" placeholder="0" inputmode="decimal" title="Total turn about project ' + k.toUpperCase() + ' since the plane was placed or aligned. Type a new value and press Enter."><i>°</i></span><button data-sxrq="' + k + '" data-d="-90" title="Turn −90° more">−90</button><button data-sxrq="' + k + '" data-d="90" title="Turn +90° more">+90</button></div>').join('') +
        '<p class="mute sxnote">Totals since the plane was placed or aligned. Drag the rings in the model, or type here.</p>' +
      '</div>' +
      '</details>' +
      '<div class="sxh">General settings</div>' +
      '<div class="sxw-o"><label><input type="checkbox" id="sxw-solo"> Only the selected one cuts</label><label><input type="checkbox" id="sxw-hsel"> Handles on the selected one only</label></div>' +
      '<details class="sxw-cut"><summary>Cut faces</summary>' +
        '<div class="trrow"><b>Fill</b><select id="sxw-cut" aria-label="Cut fill"><option value="off">Off</option><option value="lines">Lines only</option><option value="solid">Solid</option><option value="hatch">Hatch</option><option value="cross">Crosshatch</option></select><input type="color" id="sxw-cc" aria-label="Fill colour" title="Fill colour"></div>' +
        '<div class="trrow sxhrow"><b>Hatch</b><input type="color" id="sxw-cl" aria-label="Hatch line colour" title="Hatch line colour"><select id="sxw-sp" aria-label="Hatch spacing"><option value="5">Fine</option><option value="8">Medium</option><option value="13">Coarse</option></select></div>' +
        '<div class="trrow"><b>Cut lines</b><label class="sxolon" title="Outline every cut"><input type="checkbox" id="sxw-ol"> Show</label><input type="color" id="sxw-olc" aria-label="Cut line colour" title="Cut line colour"><select id="sxw-olw" aria-label="Cut line weight" title="Cut line weight"><option value="1">1 px</option><option value="2">2 px</option><option value="3">3 px</option><option value="4">4 px</option></select></div>' +
      '</details>' +
      '<div class="sxadd"><button id="sxw-add" aria-expanded="false">＋ Add section ▾</button><div class="sxaddm" hidden></div></div>';
    hd.after(w);
    const sh = $('secshow')?.closest('label'); if (sh) { sh.lastChild.textContent = ' Show planes'; w.querySelector('.sxw-o').prepend(sh); }
    const proxy = (id, to) => $(id).onclick = () => $(to).click();
    proxy('sxw-dn', 'sxdn'); proxy('sxw-up', 'sxup');
    w.addEventListener('click', e => { const b = e.target.closest('[data-sxm]'); if (!b) return; secRotSet(b.dataset.sxm === 'rot'); if (b.closest('.sxsel')) w.querySelector('.sxw-tr').open = true; });
    /* per-axis turns, like the Move tool's Rotate tab */
    w.addEventListener('keydown', e => { const i = e.target.closest?.('[data-sxrot]'); if (!i || e.key !== 'Enter') return; const s = sxCur(); if (!s) return; const v = +String(i.value).replace('°', '').replace('−', '-').replace(',', '.'); if (!isFinite(v)) return toast('Type an angle, e.g. 15 or -90'); sxTurn(s, i.dataset.sxrot, v - (s.rot?.[i.dataset.sxrot] || 0)); i.blur(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-sxrq]'); if (!b) return; const s = sxCur(); if (s) sxTurn(s, b.dataset.sxrq, +b.dataset.d); });
    const enter = (id, to) => $(id).addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.stopPropagation(); $(to).value = $(id).value; $(to).dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); if (id === 'sxw-r') $(id).value = ''; });
    enter('sxw-p', 'sxp');
    $('sxw-st').addEventListener('change', e => { $('sxst').value = e.target.value; store.set('sxStep', e.target.value); });
    $('sxst').addEventListener('change', e => { $('sxw-st').value = e.target.value; });
    $('sxw-s').onchange = e => { $('sxs').value = e.target.value; $('sxs').onchange({target:$('sxs')}); };
    $('sxw-solo').onchange = e => sxSet('solo', e.target.checked);
    $('sxw-hsel').onchange = e => sxSet('hsel', e.target.checked);
    $('sxw-add').onclick = e => { e.stopPropagation(); const m = w.querySelector('.sxaddm'); m.hidden = !m.hidden; $('sxw-add').setAttribute('aria-expanded', String(!m.hidden)); };
    w.querySelector('.sxaddm').addEventListener('click', () => { w.querySelector('.sxaddm').hidden = true; $('sxw-add').setAttribute('aria-expanded', 'false'); });
    w.addEventListener('keydown', e => e.stopPropagation());
    /* a row click selects that plane or box */
    $('seclist').addEventListener('click', e => {
      if (e.target.closest('input,button,select,label')) return;
      const r = e.target.closest('.secrow'); if (!r) return;
      if (r.dataset.box) sxBox = r.dataset.box; else { sxBox = null; sxAct = +r.dataset.s; }
      sxApply();
    });
  }
}

function sxUI_1(...a) { const f = sxUI_0;
  const r = f(...a), s = sxCur(), has = !!s || !!sxBox;
  const W = $('sxw-s'); if (W) {
    if (W.innerHTML !== $('sxs').innerHTML) W.innerHTML = $('sxs').innerHTML; W.value = $('sxs').value; W.disabled = $('sxs').disabled;
    for (const [a1, b1] of [['sxw-dn', 'sxdn'], ['sxw-up', 'sxup'], ['sxw-p', 'sxp']]) $(a1).disabled = $(b1).disabled;
    document.querySelectorAll('#secpanel .sxtp').forEach(p => p.hidden = (p.dataset.sxp === 'rot') !== !!secRotOn);
    document.querySelectorAll('#secpanel [data-sxrot]').forEach(i => { const k = i.dataset.sxrot, sq = !s || Math.abs(fAxis(k).normalize().dot(s.n)) > 0.999; i.disabled = sq; i.closest('.trrow').querySelectorAll('button').forEach(b => b.disabled = sq); i.closest('.trrow').title = s && sq ? 'This axis is square to the plane, so turning about it changes nothing' : ''; if (document.activeElement !== i) i.value = s ? String(Math.round((s.rot?.[k] || 0) * 10) / 10) : ''; });
    $('sxw-nm').textContent = s ? s.name : sxBox ? (boxFaces(sxBox)[0]?.name || 'Section box') + ' (box: drag the arrows on its faces)' : 'Nothing: click a row in the list';
    W.closest('.sxwin')?.querySelector('.sxw-tr')?.classList.toggle('sxdim', !s);
    document.querySelectorAll('#secpanel [data-sxm]').forEach(b => b.classList.toggle('on', (b.dataset.sxm === 'rot') === !!secRotOn));
    if (document.activeElement !== $('sxw-p')) $('sxw-p').value = $('sxp').value;
    $('sxw-pl').textContent = s ? $('sxpl').textContent : sxBox ? 'Box' : 'Position';
    if (document.activeElement !== $('sxw-st')) $('sxw-st').value = $('sxst').value;
    $('sxw-solo').checked = sxSolo; $('sxw-hsel').checked = sxHSel;
  }
  $('sxax').value = sxRotAx; $('sxax').disabled = !s;
  $('sxsolo').classList.toggle('on', sxSolo); $('sxsolo').disabled = !has && !sxSolo; $('sxshw').classList.toggle('on', showPlanes);
  if ($('secshow')) $('secshow').checked = showPlanes;
  return r;
}

function wire_sections_panel_5() {
  sxUI = sxUI_1;
  addEventListener('pointerdown', e => { const m = document.querySelector('#secpanel .sxaddm'); if (m && !m.hidden && !e.target.closest('.sxadd')) m.hidden = true; }, true);
}

function secRotSet_1(...a) { const f = secRotSet_0; const r = f(...a); try { sxUI(); } catch {} return r; }

function wire_sections_panel_6() {
  cutScene.add(cutCap);
  { const w = document.querySelector('.sxw-cut'); if (w) {
    $('sxw-cut').value = CUT.mode; $('sxw-cc').value = CUT.fill; $('sxw-cl').value = CUT.line;
    $('sxw-cut').onchange = e => { cutSet('mode', e.target.value); if (e.target.value !== 'off' && !renderer.getContext().getContextAttributes?.()?.stencil) toast('This browser gave the 3D view no stencil buffer, so the fill cannot show'); };
    $('sxw-cc').oninput = e => cutSet('fill', e.target.value); $('sxw-cl').oninput = e => cutSet('line', e.target.value);
    $('sxw-ol').checked = !!CUT.ol; $('sxw-olc').value = CUT.olc; $('sxw-olw').value = String(CUT.olw);
    $('sxw-ol').onchange = e => { cutSet('ol', e.target.checked); if (e.target.checked && CUT.mode === 'off') { $('sxw-cut').value = 'lines'; cutSet('mode', 'lines'); } sxCutUI(); };
    $('sxw-olc').oninput = e => cutSet('olc', e.target.value); $('sxw-olw').onchange = e => cutSet('olw', +e.target.value);
    $('sxw-cut').addEventListener('change', () => sxCutUI()); sxCutUI();
  } }
  cutLook();
}

function wire_sections_panel_7() {
  /* six sides */
  Object.assign(SEC_KINDS, {top:{name:'Top', n:[0, -1, 0]}, bottom:{name:'Bottom', n:[0, 1, 0]}, front:{name:'Front', n:[0, 0, -1]}, back:{name:'Back', n:[0, 0, 1]}, side:{name:'Right', n:[-1, 0, 0]}, left:{name:'Left', n:[1, 0, 0]}});
  /* one-time rebuild of the panel order (the elements keep their own handlers) */
  (function sxLayout() { try {
    const P = $('secpanel'), W = P.querySelector('.sxwin'), body = P.querySelector('.secbody'), list = $('seclist'); if (!P || !W || !list) return;
    P.querySelector('.secadd')?.remove();
    const add = W.querySelector('.sxadd'); let m = add?.querySelector('.sxaddm');
    if (m) { const mc = m.cloneNode(false); m.replaceWith(mc); m = mc; m.addEventListener('click', () => { m.hidden = true; add.querySelector('#sxw-add')?.setAttribute('aria-expanded', 'false'); }); }
    if (m) m.innerHTML = sxCube('add') + '<hr><button data-add="face">From a face…</button><button data-addbox="">Box around the selection or everything</button>';
    const top = document.createElement('div'); top.className = 'sxtop';
    if (add) { top.append(add); const ab = add.querySelector('#sxw-add'); if (ab && m) ab.onclick = e => { e.stopPropagation(); m.hidden = !m.hidden; ab.setAttribute('aria-expanded', String(!m.hidden)); }; }
    const off = $('secoff'), clr = $('secclear');
    if (off) { off.textContent = 'All on/off'; off.title = 'Turn every section on or off'; top.append(off); }
    if (clr) { clr.textContent = 'Clear'; clr.title = 'Delete every section'; top.append(clr); }
    body?.querySelector('.row')?.remove();
    P.insertBefore(top, P.querySelector('.sechd')?.nextSibling || P.firstChild);
    top.after(list);
    list.after(W);
    W.querySelector('#sxw-s')?.closest('.sxw-r')?.classList.add('sxw-hide');
    const o = W.querySelector('.sxw-o'), sh = $('secshow')?.closest('label');
    if (o) { if (sh && !o.contains(sh)) o.prepend(sh); const d = document.createElement('details'); d.className = 'sxw-opt'; d.innerHTML = '<summary>Planes and handles</summary>'; o.before(d); d.append(o); }
    const cut = W.querySelector('.sxw-cut'); cut?.querySelector(':scope > p')?.remove();
    const cr = cut?.querySelector('.sxw-r'); if (cr && !$('sxw-sp')) cr.insertAdjacentHTML('beforeend', '<span class="mute">Spacing</span><select id="sxw-sp" aria-label="Hatch spacing"><option value="5">Fine</option><option value="8">Medium</option><option value="13">Coarse</option></select>');
    if (cut) cut.title = 'Fills where the planes cut through solid elements. If the model has gaps the fill can spill; set Fill to Off then.';
    body?.remove();
  } catch (err) { console.error('sections layout', err); } })();
}

/* the add menu (option C, picked 16 Dec): six named buttons beside a small 3D cube that turns to show the side
   you point at; the cube's faces can be clicked too, and dragging it spins it */
const SX_VIEW = {front:[-20, -30], side:[-20, -120], back:[-20, 150], left:[-20, 60], top:[-70, -30], bottom:[70, -30]};

function sxCube(attr) {
  const F = [['front', 'sxq-ft'], ['back', 'sxq-bk'], ['side', 'sxq-rt'], ['left', 'sxq-lf'], ['top', 'sxq-tp'], ['bottom', 'sxq-bt']], lab = {top:'Top', bottom:'Bottom', front:'Front', back:'Back', side:'Right', left:'Left'};
  return '<div class="sxc3"><div class="sxq-sc" title="Drag to spin; click a side"><div class="sxq" style="transform:rotateX(-20deg) rotateY(-30deg)">' +
    F.map(([k, c]) => '<div class="sxq-f ' + c + '" data-' + attr + '="' + k + '" data-sxq="' + k + '">' + lab[k] + '</div>').join('') + '</div></div>' +
    '<div class="sxq-l">' + SX_ADD.map(([k, l, t]) => '<button data-' + attr + '="' + k + '" data-sxq="' + k + '" title="' + esc(t) + '">' + l + '</button>').join('') + '</div></div>';
}

function sxCubeTurn(q, k) {
  const [x, y] = SX_VIEW[k] || SX_VIEW.front; q.style.transition = 'transform .35s ease'; q.style.transform = 'rotateX(' + x + 'deg) rotateY(' + y + 'deg)';
  q.closest('.sxc3').querySelectorAll('[data-sxq]').forEach(e => e.classList.toggle('hot', e.dataset.sxq === k));
}

let sxQDrag = null, sxQMoved = false;

/* turn a plane about project X, Y or Z through its handle point, and keep the per-axis total */
function sxAddRot(s, k, deg) { s.rot ||= {x:0, y:0, z:0}; s.rot[k] = Math.round((s.rot[k] + deg) * 1000) / 1000; }

function sxTurn(s, k, deg) {
  if (!deg) return; const A = fAxis(k).normalize(); if (Math.abs(A.dot(s.n)) > 0.999) return toast('That axis is square to this plane, so turning about it changes nothing');
  const c = secHandleC(s); s.n.applyAxisAngle(A, deg * Math.PI / 180).normalize(); s.d = s.n.dot(c); sxAddRot(s, k, deg); sxApply(s);
}

/* Cut faces: colour boxes show only where they do something */
function sxCutUI() { const m = CUT.mode, w = document.querySelector('#secpanel .sxw-cut'); if (!w) return; $('sxw-cc').hidden = m === 'off' || m === 'lines'; w.querySelector('.sxhrow').hidden = m !== 'hatch' && m !== 'cross'; const ol = m === 'lines' || !!CUT.ol; $('sxw-ol').checked = ol; $('sxw-ol').disabled = m === 'lines'; $('sxw-olc').disabled = $('sxw-olw').disabled = !ol; }

/* the six sides, in the order the add menu lists them */
const SX_ADD = [['top', 'Top (plan)', 'Plan cut from above'], ['bottom', 'Bottom', 'Cut from below'], ['front', 'Front', 'Cut from the front'], ['back', 'Back', 'Cut from the back'], ['left', 'Left', 'Cut from the left side'], ['side', 'Right', 'Cut from the right side']];

let sxEdit = null;

function sxEditOn() { if (!sxEdit) return; const i = $('seclist').querySelector(sxEdit + ' .sn'); if (!i || i === document.activeElement) return; i.readOnly = false; i.tabIndex = 0; i.classList.add('editing'); i.focus(); const n = i.value.length; i.setSelectionRange(0, n); }

let sxLastClk = null;

function wire_sections_panel_8() {
  /* the add-menu cube: hover a name to turn the cube to it; drag the cube to spin it */
  document.addEventListener('pointerover', e => { const b = e.target.closest?.('.sxq-l [data-sxq]'); if (b) sxCubeTurn(b.closest('.sxc3').querySelector('.sxq'), b.dataset.sxq); });
  document.addEventListener('pointerdown', e => {
    const sc = e.target.closest?.('.sxq-sc'); if (!sc || e.button !== 0) return; const q = sc.querySelector('.sxq'), m = /rotateX\((-?[\d.]+)deg\) rotateY\((-?[\d.]+)deg\)/.exec(q.style.transform) || [0, -20, -30];
    sxQDrag = {q, x:e.clientX, y:e.clientY, rx:+m[1], ry:+m[2]}; sxQMoved = false; q.style.transition = 'none';
  });
  addEventListener('pointermove', e => { const g = sxQDrag; if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (Math.hypot(dx, dy) > 4) sxQMoved = true; if (!sxQMoved) return; g.q.style.transform = 'rotateX(' + Math.max(-89, Math.min(89, g.rx - dy * 0.8)) + 'deg) rotateY(' + (g.ry + dx * 0.8) + 'deg)'; });
  addEventListener('pointerup', () => { sxQDrag = null; });
  document.addEventListener('click', e => { if (sxQMoved && e.target.closest?.('.sxq-sc')) { e.stopImmediatePropagation(); e.preventDefault(); sxQMoved = false; } }, true);
  $('seclist').addEventListener('click', e => {   // the list redraws on the first click, so a double-click is two clicks on the same row
    const r0 = e.target.closest('.secrow'); if (!r0 || e.target.closest('input:not(.sn),button,select,label')) return;
    const key = r0.dataset.s ? '.secrow[data-s="' + r0.dataset.s + '"]' : '.secrow[data-box="' + r0.dataset.box + '"]', now = performance.now();
    if (sxLastClk && sxLastClk.k === key && now - sxLastClk.t < 450) { sxLastClk = null; sxEdit = key; setTimeout(sxEditOn, 0); setTimeout(sxEditOn, 60); setTimeout(() => { const i = $('seclist').querySelector(key + ' .sn.editing'); if (i) i.select(); }, 120); } else sxLastClk = {k:key, t:now};
  }, true);
  $('seclist').addEventListener('focusout', e => { if (e.target.classList?.contains('sn')) { e.target.readOnly = true; e.target.classList.remove('editing'); setTimeout(() => { if (!$('seclist').contains(document.activeElement)) sxEdit = null; }, 0); } });
  $('seclist').addEventListener('keydown', e => { if (e.target.classList?.contains('sn') && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.target.blur(); } });
  /* the row's look icon selects the plane or box and looks at it */
  $('seclist').addEventListener('click', e => {
    const b = e.target.closest('[data-sa="look"],[data-bx="look"]'); if (!b) return; const r = b.closest('.secrow');
    if (r.dataset.box) { sxBox = r.dataset.box; } else { sxBox = null; sxAct = +r.dataset.s; }
    sxApply(); $('sxlk').click();
  });
  /* right-click a row, or a plane's handle in the model: re-align it */
  $('seclist').addEventListener('contextmenu', e => {
    const r = e.target.closest('.secrow[data-s]'); if (!r) return; e.preventDefault();
    const s = sections.find(x => x.id === +r.dataset.s); if (s) sxCtx(s, e.clientX, e.clientY);
  });
  addEventListener('contextmenu', e => {
    if (e.target !== cv || !secHandles.length) return; const h = handleAt(e.clientX, e.clientY); if (!h || h.s.box) return;
    e.preventDefault(); e.stopImmediatePropagation(); sxCtx(h.s, e.clientX, e.clientY);
  }, true);
  addEventListener('pointerdown', e => { if (sxCtxEl && !sxCtxEl.contains(e.target)) sxCtxClose(); if (sxRealign && !pickFace) sxRealign = null; }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && sxRealign) { sxRealign = null; } if (e.key === 'Escape' && sxCtxEl) { e.stopImmediatePropagation(); sxCtxClose(); } }, true);
}

/* ---------- right-click menu of a plane: align it to a side, or to a face you pick ---------- */
let sxCtxEl = null, sxRealign = null;

function sxCtxClose() { sxCtxEl?.remove(); sxCtxEl = null; }

function sxAlignTo(s, n) {
  const c = secHandleC(s); n = n.clone().normalize();
  s.n.copy(n); s.d = n.dot(c); s.rot = {x:0, y:0, z:0}; sxBox = null; sxAct = s.id; sxApply(s);
}

function sxCtx(s, x, y) {
  sxCtxClose(); sxBox = null; sxAct = s.id; sxApply(s);
  const m = document.createElement('div'); m.className = 'pctx sxctx';
  m.innerHTML = '<div class="pctxhd"><b>' + esc(s.name) + '</b><span class="mute">Align the plane to a side (it stays through its handle point)</span></div>' +
    sxCube('al') + '<hr>' +
    '<button data-al="face">Align to a face…</button><button data-al="flip">Flip</button><button data-al="look">Look at it</button><button data-al="on">' + (s.on ? 'Turn off' : 'Turn on') + '</button><button data-al="name">Rename</button><hr><button data-al="rm" class="danger">Delete</button>';
  document.body.appendChild(m); sxCtxEl = m;
  const r = m.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(innerWidth - r.width - 4, x)) + 'px'; m.style.top = Math.max(4, Math.min(innerHeight - r.height - 4, y)) + 'px';
  m.addEventListener('click', e => {
    const a = e.target.closest('[data-al]')?.dataset.al; if (!a) return; sxCtxClose();
    if (SEC_KINDS[a]) { sxAlignTo(s, new THREE.Vector3(...SEC_KINDS[a].n).applyQuaternion(FQ)); toast(s.name + ' aligned to ' + SEC_KINDS[a].name); }
    else if (a === 'face') { if (!sceneBox || sceneBox.isEmpty()) return; try { endModes(); } catch {} sxRealign = s; pickFace = true; cv.classList.add('picking'); toast('Click a face: ' + s.name + ' turns to lie on it. Esc cancels.'); }
    else if (a === 'flip') $('sxfl').click();
    else if (a === 'look') $('sxlk').click();
    else if (a === 'on') $('sxon').click();
    else if (a === 'rm') $('sxdel').click();
    else if (a === 'name') { sxEdit = '.secrow[data-s="' + s.id + '"]'; sxEditOn(); }
  });
}

/* one drag for every rotation handle: turn about the handle's axis through the plane's centre */
let sxRotDrag = null;

const planeHit = (R, c, A) => { const den = A.dot(R.direction); if (Math.abs(den) < 1e-6) return null; const t = A.dot(c.clone().sub(R.origin)) / den; return R.origin.clone().addScaledVector(R.direction, t); };

function wire_sections_panel_9() {
  addEventListener('pointerdown', e => {
    if (e.target !== cv || e.button !== 0 || !secHandles.length || secBusy()) return;
    const h = handleAt(e.clientX, e.clientY); if (!h || h.kind !== 'rot') return;
    const s = h.s, A = (h.A || new THREE.Vector3(0, 1, 0)).clone().normalize(), c = (h.c || secCenter(s)).clone(), hit = planeHit(rayAt(e.clientX, e.clientY), c, A);
    if (!hit) return toast('Turn the view a little to drag this handle');
    e.stopImmediatePropagation(); e.preventDefault(); tween = null;
    const e1 = hit.sub(c).normalize(), e2 = A.clone().cross(e1);
    sxRotDrag = {s, A, c, e1, e2, n0:s.n.clone(), id:e.pointerId, k:h.k};
    controls.enabled = false; cv.style.cursor = 'grabbing'; try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  addEventListener('pointermove', e => {
    const g = sxRotDrag; if (!g || e.pointerId !== g.id) return; e.stopImmediatePropagation();
    const hit = planeHit(rayAt(e.clientX, e.clientY), g.c, g.A); if (!hit) return; const v = hit.sub(g.c);
    let a = Math.atan2(v.dot(g.e2), v.dot(g.e1)); if (e.shiftKey) a = Math.round(a / (Math.PI / 36)) * Math.PI / 36;
    const s = g.s; g.a = a; s.n.copy(g.n0).applyAxisAngle(g.A, a).normalize(); s.d = s.n.dot(g.c);
    s.plane.normal.copy(s.n); s.plane.constant = -s.d;
    if (s.helper && !s.box) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; }
    drawSecHandles(); computeAnchors(); redraw();
    const deg = Math.round(a * 1800 / Math.PI) / 10; cv.title = 'Turned ' + deg + '°';
  }, true);
  addEventListener('pointerup', e => {
    const g = sxRotDrag; if (!g || e.pointerId !== g.id) return; sxRotDrag = null;
    if (g.k && g.a) sxAddRot(g.s, g.k, g.a * 180 / Math.PI);
    controls.enabled = true; cv.style.cursor = ''; cv.title = ''; try { cv.releasePointerCapture(e.pointerId); } catch {}
    applyPlanes(); sxUI();
  }, true);
  /* ================= the Section tab of the toolbar: the same options ================= */
  { const chk = (id, l, t) => '<label class="sxtb" title="' + esc(t) + '"><input type="checkbox" data-sxt="' + id + '"> ' + l + '</label>';
    ribGroup('section', tbBtn('sx-optb', '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>', 'Options', 'Planes, handles and cut fill') , 'More');
    const pop = document.createElement('div'); pop.className = 'zpop sxpop'; pop.hidden = true; document.body.appendChild(pop);
    pop.innerHTML = '<h4>Planes</h4>' + chk('secshow', 'Show planes and handles', 'Draw the plane outlines and handles') + chk('sxw-solo', 'Only the selected one cuts', 'Only the selected plane or box cuts the model') + chk('sxw-hsel', 'Handles on the selected one only', 'Handles show on the selected plane only') +
      '<h4>Cut faces</h4><label class="sxtb">Fill <select data-sxt="sxw-cut"><option value="off">Off</option><option value="lines">Lines only</option><option value="solid">Solid</option><option value="hatch">Hatch</option><option value="cross">Crosshatch</option></select></label><label class="sxtb">Spacing <select data-sxt="sxw-sp"><option value="5">Fine</option><option value="8">Medium</option><option value="13">Coarse</option></select></label>';
    $('sx-optb').onclick = e => { e.stopPropagation(); pop.hidden = !pop.hidden; if (!pop.hidden) { sxTbSync(); const r = $('sx-optb').getBoundingClientRect(); pop.style.left = Math.max(6, Math.min(innerWidth - 260, r.left)) + 'px'; pop.style.top = r.bottom + 6 + 'px'; } };
    addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#sx-optb')) pop.hidden = true; }, true);
    setRib(ribTab); }
  document.addEventListener('change', e => {
    const i = e.target.closest?.('[data-sxt]'); if (!i) return; const src = $(i.dataset.sxt); if (!src) return;
    if (i.type === 'checkbox') { src.checked = i.checked; } else src.value = i.value;
    src.dispatchEvent(new Event(src.tagName === 'SELECT' ? 'change' : 'change', {bubbles:true})); src.dispatchEvent(new Event('input', {bubbles:true}));
    setTimeout(sxTbSync, 0);
  });
}

function secRotSet(on) { const f = secRotSet_1; f(on); }

function sxTbSync() { document.querySelectorAll('[data-sxt]').forEach(i => { const src = $(i.dataset.sxt); if (!src) return; if (i.type === 'checkbox') i.checked = src.checked; else i.value = src.value; }); }

function wire_sections_panel_10() {
  sxTbSync();
}

let sxDragSc = null;
