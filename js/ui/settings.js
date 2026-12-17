'use strict';
/* ui/settings.js: Settings window */

/* ---------- Settings: one window with a section list on the left, opened from the ⚙ at the top right of the toolbar or the side panel's header ---------- */
const SETSEC = [['general', 'General'], ['panels', 'Panels and layout'], ['units', 'Units and measuring'], ['nav', 'Navigation and views'], ['ifc', 'IFC files'], ['keys', 'Keyboard shortcuts']];

let setSec = 'general';

let setDlg;

function wire_ui_settings() {
  setDlg = document.createElement('div');
}

const GEAR = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

const sRow = (label, ctl, note) => '<div class="setrow"><div><div class="setl">' + label + '</div>' + (note ? '<div class="mute setn">' + note + '</div>' : '') + '</div><div class="setc">' + ctl + '</div></div>';

const sSeg = (key, opts, cur) => '<div class="seg2">' + opts.map(([v, l]) => '<button data-sset="' + key + '" data-v="' + v + '"' + (String(v) === String(cur) ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>';

const sChk = (key, on) => '<input type="checkbox" class="setchk" data-sset="' + key + '"' + (on ? ' checked' : '') + '>';

function openSet(sec) { if (sec) setSec = sec; setDlg.hidden = false; renderSet(); setDlg.querySelector('.setnav button.on')?.focus(); }

function wire_ui_settings_2() {
  setDlg.addEventListener('change', e => {
    const t = e.target, k = t.dataset.sset; if (!k) return;
    if (k === 'phone') setPhone(t.checked);
    else if (k === 'units') { units = t.value; store.set('units', units); renderMarkups(); }
    else if (k === 'prec') { precs[units] = t.value; store.set('precs', precs); renderMarkups(); }
    else if (k === 'wgrav' || k === 'wcoll') { walkOpt[k === 'wgrav' ? 'grav' : 'coll'] = t.checked; store.set('walk', walkOpt); const w = $(k); if (w) w.checked = t.checked; }
    else if (k === 'planes') { showPlanes = t.checked; store.set('showPlanes', showPlanes); const c = $('secshow'); if (c) c.checked = showPlanes; applyPlanes(); }
    else if (k === 'snap') setSnap(t.checked);
    renderSet();
  });
}

function wire_ui_settings_3() {
  ribEl.addEventListener('click', e => { if (e.target.closest('.ribset')) openSet(); });
  { const d = document.querySelector('.hdopts'), sm = d?.querySelector('summary'); if (sm) { sm.title = 'Settings'; sm.setAttribute('aria-label', 'Settings'); sm.innerHTML = GEAR; sm.addEventListener('click', e => { e.preventDefault(); openSet(); }); } }
}

function wire_ui_settings_4() {
  pnlPop.addEventListener('click', e => { if (e.target.closest('[data-pmore]')) { popClose(pnlPop); openSet('panels'); } });
}

function wire_ui_settings_5() {
  /* ================= the Settings window moves and resizes, and has a Done button ================= */
  { const win = setDlg.querySelector('.setwin'), hd = setDlg.querySelector('.sethd'), L = store.get('setWin', null);
    const place = p => { if (!p) { setDlg.classList.remove('setfree'); Object.assign(win.style, {left:'', top:'', width:'', height:''}); return; } setDlg.classList.add('setfree'); Object.assign(win.style, {left:p.x + 'px', top:p.y + 'px', width:p.w + 'px', height:p.h + 'px'}); };
    place(L); hd.title = 'Drag to move · double-click to centre it again · resize from the corner';
    hd.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button,input,select')) return; e.preventDefault(); const r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      place({x:r.left, y:r.top, w:r.width, h:r.height});
      const mv = ev => { win.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); const b = win.getBoundingClientRect(); store.set('setWin', {x:b.left, y:b.top, w:b.width, h:b.height}); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    hd.addEventListener('dblclick', e => { if (e.target.closest('button')) return; store.set('setWin', null); place(null); });
    new ResizeObserver(() => { if (!setDlg.classList.contains('setfree') || setDlg.hidden) return; const b = win.getBoundingClientRect(); if (b.width) store.set('setWin', {x:b.left, y:b.top, w:b.width, h:b.height}); }).observe(win);
    const ft = document.createElement('div'); ft.className = 'setft'; ft.innerHTML = '<span class="mute">Changes apply as you make them and are saved on this device.</span><button class="on" data-setdone>Done</button>'; win.appendChild(ft);
    ft.querySelector('[data-setdone]').onclick = () => { setDlg.hidden = true; };
    /* the dimmed backdrop no longer hides the app while you try settings: click outside does nothing, only Done / ✕ / Esc close */
  }
}

function wire_ui_settings_6() {
  /* the old "Measurements window" and "Sections window" switches: these are panels now (View › Panels) */
  if (!SETSEC.some(x => x[0] === 'backup')) SETSEC.push(['backup', 'Backup']);
  for (const k of ['mk', 'sec']) { const i = UIT.findIndex(x => x[0] === k); if (i >= 0) UIT.splice(i, 1); uiHide.delete?.(k); }
  uiApply();
}

function wire_ui_settings_7() {
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.target.isContentEditable) return;
    const c = comboOf(e), id = c && keymap[c]; if (!id) return; const b = $(id); if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation(); b.click();
  }, true);
  setDlg.addEventListener('keydown', e => { if (e.target.id !== 'kkey') return; const c = comboOf(e); if (!c || c === 'Escape' || c === 'Tab') return; e.preventDefault(); e.stopPropagation(); e.target.value = c; }, true);
  /* custom shortcuts: type any words to filter the command list (matches anywhere in the name or its toolbar tab) */
  setDlg.addEventListener('input', e => { if (e.target.id !== 'kfind') return; const sel = $('kcmd'), h = kOpts(e.target.value); sel.innerHTML = h || '<option value="" disabled>No command matches</option>'; if (h) sel.selectedIndex = 0; });
  setDlg.addEventListener('keydown', e => {
    if (e.target.id === 'kfind' && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); const sel = $('kcmd'); if (sel.selectedIndex < 0 && sel.options.length) sel.selectedIndex = 0; (e.key === 'Enter' ? $('kkey') : sel).focus(); }
    else if (e.target.id === 'kcmd' && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); $('kkey').focus(); }
  });
  /* Reset all: a second click within 4 s confirms, so a stray click cannot wipe the layout */
  setDlg.addEventListener('click', e => { const b = e.target.closest('button[data-sset="resetall"]'); if (!b) return;
    if (b.dataset.armed) return stateResetAll(); b.dataset.armed = '1'; b.textContent = 'Click again to reset'; b.classList.add('danger'); setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Reset all…'; b.classList.remove('danger'); } }, 4000); });
  setDlg.addEventListener('click', e => {
    if (e.target.closest('[data-ifcset]')) { setDlg.hidden = true; tab('more:ifcset'); return; }
    if (e.target.id === 'kadd') { const id = $('kcmd').value, k = $('kkey').value; if (!id || !k) return toast('Choose a command and press the keys'); keymap[k] = id; store.set('keymap', keymap); renderSet(); toast(k + ' added'); }
    const d = e.target.closest('[data-kdel]'); if (d) { delete keymap[d.dataset.kdel]; store.set('keymap', keymap); renderSet(); }
  });
}

function kOpts(q) {
  const cmds = cmdList(), words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (c, tab) => { const t = (tab + ' ' + c.l + ' ' + c.id).toLowerCase(); return words.every(w => t.includes(w)); };
  return RIB.map(t => [t, cmds.filter(c => c.tab === t[0] && hit(c, t[1]))]).filter(g => g[1].length)
    .map(([t, cs]) => '<optgroup label="' + esc(t[1]) + '">' + cs.map(c => '<option value="' + esc(c.id) + '">' + esc(c.l) + '</option>').join('') + '</optgroup>').join('');
}

/* the backup zip block (library/backup.js) used to live in the side panel's ⚙ pop-up, which now opens Settings: it shows under Settings › Backup.
   When another section is shown it is parked back in that hidden pop-up, so a download that is running keeps its status line. */
let xpBox = null, xpHome = null;

function renderSet() {
  if (!xpBox) { xpBox = document.querySelector('.xpsec'); xpHome = xpBox?.parentElement; }
  if (xpBox && xpHome && xpBox.parentElement !== xpHome) xpHome.appendChild(xpBox);
  if (setDlg.hidden) { dspHome(); return; }
  setDlg.querySelector('.setnav').innerHTML = SETSEC.map(([k, l]) => '<button data-ssec="' + k + '"' + (k === setSec ? ' class="on"' : '') + '>' + l + '</button>').join('');
  const phone = document.body.classList.contains('phone'), fl = document.body.classList.contains('sidefloat'); let h = '';
  if (setSec === 'general') h = '<h3>General</h3>' +
    sRow('Phone mode', sChk('phone', phone), 'Big buttons, the side panel slides up from the bottom, lighter drawing. Turns on by itself on phones and tablets.') +
    sRow('Team for assigning', '<input id="setteam" value="' + esc(team.join(', ')) + '" aria-label="Team names, separated by commas"><button data-sset="team">Save</button>', 'Names offered when you assign a comment, separated by commas.') +
    sRow('Tour and what\'s new', '<button data-tourbtn="tour">Show the tour</button> <button data-tourbtn="wn">What\'s new</button>', 'A short walk through the app, and the newest checklist round\'s items to try.');
  else if (setSec === 'panels') h = '<h3>Panels and layout</h3>' +
    (phone ? '<p class="mute">Phone mode keeps the slide-up panel, so these apply when it is off.</p>' : '') +
    sRow('Side panel', sSeg('sidepos', [['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom'], ['float', 'Float']], fl ? 'float' : sidePos), 'Where the side panel sits. A floating panel can also be dragged to a screen edge to dock there.') +
    sRow('Tabs', '<span class="mute">Drag any tab along its strip, onto the other strip, or onto the 3D view to float it. Right-click a tab or use ⋯ for more.</span>') +
    PANELS.map(p => { const m = pMode(p.k); return sRow(esc(p.t), sSeg('pnl:' + p.k, [['dock', 'Side'], ['float', 'Float'], ['hide', 'Hidden']], m)); }).join('') +
    wsRow() + ribRows() +
    sRow('Reset layout', '<button data-sset="preset">Reset</button>', 'Puts every panel back in the side panel.') +
    sRow('Reset everything on this device', '<button data-sset="resetall">Reset all…</button>', 'Layout, settings and shortcuts kept in this browser go back to the defaults. Your library, models and comments are not touched.');
  else if (setSec === 'units') h = '<h3>Units and measuring</h3>' +
    sRow('Units', '<select data-sset="units">' + [['ftin', 'ft-in'], ['in', 'inches'], ['mm', 'mm'], ['m', 'm']].map(([v, l]) => '<option value="' + v + '"' + (v === units ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>', 'Used for measurements and dimensions.') +
    sRow('Precision', '<select data-sset="prec">' + PREC[units].map(([v, l]) => '<option value="' + v + '"' + (v === precs[units] ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>', 'Rounding for the units above.');
  else if (setSec === 'nav') h = '<h3>Navigation and views</h3>' +
    sRow('Walk / fly: collision', sChk('wcoll', walkOpt.coll), 'Stops you going through walls. Space switches between walking and flying.') +
    sRow('Show section planes', sChk('planes', showPlanes), 'Draws the section planes in the 3D view.') +
    sRow('Snap when aligning sheets', sChk('snap', snapOn), 'Snaps to PDF lines, points and intersections.');
  else if (setSec === 'ifc') h = '<h3>IFC files</h3>' +
    sRow('IFC settings', '<button data-ifcset>Open IFC settings</button>', 'The parameters this project cares about: pinned ones show first in Properties, ticked ones become CSV columns, plus saved presets.');
  else if (setSec === 'keys') { const mac = /Mac|iPhone|iPad/.test(navigator.platform || ''), C = mac ? '⌘' : 'Ctrl+';
    h = '<h3>Keyboard shortcuts</h3><table class="setkeys">' + [[C + 'H', 'Hide selected'], [C + 'I', 'Isolate selected'], [C + 'Shift+H', 'Unhide all'], ['H / I / R', 'Hide, isolate, reset (single keys)'], ['Click', 'Select'], ['Ctrl+click', 'Add to selection'], ['Shift+click', 'Remove from selection'], ['Drag a box', 'Select many'], ['Esc', 'Close this window']].map(([a, b]) => '<tr><td><kbd>' + esc(a) + '</kbd></td><td>' + esc(b) + '</td></tr>').join('') + '</table>'; }
  else if (setSec === 'look') h = '<h3>Appearance</h3>' + themeRows() +
    sRow('Glass', '<div class="seg2">' + [['off', 'Off'], ['frost', 'Frosted'], ['liquid', 'Liquid glass']].map(([v, l]) => '<button data-ux="glass" data-v="' + v + '"' + (glassMode() === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>', 'Off: solid panels. Frosted: the model shows softly blurred behind the toolbar, side panel, windows and status bar. Liquid glass: clearer see-through glass with a bright edge.') +
    sRow('Model behind the side panel', '<input type="checkbox" class="setchk" data-ux="behind"' + (document.body.classList.contains('sidefloat') ? ' checked' : '') + '>', 'The side panel floats over the 3D view (it can still be dragged and resized). Best with glass on.');
  else if (setSec === 'backup') h = '<h3>Backup</h3><p class="mute">Download a zip of the library: IFC files per project and model, PDF sheets, comment pictures and records.json.</p>';
  const pane = setDlg.querySelector('.setpane'); pane.innerHTML = h;
  if (setSec === 'units') pane.insertAdjacentHTML('beforeend', sRow('Project axes', '<button data-axes>Set up…</button>', 'Turn the X, Y and Z used by dimensions, moves, sections and the view cube (for a building that is not square to the file). ' + (frame.rx || frame.ry || frame.rz ? 'Now turned Z ' + frame.rz + '°' + (frame.rx ? ', X ' + frame.rx + '°' : '') + (frame.ry ? ', Y ' + frame.ry + '°' : '') + '.' : 'Now square to the file.')));
  if (setSec === 'panels') pane.insertAdjacentHTML('beforeend', sRow('Side tabs', '<div class="seg2"><button data-ux="rail" data-v="0"' + (railMode ? '' : ' class="on"') + '>Strips</button><button data-ux="rail" data-v="1"' + (railMode ? ' class="on"' : '') + '>Rail</button></div>', 'Rail: the tabs stay on the edge as a column; the selected panel opens beside them and folds away when you click the 3D view, unless you pin it.') +
    sRow('On the 3D view', '<div class="uigrid">' + uiRows() + '</div>', 'Show or hide the floating tools.'));
  /* Appearance holds the Display options (backgrounds, shading, lighting) */
  if (setSec === 'look') { const box = document.createElement('div'); box.className = 'setdsp'; box.innerHTML = '<h4>Display</h4>'; pane.appendChild(box); box.appendChild(dspPop); dspPop.classList.add('dspin'); dspPop.hidden = false; dspIn = true; renderDsp(); }
  else dspHome();
  if (setSec === 'backup') {
    if (!xpBox) return pane.insertAdjacentHTML('beforeend', '<p class="mute">Backup is not available in this view.</p>');
    pane.appendChild(xpBox); xpBox.querySelector('b')?.remove();
    const sel = $('xpproj'), cur = sel.value, names = xpProjects();
    sel.innerHTML = '<option value="">All projects (' + names.length + ')</option>' + names.map(n => '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  }
  if (setSec === 'keys') { /* your own shortcuts under the built-in ones */
    const cmds = cmdList(), TAB = Object.fromEntries(RIB);
    const rows = Object.entries(keymap).map(([k, id]) => { const c = cmds.find(x => x.id === id); return '<tr><td><kbd>' + esc(k) + '</kbd></td><td>' + esc(c ? (TAB[c.tab] ? TAB[c.tab] + ' › ' : '') + c.l : id) + '</td><td><button class="ic" data-kdel="' + esc(k) + '" aria-label="Remove" title="Remove">✕</button></td></tr>'; }).join('');
    pane.insertAdjacentHTML('beforeend', '<h3 style="margin-top:16px">Your shortcuts</h3>' + (rows ? '<table class="setkeys">' + rows + '</table>' : '<p class="mute">None yet.</p>') +
      '<div class="kadd"><input id="kfind" type="search" autocomplete="off" placeholder="Search commands, e.g. hide, section, measure" aria-label="Search commands"><select id="kcmd" size="8" aria-label="Command">' + kOpts('') + '</select>' +
      '<input id="kkey" placeholder="Then press the keys" readonly><button id="kadd">Add</button></div><p class="mute">Your shortcuts win over the built-in ones above. They do nothing while you type in a box.</p>');
  }
}
