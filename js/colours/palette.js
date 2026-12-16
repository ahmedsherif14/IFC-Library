'use strict';
/* colours/palette.js: colour picker pop-up */

let colPop;

function wire_colours_palette() {
  colPop = popNew('colpop', {keep: '.colsw,.mkcolb,[data-mm2="col"]', onClose: () => { colCb = null; }});
  colPop.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) colDone(b.dataset.c); });
  colPop.addEventListener('change', e => { if (e.target.type === 'color') colDone(e.target.value); });
}

let colCb = null;

function colPick(anchor, cur, cb, deflt) {
  colCb = cb; const rec = store.get('colRecent', []);
  const sw = c => '<button class="csw' + (cur && c.toLowerCase() === String(cur).toLowerCase() ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" title="' + c + '" aria-label="' + c + '"></button>';
  colPop.innerHTML = '<h4>Colour</h4><div class="cgrid">' + MK_PAL.map(sw).join('') + '</div>' + (rec.length ? '<h4>Recent</h4><div class="cgrid">' + rec.map(sw).join('') + '</div>' : '') +
    '<div class="crow">' + (deflt ? '<button data-c="">' + esc(deflt) + '</button>' : '') + '<label class="cmore">More… <input type="color" value="' + esc(cur || '#ff2e7e') + '"></label></div>';
  popUnder(colPop, anchor);
}

function colDone(c) { if (c) store.set('colRecent', [c, ...store.get('colRecent', []).filter(x => x !== c)].slice(0, 8)); const cb = colCb; popClose(colPop); cb?.(c); }

/* ================= one colour picker for the whole app =================
   Every <input type="color"> (folder colours, Colours tab, grids, display background, sections, sheet layers, menus, …)
   is shown as a small swatch that opens the palette pop-up above. The input stays in the page, hidden, so each tool's own
   input / change handlers keep working: picking a colour sets its value and fires both events. */
function colUpgrade(i) {
  if (i.dataset.colup || i.closest('.colpop')) return; i.dataset.colup = '1';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'colsw';
  b.title = i.title || i.closest('[title]')?.title || i.getAttribute('aria-label') || 'Colour'; b.setAttribute('aria-label', b.title);
  i.classList.add('colhid'); i.after(b); colSync(i);
}

function colSync(i) { const b = i.nextElementSibling; if (b?.classList.contains('colsw')) { b.style.setProperty('--c', i.value); b.disabled = i.disabled; } }

function colOpenFor(i) {
  const b = i.nextElementSibling?.classList.contains('colsw') ? i.nextElementSibling : i;
  colPick(b, i.value, c => { if (!c || c === i.value) return; i.value = c; colSync(i); i.dispatchEvent(new Event('input', {bubbles:true})); i.dispatchEvent(new Event('change', {bubbles:true})); });
}

function wire_colours_palette_2() {
  const scan = root => { if (root.nodeType !== 1) return; if (root.matches?.('input[type=color]')) colUpgrade(root); root.querySelectorAll?.('input[type=color]').forEach(colUpgrade); };
  scan(document.body);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) scan(n); }).observe(document.body, {childList:true, subtree:true});
  /* a click on the swatch, or on a label around the hidden input, opens the palette instead of the browser's picker */
  document.addEventListener('click', e => {
    const sw = e.target.closest('.colsw'), lab = !sw && e.target.closest('label'), i = sw ? sw.previousElementSibling : lab?.querySelector('input[data-colup]');
    if (!i || i.tagName !== 'INPUT' || i.type !== 'color' || i.disabled) return;
    e.preventDefault(); e.stopPropagation(); colOpenFor(i);
  }, true);
  document.addEventListener('input', e => { if (e.target.dataset?.colup) colSync(e.target); }, true);
}
