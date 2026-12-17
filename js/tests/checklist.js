'use strict';
/* tests/checklist.js: test checklist window (db tests) */

/* ================= test checklist =================
   tests/<id>: {order, round, area, check, how, result:'todo'|'pass'|'partly'|'fail', note, updatedAt}.
   Claude adds the items; the window only writes result, note and updatedAt, so Claude can read what passed and what to fix. */
let tests, tFilter, tOpenNotes, tCat;

function wire_tests_checklist() {
  tests = [];
  tFilter = store.get('testsFilter', 'all');
  tCat = store.get('testsCat', '');
  tOpenNotes = new Set();
  tBtn = document.createElement('button');
  tBtn.className = 'tstbtn';
  tBtn.title = 'Test checklist: tick features while you try them';
  tBtn.innerHTML = '✓ <span>Tests</span>';
  document.querySelector('.side > header')?.insertBefore(tBtn, document.querySelector('.side > header .hdopts'));
  /* Round 32: the checklist is a normal tool window (js/ui/tool-windows.js, key 'tests'). The docking system gives it its
     title bar, move, resize, float, dock as a side tab, split, and pin to the right, like Measurements or Sections.
     This box is only the content. */
  tWin = document.createElement('div');
  tWin.className = 'tstbox';
  tWin.id = 'tstbox';
  tWin.hidden = true;
  tWin.innerHTML = '<div class="tsthd"><span class="tstsum mute"></span><button class="ic" data-tcopy title="Copy the open items shown below as a short brief for Claude (paste it in the chat)">⧉ Copy for Claude</button><button class="ic" data-tcopycat title="Copy every open item, one brief per category (one per fix thread)">⧉ By category</button></div>' +
    '<div class="tstbar"><div class="tstprog"><i></i></div><div class="seg2 tstfil"></div><div class="tstcatrow"><select class="tstcatsel" title="Show one fix category"></select><button class="tstnewbtn" data-tnew title="Show only items Claude added or changed since you last tested them">New only</button><button class="tstseenbtn" data-tseen title="Clear the New badges: count everything shown as seen">Mark seen</button></div>' + fqHtml('tests', 'Search checks, notes, replies, ids') + '</div><div class="tstbulk" hidden></div><div class="tstlist"></div>';
  $('stage').appendChild(tWin);
  tBtn.onclick = () => tShow(tWin.hidden || (typeof pMode === 'function' && pMode('tests') === 'hide'));
  T_STN = Object.fromEntries(T_ST.map(([k], i) => [k, i]));
  { const old = {todo: 'test', bad: 'fix', plan: 'planned'}; if (old[tFilter]) tFilter = old[tFilter]; }
  tGrpBy = store.get('testsGroupBy', store.get('testsByRound', false) ? 'round' : 'status'); tFold = new Set(store.get('testsFold', [])); tSel = new Set();
  tNewOnly = store.get('testsNewOnly', false);
  tSeen = store.get('testsSeen', null);
  fqWatch('tests', tRender);
  tWin.querySelector('.tstcatsel').addEventListener('change', e => { tCat = e.target.value; store.set('testsCat', tCat); tRender(); });
  tWin.addEventListener('click', e => {
    { const g = e.target.closest('.tstgrp[data-gk]'); if (g && !e.target.closest('input,button')) { const k = g.dataset.gk; tFold.has(k) ? tFold.delete(k) : tFold.add(k); store.set('testsFold', [...tFold]); return tRender(); } }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tcopycat != null) return tCopyByCat();
    if (b.dataset.tgcopy != null) { const k = b.closest('.tstgrp').dataset.gk; return tCopy(tests.filter(t => tInCat(t) && tGrpBy + ':' + tKey(t) === k && /fix|retest|test/.test(tStage(t)))); }
    if (b.dataset.tcopy != null) return tCopy(tests.filter(t => tShows(t, tFilter) && tInCat(t) && /fix|retest|test|planned/.test(tSt(t))));
    if (b.dataset.tnew != null) { tNewOnly = !tNewOnly; store.set('testsNewOnly', tNewOnly); return tRender(); }
    if (b.dataset.tseen != null) { for (const t of tests) if (tShows(t, tFilter) && tInCat(t) && tMatch(t)) tMarkSeen(t); tSaveSeen(); return tRender(); }
    if (b.dataset.tbulk) return tBulk(b.dataset.tbulk);
    if (b.dataset.tf) { tFilter = b.dataset.tf; store.set('testsFilter', tFilter); return tRender(); }
    const it = b.closest('.tstit'); if (!it) return; const t = tests.find(x => x.id === it.dataset.tid); if (!t) return;
    if (b.dataset.tcp != null) return tCopy([t]);
    if (b.dataset.tprio != null) { const o = ['', 'high', 'med', 'low'], n = o[(o.indexOf(t.prio || '') + 1) % o.length]; t.prio = n; tRender(); tWrite(t.id, {prio: n}); return; }
    if (b.classList.contains('tstaddn')) { tOpenNotes.add(t.id); tRender(); tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); return; }
    if (b.classList.contains('tstdone')) { tHold.delete(t.id); tOpenNotes.delete(t.id); const ta = it.querySelector('.tstnote'); if (ta && (t.note || '') !== ta.value) { t.note = ta.value; tWrite(t.id, {note: ta.value}); } return tRender(); }
    if (b.dataset.tarch != null) { if (!tHold.has(t.id)) tHold.set(t.id, tSt(t)); t.archived = !t.archived; tRender(); tWrite(t.id, t.archived ? {archived: true, archivedAt: nowISO()} : {archived: false}); return; }
    if (b.dataset.tr) {
      /* clicking your current result again keeps it (it used to clear it, which sent the item back to "Ready to test") and opens the note */
      if (tRes(t) === b.dataset.tr && tStage(t) !== 'retest') { tOpenNotes.add(t.id); tRender(); tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); return; }
      if (!tHold.has(t.id)) tHold.set(t.id, tSt(t)); const r = b.dataset.tr, w = tResData(t, r); t.result = r; if (r === 'fail' || r === 'partly') tOpenNotes.add(t.id); tRender(); tWrite(t.id, w);
      if ((r === 'fail' || r === 'partly') && !b.dataset.tkey) tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"] .tstnote')?.focus(); }
  });
  tWin.addEventListener('change', e => {
    if (e.target.classList.contains('tstgrpsel')) { tGrpBy = e.target.value; store.set('testsGroupBy', tGrpBy); return tRender(); }
    if (e.target.classList.contains('tstchk')) { const id = e.target.closest('.tstit').dataset.tid; e.target.checked ? tSel.add(id) : tSel.delete(id); return tBulkUI(); }
    if (e.target.classList.contains('tstgchk')) { const k = e.target.closest('.tstgrp').dataset.gk; for (const t of tShown) if (tGrpBy + ':' + tKey(t) === k) e.target.checked ? tSel.add(t.id) : tSel.delete(t.id); return tRender(); }
  });
  tWin.addEventListener('change', e => { const ta = e.target.closest('.tstnote'); if (!ta) return; const id = ta.closest('.tstit').dataset.tid, t = tests.find(x => x.id === id); if (!t || (t.note || '') === ta.value) return; t.note = ta.value; tWrite(id, {note: ta.value}); });
  /* keys typed in a note must not move the model */
  tWin.addEventListener('keydown', e => { e.stopPropagation(); tKeys(e); });
  { const go = () => {
      if (!db) return setTimeout(go, 400);
      db.collection('tests').onSnapshot(s => {
        tests = s.docs.map(x => ({id: x.id, ...x.data()})).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.check || '').localeCompare(String(b.check || '')));
        /* first run on this device: count items you already tested as seen, so New starts with what changed after your result */
        if (!tSeen) { tSeen = {}; for (const t of tests) if (t.updatedAt && !tNew(t)) tSeen[t.id] = tSig(t); tSaveSeen(); }
        const ae = document.activeElement; if (ae?.classList?.contains('tstnote') && tWin.contains(ae)) return tBadge();   // don't wipe a note while typing
        tRender();
      }, () => {});
    }; go(); }
  /* the old own-window settings (position, pin to edge) are replaced by the docking system */
  for (const k of ['testsWin', 'testsPin', 'testsPinW']) try { store.set(k, null); } catch {}
  if (store.get('testsOpen', false)) tShow(true);
}

const T_RES = [['pass', '✓', 'Pass'], ['partly', '~', 'Partly'], ['fail', '✕', 'Fail']];

let tBtn;

let tWin;



function tShow(on) {
  if (!on) tHold.clear();
  tWin.hidden = !on; tBtn.classList.toggle('on', on); store.set('testsOpen', on);
  if (on) {
    /* bring the panel forward wherever it lives: floating window, side tab or right dock */
    try { if (!TOOLW || !twOf('tests')) throw 0; if (pMode('tests') === 'hide') pSet('tests', pLay.tests?.was === 'dock' ? 'dock' : 'float'); else if (pMode('tests') === 'dock') zShow('tests'); else pFront('tests'); twShut.delete('tests'); twSync('tests', true); } catch {}
    tRender();
  }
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

let tGrpBy, tFold, tSel, tShown = [];

const T_FIL = [['all', 'All'], ['test', 'To test'], ['retest', 'Retest'], ['fix', 'Needs fix'], ['planned', 'Not built'], ['pass', 'Passed'], ['archived', 'Archived']];

/* items you just changed stay where they are until you press Done (or close the window), so they don't jump away while you write */
const tHold = new Map(), tSt = t => tHold.has(t.id) ? tHold.get(t.id) : tStage(t);

const tShows = (t, f) => f === 'all' ? tSt(t) !== 'archived' : f === 'test' ? /test|retest/.test(tSt(t)) : f === 'retest' ? tSt(t) === 'retest' : tSt(t) === f;

function tRender() {
  if (tWin.hidden) { tBadge(); return; }
  const cnt = {}; for (const t of tests) { const g = tSt(t); cnt[g] = (cnt[g] || 0) + 1; }
  const live = tests.filter(t => !/planned|split|archived/.test(tSt(t))), done = live.filter(t => tSt(t) === 'pass').length;
  tWin.querySelector('.tstsum').textContent = T_ST.filter(([k]) => cnt[k]).map(([k, l]) => cnt[k] + ' ' + (k === 'retest' ? 'to retest' : k === 'test' ? 'to test' : k === 'fix' ? 'to fix' : k === 'planned' ? 'not built' : k === 'split' ? 'split' : k === 'archived' ? 'archived' : 'passed')).join(' · ');
  tWin.querySelector('.tstprog i').style.width = (live.length ? done / live.length * 100 : 0) + '%';
  tWin.querySelector('.tstfil').innerHTML = T_FIL.map(([k, l]) => '<button data-tf="' + k + '"' + (tFilter === k ? ' class="on"' : '') + '>' + l +
    (k === 'all' ? '' : ' <span class="mute">' + (k === 'test' ? (cnt.test || 0) + (cnt.retest || 0) : cnt[k] || 0) + '</span>') + '</button>').join('') +
    '<select class="tstgrpsel" title="Group the list">' + [['status', 'By status'], ['round', 'By round'], ['cat', 'By category']].map(([k, l]) => '<option value="' + k + '"' + (tGrpBy === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  if (!T_FIL.some(([k]) => k === tFilter)) tFilter = 'all';
  tCatUI();
  const nNew = tests.filter(t => tShows(t, tFilter) && tInCat(t) && tNew(t)).length;
  { const nb = tWin.querySelector('.tstnewbtn'); nb.classList.toggle('on', tNewOnly); nb.textContent = 'New only' + (nNew ? ' · ' + nNew : ''); tWin.querySelector('.tstseenbtn').hidden = !nNew; }
  const show = tests.filter(t => tShows(t, tFilter) && tInCat(t) && tMatch(t) && (!tNewOnly || tNew(t)));
  if (!['status', 'round', 'cat'].includes(tGrpBy)) tGrpBy = 'status';
  if (tGrpBy === 'status') show.sort((a, b) => T_STN[tSt(a)] - T_STN[tSt(b)] || tPrioN(a) - tPrioN(b));   // stable: keeps the round order inside each status
  else if (tGrpBy === 'cat') show.sort((a, b) => (tKey(a) === '(none)') - (tKey(b) === '(none)') || tKey(a).localeCompare(tKey(b)));
  else { const first = {}; show.forEach((t, i) => { const k = tKey(t); if (!(k in first)) first[k] = i; }); show.sort((a, b) => first[tKey(a)] - first[tKey(b)]); }   // rounds in list order, kept together
  tShown = show; for (const id of [...tSel]) if (!show.some(t => t.id === id)) tSel.delete(id);
  let h = '', grp = null, folded = false;
  for (const t of show) {
    const st = tSt(t);
    if (tKey(t) !== grp) {
      grp = tKey(t); const gk = tGrpBy + ':' + grp, inG = show.filter(x => tKey(x) === grp); folded = tFold.has(gk);
      const allSel = inG.every(x => tSel.has(x.id)), gchk = '<input type="checkbox" class="tstgchk" title="Select every item shown in this group"' + (allSel ? ' checked' : '') + '>';
      if (tGrpBy === 'status') { const d = T_ST[T_STN[st]]; h += '<div class="tstgrp st-' + st + (folded ? ' fold' : '') + '" data-gk="' + esc(gk) + '" title="Click to fold or unfold"><span><i class="tstchev">▾</i>' + gchk + '<i class="tstdot"></i>' + d[1] + '</span><span class="mute">' + inG.length + '</span></div>' + (folded ? '' : '<div class="tstgdesc mute">' + d[2] + '</div>'); }
      else h += tGrpHead(grp, gk, gchk, folded, inG.length);
    }
    if (folded) continue;
    const r = tRes(t), noteOpen = tOpenNotes.has(t.id) || !!t.note || st === 'fix';
    h += '<div class="tstit r-' + r + ' st-' + st + '" tabindex="0" data-tid="' + esc(t.id) + '"><div class="tsttop"><div class="tsttx"><div class="tsttags"><input type="checkbox" class="tstchk" title="Select for a bulk result"' + (tSel.has(t.id) ? ' checked' : '') + '>' + (tNew(t) ? '<span class="tstnew" title="Claude added or changed this since you last tested it">New</span>' : '') + '<span class="tststage">' + T_ST[T_STN[st]][1] + '</span>' + '<button class="tstprio' + (t.prio ? ' p-' + esc(t.prio) : '') + '" data-tprio title="Priority: click to change (High, Medium, Low, none)">' + (T_PRIO[t.prio] || '⚑') + '</button>' + (t.reopen ? '<span class="tstreopen" title="Failed again after a fix ' + t.reopen + ' time(s)">↺ ' + t.reopen + '</span>' : '') +
      (tCatOf(t) ? '<span class="tstarea tstcat" title="Fix category' + (t.area && t.area !== tCatOf(t) ? ' (area: ' + esc(t.area) + ')' : '') + '">' + esc(tCatOf(t)) + '</span>' : '') + (tGrpBy !== 'round' && t.round ? '<span class="tstround">' + esc(String(t.round).split(':')[0]) + '</span>' : '') + '</div><b>' + esc(t.check) + '</b>' +
      (t.how ? '<div class="tsthow">' + esc(t.how) + '</div>' : '') + (t.reply || t.commit || t.version ? '<div class="tstrep"><b>Claude:</b> ' + tLinks(t.reply || '') + tFixedIn(t) + '</div>' : '') + '</div><div class="tstres">' +
      T_RES.map(([k, ic, l]) => '<button data-tr="' + k + '" class="' + k + (r === k ? ' on' : '') + '" title="' + l + (r === k ? ' (your result)' : '') + '">' + ic + '</button>').join('') + '<button data-tcp class="tcp" title="Copy this item as a short brief for Claude">⧉</button><button data-tarch class="tarch' + (t.archived ? ' on' : '') + '" title="' + (t.archived ? 'Unarchive: bring it back' : 'Archive: put it aside (not needed or not now). Not the same as fixed') + '">' + (t.archived ? '↩' : '🗄') + '</button></div></div>' +
      (tHold.has(t.id) && tStage(t) !== st ? '<div class="tstpend"><span>Your result: <b>' + ({pass:'Pass', partly:'Partly', fail:'Fail', todo:'none'}[r]) + '</b>' + (t.archived ? ' · archived' : '') + '. Moves to “' + T_ST[T_STN[tStage(t)]][1] + '” when you are done.</span><button class="tstdone">Done</button></div>' : '') + (noteOpen ? '<textarea class="tstnote" rows="2" placeholder="What went wrong? (Claude reads this)">' + esc(t.note || '') + '</textarea>' : '<button class="tstaddn">+ note</button>') + '</div>';
  }
  tBulkUI();
  tWin.querySelector('.tstlist').innerHTML = h || '<p class="mute" style="padding:10px">' + (tests.length ? (fqOn('tests') ? 'No checks match the search.' : tNewOnly ? 'Nothing new since your last test.' : 'Nothing here with this filter.') : db ? 'No tests yet. Ask Claude to add a checklist.' : 'Connecting to the library…') + '</p>';
  tBadge();
}

function tBadge() { const live = tests.filter(t => !/planned|split|archived/.test(tStage(t))), todo = live.filter(t => /test|retest|fix/.test(tStage(t))).length; tBtn.querySelector('span').textContent = tests.length ? 'Tests' + (todo ? ' · ' + todo + ' open' : ' ✓') : 'Tests'; tBtn.title = 'Test checklist: ' + todo + ' item(s) to test or fix'; }

const tWrite = (id, data) => { { const t = tests.find(x => x.id === id); if (t) { const was = tNew(t); tMarkSeen(t); tSaveSeen(); if (was) tRender(); } } if (!db) return toast('Library storage is not reachable'); db.doc('tests/' + id).update({...data, updatedAt: nowISO()}).catch(e => toast('Could not save: ' + e.message)); };

/* ---------- Round 32: fix categories (t.cat) and short briefs for Claude ----------
   Each category owns a set of files (ISSUES.md in the repo). The issue picker uses the same table to guess the category
   from the files that build the element you point at. */
const T_CATS = [
  ['Measurements', /^js\/(measure\/|camera\/dims|analyse\/quantities)/],
  ['Sections', /^js\/(sections\/|sheets\/on-section)/],
  ['Sheets (PDF)', /^js\/sheets\//],
  ['Transform', /^js\/(move\/|model\/transform)/],
  ['Working axes', /^js\/camera\/(frame|axes-from-lines|project-axes)/],
  ['Colours', /^js\/colours\//],
  ['Display & grids', /^js\/display\//],
  ['Selection & search', /^js\/(search\/|core\/(visibility|undo)|ui\/menus)/],
  ['Navigation', /^js\/camera\/(cube|walk|navmodes|projection|minimap|xr|flythrough)/],
  ['Compare', /^js\/compare\//],
  ['Loading & library', /^js\/(library\/|model\/load|ui\/loading)/],
  ['Checklist', /^js\/tests\//],
  ['Analyse', /^js\/analyse\//],
  ['Comments', /^js\/comments\//],
  ['Model', /^js\/model\//],
  ['General', /./]];

const tCatOf = t => t.cat || '';
const tCatForFile = f => (T_CATS.find(([, rx]) => rx.test(f)) || ['General'])[0];
const tInCat = t => !tCat || tCatOf(t) === tCat || (tCat === '(none)' && !tCatOf(t));

function tCatUI() {
  const sel = tWin.querySelector('.tstcatsel'); if (!sel) return;
  const n = {}; for (const t of tests) if (tShows(t, tFilter)) { const c = tCatOf(t) || '(none)'; n[c] = (n[c] || 0) + 1; }
  const cats = [...new Set(tests.map(t => tCatOf(t) || '(none)'))].sort((a, b) => (a === 'General') - (b === 'General') || a.localeCompare(b));
  if (tCat && !cats.includes(tCat)) tCat = '';
  sel.innerHTML = '<option value="">All categories</option>' + cats.map(c => '<option value="' + esc(c) + '"' + (c === tCat ? ' selected' : '') + '>' + esc(c) + ' (' + (n[c] || 0) + ')</option>').join('');
}

/* a brief Claude can act on without opening the database: id, category, result, your note, where it is and which files */
function tBrief(t) {
  const u = t.ui, c = t.ctx, L = ['tests/' + t.id + ' [' + (tCatOf(t) || t.area || '?') + '] ' + (t.check || '') + ' (' + ({pass: 'pass', partly: 'partly', fail: 'fail'}[t.result] || 'todo') + ', ' + tStage(t) + ')'];
  if (t.reopen) L.push('Reopened ' + t.reopen + ' time(s): failed again after a fix');
  if (t.note) L.push('Note: ' + t.note.replace(/\s*\n+\s*/g, ' / '));
  if (t.how && t.by !== 'you') L.push('Expected: ' + t.how);
  if (t.prio) L.push('Priority: ' + T_PRIO[t.prio]);
  if (t.reply) L.push('Last fix: ' + t.reply + (t.commit ? ' (commit ' + t.commit + ')' : '') + (t.version ? ' (live ' + t.version + ')' : ''));
  if (u) L.push('Where: ' + [u.path, u.label].filter(Boolean).join(' › ') + (u.sel ? ' | ' + u.sel : '') + (u.view?.p ? ' | 3D point ' + u.view.p.join(', ') : ''));
  if (c?.files?.length) L.push('Likely files: ' + c.files.join(', '));
  if (c?.html) L.push('Element: ' + c.html);
  if (c?.shot) L.push('Screenshot: asset ' + c.shot);
  if (t.dupOf) L.push('Copy of tests/' + t.dupOf + ' (same issue, this category\'s part)');
  return L.join('\n');
}

function tCopy(list) {
  if (!list.length) return toast('Nothing open to copy with this filter');
  const head = 'IFC Library checklist, ' + list.length + ' item(s)' + (tCat ? ' in ' + tCat : '') + '. Repo ahmedsherif14/ifc-library, files per category in ISSUES.md.';
  copyText([head, ...list.map(tBrief), ...(errLog.length ? [errText()] : [])].join('\n\n'), 'Copied ' + list.length + ' item(s) for Claude');
}

/* ---------- 17 Dec: search and "changed since my last test" ----------
   tSeen (this device) keeps, per item, a short signature of what Claude writes (stage, stageAt, reply, round, check, how).
   Your own result, note or archive stores it; an item is New when its signature differs from the stored one,
   or when you have never tested it and it is waiting for a test. Mark seen clears the badges shown. */
let tNewOnly, tSeen;
const tSig = t => { const s = [t.stage, t.stageAt, t.reply, t.round, t.check, t.how].map(x => x ?? '').join('\u0001'); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
function tNew(t) {
  if (/planned|split|archived|pass/.test(tSt(t))) return false;
  if (tSeen && t.id in tSeen) return tSeen[t.id] !== tSig(t);
  return tSt(t) === 'retest' || (tSt(t) === 'test' && !t.updatedAt);
}
const tMarkSeen = t => { if (tSeen) tSeen[t.id] = tSig(t); };
const tSaveSeen = () => { try { store.set('testsSeen', tSeen); } catch {} };
const tMatch = t => fqHit('tests', t.id, t.check, t.how, t.note, t.reply, t.area, t.cat, t.round);

/* ---------- 17 Dec P2: group by status, round or category (folding), progress per group, bulk results ---------- */
const tKey = t => tGrpBy === 'round' ? (t.round || 'Other') : tGrpBy === 'cat' ? (tCatOf(t) || '(none)') : tSt(t);

/* round and category headers: a bar of passed / failed or partly / to retest / other, over the whole group (in the category filter) */
function tGrpHead(grp, gk, gchk, folded, nShown) {
  const g = tests.filter(x => tInCat(x) && tKey(x) === grp && !/archived|split/.test(tSt(x))), n = g.length || 1;
  const c = {pass: 0, bad: 0, retest: 0}; for (const x of g) { const s = tSt(x); if (s === 'pass') c.pass++; else if (s === 'retest') c.retest++; else if (s === 'fix') c.bad++; }
  const pc = v => (v / n * 100).toFixed(1) + '%';
  return '<div class="tstgrp tstgrp2' + (folded ? ' fold' : '') + '" data-gk="' + esc(gk) + '" title="Click to fold or unfold"><span><i class="tstchev">▾</i>' + gchk + esc(grp) + '</span>' +
    '<button class="ic tgcp" data-tgcopy title="Copy this group\'s open items for Claude">⧉</button><span class="mute">' + c.pass + ' ✓ · ' + c.bad + ' to fix · ' + c.retest + ' retest · ' + g.length + (nShown !== g.length ? ' (' + nShown + ' shown)' : '') + '</span>' +
    '<span class="tstgbar"><i class="p" style="width:' + pc(c.pass) + '"></i><i class="f" style="width:' + pc(c.bad) + '"></i><i class="r" style="width:' + pc(c.retest) + '"></i></span></div>';
}

function tBulkUI() {
  const el = tWin.querySelector('.tstbulk'); if (!el) return;
  el.hidden = !tSel.size;
  el.innerHTML = tSel.size ? '<b>' + tSel.size + ' selected</b>' + T_RES.map(([k, ic, l]) => '<button data-tbulk="' + k + '" class="' + k + '">' + ic + ' ' + l + '</button>').join('') +
    '<button data-tbulk="all" title="Select every item shown">Select all shown</button><button data-tbulk="none">Clear</button>' : '';
}

function tBulk(k) {
  if (k === 'none') { tSel.clear(); return tRender(); }
  if (k === 'all') { for (const t of tShown) tSel.add(t.id); return tRender(); }
  const list = tests.filter(t => tSel.has(t.id)); if (!list.length) return;
  const ws = list.map(t => tResData(t, k));
  for (const t of list) { t.result = k; tHold.delete(t.id); tMarkSeen(t); }
  tSaveSeen(); tSel.clear(); tRender();
  list.forEach((t, i) => tWrite(t.id, ws[i]));
  toast(list.length + ' item(s) marked ' + ({pass: 'Pass', partly: 'Partly', fail: 'Fail'}[k]));
}

/* ---------- 17 Dec P2b: keyboard, reopen counter, copy per category ---------- */
/* a fail or partly given while Claude's fix waits for your retest counts as a reopen (t.reopen), shown as ↺ N */
function tResData(t, r) {
  const w = {result: r};
  if ((r === 'fail' || r === 'partly') && tStage(t) === 'retest') { t.reopen = (t.reopen || 0) + 1; w.reopen = t.reopen; }
  return w;
}

/* on a focused item: P or 1 pass, A or 2 partly, F or 3 fail, N note, C copy, Up/Down (or K/J) move */
function tKeys(e) {
  const it = e.target.closest?.('.tstit'); if (!it || e.target !== it || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(), rows = [...tWin.querySelectorAll('.tstit')], i = rows.indexOf(it);
  const res = {p: 'pass', 1: 'pass', a: 'partly', 2: 'partly', f: 'fail', 3: 'fail'}[k];
  if (k === 'arrowdown' || k === 'j' || k === 'arrowup' || k === 'k') { e.preventDefault(); const n = rows[i + (k === 'arrowdown' || k === 'j' ? 1 : -1)]; n?.focus(); n?.scrollIntoView({block: 'nearest'}); return; }
  if (!res && k !== 'n' && k !== 'c') return;
  e.preventDefault(); const id = it.dataset.tid, nextId = rows[i + 1]?.dataset.tid;
  if (k === 'c') return it.querySelector('[data-tcp]')?.click();
  if (k === 'n') { it.querySelector('.tstaddn')?.click(); tWin.querySelector('.tstit[data-tid="' + CSS.escape(id) + '"] .tstnote')?.focus(); return; }
  const b = it.querySelector('[data-tr="' + res + '"]'); if (!b) return;
  b.dataset.tkey = '1'; b.click();
  /* stay on the item (it is held in place until Done); a pass moves on to the next one */
  const go = res === 'pass' && nextId ? nextId : id;
  const el = tWin.querySelector('.tstit[data-tid="' + CSS.escape(go) + '"]'); el?.focus(); el?.scrollIntoView({block: 'nearest'});
}

/* every open item, one block per category, so each block can go to that category's fix thread */
function tCopyByCat() {
  const open = tests.filter(t => /fix|retest|test/.test(tStage(t)) && tMatch(t)); if (!open.length) return toast('Nothing open to copy');
  const by = {}; for (const t of open) (by[tCatOf(t) || '(none)'] ||= []).push(t);
  const cats = Object.keys(by).sort((a, b) => (a === 'General') - (b === 'General') || a.localeCompare(b));
  const out = cats.map(c => '===== ' + c + ': ' + by[c].length + ' open item(s). Repo ahmedsherif14/ifc-library, this category\'s files in ISSUES.md =====\n\n' + by[c].map(tBrief).join('\n\n'));
  copyText(out.join('\n\n\n'), 'Copied ' + open.length + ' item(s) in ' + cats.length + ' categories');
}

/* ---------- 17 Dec P3: priority and links in Claude's replies ---------- */
const T_PRIO = {high: 'High', med: 'Medium', low: 'Low'};
const tPrioN = t => ({high: 0, med: 1, low: 2}[t.prio] ?? 3);
const T_REPO = 'https://github.com/ahmedsherif14/IFC-Library/commit/';
/* commit hashes in a reply link to GitHub; app versions (1797471624-548d) show as a chip */
const tLinks = txt => esc(txt).replace(/\b(\d{10}-[0-9a-f]{4})\b/g, '<span class="tstver" title="App version with this fix">$1</span>')
  .replace(/(^|[\s(])((?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40})(?=$|[\s),.;])/g, '$1<a href="' + T_REPO + '$2" target="_blank" rel="noopener" title="Open this commit on GitHub">$2</a>');
const tFixedIn = t => (t.commit && !String(t.reply || '').includes(t.commit) ? ' <a href="' + T_REPO + esc(t.commit) + '" target="_blank" rel="noopener">commit ' + esc(String(t.commit).slice(0, 7)) + '</a>' : '') +
  (t.version && !String(t.reply || '').includes(t.version) ? ' <span class="tstver">live ' + esc(t.version) + '</span>' : '');
