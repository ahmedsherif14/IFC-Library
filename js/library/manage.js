/* ---------- Library management (library/manage.js) ----------
   1. Version notes: ✎ on a version row edits its note after upload; a Compare between two versions of the same model
      stores the counts on the newer version (v.diff = {base, add, mod, del, at}) and the row shows "+12 −3 ~40 vs V1".
      "Summarise" on a version without counts runs that compare against the version before it.
   2. Sort and filter models in a project (name, newest, oldest, status, size; status filter) and a Recent list on the
      Library home (models opened on this device, store 'recentM').
   3. Bulk upload: several files picked or dropped at once open a confirm box that matches each file to a model of the
      target project by name (or New model); Upload all then adds new versions / new models one by one. */

/* ===== 1. version notes and change summaries ===== */
let vnEdit = null;   // 'modelId:n' whose note is being edited

function vnSummary(v) {
  const x = v.diff; if (!x) return '';
  return '<em class="vndiff" title="From Compare with V' + x.base + ': added, removed, changed">+' + x.add + ' −' + x.del + ' ~' + x.mod + ' vs V' + x.base + '</em>';
}

/* extra bits for one version row in model info (list.js editForm) */
function vnRowExtra(d, v, prevN) {
  const can = R3.me?.edit !== false;
  if (vnEdit === d.id + ':' + v.n) return '<div class="vnedit"><input id="vnin" value="' + esc(v.note || '') + '" placeholder="What changed in V' + v.n + '"><button data-vnsave>Save</button><button data-vncancel>Cancel</button></div>';
  return vnSummary(v) + (can ? '<button class="ic" data-vnedit title="Edit the note of V' + v.n + '">✎</button>' : '') + (can && prevN && !v.diff ? '<button data-vnsum title="Compare V' + v.n + ' with V' + prevN + ' and save the counts">Summarise</button>' : '');
}

async function vnSaveNote(d, n, note) {
  const vs = versionsOf(d).map(v => v.n === n ? {...v, note} : v);
  await db.doc('models/' + d.id).update({versions: vs, updatedAt: nowISO()});
  auditLog(d.id, 'note', {n, note});
}

/* called from core/hooks.js after a compare has its property changes: keep the counts on the newer version */
const vnDone = new Set();
function vnFromCompare(c) {
  if (!c?.head || !c.base || c.head.doc.id !== c.base.doc.id || R3.me?.edit === false || !db) return;
  const hi = Math.max(c.head.n, c.base.n), lo = Math.min(c.head.n, c.base.n), add = c.head.n > c.base.n ? c.add.size : c.del.size, del = c.head.n > c.base.n ? c.del.size : c.add.size;
  const key = c.head.doc.id + ':' + hi + ':' + lo + ':' + add + ':' + del + ':' + c.mod.size; if (vnDone.has(key)) return; vnDone.add(key);
  const d = docs.find(x => x.id === c.head.doc.id); if (!d) return;
  const v = versionsOf(d).find(x => x.n === hi), old = v?.diff;
  if (!v || (old && old.base > lo)) return;   // keep a summary against a nearer version
  if (old && old.base === lo && old.add === add && old.del === del && old.mod === c.mod.size) return;
  const vs = versionsOf(d).map(x => x.n === hi ? {...x, diff: {base: lo, add, del, mod: c.mod.size, at: nowISO()}} : x);
  db.doc('models/' + d.id).update({versions: vs}).catch(() => {});
}

async function vnSummarise(d, n, prevN) {
  const L = views.find(v => v.doc.id === d.id && v.role === 'view');
  if (!L || L.n !== n) await (L ? switchVersion(L, n) : openDoc(d, n));
  active = views.find(v => v.doc.id === d.id && v.role === 'view') || active;
  await runCompare(prevN);
}

/* ===== 2. sort, status filter and Recent ===== */
let msSort = store.get('msSort', 'name'), msStF = store.get('msStF', '');
const MS_SORTS = [['name', 'Name'], ['new', 'Newest'], ['old', 'Oldest'], ['status', 'Status'], ['size', 'Largest']];

function msApply(ms) {
  const tip = d => tipOf(d) || {}, nm = d => (d.name || tip(d).fileName || '').toLowerCase(), at = d => tip(d).addedAt || d.updatedAt || '';
  const order = STATUSES.map(s => s[0]);
  const out = msStF ? ms.filter(d => mStatus(d) === msStF) : ms.slice();
  const by = {name: (a, b) => nm(a).localeCompare(nm(b)), new: (a, b) => at(b).localeCompare(at(a)), old: (a, b) => at(a).localeCompare(at(b)),
    status: (a, b) => order.indexOf(mStatus(a)) - order.indexOf(mStatus(b)) || nm(a).localeCompare(nm(b)), size: (a, b) => (tip(b).sizeBytes || 0) - (tip(a).sizeBytes || 0)}[msSort];
  return by ? out.sort(by) : out;
}

function msBarHtml(n) {
  if (n < 2 && !msStF) return '';
  return '<div class="msbar"><select id="mssort" aria-label="Sort models" title="Sort models">' + MS_SORTS.map(([k, t]) => '<option value="' + k + '"' + (k === msSort ? ' selected' : '') + '>Sort: ' + t + '</option>').join('') + '</select>' +
    '<select id="msstf" aria-label="Filter by status" title="Show one status only"><option value="">All statuses</option>' + STATUSES.map(([k, t]) => '<option value="' + k + '"' + (k === msStF ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div>';
}

function msRecent(id) {
  const r = store.get('recentM', []).filter(x => x.id !== id); r.unshift({id, at: nowISO()});
  store.set('recentM', r.slice(0, 12));
}

function msRecentHtml(names) {
  const ms = store.get('recentM', []).map(x => docs.find(d => d.id === x.id)).filter(Boolean).filter(mStatusShows).slice(0, 5);
  return ms.length ? '<h3 class="fh">Recent <em>' + ms.length + '</em><button class="ic" data-msrclr title="Clear the Recent list on this device">Clear</button></h3>' + ms.map(d => modelRow(d, names)).join('') + '<h3 class="fh">Projects</h3>' : '';
}

/* ===== 3. bulk upload with confirmed matches ===== */
let bkRows = null;   // [{f, to: modelId | ''}] while the confirm box is open

const bkName = f => f.name.replace(/\.(ifczip|ifc|zip)$/i, '').replace(/[_ -]*Rev\d+$/i, '').replace(/[^\w.-]+/g, '_').toLowerCase();
const bkProj = () => $('uptarget').value || UNSORTED;

function bkOpen(files) {
  const ms = docs.filter(d => (d.project || UNSORTED) === bkProj());
  bkRows = files.map(f => ({f, to: ms.find(d => baseName(d).toLowerCase() === bkName(f))?.id || ''}));
  bkDraw();
}

function bkDraw() {
  $('bkbox')?.remove(); if (!bkRows) return;
  const ms = docs.filter(d => (d.project || UNSORTED) === bkProj()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const box = document.createElement('div'); box.id = 'bkbox'; box.className = 'trsheet';
  const matched = bkRows.filter(r => r.to).length;
  box.innerHTML = '<div class="trpage bkpage"><h2>Upload ' + plural(bkRows.length, 'file') + ' to ' + esc(bkProj()) + '</h2><p class="mute">Each file was matched to a model by name. Check the matches: a match adds a new version, “New model” adds a model.</p>' +
    '<table class="bktab"><tr><th>File</th><th>Size</th><th>Goes to</th><th></th></tr>' + bkRows.map((r, i) => '<tr data-bk="' + i + '"><td>' + esc(r.f.name) + '</td><td>' + fmtSize(r.f.size) + '</td><td><select data-bkto aria-label="Model for ' + esc(r.f.name) + '"><option value="">New model</option>' + ms.map(d => '<option value="' + esc(d.id) + '"' + (d.id === r.to ? ' selected' : '') + '>' + esc(d.name || baseName(d)) + ' (new V' + ((tipOf(d)?.n || 0) + 1) + ')</option>').join('') + '</select></td><td><button class="ic" data-bkdrop title="Leave this file out">✕</button></td></tr>').join('') + '</table>' +
    '<input id="bknote" placeholder="Note for the new versions (optional)">' +
    '<p class="mute">' + matched + ' new version' + (matched === 1 ? '' : 's') + ', ' + (bkRows.length - matched) + ' new model' + (bkRows.length - matched === 1 ? '' : 's') + '.</p><div class="row trtools"><button class="pri" data-bkgo>Upload all</button><button data-bkx>Cancel</button></div></div>';
  document.body.appendChild(box);
}

async function bkGo() {
  const rows = bkRows, note = $('bknote')?.value.trim() || ''; bkRows = null; $('bkbox')?.remove();
  let ok = 0;
  for (const [i, r] of rows.entries()) {
    $('upmsg').textContent = 'File ' + (i + 1) + ' of ' + rows.length + ': ' + r.f.name;
    const d = r.to && docs.find(x => x.id === r.to);
    try { if (d) await addVersion(d, r.f, note); else await addFile(r.f, true); ok++; } catch (err) { toast('Upload failed: ' + r.f.name + ': ' + err.message); }
  }
  $('upmsg').textContent = ''; toast('Uploaded ' + ok + ' of ' + plural(rows.length, 'file')); renderList();
}

/* many files picked or dropped: confirm first; one file keeps the old path */
function bkFiles(list) {
  const fs = [...(list || [])].filter(f => IFC_RE.test(f.name));
  if (!fs.length) return false;
  if (fs.length === 1) addFile(fs[0]); else bkOpen(fs);
  return true;
}

function wire_library_manage() {
  $('file').multiple = true;
  $('list').addEventListener('change', e => {
    if (e.target.id === 'mssort') { msSort = e.target.value; store.set('msSort', msSort); e.target.blur(); renderList(); }
    if (e.target.id === 'msstf') { msStF = e.target.value; store.set('msStF', msStF); e.target.blur(); renderList(); }
  });
  $('list').addEventListener('keydown', e => { if (e.target.id === 'vnin' && e.key === 'Enter') e.target.closest('.vrow')?.querySelector('[data-vnsave]')?.click(); if (e.target.id === 'vnin' && e.key === 'Escape') { vnEdit = null; e.target.blur(); renderList(); } });
  $('list').addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-msrclr]')) { store.set('recentM', []); return renderList(); }
    const vr = t.closest('.vrow'), d = vr && docs.find(x => x.id === t.closest('.edit')?.dataset.for); if (!d) return;
    const n = +vr.dataset.n, vs = versionsOf(d), prevN = vs[vs.findIndex(v => v.n === n) - 1]?.n;
    if (t.closest('[data-vnedit]')) { e.stopPropagation(); vnEdit = d.id + ':' + n; renderList(); setTimeout(() => $('vnin')?.focus(), 0); }
    else if (t.closest('[data-vncancel]')) { e.stopPropagation(); vnEdit = null; document.activeElement?.blur(); renderList(); }
    else if (t.closest('[data-vnsave]')) { e.stopPropagation(); const note = $('vnin').value.trim(); vnEdit = null; document.activeElement?.blur(); try { await vnSaveNote(d, n, note); toast('Note saved'); } catch (err) { toast(err.message); } renderList(); }
    else if (t.closest('[data-vnsum]') && prevN) { e.stopPropagation(); vnSummarise(d, n, prevN); }
  }, true);
  document.addEventListener('change', e => { const tr = e.target.closest?.('#bkbox [data-bk]'); if (tr && e.target.matches('[data-bkto]')) { bkRows[+tr.dataset.bk].to = e.target.value; const nt = $('bknote')?.value; bkDraw(); if (nt) $('bknote').value = nt; } });
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest?.('#bkbox')) return;
    if (t.closest('[data-bkx]') || t.id === 'bkbox') { bkRows = null; $('bkbox').remove(); }
    else if (t.closest('[data-bkgo]')) bkGo();
    else if (t.closest('[data-bkdrop]')) { bkRows.splice(+t.closest('[data-bk]').dataset.bk, 1); const nt = $('bknote')?.value; if (!bkRows.length) { bkRows = null; $('bkbox').remove(); } else { bkDraw(); if (nt) $('bknote').value = nt; } }
  });
}
