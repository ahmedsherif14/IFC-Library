'use strict';
/* ui/tour.js: a short first-run tour and the "What's new" card (the newest checklist round's items to retest) */

const TOUR = [
  ['.ribtabs', 'Toolbar', 'Pick a tab for its tools. Right-click any button to add it to Quick Access, which shows on every tab.'],
  ['.side', 'Side panel', 'Library, models, viewpoints, tree, search and more. Drag a tab onto the 3D view to float it.'],
  ['#cv', '3D view', 'Left-drag to select, right-drag or Orbit to turn, wheel to zoom. The cube turns the view.'],
  ['#stb', 'Status bar', 'The open model and version, what is selected, the units, the tool and the snapping.'],
  ['.ribset', 'Settings and Ctrl+K', 'Settings has a search box. Press Ctrl+K anywhere to find any command, panel or setting.'],
];
let tourEl, tourAt = 0, wnEl;

function tourShow(i) {
  tourAt = i; const s = TOUR[i]; if (!s) return tourEnd();
  const t = document.querySelector(s[0]);
  if (!t || !t.getClientRects().length) return tourShow(i + 1);
  document.querySelectorAll('.tourhi').forEach(e => e.classList.remove('tourhi')); t.classList.add('tourhi');
  tourEl.innerHTML = '<div class="tourn">' + (i + 1) + ' of ' + TOUR.length + '</div><b>' + esc(s[1]) + '</b><p>' + esc(s[2]) + '</p><div class="row"><button data-tour="skip">Skip</button><button data-tour="next" class="on">' + (i === TOUR.length - 1 ? 'Done' : 'Next') + '</button></div>';
  tourEl.hidden = false;
  const r = t.getBoundingClientRect(), w = tourEl.offsetWidth, h = tourEl.offsetHeight;
  let x = r.left + Math.min(r.width, 280) / 2 - w / 2, y = r.bottom + 10;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 10);
  if (r.height > innerHeight * 0.6) { y = r.top + 40; x = r.width > w + 40 ? r.left + 20 : r.right + 10; }
  tourEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; tourEl.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
  tourEl.querySelector('[data-tour="next"]').focus();
}

function tourStart() { tourShow(0); }
function tourEnd() { tourEl.hidden = true; document.querySelectorAll('.tourhi').forEach(e => e.classList.remove('tourhi')); store.set('tourDone', true); }

/* ---------- What's new: the newest checklist round (by its number) and what to retest ---------- */
const wnRoundN = r => +(String(r || '').match(/\d+/)?.[0] || 0);

function wnItems() {
  const list = (typeof tests !== 'undefined' && tests) || []; if (!list.length) return null;
  const n = Math.max(...list.map(t => wnRoundN(t.round))); if (!n) return null;
  const items = list.filter(t => wnRoundN(t.round) === n && !t.archived);
  return {n, round: items[0]?.round || 'Round ' + n, items};
}

function wnShow(force) {
  const w = wnItems(); if (!w) { if (force) toast('The checklist has not loaded yet'); return; }
  if (!force && store.get('wnSeen', 0) >= w.n) return;
  const todo = w.items.filter(t => !t.result || t.result === 'todo');
  wnEl.innerHTML = '<div class="wnhd"><b>What\'s new · ' + esc(w.round) + '</b><button data-wn="x" aria-label="Close">✕</button></div><p class="mute">' + w.items.length + ' item' + (w.items.length === 1 ? '' : 's') + (todo.length ? ', ' + todo.length + ' to try' : '') + '</p><ul>' +
    w.items.slice(0, 12).map(t => '<li><span class="wncat">' + esc(t.cat || '') + '</span> ' + esc(t.check || '') + (t.result && t.result !== 'todo' ? ' <span class="mute">(' + esc(t.result) + ')</span>' : '') + '</li>').join('') + (w.items.length > 12 ? '<li class="mute">and ' + (w.items.length - 12) + ' more</li>' : '') +
    '</ul><div class="row"><button data-wn="open" class="on">Open the checklist</button><button data-wn="x">Later</button></div>';
  wnEl.dataset.n = w.n; wnEl.hidden = false;
}

function wire_ui_tour() {
  tourEl = document.createElement('div'); tourEl.className = 'tourcard'; tourEl.hidden = true; tourEl.setAttribute('role', 'dialog'); tourEl.setAttribute('aria-label', 'Tour'); document.body.appendChild(tourEl);
  tourEl.addEventListener('click', e => { const b = e.target.closest('[data-tour]'); if (!b) return; if (b.dataset.tour === 'next') tourShow(tourAt + 1); else tourEnd(); });
  tourEl.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); tourEnd(); } });
  wnEl = document.createElement('div'); wnEl.className = 'wncard'; wnEl.hidden = true; wnEl.setAttribute('role', 'dialog'); wnEl.setAttribute('aria-label', 'What\'s new'); document.body.appendChild(wnEl);
  wnEl.addEventListener('click', e => { const b = e.target.closest('[data-wn]'); if (!b) return; store.set('wnSeen', Math.max(store.get('wnSeen', 0), +wnEl.dataset.n || 0)); wnEl.hidden = true; if (b.dataset.wn === 'open') { try { tShow(true); } catch {} } });
  /* first visit on this device: the tour (not in automated test browsers); then What's new once the checklist has loaded */
  if (!store.get('tourDone', false) && !navigator.webdriver) setTimeout(tourStart, 2500);
  if (!navigator.webdriver) { let n = 0; const t = setInterval(() => { if (wnItems() || ++n > 40) { clearInterval(t); if (tourEl.hidden) wnShow(); else { const w = setInterval(() => { if (tourEl.hidden) { clearInterval(w); wnShow(); } }, 1000); } } }, 1500); }
  setDlg.addEventListener('click', e => { const b = e.target.closest('[data-tourbtn]'); if (!b) return; setDlg.hidden = true; b.dataset.tourbtn === 'tour' ? tourStart() : wnShow(true); });
  window.__ifcTour = tourStart; window.__ifcWhatsNew = () => wnShow(true);   // for tools/smoke.mjs
}
