/* measure/groups.js: the Measure tab shows four tool groups (Distance, Angle & slope, Point, Area & volume).
   Each group shows the tool used last plus a caret that opens the rest; buttons keep their own handlers. */
const MKGROUPS = [
  ['dist', 'Distance tools', ['dist', 'chain', 'perp', 'ref', 'short', 'clr']],
  ['ang', 'Angle and slope tools', ['angle', 'slope', 'slopef']],
  ['pt', 'Point tools', ['pt', 'elev']],
  ['area', 'Area and volume tools', ['poly', 'area', 'farea', 'rad', 'vol']]
];
let mkgOpen = null;
function mkgClose() { if (mkgOpen) { mkgOpen.list.hidden = true; mkgOpen.car.classList.remove('on'); mkgOpen = null; } }
function wire_measure_groups() {
  if (!$('ms-dist')) return;
  const saved = store.get('mkGroups', {});
  for (const [g, label, ids] of MKGROUPS) {
    const bs = ids.map(i => $('ms-' + i)).filter(Boolean); if (!bs.length) continue;
    const w = document.createElement('div'); w.className = 'mkg'; w.dataset.g = g;
    bs[0].before(w);
    const cur = document.createElement('div'); cur.className = 'mkgc';
    const car = document.createElement('button'); car.className = 'mkgcar'; car.title = label; car.textContent = '▾';
    const list = document.createElement('div'); list.className = 'mkgl'; list.hidden = true;
    w.append(cur, car); document.body.append(list);
    const G = { list, car };
    const set = b => {
      if (cur.firstChild === b) return;
      cur.replaceChildren(b); list.replaceChildren(...bs.filter(x => x !== b));
      const s = store.get('mkGroups', {}); s[g] = b.id; store.set('mkGroups', s);
    };
    set(bs.find(b => b.id === saved[g]) || bs[0]);
    car.onclick = e => {
      e.stopPropagation(); const was = mkgOpen === G; mkgClose(); if (was) return;
      const r = w.getBoundingClientRect(); list.style.left = r.left + 'px'; list.style.top = (r.bottom + 4) + 'px';
      list.hidden = false; car.classList.add('on'); mkgOpen = G;
    };
    list.addEventListener('click', e => { const b = e.target.closest('.tb'); if (b) { set(b); mkgClose(); } }, true);
    /* a tool turned on another way (shortcut, Ctrl+K, menu) moves to the front of its group */
    const mo = new MutationObserver(() => { const on = bs.find(b => b.classList.contains('on')); if (on) set(on); });
    bs.forEach(b => mo.observe(b, { attributes: true, attributeFilter: ['class'] }));
  }
  document.addEventListener('pointerdown', e => { if (mkgOpen && !e.target.closest('.mkgl,.mkgcar')) mkgClose(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') mkgClose(); });
  addEventListener('resize', mkgClose);
}
