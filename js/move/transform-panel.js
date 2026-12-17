'use strict';
/* move/transform-panel.js: Transform window: Move, Rotate, Scale tabs */

/* ================= Transform: Move, Rotate and Scale tabs ================= */
let trTab;

function wire_move_transform_panel() {
  trTab = store.get('trTab', 'move');
  { const f = renderMovePanel; renderMovePanel = function (...a) {
    const ae = document.activeElement, keepId = ae && $('mvpanel').contains(ae) ? (ae.id || ae.dataset.rot || ae.dataset.sc) : null;
    const r = f(...a); const p = $('mvpanel'); if (p.hidden) return r;
    const t = p.querySelector(':scope > b'); if (t) t.textContent = 'Transform';
    const spans = p.querySelectorAll(':scope > span.mute'); if (spans[0]) spans[0].textContent = 'Only this viewer changes until Claude applies it.'; for (let i = 1; i < spans.length; i++) spans[i].remove();
    const sysRow = p.querySelector('[data-mvo="sys"]')?.closest('.mvopts');
    if (sysRow) { const L = {file:'Global', proj:'Project', local:'Each item'}; sysRow.querySelectorAll('[data-mvo="sys"]').forEach(b => { b.textContent = L[b.dataset.v] || b.textContent; }); const ax = sysRow.querySelector('[data-axes]'); if (ax) ax.textContent = 'Project axes…'; }
    const raxRow = p.querySelector('[data-mvo="rax"]')?.closest('.mvopts'), pivSeg = p.querySelector('[data-mvo="piv"]')?.closest('.seg2');
    const grid = p.querySelector(':scope > .frgrid'), nudge = p.querySelector('.nudge'), col = p.querySelector('.mvcol'), btns = p.querySelector(':scope > .row');
    const mvr = $('mvr')?.closest('label'); if (mvr) mvr.hidden = true;
    const go = $('mvgo'), n = gzKeys().length;
    const tabs = document.createElement('div'); tabs.className = 'seg2 trtabs'; tabs.innerHTML = [['move', 'Move'], ['rot', 'Rotate'], ['sc', 'Scale']].map(([k, l]) => '<button data-trt="' + k + '"' + (trTab === k ? ' class="on"' : '') + '>' + l + '</button>').join('');
    const sMove = document.createElement('div'); sMove.className = 'trsec'; sMove.dataset.trs = 'move';
    if (grid) { grid.querySelectorAll('input').forEach(i => i.title = 'Plain numbers are in ' + unitHint() + '; you can also type 450 mm, 1.2 m, 6" or 2\'-3 1/2"'); sMove.append(grid); }
    if (nudge) { nudge.querySelectorAll('.mute').forEach((s, i) => { if (i) { s.title = s.textContent; s.textContent = '⇧×10 · PgUp/PgDn Z'; } else s.textContent = 'Arrow keys nudge'; }); sMove.append(nudge); }
    if (go) { const rw = document.createElement('div'); rw.className = 'row'; rw.append(go); sMove.append(rw); }
    const sRot = document.createElement('div'); sRot.className = 'trsec'; sRot.dataset.trs = 'rot';
    sRot.innerHTML = ['x', 'y', 'z'].map(k => '<div class="trrow"><b style="color:' + AXC2[k] + '">About ' + k.toUpperCase() + '</b><span class="frin"><input data-rot="' + k + '" placeholder="0" inputmode="decimal" title="Total turn about ' + k.toUpperCase() + ' in degrees (counterclockwise looking down the axis). Type a new value and press Enter."><i>°</i></span><button data-rotq="' + k + '" data-d="-90" title="Turn −90° more">−90</button><button data-rotq="' + k + '" data-d="90" title="Turn +90° more">+90</button></div>').join('') +
      '<div class="row"><button data-trgo="rot" class="on"' + (n ? '' : ' disabled') + '>Apply</button></div>';
    const sSc = document.createElement('div'); sSc.className = 'trsec'; sSc.dataset.trs = 'sc';
    const scU = store.get('scUni', true);
    sSc.innerHTML = '<label class="chk"><input type="checkbox" data-scuni' + (scU ? ' checked' : '') + '> Same factor on all axes</label>' +
      (scU ? '<div class="trrow"><b>Factor</b><span class="frin"><input data-sc="u" placeholder="1" inputmode="decimal" title="1 = no change, 2 = twice the size, 0.5 = half"><i>×</i></span></div>'
           : ['x', 'y', 'z'].map(k => '<div class="trrow"><b style="color:' + AXC2[k] + '">' + k.toUpperCase() + '</b><span class="frin"><input data-sc="' + k + '" placeholder="1" inputmode="decimal"><i>×</i></span></div>').join('')) +
      '<div class="row"><button data-scgo class="on"' + (n ? '' : ' disabled') + '>Apply</button></div>';
    const piv = document.createElement('div'); piv.className = 'mvopts trpiv'; piv.innerHTML = '<span class="mute">Pivot</span>'; if (pivSeg) piv.append(pivSeg);
    if (pivSeg) { const L = {sel:'Selection centre', each:'Each item’s centre'}; pivSeg.querySelectorAll('[data-mvo="piv"]').forEach(b => b.textContent = L[b.dataset.v] || b.textContent); }
    raxRow?.remove();
    (sysRow || p.firstChild).after(tabs); tabs.after(sMove, sRot, sSc, piv);
    if (col) btns ? btns.before(col) : p.append(col);
    if (btns) btns.classList.add('trfoot');
    p.dataset.trt = trTab;
    if (keepId) { const el = $(keepId) || p.querySelector('[data-rot="' + keepId + '"],[data-sc="' + keepId + '"]'); el?.focus(); }
    return r;
  }; }
  $('mvpanel').addEventListener('click', e => {
    const t = e.target.closest('button,input'); if (!t) return;
    if (t.dataset.trt) { trSetTab(t.dataset.trt); fwFitOf($('mvpanel')); return; }
    if (t.dataset.rotq) return trRotate(t.dataset.rotq, +t.dataset.d);
    if (t.dataset.trgo) return trApply(t.dataset.trgo);
    if (t.dataset.scgo != null) return trApply('sc');
  });
  $('mvpanel').addEventListener('change', e => { if (e.target.dataset?.scuni != null) { store.set('scUni', e.target.checked); renderMovePanel(); } });
  $('mvpanel').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; const t = e.target;
    const tab = t.dataset?.rot ? 'rot' : t.dataset?.sc ? 'sc' : /^mv[xyz]$/.test(t.id) ? 'move' : ''; if (!tab) return;
    e.preventDefault(); e.stopPropagation(); trApply(tab);
  }, true);
}

function trKeys() { const k = gzKeys(); if (!k.length) toast('Select the items first'); return k; }

function trRotate(ax, deg) {
  const keys = trKeys(); if (!keys.length || !deg) return;
  if (!gz) gzRefresh(); if (!gz) return toast('Open Transform with items selected first'); const was = gz.keys; gz.keys = keys;
  gzRotate(deg, ax, gzPivots(keys)); if (gz && was) gz.keys = was;
  toast('Turned ' + (+deg.toFixed(3)) + '° about ' + ax.toUpperCase());
}

function trScale(fv) {
  const keys = trKeys(); if (!keys.length) return;
  if (fv.some(v => !isFinite(v) || v <= 0)) return toast('Use factors above 0, for example 1.5 or 0.5');
  if (fv.every(v => Math.abs(v - 1) < 1e-9)) return toast('A factor of 1 changes nothing');
  const P = gzPivots(keys), about = mvOpt.piv === 'each' ? 'its own centre' : 'the centre of the selection';
  for (const k of keys) {
    const m = meshByKey.get(k); if (!m) continue; const A = itemAxes(k), ax = ['x', 'y', 'z'].map(a => A[a].clone().normalize());
    const B = new THREE.Matrix4().makeBasis(ax[0], ax[1], ax[2]), M = B.clone().multiply(new THREE.Matrix4().makeScale(fv[0], fv[1], fv[2])).multiply(B.clone().invert());
    const pv = P.get(k), D = new THREE.Matrix4().makeTranslation(pv.x, pv.y, pv.z).multiply(M).multiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z));
    let mv = moves.get(k); if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
    mv.W.premultiply(D); mv.edges = null;
    (mv.sc ||= []).push({f:fv.map(v => +v.toFixed(6)), axes:ax.map(v => [+v.x.toFixed(6), +(-v.z).toFixed(6), +v.y.toFixed(6)]), about});
    setMeshMatrix(m, mv.W);
  }
  trNote('Scaled ' + plural(keys.length, 'item') + ' ×' + fv.map(v => +v.toFixed(3)).join(' / ×')); afterMoves(); toast('Scaled ' + plural(keys.length, 'item') + ' ×' + (fv[0] === fv[1] && fv[1] === fv[2] ? fv[0] : fv.join(' × ')));
}

const trNum = v => { v = String(v || '').replace(',', '.').replace('−', '-').replace(/[°×x]/g, '').trim(); return v === '' ? NaN : +v; };

function wire_move_transform_panel_2() {
  /* the Items tab of the toolbar: transform tools in one place */
  if (!RIB.some(r => r[0] === 'items')) RIB.splice(RIB.findIndex(r => r[0] === 'all'), 0, ['items', 'Items']);
  { const I = {move:'<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>', rot:'<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>', sc:'<rect x="3" y="11" width="10" height="10" rx="1"/><path d="M14 3h7v7M21 3l-9 9"/>', rs:'<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>'};
    ribGroup('items', tbBtn('it-move', I.move, 'Move', 'Move the selected items on screen') + tbBtn('it-rot', I.rot, 'Rotate', 'Turn the selected items about X, Y or Z') + tbBtn('it-sc', I.sc, 'Scale', 'Scale the selected items, the same on all axes or per axis'), 'Transform');
    ribGroup('items', tbBtn('it-rsel', I.rs, 'Reset selected', 'Put the selected items back where the file has them') + tbBtn('it-rall', I.rs, 'Reset all', 'Undo every on-screen change'), 'Reset');
    ribGroup('items', '<div class="axsel1">' + axSeg('items') + '</div>' + tbBtn('it-axes', '<path d="M4 20V4M4 20h16M4 20l11-11"/>', 'Project axes', 'Turn the project axes or place a project origin'), 'Axes');
    const mvb = $('mv'); if (mvb && mvb.closest('[data-rib="review"]')) mvb.style.display = 'none';
    setRib(ribTab, true); axUI();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#it-move,#it-rot,#it-sc,#it-rsel,#it-rall,#it-axes'); if (!b) return;
    if (b.id === 'it-move') trOpen('move'); else if (b.id === 'it-rot') trOpen('rot'); else if (b.id === 'it-sc') trOpen('sc');
    else if (b.id === 'it-axes') { if ($('frpanel').hidden) $('frbtn').click(); }
    else if (b.id === 'it-rsel') { const k = [...sel].filter(q => moves.has(q)); if (!k.length) return toast('None of the selected items were moved'); resetMoves(k); afterMoves(); toast('Reset ' + plural(k.length, 'item')); }
    else if (b.id === 'it-rall') { if (!moves.size) return toast('Nothing was moved'); resetMoves([...moves.keys()]); afterMoves(); toast('Every on-screen change undone'); }
  });
}

function trOpen(tab) { trSetTab(tab); const p = $('mvpanel'); if (p.hidden) { p.hidden = false; $('frpanel').hidden = true; } renderMovePanel(); if (!gzKeys().length) toast('Select the items to ' + {move:'move', rot:'rotate', sc:'scale'}[tab]); }

/* switching the tab redraws the handles */
function trSetTab(k) {
  trTab = k; store.set('trTab', k); const p = $('mvpanel'); p.dataset.trt = k; p.querySelectorAll('[data-trt]').forEach(b => b.classList.toggle('on', b.dataset.trt === k));
  gzHov = null; gzBuild(); gzBoxUI(); redraw();
}

function wire_move_transform_panel_3() {
  { const f = renderMovePanel; renderMovePanel = function (...a) {
    /* keep a value the user is typing (and the caret) through a redraw; an untouched box shows the live total */
    const p0 = $('mvpanel'), ae = document.activeElement, keep = p0 && ae && p0.contains(ae) && ae.dataset?.trv && ae.value !== (ae.dataset.cur || '') ? {k:ae.dataset.trv, v:ae.value, s:ae.selectionStart} : null;
    const r = f(...a); const p = $('mvpanel'); if (!p || p.hidden) return r;
    try { trUniLayout(p); } catch (e) { console.warn('transform layout', e); }
    try { trFill(p, keep, ae && ae.dataset?.trv); } catch (e) { console.warn('transform values', e); }
    try { trExtras(p); } catch (e) { console.warn('transform extras', e); }
    try { trPresetsUI(p); } catch (e) { console.warn('transform presets', e); }
    return r;
  }; }
  mvp = $('mvpanel');
}

function trUniLayout(p) {
  /* Move rows */
  const grid = p.querySelector('[data-trs="move"] .frgrid');
  if (grid && !grid.dataset.uni) {
    grid.dataset.uni = '1'; grid.classList.add('trrows');
    for (const a of ['x', 'y', 'z']) {
      const inp = $('mv' + a); if (!inp) continue; const lab = inp.closest('label');
      const row = document.createElement('div'); row.className = 'trrow';
      row.innerHTML = '<b style="color:' + AXC2[a] + '">Along ' + a.toUpperCase() + '</b><span class="frin"></span><button data-mvq="' + a + '" data-d="-1" title="Move back one nudge step along ' + a.toUpperCase() + '">−</button><button data-mvq="' + a + '" data-d="1" title="Move one nudge step along ' + a.toUpperCase() + '">+</button>';
      row.querySelector('.frin').append(inp); inp.placeholder = '0';
      if (lab) lab.replaceWith(row); else grid.append(row);
    }
    grid.querySelectorAll(':scope > label').forEach(l => { if (!l.querySelector('input')) l.remove(); });
  }
  /* Scale rows: always X Y Z; a hidden "u" input keeps the old one-factor path working */
  const sSc = p.querySelector('[data-trs="sc"]');
  if (sSc && !sSc.dataset.uni) {
    sSc.dataset.uni = '1'; const uni = store.get('scUni', true), old = sSc.querySelector('[data-sc="u"]')?.closest('.trrow');
    if (old) {
      const rows = ['x', 'y', 'z'].map(k => '<div class="trrow"><b style="color:' + AXC2[k] + '">Along ' + k.toUpperCase() + '</b><span class="frin"><input data-sc="' + k + '" placeholder="1" inputmode="decimal" title="1 = no change, 2 = twice the size, 0.5 = half"><i>×</i></span></div>').join('');
      old.insertAdjacentHTML('afterend', rows + '<input type="hidden" data-sc="u">'); old.remove();
    }
    sSc.classList.toggle('trlinked', uni);
  }
  /* Reset group, away from Close */
  const foot = p.querySelector('.trfoot') || p.querySelector(':scope > .row:last-of-type'), rs = $('mvrs'), ra = $('mvra');
  if (rs && ra && !p.querySelector('.trreset')) {
    const g = document.createElement('div'); g.className = 'mvopts trreset'; g.innerHTML = '<span class="mute">Reset</span>';
    rs.textContent = 'Selected'; rs.title = 'Put the selected items back where the file has them'; ra.textContent = 'All'; ra.title = 'Undo every on-screen change (Ctrl+Z brings it back)';
    g.append(rs, ra); (foot || p.lastChild).before(g);
  }
}

let mvp;

function wire_move_transform_panel_4() {
  mvp.addEventListener('input', e => {
    const t = e.target; if (!t.dataset?.sc || t.dataset.sc === 'u') return;
    const sSc = t.closest('[data-trs="sc"]'); if (!sSc) return;
    if (store.get('scUni', true)) sSc.querySelectorAll('input[data-sc]').forEach(i => { if (i !== t) i.value = t.value; });
  });
}

/* ================= the tabs show the current totals per axis (moved / turned / scaled since the file), in the axes chosen above.
   They follow the 3D handles live, and are worked out again when the axes change. Typing a new value and pressing Enter (or Apply)
   sets that total; −/+ and −90/+90 still add a step. ================= */
const TR_MAX = 300;   // items read for the shown totals (all selected items are still transformed)

function trBasis(k) { const A = itemAxes(k); return new THREE.Matrix4().makeBasis(A.x.clone().normalize(), A.y.clone().normalize(), A.z.clone().normalize()); }

/* one item's total change, seen in its reference axes: t = centre shift, r = turns (XYZ order, degrees), s = factors */
function trState(k) {
  const m = meshByKey.get(k), mv = moves.get(k), B = trBasis(k), Bi = B.clone().invert(), W = mv ? mv.W : new THREE.Matrix4();
  const c0 = mv?.c0 ? mv.c0.clone() : (m?.userData.wb ? m.userData.wb.getCenter(new THREE.Vector3()) : new THREE.Vector3());
  const d = c0.clone().applyMatrix4(W).sub(c0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(Bi));
  const e = new THREE.Matrix3().setFromMatrix4(Bi.clone().multiply(W).multiply(B)).elements;   // column-major
  const s = [0, 1, 2].map(i => Math.hypot(e[i], e[i + 3], e[i + 6]) || 1);
  const R = new THREE.Matrix4().set(e[0] / s[0], e[3] / s[0], e[6] / s[0], 0, e[1] / s[1], e[4] / s[1], e[7] / s[1], 0, e[2] / s[2], e[5] / s[2], e[8] / s[2], 0, 0, 0, 0, 1);
  const eu = new THREE.Euler().setFromRotationMatrix(R, 'XYZ'), deg = v => { v = normDeg(v * 180 / Math.PI); return Math.abs(v) < 1e-7 ? 0 : v; };
  return {B, R, t:[d.x, d.y, d.z], r:[deg(eu.x), deg(eu.y), deg(eu.z)], s};
}

const trFmt = {move:v => Math.abs(v) < 1e-7 ? fmtLen(0) : fmtLen(v, true), rot:v => String(+v.toFixed(3)), sc:v => String(+v.toFixed(4))};

function trFill(p, keep, focusK) {
  const busy = gzDrag || (typeof sxDragSc !== 'undefined' && sxDragSc), keys = gzKeys().slice(0, busy ? 40 : TR_MAX), S = keys.map(trState);
  const same = (pick, tol) => { if (!S.length) return null; const v0 = pick(S[0]); return S.every(x => Math.abs(pick(x) - v0) <= tol) ? v0 : NaN; };
  const box = {move:a => $('mv' + a), rot:a => p.querySelector('[data-trs="rot"] input[data-rot="' + a + '"]'), sc:a => p.querySelector('[data-trs="sc"] input[data-sc="' + a + '"]')};
  const tol = {move:1e-6, rot:1e-4, sc:1e-6}, field = {move:'t', rot:'r', sc:'s'}, none = {move:'0', rot:'0', sc:'1'};
  for (const tab of ['move', 'rot', 'sc']) ['x', 'y', 'z'].forEach((a, i) => {
    const inp = box[tab](a); if (!inp) return;
    const v = same(x => x[field[tab]][i], tol[tab]), txt = v == null || isNaN(v) ? '' : trFmt[tab](v);
    inp.dataset.trv = tab + a; inp.dataset.cur = txt; inp.value = txt; inp.placeholder = v != null && isNaN(v) ? 'varies' : none[tab];
    if (tab === 'move') inp.title = 'Total move along ' + a.toUpperCase() + ' since the file. Type a new value (' + unitHint() + ', or 450 mm, 2\'-3") and press Enter.';
    if (tab === 'sc') inp.title = 'Total scale along ' + a.toUpperCase() + ' (1 = as in the file). Type a new factor and press Enter.';
  });
  const go = $('mvgo'); if (go) go.textContent = 'Apply';
  if (keep) { const i = p.querySelector('[data-trv="' + keep.k + '"]'); if (i) { i.value = keep.v; i.focus(); try { i.setSelectionRange(keep.s, keep.s); } catch {} } }
  else if (focusK) p.querySelector('[data-trv="' + focusK + '"]')?.focus();
}

/* move each item by a world matrix about nothing (D already holds the pivot) */
function trPre(k, D) {
  const m = meshByKey.get(k); if (!m) return null;
  let mv = moves.get(k); if (!mv) { mv = {W:new THREE.Matrix4(), rot:0, c0:m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.parent.matrixWorld)}; moves.set(k, mv); }
  mv.W.premultiply(D); mv.edges = null; setMeshMatrix(m, mv.W); return mv;
}

const trAbout = (piv, M) => new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(M).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));

/* set the typed totals of one tab on every selected item */
function trApply(tab, given) {
  const p = $('mvpanel'), keys = trKeys(); if (!keys.length) return;
  const box = a => tab === 'move' ? $('mv' + a) : p.querySelector('[data-trs="' + tab + '"] input[data-' + (tab === 'rot' ? 'rot' : 'sc') + '="' + a + '"]');
  const parse = {move:parseLen, rot:trNum, sc:trNum}[tab], want = [null, null, null];
  if (given) given.forEach((v, i) => { want[i] = v; });
  else for (const [i, a] of ['x', 'y', 'z'].entries()) {
    const inp = box(a); if (!inp) continue; const v = inp.value.trim(); if (!v || v === (inp.dataset.cur || '')) continue;
    const n = parse(v); if (!isFinite(n)) return toast('Could not read “' + v + '”' + (tab === 'move' ? '; try 450 mm or 2\'-3"' : ''));
    if (tab === 'sc' && n <= 0) return toast('Use factors above 0, for example 1.5 or 0.5');
    want[i] = n;
  }
  if (want.every(v => v == null)) return toast('Type a new value first');
  const P = gzPivots(keys), about = mvOpt.piv === 'each' ? 'its own centre' : 'the centre of the selection', upW = new THREE.Vector3(0, 1, 0);
  for (const k of keys) {
    const st = trState(k), B = st.B, Bi = B.clone().invert();
    if (tab === 'move') {
      const dl = new THREE.Vector3(...want.map((v, i) => v == null ? 0 : v - st.t[i])); if (dl.lengthSq() < 1e-16) continue;
      const dw = dl.applyMatrix3(new THREE.Matrix3().setFromMatrix4(B)); trPre(k, new THREE.Matrix4().makeTranslation(dw.x, dw.y, dw.z));
    } else if (tab === 'rot') {
      const r = st.r.map((v, i) => (want[i] == null ? v : want[i]) * Math.PI / 180);
      const Q = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ')).multiply(st.R.clone().invert());
      const Dw = B.clone().multiply(Q).multiply(Bi), q = new THREE.Quaternion().setFromRotationMatrix(Dw); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      const ang = 2 * Math.acos(Math.min(1, q.w)), sn = Math.sin(ang / 2); if (ang < 1e-9 || sn < 1e-12) continue;
      const axis = new THREE.Vector3(q.x / sn, q.y / sn, q.z / sn).normalize(), deg = ang * 180 / Math.PI;
      const mv = trPre(k, trAbout(P.get(k), new THREE.Matrix4().makeRotationAxis(axis, ang))); if (!mv) continue;
      const up = axis.dot(upW); if (Math.abs(up) > 0.9999) mv.rot += deg * Math.sign(up); else (mv.rots ||= []).push({axis:[+axis.x.toFixed(6), +(-axis.z).toFixed(6), +axis.y.toFixed(6)], deg:+deg.toFixed(6), about});
    } else {
      const f = want.map((v, i) => v == null ? 1 : v / st.s[i]); if (f.every(v => Math.abs(v - 1) < 1e-9)) continue;
      const mv = trPre(k, trAbout(P.get(k), B.clone().multiply(new THREE.Matrix4().makeScale(f[0], f[1], f[2])).multiply(Bi))); if (!mv) continue;
      const ax = [0, 4, 8].map(j => { const e = B.elements; return [+e[j].toFixed(6), +(-e[j + 2]).toFixed(6), +e[j + 1].toFixed(6)]; });
      (mv.sc ||= []).push({f:f.map(v => +v.toFixed(6)), axes:ax, about});
    }
  }
  trNote('Set ' + {move:'move', rot:'turn', sc:'scale'}[tab] + ' totals on ' + plural(keys.length, 'item')); afterMoves(); toast({move:'Moved', rot:'Turned', sc:'Scaled'}[tab] + ' ' + plural(keys.length, 'item') + ' to the typed totals');
}

/* ================= named undo steps for transforms ("Moved 3 items 500 mm X"). The moves themselves are in the undo
   snapshot; pushUndo only names the step. A drag is held as one step: the timed snapshot waits until the drag ends. ================= */
let trUL = null, trHeld = false;
const trNote = l => { trUL = l; };
function trHold(on) { if (on) { if (!UND.busy) { UND.busy = true; trHeld = true; } } else if (trHeld) { UND.busy = false; trHeld = false; } }
function trFlush(label) {
  const l = label || trUL; trUL = null; if (!l || gzDrag || (typeof sxDragSc !== 'undefined' && sxDragSc)) return;
  try { if (!UND.busy && undoTake()[1] !== UND.lastS) pushUndo(l, () => {}, () => {}); } catch (e) { console.warn('transform undo', e); }
}
const trAmt = (vals) => vals.filter(([, v]) => Math.abs(v) > 1e-9).map(([a, v]) => fmtLen(v, true) + ' ' + a).join(', ');

/* ================= ghost of the original position, and re-run clash after a move ================= */
const trGhostG = new THREE.Group(), trGhostMat = new THREE.MeshBasicMaterial({color:0x94a3b8, transparent:true, opacity:0.22, depthWrite:false});
let trGhostSig = '';
const TR_GHOST_MAX = 400;

/* grey see-through copies where the moved items were in the file; rebuilt only when the set of moved items changes */
function trGhostUpd() {
  if (!trGhostG.parent) { trGhostG.renderOrder = 5; scene.add(trGhostG); }
  const on = store.get('trGhost', true) && !$('mvpanel').hidden && !walk, keys = on ? [...moves.keys()].filter(k => meshByKey.get(k)?.visible).slice(0, TR_GHOST_MAX) : [];
  const sig = keys.join(','); if (sig === trGhostSig) return; trGhostSig = sig;
  trGhostG.clear(); trGhostMat.clippingPlanes = typeof activePlanes !== 'undefined' && activePlanes.length ? activePlanes : null;
  for (const k of keys) { const m = meshByKey.get(k), g = new THREE.Mesh(m.geometry, trGhostMat); g.matrixAutoUpdate = false; g.matrix.copy(m.parent.matrixWorld); g.matrixWorld.copy(g.matrix); g.matrixWorldAutoUpdate = false; g.raycast = () => {}; trGhostG.add(g); }
  redraw();
}

function trExtras(p) {
  if (!p.querySelector('[data-trghost]')) {
    const col = p.querySelector('.mvcol'), h = '<label class="chk mvcol"><input type="checkbox" data-trghost' + (store.get('trGhost', true) ? ' checked' : '') + '> Show original position (grey ghost)</label>';
    col ? col.insertAdjacentHTML('afterend', h) : p.querySelector('.trreset')?.insertAdjacentHTML('beforebegin', h);
  }
  p.querySelector('.trclash')?.remove();
  let tests = []; try { tests = typeof ckTests === 'function' ? ckTests() : []; } catch {}
  if (moves.size && tests.length) {
    const opts = tests.map(t => '<option value="' + esc(t.id) + '"' + (CK.test === t.id ? ' selected' : '') + '>' + esc(t.name || t.id) + '</option>').join('');
    p.querySelector('.trreset')?.insertAdjacentHTML('afterend', '<div class="mvopts trclash"><span class="mute">Clash</span><select data-trck style="max-width:180px">' + opts + '</select><button data-trckgo title="Run this clash test again with the items where they are now">Re-run clash</button></div>');
  }
  trGhostUpd();
}

function wire_move_transform_panel_5() {
  mvp.addEventListener('change', e => { if (e.target.dataset?.trghost == null) return; store.set('trGhost', e.target.checked); trGhostSig = '-'; trGhostUpd(); });
  mvp.addEventListener('click', async e => {
    if (!e.target.closest('[data-trckgo]')) return;
    const id = mvp.querySelector('[data-trck]')?.value; if (!id) return;
    if (typeof clashJob !== 'undefined' && clashJob) return toast('A clash test is already running');
    try { tab('more:clash'); ckPick(id); await runClash(); } catch (err) { toast('Could not run the clash test: ' + err.message); }
  });
  try { new MutationObserver(() => trGhostUpd()).observe(mvp, {attributes:true, attributeFilter:['hidden']}); } catch {}
}

/* ================= transform presets: the totals of one item (move, turn, scale in the chosen axes), applied to other selections
   as one undo step. Kept in this browser (store 'trPresets'). And the change report as a table (CSV from the table window). ================= */
const trPresets = () => { const a = store.get('trPresets', []); return Array.isArray(a) ? a : []; };

function trPresetsUI(p) {
  p.querySelector('.trpre')?.remove();
  const list = trPresets(), n = gzKeys().length, sysL = {file:'Global', proj:'Project', local:'Each item'};
  const h = '<div class="mvopts trpre"><span class="mute">Presets</span>' +
    (list.length ? '<select data-trpsel style="max-width:170px">' + list.map((x, i) => '<option value="' + i + '">' + esc(x.name) + ' · ' + (sysL[x.sys] || '') + '</option>').join('') + '</select><button data-trpgo' + (n ? '' : ' disabled') + ' title="Give the selected items these move, turn and scale totals">Apply</button><button data-trpdel title="Delete this preset">✕</button>' : '') +
    '<input data-trpname placeholder="New preset name" style="width:130px;flex:none"><button data-trpsave' + (n ? '' : ' disabled') + ' title="Save the totals of the first selected item, in the axes chosen above">Save</button></div>' +
    (moves.size ? '<div class="row trrep"><button data-trtable title="All transformed items in a table you can sort and export as CSV">Report table / CSV</button></div>' : '');
  (p.querySelector('.trclash') || p.querySelector('.trreset'))?.insertAdjacentHTML('afterend', h);
}

function trPresetApply(x) {
  const keys = trKeys(); if (!keys.length) return;
  if (x.sys && x.sys !== mvOpt.sys) { mvOpt.sys = x.sys; store.set('mvOpt', mvOpt); }
  trHold(true);
  try { trApply('rot', x.r); trApply('sc', x.s); trApply('move', x.t); }
  finally { trHold(false); }
  trFlush('Preset “' + x.name + '” on ' + plural(keys.length, 'item')); renderMovePanel();
  toast('Preset “' + x.name + '” applied to ' + plural(keys.length, 'item'));
}

function trReportTable() {
  const list = [...moves.keys()].map(moveReport).filter(Boolean); if (!list.length) return toast('Nothing was transformed');
  const head = ['Name', 'Class', 'GUID', 'Model', 'ΔX (mm)', 'ΔY (mm)', 'ΔZ (mm)', 'Turn about Z (°)', 'Other turns', 'Scale'];
  const rows = list.map(r => [r.name, r.cls, r.guid, r.L?.doc?.name || '', r.dX, r.dY, r.dZ, r.rotZ,
    (r.rots || []).map(x => (+x.deg.toFixed(3)) + '° about (' + x.axis.join(', ') + ')').join('; '),
    (r.sc || []).map(s => '×' + s.f.join(' / ×')).join('; ')]);
  tableAoa('transforms', 'Transformed items (' + list.length + ')', [head, ...rows], 'Transforms');
}

function wire_move_transform_panel_6() {
  mvp.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.trtable != null) return trReportTable();
    if (t.dataset.trpsave != null) {
      const k = gzKeys()[0]; if (!k) return toast('Select an item first');
      const name = (mvp.querySelector('[data-trpname]')?.value || '').trim() || 'Preset ' + (trPresets().length + 1), st = trState(k), r6 = v => +(+v).toFixed(6);
      const list = trPresets().filter(x => x.name !== name); list.push({name, sys:mvOpt.sys, t:st.t.map(r6), r:st.r.map(r6), s:st.s.map(r6)}); store.set('trPresets', list);
      toast('Preset “' + name + '” saved'); return renderMovePanel();
    }
    const i = +(mvp.querySelector('[data-trpsel]')?.value ?? -1), x = trPresets()[i];
    if (t.dataset.trpgo != null && x) return trPresetApply(x);
    if (t.dataset.trpdel != null && x) { store.set('trPresets', trPresets().filter((_, j) => j !== i)); toast('Preset “' + x.name + '” deleted'); return renderMovePanel(); }
  });
  mvp.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.trpname != null) { e.preventDefault(); e.stopPropagation(); mvp.querySelector('[data-trpsave]')?.click(); } }, true);
}
