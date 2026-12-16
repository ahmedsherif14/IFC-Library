'use strict';
/* library/viewpoints.js: Viewpoints tab: folders, quick save, update */

let vpRow = vpRow_0;

/* Viewpoints: one-click save with automatic names, folders inside each coordination model */
let vpClosed, vpFolderEd;

function wire_library_viewpoints() {
  vpClosed = new Set(store.get('vpClosed', []));
  vpFolderEd = null;
}

const vpNat = (a, b) => String(a).localeCompare(String(b), undefined, {numeric: true, sensitivity: 'base'});

function vpFolders(c) {
  if (!c) return [];
  const s = new Set((c.folders || []).filter(Boolean)); for (const v of coViews(c)) if (v.folder) s.add(v.folder);
  return [...s].sort(vpNat);
}

/* the folder a new viewpoint goes in: the folder of the viewpoint you have open, otherwise none */
function vpTarget() { const c = curCoord(); return c && currentView && currentView.coordId === c.id ? (currentView.folder || '') : ''; }

/* next name: the newest viewpoint in that folder with its number raised by one, otherwise "<folder or Viewpoint> 01" */
function vpNextName(c, folder) {
  const all = coViews(c), list = all.filter(v => (v.folder || '') === (folder || ''));
  const last = list.slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).pop();
  const taken = new Set(all.map(v => String(v.name || '').trim().toLowerCase()));
  const m = last && /^(.*?)(\d+)\s*$/.exec(String(last.name || ''));
  let base, n, w;
  if (m) { base = m[1]; n = +m[2] + 1; w = m[2].length; }
  else if (last) { base = String(last.name || 'Viewpoint').trim() + ' '; n = 2; w = 2; }
  else { base = (folder || 'Viewpoint') + ' '; n = 1; w = 2; }
  let name; do { name = base + String(n).padStart(w, '0'); n++; } while (taken.has(name.toLowerCase()));
  return name;
}

async function vpQuickSave(folder) {
  if (!ensureDb()) return; if (!coLoaded().length) return toast('Open library models first');
  try {
    const co = await ensureCoord(), name = vpNextName(co, folder), id = uid('v-');
    const data = {...captureView(), name, ...(co ? {coordId: co.id} : {}), ...(folder ? {folder} : {}), createdAt: nowISO(), updatedAt: nowISO()};
    await db.doc('views/' + id).set(data);
    currentView = {id, ...data}; lastRouted = id; history.replaceState(null, '', '#' + id);
    if (folder) vpClosed.delete(folder), store.set('vpClosed', [...vpClosed]);
    toast('Saved “' + name + '”' + (folder ? ' in ' + folder : '') + '. Rename it with ⋯'); tab('viewpoints');
  } catch (err) { toast('Could not save viewpoint: ' + err.message); }
}

async function vpUpdate() {
  const v = currentView; if (!v || !ensureDb()) return;
  try { const d = captureView(); await db.doc('views/' + v.id).update({...d, name: v.name, updatedAt: nowISO()}); toast('Updated “' + v.name + '”'); }
  catch (err) { toast('Could not update: ' + err.message); }
}

async function vpSetFolders(c, folders) { await db.doc('coords/' + c.id).update({folders, updatedAt: nowISO()}); c.folders = folders; }

async function vpNewFolder(name) {
  if (!ensureDb()) return; const c = await ensureCoord(); if (!c) return toast('Open library models first');
  name = name.trim(); if (!name) return;
  const fs = vpFolders(c); if (fs.some(f => f.toLowerCase() === name.toLowerCase())) return toast('There is already a folder called ' + name);
  await vpSetFolders(c, [...fs, name]); vpFolderEd = null; renderView();
}

async function vpRenameFolder(c, from, to) {
  to = to.trim(); if (!to || to === from) { vpFolderEd = null; return renderView(); }
  if (vpFolders(c).some(f => f !== from && f.toLowerCase() === to.toLowerCase())) return toast('There is already a folder called ' + to);
  for (const v of coViews(c).filter(v => v.folder === from)) await db.doc('views/' + v.id).update({folder: to});
  await vpSetFolders(c, vpFolders(c).map(f => f === from ? to : f).filter((f, i, a) => a.indexOf(f) === i));
  if (vpClosed.delete(from)) { vpClosed.add(to); store.set('vpClosed', [...vpClosed]); }
  vpFolderEd = null; renderView();
}

async function vpDeleteFolder(c, name) {
  for (const v of coViews(c).filter(v => v.folder === name)) await db.doc('views/' + v.id).update({folder: ''});
  await vpSetFolders(c, vpFolders(c).filter(f => f !== name)); vpFolderEd = null; toast('Folder removed. Its viewpoints are kept.'); renderView();
}

async function vpMove(id, folder) {
  const v = savedViews.find(x => x.id === id); if (!v || (v.folder || '') === (folder || '') || !ensureDb()) return;
  try { await db.doc('views/' + id).update({folder: folder || ''}); toast('Moved “' + v.name + '”' + (folder ? ' to ' + folder : ' out of its folder')); } catch (err) { toast(err.message); }
}

function vpRow_0(v, c, fs) {
  let h = '<div class="item sv' + (currentView?.id === v.id ? ' cur' : '') + (v.folder ? ' infold' : '') + '" data-v="' + esc(v.id) + '" draggable="true"><button class="op" data-vopen><b><span class="svi">' + VIEWICON + '</span>' + esc(v.name) + '</b><span>' + esc([(v.sections || []).length ? plural(v.sections.length, 'section') : '', (v.markups || []).length ? plural(v.markups.length, 'measurement') : '', coKey(v.models) !== coKey(c.models) ? plural((v.models || []).length, 'model') : ''].filter(Boolean).join(' · ') || 'Camera and visibility') + '</span></button><button class="ic" data-vedit title="Rename, move or delete viewpoint">⋯</button></div>';
  if (editing === 'v:' + v.id) h += '<div class="edit" data-forv="' + esc(v.id) + '"><label for="vn">Viewpoint name</label><input id="vn" value="' + esc(v.name) + '">' +
    (fs.length ? '<label for="vfold">Folder</label><select id="vfold"><option value="">No folder</option>' + fs.map(f => '<option' + (f === (v.folder || '') ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' : '') +
    '<div class="row"><button data-vsave>Save</button><button class="danger" data-vdel>Delete viewpoint</button><button data-cancel>Cancel</button></div><span class="mute">To change what it shows: open it, adjust, then Update.</span></div>';
  return h;
}

function wire_library_viewpoints_2() {
  pvOn('click', e => {
    if (e.currentTarget.id !== 'p-vp') return;
    const t = e.target, c = curCoord(), fe = t.closest('[data-vf]'), fname = fe?.dataset.vf;
    const stop = () => { e.stopImmediatePropagation(); e.preventDefault(); };
    if (t.closest('[data-vpupd]')) { stop(); return vpUpdate(); }
    if (t.closest('[data-vfnew]')) { stop(); vpFolderEd = vpFolderEd === '§new' ? null : '§new'; renderView(); setTimeout(() => { $('vfname')?.focus(); $('vfname')?.select(); }, 0); return; }
    if (t.closest('[data-vfcancel]')) { stop(); vpFolderEd = null; return renderView(); }
    if (t.closest('[data-vfok]')) { stop(); const nm = $('vfname')?.value || ''; return vpFolderEd === '§new' ? vpNewFolder(nm) : (c && vpRenameFolder(c, vpFolderEd, nm)); }
    if (t.closest('[data-vfdel]')) { stop(); const b = t.closest('[data-vfdel]'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again'; return; } return c && vpDeleteFolder(c, vpFolderEd); }
    if (fe && t.closest('[data-vfadd]')) { stop(); return vpQuickSave(fname); }
    if (fe && t.closest('[data-vfedit]')) { stop(); return vpFolderMenu(fname, t.closest('[data-vfedit]')); }
    if (t.closest('[data-vedit]')) { stop(); const id = t.closest('[data-v]')?.dataset.v, v = savedViews.find(x => x.id === id); if (v) vpMenu(v, t.closest('[data-vedit]')); return; }
    if (fe && t.closest('[data-vftog]')) { stop(); vpClosed.has(fname) ? vpClosed.delete(fname) : vpClosed.add(fname); store.set('vpClosed', [...vpClosed]); return renderView(); }
  }, true);
}

function wire_library_viewpoints_3() {
  /* ＋ Folder: a one-line name box, as in Measurements (Enter or click away makes it, Esc cancels) */
  const mkF = async (inp, ok) => { if (inp.dataset.done) return; inp.dataset.done = 1; const nm = inp.value.trim(), forV = vpNewFor; vpNewFor = null;
    if (!ok || !nm) { vpFolderEd = null; return renderView(); }
    await vpNewFolder(nm); if (vpFolderEd === '§new') { vpFolderEd = null; renderView(); } else if (forV) await vpMove(forV, nm); };
  pvOn('keydown', e => { if (e.target.id !== 'vfname' || !e.target.closest('.vpnewf')) return; e.stopPropagation(); if (e.key === 'Enter') mkF(e.target, true); if (e.key === 'Escape') mkF(e.target, false); });
  pvOn('focusout', e => { if (e.target.id === 'vfname' && e.target.closest('.vpnewf')) mkF(e.target, true); });
  pvOn('drop', e => { const z = e.target.closest?.('[data-vf],[data-vtop]'); if (!z) return; e.preventDefault(); z.classList.remove('drop'); const id = e.dataTransfer.getData('text/x-vp'); if (id) vpMove(id, z.dataset.vf || ''); });
  new MutationObserver(countVis).observe($('g-projects'), {attributes: true, attributeFilter: ['class']});
  countVis();
}

/* the library counts show only while the Library tab is selected */
function countVis() { const c = $('count'), g = $('g-projects'); if (c && g) c.hidden = !g.classList.contains('on'); }

/* What each viewpoint restores: camera, visibility, sections, colours, measurements. Each can be switched off per viewpoint. */
const VPU = [
  ['camera', 'Camera', 'the saved camera position and projection', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.4"/></svg>'],
  ['vis', 'Visibility', 'hidden and isolated items, IFC classes, model visibility and sheets', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'],
  ['sec', 'Sections', 'the section planes and boxes', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 15l9-5 9 5-9 5z"/><path d="M12 3v9" stroke-dasharray="2 2"/></svg>'],
  ['look', 'Colours', 'colour scheme, X-ray, grey models and colour-by rules', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5s6.5 7 6.5 11a6.5 6.5 0 0 1-13 0c0-4 6.5-11 6.5-11z"/></svg>'],
  ['meas', 'Measurements', 'the measurements saved with it', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.5" y="8" width="19" height="8" rx="1.2"/><path d="M6.5 8v3.5M10.5 8v2.5M14.5 8v3.5M18.5 8v2.5"/></svg>']];

function vpUse(v) { const u = v?.use || {}; return {camera: u.camera !== false, vis: u.vis !== false, sec: u.sec !== false, look: u.look !== false, meas: u.meas !== false}; }

function vpExtras(v, u) {
  const x = {...v};
  if (!u.camera) { delete x.proj; delete x.ortho; }
  if (!u.look) delete x.look;
  if (!u.sec) x._keepSec = true;
  return x;
}

function vpSaved(v, k) {
  if (k === 'camera') return v.camera?.pos ? 'saved' : 'none saved';
  if (k === 'vis') { const n = Object.values(v.hidden || {}).reduce((t, a) => t + a.length, 0); return [n ? n + ' hidden' : '', v.iso ? 'isolated items' : '', (v.classesOff || []).length ? v.classesOff.length + (v.classesOff.length === 1 ? ' class' : ' classes') + ' off' : ''].filter(Boolean).join(', ') || 'everything shown'; }
  if (k === 'sec') return (v.sections || []).length ? plural(v.sections.length, 'section') : 'no sections (opening removes any you have)';
  if (k === 'look') return [v.appear ? 'scheme: ' + v.appear : '', v.xray ? 'X-ray' : ''].filter(Boolean).join(', ') || 'default colours';
  if (k === 'meas') return (v.markups || []).length ? plural(v.markups.length, 'measurement') : 'none (opening clears measurements)';
  return '';
}

function vpIcons(v) {
  const u = vpUse(v);
  return '<span class="vpu">' + VPU.map(([k, lab, what, svg]) => '<button class="ic' + (u[k] ? '' : ' off') + '" data-vu="' + k + '" aria-pressed="' + u[k] + '" title="' + esc(lab + ' · ' + (u[k] ? 'ON' : 'OFF') + ': ' + (u[k] ? 'opening this viewpoint restores ' + what + ' (' + vpSaved(v, k) + ').' : 'opening this viewpoint keeps your current ' + lab.toLowerCase() + '.') + ' Click to turn ' + (u[k] ? 'off' : 'on') + '.') + '">' + svg + '</button>').join('') + '</span>';
}

/* viewpoint rows: name, then the five icons; folder rows: name only */
/* viewpoint rows: the same compact row as a measurement (icon, name, then the five restore switches, then ⋯) */
function vpRow_1(v) {
  return '<div class="mkrow vprow' + (currentView?.id === v.id ? ' sel' : '') + '" data-v="' + esc(v.id) + '" draggable="true">' +
    '<button class="vpop" data-vopen title="Open viewpoint"><span class="mkico">' + VIEWICON + '</span><span class="mktx"><b>' + esc(v.name) + '</b></span></button>' +
    vpIcons(v) + '<button class="ic" data-vedit title="Rename, move or delete viewpoint" aria-label="More">⋯</button></div>';
}

/* ⋯ on a viewpoint or a folder: a small menu, like the one on a measurement */
let vpPop = null, vpPopV = null, vpPopF = null;

function vpPopEl() {
  if (vpPop) return vpPop;
  vpPop = document.createElement('div'); vpPop.className = 'mkpop zpop vppop'; vpPop.hidden = true; document.body.appendChild(vpPop);
  const close = () => { vpPop.hidden = true; vpPopV = vpPopF = null; };
  addEventListener('pointerdown', e => { if (!vpPop.hidden && !vpPop.contains(e.target) && !e.target.closest('[data-vedit],[data-vfedit]')) close(); }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !vpPop.hidden) { close(); e.stopPropagation(); } }, true);
  const rename = async inp => {
    const nm = inp.value.trim(); if (!nm || !ensureDb()) return;
    if (vpPopV && nm !== vpPopV.name) { try { await db.doc('views/' + vpPopV.id).update({name: nm}); vpPopV.name = nm; toast('Renamed'); renderView(); } catch (err) { toast(err.message); } }
    if (vpPopF && nm !== vpPopF) { const c = curCoord(); if (c) await vpRenameFolder(c, vpPopF, nm); vpPopF = nm; }
  };
  vpPop.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.vm === 'name') { e.preventDefault(); rename(e.target).then(close); } e.stopPropagation(); });
  vpPop.addEventListener('focusout', e => { if (e.target.dataset?.vm === 'name' && !vpPop.hidden) rename(e.target); });
  vpPop.addEventListener('change', async e => {
    if (e.target.dataset.vm !== 'fold' || !vpPopV) return; const v = vpPopV, val = e.target.value;
    if (val === '\u0001') { close(); vpFolderEd = '§new'; vpNewFor = v.id; renderView(); setTimeout(() => { $('vfname')?.focus(); $('vfname')?.select(); }, 0); return; }
    await vpMove(v.id, val); close();
  });
  vpPop.addEventListener('click', async e => {
    const b = e.target.closest('button[data-vm]'); if (!b) return; const a = b.dataset.vm, v = vpPopV, f = vpPopF, c = curCoord();
    if (a === 'open' && v) { close(); if (location.hash.slice(1) === v.id) route(true); else location.hash = v.id; return; }
    if (a === 'upd' && v) { if (currentView?.id !== v.id) return toast('Open it first, adjust, then Update'); close(); return vpUpdate(); }
    if (a === 'add' && f) { close(); return vpQuickSave(f); }
    if (a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to delete'; return; }
      if (v && ensureDb()) { try { await db.doc('views/' + v.id).delete(); if (currentView?.id === v.id) currentView = null; toast('Viewpoint deleted'); renderView(); } catch (err) { toast(err.message); } }
      if (f && c) await vpDeleteFolder(c, f);
      close();
    }
  });
  return vpPop;
}

let vpNewFor = null;

function vpPopAt(at) {
  const P = vpPop; P.hidden = false;
  const r = at.getBoundingClientRect(), w = P.offsetWidth, h = P.offsetHeight;
  P.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px'; P.style.top = Math.max(6, Math.min(innerHeight - h - 6, r.bottom + 4)) + 'px';
  P.querySelector('[data-vm="name"]')?.focus();
}

function vpMenu(v, at) {
  const P = vpPopEl(), c = curCoord(), fs = c ? vpFolders(c) : []; vpPopV = v; vpPopF = null;
  P.innerHTML = '<h4>' + VIEWICON + ' ' + esc(v.name) + '</h4>' +
    '<label class="mkpl">Name<input data-vm="name" value="' + esc(v.name) + '" maxlength="80"></label>' +
    '<div class="mkpbtns"><button data-vm="open">Open</button><button data-vm="upd" title="Save the current view into this viewpoint (open it first)">Update</button></div>' +
    '<label class="mkpl">Folder<select data-vm="fold"><option value="">No folder</option>' + fs.map(f => '<option value="' + esc(f) + '"' + ((v.folder || '') === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '<option value="\u0001">＋ New folder…</option></select></label><hr>' +
    '<button data-vm="del" class="danger">Delete</button>';
  vpPopAt(at);
}

function vpFolderMenu(f, at) {
  const P = vpPopEl(); vpPopV = null; vpPopF = f;
  P.innerHTML = '<h4>' + SVG('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') + ' ' + esc(f) + '</h4>' +
    '<label class="mkpl">Name<input data-vm="name" value="' + esc(f) + '" maxlength="60"></label>' +
    '<div class="mkpbtns"><button data-vm="add">＋ Viewpoint here</button></div><hr>' +
    '<button data-vm="del" class="danger" title="Its viewpoints are kept; they move out of it">Delete folder</button>';
  vpPopAt(at);
}

/* the Markup button sits before ⋯ (comments/markup-bar.js) */
function vpRow_2(v, c, fs) { return vpRow_1(v, c, fs).replace('<button class="ic" data-vedit', vpMkBtn(v) + '<button class="ic" data-vedit'); }

function wire_library_viewpoints_4() {
  vpRow = vpRow_2;
}

function wire_library_viewpoints_5() {
  pvOn('click', async e => {
    const b = e.target.closest('[data-vu]'); if (!b || e.currentTarget.id !== 'p-vp') return;
    e.stopImmediatePropagation(); e.preventDefault();
    const v = savedViews.find(x => x.id === b.closest('[data-v]')?.dataset.v); if (!v || !ensureDb()) return;
    const k = b.dataset.vu, u = vpUse(v); u[k] = !u[k];
    try { await db.doc('views/' + v.id).update({use: u}); v.use = u; renderView(); toast(VPU.find(x => x[0] === k)[1] + (u[k] ? ' on' : ' off') + ' for “' + v.name + '”'); }
    catch (err) { toast('Could not change it: ' + err.message); }
  }, true);
}
