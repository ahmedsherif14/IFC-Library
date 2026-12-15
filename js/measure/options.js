'use strict';
/* measure/options.js: measurement options: snap list, grid lock, XYZ legs */

let mkGridUI = mkGridUI_0;

function wire_measure_options() {
  /* ================= measurement options: labelled rows, one Grid button ================= */
  { const opt = document.querySelector('#mkpanel .mkopts'), ax = document.querySelector('#mkpanel .axrow');
    if (opt && ax) {
      const row = (label, ...els) => { const d = document.createElement('div'); d.className = 'mko'; const s = document.createElement('span'); s.className = 'mkol'; s.textContent = label; d.append(s, ...els.filter(Boolean)); return d; };
      const legs = $('mklegs')?.closest('label'), gsnap = ax.querySelector('.gsnap'), note = opt.querySelector('p.mute');
      const g = document.createElement('button'); g.id = 'mkgrid'; g.className = 'ax-g'; g.title = 'Keep the dimension along the nearest grid line. Click again for across it, then again to turn it off.';
      if (legs) legs.lastChild.textContent = ' X, Y, Z legs on the selected one';
      if (gsnap) { gsnap.title = 'Snap points to grid lines and their crossings'; gsnap.lastChild.textContent = ' Snap to grid lines'; }
      const lock = ['x', 'y', 'z'].map(k => ax.querySelector('[data-axl="' + k + '"]'));
      for (const k of ['gp', 'gn']) { const b = ax.querySelector('[data-axl="' + k + '"]'); if (b) { b.hidden = true; opt.append(b); } }
      const r1 = row('Units', $('mkunits'), $('mkprec')), r2 = row('Lock direction', ...lock, g), r3 = row('Show', legs), r4 = gsnap ? row('Grids', gsnap) : null, r5 = row('', $('mkshot'));
      r2.title = 'Keys X, Y and Z lock too';
      opt.querySelector(':scope > .row')?.remove(); ax.hidden = true;
      opt.prepend(...[r1, r2, r3, r4, r5].filter(Boolean)); if (note) opt.append(note);
      g.onclick = e => { e.stopPropagation(); setAxLock(axLock === 'gp' ? 'gn' : axLock === 'gn' ? null : 'gp'); };
    } }
  mkGridUI();
}

function mkGridUI_0() { const g = $('mkgrid'); if (!g) return; g.textContent = axLock === 'gp' ? 'Along grid' : axLock === 'gn' ? 'Across grid' : 'Grid'; g.classList.toggle('on', axLock === 'gp' || axLock === 'gn'); }

/* ================= measurement options: "Snap to" row (corners, edges, faces, grid lines) and a clearly named grid lock ================= */
function mkOptsTidy() {
  const opt = document.querySelector('#mkpanel .mkopts'); if (!opt || opt.querySelector('.mksnap')) return;
  const gs = opt.querySelector('.gsnap'), gRow = gs?.closest('.mko');
  const d = document.createElement('div'); d.className = 'mko mksnap';
  d.innerHTML = '<span class="mkol" title="What a click can stick to while measuring">Snap to</span>' +
    '<div class="mksnapl">' + [['v', 'Corners'], ['e', 'Edges'], ['f', 'Faces']].map(([k, l]) => '<label class="chk"><input type="checkbox" data-snp="' + k + '"' + (snapOpt[k] ? ' checked' : '') + '> ' + l + '</label>').join('') + '</div>';
  if (gs) { gs.lastChild.textContent = ' Grid lines'; gs.title = 'Snap points onto grid lines and their crossings (turns grids on)'; gs.className = 'chk gsnap'; d.querySelector('.mksnapl').append(gs); }
  if (gRow && !gRow.querySelector('input,button')) gRow.remove();
  const lock = $('mkgrid')?.closest('.mko'); if (lock) { lock.querySelector('.mkol').textContent = 'Lock direction'; lock.title = 'Keep the dimension along an axis (keys X, Y, Z) or along / across the nearest grid line'; }
  (lock || opt.firstChild).after(d);
}

function mkGridUI_1(...a) { const f = mkGridUI_0; const r = f(...a); const g = $('mkgrid'); if (g) { g.textContent = axLock === 'gp' ? 'Along grid ∥' : axLock === 'gn' ? 'Across grid ⊥' : 'Grid ∥'; g.title = 'Lock the dimension along the nearest grid line; click again for across it, then off. (Snapping points onto grid lines is the “Grid lines” box under Snap to.)'; } return r; }

function wire_measure_options_2() {
  mkGridUI = mkGridUI_1;
  document.addEventListener('change', e => { const k = e.target.dataset?.snp; if (!k) return; snapOpt[k] = e.target.checked; store.set('snapOpt', snapOpt); toast((e.target.checked ? 'Snapping to ' : 'Not snapping to ') + {v:'corners', e:'edges', f:'faces'}[k]); });
  mkOptsTidy();
  mkGridUI();
  /* Takeoff box on or off, from the measurement options */
  { const opt = document.querySelector('#mkpanel .mkopts');
    if (opt && !$('mktakeoff')) {
      const d = document.createElement('div'); d.className = 'mko';
      d.innerHTML = '<span class="mkol">Takeoff</span><label class="chk" title="Show count, length, area and volume of the selection in a box in the 3D view"><input type="checkbox" id="mktakeoff"' + (r3Get('takeoffBox', false) ? ' checked' : '') + '> Takeoff box when items are selected</label>';
      opt.append(d); $('mktakeoff').onchange = e => r3TakeoffSet(e.target.checked);
    } }
}

/* ================= measurement options: snap list, grids turn on with the grid lock, XYZ legs as a toggle ================= */
function mkOpts17() {
  const opt = document.querySelector('#mkpanel .mkopts'); if (!opt) return;
  const l = opt.querySelector('.mksnapl');
  if (l && !l.querySelector('[data-snp2]')) {
    const v = l.querySelector('[data-snp="v"]')?.closest('label'); if (v) { v.lastChild.textContent = ' Endpoints'; v.title = 'Ends of the real edges (□)'; }
    l.querySelector('[data-snp="e"]')?.closest('label')?.setAttribute('title', 'Any point along a real edge (✕)');
    l.querySelector('[data-snp="f"]')?.closest('label')?.setAttribute('title', 'Any point on a face');
    v?.insertAdjacentHTML('afterend', [['m', 'Midpoints', 'Middle of an edge (△)'], ['c', 'Centres', 'Centre of a round edge: pipes, holes, columns (○)']].map(([k, t, ti]) => '<label class="chk" title="' + ti + '"><input type="checkbox" data-snp2="' + k + '"' + (snapOpt[k] ? ' checked' : '') + '> ' + t + '</label>').join(''));
  }
  const legs = $('mklegs'), lab = legs?.closest('label');
  if (lab && !$('mklegb')) {
    const b = document.createElement('button'); b.id = 'mklegb'; b.className = 'ax-g'; b.textContent = 'XYZ legs';
    b.title = 'Show the X, Y and Z parts of the selected distance';
    b.onclick = e => { e.stopPropagation(); legs.checked = !legs.checked; legs.dispatchEvent(new Event('change')); mkLegUI(); };
    const shot = $('mkshot'), row = lab.closest('.mko'); lab.hidden = true;
    if (row) { row.append(b); if (shot) { const old = shot.closest('.mko'); row.append(shot); if (old && old !== row && !old.querySelector('input,button,select')) old.remove(); } }
    const note = opt.querySelector('p.mute'); if (note) note.textContent = 'Saved with views and comments.';
  }
  mkLegUI();
}

function mkLegUI() { $('mklegb')?.classList.toggle('on', !!showLegs); }

function wire_measure_options_3() {
  document.addEventListener('change', e => { const k = e.target.dataset?.snp2; if (!k) return; snapOpt[k] = e.target.checked; store.set('snapOpt', snapOpt); toast((e.target.checked ? 'Snapping to ' : 'Not snapping to ') + {m:'midpoints', c:'centres of round edges'}[k]); });
  mkOpts17();
}

function gridsOnForMeasure() {
  if (dsp.grids) return;
  if (typeof gridSet === 'function') gridSet('grids', true); else { dsp.grids = true; saveDsp(); gridsDirty(); }
  toast(typeof gridSources === 'function' && views.length && !gridSources().length ? 'Grids turned on, but the open models have no grid lines' : 'Grids shown');
}

/* ================= Measurements: snap list folded, plain numbers, row buttons, drag outline ================= */
function mkSnapFold() {
  const row = document.querySelector('#mkpanel .mksnap'), l = row?.querySelector('.mksnapl'); if (!l || row.querySelector('details')) return;
  const d = document.createElement('details'); d.className = 'mksnapd'; d.open = store.get('snapOpen', false);
  const s = document.createElement('summary'); d.append(s, l); row.querySelector('.mkol')?.remove(); row.append(d);
  const sum = () => { const on = [...l.querySelectorAll('input:checked')].map(i => i.closest('label').textContent.trim()); s.innerHTML = '<span class="mkol">Snap to</span> <span class="mute">' + (on.length ? on.join(', ') : 'nothing') + '</span>'; };
  sum(); l.addEventListener('change', sum); d.addEventListener('toggle', () => store.set('snapOpen', d.open));
}
