'use strict';
/* ui/popmenu.js: the one pop-up menu used everywhere (⋯ menus, right-click menus, drop-down menus).
   popNew(cls, {keep, onClose, bare}) makes the menu element once (class "zpop <cls>"; bare: no menu look, for a
   small settings pop-over such as View > Panels that only shares the open / close behaviour).
   popAt(m, x, y, {right, below}) shows it at a point, kept inside the window.
   popUnder(m, btn, {right}) shows it under a button (right: its right edge lines up with the button's).
   popToggle(m, btn, fill, how) opens it under the button, or closes it when it is already open.
   popClose(m) hides it. A click outside a menu or Esc closes it; `keep` is a selector whose clicks do not
   close it (usually the button that opens it, so that button can toggle it). Menus stack: a click inside a menu
   opened later (e.g. the colour palette from a ⋯ menu) keeps the earlier one open, and Esc closes only the top one. */

const POPS = new Set();
let popSeq = 0;

function popNew(cls, opt = {}) {
  const m = document.createElement('div');
  m.className = (opt.bare ? '' : 'zpop ') + (cls || '');
  m.hidden = true;
  m.setAttribute('role', 'menu');
  m._pop = opt;
  document.body.appendChild(m);
  POPS.add(m);
  return m;
}

function popAt(m, x, y, how = {}) {
  if (m.hidden) m._t = ++popSeq;
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(6, Math.min(innerWidth - w - 6, how.right ? x - w : x)) + 'px';
  m.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px';
}

function popUnder(m, btn, how = {}) {
  const r = btn.getBoundingClientRect();
  popAt(m, how.right ? r.right : r.left, r.bottom + 4, how);
}

function popToggle(m, btn, fill, how) {
  if (!m.hidden) return popClose(m);
  popUnder(m, btn, how);
  if (fill) { fill(); popUnder(m, btn, how); }
}

function popClose(m) {
  if (!m || m.hidden) return;
  m.hidden = true;
  m._pop?.onClose?.();
}

function wire_ui_popmenu() {
  addEventListener('pointerdown', e => {
    const open = [...POPS].filter(m => !m.hidden), inT = Math.max(0, ...open.filter(m => m.contains(e.target)).map(m => m._t));
    for (const m of open) if (m._t > inT && !m.contains(e.target) && !(m._pop.keep && e.target.closest?.(m._pop.keep))) popClose(m);
  }, true);
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const top = [...POPS].filter(m => !m.hidden).sort((a, b) => b._t - a._t)[0];
    if (top) { popClose(top); e.stopImmediatePropagation(); }
  }, true);
}
