'use strict';
/* ui/panels.js: floating panels, side panel position, status bar */

let pRefresh = pRefresh_0;

let fwEl = fwEl_0;

let pPlace = pPlace_0;

let pStrip = pStrip_0;

let pApply = pApply_0;

let pSet = pSet_0;

let pFront = pFront_0;

let renderPnl = renderPnl_0;

let sfApply = sfApply_0;

let ptApply = ptApply_0;

function wire_ui_panels() {
  for (const [g, ps] of Object.entries(TOOLG)) for (const [k, l] of ps) TOOLOF[k] = [g, l];
}

function wire_ui_panels_2() {
  RIB.splice(0, RIB.length, ['home', 'Home'], ['view', 'View'], ['section', 'Section'], ['measure', 'Measure'], ['search', 'Search'], ['review', 'Review'], ['analyse', 'Analyse'], ['all', 'All tools']);
}

function wire_ui_panels_3() {
  for (const [g, ps] of Object.entries(TOOLG)) {
    const d = document.createElement('div'); d.className = 'tgp'; d.dataset.rib = g;
    d.innerHTML = '<div class="tbs rbrow">' + ps.map(([k, l]) => '<button class="rbb" data-tool="' + k + '">' + l + '</button>').join('') + '</div><small>' + (g === 'search' ? 'Search' : g === 'review' ? 'Comments and clashes' : 'Analyse') + '</small>';
    toolsEl.appendChild(d);
  }
}

function wire_ui_panels_4() {
  cmpPanel.className = 'svpanel cmppanel';
  cmpPanel.id = 'cmppanel';
  cmpPanel.hidden = true;
  $('svpanel').after(cmpPanel);
}

function wire_ui_panels_5() {
  RIB.splice(RIB.findIndex(x => x[0] === 'search'), 0, ['compare', 'Compare']);
  { const d = document.createElement('div'); d.className = 'tgp'; d.dataset.rib = 'compare'; d.innerHTML = '<div class="tbs rbrow"><button class="rbb" data-tool="cmp">Compare versions…</button></div><small>Compare</small>'; toolsEl.insertBefore(d, toolsEl.querySelector('.tgp[data-rib="search"]')); }
}

function wire_ui_panels_6() {
  /* drag a viewpoint onto a folder, or onto "Not in a folder" */
  pvOn('dragstart', e => { const r = e.target.closest?.('[data-v][draggable]'); if (!r || e.currentTarget.id !== 'p-vp') return; e.dataTransfer.setData('text/x-vp', r.dataset.v); e.dataTransfer.effectAllowed = 'move'; });
  pvOn('dragover', e => { const z = e.target.closest?.('[data-vf],[data-vtop]'); if (!z || e.currentTarget.id !== 'p-vp') return; e.preventDefault(); e.currentTarget.querySelectorAll('.drop').forEach(x => x !== z && x.classList.remove('drop')); z.classList.add('drop'); });
  pvOn('dragleave', e => { const z = e.target.closest?.('[data-vf],[data-vtop]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop'); });
}

function wire_ui_panels_7() {
  /* the Options popover closes when you click elsewhere */
  document.addEventListener('click', e => { const d = document.querySelector('.hdopts[open]'); if (d && !d.contains(e.target)) d.open = false; });
}

function wire_ui_panels_8() {
  /* mouse wheel over the toolbar scrolls it sideways, so every tool is reachable without a trackpad */
  document.querySelectorAll('.bar .tools, .bar .ribtabs').forEach(el => el.addEventListener('wheel', e => {
    if (el.scrollWidth <= el.clientWidth + 1 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault(); el.scrollLeft += e.deltaY;
  }, {passive: false}));
  pLay = store.get('panels', {});
  fwZ = 20;
  for (const p of PANELS) for (const id of p.els) { const el = $(id); if (el) pHome.set(id, {parent: el.parentElement, next: el.nextElementSibling}); }
}

/* ---------- panels: float any side tab or Properties as a window over the 3D view, dock it back, or hide it ---------- */
const PANELS = [
  {k: 'library', t: 'Library', g: 'g-projects', tab: 'models', els: ['p-models']},
  {k: 'models', t: 'Models', g: 'g-view', tab: 'view', els: ['p-view']},
  {k: 'viewpoints', t: 'Viewpoints', g: 'g-vp', tab: 'viewpoints', els: ['p-vp']},
  {k: 'tree', t: 'Tree', g: 'g-tree', tab: 'tree', els: ['treesw', 'p-tree', 'p-cls']},
  {k: 'sheets', t: 'Sheets', g: 'g-sheets', tab: 'sheets', els: ['p-sheets']},
  {k: 'search', t: 'Search', g: 'g-find', tab: 'find', els: ['p-find']},
  {k: 'comments', t: 'Comments', g: 'g-cmts', tab: 'cmts', els: ['p-cmts']},
  {k: 'colours', t: 'Colours', g: 'g-look', tab: 'look', els: ['p-look']},
  {k: 'analyse', t: 'Analyse', g: 'g-more', tab: 'more', els: ['p-more']},
  {k: 'props', t: 'Properties', els: ['propsBox']}];

let pLay, fwZ;

const pOf = k => PANELS.find(p => p.k === k), pMode = k => (document.body.classList.contains('phone') && pLay[k]?.mode === 'float') ? 'dock' : (pLay[k]?.mode || 'dock');

const pByTab = n => PANELS.find(p => p.tab === n || (p.tab === 'more' && String(n).startsWith('more')));

const pHome = new Map();

function pSave() { store.set('panels', pLay); }

function pRefresh_0(p) {
  if (p.k === 'library') renderList(); else if (p.k === 'models' || p.k === 'viewpoints') renderView();
  else if (p.k === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; renderTree(); revealSoon(); }
  else if (p.k === 'sheets') renderSheets();
  else if (p.k === 'search') renderFind(); else if (p.k === 'comments') renderComments(); else if (p.k === 'colours') renderLooks(); else if (p.k === 'analyse') renderMore();
}

function fwEl_0(p) {
  let w = document.querySelector('.fwin[data-fw="' + p.k + '"]'); if (w) return w;
  const L = pLay[p.k] || {}, st = $('stage').getBoundingClientRect();
  w = document.createElement('div'); w.className = 'fwin'; w.dataset.fw = p.k;
  w.style.left = (L.x ?? Math.max(10, st.width - 340)) + 'px'; w.style.top = (L.y ?? 90) + 'px'; w.style.width = (L.w ?? 320) + 'px'; w.style.height = (L.h ?? Math.min(460, st.height - 120)) + 'px';
  w.innerHTML = '<div class="fwhd" title="Drag to move. Drop on the side panel to dock it."><b>' + esc(p.t) + '</b><button class="ic" data-fdock title="Dock in the side panel">⇤</button><button class="ic" data-fhide title="Hide this panel (bring it back from View › Panels)">✕</button></div><div class="fwbody"></div>';
  $('stage').appendChild(w);
  new ResizeObserver(() => { if (!w.isConnected || w.hidden) return; const r = w.getBoundingClientRect(); if (!r.width) return; pLay[p.k] = {...(pLay[p.k] || {}), w: Math.round(r.width), h: Math.round(r.height)}; pSave(); }).observe(w);
  return w;
}

function pPlace_0(p) {
  const mode = pMode(p.k), w = document.querySelector('.fwin[data-fw="' + p.k + '"]');
  if (mode === 'float') {
    const fw = fwEl(p), body = fw.querySelector('.fwbody'); fw.hidden = false;
    for (const id of p.els) { const el = $(id); if (el && el.parentElement !== body) body.appendChild(el); if (el) el.hidden = false; }
    if (p.k === 'tree') { $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; }
  } else {
    if (w) w.hidden = true;
    for (const id of p.els) { const el = $(id), h = pHome.get(id); if (el && h && el.parentElement !== h.parent) h.parent.insertBefore(el, h.next && h.next.parentElement === h.parent ? h.next : null); }
    if (p.k === 'props') { $('propsBox').hidden = mode === 'hide'; $('split').hidden = mode === 'hide'; $('browser').style.flex = mode === 'hide' ? '1 1 100%' : ''; if (mode !== 'hide') { const sp = store.get('split', 0.58); $('browser').style.flex = '1 1 ' + sp*100 + '%'; $('propsBox').style.flex = '1 1 ' + (1-sp)*100 + '%'; } }
  }
  if (p.k === 'props' && mode === 'float') { $('split').hidden = true; $('browser').style.flex = '1 1 100%'; }
}

/* the side tab strip shows only docked panels; floated ones keep their window open whatever tab is picked */
function pStrip_0() {
  for (const p of PANELS) { if (!p.g) continue; const b = $(p.g); if (b && pMode(p.k) !== 'dock') b.hidden = true; }
  const cur = PANELS.find(p => p.g && $(p.g)?.classList.contains('on'));
  if (cur && pMode(cur.k) !== 'dock') { const alt = PANELS.find(p => p.g && pMode(p.k) === 'dock' && !$(p.g).hidden); if (alt) tab(alt.tab); else for (const p of PANELS) if (p.tab) for (const id of p.els) { const h = pHome.get(id); if (h && $(id).parentElement === h.parent) $(id).hidden = true; } }
}

function pApply_0() { for (const p of PANELS) pPlace(p); pStrip(); }

function pSet_0(k, mode, at) {
  const p = pOf(k); if (!p) return;
  pLay[k] = {...(pLay[k] || {}), mode, ...(at || {})}; pSave();
  const w = document.querySelector('.fwin[data-fw="' + k + '"]'); if (w && at) { w.style.left = at.x + 'px'; w.style.top = at.y + 'px'; }
  pPlace(p); if (mode === 'dock' && p.tab) tab(p.tab); pStrip(); if (mode === 'float') { pFront(k); pRefresh(p); }
  renderPnl();
}

function pFront_0(k) { const w = document.querySelector('.fwin[data-fw="' + k + '"]'); if (w) w.style.zIndex = ++fwZ; }

function wire_ui_panels_9() {
  /* drag a side tab onto the 3D view to float it there */
  for (const p of PANELS) { const b = p.g && $(p.g); if (!b) continue; b.draggable = true; b.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-panel', p.k); e.dataTransfer.effectAllowed = 'move'; }); }
  /* Properties moves like a tab: drag its title onto the 3D view, or press its float button */
  { const h = $('propsBox').querySelector('h2'), b = document.createElement('button'); b.className = 'ic'; b.id = 'pfl'; b.textContent = '⧉'; b.title = 'Float Properties over the 3D view'; h.appendChild(b);
    h.draggable = true; h.title = 'Drag onto the 3D view to float Properties';
    h.addEventListener('dragstart', e => { if (e.target.closest('button')) return e.preventDefault(); e.dataTransfer.setData('text/x-panel', 'props'); e.dataTransfer.effectAllowed = 'move'; });
    b.addEventListener('click', e => { e.stopPropagation(); pSet('props', 'float'); }); }
  $('stage').addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('text/x-panel')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
  $('stage').addEventListener('drop', e => { const k = e.dataTransfer?.getData('text/x-panel'); if (!k) return; e.preventDefault(); e.stopPropagation(); const r = $('stage').getBoundingClientRect(); pSet(k, 'float', {x: Math.max(0, Math.round(e.clientX - r.left - 40)), y: Math.max(0, Math.round(e.clientY - r.top - 14))}); });
  /* move a window by its title bar; let go over the side panel to dock it */
  $('stage').addEventListener('pointerdown', e => {
    const hd = e.target.closest('.fwhd'), w = hd?.closest('.fwin'); if (!w) { const fw = e.target.closest('.fwin'); if (fw) pFront(fw.dataset.fw); return; }
    if (e.target.closest('button')) return;
    e.preventDefault(); pFront(w.dataset.fw);
    const st = $('stage').getBoundingClientRect(), r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const side = document.querySelector('.side'); let over = false;
    const mv = ev => { const x = Math.min(Math.max(0, ev.clientX - st.left - dx), st.width - 60), y = Math.min(Math.max(0, ev.clientY - st.top - dy), st.height - 30); w.style.left = x + 'px'; w.style.top = y + 'px'; const sr = side.getBoundingClientRect(); over = ev.clientX >= sr.left && ev.clientX <= sr.right && ev.clientY >= sr.top && ev.clientY <= sr.bottom; side.classList.toggle('dockhot', over); };
    const up = () => { removeEventListener('pointermove', mv); side.classList.remove('dockhot'); const k = w.dataset.fw; if (over) return pSet(k, 'dock'); pLay[k] = {...(pLay[k] || {}), x: parseInt(w.style.left), y: parseInt(w.style.top)}; pSave(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up, {once: true});
  });
  $('stage').addEventListener('click', e => { const w = e.target.closest('.fwin'); if (!w) return; if (e.target.closest('[data-fdock]')) pSet(w.dataset.fw, 'dock'); else if (e.target.closest('[data-fhide]')) pSet(w.dataset.fw, 'hide'); });
}

let pnlPop;

function wire_ui_panels_10() {
  pnlPop = document.createElement('div');
  pnlPop.className = 'pnlpop';
  pnlPop.hidden = true;
  document.body.appendChild(pnlPop);
  $('pnlbtn').addEventListener('click', e => { e.stopPropagation(); pnlPop.hidden = !pnlPop.hidden; if (!pnlPop.hidden) { const r = $('pnlbtn').getBoundingClientRect(); pnlPop.style.left = Math.min(r.left, innerWidth - 290) + 'px'; pnlPop.style.top = (r.bottom + 6) + 'px'; renderPnl(); } });
  pnlPop.addEventListener('click', e => {
    const t = e.target, row = t.closest('[data-pk]');
    if (t.closest('[data-px]')) { pnlPop.hidden = true; return; }
    if (t.closest('[data-preset]')) { pLay = {}; pSave(); document.querySelectorAll('.fwin').forEach(w => w.hidden = true); pApply(); tab('models'); renderPnl(); return; }
    if (row && t.closest('[data-pm]')) pSet(row.dataset.pk, t.closest('[data-pm]').dataset.pm);
  });
  pnlPop.addEventListener('change', e => { const row = e.target.closest('[data-pk]'); if (row && e.target.dataset.pshow != null) pSet(row.dataset.pk, e.target.checked ? (pLay[row.dataset.pk]?.was || 'dock') : 'hide'); });
  document.addEventListener('click', e => { if (!pnlPop.hidden && !pnlPop.contains(e.target) && !e.target.closest('#pnlbtn')) pnlPop.hidden = true; });
  pSet = pSet_1;
}

function renderPnl_0() {
  if (pnlPop.hidden) return; const phone = document.body.classList.contains('phone');
  pnlPop.innerHTML = '<div class="pnlhd"><b>Panels</b><button class="ic" data-px title="Close">✕</button></div>' + PANELS.map(p => { const m = pMode(p.k);
    return '<div class="pnlrow" data-pk="' + p.k + '"><label class="chk"><input type="checkbox" data-pshow' + (m !== 'hide' ? ' checked' : '') + '> ' + esc(p.t) + '</label>' +
      (phone ? '' : '<div class="seg2"><button data-pm="dock"' + (m === 'dock' ? ' class="on"' : '') + '>Side</button><button data-pm="float"' + (m === 'float' ? ' class="on"' : '') + '>Float</button></div>') + '</div>'; }).join('') +
    '<p class="mute">You can also drag a side tab onto the 3D view to float it, and drag a window\'s title bar back onto the side panel to dock it.</p><button data-preset>Reset layout</button>';
}

function pSet_1(k, mode, at) { const f = pSet_0; if (mode === 'hide' && pMode(k) !== 'hide') pLay[k] = {...(pLay[k] || {}), was: pMode(k)}; return f(k, mode, at); }

function wire_ui_panels_11() {
  pApply();
}

/* ---------- the whole side panel can float over the 3D view as a window, and dock back ---------- */
let sideEl;

function wire_ui_panels_12() {
  sideEl = document.querySelector('.side');
  sfl = store.get('sidefloat', {on: false});
  $('count').insertAdjacentHTML('afterend', '<button class="ic" id="sidefl"></button>');
  $('sidefl').addEventListener('click', () => sfSet(!document.body.classList.contains('sidefloat')));
  sideEl.querySelector('header').addEventListener('pointerdown', e => {
    if (!document.body.classList.contains('sidefloat') || e.button !== 0 || e.target.closest('button,summary,details,input,select,a,label')) return;
    e.preventDefault(); const r = sideEl.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => { sideEl.style.left = Math.min(Math.max(0, ev.clientX - dx), innerWidth - 80) + 'px'; sideEl.style.top = Math.min(Math.max(0, ev.clientY - dy), innerHeight - 40) + 'px'; };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', () => { removeEventListener('pointermove', mv); sfl = {...sfl, x: parseInt(sideEl.style.left), y: parseInt(sideEl.style.top)}; store.set('sidefloat', sfl); }, {once: true});
  });
  new ResizeObserver(() => { if (!document.body.classList.contains('sidefloat')) return; const r = sideEl.getBoundingClientRect(); if (!r.width) return; sfl = {...sfl, w: Math.round(r.width), h: Math.round(r.height)}; store.set('sidefloat', sfl); }).observe(sideEl);
}

let sfl;

function sfApply_0() {
  const on = !!sfl.on && !document.body.classList.contains('phone');
  document.body.classList.toggle('sidefloat', on);
  if (on) {
    const w = Math.min(sfl.w || 380, innerWidth - 20), h = Math.min(sfl.h || innerHeight - 120, innerHeight - 20);
    const x = Math.min(Math.max(0, sfl.x ?? 20), innerWidth - 80), y = Math.min(Math.max(0, sfl.y ?? 70), innerHeight - 40);
    Object.assign(sideEl.style, {left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px'});
  } else for (const k of ['left', 'top', 'width', 'height']) sideEl.style[k] = '';
  const b = $('sidefl'); if (b) { b.textContent = on ? '⇤' : '⧉'; b.title = on ? 'Dock the side panel back on the left' : 'Float the side panel over the 3D view (drag its title to move it, pull its corner to resize)'; b.classList.toggle('on', on); }
  if (typeof renderPnl === 'function') renderPnl();
}

function sfSet(on) { sfl = {...sfl, on}; store.set('sidefloat', sfl); sfApply(); }

/* View › Panels also lists the whole side panel */
function renderPnl_1() { const f = renderPnl_0; f(); if (pnlPop.hidden || document.body.classList.contains('phone')) return; const on = document.body.classList.contains('sidefloat');
  pnlPop.querySelector('.pnlhd').insertAdjacentHTML('afterend', '<div class="pnlrow" data-sfrow><span style="flex:1">Whole side panel</span><div class="seg2"><button data-sf="0"' + (on ? '' : ' class="on"') + '>Left</button><button data-sf="1"' + (on ? ' class="on"' : '') + '>Float</button></div></div>'); }

function wire_ui_panels_13() {
  renderPnl = renderPnl_1;
  pnlPop.addEventListener('click', e => { const b = e.target.closest('[data-sf]'); if (b) sfSet(b.dataset.sf === '1'); });
  sfApply();
  sidePos = store.get('sidepos', 'left');
  pTabs = store.get('ptabs', false);
  propsTabOn = false;
  propsHome0 = pHome.get('propsBox');
}

/* ---------- side panel position (left, right, top, bottom or floating) and layout (Properties below the tabs, or one tall panel where Properties is a tab) ---------- */
let sidePos, pTabs, propsTabOn;

const SPOS = ['left', 'right', 'top', 'bottom'];

let propsHome0;

function spApply() {
  for (const q of SPOS) document.body.classList.toggle('sp-' + q, sidePos === q && q !== 'left');
  const b = $('sidefl'); if (b && document.body.classList.contains('sidefloat')) b.title = 'Dock the side panel back (' + sidePos + ')';
  if (typeof renderPnl === 'function') renderPnl();
}

function spSet(pos) { sidePos = pos; store.set('sidepos', pos); if (document.body.classList.contains('sidefloat')) sfSet(false); spApply(); }

/* tabs layout: Properties becomes a tab in the side panel's tab strip */
const ptActive = () => pTabs && !document.body.classList.contains('phone') && pMode('props') === 'dock';

function ptShow(on) {
  propsTabOn = on; $('g-props').classList.toggle('on', on);
  if (!ptActive()) return;
  $('propsBox').hidden = !on;
  if (on) { for (const el of $('browser').children) if (el.classList.contains('pane') || el.id === 'treesw' || el.id === 'subtabs') el.hidden = true; GRP.forEach(x => $('g-' + x[0])?.classList.remove('on')); }
}

function ptApply_0() {
  const on = ptActive(), pb = $('propsBox');
  document.body.classList.toggle('ptabs', on); $('g-props').hidden = !on;
  if (on) {
    pHome.set('propsBox', {parent: $('browser'), next: null});
    if (pb.parentElement !== $('browser')) $('browser').appendChild(pb);
    $('split').hidden = true; $('browser').style.flex = '1 1 100%'; pb.style.flex = '1 1 auto';
    ptShow(propsTabOn);
  } else {
    const wasOn = propsTabOn; pHome.set('propsBox', propsHome0);
    if (pMode('props') === 'dock' && pb.parentElement !== propsHome0.parent) propsHome0.parent.insertBefore(pb, propsHome0.next && propsHome0.next.parentElement === propsHome0.parent ? propsHome0.next : null);
    if (pMode('props') === 'dock') { pb.hidden = false; $('split').hidden = false; const sp = store.get('split', 0.58); $('browser').style.flex = '1 1 ' + sp*100 + '%'; pb.style.flex = '1 1 ' + (1-sp)*100 + '%'; }
    propsTabOn = false; $('g-props').classList.remove('on');
    if (wasOn) tab('models');
  }
}

function ptSet(on) { pTabs = !!on; store.set('ptabs', pTabs); ptApply(); if (on) tab('props'); renderPnl(); }

function pSet_2(k, mode, at) { const f = pSet_1; const r = f(k, mode, at); ptApply(); if (k === 'props' && mode === 'dock' && ptActive()) tab('props'); return r; }

function wire_ui_panels_14() {
  pSet = pSet_2;
  pApply = pApply_1;
}

function pApply_1() { const f = pApply_0; f(); ptApply(); }

function wire_ui_panels_15() {
  /* the drag strip on the panel's inner edge resizes it wherever it is docked */
  $('vsplit').addEventListener('pointerdown', () => {
    if (sidePos === 'left' || document.body.classList.contains('sidefloat') || document.body.classList.contains('phone')) return;
    const sw0 = store.get('sw', 360), app = $('app');
    const mv = e => {
      if (sidePos === 'right') { const w = Math.max(280, Math.min(680, innerWidth - e.clientX)); app.style.setProperty('--sw', w + 'px'); store.set('sw', w); return; }
      app.style.setProperty('--sw', sw0 + 'px'); store.set('sw', sw0);
      const r = app.getBoundingClientRect(), h = Math.max(160, Math.min(r.height - 200, sidePos === 'top' ? e.clientY - r.top : r.bottom - e.clientY));
      app.style.setProperty('--sh', h + 'px'); store.set('sh', h);
    };
    $('vsplit').addEventListener('pointermove', mv); $('vsplit').addEventListener('pointerup', () => $('vsplit').removeEventListener('pointermove', mv), {once: true});
  });
  $('app').style.setProperty('--sh', store.get('sh', 300) + 'px');
  /* let go of the floating side panel at a window edge to dock it on that side */
  sideEl.querySelector('header').addEventListener('pointerdown', e => {
    if (!document.body.classList.contains('sidefloat') || e.button !== 0 || e.target.closest('button,summary,details,input,select,a,label')) return;
    const hint = ev => { const m = 28, p = ev.clientX < m ? 'left' : ev.clientX > innerWidth - m ? 'right' : ev.clientY < m ? 'top' : ev.clientY > innerHeight - m ? 'bottom' : ''; document.body.dataset.sidehint = p; return p; };
    addEventListener('pointermove', hint);
    addEventListener('pointerup', ev => { removeEventListener('pointermove', hint); const p = hint(ev); delete document.body.dataset.sidehint; if (p) spSet(p); }, {once: true});
  });
  renderPnl = renderPnl_2;
  pnlPop.addEventListener('click', e => { const b = e.target.closest('[data-spos]'), t = e.target.closest('[data-ptabs]'); if (b) spSet(b.dataset.spos); if (t) ptSet(t.dataset.ptabs === '1'); });
  sfApply = sfApply_1;
  spApply();
  ptApply();
}

/* View › Panels: where the side panel sits, and which layout it uses */
function renderPnl_2() { const f = renderPnl_1; f(); if (pnlPop.hidden || document.body.classList.contains('phone')) return;
  const fl = document.body.classList.contains('sidefloat'), row = pnlPop.querySelector('[data-sfrow]'), L = {left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom'};
  const html = '<div class="pnlrow pnlwide" data-sfrow><span>Side panel</span><div class="seg2">' + SPOS.map(q => '<button data-spos="' + q + '"' + (!fl && sidePos === q ? ' class="on"' : '') + '>' + L[q] + '</button>').join('') + '<button data-sf="1"' + (fl ? ' class="on"' : '') + '>Float</button></div></div>' +
    '<div class="pnlrow pnlwide"><span>Layout</span><div class="seg2"><button data-ptabs="0"' + (pTabs ? '' : ' class="on"') + ' title="Tabs on top, Properties as its own panel">Panels</button><button data-ptabs="1"' + (pTabs ? ' class="on"' : '') + ' title="One tall panel; Properties is one of the tabs">Tabs</button></div></div>';
  if (row) row.outerHTML = html; else pnlPop.querySelector('.pnlhd').insertAdjacentHTML('afterend', html); }

function sfApply_1() { const f = sfApply_0; f(); spApply(); }

function wire_ui_panels_16() {
  setDlg.className = 'setdlg';
  setDlg.hidden = true;
  setDlg.setAttribute('role', 'dialog');
  setDlg.setAttribute('aria-label', 'Settings');
  setDlg.innerHTML = '<div class="setwin"><div class="sethd"><b>Settings</b><span class="mute">Saved on this device</span><button class="ic" data-setx title="Close (Esc)">✕</button></div><div class="setbody"><nav class="setnav"></nav><div class="setpane"></div></div></div>';
  document.body.appendChild(setDlg);
  setDlg.addEventListener('click', e => {
    const t = e.target; if (t === setDlg || t.closest('[data-setx]')) { setDlg.hidden = true; return; }
    const sec = t.closest('[data-ssec]'); if (sec) { setSec = sec.dataset.ssec; return renderSet(); }
    const b = t.closest('button[data-sset]'); if (!b) return; const k = b.dataset.sset, v = b.dataset.v;
    if (k === 'sidepos') { if (v === 'float') sfSet(true); else spSet(v); }
    else if (k === 'ptabs') ptSet(v === '1');
    else if (k.startsWith('pnl:')) pSet(k.slice(4), v);
    else if (k === 'preset') { pLay = {}; pSave(); document.querySelectorAll('.fwin').forEach(w => w.hidden = true); pApply(); tab('models'); renderPnl(); }
    else if (k === 'team') { team = $('setteam').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 30); store.set('team', team); toast('Team names saved on this device'); renderMore(); renderComments(); }
    renderSet();
  });
}

function wire_ui_panels_17() {
  addEventListener('keydown', e => { if (e.key === 'Escape' && !setDlg.hidden) { setDlg.hidden = true; e.stopPropagation(); } }, true);
}

function renderPnl_3() { const f = renderPnl_2; f(); if (!pnlPop.hidden && !pnlPop.querySelector('[data-pmore]')) pnlPop.insertAdjacentHTML('beforeend', '<button data-pmore>All settings…</button>'); }

function wire_ui_panels_18() {
  renderPnl = renderPnl_3;
}

function wire_ui_panels_19() {
  /* ---------- Properties: a search box that filters the rows, and a right-click menu on any property (like Navisworks) ---------- */
  { const bx = document.createElement('div'); bx.className = 'propq'; bx.innerHTML = '<input id="propq" type="search" placeholder="Search properties" aria-label="Search properties"><span class="mute" id="propqn"></span>';
    $('p-props').before(bx); }
}

function wire_ui_panels_20() {
  pctx.className = 'pctx';
  pctx.hidden = true;
  pctx.setAttribute('role', 'menu');
  document.body.appendChild(pctx);
}

function wire_ui_panels_21() {
  pctx.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pcname') pctx.querySelector('[data-pc="newok"]').click(); });
  addEventListener('pointerdown', e => { if (!pctx.hidden && !pctx.contains(e.target)) pctx.hidden = true; }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !pctx.hidden) { pctx.hidden = true; e.stopPropagation(); } }, true);
}

function pRefresh_1(p) { const f = pRefresh_0; if (p.k === 'selection') return renderSelPanel(); if (p.k === 'sets') return renderSetsPanel(); if (p.k === 'props') return renderProps(); return f(p); }

function wire_ui_panels_22() {
  pRefresh = pRefresh_1;
}

function pSet_3(k, mode, at) { const f = pSet_2; const r = f(k, mode, at); if (mode === 'dock' && ZK.includes(k)) { if (!zoneOf(k)) Z.A.push(k); zSave(); zShow(k); } else zApply(); return r; }

function wire_ui_panels_23() {
  pSet = pSet_3;
  pApply = pApply_2;
  pStrip = pStrip_1;
}

function pApply_2(...a) { const f = pApply_1; const r = f(...a); zApply(); return r; }

function pStrip_1(...a) { const f = pStrip_0; const r = f(...a); zApply(); return r; }

function ptApply_1(...a) { const f = ptApply_0; const r = f(...a); zApply(); return r; }

function wire_ui_panels_24() {
  ptApply = ptApply_1;
}

function renderPnl_4() { const f = renderPnl_3; f(); if (pnlPop.hidden) return; pnlPop.querySelector('p.mute')?.insertAdjacentHTML('beforebegin', '<div class="pnlui"><b>On the 3D view</b>' + uiRows() + '</div>'); }

function wire_ui_panels_25() {
  renderPnl = renderPnl_4;
}

/* docking or hiding a pinned window unpins it; a window made again goes back to the dock */
function pSet_4(k, mode, ...a) { const f = pSet_3; if (mode !== 'float' && RD.includes('fw:' + k)) rdPin('fw:' + k, false); return f(k, mode, ...a); }

function wire_ui_panels_26() {
  pSet = pSet_4;
  fwEl = fwEl_1;
}

function fwEl_1(p) { const f = fwEl_0; const had = !!document.querySelector('.fwin[data-fw="' + p.k + '"]'), w = f(p); if (!had) setTimeout(rdApply, 0); return w; }

function wire_ui_panels_27() {
  pSave();
}

function pPlace_1(p) { const f = pPlace_0; const r = f(p); if (p.tool) { const h = $('tw-' + p.k); if (pMode(p.k) !== 'hide') h.hidden = false; twSync(p.k); } return r; }

function wire_ui_panels_28() {
  pPlace = pPlace_1;
}

/* letting go of any window over the side panel docks it in the group under the pointer (top or bottom), not just its old one */
let fwLast = null;

function pSet_5(k, mode, ...a) { const f = pSet_4;
  if (mode === 'dock' && pMode(k) !== 'dock' && fwLast && performance.now() - fwLast.t < 400 && ZK.includes(k)) {
    const zEl = document.elementFromPoint(fwLast.x, fwLast.y)?.closest('.zone'); fwLast = null;
    if (zEl && !zEl.hidden) { const z = zEl.id.slice(1); Z.A = Z.A.filter(x => x !== k); Z.B = Z.B.filter(x => x !== k); Z[z].push(k); Z['act' + z] = k; zSave(); }
  }
  return f(k, mode, ...a);
}

function wire_ui_panels_29() {
  pSet = pSet_5;
  renderPnl = renderPnl_5;
  for (const T of TOOLW) { twWas.set(T.k, !!T.on()); pPlace(pOf(T.k)); }
  pStrip();
}

/* (splitting is handled by part 33, the single docking system) */

/* Panels menus: the tool windows are listed with the rest */
function renderPnl_5(...a) { const f = renderPnl_4; const r = f(...a); pnlPop.querySelectorAll('[data-pk]').forEach(row => { if (twOf(row.dataset.pk)) row.classList.add('pnltool'); }); return r; }

/* the older placing code assumes every panel and its old home are in the page: make sure they are, before it runs */
function pPlace_2(p) { const f = pPlace_1; try { dkSafe(); } catch {} return f(p); }

function wire_ui_panels_30() {
  pPlace = pPlace_2;
}

/* ================= View › Panels: where each panel lives (side, right, bottom, floating), and Reset ================= */
function renderPnl_6(...a) { const f = renderPnl_5;
  const r = f(...a); if (pnlPop.hidden || dkLegacy()) return r;
  pnlPop.querySelectorAll('[data-pk]').forEach(row => { const k = row.dataset.pk, seg = row.querySelector('.seg2'); if (!seg) return;
    const m = pMode(k), cur = m === 'float' ? 'float' : m === 'dock' ? (dkFind(k)?.s || 'L') : '';
    seg.innerHTML = [['L', 'Side'], ['R', 'Right'], ['B', 'Bottom'], ['float', 'Float']].map(([v, l]) => '<button data-pm2="' + v + '"' + (cur === v ? ' class="on"' : '') + '>' + l + '</button>').join(''); });
  const note = pnlPop.querySelector('p.mute'); if (note) note.textContent = 'Or drag a tab: onto another strip, a group\'s edge to split it, the right or bottom of the 3D view to dock there, or the 3D view to float it.';
  return r;
}

function wire_ui_panels_31() {
  renderPnl = renderPnl_6;
}

/* a tool that is switched on always shows up: in its tab (sliding out if the side panel is folded), or as a window kept on screen */
function fwOnScreen(w) {
  if (!w || w.hidden) return; const st = stage.getBoundingClientRect(), r = w.getBoundingClientRect();
  let x = parseInt(w.style.left) || 0, y = parseInt(w.style.top) || 0;
  if (r.right < st.left + 60 || r.left > st.right - 60) x = Math.max(10, st.width - r.width - 20);
  if (r.top < st.top || r.top > st.bottom - 40) y = 110;
  w.style.left = x + 'px'; w.style.top = y + 'px';
}

function pFront_1(k) { const f = pFront_0; const r = f(k); fwOnScreen(document.querySelector('.fwin[data-fw="' + k + '"]')); return r; }

function wire_ui_panels_32() {
  pFront = pFront_1;
}

/* ================= windows open at the size of what they hold ================= */
function fwFit(w, late) {
  if (!w || w.hidden || !w.classList.contains('fwin') || w.classList.contains('rpinned')) return;
  if (late && (w.style.height !== w.dataset.fitH || w.style.width !== w.dataset.fitW)) return;   // the user resized it since: leave it
  requestAnimationFrame(() => {
    const body = w.querySelector('.fwbody'); if (!body || w.hidden) return;
    /* every floating window opens at the size of what it holds: as narrow as it can be without a sideways scroll bar
       (never under 320 px), as tall as its content, and moved up when the screen below it is too short */
    const st = stage.getBoundingClientRect(), top0 = Math.max(st.top, (barEl && !barEl.hidden ? barEl.getBoundingClientRect().bottom : st.top)) + 6;
    const maxH = Math.max(160, st.bottom - top0 - 34), curW = w.getBoundingClientRect().width, maxW = Math.max(320, Math.min(st.width - 20, Math.max(curW, 360)));
    const over = () => [body, ...body.children].some(c => !c.hidden && c.scrollWidth > c.clientWidth + 2);
    w.style.height = 'auto'; let W = maxW;
    for (let x = 320; x < maxW; x += 40) { w.style.width = x + 'px'; if (!over() && w.offsetHeight <= maxH) { W = x; break; } }
    w.style.width = Math.round(W) + 'px';
    const need = w.offsetHeight, H = Math.max(140, Math.min(maxH, need)); w.style.height = Math.round(H) + 'px';
    w.dataset.fitH = w.style.height; w.dataset.fitW = w.style.width;
    /* content that arrives a moment later (a list loading) fits too, unless the window was resized by hand in between */
    if (!late) for (const t of [400, 1200, 3000]) setTimeout(() => fwFit(w, true), t);
    const r = w.getBoundingClientRect(), sr = w.offsetParent?.getBoundingClientRect() || st;
    if (r.bottom > st.bottom - 28) w.style.top = Math.round(Math.max(top0, st.bottom - 28 - H) - sr.top) + 'px';
    if (r.left + W > st.right - 6) w.style.left = Math.round(Math.max(st.left + 6, st.right - 6 - W) - sr.left) + 'px';
  });
}

const fwFitOf = el => fwFit(el?.closest('.fwin'));

function pSet_6(k, mode, ...a) { const f = pSet_5; const was = pMode(k), r = f(k, mode, ...a); if (mode === 'float' && was !== 'float') fwFit(document.querySelector('.fwin[data-fw="' + k + '"]')); return r; }

function wire_ui_panels_33() {
  pSet = pSet_6;
}
