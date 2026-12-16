'use strict';
/* ui/toolbar.js: toolbar ribbon, tool groups, mode bar */

let setRib = setRib_0;

let toolMarks = toolMarks_0;

/* ================= round 2: toolbar strip, section handles, split-screen sheet alignment, project folders, tab groups =================
   View-side only. The library is written only where a button says so: saving an alignment, renaming, moving. */

/* ---------- toolbar strip at the very top: the canvas starts under it ---------- */
let barEl;

function wire_ui_toolbar() {
  barEl = $('bar');
  new ResizeObserver(barH).observe(barEl);
  new MutationObserver(barH).observe(barEl, {attributes:true, attributeFilter:['hidden']});
}

function barH() { const h = barEl.hidden ? 0 : barEl.offsetHeight; stage.style.setProperty('--barh', h + 'px'); }

function wire_ui_toolbar_2() {
  barH();
}

/* ---------- side tabs: Library · Models · Viewpoints · Tree · Sheets (Search, Review and Analyse are on the toolbar) ---------- */
const GRP = [['projects', [['models', 'Library']]], ['view', [['view', 'Models']]], ['vp', [['viewpoints', 'Viewpoints']]], ['tree', [['tree', 'Tree']]], ['sheets', [['sheets', 'Sheets']]], ['find', [['find', 'Search']]], ['cmts', [['cmts', 'Comments']]], ['look', [['look', 'Colours']]], ['more', [['more', 'Analyse']]]];

let gLast;

function wire_ui_toolbar_3() {
  gLast = store.get('gLast', {});
  _tab0 = tab;
}

let _tab0;

let rbHost;

function wire_ui_toolbar_4() {
  $('secpanel').addEventListener('input', e => { if (e.target.dataset.sa === 'name' || e.target.dataset.bx === 'name') { if (typeof renderRib === 'function') renderRib(); } });
}

const RIB = [['home', 'Home'], ['view', 'View'], ['section', 'Section'], ['measure', 'Measure'], ['review', 'Comment'], ['all', 'All tools']];

let ribTab, rbId;

function wire_ui_toolbar_5() {
  ribTab = store.get('rib', 'home');
  rbId = null;
  ribEl = document.createElement('div');
}

let ribEl;

 /* the toolbar has no Sheets tab now: sheets live in the side panel's Sheets tab */
function setRib_0(t) {
  ribTab = RIB.some(x => x[0] === t) ? t : 'home'; store.set('rib', ribTab);
  ribEl.innerHTML = RIB.map(([k, l]) => '<button role="tab" data-rib-t="' + k + '" aria-selected="' + (k === ribTab) + '"' + (k === ribTab ? ' class="on"' : '') + '>' + l + '</button>').join('');
  for (const g of barEl.querySelectorAll('.tools>[data-rib]')) g.hidden = !(ribTab === 'all' || g.dataset.rib === '*' || g.dataset.rib === ribTab);
  renderRib(); barH();
}

function wire_ui_toolbar_6() {
  ribEl.addEventListener('click', e => { const b = e.target.closest('[data-rib-t]'); if (b) setRib(b.dataset.ribT); });
}

const rbSheet = () => sheetDocs.find(x => x.id === rbId) || sheetDocs.find(x => x.id === sheetOpen) || (!$('sbs').hidden && sbSheet()) || sbSheets().find(x => x.align) || sbSheets()[0] || null;

const rbGrp = (t, inner) => '<div class="tgp"><div class="tbs rbrow">' + inner + '</div><small>' + t + '</small></div>';

function renderRib() {
  if (!rbHost || rbHost.hidden) return;
  const ae = document.activeElement; if (rbHost.contains(ae) && (ae.type === 'range' || ae.type === 'color' || ae.tagName === 'SELECT')) return;
  const s = rbSheet(), list = sbSheets(), o = (v, l, c) => '<option value="' + esc(v) + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + esc(l) + '</option>';
  if (!s) { rbHost.innerHTML = rbGrp('Sheets', '<span class="mute rbnote">No PDF sheets in this project yet.</span><button class="rbb" data-rb="add">Add PDF…</button>'); return; }
  rbId = s.id; const sh = sheetShow(s), on = sheetsOn.has(s.id), two = !$('sbs').hidden && sb.id === s.id, pmOn = m => (PM.pane === 'sb' || PM.pane === 'alg') && PM.mode === m;
  rbHost.innerHTML =
    rbGrp('Sheet', '<select id="rbsel" aria-label="Sheet">' + (list.includes(s) ? list : [s, ...list]).map(x => o(x.id, (x.number && x.number !== x.name ? x.number + ' ' : '') + sheetLabel(x) + (x.align ? '' : ' (not aligned)'), s.id)).join('') + '</select>' +
      '<button class="rbb' + (on ? ' on' : '') + '" data-rb="on"' + (s.align ? '' : ' disabled title="Align it first"') + '>' + (on ? 'Shown in 3D' : 'Show in 3D') + '</button><button class="rbb" data-rb="align">' + (s.align ? 'Re-align' : 'Align') + '</button><button class="rbb' + (two ? ' on' : '') + '" data-rb="2d" title="Open the sheet beside the model">2D beside</button>') +
    rbGrp('Look', '<label class="rbl">Opacity <input type="range" id="rbop" min="5" max="100" value="' + Math.round(sh.opacity*100) + '"></label><select id="rbmode" aria-label="Line colours">' + o('red', 'One colour', sh.mode) + o('lines', 'Original colours', sh.mode) + o('paper', 'Paper', sh.mode) + '</select>' +
      (sh.mode === 'red' ? '<input type="color" id="rbcol" value="' + esc(sh.color || '#e11d48') + '" title="Line colour" aria-label="Line colour">' : '') + '<button class="rbb' + (!lyPanel.hidden && lyId === s.id ? ' on' : '') + '" data-rb="lay">Layers</button>') +
    (s.align ? rbGrp('Place', '<button class="rbb" data-rb="go">Go to</button><button class="rbb" data-rb="cut" title="Cut the model at the sheet; the sheet moves with the new section">Section here</button><label class="rbl">Moves with ' + linkSel(s, 'id="rblink"') + '</label>') : '') +
    rbGrp('Measure the PDF', '<button class="rbb' + (pmOn('dist') ? ' on' : '') + '" data-rb="meas">Measure</button><button class="rbb' + (pmOn('cal') ? ' on' : '') + '" data-rb="cal">Calibrate</button>');
}

/* ---------- a clear way out: a banner with Stop for every click mode, Esc closes what is open ---------- */
let modeBar;

function wire_ui_toolbar_7() {
  modeBar = document.createElement('div');
}

let mbKey = '';

function endModes() { if (pickFace) { pickFace = false; cv.classList.remove('picking'); } secPrevClear(); if (framePick) stopFramePick(); if (measureMode) setMeasure(null); mbKey = '?'; }

/* ---------- side tabs: models in the scene apart from saved viewpoints ---------- */
let viewPart;

function wire_ui_toolbar_8() {
  viewPart = store.get('viewPart', 'models');
}

function wire_ui_toolbar_9() {
  setRib(ribTab);
}

/* Search, Review and Analyse move from the side panel to the toolbar; their panels still open in the side panel */
const TOOLG = {search: [['find', 'Find items']], review: [['cmts', 'This model'], ['more:dash', 'All comments'], ['more:clash', 'Clashes'], ['more:sketch', 'Sketch'], ['more:timeline', 'Versions'], ['more:share', 'Share']], analyse: [['look', 'Colours'], ['more:qto', 'Quantities'], ['more:takeoff', 'Takeoff'], ['more:cost', 'Cost'], ['more:ids', 'Model check'], ['more:health', 'Model health'], ['more:seq', '4D sequence'], ['more:sched', 'Schedule'], ['more:ovl', 'Site overlay'], ['more:xpl', 'Explode'], ['more:export', 'Export'], ['more:ifcset', 'IFC settings']]};

const TOOLOF = {};

let toolPanel, sideLast, toolLast;

function wire_ui_toolbar_10() {
  toolPanel = null;
  sideLast = 'view';
  toolLast = store.get('toolLast', {});
}

let toolsEl;

function wire_ui_toolbar_11() {
  toolsEl = barEl.querySelector('.tools');
}

function toolMarks_0() { for (const b of toolsEl.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === toolPanel); }

function setRib_1(t) { const f = setRib_0;
  f(t);
  const b = ribEl.querySelector('[data-rib-t="review"]'), n = $('cmtn')?.textContent || ''; if (b && n.trim()) b.insertAdjacentHTML('beforeend', '<span style="color:var(--acc)">' + esc(n) + '</span>');
  toolMarks();
}

function wire_ui_toolbar_12() {
  setRib = setRib_1;
}

function wire_ui_toolbar_13() {
  try { new MutationObserver(() => setRib(ribTab)).observe($('cmtn'), {childList: true, characterData: true, subtree: true}); } catch {}
  setRib(ribTab);
}

function toolMarks_1() { const f = toolMarks_0; f(); for (const b of toolsEl.querySelectorAll('[data-tool="cmp"]')) b.classList.toggle('on', !!cmpBox && !cmpBox.hidden && cmpTab === 'pick'); }

function wire_ui_toolbar_14() {
  toolMarks = toolMarks_1;
  setRib(ribTab);
}

function wire_ui_toolbar_15() {
  /* View tab › Panels: show, hide, float or dock each panel */
  { const g = document.createElement('div'); g.className = 'tgp'; g.dataset.rib = 'view';
    g.innerHTML = '<div class="tbs"><button class="tb" id="pnlbtn" title="Panels: show, hide, float or dock the side tabs and Properties"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M3 9h6"/></svg></button></div><small>Panels</small>';
    barEl.querySelector('.tools').appendChild(g); setRib(ribTab); }
}

function wire_ui_toolbar_16() {
  /* ---------- the model name, version and counts sit in a status bar along the bottom of the 3D view ---------- */
  { const sb = document.createElement('div'); sb.className = 'stb'; sb.id = 'stb'; sb.hidden = barEl.hidden; stage.appendChild(sb);
    sb.appendChild(barEl.querySelector('.title'));
    const sync = () => { sb.hidden = barEl.hidden; stage.style.setProperty('--stbh', (sb.hidden ? 0 : sb.offsetHeight) + 'px'); barH(); };
    new MutationObserver(sync).observe(barEl, {attributes: true, attributeFilter: ['hidden']}); new ResizeObserver(sync).observe(sb); sync(); }
}

/* the ⚙ sits at the right end of the toolbar's tab row, and in the side panel's header (which works with no model open) */
function setRib_2(...a) { const f = setRib_1; const r = f(...a); if (!ribEl.querySelector('.ribset')) ribEl.insertAdjacentHTML('beforeend', '<button class="ribset" title="Settings" aria-label="Settings">' + GEAR + '</button>'); return r; }

function wire_ui_toolbar_17() {
  setRib = setRib_2;
}

function wire_ui_toolbar_18() {
  setRib(ribTab);
}

/* ================= round 13: undo / redo, simpler measurements, section tools, grids group, display groups, view cube menu,
   on-screen tool visibility, two-line axes, better walk, side-tab rail, richer Home and Compare tabs, liquid glass, hover help ================= */
const SVG = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';

const ICN = {
  undo:'<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', redo:'<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  sel:'<path d="M5 3l13 7.5-5.5 1.6L10.5 18z"/>', orb:'<path d="M21 12a9 9 0 11-3-6.7"/><path d="M21 3v5h-5"/>', pan:'<path d="M12 2v20M2 12h20"/><path d="M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>',
  fit:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>', fitsel:'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3M11 8v6M8 11h6"/>',
  hide:'<path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0112 5c6.5 0 10 7 10 7a17.6 17.6 0 01-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  iso:'<path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4"/><path d="M12 7l5 3v5l-5 3-5-3v-5z"/>', show:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  all:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2"/><path d="M8 12l3 3 5-6"/>', none:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2"/>',
  inv:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 21L21 3"/><path d="M12 3v18" opacity=".35"/>', same:'<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M15 17.5h5M17.5 15v5"/>',
  props:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>', tree:'<path d="M5 4h6M5 4v16M5 12h6M5 20h6"/><rect x="13" y="2" width="7" height="4" rx="1"/><rect x="13" y="10" width="7" height="4" rx="1"/><rect x="13" y="18" width="7" height="4" rx="1"/>',
  sets:'<rect x="3" y="5" width="13" height="13" rx="2"/><path d="M8 3h11a2 2 0 012 2v11"/>', rot:'<path d="M12 3a9 9 0 109 9"/><path d="M21 3v6h-6"/>', grid:'<path d="M4 8h16M4 16h16M8 4v16M16 4v16"/><circle cx="8" cy="3" r="1.5"/><circle cx="16" cy="3" r="1.5"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', diff:'<path d="M12 3v18M5 8h4M7 6v4M15 15h4"/><rect x="3" y="3" width="18" height="18" rx="2"/>', copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v9a2 2 0 002 2h3"/>',
  csv:'<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h8"/>', look:'<circle cx="12" cy="12" r="3"/><path d="M3 12h4M17 12h4M12 3v4M12 17v4"/>'};

const tbBtn = (id, ic, label, title, dis) => '<button id="' + id + '" class="tb" title="' + esc(title) + '"' + (dis ? ' disabled' : '') + '>' + SVG(ICN[ic] || (ic.startsWith('<') ? ic : '<path d="' + ic + '"/>')) + '<span>' + label + '</span></button>';

const ribGroup = (rib, inner, label, before) => { const d = document.createElement('div'); d.className = 'tgp'; d.dataset.rib = rib; d.innerHTML = '<div class="tbs">' + inner + '</div><small>' + label + '</small>'; if (before) before.before(d); else toolsEl.appendChild(d); return d; };

/* ================= tool windows never slide under the toolbar (where they could not be grabbed again) ================= */
function keepBelowBar() {
  const bar = document.querySelector('.bar'), st = stage.getBoundingClientRect(); if (!bar) return; const lim = bar.getBoundingClientRect().bottom + 4;
  for (const el of document.querySelectorAll('#secbox, #mkbox, .stage > .fwin, .stage > .svpanel, .isswin')) {
    if (el.hidden || !el.getClientRects().length) continue; const r = el.getBoundingClientRect();
    if (r.top < lim && r.bottom > st.top && getComputedStyle(el).position === 'absolute') { el.style.top = (lim - st.top) + 'px'; el.style.bottom = 'auto'; if (el.id === 'secbox') store.set('secPos', {x:parseInt(el.style.left) || 10, y:lim - st.top}); }
  }
}

function wire_ui_toolbar_19() {
  addEventListener('pointerup', () => setTimeout(keepBelowBar, 30));
  addEventListener('resize', keepBelowBar);
  setInterval(keepBelowBar, 1500);
}

function setRib_3(...a) { const f = setRib_2; const r = f.apply(this, a); try { uniToolBtns(); uniTidyGroups(); } catch (e) { console.warn('unify', e); } return r; }

function wire_ui_toolbar_20() {
  setRib = setRib_3;
}
