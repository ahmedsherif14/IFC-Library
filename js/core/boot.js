'use strict';
/* core/boot.js: boot: connects to the library storage and starts listening */

/* ---------- live updates of the shared settings (model check rules, rates, IFC settings) ---------- */
function r3Boot() {
  for (const col of ['checks', 'rates', 'ifcsettings', 'schedules', 'clashtests', 'health']) db.collection(col).onSnapshot(s => { const m = new Map(); for (const d of s.docs) m.set(d.id, d.data()); R3.db[col] = m; (R3.dbLoaded ||= {})[col] = true;
    r3Rerender({checks:'ids', rates:'cost', ifcsettings:'ifcset', schedules:'sched', clashtests:'clash', health:'health'}[col]); if (col === 'ifcsettings' && R3.pv.mode === 'clear' && sel.size === 1) renderProps(); }, () => {});
  db.collection('ifcpresets').onSnapshot(s => { IFP = new Map(s.docs.map(d => [d.id, d.data()])); r3Rerender('ifcset'); }, () => {});   /* model/ifc-settings.js presets */
  db.collection('customprops').onSnapshot(s => { CP.docs = new Map(s.docs.map(d => [d.id, d.data()])); cpChanged(); }, () => {});   /* model/custom-props.js */
}

function wire_core_boot() {
  /* ================= boot ================= */
  (async () => {
    renderList(); renderComments(); renderView();
    const timer = setTimeout(() => { if (!docs.length) $('count').textContent = 'Library not reachable; local files still open.'; }, 10000);
    db = await use('db'); assets = await use('assets'); downloads = await use('downloads');
    if (!db) { clearTimeout(timer); $('count').textContent = 'Library storage unavailable here; local files still open.'; return; }
    r3Boot();
    let projLoaded = false, modelsLoaded = false; const making = new Set();
    const ensureProjects = () => { if (!projLoaded || !modelsLoaded) return; for (const d of docs) { const n = d.project || UNSORTED; if (!projDocs.some(p => p.name === n) && !making.has(n)) { making.add(n); db.doc('projects/' + uid('p-')).set({name:n, createdAt:nowISO()}).catch(() => making.delete(n)); } } };
    db.collection('projects').onSnapshot(s => { if (s.metadata?.fromCache) return; projDocs = trashSplit(s.docs.map(x => ({id:x.id, ...x.data()})).filter(p => p.name), 'p'); projLoaded = true; ensureProjects(); renderList(); }, () => {});
    db.collection('sheets').onSnapshot(s => { sheetDocs = s.docs.map(x => ({id:x.id, ...x.data()})).sort((a,b) => String(a.number || a.name || '').localeCompare(String(b.number || b.name || ''), undefined, {numeric:true})); sheets3D(); renderSheets(); renderList(); }, () => {});
    db.collection('looks').onSnapshot(s => { lookDocs = s.docs.map(x => ({id:x.id, ...x.data()})).sort((a,b) => (a.name || '').localeCompare(b.name || '')); onLooksLoaded(); }, () => {});
    db.collection('sets').onSnapshot(s => { sets = s.docs.map(x => ({id:x.id, ...x.data()})).sort((a,b) => (a.name || '').localeCompare(b.name || '')); renderFind(); }, () => {});
    db.collection('comments').onSnapshot(s => { allCmts = s.docs.map(x => ({id:x.id, ...x.data()})); extrasComments(); renderList(); }, () => {});
    db.collection('views').onSnapshot(s => { savedViews = s.docs.map(x => ({id:x.id, ...x.data()})).sort((a,b) => (a.name || '').localeCompare(b.name || '')); if (currentView) currentView = savedViews.find(v => v.id === currentView.id) || null; if (!s.metadata?.fromCache) viewsLoaded = true; migrateViews(); renderList(); renderView(); route(); }, () => {});
    db.collection('coords').onSnapshot(s => { coordDocs = s.docs.map(x => ({id:x.id, ...x.data()})).sort((a,b) => (a.name || '').localeCompare(b.name || '')); if (!s.metadata?.fromCache) coordsLoaded = true; migrateViews(); renderList(); renderView(); route(); }, () => {});
    db.collection('models').onSnapshot(snap => {
      clearTimeout(timer);
      docs = trashSplit(snap.docs.map(s => ({id:s.id, ...s.data()})), 'm').sort((a,b) => String(b.updatedAt || b.addedAt || '').localeCompare(String(a.updatedAt || a.addedAt || '')));
      if (!snap.metadata?.fromCache) { modelsLoaded = true; ensureProjects(); }
      for (const L of views) { const d = docs.find(x => x.id === L.doc.id); if (d) { L.doc = d; if (JSON.stringify(d.transform?.m || null) !== L.xfKey && XF.L?.doc.id !== d.id && ![...(XF.links?.values() || [])].some(x => x.L.doc.id === d.id)) applyXf(L, xfMatrix(d)); } }
      if (active) renderHeader(); renderList(); renderView(); route();
    }, err => { clearTimeout(timer); $('count').textContent = 'Could not load the library: ' + err.message; });
  })();
}
