'use strict';
/* ui/tabs.js: side tabs and resizers */

let tab = tab_0;

let sideTabsUI = sideTabsUI_0;

/* ================= tabs + resizers ================= */
const tabs = ['models','view','tree','find','cmts','sheets','look','more'];

let treeMode;

function wire_ui_tabs() {
  treeMode = store.get('treeMode', 'str');
  $('tm-str').onclick = () => setTreeMode('str');
  $('tm-cls').onclick = () => setTreeMode('cls');
  setTreeMode(treeMode);
  tab('models');
  tabs.forEach(t => $('t-'+t).onclick = () => tab(t));
  $('app').style.setProperty('--sw', store.get('sw', 360) + 'px');
  dragger($('vsplit'), e => { const w = Math.max(280, Math.min(680, e.clientX)); $('app').style.setProperty('--sw', w + 'px'); store.set('sw', w); });
  sp = store.get('split', 0.58);
  $('browser').style.flex = '1 1 ' + sp*100 + '%';
  $('propsBox').style.flex = '1 1 ' + (1-sp)*100 + '%';
  dragger($('split'), e => { const r = $('browser').parentElement.getBoundingClientRect(), f = Math.max(0.2, Math.min(0.85, (e.clientY-r.top)/r.height)); $('browser').style.flex = '1 1 ' + f*100 + '%'; $('propsBox').style.flex = '1 1 ' + (1-f)*100 + '%'; store.set('split', f); });
}

function tab_0(n) {
  tabs.forEach(t => $('t-'+t).classList.toggle('on', t === n));
  ['models','view','find','cmts','sheets','look','more'].forEach(t => $('p-'+t).hidden = t !== n);
  $('treesw').hidden = n !== 'tree'; $('p-tree').hidden = !(n === 'tree' && treeMode === 'str'); $('p-cls').hidden = !(n === 'tree' && treeMode === 'cls');
  if (n === 'tree') revealSoon(); if (n === 'find') renderFind(); if (n === 'sheets') renderSheets(); if (n === 'look') renderLooks(); if (n === 'more') renderMore();
}

function setTreeMode(m) { treeMode = m; store.set('treeMode', m); $('tm-str').classList.toggle('on', m === 'str'); $('tm-cls').classList.toggle('on', m === 'cls'); tab('tree'); }

function dragger(el, move) { el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); const mv = ev => move(ev); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', () => el.removeEventListener('pointermove', mv), {once:true}); }); }

let sp;

function tab_1(n) {
  if (n === 'more') n = 'more:' + moreSec;
  if (n.startsWith('more:')) { moreSec = n.slice(5); store.set('moreSec', moreSec); }
  const g = GRP.find(x => x[1].some(y => y[0] === n || (y[0] === 'more' && n.startsWith('more')))) || GRP[0];
  gLast[g[0]] = n; store.set('gLast', gLast);
  _tab0(n.startsWith('more:') ? 'more' : n);
  GRP.forEach(x => $('g-' + x[0]).classList.toggle('on', x === g));
  const st = $('subtabs'); st.hidden = g[1].length < 2;
  st.innerHTML = g[1].map(([k, l]) => '<button data-sub="' + k + '"' + (k === n ? ' class="on"' : '') + '>' + l + '</button>').join('');
}

function wire_ui_tabs_2() {
  tab = tab_1;
  GRP.forEach(([id, subs]) => { $('g-' + id).onclick = () => tab(gLast[id] && subs.some(s => s[0] === gLast[id]) ? gLast[id] : subs[0][0]); });
  $('subtabs').addEventListener('click', e => { const b = e.target.closest('[data-sub]'); if (b) tab(b.dataset.sub); });
  tab('models');
}

function tab_2(n) { const f = tab_1;
  if (n === 'viewpoints') { viewPart = 'vp'; store.set('viewPart', viewPart); f('view'); $('p-view').hidden = true; $('p-vp').hidden = false; gLast.vp = 'viewpoints'; store.set('gLast', gLast); GRP.forEach(x => $('g-' + x[0]).classList.toggle('on', x[0] === 'vp')); renderView(); sideTabsUI(); return; }
  if (n === 'view') { viewPart = 'models'; store.set('viewPart', viewPart); }
  f(n); $('p-vp').hidden = true; if (n === 'view') renderView(); sideTabsUI();
}

function wire_ui_tabs_3() {
  tab = tab_2;
}

/* only the Library tab shows until a model is open; the toolbar's "2D beside" now lives on each sheet's row */
function sideTabsUI_0() {
  const open = views.length > 0; let cur = null;
  for (const [id] of GRP) { const b = $('g-' + id); if (!b) continue; b.hidden = !open && id !== 'projects'; if (b.classList.contains('on')) cur = id; }
  $('app')?.classList.toggle('nomodel', !open);
  if (!open && cur && cur !== 'projects') tab('models');
}

function wire_ui_tabs_4() {
  sideTabsUI();
}

function wire_ui_tabs_5() {
  toolsEl.addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) tab(b.dataset.tool); });
  tab = tab_3;
}

function tab_3(n) { const f = tab_2;
  if (n === 'more') n = 'more:' + moreSec;
  const tp = TOOLOF[n];
  if (!tp) { toolPanel = null; sideLast = n; f(n); toolMarks(); return; }
  f(n); toolPanel = n; toolLast[tp[0]] = n; store.set('toolLast', toolLast);
  GRP.forEach(x => $('g-' + x[0])?.classList.toggle('on', x[1].some(y => y[0] === n || (y[0] === 'more' && String(n).startsWith('more')))));
  const st = $('subtabs'); st.hidden = false;
  st.innerHTML = (TOOLG[tp[0]].length > 1 ? TOOLG[tp[0]].map(([k, l]) => '<button data-sub="' + k + '"' + (k === n ? ' class="on"' : '') + '>' + l + '</button>').join('') : '<span class="tphd">' + tp[1] + '</span>') + '<button data-sub="' + esc(sideLast === n ? 'view' : sideLast) + '" class="tpx" title="Close this panel">✕ Close</button>';
  if (ribTab !== tp[0] && ribTab !== 'all') setRib(tp[0]);
  toolMarks();
}

function wire_ui_tabs_6() {
  ribEl.addEventListener('click', e => { const b = e.target.closest('[data-rib-t]'); if (!b) return; const g = b.dataset.ribT; if (TOOLG[g] && TOOLOF[toolPanel]?.[0] !== g) tab(toolLast[g] && TOOLOF[toolLast[g]] ? toolLast[g] : TOOLG[g][0][0]); });
}

/* picking a tab whose panel floats brings its window forward instead of emptying the side panel */
function tab_4(n) { const f = tab_3;
  const p = pByTab(n);
  if (p && pMode(p.k) === 'float') { pFront(p.k); pRefresh(p); return; }
  if (p && pMode(p.k) === 'hide') return;
  f(n); for (const q of PANELS) if (pMode(q.k) === 'float') { for (const id of q.els) if ($(id)) $(id).hidden = false; if (q.k === 'tree') { $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; } }
}

function wire_ui_tabs_7() {
  tab = tab_4;
  sideTabsUI = sideTabsUI_1;
}

function sideTabsUI_1() { const f = sideTabsUI_0; f(); pStrip(); }

function wire_ui_tabs_8() {
  { const g = document.createElement('button'); g.id = 'g-props'; g.textContent = 'Properties'; g.hidden = true; g.draggable = true; g.title = 'Properties (drag onto the 3D view to float it)';
    $('g-sheets').after(g); g.addEventListener('click', () => tab('props'));
    g.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-panel', 'props'); e.dataTransfer.effectAllowed = 'move'; }); }
  tab = tab_5;
}

function tab_5(n) { const f = tab_4;
  if (n === 'props') { if (ptActive()) return ptShow(true); if (pMode('props') === 'float') pFront('props'); return; }
  f(n); if (ptActive()) { $('propsBox').hidden = true; propsTabOn = false; $('g-props').classList.remove('on'); }
}

function wire_ui_tabs_9() {
  /* ================= side tabs: drag to reorder; whole side panel minimises to a rail or expands ================= */
  {
    const strip = document.querySelector('.gtabs');
    const applyOrder = () => { const ord = store.get('tabOrder', []); for (const id of ord) { const b = $(id); if (b && b.parentElement === strip) strip.appendChild(b); } const c = $('cmtn'); if (c) strip.appendChild(c); };
    applyOrder();
    let dragId = null;
    strip.addEventListener('dragstart', e => { const b = e.target.closest?.('button'); if (b && b.parentElement === strip) { dragId = b.id; e.dataTransfer.setData('text/x-tab', b.id); } });
    strip.addEventListener('dragend', () => { dragId = null; strip.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore')); });
    strip.addEventListener('dragover', e => { if (!dragId) return; const b = e.target.closest('button'); e.preventDefault(); strip.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore')); if (b && b.id !== dragId) b.classList.add('dropbefore'); });
    strip.addEventListener('drop', e => {
      if (!dragId) return; e.preventDefault(); e.stopPropagation();
      const b = e.target.closest('button'), d = $(dragId); strip.querySelectorAll('.dropbefore').forEach(x => x.classList.remove('dropbefore'));
      if (d && b && b !== d) strip.insertBefore(d, b); else if (d && !b) strip.insertBefore(d, $('cmtn'));
      store.set('tabOrder', [...strip.querySelectorAll('button')].map(x => x.id)); dragId = null;
    });
    /* minimise / expand */
    let sideSize = store.get('sideSize', 'normal');
    const hdr = document.querySelector('.side>header'), win = document.createElement('span'); win.className = 'sidewin';
    win.innerHTML = '<button data-sw="min" aria-label="Minimise the side panel"></button><button data-sw="max" aria-label="Expand the side panel"></button>';
    hdr.appendChild(win);
    const arrow = () => { const right = document.body.classList.contains('sp-right'), top = document.body.classList.contains('sp-top'), bot = document.body.classList.contains('sp-bottom'); return top ? ['▴','▾'] : bot ? ['▾','▴'] : right ? ['»','«'] : ['«','»']; };
    function sizeApply() {
      document.body.classList.toggle('side-min', sideSize === 'min'); document.body.classList.toggle('side-max', sideSize === 'max');
      const [mn, rs] = arrow(), bmin = win.querySelector('[data-sw=min]'), bmax = win.querySelector('[data-sw=max]');
      bmin.textContent = sideSize === 'min' ? rs : mn; bmin.title = sideSize === 'min' ? 'Restore the side panel' : 'Minimise the side panel to a tab rail';
      bmax.textContent = sideSize === 'max' ? '⤡' : '⤢'; bmax.title = sideSize === 'max' ? 'Back to normal width' : 'Expand the side panel';
      redraw?.();
    }
    window.__sideSize = s => { sideSize = s; store.set('sideSize', s); sizeApply(); };
    win.addEventListener('click', e => { const b = e.target.closest('[data-sw]'); if (!b) return; e.stopPropagation(); const w = b.dataset.sw; __sideSize(w === 'min' ? (sideSize === 'min' ? 'normal' : 'min') : (sideSize === 'max' ? 'normal' : 'max')); });
    strip.addEventListener('click', () => { if (sideSize === 'min') __sideSize('normal'); }, true);
    new MutationObserver(sizeApply).observe(document.body, {attributes:true, attributeFilter:['class']});
    addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); __sideSize(sideSize === 'min' ? 'normal' : 'min'); } });
    sizeApply();
  }
}

function tab_6(n) { const f = tab_5;
  n = String(n);
  if (n.startsWith('more:')) { moreSec = n.slice(5); store.set('moreSec', moreSec); n = 'more'; }
  const k = T2K[n]; if (!k) return f(n);
  zShow(k);
}

function wire_ui_tabs_10() {
  tab = tab_6;
}

function sideTabsUI_2(...a) { const f = sideTabsUI_1; const r = f(...a); zApply(); return r; }

function wire_ui_tabs_11() {
  sideTabsUI = sideTabsUI_2;
}
