'use strict';
/* ui/zones.js: tab strips and zones (older docking layer the tree builds on) */

let zoneOf = zoneOf_0;

let zApply = zApply_0;

let zBadges = zBadges_0;

let zShow = zShow_0;

let zMove = zMove_0;

/* ================= side panel: two tab strips; any tab goes in either strip, floats over the 3D view, or hides ================= */
const ZK = ['library', 'models', 'viewpoints', 'tree', 'sheets', 'search', 'sets', 'comments', 'colours', 'analyse', 'props', 'selection'];

let Z;

function wire_ui_zones() {
  Z = store.get('zones2', null);
  if (!Z || !Array.isArray(Z.A) || !Array.isArray(Z.B)) Z = {A:['library', 'models', 'viewpoints', 'tree', 'sheets', 'search', 'sets', 'comments', 'colours', 'analyse'], B:['props', 'selection'], actA:'library', actB:'props', split:store.get('split', 0.58)};
  Z.A = Z.A.filter(k => ZK.includes(k));
  Z.B = Z.B.filter(k => ZK.includes(k) && !Z.A.includes(k));
  for (const k of ZK) if (!Z.A.includes(k) && !Z.B.includes(k)) (k === 'props' || k === 'selection' ? Z.B : Z.A).push(k);
  zWrap = document.createElement('div');
  zWrap.id = 'zones';
  zWrap.innerHTML = ['A', 'B'].map(z => '<div class="zone" id="z' + z + '"><div class="zhd"><div class="zstrip" data-z="' + z + '" role="tablist" aria-label="' + (z === 'A' ? 'Top' : 'Bottom') + ' tabs"></div><button class="zmore" data-zm="' + z + '" title="All panels: show, move, float or hide" aria-label="All panels">⋯</button></div><div class="zbody" data-z="' + z + '"></div></div>').join('<div id="zsplit" title="Drag to resize"></div>');
  $('browser').before(zWrap);
  document.body.classList.add('zl');
}

const zSave = () => store.set('zones2', Z);

function zoneOf_0(k) { return Z.A.includes(k) ? 'A' : Z.B.includes(k) ? 'B' : null; }

let zWrap;

const zBody = z => zWrap.querySelector('.zbody[data-z="' + z + '"]');

const zPhone = () => document.body.classList.contains('phone');

const zAvail = k => k === 'library' || views.length > 0;

function zList(z) { const l = z === 'A' ? (zPhone() ? [...Z.A, ...Z.B] : Z.A) : (zPhone() ? [] : Z.B); return l.filter(k => zAvail(k) && pOf(k) && pMode(k) === 'dock'); }

function zLabel(k) {
  const t = pOf(k)?.t || k, c = k === 'comments' ? ($('cmtn')?.textContent || '').trim() : k === 'selection' && sel.size ? String(sel.size) : '';
  return esc(t) + (c ? '<em>' + esc(c) + '</em>' : '');
}

let zBusy = false;

function zApply_0() {
  if (zBusy) return; zBusy = true;
  try {
    for (const z of ['A', 'B']) {
      const list = zList(z), body = zBody(z), strip = zWrap.querySelector('.zstrip[data-z="' + z + '"]');
      let act = zPhone() && z === 'A' ? (list.includes(Z.actA) ? Z.actA : list.includes(Z.actB) ? Z.actB : null) : Z['act' + z]; if (!list.includes(act)) act = list[0] || null;
      $('z' + z).hidden = !list.length;
      for (const k of list) for (const id of pOf(k).els) { const el = $(id); if (!el) continue; if (el.parentElement !== body) body.appendChild(el); el.hidden = k !== act; }
      if (act === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; }
      const html = list.map(k => '<button data-zk="' + k + '" draggable="true" role="tab" aria-selected="' + (k === act) + '"' + (k === act ? ' class="on"' : '') + ' title="Drag along the strip, to the other strip, or onto the 3D view. Right-click for options.">' + zLabel(k) + '</button>').join('');
      if (strip.innerHTML !== html) strip.innerHTML = html;
      const b = strip.querySelector('.on'); if (b) { if (b.offsetLeft < strip.scrollLeft) strip.scrollLeft = b.offsetLeft - 8; else if (b.offsetLeft + b.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = b.offsetLeft + b.offsetWidth - strip.clientWidth + 8; }
      zWrap.dataset['cur' + z] = act || '';
    }
    for (const p of PANELS) { if (!ZK.includes(p.k)) continue; const z = zPhone() ? 'A' : zoneOf(p.k) || 'A';
      for (const id of p.els) { const h = pHome.get(id); if (h) { h.parent = zBody(z); h.next = null; } const el = $(id); if (el && pMode(p.k) === 'dock' && !zAvail(p.k) && el.closest('#zones')) el.hidden = true; } }
    const both = !$('zA').hidden && !$('zB').hidden; $('zsplit').hidden = !both;
    $('zA').style.flex = both ? Z.split + ' 1 0' : '1 1 0'; $('zB').style.flex = both ? (1 - Z.split) + ' 1 0' : '1 1 0';
  } finally { zBusy = false; }
}

function zBadges_0() { for (const k of ['comments', 'selection']) { const b = zWrap.querySelector('[data-zk="' + k + '"]'); if (b) { const h = zLabel(k); if (b.innerHTML !== h) b.innerHTML = h; } } }

function zRefresh(k) { const p = pOf(k); if (p) pRefresh(p); }

function zShow_0(k) {
  const p = pOf(k); if (!p) return;
  if (k === 'models' || k === 'viewpoints') { viewPart = k === 'viewpoints' ? 'vp' : 'models'; store.set('viewPart', viewPart); }
  const m = pMode(k);
  if (m === 'hide') return pSet(k, 'dock');
  if (m === 'float') { pFront(k); return pRefresh(p); }
  let z = zoneOf(k); if (!z) { Z.A.push(k); z = 'A'; }
  Z['act' + z] = k; if (zPhone()) Z.actA = k; zSave(); zApply(); zRefresh(k);
}

function zMove_0(k, z, before) {
  Z.A = Z.A.filter(x => x !== k); Z.B = Z.B.filter(x => x !== k);
  const L = Z[z], i = before ? L.indexOf(before) : -1; if (i < 0) L.push(k); else L.splice(i, 0, k);
  Z['act' + z] = k; zSave();
  if (pMode(k) !== 'dock') pSet(k, 'dock'); else { zApply(); zRefresh(k); }
}

/* every way of opening a panel goes through the strips */
const T2K = {models:'library', view:'models', viewpoints:'viewpoints', tree:'tree', sheets:'sheets', find:'search', cmts:'comments', look:'colours', more:'analyse', props:'props', sel:'selection', sets:'sets'};

function wire_ui_zones_2() {
  pTabs = false;
  store.set('ptabs', false);
  propsTabOn = false;
  ptApply();
}

function wire_ui_zones_3() {
  try { new MutationObserver(zBadges).observe($('cmtn'), {childList:true, characterData:true, subtree:true}); } catch {}
  /* strip: click, right-click, wheel, drag */
  zWrap.addEventListener('click', e => {
    const b = e.target.closest('[data-zk]'); if (b) { if (document.body.classList.contains('side-min')) window.__sideSize?.('normal'); return zShow(b.dataset.zk); }
    const m = e.target.closest('[data-zm]'); if (m) { e.stopPropagation(); const r = m.getBoundingClientRect(); zMenu(m.dataset.zm, null, r.right, r.bottom); }
  });
  zWrap.addEventListener('contextmenu', e => { const b = e.target.closest('[data-zk]'); if (!b) return; e.preventDefault(); zMenu(b.closest('.zstrip').dataset.z, b.dataset.zk, e.clientX, e.clientY); });
  zWrap.querySelectorAll('.zstrip').forEach(st => st.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && st.scrollWidth > st.clientWidth) { st.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive:false}));
  zWrap.addEventListener('dragstart', e => { const b = e.target.closest?.('[data-zk]'); if (!b) return; zDrag = b.dataset.zk; e.dataTransfer.setData('text/x-panel', zDrag); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => document.body.classList.add('zdrag'), 0); });
  addEventListener('dragend', () => { zDrag = null; document.body.classList.remove('zdrag'); zClr(); });
  zWrap.addEventListener('dragover', e => { if (!e.dataTransfer.types.includes('text/x-panel')) return; const zEl = e.target.closest('.zone'); if (!zEl) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; zClr(); const b = e.target.closest('[data-zk]'); if (b && b.dataset.zk !== zDrag) b.classList.add('zdropb'); else zEl.classList.add('zdropz'); });
  zWrap.addEventListener('drop', e => {
    const k = e.dataTransfer.getData('text/x-panel'), zEl = e.target.closest('.zone'); if (!k || !zEl || !pOf(k)) return;
    e.preventDefault(); e.stopPropagation(); document.body.classList.remove('zdrag'); zClr();
    const b = e.target.closest('[data-zk]'); zMove(k, zEl.id.slice(1), b && b.dataset.zk !== k ? b.dataset.zk : null);
  });
  dragger($('zsplit'), e => { const r = zWrap.getBoundingClientRect(), row = getComputedStyle(zWrap).flexDirection === 'row'; Z.split = Math.max(0.12, Math.min(0.88, row ? (e.clientX - r.left)/r.width : (e.clientY - r.top)/r.height)); zSave(); zApply(); });
  zPop = document.createElement('div');
  zPop.className = 'zpop';
  zPop.hidden = true;
  document.body.appendChild(zPop);
  zPop.addEventListener('click', e => {
    const b = e.target.closest('[data-zp]'); if (!b || b.disabled) return; const a = b.dataset.zp, k = b.dataset.k; zPop.hidden = true;
    if (a === 'move') zMove(k, b.dataset.z);
    else if (a === 'here') { if (zoneOf(k) === b.dataset.z || zPhone()) { if (pMode(k) !== 'dock') pSet(k, 'dock'); else zShow(k); } else zMove(k, b.dataset.z); }
    else if (a === 'float') pSet(k, 'float');
    else if (a === 'hide') pSet(k, 'hide');
    else if (a === 'reset') zReset();
  });
  addEventListener('pointerdown', e => { if (!zPop.hidden && !zPop.contains(e.target)) zPop.hidden = true; }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !zPop.hidden) { zPop.hidden = true; e.stopImmediatePropagation(); } }, true);
  setDlg.addEventListener('click', e => { if (e.target.closest('button[data-sset="preset"]')) zReset(); });
  zApply();
  zRefresh(zWrap.dataset.curA);
  zRefresh(zWrap.dataset.curB);
  { const f = renderer.render.bind(renderer);
    renderer.render = function (sc, c) {
      if (!secPxT && secHG.children.length && secPxRef) {
        const w = secWpp(controls.target);
        if (!secTgtRef) secTgtRef = controls.target.clone();
        else if (secTgtRef.distanceTo(controls.target) > w * Math.max(80, cv.clientHeight * 0.25)) { secTgtRef.copy(controls.target); secPxT = setTimeout(() => { secPxT = 0; drawSecHandles(); }, 120); }
      }
      return f(sc, c);
    }; }
  /* ---------- where to turn the working axes: also on the Measure tab and in Settings ---------- */
  { const a = $('ms-angle'); if (a) a.insertAdjacentHTML('afterend', '<button id="ms-axes" class="tb" title="Project axes: turn the X, Y, Z used for dimensions, moves and the view cube (View only)"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><path d="M5 19V5" stroke="#2563eb"/><path d="M5 19h14" stroke="#e5484d"/><path d="M5 19l8-8" stroke="#2f9e44"/></svg><span>Axes</span></button>'); }
  document.addEventListener('click', e => { if (e.target.closest?.('#ms-axes,[data-axes]')) { e.preventDefault(); setDlg.hidden = true; $('frbtn').click(); } });
}

let zDrag = null;

const zClr = () => zWrap.querySelectorAll('.zdropb,.zdropz').forEach(x => x.classList.remove('zdropb', 'zdropz'));

/* menu: every panel, with where it is and quick moves */
let zPop;

function zMenu_0(z, k, x, y) {
  const other = z === 'A' ? 'B' : 'A', nm = q => esc(pOf(q)?.t || q), where = q => { const m = pMode(q); return m === 'float' ? 'floating' : m === 'hide' ? 'hidden' : zPhone() ? '' : zoneOf(q) === 'A' ? 'top' : 'bottom'; };
  let h = '';
  if (k) h += '<h4>' + nm(k) + '</h4>' + (zPhone() ? '' : '<button data-zp="move" data-k="' + k + '" data-z="' + other + '">Move to the ' + (other === 'A' ? 'top' : 'bottom') + ' strip</button>') + '<button data-zp="float" data-k="' + k + '">Float over the 3D view</button><button data-zp="hide" data-k="' + k + '">Hide</button><hr>';
  h += '<h4>All panels' + (zPhone() ? '' : ' · click to show in the ' + (z === 'A' ? 'top' : 'bottom') + ' strip') + '</h4>' + ZK.filter(q => pOf(q)).map(q => '<div class="zr"><button data-zp="here" data-k="' + q + '" data-z="' + z + '"' + (zAvail(q) ? '' : ' disabled title="Open a model first"') + '>' + nm(q) + '<span class="zst">' + where(q) + '</span></button>' + (pMode(q) !== 'float' ? '<button class="ic" data-zp="float" data-k="' + q + '" title="Float">⧉</button>' : '') + (pMode(q) !== 'hide' ? '<button class="ic" data-zp="hide" data-k="' + q + '" title="Hide">✕</button>' : '') + '</div>').join('') +
    '<hr><button data-zp="reset">Reset the layout</button>';
  zPop.innerHTML = h; zPop.hidden = false;
  const w = zPop.offsetWidth, hh = zPop.offsetHeight; zPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - (k ? 0 : w))) + 'px'; zPop.style.top = Math.max(6, Math.min(innerHeight - hh - 6, y + 4)) + 'px';
}

function zReset() { Z = {A:['library', 'models', 'viewpoints', 'tree', 'sheets', 'search', 'sets', 'comments', 'colours', 'analyse'], B:['props', 'selection'], actA:'library', actB:'props', split:0.58}; zSave(); pLay = {}; pSave(); document.querySelectorAll('.fwin').forEach(w => w.hidden = true); pApply(); zApply(); renderPnl?.(); toast('Layout reset'); }

function zApply_1(...a) { const f = zApply_0; const r = f(...a); railRender(); return r; }

function wire_ui_zones_4() {
  zApply = zApply_1;
}

function zApply_2(...a) { const f = zApply_1; const r = f(...a); try { zDirApply(); } catch {} return r; }

function wire_ui_zones_5() {
  zApply = zApply_2;
}

function zApply_3(...a) { const f = zApply_2; const r = f(...a); for (const T of TOOLW) if (pMode(T.k) === 'hide') { const h = $('tw-' + T.k); if (h) h.hidden = true; } return r; }

function wire_ui_zones_6() {
  zApply = zApply_3;
  zShow = zShow_1;
}

/* opening a tool's tab or window from a strip or menu shows its window even after ✕ */
function zShow_1(k) { const f = zShow_0; if (twOf(k) && pMode(k) === 'float') { twShut.delete(k); const w = fwEl(pOf(k)); w.hidden = false; pFront(k); return; } return f(k); }

function wire_ui_zones_7() {
  zApply();
}

/* ================= the side code's entry points now go through the tree ================= */
let zApplyOld;

function wire_ui_zones_8() {
  zApplyOld = zApply;
  zApply = zApply_4;
}

function zApply_4(...a) { if (dkMode()) return zApplyOld(...a); try { dkRender(); } catch (err) { console.error('dock', err); } }

function zShow_2(k) { const f = zShow_1;
  if (dkLegacy() || !pOf(k) || pMode(k) !== 'dock') return f(k);
  if (k === 'models' || k === 'viewpoints') { viewPart = k === 'viewpoints' ? 'vp' : 'models'; store.set('viewPart', viewPart); }
  let x = dkFind(k); if (!x) { dkAddL(k); x = dkFind(k); }
  x.g.act = k; dkRender(); zRefresh(k);
}

function wire_ui_zones_9() {
  zShow = zShow_2;
  zoneOf = zoneOf_1;
  zMove = zMove_1;
  zBadges = zBadges_1;
}

function zoneOf_1(k) { return dkFind(k) ? 'A' : null; }

function zMove_1(k, z, before) { const f = zMove_0;
  if (dkLegacy()) return f(k, z, before);
  dkRemove(k);
  if (z === 'R' || z === 'B') { const g = dkFirst(z); if (g) { g.tabs.push(k); g.act = k; } else D[z] = dkG([k]); }
  else { const gs = dkGroups().filter(x => x.s === 'L'), g = (z === 'B' ? gs[gs.length - 1] : gs[0])?.g; if (g) { const i = before ? g.tabs.indexOf(before) : -1; if (i < 0) g.tabs.push(k); else g.tabs.splice(i, 0, k); g.act = k; } else D.L = dkG([k]); }
  dkDone(k);
}

function zBadges_1() { const f = zBadges_0; f(); for (const k of ['comments', 'selection']) document.querySelectorAll('.dkstrip [data-dkt="' + k + '"]').forEach(b => { const h = zLabel(k); if (b.innerHTML !== h) b.innerHTML = h; }); }

/* opening a panel from a button or the toolbar while folded slides it out (only when you asked for it, not on its own) */
function zShow_3(k) { const f = zShow_2;
  if (dkMin() && pOf(k) && pMode(k) === 'dock' && dkFind(k)?.s === 'L') {
    const x = dkFind(k); x.g.act = k;
    if (!dkPins.has(k) && performance.now() - dkUserT < 600) dkFly = k;
    dkSig = {}; dkRender(); zRefresh(k); return;
  }
  return f(k);
}

function wire_ui_zones_10() {
  zShow = zShow_3;
}

/* ================= round 22: scrolling tabs, the fold button, the tab list, tools that always come back ================= */
function zMenu(...a) { const f = zMenu_0; zPop.classList.remove('dkmenu'); return f(...a); }
