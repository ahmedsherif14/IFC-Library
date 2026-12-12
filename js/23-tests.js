'use strict';
/* IFC Library, part 23-tests.js: test checklist: a floating window over the 3D view to tick features while testing them. Items and results live in db "tests". */
/* ================= test checklist =================
   tests/<id>: {order, round, area, check, how, result:'todo'|'pass'|'partly'|'fail', note, updatedAt}.
   Claude adds the items; the window only writes result, note and updatedAt, so Claude can read what passed and what to fix. */
let tests = [], tFilter = store.get('testsFilter', 'all'), tOpenNotes = new Set();
const T_RES = [['pass', '✓', 'Pass'], ['partly', '~', 'Partly'], ['fail', '✕', 'Fail']];
const tBtn = document.createElement('button'); tBtn.className = 'tstbtn'; tBtn.title = 'Test checklist: tick features while you try them';
tBtn.innerHTML = '✓ <span>Tests</span>';
document.querySelector('.side > header')?.insertBefore(tBtn, document.querySelector('.side > header .hdopts'));
const tWin = document.createElement('div'); tWin.className = 'fwin tstwin'; tWin.hidden = true;
tWin.innerHTML = '<div class="fwhd tsthd"><b>Test checklist</b><span class="tstsum mute"></span><button class="ic" data-tpin title="Pin to the right edge (the 3D view makes room)">📌</button><button class="ic" data-tclose title="Close">✕</button></div>' +
  '<div class="tstbar"><div class="tstprog"><i></i></div><div class="seg2 tstfil"></div></div><div class="tstlist"></div><div class="tstrz" title="Drag to resize"></div><div class="tstrzl" title="Drag to resize"></div>';
document.body.appendChild(tWin);
{ const L = store.get('testsWin', null); if (L) Object.assign(tWin.style, {left: L.x + 'px', top: L.y + 'px', width: L.w + 'px', height: L.h + 'px'}); }
const tSaveWin = () => { const r = tWin.getBoundingClientRect(); if (r.width) store.set('testsWin', {x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height)}); };
new ResizeObserver(() => { if (!tWin.hidden && !tPin) tSaveWin(); }).observe(tWin);
let tPin = store.get('testsPin', false);
function tPinSet(on) {
  tPin = !!on && !document.body.classList.contains('phone'); store.set('testsPin', tPin);
  document.body.classList.toggle('tstpin', tPin && !tWin.hidden); tWin.classList.toggle('pinned', tPin);
  tWin.querySelector('[data-tpin]').classList.toggle('on', tPin); tWin.querySelector('[data-tpin]').title = tPin ? 'Unpin: float over the 3D view again' : 'Pin to the right edge (the 3D view makes room)';
  document.documentElement.style.setProperty('--tstw', (store.get('testsPinW', 380)) + 'px');
}
function tShow(on) {
  tWin.hidden = !on; document.body.classList.toggle('tstpin', tPin && on); tBtn.classList.toggle('on', on); store.set('testsOpen', on);
  if (on && !tPin) { const r = tWin.getBoundingClientRect(); if (r.right > innerWidth || r.bottom > innerHeight || r.left < 0 || r.top < 0) { tWin.style.left = Math.max(8, innerWidth - 400) + 'px'; tWin.style.top = '70px'; } tRender(); }
}
tBtn.onclick = () => tShow(tWin.hidden);
/* drag by the header */
tWin.querySelector('.tsthd').addEventListener('pointerdown', e => {
  if (e.target.closest('button') || tPin) return; e.preventDefault();
  const r = tWin.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const mv = ev => { tWin.style.left = Math.min(innerWidth - 60, Math.max(0, ev.clientX - dx)) + 'px'; tWin.style.top = Math.min(innerHeight - 40, Math.max(0, ev.clientY - dy)) + 'px'; };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); tSaveWin(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
const tRes = t => T_RES.some(([k]) => k === t.result) ? t.result : 'todo';
function tRender() {
  if (tWin.hidden) { tBadge(); return; }
  const n = tests.length, done = tests.filter(t => tRes(t) !== 'todo').length, pass = tests.filter(t => tRes(t) === 'pass').length, bad = tests.filter(t => /fail|partly/.test(tRes(t))).length;
  tWin.querySelector('.tstsum').textContent = done + ' of ' + n + ' tested · ' + pass + ' pass' + (bad ? ' · ' + bad + ' to fix' : '');
  tWin.querySelector('.tstprog i').style.width = (n ? done / n * 100 : 0) + '%';
  tWin.querySelector('.tstfil').innerHTML = [['all', 'All'], ['todo', 'To test'], ['bad', 'To fix'], ['plan', 'Planned']].map(([k, l]) => '<button data-tf="' + k + '"' + (tFilter === k ? ' class="on"' : '') + '>' + l + '</button>').join('');
  const show = tests.filter(t => tFilter === 'all' || (tFilter === 'plan' ? t.planned : tFilter === 'todo' ? tRes(t) === 'todo' && !t.planned : /fail|partly/.test(tRes(t))));
  let h = '', grp = null;
  for (const t of show) {
    if (t.round !== grp) { grp = t.round; const g = tests.filter(x => x.round === grp); h += '<div class="tstgrp">' + esc(grp || 'Other') + '<span class="mute">' + g.filter(x => tRes(x) !== 'todo').length + '/' + g.length + '</span></div>'; }
    const r = tRes(t), noteOpen = tOpenNotes.has(t.id) || !!t.note || r === 'fail' || r === 'partly';
    h += '<div class="tstit r-' + r + (t.planned ? ' planned' : '') + '" data-tid="' + esc(t.id) + '"><div class="tsttop"><div class="tsttx"><b>' + esc(t.check) + '</b> <span class="tstarea">' + esc(t.area || '') + '</span>' + (t.planned ? ' <span class="tstplan">Planned</span>' : '') +
      (t.how ? '<div class="tsthow">' + esc(t.how) + '</div>' : '') + (t.reply ? '<div class="tstrep"><b>Claude:</b> ' + esc(t.reply) + '</div>' : '') + '</div><div class="tstres">' +
      T_RES.map(([k, ic, l]) => '<button data-tr="' + k + '" class="' + k + (r === k ? ' on' : '') + '" title="' + l + (r === k ? ' (click again to clear)' : '') + '">' + ic + '</button>').join('') + '</div></div>' +
      (noteOpen ? '<textarea class="tstnote" rows="2" placeholder="What went wrong? (Claude reads this)">' + esc(t.note || '') + '</textarea>' : '<button class="tstaddn">+ note</button>') + '</div>';
  }
  tWin.querySelector('.tstlist').innerHTML = h || '<p class="mute" style="padding:10px">' + (n ? 'Nothing here with this filter.' : db ? 'No tests yet. Ask Claude to add a checklist.' : 'Connecting to the library…') + '</p>';
  tBadge();
}
function tBadge() { const n = tests.length, done = tests.filter(t => tRes(t) !== 'todo').length; tBtn.querySelector('span').textContent = n ? 'Tests ' + done + '/' + n : 'Tests'; }
const tWrite = (id, data) => { if (!db) return toast('Library storage is not reachable'); db.doc('tests/' + id).update({...data, updatedAt: nowISO()}).catch(e => toast('Could not save: ' + e.message)); };
tWin.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tclose != null) return tShow(false);
  if (b.dataset.tpin != null) { tPinSet(!tPin); return; }
  if (b.dataset.tf) { tFilter = b.dataset.tf; store.set('testsFilter', tFilter); return tRender(); }
  const it = b.closest('.tstit'); if (!it) return; const t = tests.find(x => x.id === it.dataset.tid); if (!t) return;
  if (b.classList.contains('tstaddn')) { tOpenNotes.add(t.id); tRender(); tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); return; }
  if (b.dataset.tr) { const r = tRes(t) === b.dataset.tr ? 'todo' : b.dataset.tr; t.result = r; if (r === 'fail' || r === 'partly') tOpenNotes.add(t.id); tRender(); tWrite(t.id, {result: r}); }
});
tWin.addEventListener('change', e => { const ta = e.target.closest('.tstnote'); if (!ta) return; const id = ta.closest('.tstit').dataset.tid, t = tests.find(x => x.id === id); if (!t || (t.note || '') === ta.value) return; t.note = ta.value; tWrite(id, {note: ta.value}); });
/* keys typed in a note must not move the model */
tWin.addEventListener('keydown', e => e.stopPropagation());
{ const go = () => {
    if (!db) return setTimeout(go, 400);
    db.collection('tests').onSnapshot(s => {
      tests = s.docs.map(x => ({id: x.id, ...x.data()})).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.check || '').localeCompare(String(b.check || '')));
      const ae = document.activeElement; if (ae?.classList?.contains('tstnote') && tWin.contains(ae)) return tBadge();   // don't wipe a note while typing
      tRender();
    }, () => {});
  }; go(); }
/* resize: the corner while floating, the left edge while pinned */
for (const [cls, edge] of [['.tstrz', 'corner'], ['.tstrzl', 'left']]) tWin.querySelector(cls).addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation(); const r = tWin.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
  const mv = ev => {
    if (edge === 'left') { const w = Math.min(innerWidth * 0.6, Math.max(280, r.width - (ev.clientX - x0))); document.documentElement.style.setProperty('--tstw', w + 'px'); store.set('testsPinW', Math.round(w)); }
    else { tWin.style.width = Math.max(300, r.width + ev.clientX - x0) + 'px'; tWin.style.height = Math.max(200, r.height + ev.clientY - y0) + 'px'; }
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (edge === 'corner') tSaveWin(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
tPinSet(tPin);
if (store.get('testsOpen', false)) tShow(true);
