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
    sRot.innerHTML = ['x', 'y', 'z'].map(k => '<div class="trrow"><b style="color:' + AXC2[k] + '">About ' + k.toUpperCase() + '</b><span class="frin"><input data-rot="' + k + '" placeholder="0" inputmode="decimal" title="Degrees, counterclockwise looking down the axis"><i>°</i></span><button data-rotq="' + k + '" data-d="-90" title="Turn −90°">−90</button><button data-rotq="' + k + '" data-d="90" title="Turn +90°">+90</button><button data-rotgo="' + k + '" class="on"' + (n ? '' : ' disabled') + '>Turn</button></div>').join('');
    const sSc = document.createElement('div'); sSc.className = 'trsec'; sSc.dataset.trs = 'sc';
    const scU = store.get('scUni', true);
    sSc.innerHTML = '<label class="chk"><input type="checkbox" data-scuni' + (scU ? ' checked' : '') + '> Same factor on all axes</label>' +
      (scU ? '<div class="trrow"><b>Factor</b><span class="frin"><input data-sc="u" placeholder="1" inputmode="decimal" title="1 = no change, 2 = twice the size, 0.5 = half"><i>×</i></span></div>'
           : ['x', 'y', 'z'].map(k => '<div class="trrow"><b style="color:' + AXC2[k] + '">' + k.toUpperCase() + '</b><span class="frin"><input data-sc="' + k + '" placeholder="1" inputmode="decimal"><i>×</i></span></div>').join('')) +
      '<div class="row"><button data-scgo class="on"' + (n ? '' : ' disabled') + '>Scale ' + n + ' selected</button></div>';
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
    if (t.dataset.rotgo) { const i = $('mvpanel').querySelector('[data-rot="' + t.dataset.rotgo + '"]'), d = trNum(i.value); if (!isFinite(d) || !d) return toast('Type an angle, e.g. 15 or -90'); trRotate(t.dataset.rotgo, d); i.value = ''; return; }
    if (t.dataset.scgo != null) { const q = s => trNum($('mvpanel').querySelector('[data-sc="' + s + '"]')?.value); const u = store.get('scUni', true); const fv = u ? [q('u'), q('u'), q('u')] : [q('x'), q('y'), q('z')].map(v => isFinite(v) ? v : 1); trScale(fv); return; }
  });
  $('mvpanel').addEventListener('change', e => { if (e.target.dataset?.scuni != null) { store.set('scUni', e.target.checked); renderMovePanel(); } });
  $('mvpanel').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; const t = e.target;
    if (t.dataset?.rot) { e.preventDefault(); e.stopPropagation(); $('mvpanel').querySelector('[data-rotgo="' + t.dataset.rot + '"]')?.click(); }
    else if (t.dataset?.sc) { e.preventDefault(); e.stopPropagation(); $('mvpanel').querySelector('[data-scgo]')?.click(); }
  }, true);
}

function trSetTab_0(k) { trTab = k; store.set('trTab', k); const p = $('mvpanel'); p.dataset.trt = k; p.querySelectorAll('[data-trt]').forEach(b => b.classList.toggle('on', b.dataset.trt === k)); }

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
  afterMoves(); toast('Scaled ' + plural(keys.length, 'item') + ' ×' + (fv[0] === fv[1] && fv[1] === fv[2] ? fv[0] : fv.join(' × ')));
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
    setRib(ribTab); axUI();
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
function trSetTab(k) { const f = trSetTab_0; f(k); gzHov = null; gzBuild(); gzBoxUI(); redraw(); }

function wire_move_transform_panel_3() {
  { const f = renderMovePanel; renderMovePanel = function (...a) {
    const r = f(...a); const p = $('mvpanel'); if (!p || p.hidden) return r;
    try { trUniLayout(p); } catch (e) { console.warn('transform layout', e); }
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
