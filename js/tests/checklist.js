'use strict';
/* tests/checklist.js: test checklist window (db tests) */

/* ================= test checklist =================
   tests/<id>: {order, round, area, check, how, result:'todo'|'pass'|'partly'|'fail', note, updatedAt}.
   Claude adds the items; the window only writes result, note and updatedAt, so Claude can read what passed and what to fix. */
let tests, tFilter, tOpenNotes;

function wire_tests_checklist() {
  tests = [];
  tFilter = store.get('testsFilter', 'all');
  tOpenNotes = new Set();
  tBtn = document.createElement('button');
  tBtn.className = 'tstbtn';
  tBtn.title = 'Test checklist: tick features while you try them';
  tBtn.innerHTML = '✓ <span>Tests</span>';
  document.querySelector('.side > header')?.insertBefore(tBtn, document.querySelector('.side > header .hdopts'));
  tWin = document.createElement('div');
  tWin.className = 'fwin tstwin';
  tWin.hidden = true;
  tWin.innerHTML = '<div class="fwhd tsthd"><b>Test checklist</b><span class="tstsum mute"></span><button class="ic" data-tpin title="Pin to the right edge (the 3D view makes room)">📌</button><button class="ic" data-tclose title="Close">✕</button></div>' +
    '<div class="tstbar"><div class="tstprog"><i></i></div><div class="seg2 tstfil"></div></div><div class="tstlist"></div><div class="tstrz" title="Drag to resize"></div><div class="tstrzl" title="Drag to resize"></div>';
  document.body.appendChild(tWin);
  { const L = store.get('testsWin', null); if (L) Object.assign(tWin.style, {left: L.x + 'px', top: L.y + 'px', width: L.w + 'px', height: L.h + 'px'}); }
  new ResizeObserver(() => { if (!tWin.hidden && !tPin) tSaveWin(); }).observe(tWin);
  tPin = store.get('testsPin', false);
  tBtn.onclick = () => tShow(tWin.hidden);
  /* drag by the header */
  tWin.querySelector('.tsthd').addEventListener('pointerdown', e => {
    if (e.target.closest('button') || tPin) return; e.preventDefault();
    const r = tWin.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => { tWin.style.left = Math.min(innerWidth - 60, Math.max(0, ev.clientX - dx)) + 'px'; tWin.style.top = Math.min(innerHeight - 40, Math.max(0, ev.clientY - dy)) + 'px'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); tSaveWin(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  T_STN = Object.fromEntries(T_ST.map(([k], i) => [k, i]));
  { const old = {todo: 'test', bad: 'fix', plan: 'planned'}; if (old[tFilter]) tFilter = old[tFilter]; }
  tByRound = store.get('testsByRound', false);
  tWin.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tclose != null) return tShow(false);
    if (b.dataset.tpin != null) { tPinSet(!tPin); return; }
    if (b.dataset.tgrp != null) { tByRound = !tByRound; store.set('testsByRound', tByRound); return tRender(); }
    if (b.dataset.tf) { tFilter = b.dataset.tf; store.set('testsFilter', tFilter); return tRender(); }
    const it = b.closest('.tstit'); if (!it) return; const t = tests.find(x => x.id === it.dataset.tid); if (!t) return;
    if (b.classList.contains('tstaddn')) { tOpenNotes.add(t.id); tRender(); tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); return; }
    if (b.classList.contains('tstdone')) { tHold.delete(t.id); tOpenNotes.delete(t.id); const ta = it.querySelector('.tstnote'); if (ta && (t.note || '') !== ta.value) { t.note = ta.value; tWrite(t.id, {note: ta.value}); } return tRender(); }
    if (b.dataset.tarch != null) { if (!tHold.has(t.id)) tHold.set(t.id, tSt(t)); t.archived = !t.archived; tRender(); tWrite(t.id, t.archived ? {archived: true, archivedAt: nowISO()} : {archived: false}); return; }
    if (b.dataset.tr) {
      /* clicking your current result again keeps it (it used to clear it, which sent the item back to "Ready to test") and opens the note */
      if (tRes(t) === b.dataset.tr) { tOpenNotes.add(t.id); tRender(); tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); return; }
      if (!tHold.has(t.id)) tHold.set(t.id, tSt(t)); const r = b.dataset.tr; t.result = r; if (r === 'fail' || r === 'partly') tOpenNotes.add(t.id); tRender(); tWrite(t.id, {result: r});
      if (r === 'fail' || r === 'partly') tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); }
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
}

const T_RES = [['pass', '✓', 'Pass'], ['partly', '~', 'Partly'], ['fail', '✕', 'Fail']];

let tBtn;

let tWin;

const tSaveWin = () => { const r = tWin.getBoundingClientRect(); if (r.width) store.set('testsWin', {x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height)}); };

let tPin;

function tPinSet(on) {
  tPin = !!on && !document.body.classList.contains('phone'); store.set('testsPin', tPin);
  document.body.classList.toggle('tstpin', tPin && !tWin.hidden); tWin.classList.toggle('pinned', tPin);
  tWin.querySelector('[data-tpin]').classList.toggle('on', tPin); tWin.querySelector('[data-tpin]').title = tPin ? 'Unpin: float over the 3D view again' : 'Pin to the right edge (the 3D view makes room)';
  document.documentElement.style.setProperty('--tstw', (store.get('testsPinW', 380)) + 'px');
}

function tShow(on) {
  if (!on) tHold.clear();
  tWin.hidden = !on; document.body.classList.toggle('tstpin', tPin && on); tBtn.classList.toggle('on', on); store.set('testsOpen', on);
  if (on && !tPin) { const r = tWin.getBoundingClientRect(); if (r.right > innerWidth || r.bottom > innerHeight || r.left < 0 || r.top < 0) { tWin.style.left = Math.max(8, innerWidth - 400) + 'px'; tWin.style.top = '70px'; } tRender(); }
}

const tRes = t => T_RES.some(([k]) => k === t.result) ? t.result : 'todo';

/* round 15: one clear stage per item, so "planned", "open issue" and "partly" no longer mix.
   Claude sets t.stage ('retest' | 'split' | 'planned' | 'test') and t.stageAt; your own result always wins once you test again after stageAt. */
const T_ST = [['fix', 'Needs a fix', 'You marked it partly or failed, and it is not fixed yet'], ['retest', 'Fixed, test again', 'Claude changed it after your last result: try it again'],
  ['test', 'Ready to test', 'Built and waiting for your first test'], ['planned', 'Not built yet', 'From your notes, still to build'],
  ['split', 'Split into separate items', 'The open parts moved to their own items, so this one needs nothing'], ['pass', 'Passed', 'You marked it as passing'],
  ['archived', 'Archived', 'Put aside: not needed or not now. Not the same as fixed; unarchive it any time']];

let T_STN;

function tStage(t) {
  if (t.archived) return 'archived';
  const r = tRes(t);
  if (r === 'pass') return 'pass';
  if (t.planned || t.stage === 'planned') return 'planned';
  if (t.stage === 'split') return 'split';
  const fresh = t.stage === 'retest' && (!t.stageAt || !t.updatedAt || t.updatedAt <= t.stageAt);
  if (t.by === 'you') return fresh ? 'retest' : 'fix';
  if (r === 'fail' || r === 'partly') return fresh ? 'retest' : 'fix';
  return t.stage === 'retest' ? 'retest' : 'test';
}

let tByRound;

const T_FIL = [['all', 'All'], ['test', 'To test'], ['fix', 'Needs fix'], ['planned', 'Not built'], ['pass', 'Passed'], ['archived', 'Archived']];

/* items you just changed stay where they are until you press Done (or close the window), so they don't jump away while you write */
const tHold = new Map(), tSt = t => tHold.has(t.id) ? tHold.get(t.id) : tStage(t);

const tShows = (t, f) => f === 'all' ? tSt(t) !== 'archived' : f === 'test' ? /test|retest/.test(tSt(t)) : tSt(t) === f;

function tRender() {
  if (tWin.hidden) { tBadge(); return; }
  const cnt = {}; for (const t of tests) { const g = tSt(t); cnt[g] = (cnt[g] || 0) + 1; }
  const live = tests.filter(t => !/planned|split|archived/.test(tSt(t))), done = live.filter(t => tSt(t) === 'pass').length;
  tWin.querySelector('.tstsum').textContent = T_ST.filter(([k]) => cnt[k]).map(([k, l]) => cnt[k] + ' ' + (k === 'retest' ? 'to retest' : k === 'test' ? 'to test' : k === 'fix' ? 'to fix' : k === 'planned' ? 'not built' : k === 'split' ? 'split' : k === 'archived' ? 'archived' : 'passed')).join(' · ');
  tWin.querySelector('.tstprog i').style.width = (live.length ? done / live.length * 100 : 0) + '%';
  tWin.querySelector('.tstfil').innerHTML = T_FIL.map(([k, l]) => '<button data-tf="' + k + '"' + (tFilter === k ? ' class="on"' : '') + '>' + l +
    (k === 'all' ? '' : ' <span class="mute">' + (k === 'test' ? (cnt.test || 0) + (cnt.retest || 0) : cnt[k] || 0) + '</span>') + '</button>').join('') +
    '<button data-tgrp class="tstgrpbtn' + (tByRound ? ' on' : '') + '" title="Group the list by round instead of by status">By round</button>';
  if (!T_FIL.some(([k]) => k === tFilter)) tFilter = 'all';
  const show = tests.filter(t => tShows(t, tFilter));
  const key = t => tByRound ? (t.round || 'Other') : tSt(t);
  if (!tByRound) show.sort((a, b) => T_STN[tSt(a)] - T_STN[tSt(b)]);   // stable: keeps the round order inside each status
  let h = '', grp = null;
  for (const t of show) {
    const st = tSt(t);
    if (key(t) !== grp) {
      grp = key(t);
      if (tByRound) { const g = tests.filter(x => (x.round || 'Other') === grp); h += '<div class="tstgrp">' + esc(grp) + '<span class="mute">' + g.filter(x => tSt(x) === 'pass').length + '/' + g.length + ' passed</span></div>'; }
      else { const d = T_ST[T_STN[st]]; h += '<div class="tstgrp st-' + st + '"><span><i class="tstdot"></i>' + d[1] + '</span><span class="mute">' + show.filter(x => tSt(x) === st).length + '</span></div><div class="tstgdesc mute">' + d[2] + '</div>'; }
    }
    const r = tRes(t), noteOpen = tOpenNotes.has(t.id) || !!t.note || st === 'fix';
    h += '<div class="tstit r-' + r + ' st-' + st + '" data-tid="' + esc(t.id) + '"><div class="tsttop"><div class="tsttx"><div class="tsttags"><span class="tststage">' + T_ST[T_STN[st]][1] + '</span>' +
      (t.area ? '<span class="tstarea">' + esc(t.area) + '</span>' : '') + (!tByRound && t.round ? '<span class="tstround">' + esc(String(t.round).split(':')[0]) + '</span>' : '') + '</div><b>' + esc(t.check) + '</b>' +
      (t.how ? '<div class="tsthow">' + esc(t.how) + '</div>' : '') + (t.reply ? '<div class="tstrep"><b>Claude:</b> ' + esc(t.reply) + '</div>' : '') + '</div><div class="tstres">' +
      T_RES.map(([k, ic, l]) => '<button data-tr="' + k + '" class="' + k + (r === k ? ' on' : '') + '" title="' + l + (r === k ? ' (your result)' : '') + '">' + ic + '</button>').join('') + '<button data-tarch class="tarch' + (t.archived ? ' on' : '') + '" title="' + (t.archived ? 'Unarchive: bring it back' : 'Archive: put it aside (not needed or not now). Not the same as fixed') + '">' + (t.archived ? '↩' : '🗄') + '</button></div></div>' +
      (tHold.has(t.id) && tStage(t) !== st ? '<div class="tstpend"><span>Your result: <b>' + ({pass:'Pass', partly:'Partly', fail:'Fail', todo:'none'}[r]) + '</b>' + (t.archived ? ' · archived' : '') + '. Moves to “' + T_ST[T_STN[tStage(t)]][1] + '” when you are done.</span><button class="tstdone">Done</button></div>' : '') + (noteOpen ? '<textarea class="tstnote" rows="2" placeholder="What went wrong? (Claude reads this)">' + esc(t.note || '') + '</textarea>' : '<button class="tstaddn">+ note</button>') + '</div>';
  }
  tWin.querySelector('.tstlist').innerHTML = h || '<p class="mute" style="padding:10px">' + (tests.length ? 'Nothing here with this filter.' : db ? 'No tests yet. Ask Claude to add a checklist.' : 'Connecting to the library…') + '</p>';
  tBadge();
}

function tBadge() { const live = tests.filter(t => !/planned|split|archived/.test(tStage(t))), todo = live.filter(t => /test|retest|fix/.test(tStage(t))).length; tBtn.querySelector('span').textContent = tests.length ? 'Tests' + (todo ? ' · ' + todo + ' open' : ' ✓') : 'Tests'; tBtn.title = 'Test checklist: ' + todo + ' item(s) to test or fix'; }

const tWrite = (id, data) => { if (!db) return toast('Library storage is not reachable'); db.doc('tests/' + id).update({...data, updatedAt: nowISO()}).catch(e => toast('Could not save: ' + e.message)); };
