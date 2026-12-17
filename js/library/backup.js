'use strict';
/* library/backup.js: backup zip download */

function wire_library_backup() {
  /* ================= backup zip (⚙ Options in the side panel header) ================= */
  { const pop = document.querySelector('.side > header .hdpop');
    if (pop) {
      const s = document.createElement('div'); s.className = 'xpsec';
      s.innerHTML = '<b>Download a backup</b><select id="xpproj" aria-label="Project"><option value="">All projects</option></select>' +
        '<label class="chk"><input type="checkbox" id="xpall"> All versions (not only the latest)</label>' +
        '<label class="chk"><input type="checkbox" id="xpfiles" checked> PDF sheets and comment pictures</label>' +
        '<button id="xpgo">Download zip</button><p class="mute" id="xpmsg">IFC files, records (projects, models, comments, views, sets, sheets, tests) as JSON.</p>';
      s.insertAdjacentHTML('beforeend', '<div class="xprsec"><b>Restore from a backup</b><p class="mute">Adds back projects, models, versions, comments, viewpoints, sets, sheets and coordination models that are missing from the library. Nothing that is still here is changed. You see what will be added before anything is written.</p><label class="f" for="xprfile">Choose a backup zip…</label><input id="xprfile" type="file" accept=".zip" hidden><p class="mute" id="xprmsg"></p></div>');
      pop.appendChild(s);
      $('xprfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) xrPlan(f); };
      pop.closest('details').addEventListener('toggle', () => {
        const sel = $('xpproj'), cur = sel.value, names = xpProjects();
        sel.innerHTML = '<option value="">All projects (' + names.length + ')</option>' + names.map(n => '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
      });
      $('xpgo').onclick = () => xpRun($('xpproj').value, $('xpall').checked, $('xpfiles').checked);
      /* model cache in this browser (model/model-cache.js): size, on/off, clear */
      const c = document.createElement('div'); c.className = 'mcsec';
      c.innerHTML = '<strong>Model cache in this browser</strong><p class="mute">Models you opened before open without downloading or rebuilding. Only on this computer; the IFC in the library stays the original.</p>' +
        '<label class="chk"><input type="checkbox" id="mcon"> Keep opened models in the cache</label><div class="row"><span class="mute" id="mcstat">…</span><button id="mcclear">Clear cache</button></div>';
      s.appendChild(c);
      $('mcon').checked = mcOn(); $('mcon').onchange = async e => { if (!e.target.checked) await mcClear(); mcSetOn(e.target.checked); mcUI(); };
      $('mcclear').onclick = async () => { $('mcclear').disabled = true; await mcClear(); $('mcclear').disabled = false; mcUI(); toast('Model cache cleared'); };
      c.addEventListener('pointerenter', mcUI); mcUI();
    }
  }
}

/* the cache line in Settings › Backup */
async function mcUI() {
  const el = $('mcstat'); if (!el) return;
  if (!mcOn()) { el.textContent = 'Off'; return; }
  const st = await mcStats(); el.textContent = !st ? 'Not available in this browser' : st.n ? plural(st.n, 'model version') + ' · ' + fmtSize(st.bytes) : 'Empty';
}

/* every project folder the Library shows, including ones that hold only sheets or viewpoints */
function xpProjects() { return [...new Set([...libNames(), ...coordDocs.map(c => c.project || UNSORTED)])].filter(Boolean).sort((a, b) => a.localeCompare(b)); }

const xpIn = P => x => (x.project || UNSORTED) === P;

let xpBusy = false;
const xpMsg = t => { const m = $('xpmsg'); if (m) m.textContent = t; };
const xpBtn = on => { const b = $('xpgo'); if (b) b.disabled = on; };

async function xpRun(only, allVers, withFiles) {
  if (xpBusy) return; if (!downloads) return toast('Downloads are not available in this view.'); if (!db) return toast('Library storage is not reachable');
  const F = window.fflate; if (!F?.Zip) return toast('Zip library missing');
  xpBusy = true; xpBtn(true);
  const say = (t, p) => { xpMsg(t); veil(t + '…', '', p); };
  const stamp = today(), root = 'IFC-Library_' + (only ? fnSafe(only) + '_' : '') + stamp, chunks = [], used = new Set(), skipped = [];
  let fail = null, finished; const done = new Promise(r => finished = r);
  const zip = new F.Zip((err, data, final) => { if (err) { fail = err; return finished(); } chunks.push(data); if (final) finished(); });
  const uniq = p => { let q = p, i = 2; while (used.has(q.toLowerCase())) { const m = /^(.*?)(\.[^./]+)?$/.exec(p); q = m[1] + '_' + i++ + (m[2] || ''); } used.add(q.toLowerCase()); return q; };
  const add = (path, bytes, pack) => { const f = pack ? new F.ZipDeflate(uniq(path), {level: 6}) : new F.ZipPassThrough(uniq(path)); zip.add(f); f.push(bytes, true); };
  const json = (path, o) => add(path, F.strToU8(JSON.stringify(o, null, 1)), true);
  const raw = async id => { const r = await fetch('/_blob/' + id); if (!r.ok) throw new Error('HTTP ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
  const tick = () => new Promise(r => setTimeout(r, 0));
  try {
    const projects = only ? [only] : xpProjects(), jobs = [];
    for (const P of projects) {
      const dir = root + '/' + fnSafe(P);
      for (const d of docs.filter(x => (x.project || UNSORTED) === P)) { const vs = d.versions || []; for (const v of allVers ? vs : vs.slice(-1)) if (v?.assetId) jobs.push({kind: 'ifc', P, dir, d, v}); }
      if (withFiles) {
        for (const s of sheetDocs.filter(xpIn(P))) { const vs = s.versions || []; for (const v of allVers ? vs : vs.slice(-1)) if (v?.assetId) jobs.push({kind: 'pdf', dir, s, v}); }
        for (const c of allCmts.filter(xpIn(P))) for (const im of [...(c.images || []), ...(c.thread || []).flatMap(m => m.images || [])]) if (im?.assetId) jobs.push({kind: 'img', dir, c, im});
      }
    }
    let n = 0;
    for (const j of jobs) {
      n++; await tick();
      try {
        if (j.kind === 'ifc') {
          const nm = fnSafe(baseName(j.d)), had = bufCache.has(j.v.assetId);
          say('Adding ' + nm + ' V' + j.v.n + ' (' + n + ' of ' + jobs.length + ')', (n - 1) / jobs.length);
          const buf = await fetchAsset(j.v.assetId); if (!had) bufCache.delete(j.v.assetId);
          add(j.dir + '/models/' + nm + '/' + nm + '_V' + j.v.n + (j.v.rev ? '_' + fnSafe(j.v.rev) : '') + '.ifc', buf, true);
        } else if (j.kind === 'pdf') {
          say('Adding sheet ' + (j.s.number || j.s.name || '') + ' (' + n + ' of ' + jobs.length + ')', (n - 1) / jobs.length);
          add(j.dir + '/sheets/' + fnSafe([j.s.number, j.s.name].filter(Boolean).join(' ')) + '_V' + (j.v.n || 1) + '.pdf', await raw(j.v.assetId), false);
        } else {
          say('Adding comment pictures (' + n + ' of ' + jobs.length + ')', (n - 1) / jobs.length);
          add(j.dir + '/comment-pictures/' + fnSafe((j.c.n ? '#' + j.c.n + '_' : '') + (j.im.name || j.im.assetId)), await raw(j.im.assetId), false);
        }
      } catch (e) { skipped.push((j.kind === 'ifc' ? baseName(j.d) + ' V' + j.v.n : j.kind === 'pdf' ? 'sheet ' + (j.s.number || j.s.name) : 'picture ' + (j.im.name || '')) + ': ' + (e.message || e)); }
    }
    say('Adding records', 0.98); await tick();
    for (const P of projects) {
      const pick = l => l.filter(x => (x.project || UNSORTED) === P);
      json(root + '/' + fnSafe(P) + '/records.json', {project: projDocs.find(p => p.name === P) || {name: P}, models: pick(docs), comments: pick(allCmts), views: savedViews.filter(xpIn(P)), sets: sets.filter(xpIn(P)), sheets: sheetDocs.filter(xpIn(P)), coords: coordDocs.filter(xpIn(P))});
    }
    json(root + '/tests.json', tests); json(root + '/colour-profiles.json', lookDocs);
    add(root + '/README.txt', F.strToU8('IFC Library backup, ' + stamp + '\n\n' + (only ? 'Project: ' + only : 'All projects') + (allVers ? ', all versions' : ', latest versions') + '.\n' +
      'Each project folder: models/<model>/<model>_V<n>.ifc, ' + (withFiles ? 'sheets/*.pdf, comment-pictures/*, ' : '') + 'records.json (project, models with all versions, comments, views, sets, sheets, coordination models).\n' +
      'tests.json: the test checklist. colour-profiles.json: colour profiles.\n' + (skipped.length ? '\nNot included (could not be read):\n- ' + skipped.join('\n- ') + '\n' : '')), true);
    zip.end(); await done; if (fail) throw fail;
    say('Saving the zip', 1);
    await downloads.save({filename: root + '.zip', data: new Blob(chunks, {type: 'application/zip'})});
    const mb = chunks.reduce((a, c) => a + c.length, 0) / 1048576;
    store.set('xpLast', nowISO()); renderList();
    xpMsg('Saved ' + root + '.zip (' + mb.toFixed(1) + ' MB)' + (skipped.length ? ', ' + skipped.length + ' file(s) skipped: see README.txt' : '') + '.'); toast('Backup saved');
  } catch (e) { const t = e?.code === 'declined' ? 'Download cancelled.' : 'Backup failed: ' + (e.message || e.code || e); xpMsg(t); toast(t); }
  finally { veilIdle(); xpBusy = false; xpBtn(false); }
}

/* ---------- backup reminder (Library home) ----------
   Editors see a line when there are models and the last backup made on this device ('xpLast') is older than 14 days.
   "Later" snoozes it for 7 days ('xpSnooze'). */
const XP_DAYS = 14;
function xpRemindHtml() {
  if (R3.me?.edit === false || !docs.length) return '';
  const last = store.get('xpLast', ''), snooze = store.get('xpSnooze', ''), now = Date.now();
  if (snooze && now < Date.parse(snooze)) return '';
  const days = last ? Math.floor((now - Date.parse(last)) / 864e5) : null;
  if (days != null && days < XP_DAYS) return '';
  return '<div class="xpremind"><span>' + (days == null ? 'No backup made from this device yet.' : 'Last backup ' + days + ' days ago.') + '</span><button data-xpnow title="Download a zip of every project: latest IFC versions, sheets, pictures and records">Back up now</button><button class="ic" data-xplater title="Remind me in 7 days">Later</button></div>';
}

/* ---------- restore from a backup zip ----------
   Reads every records.json in the zip and plans what is missing here: projects (by name), models (by id; trashed ones count
   as present), their versions (file in the zip, else the original upload if it is still stored), comments, viewpoints, sets,
   sheets and coordination models (by id). Nothing present is overwritten. A confirm box lists it all; Restore writes it. */
let xrJob = null;

async function xrReachable(assetId) {
  if (!assetId) return false;
  const ac = new AbortController();
  try { const r = await fetch('/_blob/' + assetId, {signal: ac.signal}); ac.abort(); return r.ok; } catch { return false; }
}

async function xrPlan(file) {
  const F = window.fflate; if (!F?.unzipSync) return toast('Zip library missing'); if (!db) return toast('Library storage is not reachable');
  if (R3.me?.edit === false) return toast('Restoring needs edit access');
  const say = t => { const m = $('xprmsg'); if (m) m.textContent = t; };
  try {
    say('Reading ' + file.name + '…');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const recs = F.unzipSync(bytes, {filter: f => /(^|\/)records\.json$/.test(f.name)});
    const names = Object.keys(recs); if (!names.length) throw new Error('No records.json in this zip: is it an IFC Library backup?');
    const has = {m: new Set([...docs, ...trashM].map(x => x.id)), p: new Set([...projDocs, ...trashP].map(x => x.name)), c: new Set(allCmts.map(x => x.id)),
      v: new Set(savedViews.map(x => x.id)), s: new Set(sets.map(x => x.id)), sh: new Set(sheetDocs.map(x => x.id)), co: new Set(coordDocs.map(x => x.id))};
    const plan = {file: file.name, bytes, projects: [], models: [], other: [], lost: []};
    for (const nm of names) {
      const r = JSON.parse(F.strFromU8(recs[nm])), dir = nm.replace(/records\.json$/, ''), P = r.project?.name || UNSORTED;
      if (P !== UNSORTED && !has.p.has(P)) { const {id, ...rest} = r.project || {}; plan.projects.push({...rest, name: P, deletedAt: null}); has.p.add(P); }
      for (const d of r.models || []) {
        if (!d.id || has.m.has(d.id)) continue;
        say('Checking ' + (d.name || d.id) + '…');
        const nmS = fnSafe(baseName(d)), vs = [];
        for (const v of d.versions || []) {
          const path = dir + 'models/' + nmS + '/' + nmS + '_V' + v.n + (v.rev ? '_' + fnSafe(v.rev) : '') + '.ifc';
          if (await xrReachable(v.assetId)) vs.push({v, how: 'stored'});
          else if (bytesHas(bytes, path)) vs.push({v, how: 'zip', path});
          else plan.lost.push((d.name || d.id) + ' V' + v.n);
        }
        if (vs.length) plan.models.push({d, vs}); else plan.lost.push((d.name || d.id) + ': no file to restore');
      }
      for (const [k, coll, list] of [['c', 'comments', r.comments], ['v', 'views', r.views], ['s', 'sets', r.sets], ['co', 'coords', r.coords]])
        for (const x of list || []) if (x.id && !has[k].has(x.id)) plan.other.push({coll, x});
      for (const s of r.sheets || []) {
        if (!s.id || has.sh.has(s.id)) continue;
        const vs = [];
        for (const v of s.versions || []) {
          const path = dir + 'sheets/' + fnSafe([s.number, s.name].filter(Boolean).join(' ')) + '_V' + (v.n || 1) + '.pdf';
          if (await xrReachable(v.assetId)) vs.push({v, how: 'stored'}); else if (bytesHas(bytes, path)) vs.push({v, how: 'zip', path}); else plan.lost.push('sheet ' + (s.number || s.name) + ' V' + (v.n || 1));
        }
        if (vs.length) plan.other.push({coll: 'sheets', x: s, vs});
      }
    }
    say(''); xrJob = plan; xrDraw();
  } catch (e) { say('Could not read the backup: ' + (e.message || e)); }
}

/* is a file with this path in the zip? (lists names once, decompresses nothing) */
const bytesHas = (bytes, path) => xrNames(bytes).has(path);
const xrNameCache = new WeakMap();
function xrNames(bytes) {
  let s = xrNameCache.get(bytes); if (s) return s; s = new Set();
  window.fflate.unzipSync(bytes, {filter: f => { s.add(f.name); return false; }});
  xrNameCache.set(bytes, s); return s;
}

function xrDraw() {
  $('xrbox')?.remove(); const j = xrJob; if (!j) return;
  const n = j.projects.length + j.models.length + j.other.length, cnt = c => j.other.filter(o => o.coll === c).length;
  const fromZip = j.models.reduce((t, m) => t + m.vs.filter(v => v.how === 'zip').length, 0);
  const lines = [[j.projects.length, 'project'], [j.models.length, 'model'], [cnt('comments'), 'comment'], [cnt('views'), 'viewpoint'], [cnt('sets'), 'set'], [cnt('sheets'), 'sheet'], [cnt('coords'), 'coordination model']].filter(([k]) => k).map(([k, w]) => '<li>' + plural(k, w) + '</li>').join('');
  const box = document.createElement('div'); box.id = 'xrbox'; box.className = 'trsheet';
  box.innerHTML = '<div class="trpage bkpage"><h2>Restore from ' + esc(j.file) + '</h2>' + (n ? '<p>These are missing from the library and will be added back:</p><ul>' + lines + '</ul>' +
    (j.models.length ? '<p class="mute">' + j.models.map(m => esc(m.d.name || m.d.id) + ' (' + m.vs.map(v => 'V' + v.v.n).join(', ') + ')').join(' · ') + '</p>' : '') +
    (fromZip ? '<p class="mute">' + plural(fromZip, 'IFC file') + ' will be uploaded again from the zip.</p>' : '') : '<p>Everything in this backup is already in the library. Nothing to restore.</p>') +
    (j.lost.length ? '<p class="mute">Can\'t be restored (no file in the zip and the original upload is gone): ' + esc(j.lost.join('; ')) + '</p>' : '') +
    '<p class="mute"><b>Nothing that is in the library now is changed or replaced.</b></p><div class="row trtools">' + (n ? '<button class="pri" data-xrgo>Restore ' + plural(n, 'item') + '</button>' : '') + '<button data-xrx>' + (n ? 'Cancel' : 'Close') + '</button></div></div>';
  document.body.appendChild(box);
}

async function xrGo() {
  const j = xrJob; xrJob = null; $('xrbox')?.remove(); if (!j) return;
  const F = window.fflate, need = new Set([...j.models.flatMap(m => m.vs), ...j.other.flatMap(o => o.vs || [])].filter(v => v.how === 'zip').map(v => v.path));
  const files = need.size ? F.unzipSync(j.bytes, {filter: f => need.has(f.name)}) : {};
  let done = 0; const fails = [];
  try {
    for (const p of j.projects) { await db.doc('projects/' + uid('p-')).set({...p, createdAt: p.createdAt || nowISO()}); done++; }
    for (const [i, m] of j.models.entries()) {
      veil('Restoring ' + (m.d.name || '') + '…', (i + 1) + ' of ' + j.models.length, i / Math.max(1, j.models.length));
      try {
        const versions = [];
        for (const {v, how, path} of m.vs) {
          if (how === 'stored') { versions.push(v); continue; }
          const up = await uploadIfc(new File([files[path]], path.split('/').pop()));
          versions.push({...v, assetId: up.assetId, storedBytes: up.storedBytes, enc: up.enc, restoredAt: nowISO()});
        }
        const {id, ...rest} = m.d; await db.doc('models/' + id).set({...rest, versions, deletedAt: null}); auditLog(id, 'restore', {note: 'from backup ' + j.file}); done++;
      } catch (e) { fails.push((m.d.name || m.d.id) + ': ' + (e.message || e)); }
    }
    for (const o of j.other) {
      try {
        let x = o.x;
        if (o.vs) { const versions = []; for (const {v, how, path} of o.vs) { if (how === 'stored') versions.push(v); else { const a = await assets.upload(new Blob([files[path]], {type: 'application/pdf'})); versions.push({...v, assetId: a.id}); } } x = {...x, versions}; }
        const {id, ...rest} = x; await db.doc(o.coll + '/' + id).set(rest); done++;
      } catch (e) { fails.push(o.coll + ' ' + (o.x.name || o.x.id) + ': ' + (e.message || e)); }
    }
  } finally { veilIdle(); }
  toast('Restored ' + plural(done, 'item') + (fails.length ? ', ' + fails.length + ' failed' : ''));
  const m = $('xprmsg'); if (m) m.textContent = fails.length ? 'Not restored: ' + fails.join('; ') : 'Restored ' + plural(done, 'item') + ' from ' + j.file + '.';
  renderList();
}

function wire_library_restore() {
  $('list').addEventListener('click', e => {
    if (e.target.closest('[data-xpnow]')) xpRun('', false, true);
    else if (e.target.closest('[data-xplater]')) { store.set('xpSnooze', new Date(Date.now() + 7 * 864e5).toISOString()); renderList(); }
  });
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest?.('#xrbox')) return;
    if (t.closest('[data-xrx]') || t.id === 'xrbox') { xrJob = null; $('xrbox').remove(); }
    else if (t.closest('[data-xrgo]')) xrGo();
  });
}
