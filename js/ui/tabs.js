'use strict';
/* ui/tabs.js: side tabs and resizers */

/* ================= tabs + resizers ================= */
const tabs = ['models','view','tree','find','cmts','sheets','look','more'];

let treeMode;

function wire_ui_tabs() {
  treeMode = store.get('treeMode', 'str');
  $('tm-str').onclick = () => setTreeMode('str');
  $('tm-cls').onclick = () => setTreeMode('cls');
  setTreeMode(treeMode, sidePanelShow);
  sidePanelShow('models');
  tabs.forEach(t => $('t-'+t).onclick = () => tab(t));
  $('app').style.setProperty('--sw', store.get('sw', 360) + 'px');
  dragger($('vsplit'), e => { const w = Math.max(280, Math.min(680, e.clientX)); $('app').style.setProperty('--sw', w + 'px'); store.set('sw', w); });
  sp = store.get('split', 0.58);
  $('browser').style.flex = '1 1 ' + sp*100 + '%';
  $('propsBox').style.flex = '1 1 ' + (1-sp)*100 + '%';
  dragger($('split'), e => { const r = $('browser').parentElement.getBoundingClientRect(), f = Math.max(0.2, Math.min(0.85, (e.clientY-r.top)/r.height)); $('browser').style.flex = '1 1 ' + f*100 + '%'; $('propsBox').style.flex = '1 1 ' + (1-f)*100 + '%'; store.set('split', f); });
}

/* shows one side panel (the side-panel layout under the dock tree; start-up uses it before the dock exists) */
function sidePanelShow(n) {
  tabs.forEach(t => $('t-'+t).classList.toggle('on', t === n));
  ['models','view','find','cmts','sheets'].forEach(t => $('p-'+t).hidden = t !== n);   // Colours and Analyse are tool windows now
  $('treesw').hidden = n !== 'tree'; $('p-tree').hidden = !(n === 'tree' && treeMode === 'str'); $('p-cls').hidden = !(n === 'tree' && treeMode === 'cls');
  if (n === 'tree') revealSoon(); if (n === 'find') renderFind(); if (n === 'sheets') renderSheets(); if (n === 'look') renderLooks(); if (n === 'more') renderMore();
}

function setTreeMode(m, show = tab) { treeMode = m; store.set('treeMode', m); $('tm-str').classList.toggle('on', m === 'str'); $('tm-cls').classList.toggle('on', m === 'cls'); show('tree'); }

function dragger(el, move) { el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); const mv = ev => move(ev); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', () => el.removeEventListener('pointermove', mv), {once:true}); }); }

let sp;

/* the group button and sub-tabs for a side panel, then the panel itself */
function sideGroupShow(n) {
  if (n === 'more') n = 'more:' + moreSec;
  if (n.startsWith('more:')) { moreSec = n.slice(5); store.set('moreSec', moreSec); }
  const g = GRP.find(x => x[1].some(y => y[0] === n || (y[0] === 'more' && n.startsWith('more')))) || GRP[0];
  gLast[g[0]] = n; store.set('gLast', gLast);
  sidePanelShow(n.startsWith('more:') ? 'more' : n);
  GRP.forEach(x => $('g-' + x[0]).classList.toggle('on', x === g));
  const st = $('subtabs'); st.hidden = g[1].length < 2;
  st.innerHTML = g[1].map(([k, l]) => '<button data-sub="' + k + '"' + (k === n ? ' class="on"' : '') + '>' + l + '</button>').join('');
}

function wire_ui_tabs_2() {
  
  GRP.forEach(([id, subs]) => { $('g-' + id).onclick = () => tab(gLast[id] && subs.some(s => s[0] === gLast[id]) ? gLast[id] : subs[0][0]); });
  $('subtabs').addEventListener('click', e => { const b = e.target.closest('[data-sub]'); if (b) tab(b.dataset.sub); });
  sideGroupShow('models');
}

/* only the Library tab shows until a model is open; the toolbar's "2D beside" now lives on each sheet's row */
function wire_ui_tabs_4() {
  sideTabsUI(true);
}

function wire_ui_tabs_5() {
  toolsEl.addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) tab(b.dataset.tool); });
  
}

function wire_ui_tabs_6() {
  /* a ribbon tab only shows its tools; it no longer switches the side panel (tool placement rules, AGENTS.md) */
}

/* picking a tab whose panel floats brings its window forward instead of emptying the side panel */
function wire_ui_tabs_8() {
  { const g = document.createElement('button'); g.id = 'g-props'; g.textContent = 'Properties'; g.hidden = true; g.draggable = true; g.title = 'Properties (drag onto the 3D view to float it)';
    $('g-sheets').after(g); g.addEventListener('click', () => tab('props'));
    g.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-panel', 'props'); e.dataTransfer.effectAllowed = 'move'; }); }
  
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
    win.addEventListener('click', e => { const b = e.target.closest('[data-sw]'); if (!b) return; e.stopPropagation(); const w = b.dataset.sw; window.__sideSize(w === 'min' ? (sideSize === 'min' ? 'normal' : 'min') : (sideSize === 'max' ? 'normal' : 'max')); });
    strip.addEventListener('click', () => { if (sideSize === 'min') window.__sideSize('normal'); }, true);
    new MutationObserver(sizeApply).observe(document.body, {attributes:true, attributeFilter:['class']});
    addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); __sideSize(sideSize === 'min' ? 'normal' : 'min'); } });
    sizeApply();
  }
}

function tab(n) {
  n = String(n);
  /* Comments from the ribbon = this model; All comments = the dashboard in the same tab */
  if (n === 'more:dash' || n === 'cmts') { cmtAll = n !== 'cmts'; store.set('cmtAll', cmtAll); n = 'cmts'; }
  if (n.startsWith('more:')) { moreSec = n.slice(5); store.set('moreSec', moreSec); n = 'more'; }
  /* Colours and the Analyse tools are tool windows: opening one turns the tool on, then shows its window or tab */
  if (n === 'look' || n === 'more') { const b = $(n === 'look' ? 'p-look' : 'p-more'); if (b.hidden) b.hidden = false; twShut.delete(T2K[n]); zShow(T2K[n]); return n === 'look' ? renderLooks() : renderMore(); }
  const k = T2K[n]; if (k) return zShow(k);
  /* a name with no dock panel: show it in the side panel, unless its panel floats (bring it forward) or is hidden */
  const p = pByTab(n);
  if (p && pMode(p.k) === 'float') { pFront(p.k); pRefresh(p); return; }
  if (p && pMode(p.k) === 'hide') return;
  toolPanel = null; sideLast = n;
  sideGroupShow(n); $('p-vp').hidden = true; sideTabsUI();
  toolMarks();
  for (const q of PANELS) if (pMode(q.k) === 'float') { for (const id of q.els) if ($(id)) $(id).hidden = false; if (q.k === 'tree') { $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; } }
  if (ptActive()) { $('propsBox').hidden = true; propsTabOn = false; $('g-props').classList.remove('on'); }
}

/* early: at start-up, before the strips and zones exist */
function sideTabsUI(early) {
  const open = views.length > 0; let cur = null;
  for (const [id] of GRP) { const b = $('g-' + id); if (!b) continue; b.hidden = !open && id !== 'projects'; if (b.classList.contains('on')) cur = id; }
  $('app')?.classList.toggle('nomodel', !open);
  if (!open && cur && cur !== 'projects') tab('models');
  if (early) return;
  pStrip(); zApply();
}

