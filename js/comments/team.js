'use strict';
/* comments/team.js: who is working on this device ("I am"), @mentions with suggestions, a "Mine" filter, unread badges,
   the comment-status colours switch, and what changed on a comment's items since the version it was written on.
   Names come from the team list (More > Comments > Team), assignees and the project's companies. Nothing here needs sign-in:
   "me" and the read marks are kept on this device. */

let cmtMeName = '', cmtSeenMap = {}, cmtSeenBase = '', cmtAtPop = null, cmtAtFor = null, cmtPrevLook = null;
const cmtChg = new Map();   // comment id → {from, to, same, changed, removed, keys}

function wire_comments_team() {
  cmtMeName = store.get('cmtMe', '');
  cmtSeenMap = store.get('cmtSeen', {}) || {};
  cmtSeenBase = store.get('cmtSeenBase', '') || '';
  if (!cmtSeenBase) { cmtSeenBase = nowISO(); store.set('cmtSeenBase', cmtSeenBase); }   // first run: what is there already counts as read
  cmtAtPop = popNew('cmtat', {keep:'textarea'});
  cmtAtPop.addEventListener('mousedown', e => e.preventDefault());   // keep the caret in the text box
  cmtAtPop.addEventListener('click', e => { const b = e.target.closest('[data-atn]'); if (b) cmtAtInsert(b.dataset.atn); });
  document.addEventListener('input', e => { if (e.target.matches?.('#ctext, #p-cmts textarea')) cmtAtSuggest(e.target); });
  document.addEventListener('keydown', e => {
    if (cmtAtPop.hidden || e.target !== cmtAtFor) return;
    const bs = [...cmtAtPop.querySelectorAll('[data-atn]')], i = bs.findIndex(b => b.classList.contains('on'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = (i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length; bs.forEach((b, k) => b.classList.toggle('on', k === j)); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && bs.length) { e.preventDefault(); e.stopPropagation(); cmtAtInsert((bs[i] || bs[0]).dataset.atn); }
    else if (e.key === 'Escape') { e.stopPropagation(); popClose(cmtAtPop); }
  }, true);
  $('p-cmts').addEventListener('change', e => { if (e.target.id === 'cme') { cmtMeName = e.target.value; store.set('cmtMe', cmtMeName); renderComments(); } });
  $('p-cmts').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'cstcol') cmtStatusColours();
    else if (t.id === 'cread') { cmtSeenBase = nowISO(); cmtSeenMap = {}; store.set('cmtSeenBase', cmtSeenBase); for (const c of comments) if (cmtUnread(c)) cmtSeen(c.id); store.set('cmtSeen', cmtSeenMap); renderComments(); }
    else if (t.dataset.cchg) { const c = comments.find(x => x.id === t.dataset.cchg); if (c) cmtVerChanges(c); }
    else if (t.dataset.cchgsel) { const r = cmtChg.get(t.dataset.cchgsel); if (r?.keys.length) { setSel(r.keys); fitSel(); } }
  });
}

/* ---------- people and mentions ---------- */
function cmtPeople(project) {
  const p = project || active?.doc.project || UNSORTED;
  return [...new Set([...team, ...issCompanies(p), ...allCmts.map(c => c.assignee).filter(Boolean), ...(cmtMeName ? [cmtMeName] : [])])].filter(Boolean);
}

const cmtReEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* the people named with @ in a text (longest names first, so "@Ann Lee" is not read as "@Ann") */
function cmtMentions(text, project) {
  const out = [], t = String(text || '');
  for (const n of cmtPeople(project).sort((a, b) => b.length - a.length)) if (new RegExp('(^|[^\\w@])@' + cmtReEsc(n) + '(?![\\w])', 'i').test(t) && !out.includes(n)) out.push(n);
  return out;
}

/* escaped text with the @names picked out */
function cmtMentionHtml(text, names) {
  let h = esc(text || ''); if (!names?.length) return h;
  for (const n of [...names].sort((a, b) => b.length - a.length)) h = h.replace(new RegExp('(^|[^\\w@>])@(' + cmtReEsc(esc(n)) + ')(?![\\w])', 'gi'), '$1<b class="cmat' + (n === cmtMeName ? ' me' : '') + '">@$2</b>');
  return h;
}

/* typing "@" plus a few letters offers the matching names */
function cmtAtSuggest(ta) {
  const pre = ta.value.slice(0, ta.selectionStart), m = /(^|[\s(])@([^\s@]{0,20})$/.exec(pre);
  if (!m) return popClose(cmtAtPop);
  const q = m[2].toLowerCase(), list = cmtPeople().filter(n => n.toLowerCase().startsWith(q) || n.toLowerCase().includes(' ' + q)).slice(0, 8);
  if (!list.length) return popClose(cmtAtPop);
  cmtAtFor = ta; cmtAtPop.innerHTML = list.map((n, i) => '<button data-atn="' + esc(n) + '"' + (i ? '' : ' class="on"') + '>@' + esc(n) + (n === cmtMeName ? ' <span class="mute">(you)</span>' : '') + '</button>').join('');
  const r = ta.getBoundingClientRect(); popAt(cmtAtPop, r.left + 8, r.bottom + 2);
}

function cmtAtInsert(name) {
  const ta = cmtAtFor; popClose(cmtAtPop); if (!ta) return;
  const pos = ta.selectionStart, pre = ta.value.slice(0, pos).replace(/@([^\s@]{0,20})$/, '@' + name + ' ');
  ta.value = pre + ta.value.slice(pos); ta.selectionStart = ta.selectionEnd = pre.length; ta.focus();
  ta.dispatchEvent(new Event('input', {bubbles:true}));
}

/* ---------- mine and unread ---------- */
const cmtMine = c => !!cmtMeName && (c.assignee === cmtMeName || c.byName === cmtMeName || (c.mentions || []).includes(cmtMeName));

/* the newest thing that happened on a comment, and who did it */
function cmtLast(c) {
  let at = c.createdAt || '', by = c.byName || '';
  for (const [t, b] of [[c.editedAt, c.byName], [c.closedAt, ''], [c.reopenedAt, ''], [c.resolvedAt, '']]) if (t && t > at) { at = t; by = b || ''; }
  for (const m of threadOf(c)) if (m.at && m.at >= at) { at = m.at; by = m.by === 'claude' ? 'Claude' : m.by === 'rule' ? 'Automation' : m.who || ''; }
  return {at, by};
}

function cmtUnread(c) {
  const l = cmtLast(c); if (!l.at) return false;
  if (cmtMeName && l.by === cmtMeName) return false;
  return l.at > (cmtSeenMap[c.id] || cmtSeenBase);
}

function cmtSeen(id) {
  if (!id) return; const c = allCmts.find(x => x.id === id), l = c ? cmtLast(c).at : '', now = nowISO(); cmtSeenMap[id] = l > now ? l : now;   // a clock ahead on another device must not keep it unread
  const ks = Object.keys(cmtSeenMap); if (ks.length > 1500) for (const k of ks.sort((a, b) => cmtSeenMap[a].localeCompare(cmtSeenMap[b])).slice(0, ks.length - 1500)) delete cmtSeenMap[k];
  store.set('cmtSeen', cmtSeenMap);
}

const cmtNewTag = c => cmtUnread(c) ? '<span class="cmnew" title="New since you last looked: ' + esc(cmtLast(c).by || 'changed') + '">New</span>' : '';

/* the Comments tab: a red pill with the unread count next to the open count */
function cmtBadge() {
  const host = $('cmtn'); if (!host) return;
  let b = $('cmtu'); if (!b) { b = document.createElement('b'); b.id = 'cmtu'; b.className = 'cmtu'; host.after(b); }
  const n = comments.filter(cmtUnread).length, mine = comments.filter(c => cmtUnread(c) && cmtMine(c)).length;
  b.hidden = !n; b.textContent = n ? String(n) : ''; b.title = n ? n + ' comment' + (n === 1 ? '' : 's') + ' with news' + (mine ? ', ' + mine + ' for you' : '') : '';
  b.classList.toggle('me', !!mine);
}

/* the row above the list: I am, status colours, mark all read */
function cmtTeamHtml() {
  const ppl = cmtPeople(), un = comments.filter(cmtUnread).length, on = lookSel === 'p:cmt';
  return '<div class="row cmteam"><label class="mute" for="cme">I am</label><select id="cme" title="Used for Mine, @mentions and what counts as new (kept on this device)"><option value="">Pick your name</option>' +
    ppl.map(n => '<option' + (n === cmtMeName ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
    '<button id="cstcol" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" title="Colour the items on the model by their comment status: open red, to review amber, the rest grey">Status colours</button>' +
    (un ? '<button id="cread" title="Mark every comment as read">Mark ' + un + ' read</button>' : '') + '</div>';
}

/* ---------- comment-status colours (the Colours preset p:cmt) ---------- */
function cmtStatusColours() {
  if (lookSel === 'p:cmt') { setLook(cmtPrevLook && cmtPrevLook !== 'p:cmt' ? cmtPrevLook : ''); cmtPrevLook = null; toast('Status colours off'); }
  else { cmtPrevLook = lookSel || ''; setLook('p:cmt'); toast('Items coloured by comment status: open red, to review amber'); }
  renderComments();
}

/* ---------- what changed on a comment's items since its version ---------- */
function cmtVerHtml(c) {
  const L = cmtModel(c); if (!L || !c.version || L.n === c.version || !(c.elements || []).length) return '';
  const r = cmtChg.get(c.id), cur = r && r.from === c.version && r.to === L.n;
  return '<div class="cmver mute">Written on V' + c.version + ', V' + L.n + ' is open. ' + (cur
    ? '<b>' + (r.changed ? r.changed + ' changed' : 'none changed') + (r.removed ? ', ' + r.removed + ' gone' : '') + '</b>, ' + r.same + ' the same.' + (r.keys.length ? ' <button data-cchgsel="' + esc(c.id) + '">Select changed</button>' : '')
    : '<button data-cchg="' + esc(c.id) + '" title="Compare V' + c.version + ' with V' + L.n + ' and count what changed on this comment\'s items">What changed on its items?</button>') + '</div>';
}

async function cmtVerChanges(c) {
  const L = cmtModel(c); if (!L || !c.version) return;
  if (active !== L) return toast('Make ' + (L.doc.name || 'this model') + ' the active model first');
  if (!(compare && compare.head === L && compare.base.n === c.version && compare.base.doc.id === L.doc.id)) { await runCompare(c.version); }
  if (!(compare && compare.head === L)) return toast('Could not compare with V' + c.version);
  const H = guidMap(L), B = guidMap(compare.base), keys = []; let same = 0, changed = 0, removed = 0;
  for (const e of c.elements || []) {
    const hk = H.get(e.guid)?.key || compare.rev.get(B.get(e.guid)?.key);
    if (!hk) removed++; else if (compare.mod.has(hk)) { changed++; keys.push(hk); } else same++;
  }
  cmtChg.set(c.id, {from:c.version, to:L.n, same, changed, removed, keys});
  if (keys.length) setSel(keys);
  toast('#' + (c.n || '?') + ' since V' + c.version + ': ' + changed + ' changed, ' + removed + ' gone, ' + same + ' the same');
  tab('cmts'); renderComments(); $('cm-' + c.id)?.scrollIntoView({block:'nearest'});
}
