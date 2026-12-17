'use strict';
/* ui/appearance.js: theme (system, light, dark), UI size (compact, normal, large) and the search box at the top of Settings */

/* ---------- theme and UI size ---------- */
const THEMES = [['system', 'Follow the system'], ['light', 'Light'], ['dark', 'Dark']], UISIZES = [['compact', 'Compact'], ['normal', 'Normal'], ['large', 'Large']];

function themeApply() {
  const t = store.get('theme', 'system'), z = store.get('uiSize', 'normal');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  document.body.classList.toggle('ui-compact', z === 'compact'); document.body.classList.toggle('ui-large', z === 'large');
  try { lgBehind?.(); } catch {}
}

function themeRows() {
  const seg = (k, opts, cur) => '<div class="seg2">' + opts.map(([v, l]) => '<button data-thm="' + k + '" data-v="' + v + '"' + (v === cur ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>';
  return sRow('Theme', seg('theme', THEMES, store.get('theme', 'system')), 'Light or dark colours for the panels, toolbar and windows. The 3D background is set under Display below.') +
    sRow('UI size', seg('uiSize', UISIZES, store.get('uiSize', 'normal')), 'Size of buttons, boxes and text. Compact fits more on a laptop; Large is easier on a touch screen.');
}

/* ---------- Settings search: filters the sections and their rows as you type ---------- */
let setIdx = null, setQ = '';

function setIndex() {
  if (setIdx) return setIdx;
  const was = setSec, out = []; setIdx = [];   // set first so the re-renders below don't re-enter
  for (const [k, l] of SETSEC) { setSec = k; renderSet(); out.push({k, t: (l + ' ' + (setDlg.querySelector('.setpane')?.textContent || '')).toLowerCase()}); }
  setSec = was; setIdx = out; renderSet(); return out;
}

const setWords = () => setQ.toLowerCase().split(/\s+/).filter(Boolean);
const setHit = (t, w) => w.every(x => t.includes(x));

function setFilter() {
  const w = setWords(), nav = setDlg.querySelectorAll('.setnav button[data-ssec]'), pane = setDlg.querySelector('.setpane'); if (!pane) return;
  pane.querySelector('.setqnone')?.remove();
  if (!w.length) { nav.forEach(b => { b.hidden = false; }); pane.querySelectorAll('.setqoff').forEach(e => e.classList.remove('setqoff')); return; }
  const hits = setIndex().filter(s => setHit(s.t, w)).map(s => s.k);
  nav.forEach(b => { b.hidden = !hits.includes(b.dataset.ssec); });
  if (!hits.length) { pane.querySelectorAll(':scope > *').forEach(e => e.classList.add('setqoff')); pane.insertAdjacentHTML('afterbegin', '<p class="mute setqnone">No setting matches “' + esc(setQ) + '”.</p>'); return; }
  if (!hits.includes(setSec)) { setSec = hits[0]; renderSet(); return; }   // renderSet re-runs this through the observer
  const secName = (SETSEC.find(s => s[0] === setSec)?.[1] || '').toLowerCase(), whole = setHit(secName, w);
  for (const r of pane.querySelectorAll('.setrow')) r.classList.toggle('setqoff', !whole && !setHit(r.textContent.toLowerCase(), w));
  for (const e of pane.querySelectorAll(':scope > *')) {
    if (e.tagName === 'H3' || e.classList.contains('setrow')) continue;
    const rows = e.querySelectorAll('.setrow');
    e.classList.toggle('setqoff', !whole && (rows.length ? [...rows].every(r => r.classList.contains('setqoff')) : !setHit(e.textContent.toLowerCase(), w)));
  }
}

function wire_ui_appearance() {
  themeApply();
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeApply); } catch {}
  setDlg.addEventListener('click', e => { const b = e.target.closest('[data-thm]'); if (!b) return; store.set(b.dataset.thm, b.dataset.v); themeApply(); renderSet(); });
  /* the search box sits in the Settings header; the section list and pane re-render often, so filter after every render */
  const hd = setDlg.querySelector('.sethd'), q = document.createElement('input');
  q.type = 'search'; q.id = 'setq'; q.placeholder = 'Search settings'; q.setAttribute('aria-label', 'Search settings'); q.autocomplete = 'off';
  hd.querySelector('.mute')?.after(q);
  q.addEventListener('input', () => { setQ = q.value.trim(); setFilter(); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setDlg.querySelector('.setnav button.on:not([hidden])')?.focus(); } });
  let busy = false; new MutationObserver(ms => { if (busy || !setQ || ms.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.classList?.contains('setqnone')))) return; busy = true; try { setFilter(); } finally { busy = false; } }).observe(setDlg.querySelector('.setpane'), {childList: true});
  /* a fresh index each time Settings opens (sections and labels change with the app's state) */
  new MutationObserver(() => { if (setDlg.hidden) { setIdx = null; setQ = ''; q.value = ''; } }).observe(setDlg, {attributes: true, attributeFilter: ['hidden']});
}
