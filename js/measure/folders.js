'use strict';
/* measure/folders.js: measurement folders, colours, drag into folders */

/* ================= a selected measurement stands out; clicking a label never selects the item behind it ================= */
let MKSEL, mkSelLine;

function wire_measure_folders() {
  MKSEL = '#f59e0b';
  mkSelLine = new THREE.LineBasicMaterial({color:MKSEL, depthTest:false, transparent:true});
  mkFolderCol = store.get('mkFolderCol', {});
  /* empty folders are not kept between sessions: a folder lives on through the measurements in it */
  mkFolders = []; store.set('mkFolders', []);
}

let mkFolderCol, mkFolders;

const mkColOf = m => m?.col || (m?.folder && mkFolderCol[m.folder]) || null;

const mkLineMats = new Map();

const mkLineMat = c => { let m = mkLineMats.get(c); if (!m) { m = new THREE.LineBasicMaterial({color:new THREE.Color(c), depthTest:false, transparent:true}); mkLineMats.set(c, m); } return m; };

/* ================= measurement folders: a New folder button, right-click menu, drag into folders, colours, labels on or off ================= */
const mkSaveFolders = () => store.set('mkFolders', mkFolders);

const mkSaveCol = () => store.set('mkFolderCol', mkFolderCol);

function wire_measure_folders_2() {
  mkTools.addEventListener('click', e => { if (e.target.closest('[data-mx2="newf"]')) mkNewFolder(); });
  $('mklist').addEventListener('click', e => { const b = e.target.closest('[data-mx2="rmf"]'); if (!b) return; e.stopPropagation(); const fd = b.closest('[data-mf]').dataset.mf; mkFolders = mkFolders.filter(x => x !== fd); mkSaveFolders(); renderMarkupList(); }, true);
  $('mklist').addEventListener('input', e => { if (e.target.dataset.mx2 !== 'fcol') return; const fd = e.target.closest('[data-mf]').dataset.mf; mkFolderCol[fd] = e.target.value; mkSaveCol(); clearTimeout(mkColT); mkColT = setTimeout(renderMarkups, 120); });
  /* right-click a measurement: its menu (name, show only, hide, folder, colour, label, delete) */
  $('mklist').addEventListener('contextmenu', e => { const row = e.target.closest('.mkrow'); if (!row) return; e.preventDefault(); const m = mkFind(row.dataset.m); if (m) mkMenu(m, row.querySelector('[data-mx="menu"]') || row); });
  mkPop.addEventListener('input', e => { if (e.target.dataset.mm2 === 'col' && mkPopM) { mkPopM.col = e.target.value; clearTimeout(mkColT); mkColT = setTimeout(renderMarkups, 120); } });
  mkPop.addEventListener('change', e => { if (e.target.dataset.mm2 === 'lab' && mkPopM) { if (e.target.checked) delete mkPopM.nolab; else mkPopM.nolab = true; renderMarkups(); } });
  mkPop.addEventListener('click', e => { const b = e.target.closest('[data-mm2]'); if (!b || !mkPopM) return; const m = mkPopM;
    if (b.dataset.mm2 === 'nocol') { delete m.col; renderMarkups(); mkPopClose(); }
    else if (b.dataset.mm2 === 'newf') { mkPopClose(); mkNewFolder([m]); } }, true);
  $('mklist').addEventListener('dragstart', e => { const row = e.target.closest?.('.mkrow'); if (!row) return; mkDragId = +row.dataset.m; e.dataTransfer.setData('text/x-mk', String(mkDragId)); e.dataTransfer.effectAllowed = 'move'; row.classList.add('mkdragging'); });
  $('mklist').addEventListener('dragend', () => { mkDragId = null; $('mklist').querySelectorAll('.mkdragging,.mkdrop').forEach(x => x.classList.remove('mkdragging', 'mkdrop')); });
  $('mklist').addEventListener('dragover', e => { if (mkDragId == null) return; e.preventDefault(); $('mklist').querySelectorAll('.mkdrop').forEach(x => x.classList.remove('mkdrop')); (e.target.closest('.mkfold') || $('mklist')).classList.add('mkdrop'); });
  $('mklist').addEventListener('drop', e => { if (mkDragId == null) return; e.preventDefault(); const m = mkFind(mkDragId), fd = e.target.closest('.mkfold')?.dataset.mf; if (!m) return;
    if (fd) { m.folder = fd; mkFold.delete(fd); mkSaveFold?.(); } else delete m.folder; mkDragId = null; renderMarkups(); toast(fd ? 'Moved to “' + fd + '”' : 'Taken out of the folder'); });
}

function mkNewFolder(forM) {
  const box = document.createElement('div'); box.className = 'mknewf'; box.innerHTML = '<input placeholder="Folder name, then Enter" maxlength="60">';
  mkTools.after(box); const i = box.querySelector('input'); i.focus();
  let fin = false; const done = ok => { if (fin) return; fin = true; const v = i.value.trim().slice(0, 60); box.remove(); if (!ok || !v) return; if (!mkFolders.includes(v)) { mkFolders.push(v); mkSaveFolders(); } for (const m of forM || []) m.folder = v; mkFold.delete(v); mkSaveFold?.(); renderMarkups(); toast('Folder “' + v + '” ' + (forM?.length ? 'made with ' + forM.length + ' measurement' + (forM.length > 1 ? 's' : '') : 'made: drag measurements onto it')); };
  i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
  i.addEventListener('blur', () => done(true));
}

let mkColT = 0;

/* drag rows onto a folder (or onto the loose part of the list to take them out) */
let mkDragId = null;
