'use strict';
/* sheets/bulk.js: pick several sheets (Ctrl/⌘+click, Shift+click for a range, or right-click › Select) and act on them at once:
   set the revision label of their current version, move them to a folder, show them over the model, or delete them (undo brings them back). */
let shPick, shPickLast, shBulkPop;

function wire_sheets_bulk() {
  shPick = new Set(); shPickLast = null;
  $('p-sheets').addEventListener('click', e => {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey)) return;
    const op = e.target.closest('.shrow[data-sh] [data-sa="open"]'); if (!op) return;
    e.preventDefault(); e.stopPropagation();
    const id = op.closest('.shrow').dataset.sh;
    if (e.shiftKey && shPickLast) { const ids = [...$('p-sheets').querySelectorAll('.shrow[data-sh]')].map(r => r.dataset.sh), a = ids.indexOf(shPickLast), b = ids.indexOf(id);
      if (a >= 0 && b >= 0) for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) shPick.add(x); }
    else shPick.has(id) ? shPick.delete(id) : shPick.add(id);
    shPickLast = id; shBulkUI($('p-sheets'));
  }, true);
  $('p-sheets').addEventListener('click', e => {
    const b = e.target.closest('[data-sbk]'); if (!b) return; e.stopPropagation();
    const a = b.dataset.sbk, list = shPicked();
    if (a === 'clr') { shPick.clear(); return shBulkUI($('p-sheets')); }
    if (a === 'all') { $('p-sheets').querySelectorAll('.shrow[data-sh]').forEach(r => shPick.add(r.dataset.sh)); return shBulkUI($('p-sheets')); }
    if (!list.length) return;
    if (a === 'rev') return shBulkRev(list, b);
    if (a === 'fold') return shBulkFold(list, b);
    if (a === 'show') return shBulkShow(list);
    if (a === 'del') return shBulkDel(list, b);
  });
}

const shPicked = () => [...shPick].map(id => sheetDocs.find(s => s.id === id)).filter(Boolean);

/* marks picked rows and shows the bar with the actions while any sheet is picked */
function shBulkUI(p) {
  if (!p || !shPick) return;
  for (const id of [...shPick]) if (!sheetDocs.some(s => s.id === id)) shPick.delete(id);
  p.querySelectorAll('.shrow[data-sh]').forEach(r => { r.classList.toggle('shpicked', shPick.has(r.dataset.sh)); const op = r.querySelector('[data-sa="open"]'); if (op && !op.dataset.bt) { op.dataset.bt = 1; op.title = (op.title ? op.title + '\n' : '') + 'Ctrl+click to pick several sheets, Shift+click for a range'; } });
  p.querySelector('.shbulk')?.remove();
  if (!shPick.size) return;
  const n = shPick.size, bar = document.createElement('div'); bar.className = 'shbulk';
  bar.innerHTML = '<b>' + n + ' sheet' + (n === 1 ? '' : 's') + ' picked</b>' +
    '<button data-sbk="rev" title="Set the revision label of each picked sheet\'s current version">Revision…</button>' +
    '<button data-sbk="fold" title="Move the picked sheets to a folder">Folder…</button>' +
    '<button data-sbk="show" title="Show the picked (aligned) sheets over the model">Show</button>' +
    '<button data-sbk="del" class="danger" title="Delete the picked sheets (Ctrl+Z brings them back)">Delete…</button>' +
    '<button data-sbk="all" title="Pick every sheet in the list">All</button><button data-sbk="clr" class="ic" title="Clear the picks" aria-label="Clear the picks">✕</button>';
  (p.querySelector('.shbar') || p.firstChild)?.after(bar);
}

function shBulkMenu(at, html) {
  shBulkPop ||= popNew('mkpop shbulkpop');
  shBulkPop.innerHTML = html; popUnder(shBulkPop, at);
  shBulkPop.onkeydown = e => e.stopPropagation();
  return shBulkPop;
}

function shBulkRev(list, at) {
  const cur = [...new Set(list.map(s => tipOf(s)?.rev || ''))], m = shBulkMenu(at, '<div class="pophd"><b>Revision of ' + list.length + ' sheet' + (list.length === 1 ? '' : 's') + '</b><span class="mute">Label of each sheet\'s newest version, e.g. C02</span></div><input data-sbr value="' + esc(cur.length === 1 ? cur[0] : '') + '" maxlength="20" aria-label="Revision label" style="width:100%"><button data-sbok>Set revision</button>');
  const i = m.querySelector('[data-sbr]'); i.focus(); i.select();
  const go = () => { const v = i.value.trim().slice(0, 20); popClose(m);
    const before = list.map(s => [s, versionsOf(s).map(x => ({...x}))]);
    const apply = rev => { for (const [s, vs] of before) { const nv = vs.map((x, k) => k === vs.length - 1 ? {...x, rev:rev(x) || null} : x); s.versions = nv; saveSheet(s, {versions:nv}, true); } renderSheets(); };
    apply(() => v); pushUndo?.('Set sheet revision', () => apply(x => x.rev), () => apply(() => v));
    toast((v ? 'Revision ' + v : 'Revision label cleared') + ' on ' + list.length + ' sheet' + (list.length === 1 ? '' : 's')); };
  i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(); if (e.key === 'Escape') popClose(m); };
  m.querySelector('[data-sbok]').onclick = go;
}

function shBulkFold(list, at) {
  const fs = shFoldersHere(), m = shBulkMenu(at, '<div class="pophd"><b>Move ' + list.length + ' sheet' + (list.length === 1 ? '' : 's') + ' to</b></div>' +
    fs.map(f => '<button data-sbf="' + esc(f) + '">' + SVG(SHI.fold) + ' ' + esc(f) + '</button>').join('') + '<button data-sbf="">Out of folders</button><hr><input data-sbn placeholder="＋ New folder, then Enter" maxlength="60" aria-label="New folder name" style="width:100%">');
  const move = fd => { popClose(m); const before = list.map(s => [s, s.folder || '']);
    const apply = f => { for (const [s, was] of before) { const v = f(was); if ((s.folder || '') !== v) { s.folder = v; saveSheet(s, {folder:v}, true); } } shSetEmpty(shFoldersAll()); renderSheets(); };
    if (fd) { shClosed.delete(fd); if (shOpt.group !== 'folder') { shOpt.group = 'folder'; store.set('shOpt', shOpt); } }
    apply(() => fd); pushUndo?.('Move sheets to folder', () => apply(w => w), () => apply(() => fd));
    toast(fd ? list.length + ' sheet' + (list.length === 1 ? '' : 's') + ' moved to “' + fd + '”' : list.length + ' sheet' + (list.length === 1 ? '' : 's') + ' taken out of folders'); };
  m.onclick = e => { const b = e.target.closest('[data-sbf]'); if (b) move(b.dataset.sbf); };
  const i = m.querySelector('[data-sbn]'); i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { const v = i.value.trim().replace(/\s+/g, ' ').slice(0, 60); if (v) move(v); } if (e.key === 'Escape') popClose(m); };
}

function shBulkShow(list) {
  const ok = list.filter(s => s.align); if (!ok.length) return toast('None of the picked sheets is aligned yet');
  const all = ok.every(s => sheetsOn.has(s.id)); for (const s of ok) all ? sheetsOn.delete(s.id) : sheetsOn.add(s.id);
  saveSheetsOn(); sheets3D(); renderSheets();
  toast((all ? 'Hid ' : 'Showing ') + ok.length + ' sheet' + (ok.length === 1 ? '' : 's') + (all ? '' : ' over the model') + (ok.length < list.length ? ' (' + (list.length - ok.length) + ' not aligned)' : ''));
}

function shBulkDel(list, at) {
  const m = shBulkMenu(at, '<div class="pophd"><b>Delete ' + list.length + ' sheet' + (list.length === 1 ? '' : 's') + '?</b><span class="mute">' + esc(list.slice(0, 6).map(sheetLabel).join(', ') + (list.length > 6 ? ' +' + (list.length - 6) : '')) + '. Ctrl+Z brings them back.</span></div><button data-sbd class="danger">Delete ' + list.length + ' sheet' + (list.length === 1 ? '' : 's') + '</button>');
  m.querySelector('[data-sbd]').onclick = async () => {
    popClose(m); if (!ensureDb()) return;
    const saved = list.map(s => { const {id, ...data} = s; return [id, JSON.parse(JSON.stringify(data))]; });
    const del = () => Promise.all(saved.map(([id]) => { sheetsOn.delete(id); shPick.delete(id); return db.doc('sheets/' + id).delete(); })).then(() => saveSheetsOn());
    try { await del(); } catch (err) { return toast('Could not delete: ' + err.message); }
    if (sheetOpen && saved.some(([id]) => id === sheetOpen)) sheetOpen = null;
    pushUndo?.('Delete sheets', () => Promise.all(saved.map(([id, d]) => db.doc('sheets/' + id).set(d))).catch(err => toast('Could not restore: ' + err.message)), () => del().catch(() => {}));
    toast(saved.length + ' sheet' + (saved.length === 1 ? '' : 's') + ' deleted. Ctrl+Z brings them back.');
    renderSheets();
  };
}
