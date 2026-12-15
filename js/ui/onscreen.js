'use strict';
/* ui/onscreen.js: show / hide on-screen tools */

/* ================= on-screen tools: show or hide the view cube, home, measurements, sections window, status bar ================= */
const UIT = [['cube', 'View cube'], ['home', 'Home button'], ['mk', 'Measurements window'], ['sec', 'Sections window'], ['stb', 'Status bar'], ['frtag', 'Axes note']];

let uiHide;

function wire_ui_onscreen() {
  uiHide = new Set(store.get('uiHide', []));
  uiApply();
}

function uiApply() { for (const [k] of UIT) document.body.classList.toggle('uh-' + k, uiHide.has(k)); }

function uiSet(k, show) { if (show) uiHide.delete(k); else uiHide.add(k); store.set('uiHide', [...uiHide]); uiApply(); if (!pnlPop.hidden) renderPnl(); if (!setDlg.hidden) renderSet(); }

const uiRows = () => UIT.map(([k, l]) => '<label class="chk uirow"><input type="checkbox" data-ui="' + k + '"' + (uiHide.has(k) ? '' : ' checked') + '> ' + l + '</label>').join('');

function wire_ui_onscreen_2() {
  document.addEventListener('change', e => { const k = e.target.dataset?.ui; if (k) uiSet(k, e.target.checked); });
}

function wire_ui_onscreen_3() {
  /* ================= Settings: Appearance section; rail and on-screen tools under Panels ================= */
  SETSEC.splice(1, 0, ['look', 'Appearance']);
  setDlg.addEventListener('click', e => {
    const b = e.target.closest('[data-ux]'); if (!b || b.type === 'checkbox') return; const k = b.dataset.ux;
    if (k === 'glass') { setGlass(b.dataset.v); renderSet(); } else if (k === 'rail') { railSet(b.dataset.v === '1'); renderSet(); } else if (k === 'bg') { setDlg.hidden = true; $('dspbtn').click(); }
  });
  setDlg.addEventListener('change', e => { if (e.target.dataset?.ux === 'behind') { if (e.target.checked) { sfl = {...sfl, on:true, x:8, y:8, w:Math.max(320, Math.min(420, sideEl.getBoundingClientRect().width || 380)), h:innerHeight - 16}; store.set('sidefloat', sfl); sfApply(); } else sfSet(false); } });
}

/* comment pins sit exactly over the 3D view (they were drawn from the top of the stage, 100 px too high when the toolbar is above it) */
function pinsAlign() {
  const c = $('cv'), p = $('pins'); if (!c || !p || p.parentElement !== c.parentElement) return;
  const v = [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight].map(n => n + 'px');
  if (p.style.left !== v[0]) p.style.setProperty('left', v[0], 'important');
  if (p.style.top !== v[1]) p.style.setProperty('top', v[1], 'important');
  if (p.style.width !== v[2]) p.style.setProperty('width', v[2], 'important');
  if (p.style.height !== v[3]) p.style.setProperty('height', v[3], 'important');
}

function wire_ui_onscreen_4() {
  try { new ResizeObserver(pinsAlign).observe($('cv')); } catch {}
  addEventListener('resize', pinsAlign);
  setInterval(pinsAlign, 1000);
  pinsAlign();
}
