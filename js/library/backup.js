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
      pop.appendChild(s);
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

async function xpRun(only, allVers, withFiles) {
  if (xpBusy) return; if (!downloads) return toast('Downloads are not available in this view.'); if (!db) return toast('Library storage is not reachable');
  const F = window.fflate; if (!F?.Zip) return toast('Zip library missing');
  xpBusy = true; $('xpgo').disabled = true;
  const say = (t, p) => { $('xpmsg').textContent = t; veil(t + '…', '', p); };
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
    $('xpmsg').textContent = 'Saved ' + root + '.zip (' + mb.toFixed(1) + ' MB)' + (skipped.length ? ', ' + skipped.length + ' file(s) skipped: see README.txt' : '') + '.';
  } catch (e) { $('xpmsg').textContent = e?.code === 'declined' ? 'Download cancelled.' : 'Backup failed: ' + (e.message || e.code || e); }
  finally { veilIdle(); xpBusy = false; $('xpgo').disabled = false; }
}
