'use strict';
/* library/trash.js: Trash for models and projects (like ACC Docs' deleted items).
   Delete moves an item to the Trash: its record gets deletedAt and its files stay. Restore brings it back.
   Delete forever removes the record and the model's files, with no undo. core/boot.js keeps trashed records out of
   docs and projDocs (trashSplit), so the rest of the app never sees them. */
let trashM = [], trashP = [], trashOpen = false;

/* called by core/boot.js on every models / projects snapshot */
function trashSplit(list, kind) {
  const t = list.filter(x => x.deletedAt), keep = list.filter(x => !x.deletedAt);
  if (kind === 'm') trashM = t; else trashP = t;
  return keep;
}

async function trashModel(d) {
  await db.doc('models/' + d.id).update({deletedAt: nowISO()}); auditLog(d.id, 'trash');
  views.filter(v => v.doc.id === d.id).forEach(unloadModel); afterSceneChange(false);
  if (location.hash.slice(1) === d.id) history.replaceState(null, '', location.pathname);
}

async function trashProject(name) { for (const x of projDocs.filter(p => p.name === name)) await db.doc('projects/' + x.id).update({deletedAt: nowISO()}); }

/* restoring a model whose project is in the Trash brings the project back too */
async function restoreModel(d) {
  await db.doc('models/' + d.id).update({deletedAt: null}); auditLog(d.id, 'restore');
  for (const p of trashP.filter(p => p.name === (d.project || UNSORTED))) await db.doc('projects/' + p.id).update({deletedAt: null});
}

async function restoreProject(p) { await db.doc('projects/' + p.id).update({deletedAt: null}); }

/* the record and every file only this model uses */
async function purgeModel(d) {
  await db.doc('models/' + d.id).delete(); auditLog(d.id, 'purge');
  const others = [...docs, ...trashM].filter(o => o.id !== d.id);
  if (assets) for (const v of versionsOf(d)) if (!others.some(o => versionsOf(o).some(x => x.assetId === v.assetId))) { await assets.delete(v.assetId).catch(() => {}); await mcDrop(v.assetId); }
}

const trashWhen = s => { const d = (Date.now() - Date.parse(s)) / 864e5; return d < 1 ? 'today' : Math.floor(d) === 1 ? 'yesterday' : Math.floor(d) + ' days ago'; };

/* Library home: a Trash row, open shows each item with Restore and Delete forever (editors only) */
function trashHtml() {
  const n = trashM.length + trashP.length; if (!n || !R3.me?.edit) return '';
  let h = '<div class="grp fold trashrow"><button class="fop" data-trash title="Deleted models and projects">' + SVG('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>') + '<span class="fn"><b>Trash</b><span>' + plural(n, 'item') + ' · restore or delete forever</span></span></button></div>';
  if (!trashOpen) return h;
  const row = (kind, x, name, sub) => '<div class="item trash" data-tk="' + kind + '" data-tid="' + esc(x.id) + '"><span class="op"><b>' + esc(name) + '</b><span>' + esc(sub) + '</span></span><button class="ic" data-trest title="Restore">Restore</button><button class="ic danger" data-tkill title="Delete forever, with its files. No undo.">Delete forever</button></div>';
  h += trashP.map(p => row('p', p, p.name, 'Project · deleted ' + trashWhen(p.deletedAt))).join('');
  h += trashM.map(d => row('m', d, d.name || 'Model', [d.project || UNSORTED, plural(versionsOf(d).length, 'version'), 'deleted ' + trashWhen(d.deletedAt)].join(' · '))).join('');
  return h + '<p class="mute">Items stay here until you delete them forever.</p>';
}

function wire_library_trash() {
  $('list').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.trash != null) { e.stopImmediatePropagation(); trashOpen = !trashOpen; return renderList(); }
    const row = b.closest('[data-tid]'); if (!row || (b.dataset.trest == null && b.dataset.tkill == null)) return;
    e.stopImmediatePropagation(); if (!ensureDb()) return;
    const k = row.dataset.tk, x = (k === 'm' ? trashM : trashP).find(y => y.id === row.dataset.tid); if (!x) return;
    try {
      if (b.dataset.trest != null) { k === 'm' ? await restoreModel(x) : await restoreProject(x); toast('Restored ' + (x.name || 'model')); }
      else {
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again: no undo'; return; }
        if (k === 'm') await purgeModel(x); else await db.doc('projects/' + x.id).delete();
        toast('Deleted forever');
      }
    } catch (err) { toast(err.message); }
  }, true);
}
