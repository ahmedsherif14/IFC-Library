'use strict';
/* ui/dock-menus.js: dock menus, View > Panels, auto-hide side tabs, scrolling tabs */

/* ================= menus: right-click a tab, or ⋯ on a group ================= */
function dkMenu(k, gid, x, y) {
  let h = '';
  if (k) { const nm = esc(pOf(k)?.t || k), cur = pMode(k) === 'float' ? 'float' : dkFind(k)?.s, it = (a, ic, l) => '<button class="dkmi' + (cur === a ? ' cur' : '') + '" data-dkm="' + a + '" data-k="' + k + '"' + (cur === a ? ' disabled' : '') + '><span class="dkmic">' + ic + '</span>' + l + (cur === a ? '<span class="zst">here now</span>' : '') + '</button>';
    h += '<h4>' + nm + '</h4>' + (dkMin() ? (dkPins.has(k) ? '<button class="dkmi" data-dkm="unpin" data-k="' + k + '"><span class="dkmic">📌</span>Unpin (fold it away)</button>' : '<button class="dkmi" data-dkm="pin" data-k="' + k + '"><span class="dkmic">📌</span>Pin open in the side panel</button>') + '<hr>' : '') + it('L', '◧', 'Side panel') + it('R', '◨', 'Right of the 3D view') + it('B', '⬓', 'Bottom of the 3D view') + it('float', '❐', 'Float over the 3D view') + '<hr>' + it('hide', '✕', 'Hide') + '<p class="mute dkmnote">Show hidden panels from View › Panels.</p>'; }
  zPop.innerHTML = h; zPop.hidden = false; zPop.classList.add('dkmenu');
  const w = zPop.offsetWidth, hh = zPop.offsetHeight; zPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - (k ? 0 : w))) + 'px'; zPop.style.top = Math.max(6, Math.min(innerHeight - hh - 6, y + 4)) + 'px';
}

function wire_ui_dock_menus() {
  document.addEventListener('contextmenu', e => { const b = e.target.closest('.dkstrip [data-dkt]'); if (!b) return; e.preventDefault(); dkMenu(b.dataset.dkt, b.closest('.dkg').dataset.g, e.clientX, e.clientY); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-dkmore]'); if (!b) return; e.stopPropagation(); const x = dkGid(b.closest('.dkg').dataset.g), k = x?.g.act; if (!k) return; const r = b.getBoundingClientRect(); dkMenu(k, null, r.right - 220, r.bottom); });
  zPop.addEventListener('click', e => {
    const b = e.target.closest('[data-dkm]'); if (!b || b.disabled) return; e.stopImmediatePropagation(); zPop.hidden = true;
    const a = b.dataset.dkm, k = b.dataset.k;
    if (a === 'float') pSet(k, 'float'); else if (a === 'hide') pSet(k, 'hide');
    else if (a === 'L' || a === 'R' || a === 'B') { dkRemove(k); if (a === 'L') dkAddL(k); else if (D[a]) { const g = dkFirst(a); g.tabs.push(k); g.act = k; } else D[a] = dkG([k]); dkDone(k); }
    else if (a === 'here') { const x = dkGid(b.dataset.g); if (!x) return; if (!x.g.tabs.includes(k)) { dkRemove(k); x.g.tabs.push(k); } x.g.act = k; dkDone(k); }
    else if (a === 'reset') dkReset();
    else if (a === 'pin') dkPinAt(k, null);
    else if (a === 'unpin') { dkPins.delete(k); dkPinSave(); dkSig = {}; zApply(); }
  }, true);
}

function dkReset() { { D = {L:null, R:null, B:null}; const A = ZK.filter(q => pOf(q) && !['props', 'selection'].includes(q)); D.L = {t:'s', dir:'col', kids:[dkG(A), dkG(['props', 'selection'].filter(q => pOf(q)))], sz:[0.6, 0.4]}; for (const q of ZK) if (pOf(q) && pMode(q) !== 'dock' && !TOOLW?.some?.(T => T.k === q)) pLay[q] = {...(pLay[q] || {}), mode:'dock'}; pSave(); dkCleanAll(); dkSave(); dkSig = {}; dkPins.clear(); dkPinSave(); pApply(); } }

function wire_ui_dock_menus_2() {
  pnlPop.addEventListener('click', e => {
    const b = e.target.closest('[data-pm2]'), rst = e.target.closest('[data-preset]');
    if (rst && !dkLegacy()) { dkReset(); return; }   // the old reset then runs too
    if (!b) return; e.stopImmediatePropagation(); const k = b.closest('[data-pk]').dataset.pk, v = b.dataset.pm2;
    if (v === 'float') pSet(k, 'float');
    else { dkRemove(k); if (v === 'L') dkAddL(k); else if (D[v]) { const g = dkFirst(v); g.tabs.push(k); g.act = k; } else D[v] = dkG([k]); dkDone(k); }
    renderPnl();
  }, true);
  dkPins = new Set(store.get('dkPins', []));
  dkPinSave = () => store.set('dkPins', [...dkPins]);
  addEventListener('pointerdown', () => { dkUserT = performance.now(); }, true);
  addEventListener('keydown', () => { dkUserT = performance.now(); }, true);
  dkMinBox = document.createElement('div');
  dkMinBox.id = 'dkMin';
  dkMinBox.className = 'dkmin';
  dkMinBox.innerHTML = '<div class="dkrailw"><button class="dkunfold" data-dkunfold title="Open the side panel (Ctrl+\\)" aria-label="Open the side panel"></button><button class="dkrs" data-dkrs="-1" title="Scroll the tabs up" aria-label="Scroll up">▲</button><div class="dkrail" role="tablist" aria-label="Panels"></div><button class="dkrs" data-dkrs="1" title="Scroll the tabs down" aria-label="Scroll down">▼</button></div><div class="dkpins"></div><div class="dkpgrip" title="Drag to change the width"></div>';
  dkSite.L.after(dkMinBox);
  dkFlyEl = document.createElement('div');
  dkFlyEl.id = 'dkFly';
  dkFlyEl.className = 'dkfly';
  dkFlyEl.hidden = true;
  dkFlyEl.innerHTML = '<div class="dkflhd"><b></b><button class="ic" data-dkpin title="Pin: keep it open beside the tabs">' + PIN_SVG + '</button><button class="ic" data-dkfx title="Close (Esc)">✕</button></div><div class="dkflbody"></div><div class="dkfgrip" title="Drag to change the width"></div>';
  document.body.appendChild(dkFlyEl);
  document.documentElement.style.setProperty('--pcw', store.get('dockPW', 360) + 'px');
}

/* ================= folded side panel: auto-hide tabs, like Visual Studio =================
   The side panel folds to a column of tabs. Clicking one slides its panel out over the 3D view; clicking the 3D view, Esc, the
   same tab again or ✕ slides it back. Pin a panel to keep it open beside the tabs (several can be pinned, stacked); a tab that is
   not pinned slides out over the pinned ones. */
let dkPins, dkPinSave;

let dkFly = null, dkUserT = 0;

let dkMinBox;

let dkFlyEl;

function dkMinOwns(k) { return dkMin() && (dkPins.has(k) || dkFly === k) && dkFind(k)?.s === 'L'; }

function dkMinRender() {
  const on = dkMin(); document.body.classList.toggle('dkminon', on);
  if (!on) { dkFlyEl.hidden = true; document.body.classList.remove('dkpinned'); return; }
  const tabs = []; dkWalk(D.L, n => { if (n.t === 'g') { const v = n.tabs.filter(dkVis); if (v.length) tabs.push(v.map(k => [k, n.id])); } });
  const all = tabs.flat().map(x => x[0]), gOfK = Object.fromEntries(tabs.flat()); for (const k of [...dkPins]) if (!all.includes(k)) dkPins.delete(k); if (dkFly && !all.includes(dkFly)) dkFly = null;
  const rail = dkMinBox.querySelector('.dkrail');
  const h = all.map(k => '<button data-dkr="' + k + '" data-dkt="' + k + '" data-g="' + gOfK[k] + '" class="' + (dkPins.has(k) ? 'dkp ' : '') + (dkFly === k ? 'on' : '') + '" title="' + esc(pOf(k).t) + (dkPins.has(k) ? ' (pinned)' : '') + '. Drag to reorder, or out to dock it elsewhere.">' + zLabel(k) + '</button>').join('');
  if (rail.innerHTML !== h) rail.innerHTML = h;
  dkRailOvf();
  /* pinned panels, stacked */
  const pc = dkMinBox.querySelector('.dkpins'), pins = all.filter(k => dkPins.has(k));
  document.body.classList.toggle('dkpinned', pins.length > 0);
  const want = pins.join(','); if (pc.dataset.k !== want) {
    for (const b of pc.querySelectorAll('.dkpbody')) for (const c of [...b.children]) dkPark.appendChild(c);
    pc.innerHTML = pins.map(k => '<section class="dkpsec" data-k="' + k + '"><div class="dkflhd" data-dkdrag="' + k + '" title="Drag to move it like a tab"><b>' + esc(pOf(k).t) + '</b><button class="ic on" data-dkunpin="' + k + '" title="Unpin: it folds back into the tab">' + PIN_SVG + '</button></div><div class="dkpbody"></div></section>').join('');
    pc.dataset.k = want;
  }
  for (const k of pins) { const body = pc.querySelector('.dkpsec[data-k="' + k + '"] .dkpbody'); for (const id of pOf(k).els) { const e = $(id); if (!e) continue; if (e.parentElement !== body) body.appendChild(e); e.hidden = false; } if (k === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; } }
  /* the slide-out */
  if (dkFly && !dkPins.has(dkFly)) {
    const k = dkFly, body = dkFlyEl.querySelector('.dkflbody'); dkFlyEl.querySelector('.dkflhd b').textContent = pOf(k).t; dkFlyEl.querySelector('.dkflhd').dataset.dkdrag = k;
    for (const c of [...body.children]) if (!pOf(k).els.includes(c.id)) dkPark.appendChild(c);
    for (const id of pOf(k).els) { const e = $(id); if (!e) continue; if (e.parentElement !== body) body.appendChild(e); e.hidden = false; }
    if (k === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; }
    const r = dkMinBox.querySelector('.dkrail').getBoundingClientRect(), right = document.body.classList.contains('sp-right'), w = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--pcw')) || 360;
    const fl = right ? r.left - w : r.right, br = barEl.getBoundingClientRect(), top = (br.height && br.left < fl + w && br.right > fl) ? Math.max(r.top, br.bottom) : r.top; /* never under the toolbar */
    Object.assign(dkFlyEl.style, {top:top + 'px', bottom:'0px', left:fl + 'px', width:w + 'px'});
    dkFlyEl.classList.toggle('right', right); dkFlyEl.hidden = false;
  } else { const body = dkFlyEl.querySelector('.dkflbody'); for (const c of [...body.children]) dkPark.appendChild(c); dkFlyEl.hidden = true; }
}

function dkFlyTo(k) { dkFly = k; dkSig = {}; zApply(); if (k) zRefresh(k); }

function wire_ui_dock_menus_3() {
  dkMinBox.addEventListener('click', e => {
    const b = e.target.closest('[data-dkr]'), u = e.target.closest('[data-dkunpin]');
    if (u) { dkPins.delete(u.dataset.dkunpin); dkPinSave(); dkSig = {}; zApply(); return; }
    if (!b) return; const k = b.dataset.dkr, x = dkFind(k); if (x) x.g.act = k;
    if (dkPins.has(k)) { dkFly = null; dkSig = {}; zApply(); dkMinBox.querySelector('.dkpsec[data-k="' + k + '"]')?.scrollIntoView({block:'nearest'}); return; }
    dkFlyTo(dkFly === k ? null : k);
  });
  dkMinBox.addEventListener('contextmenu', e => { const b = e.target.closest('[data-dkr]'); if (!b) return; e.preventDefault(); dkMenu(b.dataset.dkr, null, e.clientX, e.clientY); });
  dkFlyEl.addEventListener('click', e => {
    if (e.target.closest('[data-dkfx]')) return dkFlyTo(null);
    if (e.target.closest('[data-dkpin]') && dkFly) { dkPins.add(dkFly); dkPinSave(); const k = dkFly; dkFly = null; dkSig = {}; zApply(); zRefresh(k); toast(pOf(k).t + ' is pinned. Press its pin again to let it fold away.'); }
  });
  addEventListener('pointerdown', e => { if (dkFly && e.target === cv) dkFlyTo(null); }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && dkFly && !dkDrag) { dkFlyTo(null); } });
}

function wire_ui_dock_menus_4() {
  for (const [cls, el] of [['.dkpgrip', dkMinBox], ['.dkfgrip', dkFlyEl]]) el.querySelector(cls).addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); const g = e.currentTarget; g.setPointerCapture?.(e.pointerId); const right = document.body.classList.contains('sp-right');
    const mv = ev => { const base = el === dkFlyEl ? dkFlyEl.getBoundingClientRect() : dkMinBox.querySelector('.dkpins').getBoundingClientRect(), w = Math.round(Math.max(260, Math.min(760, right ? base.right - ev.clientX : ev.clientX - base.left))); document.documentElement.style.setProperty('--pcw', w + 'px'); store.set('dockPW', w); if (el === dkFlyEl) dkMinRender(); };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', () => g.removeEventListener('pointermove', mv), {once:true}); });
  addEventListener('resize', () => { if (dkFly) dkMinRender(); });
  /* the slide-out follows the toolbar: when the ribbon grows or shrinks it moves down or up so its header never sits under the toolbar */
  try { let bh = 0; new ResizeObserver(() => { const h = barEl.getBoundingClientRect().bottom; if (h === bh) return; bh = h; if (dkFly) dkMinRender(); }).observe(barEl, {box:'border-box'}); } catch {}
  try { new ResizeObserver(dkRailOvf).observe(dkMinBox.querySelector('.dkrail')); } catch {}
  dkMinBox.addEventListener('click', e => {
    if (e.target.closest('[data-dkunfold]')) { e.stopImmediatePropagation(); dkFly = null; window.__sideSize?.('normal'); return; }
    const s2 = e.target.closest('[data-dkrs]'); if (s2) { e.stopImmediatePropagation(); dkMinBox.querySelector('.dkrail').scrollBy({top:+s2.dataset.dkrs * 160, behavior:'smooth'}); }
  }, true);
  document.addEventListener('click', e => {
    const sc = e.target.closest('[data-dksc]'); if (sc) { e.stopPropagation(); sc.closest('.dkhd').querySelector('.dkstrip').scrollBy({left:+sc.dataset.dksc * 160, behavior:'smooth'}); return; }
    const ls = e.target.closest('[data-dklist]'); if (!ls) return; e.stopPropagation();
    const x = dkGid(ls.closest('.dkg').dataset.g); if (!x) return; const r = ls.getBoundingClientRect();
    zPop.innerHTML = '<h4>Tabs in this group</h4>' + x.g.tabs.filter(dkVis).map(k => '<button class="dkmi' + (k === x.g.act ? ' cur' : '') + '" data-dkm="here" data-k="' + k + '" data-g="' + x.g.id + '"><span class="dkmic">' + (k === x.g.act ? '●' : '') + '</span>' + esc(pOf(k).t) + '</button>').join('');
    zPop.classList.add('dkmenu'); zPop.hidden = false;
    const w = zPop.offsetWidth, hh = zPop.offsetHeight; zPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px'; zPop.style.top = Math.max(6, Math.min(innerHeight - hh - 6, r.bottom + 4)) + 'px';
  });
  document.addEventListener('wheel', e => { const st = e.target.closest?.('.dkstrip'); if (st && Math.abs(e.deltaY) > Math.abs(e.deltaX) && st.scrollWidth > st.clientWidth) { st.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive:false});
  document.addEventListener('contextmenu', e => { const b = e.target.closest('.dkrail [data-dkt], [data-dkdrag]'); if (!b) return; e.preventDefault(); dkMenu(b.dataset.dkt || b.dataset.dkdrag, null, e.clientX, e.clientY); });
  addEventListener('resize', () => document.querySelectorAll('.dkstrip').forEach(dkOvf));
  if (typeof twSync === 'function') { const f = twSync; twSync = function (k, fromChange) {
    const T = twOf(k), was = twWas.get(k), r = f(k, fromChange), on = T && !!T.on();
    if (on && was === false && fromChange) {
      const m = pMode(k);
      if (m === 'dock') { if (!dkFind(k)) dkAddL(k); const x = dkFind(k); x.g.act = k; if (dkMin() && x.s === 'L' && !dkPins.has(k)) dkFly = k; dkSig = {}; zApply(); }
      else if (m === 'float') { const w = document.querySelector('.fwin[data-fw="' + k + '"]'); if (w) { w.hidden = false; fwOnScreen(w); pFront(k); } }
    }
    return r;
  }; }
}

function dkRailOvf() { const r = dkMinBox.querySelector('.dkrail'), w = dkMinBox.querySelector('.dkrailw'); if (r && w) w.classList.toggle('ovf', r.scrollHeight > r.clientHeight + 2); }

let dkState = '';

function wire_ui_dock_menus_5() {
  try { new MutationObserver(() => { const st = dkLegacy() + '/' + dkMin(); if (st !== dkState) { dkState = st; document.body.classList.toggle('dkleg', dkLegacy()); if (!dkMin()) dkFly = null; dkSig = {}; zApply(); } }).observe(document.body, {attributes:true, attributeFilter:['class']}); } catch {}
  document.body.classList.toggle('dkleg', dkLegacy());
  dkState = dkLegacy() + '/' + dkMin();
  dkSave();
  rdButtons();
  zApply();
}
