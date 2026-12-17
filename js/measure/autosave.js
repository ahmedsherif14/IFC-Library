'use strict';
/* measure/autosave.js: measurements and their folders are kept per model in the project database (collection `measures`),
   so they survive a reload. One document per set of open models: id "mk-" + the model ids, sorted. */

let mkAutoKey = '', mkAutoSig = '', mkAutoT = 0, mkAutoOff = false;

/* only for models from the library: a model opened from disk (no library id) or no database means no autosave */
const mkAutoId = () => typeof db === 'undefined' || !db?.doc || !views.length || views.some(L => !L.doc?.id || L.doc.localBuf) ? '' : 'mk-' + [...new Set(views.map(L => L.doc?.id).filter(Boolean))].sort().join('-').slice(0, 400);

const mkAutoNow = () => JSON.stringify([markupData(), [...new Set([...mkFolders, ...markups.filter(m => m.folder).map(m => m.folder)])].sort(), mkFolderCol]);

async function mkAutoOpen(id) {
  mkAutoKey = id; mkAutoSig = '';
  if (!id || mkAutoOff) return;
  try {
    const s = await db.doc('measures/' + id).get(); if (mkAutoKey !== id) return;
    const d = s?.exists === false ? null : (typeof s?.data === 'function' ? s.data() : null);
    /* a saved view or comment that brought its own measurements wins; otherwise bring back the last ones */
    if (d && !markups.length && !currentView) {
      mkFolders = [...new Set([...mkFolders, ...(Array.isArray(d.folders) ? d.folders : [])])]; Object.assign(mkFolderCol, d.folderCol || {});
      setMarkups(d.markups || []);
      if (markups.length) toast('Brought back ' + markups.length + ' measurement' + (markups.length > 1 ? 's' : '') + ' from last time');
    }
  } catch (e) { console.warn('measures load', e); }
  mkAutoSig = mkAutoNow();
}

function mkAutoTick() {
  const id = mkAutoId();
  if (id !== mkAutoKey) return mkAutoOpen(id);
  if (!id || mkAutoOff) return;
  const sig = mkAutoNow(); if (sig === mkAutoSig) return;
  mkAutoSig = sig;
  const [mk, folders, folderCol] = JSON.parse(sig);
  db.doc('measures/' + id).set({models:views.map(L => L.doc?.id).filter(Boolean), markups:mk, folders, folderCol, updatedAt:nowISO()})
    .catch(e => { console.warn('measures save', e); if (/permission|denied|rule/i.test(String(e?.message || e))) mkAutoOff = true; });
}

function wire_measure_autosave() {
  mkAutoT = setInterval(mkAutoTick, 2000);
}
