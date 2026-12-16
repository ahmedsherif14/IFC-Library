'use strict';
/* comments/rules.js: issue automations. Rules live on the project doc (projects/<id>.rules) and run in the app on the
   comments of the models that are open: when a comment is created (or first seen after the rule was made) or when its
   status changes, a matching rule sets fields (assignee, priority, trade), adds a note to the thread, and can flag the
   comment for attention (an in-app badge, no e-mail). Each comment keeps `ruleSt`, the status the rules last saw. */

const RULE_ON = [['create', 'A comment is created'], ['open', 'It is reopened'], ['review', 'It is marked to review'], ['closed', 'It is closed']];

const ruleList = project => issProj(project)?.rules || [];

const ruleMatch = (r, c) => (!r.if?.type || issTypeOf(c) === r.if.type) && (!r.if?.pri || issPriOf(c) === r.if.pri) && (!r.if?.trade || c.trade === r.if.trade) &&
  (!r.if?.level || (c.loc?.level || '').toLowerCase() === r.if.level.toLowerCase());

const ruleText = r => 'When ' + issLabel(RULE_ON, r.on).toLowerCase() + [r.if?.type && 'type is ' + issLabel(ISS_TYPES, r.if.type), r.if?.level && 'level is ' + r.if.level, r.if?.trade && 'trade is ' + r.if.trade, r.if?.pri && 'priority is ' + issLabel(ISS_PRI, r.if.pri)].filter(Boolean).map((s, i) => (i ? ' and ' : ' and ') + s).join('') +
  ': ' + [r.set?.assign && 'assign ' + r.set.assign.slice(2) + (r.set.assign.startsWith('c:') ? ' (company)' : ''), r.set?.priority && 'priority ' + issLabel(ISS_PRI, r.set.priority), r.set?.trade && 'trade ' + r.set.trade, r.note && 'add note “' + r.note + '”', r.flag && 'flag for attention'].filter(Boolean).join(', ');

let ruleBusy = false;

/* called whenever the comments of the open models change (comments/comments.js subscribeComments) */
async function ruleRun() {
  if (ruleBusy || !db || !comments.length) return; ruleBusy = true;
  try {
    for (const c of comments) {
      const s = statusOf(c); if (c.ruleSt === s) continue;
      const rules = ruleList(c.project); if (!rules.length) continue;   // no automations on this project: nothing to record
      const first = c.ruleSt == null, ev = first ? 'create' : s;
      const upd = {ruleSt:s}, fired = [];
      for (const r of rules) {
        if (r.on !== ev || !ruleMatch(r, c)) continue;
        if (first && String(c.createdAt || '') < String(r.at || '')) continue;   // comments older than the rule are not "created" now
        if (r.set?.assign) Object.assign(upd, issAsgVal(r.set.assign));
        if (r.set?.priority) upd.priority = r.set.priority;
        if (r.set?.trade) upd.trade = r.set.trade;
        if (r.note) (upd.thread ||= [...(c.thread || [])]).push({by:'rule', text:r.note, at:nowISO()});
        if (r.flag) upd.attn = {why:r.name || ruleText(r), at:nowISO()};
        fired.push(r.name || 'rule');
      }
      c.ruleSt = s;   // don't run twice while the update travels
      try { await db.doc('comments/' + c.id).update(upd); } catch (err) { console.warn('rules', err.message); return; }
      if (fired.length && !first) toast('Automation on #' + c.n + ': ' + fired.join(', '));
    }
  } finally { ruleBusy = false; }
}

/* the editor, in More > Comments under Stamps and companies */
function autoHtml() {
  const project = dash.project || active?.doc.project || UNSORTED; if (!issProj(project)) return '';
  const rules = ruleList(project), o = (list, v, none) => (none ? '<option value="">' + none + '</option>' : '') + list.map(([k, l]) => '<option value="' + esc(k) + '"' + (k === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
  return '<h3>Automations · ' + esc(project) + '</h3><p class="mute" style="margin:0 0 6px">Rules that run on this project\'s comments while their model is open: set fields, add a note, or flag a comment for attention.</p>' +
    (rules.length ? rules.map((r, i) => '<div class="mkrow issrow"><span style="flex:1;min-width:0">' + esc(ruleText(r)) + '</span><button class="ic mkb danger" data-rldel="' + i + '" title="Delete this rule" aria-label="Delete rule">✕</button></div>').join('') : '<p class="mute">No automations yet.</p>') +
    '<div class="rlform"><div class="row"><span class="mute">When</span><select id="rlon" aria-label="When">' + o(RULE_ON, 'create') + '</select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">and</span><select id="rlt" aria-label="Type is">' + o(ISS_TYPES, '', 'any type') + '</select><select id="rlp" aria-label="Priority is">' + o(ISS_PRI, '', 'any priority') + '</select></div>' +
    '<div class="row" style="margin-top:4px"><input id="rll" placeholder="Level (any)" aria-label="Level is" style="flex:1 1 90px"><select id="rltr" aria-label="Trade is">' + o(ISS_TRADES.map(x => [x, x]), '', 'any trade') + '</select></div>' +
    '<div class="row" style="margin-top:6px"><span class="mute">Then</span><select id="rla" aria-label="Assign to">' + issAsgOptions('', project).replace('>Unassigned<', '>Keep assignee<') + '</select><select id="rlsp" aria-label="Set priority">' + o(ISS_PRI, '', 'keep priority') + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="rlstr" aria-label="Set trade">' + o(ISS_TRADES.map(x => [x, x]), '', 'keep trade') + '</select><input id="rln" placeholder="Add a note (optional)" style="flex:1 1 120px"></div>' +
    '<div class="row" style="margin-top:4px"><label class="chk"><input type="checkbox" id="rlf"> Flag for attention</label><input id="rlname" placeholder="Rule name (optional)" style="flex:1 1 100px"><button id="rladd">Add rule</button></div></div>';
}

function wire_comments_rules() {
  $('p-more').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return; const project = dash.project || active?.doc.project || UNSORTED;
    if (t.id === 'rladd') {
      const r = {id:uid('r-'), at:nowISO(), on:$('rlon').value, name:$('rlname').value.trim(), if:{type:$('rlt').value, pri:$('rlp').value, level:$('rll').value.trim(), trade:$('rltr').value},
        set:{assign:$('rla').value, priority:$('rlsp').value, trade:$('rlstr').value}, note:$('rln').value.trim(), flag:$('rlf').checked};
      if (!r.set.assign && !r.set.priority && !r.set.trade && !r.note && !r.flag) return toast('Pick at least one thing the rule does');
      if (await issProjSave(project, {rules:[...ruleList(project), r]})) { toast('Automation added'); renderMore(); }
    } else if (t.dataset.rldel != null) {
      if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = '?'; t.title = 'Click again to delete'; return; }
      if (await issProjSave(project, {rules:ruleList(project).filter((r, i) => i !== +t.dataset.rldel)})) renderMore();
    }
  });
  $('p-cmts').addEventListener('click', async e => {
    const t = e.target.closest('[data-attnok]'); if (!t || !ensureDb()) return;
    try { await db.doc('comments/' + t.dataset.attnok).update({attn:null}); } catch (err) { toast(err.message); }
  });
}
