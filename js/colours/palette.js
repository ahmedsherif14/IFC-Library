'use strict';
/* colours/palette.js: colour picker pop-up */

let colPop;

function wire_colours_palette() {
  colPop = document.createElement('div');
}

let colCb = null;

function colPick(anchor, cur, cb, deflt) {
  colCb = cb; const rec = store.get('colRecent', []);
  const sw = c => '<button class="csw' + (cur && c.toLowerCase() === String(cur).toLowerCase() ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" title="' + c + '" aria-label="' + c + '"></button>';
  colPop.innerHTML = '<h4>Colour</h4><div class="cgrid">' + MK_PAL.map(sw).join('') + '</div>' + (rec.length ? '<h4>Recent</h4><div class="cgrid">' + rec.map(sw).join('') + '</div>' : '') +
    '<div class="crow">' + (deflt ? '<button data-c="">' + esc(deflt) + '</button>' : '') + '<label class="cmore">More… <input type="color" value="' + esc(cur || '#ff2e7e') + '"></label></div>';
  colPop.hidden = false; const r = anchor.getBoundingClientRect(), w = colPop.offsetWidth, h = colPop.offsetHeight;
  colPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px'; colPop.style.top = Math.max(6, Math.min(innerHeight - h - 6, r.bottom + 4)) + 'px';
}

function colDone(c) { if (c) store.set('colRecent', [c, ...store.get('colRecent', []).filter(x => x !== c)].slice(0, 8)); const cb = colCb; colCb = null; colPop.hidden = true; cb?.(c); }
