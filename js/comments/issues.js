'use strict';
/* comments/issues.js: the issue workflow on comments: type (issue, RFI, clash, note), priority, due date, trade,
   stamps (short codes that preset them, kept per project), assignee as a person or a company, and one issue per
   clash group with its status synced back to the clashes (analyse/clash.js: clashGroups, ckSet).
   Stamps and companies live on the project's doc (projects/<id>.stamps, .companies); team names stay per device. */

const ISS_TYPES = [['issue', 'Issue'], ['rfi', 'RFI'], ['clash', 'Clash'], ['note', 'Note']];

const ISS_PRI = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['critical', 'Critical']];

const ISS_TRADES = ['Architecture', 'Structure', 'Mechanical', 'Plumbing', 'Electrical', 'Fire protection', 'Civil', 'Other'];

/* BCF names both ways */
const ISS_BCF_TYPE = {issue:'Issue', rfi:'Request', clash:'Clash', note:'Comment'};

const issTypeOf = c => c?.type || (c?.clash || c?.clashIds ? 'clash' : 'issue');

const issPriOf = c => c?.priority || 'normal';

const issTypeFromBcf = s => /clash/i.test(s) ? 'clash' : /rfi|request|question/i.test(s) ? 'rfi' : /comment|note|remark|info/i.test(s) ? 'note' : 'issue';

const issPriFromBcf = s => /crit/i.test(s) ? 'critical' : /high|major|urgent/i.test(s) ? 'high' : /low|minor/i.test(s) ? 'low' : 'normal';

const issLabel = (list, v) => (list.find(x => x[0] === v) || ['', v || ''])[1];

const issOverdue = c => !!c?.due && statusOf(c) !== 'closed' && c.due < today0();

const today0 = () => new Date().toISOString().slice(0, 10);

/* small tags for a comment's header and the dashboard rows: type (unless a plain issue), priority (unless normal), due */
function issTags(c) {
  const t = issTypeOf(c), p = issPriOf(c), out = [];
  if (t !== 'issue') out.push('<span class="isst t-' + t + '">' + esc(issLabel(ISS_TYPES, t)) + '</span>');
  if (p !== 'normal') out.push('<span class="isst p-' + p + '">' + esc(issLabel(ISS_PRI, p)) + '</span>');
  if (c.due) out.push('<span class="isst' + (issOverdue(c) ? ' late' : '') + '" title="Due date">Due ' + esc(fmtDate(c.due)) + '</span>');
  if (c.trade) out.push('<span class="isst">' + esc(c.trade) + '</span>');
  return out.join('');
}

/* plain text of the same, for the report, CSV and Copy for Claude */
const issText = c => [issLabel(ISS_TYPES, issTypeOf(c)), issPriOf(c) !== 'normal' ? issLabel(ISS_PRI, issPriOf(c)) + ' priority' : '', c.due ? 'due ' + c.due : '', c.trade || ''].filter(Boolean).join(' · ');

/* ---------- projects: stamps and companies ---------- */
const issProj = name => (projDocs || []).find(p => p.name === (name || UNSORTED)) || null;

const issStamps = name => issProj(name)?.stamps || [];

const issCompanies = name => issProj(name)?.companies || [];

async function issProjSave(name, patch) {
  const p = issProj(name); if (!p) return toast('This project is not in the library yet'); if (!ensureDb()) return;
  try { await db.doc('projects/' + p.id).update({...patch, updatedAt:nowISO()}); Object.assign(p, patch); return true; } catch (err) { toast('Could not save: ' + err.message); }
}

/* ---------- the fields in compose and edit ---------- */
function issFieldsHtml(pre, c, project) {
  const t = c ? issTypeOf(c) : 'issue', p = c ? issPriOf(c) : 'normal', o = (list, v) => list.map(([k, l]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + l + '</option>').join('');
  const st = issStamps(project);
  return (st.length && !c ? '<div class="row issstamps" style="margin-top:6px"><span class="mute">Stamp</span>' + st.map((s, i) => '<button type="button" class="issstamp" data-istamp="' + i + '" data-ipre="' + pre + '" title="' + esc([s.label, issLabel(ISS_TYPES, s.type), s.trade, issLabel(ISS_PRI, s.priority)].filter(Boolean).join(' · ')) + '"' + (s.color ? ' style="border-color:' + esc(s.color) + '"' : '') + '>' + esc(s.code) + '</button>').join('') + '</div>' : '') +
    '<div class="row issf" style="margin-top:6px"><select id="' + pre + 'type" aria-label="Type" title="Type">' + o(ISS_TYPES, t) + '</select><select id="' + pre + 'pri" aria-label="Priority" title="Priority">' + o(ISS_PRI, p) + '</select>' +
    '<input id="' + pre + 'due" type="date" aria-label="Due date" title="Due date" value="' + esc(c?.due || '') + '"></div>' +
    '<div class="row issf" style="margin-top:4px"><select id="' + pre + 'trade" aria-label="Trade" title="Trade"><option value="">No trade</option>' + ISS_TRADES.map(x => '<option' + (x === c?.trade ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' +
    (c ? '' : '<input type="hidden" id="' + pre + 'stamp" value="">') + '</div>';
}

function issRead(pre) {
  const v = id => $(pre + id)?.value ?? '';
  const o = {type:v('type') || 'issue', priority:v('pri') || 'normal', due:v('due') || null, trade:v('trade') || null};
  const s = v('stamp'); if (s) o.stamp = s;
  return o;
}

/* a stamp presets the fields and puts its code in front of the text */
function issApplyStamp(pre, i, project) {
  const s = issStamps(project)[+i]; if (!s) return;
  if (s.type && $(pre + 'type')) $(pre + 'type').value = s.type;
  if (s.priority && $(pre + 'pri')) $(pre + 'pri').value = s.priority;
  if ($(pre + 'trade')) $(pre + 'trade').value = s.trade || '';
  if ($(pre + 'stamp')) $(pre + 'stamp').value = s.code;
  const ta = $('ctext'); if (ta && !ta.value.startsWith('[' + s.code + ']')) { ta.value = '[' + s.code + '] ' + ta.value.replace(/^\[[^\]]{1,12}\]\s*/, ''); ta.focus(); }
  document.querySelectorAll('[data-istamp][data-ipre="' + pre + '"]').forEach(b => b.classList.toggle('on', b.dataset.istamp === String(i)));
}

/* ---------- assignee: a person (team names on this device) or a company (kept on the project) ---------- */
function issAsgOptions(cur, project, curCo) {
  const ppl = [...new Set([...team, ...(cur && !curCo ? [cur] : [])])], cos = [...new Set([...issCompanies(project), ...(cur && curCo ? [cur] : [])])];
  const op = (v, l, on) => '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(l) + '</option>';
  return op('', 'Unassigned', !cur) + (ppl.length ? '<optgroup label="People">' + ppl.map(p => op('p:' + p, p, cur === p && !curCo)).join('') + '</optgroup>' : '') +
    (cos.length ? '<optgroup label="Companies">' + cos.map(p => op('c:' + p, p + ' (company)', cur === p && curCo)).join('') + '</optgroup>' : '');
}

/* select value "p:Name" / "c:Company" → fields to store */
const issAsgVal = v => !v ? {assignee:'', assigneeCo:false} : {assignee:v.slice(2), assigneeCo:v.startsWith('c:')};

/* ---------- Comments dashboard section: stamps and companies of a project ---------- */
function issSetupHtml() {
  const project = dash.project || active?.doc.project || UNSORTED, p = issProj(project), st = issStamps(project);
  if (!p) return '';
  const o = (list, v) => list.map(([k, l]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + l + '</option>').join('');
  return '<h3>Stamps and companies · ' + esc(project) + '</h3>' +
    '<p class="mute" style="margin:0 0 6px">A stamp is a short code that sets the type, trade and priority of a new comment in one click. Companies can be assigned like people. Both are shared by everyone on this project.</p>' +
    (st.length ? st.map((s, i) => '<div class="mkrow issrow"><b class="issstamp"' + (s.color ? ' style="border-color:' + esc(s.color) + '"' : '') + '>' + esc(s.code) + '</b><span>' + esc([s.label, issLabel(ISS_TYPES, s.type), s.trade, issLabel(ISS_PRI, s.priority)].filter(Boolean).join(' · ')) + '</span><span style="flex:1"></span><button class="ic mkb danger" data-isdel="' + i + '" title="Delete this stamp" aria-label="Delete stamp">✕</button></div>').join('') : '<p class="mute">No stamps yet.</p>') +
    '<div class="row" style="margin-top:4px"><input id="isc" placeholder="Code, e.g. FP-H" maxlength="10" style="flex:0 1 110px"><input id="isl" placeholder="What it means" style="flex:1 1 140px"></div>' +
    '<div class="row" style="margin-top:4px"><select id="ist" aria-label="Type">' + o(ISS_TYPES, 'issue') + '</select><select id="istr" aria-label="Trade"><option value="">No trade</option>' + ISS_TRADES.map(x => '<option>' + esc(x) + '</option>').join('') + '</select><select id="isp" aria-label="Priority">' + o(ISS_PRI, 'normal') + '</select><input id="iscol" type="color" value="#e11d48" aria-label="Stamp colour"><button id="isadd">Add stamp</button></div>' +
    '<div class="row" style="margin-top:8px"><input id="isco" value="' + esc(issCompanies(project).join(', ')) + '" placeholder="Companies, separated by commas" aria-label="Companies for this project"><button id="iscook">Save companies</button></div>';
}

/* ---------- one issue per clash group ---------- */
function issClashHtml() {
  if (typeof clashGroups !== 'function' || !clashRes?.rows?.length) return '';
  const gs = clashGroups().filter(g => g.clashes.length), grouped = (R3.ck.group || []).some(Boolean);
  const todo = gs.filter(g => g.clashes.some(r => !r.cmt && !['resolved', 'approved'].includes(r.st)));
  return '<h3>Issues from clashes</h3><p class="mute" style="margin:0 0 6px">' + (grouped ? gs.length + ' clash group' + (gs.length === 1 ? '' : 's') + ' (as grouped in Analyse › Clashes). ' : 'Group the clashes in Analyse › Clashes first (by level, system, trade…). ') +
    'Each group becomes one Clash comment with its items, level and rooms; closing it resolves its clashes.</p>' +
    '<div class="row"><button id="isclash"' + (grouped && todo.length ? '' : ' disabled') + '>One issue per group (' + todo.length + ')</button></div>';
}

let issBatchBusy = false;

async function issClashBatch() {
  if (issBatchBusy || !ensureDb()) return; issBatchBusy = true;
  const cam0 = {p:camera.position.clone(), t:controls.target.clone()}, sel0 = [...sel], nUsed = new Map(); let made = 0;
  try {
    const rowOf = new Map((clashRes?.rows || []).map(x => [x.id, x]));
    for (const g of clashGroups()) {
      const recs = g.clashes.filter(r => !r.cmt && !['resolved', 'approved'].includes(r.st)); if (!recs.length) continue;
      const rows = recs.map(r => rowOf.get(r.id)).filter(x => x?.a && meshByKey.has(x.a)); if (!rows.length) continue;
      /* the comment goes on the library model holding most of the items */
      const per = new Map(); for (const x of rows) for (const k of [x.a, x.b]) { const L = meshByKey.get(k)?.userData.L; if (L?.doc.id && L.role === 'view') per.set(L, (per.get(L) || 0) + 1); }
      const L = [...per].sort((a, b) => b[1] - a[1])[0]?.[0]; if (!L) continue;
      const ids = [...new Set(rows.flatMap(x => [x.a, x.b]).filter(k => meshByKey.get(k)?.userData.L === L).map(k => parseKey(k).id))];
      r3ShowAllClashes(rows); await sleep(450);
      let images = []; try { const b = await captureCanvas('image/jpeg', 0.88); if (b && assets) { const a = await assets.upload(b); images = [{assetId:a.id, name:'clash-group.jpg'}]; } } catch {}
      const pri = ISS_PRI.map(p => p[0]).filter(p => recs.some(r => r.pri === p)).pop() || 'normal';
      const n = Math.max(cmtNextN(L.doc.id), nUsed.get(L.doc.id) || 0), lo = cmtLocFor(L, ids); nUsed.set(L.doc.id, n + 1);   /* the comments list may not have caught up between saves */
      const text = 'Clash group: ' + (g.label || 'all clashes') + ' (' + recs.length + ' clash' + (recs.length === 1 ? '' : 'es') + '). Please resolve.\n' +
        recs.slice(0, 12).map(r => '- ' + (r.a?.name || r.a?.cls || '?') + ' × ' + (r.b?.name || r.b?.cls || '?') + (r.kind === 'clear' ? ' (gap ' + Math.round((r.d || 0) * 1000) + ' mm)' : '')).join('\n') + (recs.length > 12 ? '\n…' : '');
      await db.doc('comments/' + uid('c-')).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver?.fileName || '', n, text, status:'open', images,
        elements:ids.slice(0, 500).map(id => elRec(L, id)), elementCount:ids.length, camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho},
        type:'clash', priority:pri, clashIds:recs.map(r => r.id).slice(0, 2000), clashGroup:g.label || '', ...(lo ? {loc:lo} : {}), createdAt:nowISO()});
      ckSet(recs.map(r => r.id), {cmt:n, st:'active'}); issSynced.set('#' + L.doc.id + ':' + n, 'open'); made++;
    }
    toast(made ? made + ' clash issue' + (made === 1 ? '' : 's') + ' created' : 'Every open clash group already has an issue');
  } catch (err) { toast('Stopped: ' + err.message); }
  finally { issBatchBusy = false; setSel(sel0); flyTo(cam0.p, cam0.t, 0); renderMore(); }
}

/* a clash issue's status flows back to its clashes when it changes: open → Active, to review → Reviewed, closed → Resolved */
const issSynced = new Map();

function issClashSync() {
  if (typeof ckSet !== 'function' || typeof CK === 'undefined' || !CK.state?.size) return;
  const ST2CK = {open:'active', review:'reviewed', closed:'resolved'};
  for (const c of comments) {
    if (!c.clashIds?.length) continue; const s = statusOf(c), key = c.id, was = issSynced.get(key);
    issSynced.set(key, s); if (was === undefined || was === s) continue;
    const ids = c.clashIds.filter(id => CK.state.has(id) && CK.state.get(id).st !== ST2CK[s]); if (ids.length) ckSet(ids, {st:ST2CK[s]});
  }
}

function wire_comments_issues() {
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-istamp]'); if (b) issApplyStamp(b.dataset.ipre, b.dataset.istamp, b.closest('[data-iproj]')?.dataset.iproj || active?.doc.project); });
  $('p-more').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return; const project = dash.project || active?.doc.project || UNSORTED;
    if (t.id === 'isadd') {
      const code = $('isc').value.trim().toUpperCase().slice(0, 10); if (!code) return $('isc').focus();
      const list = issStamps(project).filter(s => s.code !== code).concat({code, label:$('isl').value.trim(), type:$('ist').value, trade:$('istr').value, priority:$('isp').value, color:$('iscol').value});
      if (await issProjSave(project, {stamps:list})) { toast('Stamp ' + code + ' saved for ' + project); renderMore(); }
    } else if (t.dataset.isdel != null) {
      if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = '?'; t.title = 'Click again to delete'; return; }
      const list = issStamps(project).filter((s, i) => i !== +t.dataset.isdel); if (await issProjSave(project, {stamps:list})) renderMore();
    } else if (t.id === 'iscook') {
      const cos = $('isco').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 40); if (await issProjSave(project, {companies:cos})) { toast('Companies saved for ' + project); renderMore(); renderComments(); }
    } else if (t.id === 'isclash') issClashBatch();
  });
}
