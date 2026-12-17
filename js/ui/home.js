'use strict';
/* ui/home.js: Home toolbar tab */

function wire_ui_home() {
  /* ================= Home tab: undo, selection tools, clearer icons, panels ================= */
  { const nav = $('m-sel').closest('.tgp');
    ribGroup('home', tbBtn('h-undo', 'undo', 'Undo', 'Undo (Ctrl+Z): hide, isolate, sections, measurements, moves and colour overrides', true) + tbBtn('h-redo', 'redo', 'Redo', 'Redo (Ctrl+Y)', true), 'Edit', nav);
    const set = (id, ic, label, title) => { const b = $(id); if (!b) return; const svg = b.querySelector('svg'); if (svg) svg.outerHTML = SVG(ICN[ic]); const sp = b.querySelector('span'); if (sp && label) sp.textContent = label; if (title) b.title = title; };
    set('m-sel', 'sel', null, 'Select: click an item, drag a box to select many (left to right: inside the box, right to left: touching it)'); set('m-orb', 'orb', null, 'Orbit with the left mouse button (Shift + middle-drag works in any mode)'); set('m-pan', 'pan', null, 'Pan with the left mouse button (middle-drag works in any mode)');
    set('fit', 'fit', 'Fit all', 'Zoom to fit everything (double-click the middle button)'); set('fitsel', 'fitsel', 'Zoom sel', 'Zoom to the selection (F)');
    set('hide', 'hide', 'Hide', 'Hide the selected items (H or Ctrl+H)'); set('iso', 'iso', 'Isolate', 'Hide everything except the selection; press again to show the rest (I or Ctrl+I)'); set('reset', 'show', 'Show all', 'Show everything again: undo hide, isolate and class filters (R or Ctrl+Shift+H)');
    const vis = $('hide').closest('.tgp');
    ribGroup('home', tbBtn('hs-all', 'all', 'All', 'Select everything visible (Ctrl+A). Drag in the view: left to right selects what is inside, right to left what it touches; Alt+drag works in Orbit and Pan too') + tbBtn('hs-none', 'none', 'None', 'Clear the selection (Esc)') + tbBtn('hs-inv', 'inv', 'Invert', 'Select what is visible and not selected, and drop the rest') + tbBtn('hs-same', 'same', 'Same ▾', 'Select all items with the same class, type, name, material or storey as the selection'), 'Selection', vis);
    { const old = $('pnlbtn')?.closest('.tgp'), pg = ribGroup('view', tbBtn('hp-props', 'props', 'Properties', 'Show the Properties tab') + tbBtn('hp-tree', 'tree', 'Tree', 'Show the selection tree') + tbBtn('hp-sets', 'sets', 'Sets', 'Show saved sets'), 'Panels', old);
      if (old) { pg.querySelector('.tbs').prepend($('pnlbtn')); old.remove(); } }   // View › Panels is the one place to show panels
  }
  $('h-undo').onclick = undo;
  $('h-redo').onclick = redo;
  $('hs-all').onclick = () => { const k = visibleViewKeys(); setSel(k); toast(k.length + ' selected'); };
  $('hs-none').onclick = () => setSel([]);
  $('hs-inv').onclick = () => { const k = visibleViewKeys().filter(x => !sel.has(x)); setSel(k); toast(k.length + ' selected'); };
  $('hs-same').onclick = e => { if (!sel.size) return toast('Select an item first'); const r = $('hs-same').getBoundingClientRect(); sameMenu(r.left, r.bottom + 4); };
  $('hp-props').onclick = () => zShow('props');
  $('hp-tree').onclick = () => zShow('tree');
  $('hp-sets').onclick = () => zShow('search');   // sets live in the Search tab
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'a' && !typing() && views.length && document.activeElement?.closest?.('.side,.fwin') == null) { e.preventDefault(); $('hs-all').click(); } });
}

function wire_ui_home_2() {
  tipEl.className = 'tip';
  tipEl.hidden = true;
  document.body.appendChild(tipEl);
  document.addEventListener('pointerover', e => {
    const b = e.target.closest?.('.bar .tb, .bar .rbb, .bar .tsel, .cube, #home, .zmore, #rail button'); if (!b || b === tipFor) return;
    tipFor = b; clearTimeout(tipT); tipEl.hidden = true;
    if (!b.title && !b.dataset.tip) return;
    const t = tipParse(b); if (!t.desc && !t.key) return;
    tipT = setTimeout(() => {
      if (tipFor !== b || !b.isConnected) return;
      tipEl.innerHTML = (t.label ? '<b>' + esc(t.label) + '</b>' : '') + (t.desc ? '<span>' + esc(t.desc) + '</span>' : '') + (t.key ? '<span class="tipk">' + t.key.split(/\s+or\s+/).map(k => '<kbd>' + esc(k) + '</kbd>').join(' or ') + '</span>' : '');
      tipEl.hidden = false; const r = b.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      let top = r.bottom + 8; if (top + h > innerHeight - 6) top = r.top - h - 8;
      tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width/2 - w/2)) + 'px'; tipEl.style.top = top + 'px';
    }, 450);
  });
  document.addEventListener('pointerout', e => { if (tipFor && !tipFor.contains(e.relatedTarget)) { tipFor = null; clearTimeout(tipT); tipEl.hidden = true; } });
  addEventListener('pointerdown', () => { clearTimeout(tipT); tipEl.hidden = true; }, true);
}
