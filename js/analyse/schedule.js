'use strict';
/* analyse/schedule.js: 4D sequence and schedule link (XER / XML import, play) */

/* ---------- sequence player (build-up by any property, like a timeline) ---------- */
let seq, seqSt;

function wire_analyse_schedule() {
  seq = store.get('seq', {field:'Storey', order:'asc', mode:'build', speed:1});
  seqSt = null;
  seqColor = mat({color:new THREE.Color('#22b45a'), ...PO});
  seqLast = mat({color:new THREE.Color('#f59e0b'), ...PO});
  $('p-more').addEventListener('change', e => { const t = e.target, m = {sqf:'field', sqo:'order', sqm:'mode', sqs:'speed'}[t.id]; if (m) { seq[m] = t.value; store.set('seq', seq); if (seqSt && m !== 'speed') { seqStop(); seqStart(); } else if (seqSt?.timer) seqPlay(true); } if (t.id === 'sqr') seqGo(+t.value); });
  $('p-more').addEventListener('input', e => { if (e.target.id === 'sqr') seqGo(+e.target.value); });
  $('p-more').addEventListener('click', e => { const id = (e.target.closest('button') || e.target).id;
    if (id === 'sqgo') { seq.field = $('sqf').value || 'Storey'; store.set('seq', seq); seqStart(); } else if (id === 'sqplay') seqPlay(!seqSt?.timer); else if (id === 'sqnext') { seqPlay(false); seqGo(seqSt.i + 1); } else if (id === 'sqprev') { seqPlay(false); seqGo(seqSt.i - 1); } else if (id === 'sqstop') seqStop(); });
}

let seqColor, seqLast;

function seqValues() {
  const keys = views.filter(v => v.role === 'view').flatMap(L => [...L.meshes.values()].map(m => m.userData.key)), by = new Map();
  for (const k of keys) { const m = meshByKey.get(k), e = entryOf(k), v = seq.field === 'Class' ? m.userData.cls : fieldVal(e, seq.field); if (v === '' || v == null) continue; const s = String(v); (by.get(s) || by.set(s, []).get(s)).push(k); }
  const yOf = ks => ks.reduce((a, k) => a + meshByKey.get(k).userData.wb.min.y, 0) / ks.length, isNum = [...by.keys()].every(v => num(v) != null), isDate = !isNum && [...by.keys()].every(v => !isNaN(Date.parse(v)));
  const vals = [...by.keys()].sort((a, b) => seq.field === 'Storey' ? yOf(by.get(a)) - yOf(by.get(b)) : isNum ? num(a) - num(b) : isDate ? Date.parse(a) - Date.parse(b) : a.localeCompare(b, undefined, {numeric:true}));
  if (seq.order === 'desc') vals.reverse();
  return {vals, by, all:keys};
}

function seqHtml() {
  const flds = [...ATTRS.filter(a => a !== 'GlobalId' && a !== 'Model'), ...fieldList().filter(f => !ATTRS.includes(f))], st = seqSt;
  return '<h3>Sequence player</h3><p class="mute" style="margin:0 0 6px">Builds the model step by step in the order of a property, such as storey, phase, a date or a sequence number.</p>' +
    '<div class="row"><span class="mute">Step by</span><input id="sqf" list="sqfl" value="' + esc(seq.field) + '" style="flex:1 1 140px"><datalist id="sqfl">' + flds.slice(0, 400).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="row" style="margin-top:4px"><select id="sqo"><option value="asc"' + (seq.order === 'asc' ? ' selected' : '') + '>Low to high (bottom up)</option><option value="desc"' + (seq.order === 'desc' ? ' selected' : '') + '>High to low</option></select><select id="sqm"><option value="build"' + (seq.mode === 'build' ? ' selected' : '') + '>Build up (hide later steps)</option><option value="hl"' + (seq.mode === 'hl' ? ' selected' : '') + '>Highlight each step only</option></select></div>' +
    '<div class="row" style="margin-top:6px">' + (st ? '<button id="sqprev">◀</button><button id="sqplay" class="on">' + (st.timer ? 'Pause' : 'Play') + '</button><button id="sqnext">▶</button><button id="sqstop">Stop</button>' : '<button id="sqgo" class="on">Start</button>') +
    '<span class="mute">Speed</span><select id="sqs">' + [0.5, 1, 2, 4].map(v => '<option value="' + v + '"' + (+seq.speed === v ? ' selected' : '') + '>' + v + ' step' + (v === 1 ? '' : 's') + '/s</option>').join('') + '</select></div>' +
    (st ? '<input type="range" id="sqr" min="0" max="' + (st.vals.length - 1) + '" value="' + st.i + '" style="width:100%;accent-color:var(--acc)" aria-label="Step"><p class="mute" id="sqlbl">' + seqLabel() + '</p>' : '');
}

const seqLabel = () => seqSt ? 'Step ' + (seqSt.i + 1) + ' of ' + seqSt.vals.length + ': ' + seq.field + ' = ' + seqSt.vals[seqSt.i] + ' (' + seqSt.by.get(seqSt.vals[seqSt.i]).length + ' items)' : '';

function seqStart() {
  const r = seqValues(); if (!r.vals.length) return toast('No items have a value for ' + seq.field);
  seqSt = {...r, i:0, timer:0}; seqApply(); renderMore();
}

function seqApply() {
  seqHide = new Set(); seqMat = new Map(); const st = seqSt;
  if (st) { const cur = st.vals[st.i];
    st.vals.forEach((v, j) => { for (const k of st.by.get(v)) { if (seq.mode === 'build' && j > st.i) seqHide.add(k); else if (v === cur) seqMat.set(k, seq.mode === 'build' ? seqLast : seqColor); } }); }
  const t = $('seqtag'); if (t) { t.hidden = !st; t.textContent = seqLabel(); }
  const l = $('sqlbl'); if (l) l.textContent = seqLabel(); const r = $('sqr'); if (r && st) r.value = st.i;
  applyVis(); paint();
}

function seqGo(i) { if (!seqSt) return; seqSt.i = Math.max(0, Math.min(seqSt.vals.length - 1, i)); seqApply(); }

function seqPlay(on) {
  if (!seqSt) return; clearInterval(seqSt.timer); seqSt.timer = 0;
  if (on) { if (seqSt.i >= seqSt.vals.length - 1) seqGo(0); seqSt.timer = setInterval(() => { if (!seqSt) return; if (seqSt.i >= seqSt.vals.length - 1) { seqPlay(false); return; } seqGo(seqSt.i + 1); }, 1000 / (+seq.speed || 1)); }
  const b = $('sqplay'); if (b) b.textContent = seqSt.timer ? 'Pause' : 'Play';
}

function seqStop() { if (seqSt) clearInterval(seqSt.timer); seqSt = null; seqApply(); renderMore(); }

/* ---------- schedules: Primavera XER, Primavera P6 XML, MS Project XML → [{code, name, start, end}] (dates as ms) ---------- */
function r3Date(s) { if (!s) return null; const t = String(s).trim(); if (!t) return null; let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/); if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return Date.UTC(+m[3], +m[1] - 1, +m[2]); const d = Date.parse(t); return isNaN(d) ? null : d; }

function parseXer(text) {
  const out = [], wbs = new Map(); let tbl = '', head = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const c = raw.split('\t');
    if (c[0] === '%T') { tbl = c[1]; head = []; continue; } if (c[0] === '%F') { head = c.slice(1); continue; } if (c[0] !== '%R') continue;
    const r = {}; head.forEach((h, i) => r[h] = c[i + 1] ?? '');
    if (tbl === 'PROJWBS') wbs.set(r.wbs_id, r.wbs_name || r.wbs_short_name || '');
    else if (tbl === 'TASK') { const start = r3Date(r.act_start_date) ?? r3Date(r.target_start_date) ?? r3Date(r.early_start_date) ?? r3Date(r.restart_date), end = r3Date(r.act_end_date) ?? r3Date(r.target_end_date) ?? r3Date(r.early_end_date) ?? r3Date(r.reend_date);
      out.push({code:r.task_code || r.task_id, id:r.task_id, name:r.task_name || '', start, end, wbs:r.wbs_id || '', pct:+r.phys_complete_pct || 0}); }
  }
  for (const a of out) { a.wbs = wbs.get(a.wbs) || ''; } return out;
}

function parseSchedXml(doc) {
  const root = doc.documentElement, ln = el => el.localName || el.nodeName.replace(/^.*:/, ''), all = (el, n) => { const o = []; const w = e => { for (const c of e.childNodes) if (c.nodeType === 1) { if (ln(c) === n) o.push(c); else w(c); } }; w(el); return o; };
  const t = (el, n) => r3Text(r3Kid(el, n));
  const acts = all(root, 'Activity');
  if (acts.length) return acts.map(a => ({code:t(a, 'Id') || t(a, 'ObjectId'), id:t(a, 'ObjectId'), name:t(a, 'Name'), start:r3Date(t(a, 'ActualStartDate')) ?? r3Date(t(a, 'PlannedStartDate')) ?? r3Date(t(a, 'StartDate')), end:r3Date(t(a, 'ActualFinishDate')) ?? r3Date(t(a, 'PlannedFinishDate')) ?? r3Date(t(a, 'FinishDate')), wbs:t(a, 'WBSName') || t(a, 'WBSCode') || '', pct:+t(a, 'PercentComplete') || 0}));
  const tasks = all(root, 'Task'); if (!tasks.length) throw new Error('No activities or tasks found in this XML');
  return tasks.filter(k => t(k, 'Summary') !== '1' && t(k, 'Name')).map(k => ({code:t(k, 'WBS') || t(k, 'ID') || t(k, 'UID'), id:t(k, 'UID'), alt:[t(k, 'ID'), t(k, 'UID'), t(k, 'WBS'), t(k, 'OutlineNumber')].filter(Boolean), name:t(k, 'Name'), start:r3Date(t(k, 'ActualStart')) ?? r3Date(t(k, 'Start')), end:r3Date(t(k, 'ActualFinish')) ?? r3Date(t(k, 'Finish')), wbs:t(k, 'OutlineNumber'), pct:+t(k, 'PercentComplete') || 0}));
}

/* the schedule is kept per project in the library database (collection schedules), like model check rules and rates.
   A schedule only on this device (older versions) is copied up the first time the project opens. */
function r3SchSync() {
  const p = r3Proj(), d = r3DbDoc('schedules'), ready = !db || R3.dbLoaded?.schedules; if (R3.sch.proj === p && (d ? d.updatedAt === R3.sch.at : R3.sch.checked === ready)) return;
  let s = d; if (!s) { const old = r3Get('sch.' + p, null); s = old ? {file:old.file || '', acts:old.acts || [], field:old.field ?? r3Get('schf.' + p, ''), manual:old.manual || r3Get('schm.' + p, {}), anim:old.anim || {}} : null; if (s?.acts.length && db && ready) r3SchSave(s); }
  R3.sch.checked = ready; // copy up only once the project's schedules have arrived, so a newer shared one is never overwritten
  const same = R3.sch.proj === p && R3.sch.file === (s?.file || '') && R3.sch.acts.length === (s?.acts || []).length;
  Object.assign(R3.sch, {proj:p, at:s?.updatedAt || null, acts:s?.acts || [], file:s?.file || '', field:s?.field || '', manual:s?.manual || {}, anim:s?.anim || {}, link:null}); if (!same) R3.sch.date = null;
}

const R3SCH_MAX = 700000; // bytes of activities kept in one database document

function r3SchSave(c) {
  c = c || {file:R3.sch.file, acts:R3.sch.acts, field:R3.sch.field, manual:R3.sch.manual, anim:R3.sch.anim};
  let acts = c.acts.slice(0, 20000).map(a => ({code:a.code ?? '', id:a.id ?? '', ...(a.alt?.length ? {alt:a.alt} : {}), name:a.name || '', start:a.start ?? null, end:a.end ?? null, wbs:a.wbs || '', pct:a.pct || 0}));
  if (JSON.stringify(acts).length > R3SCH_MAX) { toast('This schedule is too big to share; only the first activities are kept for the project'); while (acts.length && JSON.stringify(acts).length > R3SCH_MAX) acts = acts.slice(0, Math.floor(acts.length * 0.8)); }
  return r3DbSave('schedules', 'sch', {file:c.file || '', acts, field:c.field || '', manual:c.manual || {}, anim:c.anim || {}}).then(d => { R3.sch.at = d.updatedAt; return d; });
}

function r3SchLink() { // element key → activity
  r3SchSync();
  const A = R3.sch.acts, byCode = new Map(), byName = new Map(), out = new Map(); for (const a of A) { for (const c of [...(a.alt || []), a.id, a.code]) if (c) byCode.set(String(c).toLowerCase(), a); if (a.name) byName.set(String(a.name).toLowerCase(), a); }
  const f = R3.sch.field;
  for (const L of r3VL()) { buildIndex(L); for (const [id, e] of L.idx) { const k = keyOf(L, id); let a = R3.sch.manual[e.GlobalId] ? byCode.get(String(R3.sch.manual[e.GlobalId]).toLowerCase()) : null;
    if (!a && f) { const v = fieldVal(e, f); if (v != null && v !== '') { const s = String(v).toLowerCase(); a = byCode.get(s) || byName.get(s) || null; } } if (a) out.set(k, a); } }
  R3.sch.link = out; return out;
}

function r3SchRange() { let lo = Infinity, hi = -Infinity; for (const a of R3.sch.acts) { if (a.start != null) lo = Math.min(lo, a.start); if (a.end != null) hi = Math.max(hi, a.end); } return isFinite(lo) && isFinite(hi) ? [lo, hi] : null; }

function r3SchApply() {
  if (!R3.sch.on) return; const link = R3.sch.link || r3SchLink(), d = R3.sch.date; r3Over.clear(); r3OverWhy = 'sched'; r3Ghost = false;
  let done = 0, wip = 0, todo = 0; const hide = new Set(), mv = new Map();
  for (const [k, a] of link) { const m = meshByKey.get(k); if (!m) continue;
    const an = R3.sch.anim?.[r3SchAk(a)], st = a.start ?? a.end, en = a.end ?? a.start, f = st == null ? 1 : d < st ? -1 : d >= en ? 2 : (d - st) / Math.max(1, en - st);
    if (f === 2) done++; else if (f >= 0) wip++; else todo++;
    if (!an) { if (f === 2) continue; r3Over.set(k, f >= 0 ? matWip : matGhost); continue; }
    if (an.t === 'appear') { if (f < 0) hide.add(k); else if (f < 2) r3Over.set(k, matWip); }
    else if (an.t === 'disappear') { if (f === 2) hide.add(k); else r3Over.set(k, f >= 0 ? matWip : matGhost); }
    else if (an.t === 'fade') { if (f < 0) hide.add(k); else if (f < 2) r3Over.set(k, r3SchFade(m, f)); }
    else if (an.t === 'fadeout') { if (f === 2) hide.add(k); else if (f >= 0) r3Over.set(k, r3SchFade(m, 1 - f)); }
    else if (an.t === 'move') { if (f < 0) hide.add(k); else if (f < 2) mv.set(k, 1 - f); } }
  r3SchAnimSet(hide, mv);
  R3.sch.counts = {done, wip, todo}; paint(); r3ChipUi();
}

/* ---------- task animations: appear, disappear, move in along a vector, fade in / out (saved per activity in the schedule doc: anim) ---------- */
const R3SCHAN = [['', 'None (colour by progress)'], ['appear', 'Appear at its start'], ['disappear', 'Disappear at its finish (temporary works)'], ['move', 'Move in along a vector'], ['fade', 'Fade in while under way'], ['fadeout', 'Fade out while under way']];
const r3SchAk = a => String(a.code || a.id || a.name || '');
const r3SchFadeC = new Map();
function r3SchFade(m, f) {
  const base = lookMat(m.userData.key) || baseMat(m), st = Math.max(1, Math.round(f * 10)), id = base.uuid + ':' + st;
  let x = r3SchFadeC.get(id); if (!x) { x = base.clone(); x.transparent = true; x.opacity = (base.opacity ?? 1) * st / 10; x.depthWrite = false; r3SchFadeC.set(id, x); if (r3SchFadeC.size > 600) r3SchFadeC.delete(r3SchFadeC.keys().next().value); }
  return x;
}
/* hidden elements go in seqHide and moves in xpl (the explode offsets); only the keys this tool put there are touched */
function r3SchAnimSet(hide, mv) {
  const S = R3.sch, oldH = S.hid || new Set(), oldM = S.mvd || new Set(); let vis = false;
  for (const k of oldH) if (!hide.has(k)) { seqHide.delete(k); vis = true; } for (const k of hide) if (!seqHide.has(k)) { seqHide.add(k); vis = true; } S.hid = hide;
  const touch = new Set([...oldM, ...mv.keys()]);
  for (const k of oldM) if (!mv.has(k)) xpl.delete(k);
  for (const [k, f] of mv) { const v = S.anim[r3SchAk(S.link.get(k))]?.v || [0, 0, 0]; xpl.set(k, new THREE.Vector3(v[0], v[2], -v[1]).applyQuaternion(FQ).multiplyScalar(f)); }
  S.mvd = new Set(mv.keys());
  if (touch.size) { xplStamp++; for (const k of touch) { const m = meshByKey.get(k); if (m) setMeshMatrix(m, moves.get(k)?.W || new THREE.Matrix4()); } }
  if (vis) applyVis(); else if (touch.size) { computeAnchors(); refreshEdges(); redraw(); }
}
function r3SchAnimClear() { if (R3.sch?.hid?.size || R3.sch?.mvd?.size) r3SchAnimSet(new Set(), new Map()); }

function r3SchStop() { clearInterval(R3.sch.play); R3.sch.play = 0; }

const r3D = t => t == null ? '' : new Date(t).toISOString().slice(0, 10);

function r3SchAnimHtml() {
  const a = R3.sch.acts[R3.sch.ai]; if (!a) return ''; const an = R3.sch.anim[r3SchAk(a)] || {}, v = an.v || [0, 0, 0], n = Object.keys(R3.sch.anim).length;
  return '<div class="r3row"><span class="mute">Animation</span><select id="r3schan" style="flex:1 1 180px">' + R3SCHAN.map(([k, l]) => '<option value="' + k + '"' + ((an.t || '') === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    (an.t === 'move' ? '<div class="r3row"><span class="mute">Comes in from (m)</span>' + ['East', 'North', 'Up'].map((l, i) => '<input data-r3schv="' + i + '" inputmode="decimal" value="' + v[i] + '" title="' + l + '" aria-label="' + l + '" style="flex:0 1 60px">').join('') + '<span class="mute">E, N, up</span></div>' : '') +
    '<p class="mute" style="margin:2px 0">Plays on the elements linked to this activity as the date moves.' + (n ? ' ' + n + ' activit' + (n === 1 ? 'y has' : 'ies have') + ' an animation (▶ in the list).' : '') + '</p>';
}

/* ---------- 4D Gantt strip: activities with dates as bars under the date slider ----------
   Colour at the slider date: grey not started, blue done, and while under way green when the activity's % complete is at or
   ahead of the time gone, red when behind (orange when the schedule has no % complete at all). Click a bar: select its elements;
   Shift+click: link the selection to it. Click the strip elsewhere: move the date there. */
function r3GanttHtml(rg, link) {
  const A = R3.sch.acts, d = R3.sch.date, span = Math.max(1, rg[1] - rg[0]), X = t => ((t - rg[0]) / span * 100);
  const n = new Map(); for (const a of link.values()) n.set(a, (n.get(a) || 0) + 1);
  const rows = A.map((a, i) => ({a, i})).filter(r => r.a.start != null || r.a.end != null).sort((p, q) => (p.a.start ?? p.a.end) - (q.a.start ?? q.a.end) || ((n.get(q.a) || 0) - (n.get(p.a) || 0)));
  const shown = (R3.sch.gAll ? rows : rows.filter(r => n.has(r.a))).slice(0, 80), anyPct = A.some(a => a.pct > 0), H = 9, gap = 3;
  if (!shown.length) return '';
  const col = a => { const st = a.start ?? a.end, en = a.end ?? a.start; if (d < st) return '#94a3b8'; if (d >= en) return a.pct >= 100 || !anyPct ? '#3b82f6' : '#e11d48';
    if (!anyPct) return '#f59e0b'; const plan = (d - st) / Math.max(1, en - st); return a.pct / 100 >= plan - 0.05 ? '#16a34a' : '#e11d48'; };
  let svg = '<svg id="r3gantt" viewBox="0 0 100 ' + (shown.length * (H + gap) + gap) + '" preserveAspectRatio="none" style="width:100%;height:' + Math.min(320, shown.length * 14 + 6) + 'px;display:block;cursor:pointer;background:var(--bg2, rgba(127,127,127,.06));border-radius:4px">';
  shown.forEach(({a, i}, j) => { const st = a.start ?? a.end, en = a.end ?? a.start, x = X(st), w = Math.max(0.6, X(en) - x), y = gap + j * (H + gap);
    svg += '<rect data-r3gt="' + i + '" x="' + x.toFixed(2) + '" y="' + y + '" width="' + w.toFixed(2) + '" height="' + H + '" rx="1" fill="' + col(a) + '"' + (i === R3.sch.ai ? ' stroke="#111" stroke-width="0.4"' : '') + ' opacity="' + (n.has(a) ? 1 : 0.45) + '"><title>' + esc((a.code || '') + ' ' + a.name + ' · ' + r3D(a.start) + ' → ' + r3D(a.end) + (a.pct ? ' · ' + a.pct + '% done' : '') + ' · ' + (n.get(a) || 0) + ' element(s)') + '</title></rect>'; });
  svg += '<line x1="' + X(d).toFixed(2) + '" x2="' + X(d).toFixed(2) + '" y1="0" y2="10000" stroke="#111" stroke-width="0.3" vector-effect="non-scaling-stroke"/></svg>';
  return '<h3>Gantt</h3>' + svg + '<div class="r3row"><span class="mute" style="flex:1">Click a bar to select its elements, Shift+click to link the selection to it. Green ahead, red behind, grey not started, blue done.</span><label class="chk"><input type="checkbox" id="r3gall"' + (R3.sch.gAll ? ' checked' : '') + '> All activities</label></div>';
}

/* ---------- 5D: cost of each activity from its linked elements (Cost tool rates), spread evenly over its dates ---------- */
function r3CashFlow(rg, link) {
  const rows = r3CostCur().rows || [], by = new Map(); let total = 0, unpriced = 0;
  for (const [k, a] of link) { if (!meshByKey.has(k)) continue; const q = r3ItemQty(k), r = q && r3RateFor(rows, q); if (!r || !(+r.rate)) { unpriced++; continue; }
    const amt = {count:1, length:q.len, area:q.area, volume:q.vol, weight:q.wt != null ? q.wt / 1000 : null}[r.basis || 'count']; if (amt == null) { unpriced++; continue; }
    const c = amt * +r.rate; by.set(a, (by.get(a) || 0) + c); total += c; }
  const N = 60, pts = []; for (let i = 0; i <= N; i++) { const t = rg[0] + (rg[1] - rg[0]) * i / N; let v = 0;
    for (const [a, c] of by) { const st = a.start ?? a.end, en = a.end ?? a.start; v += c * (t >= en ? 1 : t <= st ? 0 : (t - st) / Math.max(1, en - st)); } pts.push([t, v]); }
  const at = t => { let v = 0; for (const [a, c] of by) { const st = a.start ?? a.end, en = a.end ?? a.start; v += c * (t >= en ? 1 : t <= st ? 0 : (t - st) / Math.max(1, en - st)); } return v; };
  return {by, total, unpriced, pts, at};
}
function r3CashHtml(rg, link) {
  const cf = r3CashFlow(rg, link), cur = r3CostCur().currency || '', m = v => Math.round(v).toLocaleString() + ' ' + cur;
  if (!cf.total) return '<h3>Cash flow</h3><p class="mute">Set unit rates in Analyse › Cost to see the cost of the linked elements over time.</p>';
  const X = t => (t - rg[0]) / Math.max(1, rg[1] - rg[0]) * 100, Y = v => 40 - v / cf.total * 38, d = R3.sch.date, now = cf.at(d);
  const line = cf.pts.map(([t, v], i) => (i ? 'L' : 'M') + X(t).toFixed(2) + ' ' + Y(v).toFixed(2)).join(' ');
  return '<h3>Cash flow</h3><svg viewBox="0 0 100 42" preserveAspectRatio="none" style="width:100%;height:110px;display:block;background:var(--bg2, rgba(127,127,127,.06));border-radius:4px">' +
    '<path d="' + line + ' L100 40 L0 40 Z" fill="rgba(59,130,246,.15)"/><path d="' + line + '" fill="none" stroke="#3b82f6" stroke-width="1.2" vector-effect="non-scaling-stroke"/>' +
    '<line x1="' + X(d).toFixed(2) + '" x2="' + X(d).toFixed(2) + '" y1="0" y2="42" stroke="#111" stroke-width="0.3" vector-effect="non-scaling-stroke"/><circle cx="' + X(d).toFixed(2) + '" cy="' + Y(now).toFixed(2) + '" r="1.2" fill="#e11d48"/></svg>' +
    '<p class="mute" style="margin:2px 0">By ' + r3D(d) + ': <b>' + m(now) + '</b> of ' + m(cf.total) + ' (' + Math.round(now / cf.total * 100) + '%) spent, from ' + cf.by.size + ' activities' + (cf.unpriced ? '; ' + cf.unpriced + ' linked element(s) have no rate' : '') + '. <button class="ic" data-r3sch="cashcsv">CSV</button></p>';
}

function schedHtml() {
  r3SchSync();
  const A = R3.sch.acts, rg = r3SchRange(), link = A.length ? (R3.sch.link || r3SchLink()) : new Map(), flds = fieldList();
  let h = '<h3>Schedule</h3><p class="mute" style="margin:0 0 6px">Load a Primavera (.xer or P6 .xml) or Microsoft Project (.xml) schedule, link activities to elements, then move through the dates. Saved with the project, so everyone on it sees the same schedule and links.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">Load schedule<input id="r3schf" type="file" accept=".xer,.xml" hidden></label>' + (A.length ? '<span class="mute">' + esc(R3.sch.file) + ' · ' + A.length + ' activities</span>' : '') + '</div>';
  if (!A.length) return h;
  h += '<h3>Link</h3><div class="r3row"><label class="mute" style="flex:1 1 100%">Property holding the activity ID or name <input id="r3schfld" list="r3schfl" value="' + esc(R3.sch.field) + '" placeholder="e.g. Identity Data.Phase or Pset.ActivityID"></label><datalist id="r3schfl">' + flds.slice(0, 1500).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="r3row"><select id="r3scha" style="flex:1 1 200px">' + A.slice(0, 3000).map((a, i) => '<option value="' + i + '"' + (i === R3.sch.ai ? ' selected' : '') + '>' + (R3.sch.anim[r3SchAk(a)] ? '▶ ' : '') + esc((a.code || a.id || '') + ' · ' + a.name) + '</option>').join('') + '</select><button data-r3sch="assign"' + (sel.size ? '' : ' disabled') + '>Assign selection</button><button data-r3sch="unassign"' + (sel.size ? '' : ' disabled') + '>Unassign</button></div>' +
    r3SchAnimHtml() +
    '<p class="mute">' + link.size + ' element(s) linked to ' + new Set(link.values()).size + ' activit' + (new Set(link.values()).size === 1 ? 'y' : 'ies') + '.</p>';
  if (rg && link.size) { if (R3.sch.date == null) R3.sch.date = rg[0]; const day = 864e5, c = R3.sch.counts;
    h += '<h3>Progress on ' + r3D(R3.sch.date) + '</h3><div class="r3row"><input id="r3schd" type="range" min="' + Math.floor(rg[0] / day) + '" max="' + Math.ceil(rg[1] / day) + '" value="' + Math.round(R3.sch.date / day) + '" style="flex:1 1 200px"><input id="r3schdi" type="date" value="' + r3D(R3.sch.date) + '" style="width:auto;flex:none"></div>' +
      '<div class="r3row"><button data-r3sch="show" class="' + (R3.sch.on ? 'on' : '') + '">' + (R3.sch.on ? 'Showing' : 'Show on model') + '</button><button data-r3sch="play">' + (R3.sch.play ? 'Pause' : 'Play') + '</button><button data-r3sch="off"' + (R3.sch.on ? '' : ' disabled') + '>Stop</button></div>' +
      (R3.sch.on && c ? '<p class="mute">Built: ' + c.done + ' · in progress: ' + c.wip + ' (orange) · not started: ' + c.todo + ' (grey)</p>' : '');
    h += r3GanttHtml(rg, link) + r3CashHtml(rg, link);
    const now = A.filter(a => a.start != null && a.start <= R3.sch.date && (a.end == null || a.end > R3.sch.date)).slice(0, 12);
    if (now.length) h += '<table class="kv r3t2"><tr><th>Under way</th><th>Finish</th></tr>' + now.map(a => '<tr><td>' + esc((a.code || '') + ' ' + a.name) + '</td><td>' + r3D(a.end) + '</td></tr>').join('') + '</table>'; }
  else if (!rg) h += '<p class="r3warn">The activities have no dates.</p>';
  return h;
}

function wire_analyse_schedule_2() {
  $('p-more').addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'r3schf' && t.files?.[0]) { const fl = t.files[0];
      try { const tx = await fl.text(); let acts; if (/\.xer$/i.test(fl.name) || tx.startsWith('ERMHDR')) acts = parseXer(tx); else { const doc = new DOMParser().parseFromString(tx, 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('not valid XML'); acts = parseSchedXml(doc); }
        if (!acts.length) throw new Error('no activities found'); R3.sch.acts = acts; R3.sch.file = fl.name; R3.sch.link = null; R3.sch.date = null; r3SchSave(); toast(acts.length + ' activities loaded'); r3Rerender('sched');
      } catch (err) { toast('Could not read that schedule: ' + err.message); } t.value = ''; }
    else if (t.id === 'r3schfld') { R3.sch.field = t.value.trim(); r3SchSave(); R3.sch.link = null; if (R3.sch.on) { r3SchLink(); r3SchApply(); } r3Rerender('sched'); }
    else if (t.id === 'r3gall') { R3.sch.gAll = t.checked; r3Rerender('sched'); }
    else if (t.id === 'r3scha') { R3.sch.ai = +t.value; r3Rerender('sched'); }
    else if (t.id === 'r3schan' || t.dataset.r3schv) { const a = R3.sch.acts[R3.sch.ai]; if (!a) return; const k = r3SchAk(a), cur = R3.sch.anim[k] || {};
      if (t.id === 'r3schan') { if (t.value) R3.sch.anim[k] = {t:t.value, ...(t.value === 'move' ? {v:cur.v || [0, 0, 10]} : {})}; else delete R3.sch.anim[k]; }
      else { const v = [...(cur.v || [0, 0, 0])]; v[+t.dataset.r3schv] = parseFloat(t.value) || 0; R3.sch.anim[k] = {...cur, v}; }
      R3.sch.anim = {...R3.sch.anim}; r3SchSave(); if (R3.sch.on) r3SchApply(); r3Rerender('sched'); }
    else if (t.id === 'r3schdi' && t.value) { R3.sch.date = Date.parse(t.value + 'T12:00:00Z'); r3SchApply(); r3Rerender('sched'); }
  });
  $('p-more').addEventListener('input', e => { if (e.target.id === 'r3schd') { R3.sch.date = +e.target.value * 864e5 + 432e5; const di = $('r3schdi'); if (di) di.value = r3D(R3.sch.date); r3SchApply(); clearTimeout(R3.sch.rt); R3.sch.rt = setTimeout(() => r3Rerender('sched'), 250); } });
  $('p-more').addEventListener('click', e => {
    const g = e.target.closest?.('#r3gantt'); if (g) { r3GanttClick(e, g); return; }
    const t = e.target.closest('[data-r3sch]'); if (!t) return; const a = t.dataset.r3sch;
    if (a === 'cashcsv') { const rg = r3SchRange(); if (!rg) return; const cf = r3CashFlow(rg, R3.sch.link || r3SchLink()), cur = r3CostCur().currency || '';
      saveFile('CashFlow_' + fnSafe(projOf()) + '_' + today() + '.csv', toCsv([['Date', 'Cumulative cost (' + cur + ')'], ...cf.pts.map(([t2, v]) => [r3D(t2), Math.round(v)]), [], ['Activity', 'Name', 'Start', 'Finish', 'Cost (' + cur + ')'], ...[...cf.by].map(([x, c]) => [x.code || x.id, x.name, r3D(x.start), r3D(x.end), Math.round(c)])]), 'text/csv'); return; }
    if (a === 'assign' || a === 'unassign') { const act = R3.sch.acts[+$('r3scha').value]; let n = 0; for (const k of sel) { const g = entryOf(k).GlobalId; if (!g) continue; if (a === 'assign' && act) R3.sch.manual[g] = act.code || act.id; else delete R3.sch.manual[g]; n++; }
      r3SchSave(); R3.sch.link = null; toast(n + ' element(s) ' + (a === 'assign' ? 'linked' : 'unlinked')); if (R3.sch.on) { r3SchLink(); r3SchApply(); } }
    else if (a === 'show') { if (typeof seqStop === 'function' && seqSt) seqStop(); R3.sch.on = true; r3SchLink(); r3SchApply(); }
    else if (a === 'off') { r3SchStop(); R3.sch.on = false; r3ClearColours(true); }
    else if (a === 'play') { if (R3.sch.play) r3SchStop(); else { const rg = r3SchRange(); if (!rg) return; if (!R3.sch.on) { R3.sch.on = true; r3SchLink(); } if (R3.sch.date >= rg[1]) R3.sch.date = rg[0];
      const step = Math.max(864e5, (rg[1] - rg[0]) / 120); R3.sch.play = setInterval(() => { R3.sch.date = Math.min(rg[1], R3.sch.date + step); r3SchApply(); r3Rerender('sched'); if (R3.sch.date >= rg[1]) { r3SchStop(); r3Rerender('sched'); } }, 400); } }
    r3Rerender('sched');
  });
}

function r3GanttClick(e, g) {
  const bar = e.target.closest('[data-r3gt]');
  if (!bar) { const rg = r3SchRange(), r = g.getBoundingClientRect(); if (!rg || !r.width) return; R3.sch.date = rg[0] + (rg[1] - rg[0]) * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); r3SchApply(); r3Rerender('sched'); return; }
  const i = +bar.dataset.r3gt, a = R3.sch.acts[i]; if (!a) return; R3.sch.ai = i;
  if (e.shiftKey) { if (!sel.size) return toast('Select elements first, then Shift+click the activity'); let n = 0; for (const k of sel) { const gid = entryOf(k).GlobalId; if (gid) { R3.sch.manual[gid] = a.code || a.id; n++; } }
    r3SchSave(); R3.sch.link = null; r3SchLink(); if (R3.sch.on) r3SchApply(); toast(n + ' element(s) linked to ' + (a.code || '') + ' ' + a.name); }
  else { const ks = [...(R3.sch.link || r3SchLink())].filter(([, x]) => x === a).map(([k]) => k); if (ks.length) { setSel(ks); fitSel(); } else toast('No elements linked to ' + a.name + ' yet. Select some and Shift+click the bar'); }
  r3Rerender('sched');
}
