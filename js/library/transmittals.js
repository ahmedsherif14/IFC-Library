'use strict';
/* library/transmittals.js: transmittals, a numbered record of which files and versions were sent to whom.
   db `transmittals/<id>` = {no:'TR-001', n, project, title, purpose, to:[{name, company}], note, items:[{kind:'model'|'sheet', id, name,
   n, fileName, sizeBytes, rev?, number?}], createdAt, by, acks:{<name>: at}}. There is no email: recipients open the project's
   Transmittals list (or "For me" by the name they give) and can acknowledge receipt. The library storage can't limit records per
   person, so everyone with access to the library can see every transmittal. */
let trDocs = [], trSub = null, tmForm = null, tmOpen = null, tmMine = false;

const TR_PURPOSE = ['For information', 'For review', 'For approval', 'For construction', 'As built'];

function trEnsure() {
  if (trSub || !db) return;
  trSub = db.collection('transmittals').onSnapshot(s => { trDocs = s.docs.map(x => ({id: x.id, ...x.data()})).sort((a, b) => (b.n || 0) - (a.n || 0)); renderList(); if (tmOpen) trSheetShow(tmOpen); }, () => {});
}

const trNo = n => 'TR-' + String(n).padStart(3, '0');

const trMeName = () => store.get('trMe', '');

const trForMe = t => { const me = trMeName().trim().toLowerCase(); return !!me && (t.to || []).some(r => (r.name || '').trim().toLowerCase() === me || (r.company || '').trim().toLowerCase() === me); };

/* the project view section: list + New transmittal */
function trHtml(p) {
  trEnsure();
  const all = trDocs.filter(t => (t.project || UNSORTED) === p), list = tmMine ? all.filter(trForMe) : all, can = R3.me?.edit !== false;
  let h = '<h3 class="fh">Transmittals <em>' + all.length + '</em>' + (can ? '<button class="ic conew" data-trnew title="Send models and sheets with a numbered record">＋ Transmittal</button>' : '') + '</h3>';
  if (tmForm) h += trFormHtml(p);
  if (all.length) h += '<div class="libfilt"><button data-trmine aria-pressed="' + tmMine + '"' + (tmMine ? ' class="on"' : '') + ' title="Only transmittals addressed to the name you give below">For me</button><input id="trme" placeholder="Your name or company" value="' + esc(trMeName()) + '" aria-label="Your name or company"></div>';
  h += list.map(t => { const acked = Object.keys(t.acks || {}).length, mine = trForMe(t);
    return '<div class="item trrow' + (mine ? ' mine' : '') + '" data-trid="' + esc(t.id) + '"><button class="op" data-tropen><b>' + esc(t.no) + ' · ' + esc(t.title || t.purpose || 'Transmittal') + '</b><span>' + esc([fmtDate(t.createdAt), 'to ' + (t.to || []).map(r => r.name || r.company).join(', '), plural((t.items || []).length, 'file'), t.purpose, acked ? acked + ' received' : ''].filter(Boolean).join(' · ')) + '</span></button></div>'; }).join('')
    || (all.length ? '<p class="mute">None addressed to “' + esc(trMeName()) + '”.</p>' : '<p class="mute">No transmittals yet. ＋ Transmittal records which versions you sent to whom, as TR-001, TR-002…</p>');
  return h;
}

function trFormHtml(p) {
  const ms = docs.filter(d => (d.project || UNSORTED) === p), ss = sheetDocs.filter(s => (s.project || UNSORTED) === p), f = tmForm;
  return '<div class="edit trform"><label for="trtitle">Title</label><input id="trtitle" value="' + esc(f.title || '') + '" placeholder="For example: Facade package for tender">' +
    '<label for="trpur">Purpose</label><select id="trpur">' + TR_PURPOSE.map(x => '<option' + (x === f.purpose ? ' selected' : '') + '>' + x + '</option>').join('') + '</select>' +
    '<label for="trto">To (one per line: Name, Company)</label><textarea id="trto" rows="3" placeholder="Sara Ali, Studio Arch">' + esc(f.to || '') + '</textarea>' +
    '<label>Models</label><div class="comods">' + (ms.map(d => { const vs = versionsOf(d), sel = f.items[d.id]; return '<div class="trpick"><label class="chk"><input type="checkbox" data-trm="' + esc(d.id) + '"' + (sel ? ' checked' : '') + '> ' + esc(d.name || 'Model') + ' ' + mStatusPill(d) + '</label><select data-trv="' + esc(d.id) + '" aria-label="Version">' + vs.slice().reverse().map(v => '<option value="' + v.n + '"' + ((sel?.n ?? vs[vs.length - 1].n) === v.n ? ' selected' : '') + '>V' + v.n + '</option>').join('') + '</select></div>'; }).join('') || '<span class="mute">No models in this project.</span>') + '</div>' +
    (ss.length ? '<label>Sheets</label><div class="comods">' + ss.map(s => '<label class="chk"><input type="checkbox" data-trs="' + esc(s.id) + '"' + (f.items['s:' + s.id] ? ' checked' : '') + '> ' + esc([s.number, s.name].filter(Boolean).join(' ')) + ' <span class="mute">V' + (versionsOf(s).slice(-1)[0]?.n || 1) + '</span></label>').join('') + '</div>' : '') +
    '<label for="trnote">Note</label><textarea id="trnote" rows="2">' + esc(f.note || '') + '</textarea>' +
    '<label for="trby">Your name</label><input id="trby" value="' + esc(trMeName()) + '" placeholder="Shown as the sender">' +
    '<div class="row"><button class="on" data-trsave>Create transmittal</button><button data-trcancel>Cancel</button></div><span class="mute">Saves a numbered record with the exact versions. Recipients open it from this list; there is no email.</span></div>';
}

function trReadForm() {
  const f = tmForm; f.title = $('trtitle').value; f.purpose = $('trpur').value; f.to = $('trto').value; f.note = $('trnote').value;
  const by = $('trby').value.trim(); if (by !== trMeName()) store.set('trMe', by);
}

async function trCreate(p) {
  trReadForm(); const f = tmForm;
  const to = f.to.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [name, ...c] = l.split(','); return {name: name.trim(), company: c.join(',').trim()}; });
  if (!to.length) return toast('Add at least one recipient');
  const items = [];
  for (const [k, v] of Object.entries(f.items)) {
    if (k.startsWith('s:')) { const s = sheetDocs.find(x => x.id === k.slice(2)); const sv = versionsOf(s || {}).slice(-1)[0]; if (s) items.push({kind: 'sheet', id: s.id, name: s.name || '', number: s.number || '', n: sv?.n || 1, assetId: sv?.assetId || null}); }
    else { const d = docs.find(x => x.id === k), ver = d && verOf(d, v.n); if (ver) items.push({kind: 'model', id: d.id, name: d.name || '', n: ver.n, fileName: ver.fileName, sizeBytes: ver.sizeBytes || 0, rev: ver.rev || null, assetId: ver.assetId, status: mStatus(d)}); }
  }
  if (!items.length) return toast('Pick at least one model or sheet');
  const n = Math.max(0, ...trDocs.map(t => t.n || 0)) + 1, id = uid('tr-'), no = trNo(n);
  const rec = {no, n, project: p, title: f.title.trim(), purpose: f.purpose, to, note: f.note.trim(), items, createdAt: nowISO(), by: auditWho(), acks: {}};
  await db.doc('transmittals/' + id).set(rec);
  for (const it of items) if (it.kind === 'model') auditLog(it.id, 'transmittal', {n: it.n, note: no + ' to ' + to.map(r => r.name || r.company).join(', ')});
  tmForm = null; tmOpen = id; toast(no + ' created'); renderList(); trSheetShow(id);
}

/* the transmittal sheet: an overlay that prints on its own (Print or Save as PDF), with Download files and Acknowledge */
function trSheetShow(id) {
  const t = trDocs.find(x => x.id === id); let box = $('trsheet');
  tmOpen = id;   // a new record shows once its snapshot arrives
  if (!t) { box?.remove(); return; }
  if (!box) { box = document.createElement('div'); box.id = 'trsheet'; box.className = 'trsheet'; document.body.appendChild(box); }
  const me = trMeName().trim(), acked = Object.entries(t.acks || {});
  box.innerHTML = '<div class="trpage" role="dialog" aria-label="Transmittal ' + esc(t.no) + '"><div class="trtools"><button data-trprint>Print or save as PDF</button><button data-trzip>Download files</button>' + (me && trForMe(t) && !(t.acks || {})[me] ? '<button class="on" data-track>Acknowledge receipt</button>' : '') + '<button data-trclose aria-label="Close">✕</button></div>' +
    '<h1>Transmittal ' + esc(t.no) + '</h1><table class="kv trhead"><tr><th>Project</th><td>' + esc(t.project) + '</td><th>Date</th><td>' + esc(fmtDate(t.createdAt)) + '</td></tr><tr><th>Title</th><td>' + esc(t.title || '') + '</td><th>Purpose</th><td>' + esc(t.purpose || '') + '</td></tr><tr><th>From</th><td>' + esc(t.by || '') + '</td><th>To</th><td>' + (t.to || []).map(r => esc(r.name) + (r.company ? ' (' + esc(r.company) + ')' : '')).join('<br>') + '</td></tr></table>' +
    '<table class="kv tritems"><tr><th>#</th><th>Type</th><th>Name</th><th>Version</th><th>File</th><th>Size</th><th>Status</th></tr>' + (t.items || []).map((it, i) => '<tr><td>' + (i + 1) + '</td><td>' + (it.kind === 'sheet' ? 'Sheet' : 'Model') + '</td><td>' + esc(it.kind === 'sheet' ? [it.number, it.name].filter(Boolean).join(' ') : it.name) + '</td><td>V' + it.n + (it.rev ? ' (' + esc(it.rev) + ')' : '') + '</td><td>' + esc(it.fileName || '') + '</td><td>' + esc(fmtSize(it.sizeBytes) || '') + '</td><td>' + esc(it.status ? mStatusLabel(it.status) : '') + '</td></tr>').join('') + '</table>' +
    (t.note ? '<p><b>Note:</b> ' + esc(t.note) + '</p>' : '') +
    '<p class="mute">Received: ' + (acked.length ? acked.map(([n, at]) => esc(n) + ' ' + esc(fmtDate(at))).join(', ') : 'not yet acknowledged') + '</p></div>';
}

/* the exact versions in one zip, with the sheet as transmittal.html */
async function trZip(t) {
  if (!downloads) return toast('Downloads are not available in this view.');
  const F = window.fflate, files = {}, used = new Set(), name = p => { let q = p, i = 2; while (used.has(q)) q = p.replace(/(\.[^.]+)?$/, '_' + i++ + '$1'); used.add(q); return q; };
  try {
    toast('Preparing ' + t.no + '…');
    for (const it of t.items || []) {
      if (!it.assetId) continue;
      if (it.kind === 'model') { files[name(fnSafe(it.name || 'model') + '_V' + it.n + '.ifc')] = await fetchAsset(it.assetId); auditLog(it.id, 'download', {n: it.n, note: 'with ' + t.no}); }
      else { const r = await fetch('/_blob/' + it.assetId); if (r.ok) files[name(fnSafe([it.number, it.name].filter(Boolean).join(' ') || 'sheet') + '_V' + it.n + '.pdf')] = new Uint8Array(await r.arrayBuffer()); }
    }
    files['transmittal.html'] = F.strToU8('<!doctype html><meta charset="utf-8"><title>' + esc(t.no) + '</title><style>body{font:14px system-ui;margin:24px}table{border-collapse:collapse;margin:10px 0}th,td{border:1px solid #ccc;padding:4px 8px;text-align:left}</style>' + $('trsheet').querySelector('.trpage').innerHTML.replace(/<div class="trtools">[\s\S]*?<\/div>/, ''));
    await downloads.save({filename: t.no + '_' + fnSafe(t.project) + '.zip', data: F.zipSync(files, {level: 6})});
  } catch (e) { if (e?.code !== 'declined') toast('Download failed: ' + (e.message || e.code)); }
}

function wire_library_transmittals() {
  $('list').addEventListener('click', async e => {
    const b = e.target.closest('[data-trnew],[data-trcancel],[data-trsave],[data-tropen],[data-trmine]'); if (!b) return;
    e.stopImmediatePropagation(); if ($('list').contains(document.activeElement)) document.activeElement.blur();   // the list doesn't redraw under a focused field
    if (b.dataset.trnew != null) { tmForm = tmForm ? null : {purpose: TR_PURPOSE[0], items: {}}; return renderList(); }
    if (b.dataset.trcancel != null) { tmForm = null; return renderList(); }
    if (b.dataset.trmine != null) { tmMine = !tmMine; return renderList(); }
    if (b.dataset.tropen != null) return trSheetShow(b.closest('[data-trid]').dataset.trid);
    if (b.dataset.trsave != null && ensureDb()) { b.disabled = true; try { await trCreate(libProj); } catch (err) { toast('Could not create: ' + err.message); } b.disabled = false; }
  }, true);
  $('list').addEventListener('change', e => {
    const t = e.target; if (!tmForm) return;
    if (t.dataset.trm) { if (t.checked) tmForm.items[t.dataset.trm] = {n: +document.querySelector('[data-trv="' + CSS.escape(t.dataset.trm) + '"]').value}; else delete tmForm.items[t.dataset.trm]; }
    else if (t.dataset.trv) { if (tmForm.items[t.dataset.trv]) tmForm.items[t.dataset.trv].n = +t.value; }
    else if (t.dataset.trs) { if (t.checked) tmForm.items['s:' + t.dataset.trs] = {}; else delete tmForm.items['s:' + t.dataset.trs]; }
    else if (/^tr(title|pur|to|note|by)$/.test(t.id)) trReadForm();
  });
  $('list').addEventListener('input', e => { if (e.target.id === 'trme') store.set('trMe', e.target.value.trim()); });
  $('list').addEventListener('change', e => { if (e.target.id === 'trme' && tmMine) setTimeout(renderList, 0); });
  document.addEventListener('click', async e => {
    const b = e.target.closest('#trsheet button'); if (!b) return; const t = trDocs.find(x => x.id === tmOpen); if (!t) return;
    if (b.dataset.trclose != null) { $('trsheet')?.remove(); tmOpen = null; }
    else if (b.dataset.trprint != null) { document.body.classList.add('trprinting'); window.print(); setTimeout(() => document.body.classList.remove('trprinting'), 500); }
    else if (b.dataset.trzip != null) trZip(t);
    else if (b.dataset.track != null && ensureDb()) { try { await db.doc('transmittals/' + t.id).update({['acks']: {...(t.acks || {}), [trMeName().trim()]: nowISO()}}); toast('Receipt acknowledged'); } catch (err) { toast(err.message); } }
  });
}
