'use strict';
/* ui/palette.js: command search (Ctrl+K): every toolbar command, panel, tool window and Settings section in one list */

let palDlg, palItems = [], palHits = [], palAt = 0;

/* everything the palette can run, built fresh each time it opens so new buttons show up */
function palBuild() {
  const TAB = Object.fromEntries(RIB), out = [], seen = new Set();
  const add = (l, where, run, key, id) => { if (!l || seen.has(key)) return; seen.add(key); out.push({l, where, run, id}); };
  for (const c of cmdList()) add(c.l, 'Command' + (TAB[c.tab] ? ' · ' + TAB[c.tab] : ''), () => { const b = $(c.id); if (b) b.click(); }, 'c:' + c.id, c.id);
  for (const p of PANELS) {
    if (p.tool) { const T = typeof TOOLW !== 'undefined' && TOOLW.find(t => t.k === p.k); if (T) add(T.t, 'Tool window', () => { if (pMode(T.k) === 'hide') pSet(T.k, 'float'); T.act[1](); setTimeout(() => twSync(T.k, true), 0); }, 'w:' + T.k); continue; }
    add(p.t, 'Panel', () => { if (pMode(p.k) === 'hide') pSet(p.k, 'dock'); if (p.tab) tab(p.tab); else zShow(p.k); }, 'p:' + p.k);
  }
  for (const [k, t] of SETSEC) add('Settings: ' + t, 'Settings', () => openSet(k), 's:' + k);
  if (typeof wsAll !== 'undefined') for (const n of wsNames()) add('Workspace: ' + n, 'Layout', () => wsApply(n), 'ws:' + n);
  if (typeof tourStart === 'function') { add('Show the tour', 'Help', tourStart, 'h:tour'); add('What\'s new (newest checklist round)', 'Help', () => wnShow(true), 'h:wn'); }
  for (const [k, t] of RIB) add('Ribbon: ' + t, 'Toolbar tab', () => setRib(k), 'r:' + k);
  return out;
}

/* fuzzy score: every typed letter must appear in order; word starts and runs of letters score higher */
function palScore(q, s) {
  s = s.toLowerCase(); if (!q) return 1;
  if (s.includes(q)) return 100 + (s.startsWith(q) || s.includes(' ' + q) ? 20 : 0) - s.length * 0.01;
  /* each typed word matches on its own: whole word inside the name, or its letters in order with only small gaps (typos like "mesure") */
  let sc = 0;
  for (const w of q.split(/\s+/).filter(Boolean)) {
    if (s.includes(w)) { sc += 10 + w.length * 2; continue; }
    let i = s.indexOf(w[0]), gap = 0, run = 0; if (i < 0) return 0; i++;
    for (const ch of w.slice(1)) { const j = s.indexOf(ch, i); if (j < 0) return 0; gap += j - i; run = j === i ? run + 1 : 0; sc += 1 + run; i = j + 1; }
    if (gap > Math.max(2, w.length / 2)) return 0;
    sc += 4 - gap;
  }
  return sc - s.length * 0.01;
}

function palRender() {
  const q = palDlg.querySelector('input').value.trim().toLowerCase();
  palHits = palItems.map(it => ({it, s: Math.max(palScore(q, it.l), palScore(q, it.where + ' ' + it.l) * 0.6)})).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 60).map(x => x.it);
  palAt = Math.min(palAt, Math.max(0, palHits.length - 1));
  const ul = palDlg.querySelector('.palist');
  ul.innerHTML = palHits.length ? palHits.map((it, i) => '<li role="option" data-pal="' + i + '"' + (i === palAt ? ' class="on" aria-selected="true"' : '') + '><span>' + esc(it.l) + '</span><small>' + esc(it.where) + '</small>' + (it.id && typeof qaIds !== 'undefined' ? '<button type="button" class="palstar" data-palstar="' + esc(it.id) + '" title="' + (qaIds.includes(it.id) ? 'Remove from' : 'Add to') + ' Quick Access" aria-label="' + (qaIds.includes(it.id) ? 'Remove from' : 'Add to') + ' Quick Access">' + (qaIds.includes(it.id) ? '★' : '☆') + '</button>' : '') + '</li>').join('') : '<li class="palnone">Nothing matches</li>';
  ul.querySelector('.on')?.scrollIntoView({block: 'nearest'});
}

function palOpen() {
  if (!palDlg.hidden) return palClose();
  palItems = palBuild(); palAt = 0; palDlg.hidden = false;
  const inp = palDlg.querySelector('input'); inp.value = ''; palRender(); inp.focus();
}

function palClose() { palDlg.hidden = true; }

function palRun(i) { const it = palHits[i]; if (!it) return; palClose(); try { it.run(); } catch (e) { errNote('palette', e); } }

function wire_ui_palette() {
  palDlg = document.createElement('div'); palDlg.id = 'palette'; palDlg.hidden = true; palDlg.setAttribute('role', 'dialog'); palDlg.setAttribute('aria-label', 'Command search');
  palDlg.innerHTML = '<div class="palbox"><input type="search" placeholder="Search commands, panels and settings…" aria-label="Search commands" autocomplete="off" spellcheck="false"><ul class="palist" role="listbox"></ul><div class="palhint">↑ ↓ to move · Enter to run · Esc to close</div></div>';
  document.body.appendChild(palDlg);
  window.__ifcPalette = () => palBuild().map(i => ({l: i.l, where: i.where}));   // for tools/smoke.mjs
  const inp = palDlg.querySelector('input');
  inp.addEventListener('input', () => { palAt = 0; palRender(); });
  palDlg.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); palClose(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (palHits.length) { palAt = (palAt + (e.key === 'ArrowDown' ? 1 : -1) + palHits.length) % palHits.length; palRender(); } }
    else if (e.key === 'Enter') { e.preventDefault(); palRun(palAt); }
  });
  palDlg.addEventListener('mousedown', e => { if (e.target === palDlg) palClose(); });
  palDlg.addEventListener('click', e => { const st = e.target.closest('[data-palstar]'); if (st) { e.stopPropagation(); qaToggle(st.dataset.palstar); palRender(); palDlg.querySelector('input').focus(); return; } const li = e.target.closest('[data-pal]'); if (li) palRun(+li.dataset.pal); });
  palDlg.addEventListener('mousemove', e => { const li = e.target.closest('[data-pal]'); if (li && +li.dataset.pal !== palAt) { palAt = +li.dataset.pal; palDlg.querySelectorAll('.palist li').forEach((n, i) => n.classList.toggle('on', i === palAt)); } });
  /* Ctrl+K / Cmd+K opens it from anywhere, also while typing (browsers would otherwise jump to their own search bar) */
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopImmediatePropagation(); palOpen(); }
  }, true);
}
