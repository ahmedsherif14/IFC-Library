'use strict';
/* IFC Library, part 21-undo-home-ui.js: round 13: undo / redo, Home tab, hover help, measurements window, sections window, grids, Display, glass, view cube, axes from lines, walk, rail, Compare tab.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 13: undo / redo, simpler measurements, section tools, grids group, display groups, view cube menu,
   on-screen tool visibility, two-line axes, better walk, side-tab rail, richer Home and Compare tabs, liquid glass, hover help ================= */
const SVG = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const ICN = {
  undo:'<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', redo:'<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  sel:'<path d="M5 3l13 7.5-5.5 1.6L10.5 18z"/>', orb:'<path d="M21 12a9 9 0 11-3-6.7"/><path d="M21 3v5h-5"/>', pan:'<path d="M12 2v20M2 12h20"/><path d="M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>',
  fit:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>', fitsel:'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3M11 8v6M8 11h6"/>',
  hide:'<path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0112 5c6.5 0 10 7 10 7a17.6 17.6 0 01-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  iso:'<path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4"/><path d="M12 7l5 3v5l-5 3-5-3v-5z"/>', show:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  all:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2"/><path d="M8 12l3 3 5-6"/>', none:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2"/>',
  inv:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 21L21 3"/><path d="M12 3v18" opacity=".35"/>', same:'<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M15 17.5h5M17.5 15v5"/>',
  props:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>', tree:'<path d="M5 4h6M5 4v16M5 12h6M5 20h6"/><rect x="13" y="2" width="7" height="4" rx="1"/><rect x="13" y="10" width="7" height="4" rx="1"/><rect x="13" y="18" width="7" height="4" rx="1"/>',
  sets:'<rect x="3" y="5" width="13" height="13" rx="2"/><path d="M8 3h11a2 2 0 012 2v11"/>', rot:'<path d="M12 3a9 9 0 109 9"/><path d="M21 3v6h-6"/>', grid:'<path d="M4 8h16M4 16h16M8 4v16M16 4v16"/><circle cx="8" cy="3" r="1.5"/><circle cx="16" cy="3" r="1.5"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', diff:'<path d="M12 3v18M5 8h4M7 6v4M15 15h4"/><rect x="3" y="3" width="18" height="18" rx="2"/>', copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v9a2 2 0 002 2h3"/>',
  csv:'<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h8"/>', look:'<circle cx="12" cy="12" r="3"/><path d="M3 12h4M17 12h4M12 3v4M12 17v4"/>'};
const tbBtn = (id, ic, label, title, dis) => '<button id="' + id + '" class="tb" title="' + esc(title) + '"' + (dis ? ' disabled' : '') + '>' + SVG(ICN[ic] || (ic.startsWith('<') ? ic : '<path d="' + ic + '"/>')) + '<span>' + label + '</span></button>';
const ribGroup = (rib, inner, label, before) => { const d = document.createElement('div'); d.className = 'tgp'; d.dataset.rib = rib; d.innerHTML = '<div class="tbs">' + inner + '</div><small>' + label + '</small>'; if (before) before.before(d); else toolsEl.appendChild(d); return d; };
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;

/* ================= undo / redo (visibility, sections, measurements, on-screen moves, colour overrides) ================= */
const UND = {st:[], rd:[], last:null, lastS:'', busy:false, t:0, vsig:''};
function undoSnap() {
  return {hid:[...hidden], iso:isoSet ? [...isoSet] : null, cls:[...classes].filter(([, c]) => c.on === false).map(([n]) => n),
    secs:sections.map(x => ({name:x.name, kind:x.kind, n:x.n.toArray().map(v => +v.toFixed(9)), d:+(+x.d).toFixed(9), on:x.on, color:x.color || null, ...(x.box ? {box:x.box, axis:x.axis} : {})})),
    mk:markups.map(m => { const {id, ...r} = m; return r; }), mv:[...moves].map(([k, v]) => [k, v.W.toArray(), v.rot || 0, v.rots || [], v.c0?.toArray ? v.c0.toArray() : null]),
    ov:JSON.stringify(typeof ovItems === 'function' ? ovItems() : {})};
}
function undoCheck() {
  if (UND.busy || !views.length) return;
  const vs = views.map(L => L.k).join(','); if (vs !== UND.vsig) { UND.vsig = vs; UND.st = []; UND.rd = []; UND.last = undoSnap(); UND.lastS = JSON.stringify(UND.last); return undoUI(); }
  const s = undoSnap(), j = JSON.stringify(s); if (j === UND.lastS) return;
  if (UND.last) { UND.st.push(UND.last); if (UND.st.length > 80) UND.st.shift(); UND.rd = []; }
  UND.last = s; UND.lastS = j; undoUI();
}
const undoSoon = () => { clearTimeout(UND.t); UND.t = setTimeout(undoCheck, 300); };
for (const ev of ['pointerup', 'keyup', 'change', 'click']) addEventListener(ev, undoSoon, true);
setInterval(undoCheck, 2500);
function undoRestore(s) {
  UND.busy = true;
  try {
    hidden = new Set(s.hid.filter(k => meshByKey.has(k))); isoSet = s.iso ? new Set(s.iso) : null;
    classes.forEach((c, n) => c.on = !s.cls.includes(n)); try { renderClasses(); } catch {}
    const curSecs = JSON.stringify(undoSnap().secs);
    if (curSecs !== JSON.stringify(s.secs)) {
      sections.forEach(x => x.helper && scene.remove(x.helper)); sections = [];
      for (const x of s.secs) { addSection(x.kind, x.n, x.d, x.name, x.box ? {box:x.box, axis:x.axis} : null); const t = sections[sections.length - 1]; if (t) { t.on = x.on !== false; if (x.color) t.color = x.color; } }
      applyPlanes(); try { drawSecHandles(); } catch {}
    }
    markups = s.mk.map(m => ({...m, id:++mSeq})); renderMarkups();
    if (JSON.stringify(undoSnap().mv) !== JSON.stringify(s.mv)) {
      resetMoves([...moves.keys()]);
      for (const [k, W, rot, rots, c0] of s.mv) { const m = meshByKey.get(k); if (!m) continue; const mv = {W:new THREE.Matrix4().fromArray(W), rot, rots:[...rots], c0:c0 ? new THREE.Vector3(...c0) : m.userData.wb.getCenter(new THREE.Vector3())}; moves.set(k, mv); setMeshMatrix(m, mv.W); }
      afterMoves();
    }
    if (typeof ovItems === 'function' && s.ov !== JSON.stringify(ovItems())) {
      const items = JSON.parse(s.ov), p = projOf(); ovLocal = {project:p, items}; scheduleLooks();
      clearTimeout(ovSaveT); ovSaveT = setTimeout(() => { if (ensureDb()) db.doc('looks/' + ovDocId(p)).set({kind:'overrides', project:p, items, updatedAt:nowISO()}).catch(() => {}); }, 400);
    }
    applyVis(); updateSelUI();
  } finally { UND.last = s; UND.lastS = JSON.stringify(s); UND.busy = false; undoUI(); }
}
function undo() { undoCheck(); if (!UND.st.length) return toast('Nothing to undo'); const p = UND.st.pop(); UND.rd.push(UND.last); undoRestore(p); toast('Undone'); }
function redo() { undoCheck(); if (!UND.rd.length) return toast('Nothing to redo'); const n = UND.rd.pop(); UND.st.push(UND.last); undoRestore(n); toast('Redone'); }
function undoUI() { const u = $('h-undo'), r = $('h-redo'); if (u) u.disabled = !UND.st.length; if (r) r.disabled = !UND.rd.length; }
addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || typing()) return; const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); undo(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); redo(); }
}, true);

/* ================= Home tab: undo, selection tools, clearer icons, panels ================= */
{ const nav = $('m-sel').closest('.tgp');
  ribGroup('home', tbBtn('h-undo', 'undo', 'Undo', 'Undo (Ctrl+Z): hide, isolate, sections, measurements, moves and colour overrides', true) + tbBtn('h-redo', 'redo', 'Redo', 'Redo (Ctrl+Y)', true), 'Edit', nav);
  const set = (id, ic, label, title) => { const b = $(id); if (!b) return; const svg = b.querySelector('svg'); if (svg) svg.outerHTML = SVG(ICN[ic]); const sp = b.querySelector('span'); if (sp && label) sp.textContent = label; if (title) b.title = title; };
  set('m-sel', 'sel', null, 'Select: click an item, drag a box to select many (left to right: inside the box, right to left: touching it)'); set('m-orb', 'orb', null, 'Orbit with the left mouse button (Shift + middle-drag works in any mode)'); set('m-pan', 'pan', null, 'Pan with the left mouse button (middle-drag works in any mode)');
  set('fit', 'fit', 'Fit all', 'Zoom to fit everything (double-click the middle button)'); set('fitsel', 'fitsel', 'Zoom sel', 'Zoom to the selection (F)');
  set('hide', 'hide', 'Hide', 'Hide the selected items (H or Ctrl+H)'); set('iso', 'iso', 'Isolate', 'Hide everything except the selection (I or Ctrl+I)'); set('reset', 'show', 'Show all', 'Show everything again: undo hide, isolate and class filters (R or Ctrl+Shift+H)');
  const vis = $('hide').closest('.tgp');
  ribGroup('home', tbBtn('hs-all', 'all', 'All', 'Select everything visible (Ctrl+A)') + tbBtn('hs-none', 'none', 'None', 'Clear the selection (Esc)') + tbBtn('hs-inv', 'inv', 'Invert', 'Select what is visible and not selected, and drop the rest') + tbBtn('hs-same', 'same', 'Same ▾', 'Select all items with the same class, type, name, material or storey as the selection'), 'Selection', vis);
  ribGroup('home', tbBtn('hp-props', 'props', 'Properties', 'Show the Properties tab') + tbBtn('hp-tree', 'tree', 'Tree', 'Show the selection tree') + tbBtn('hp-sets', 'sets', 'Sets', 'Show saved sets'), 'Panels');
}
const visibleViewKeys = () => [...meshByKey.values()].filter(m => m.visible && m.userData.L.role === 'view').map(m => m.userData.key);
$('h-undo').onclick = undo; $('h-redo').onclick = redo;
$('hs-all').onclick = () => { const k = visibleViewKeys(); setSel(k); toast(k.length + ' selected'); };
$('hs-none').onclick = () => setSel([]);
$('hs-inv').onclick = () => { const k = visibleViewKeys().filter(x => !sel.has(x)); setSel(k); toast(k.length + ' selected'); };
$('hs-same').onclick = e => { if (!sel.size) return toast('Select an item first'); const r = $('hs-same').getBoundingClientRect(); sameMenu(r.left, r.bottom + 4); };
$('hp-props').onclick = () => zShow('props'); $('hp-tree').onclick = () => zShow('tree'); $('hp-sets').onclick = () => zShow('sets');
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'a' && !typing() && views.length && document.activeElement?.closest?.('.side,.fwin') == null) { e.preventDefault(); $('hs-all').click(); } });
function sameMenu(x, y) {
  const P = parseKey([...sel][0]); let e = null; try { e = buildIndex(P.L).get(P.id); } catch {}
  if (!e) return toast('No properties for this item');
  const b = (f) => '<button data-cx="same:' + f + '">' + f + ': <span class="zst">' + esc(String(e[f]).slice(0, 40)) + '</span></button>';
  ctx3.innerHTML = '<h4>Select all with the same</h4>' + ['Class', 'Type', 'Name', 'Material', 'Storey', 'ObjectType', 'Tag'].filter(f => e[f]).map(b).join('');
  ctx3.hidden = false; ctx3.style.left = Math.min(x, innerWidth - 280) + 'px'; ctx3.style.top = y + 'px';
}

/* ---------- hover help: name, what it does and its shortcut, shown only when hovering ---------- */
const tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.hidden = true; document.body.appendChild(tipEl);
let tipT = 0, tipFor = null;
function tipParse(b) {
  const raw = b.dataset.tip ?? b.title ?? ''; if (b.title) { b.dataset.tip = b.title; b.removeAttribute('title'); }
  let desc = raw, key = '';
  const m = /\s*\(([^()]{1,22})\)\s*$/.exec(raw); if (m && /^(ctrl|⌘|shift|alt|esc|space|enter|[a-z0-9 ,+/↑↓←→]{1,12}$|[a-z]( or |$))/i.test(m[1]) && !/\s{2}/.test(m[1])) { key = m[1]; desc = raw.slice(0, m.index); }
  const kb = b.querySelector('i.kb')?.textContent; if (kb && !key) key = kb;
  return {label:(b.querySelector('span')?.textContent || b.getAttribute('aria-label') || '').trim(), desc, key};
}
document.addEventListener('pointerover', e => {
  const b = e.target.closest?.('.bar .tb, .bar .rbb, .bar .tsel, .cube, #home, .zmore, #rail button'); if (!b || b === tipFor) return;
  tipFor = b; clearTimeout(tipT); tipEl.hidden = true;
  if (!b.title && !b.dataset.tip) return;
  const t = tipParse(b); if (!t.desc && !t.key) return;
  tipT = setTimeout(() => {
    if (tipFor !== b || !b.isConnected) return;
    tipEl.innerHTML = (t.label ? '<b>' + esc(t.label) + '</b>' : '') + (t.desc ? '<span>' + esc(t.desc) + '</span>' : '') + (t.key ? '<span class="tipk">' + t.key.split(/\s+or\s+/).map(k => '<kbd>' + esc(k) + '</kbd>').join(' or ') + '</span>' : '');
    tipEl.hidden = false; const r = b.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let top = r.bottom + 8; if (top + h > innerHeight - 6) top = r.top - h - 8;
    tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width/2 - w/2)) + 'px'; tipEl.style.top = top + 'px';
  }, 450);
});
document.addEventListener('pointerout', e => { if (tipFor && !tipFor.contains(e.relatedTarget)) { tipFor = null; clearTimeout(tipT); tipEl.hidden = true; } });
addEventListener('pointerdown', () => { clearTimeout(tipT); tipEl.hidden = true; }, true);

/* ================= measurements window: header with count, list folds, options behind ⚙ ================= */
{ const p = $('mkpanel'), row0 = p.querySelector(':scope > .row'), body = p.querySelector('.mkbody'), note = body.querySelector('p.mute');
  const hd = document.createElement('div'); hd.className = 'mkhd';
  hd.innerHTML = '<button id="mktog" class="mkt" title="Fold or unfold the list"><span class="car">▾</span> <b>Measurements</b> <span id="mkn" class="mute"></span></button>' +
    '<button class="ic" id="mkopt" title="Units, precision, axis lock, legs, screenshot">' + SVG('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>') + '</button>' +
    '<button class="ic" id="mkeye" title="Show or hide the measurements in the 3D view">' + SVG(ICN.show) + '</button>' +
    '<button class="ic" id="mkdel" title="Delete all measurements">' + SVG('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>') + '</button>';
  p.prepend(hd);
  const opt = document.createElement('div'); opt.className = 'mkopts'; opt.hidden = !store.get('mkOpt', false);
  const r1 = document.createElement('div'); r1.className = 'row'; r1.append($('mkunits'), $('mkprec'), $('mkshot')); opt.append(r1, body.querySelector('.axrow'));
  if (note) { note.textContent = 'Kept as markups: saved with views and comments.'; opt.append(note); }
  hd.after(opt); row0.hidden = true;
  const lastRow = $('mkshow').closest('.row'); lastRow.hidden = true;
  p.classList.toggle('mkcol', store.get('mkCol', false));
  $('mktog').onclick = () => { p.classList.toggle('mkcol'); store.set('mkCol', p.classList.contains('mkcol')); };
  $('mkopt').onclick = () => { opt.hidden = !opt.hidden; store.set('mkOpt', !opt.hidden); $('mkopt').classList.toggle('on', !opt.hidden); };
  $('mkopt').classList.toggle('on', !opt.hidden);
  $('mkeye').onclick = () => { $('mkshow').click(); $('mkeye').classList.toggle('off', !$('mkshow').checked); };
  $('mkdel').onclick = () => { const b = $('mkdel'); if (!markups.length) return; if (!b.dataset.sure) { b.dataset.sure = 1; b.classList.add('sure'); toast('Click again to delete all ' + markups.length + ' measurements (Ctrl+Z brings them back)'); setTimeout(() => { delete b.dataset.sure; b.classList.remove('sure'); }, 3000); return; } delete b.dataset.sure; b.classList.remove('sure'); $('mkclear').click(); };
}
function mkState() { const b = $('mkbox'); if (!b) return; $('mkn').textContent = markups.length ? '(' + markups.length + ')' : ''; b.classList.toggle('mkempty', !markups.length && !measureMode); }
{ const f = renderMarkups; renderMarkups = function (...a) { const r = f(...a); const was = $('mkbox').classList.contains('mkempty'); mkState(); if (was && markups.length) { $('mkpanel').classList.remove('mkcol'); } return r; }; }
{ const f = setMeasure; setMeasure = function (...a) { const r = f(...a); mkState(); return r; }; }
mkState();

/* ================= sections: add from the window, move the window, rotation handle on demand, active-plane tools ================= */
var secRotOn = store.get('secRot', false);
{ const ad = document.querySelector('#secpanel .secadd'); if (ad) ad.insertAdjacentHTML('beforeend', '<button data-addbox title="Section box around the selection, or everything">＋ Box</button>'); }
$('secpanel').addEventListener('click', e => { if (e.target.closest('[data-addbox]')) { if (sections.some(s => s.box)) return toast('There is already a section box; use its row to change it'); addSectionBox(); } });
{ const box = $('secbox'), hd = box.querySelector('.sechd'), pos = store.get('secPos', null);
  const place = p => { if (!p) { box.style.left = box.style.top = ''; box.style.bottom = ''; return; } box.style.left = p.x + 'px'; box.style.top = p.y + 'px'; box.style.bottom = 'auto'; };
  place(pos);
  hd.title = 'Drag here to move this window; double-click to put it back';
  hd.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button,input,select')) return; e.preventDefault();
    const st = box.parentElement.getBoundingClientRect(), r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => place({x:Math.max(0, Math.min(st.width - 80, ev.clientX - st.left - dx)), y:Math.max(0, Math.min(st.height - 40, ev.clientY - st.top - dy))});
    addEventListener('pointermove', mv);
    addEventListener('pointerup', () => { removeEventListener('pointermove', mv); store.set('secPos', {x:parseInt(box.style.left), y:parseInt(box.style.top)}); }, {once:true});
  });
  hd.addEventListener('dblclick', e => { if (e.target.closest('button,input')) return; store.set('secPos', null); place(null); });
}
function secRotSet(on) { secRotOn = on; store.set('secRot', on); $('sx-rot')?.classList.toggle('on', on); try { drawSecHandles(); } catch {} toast(on ? 'Rotation handle on: drag the line end to turn the plane (T turns it off)' : 'Rotation handle off'); }
$('sx-box').insertAdjacentHTML('afterend', tbBtn('sx-rot', 'rot', 'Rotate', 'Show the handle that turns a plane by dragging (T)'));
$('sx-rot').classList.toggle('on', secRotOn); $('sx-rot').onclick = () => secRotSet(!secRotOn);
addEventListener('keydown', e => { if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing() && sections.length && !walk) { e.preventDefault(); secRotSet(!secRotOn); } });
/* active plane: position, nudge by a step, turn by an angle, flip, look at, on/off, delete */
let sxAct = null;
const sxPlanes = () => sections.filter(s => !s.box);
const sxCur = () => sxPlanes().find(s => s.id === sxAct) || sxPlanes()[sxPlanes().length - 1] || null;
function sxPos(s) {
  const p0 = s.n.clone().multiplyScalar(s.d), f = fileXYZ(p0);
  if (Math.abs(s.n.y) > 0.99) return {lab:'Elevation', v:f[2], e:new THREE.Vector3(0, 1, 0)};
  const fn = [s.n.x, -s.n.z, s.n.y], v = f[0]*fn[0] + f[1]*fn[1] + f[2]*fn[2], ax = Math.abs(fn[0]) > 0.999 ? 'X' : Math.abs(fn[1]) > 0.999 ? 'Y' : null;
  return {lab:ax ? ax + ' (file)' : 'Offset', v:ax ? f[ax === 'X' ? 0 : 1] : v, e:ax ? IFC2W(ax === 'X' ? 1 : 0, ax === 'Y' ? 1 : 0, 0) : s.n.clone()};
}
function sxApply(s) { applyPlanes(); try { drawSecHandles(); } catch {} try { secLinkMoved(); } catch {} sxUI(); }
function sxMoveBy(s, delta) { const P = sxPos(s); s.d += s.n.dot(P.e) * delta; sxApply(s); }
const sxGroup = ribGroup('section', '<label class="tsel"><select id="sxs" aria-label="Plane"></select><span>Plane</span></label>' +
  '<label class="tsel sxn"><input id="sxp" aria-label="Position"><span id="sxpl">Position</span></label>' +
  '<div class="sxst"><button class="ic" id="sxdn" title="Move back by the step">◀</button><input id="sxst" aria-label="Step" title="Step for the arrows (Revit style: 1\' 6&quot;, 450 mm…)"><button class="ic" id="sxup" title="Move forward by the step">▶</button><small>Step</small></div>' +
  '<label class="tsel sxn"><input id="sxr" placeholder="0°" aria-label="Turn by degrees" title="Turn the plane by this angle about the vertical (horizontal planes tilt about X), through the handle point; press Enter"><span>Turn °</span></label>' +
  tbBtn('sxfl', 'M7 7h13l-4-4M17 17H4l4 4', 'Flip', 'Keep the other side') + tbBtn('sxlk', 'look', 'Look at', 'Look straight at the cut') + tbBtn('sxon', 'show', 'On/off', 'Turn this plane on or off') + tbBtn('sxdel', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', 'Delete', 'Delete this plane'), 'Active plane');
$('sxst').value = store.get('sxStep', units === 'mm' || units === 'm' ? '100 mm' : '1"');
function sxUI() {
  const s = sxCur(), list = sxPlanes(), sel1 = $('sxs');
  const html = list.length ? list.map(p => '<option value="' + p.id + '"' + (p === s ? ' selected' : '') + '>' + esc(p.name) + (p.on ? '' : ' (off)') + '</option>').join('') : '<option>No planes</option>';
  if (sel1.innerHTML !== html) sel1.innerHTML = html;
  for (const id of ['sxp', 'sxdn', 'sxup', 'sxr', 'sxfl', 'sxlk', 'sxon', 'sxdel', 'sxs']) $(id).disabled = !s;
  if (s && document.activeElement !== $('sxp')) { const P = sxPos(s); $('sxp').value = fmtLen(P.v, true); $('sxpl').textContent = P.lab; }
  if (!s) $('sxp').value = '';
}
{ const f = renderSections; renderSections = function (...a) { const r = f(...a); try { sxUI(); } catch {} return r; }; }
$('sxs').onchange = e => { sxAct = +e.target.value; sxUI(); };
$('sxp').addEventListener('keydown', e => { if (e.key !== 'Enter') return; const s = sxCur(); if (!s) return; const v = parseLen($('sxp').value); if (!isFinite(v)) return toast('Could not read that; try 12\'-6" or 3.8 m'); sxMoveBy(s, v - sxPos(s).v); $('sxp').blur(); });
$('sxst').addEventListener('change', e => store.set('sxStep', e.target.value));
const sxStep = () => { const v = parseLen($('sxst').value); return isFinite(v) && v > 0 ? v : 0.0254; };
$('sxup').onclick = () => { const s = sxCur(); if (s) sxMoveBy(s, sxStep()); };
$('sxdn').onclick = () => { const s = sxCur(); if (s) sxMoveBy(s, -sxStep()); };
$('sxr').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return; const s = sxCur(), a = +String($('sxr').value).replace('°', '').replace('−', '-'); if (!s || !isFinite(a) || !a) return;
  const c = secHandleC(s), ax = Math.abs(s.n.y) > 0.99 ? fAxis('x') : new THREE.Vector3(0, 1, 0);
  s.n.applyAxisAngle(ax, a*Math.PI/180).normalize(); s.d = s.n.dot(c); sxApply(s); toast('Turned ' + a + '°');
});
$('sxfl').onclick = () => { const s = sxCur(); if (!s) return; s.n.negate(); s.d = -s.d; sxApply(s); };
$('sxon').onclick = () => { const s = sxCur(); if (!s) return; s.on = !s.on; sxApply(s); };
$('sxdel').onclick = () => { const s = sxCur(); if (!s) return; if (s.helper) scene.remove(s.helper); sections = sections.filter(x => x !== s); sxAct = null; sxApply(s); toast('Plane deleted (Ctrl+Z brings it back)'); };
function sxLook(s) { const c = secHandleC(s), dist = Math.max(camera.position.distanceTo(controls.target), 3); flyTo(c.clone().addScaledVector(s.n, -dist), c); }
$('sxlk').onclick = () => { const s = sxCur(); if (s) sxLook(s); };
{ const f = addSection; addSection = function (...a) { const r = f(...a); sxAct = sections[sections.length - 1]?.id ?? null; try { sxUI(); } catch {} return r; }; }
sxUI();

/* ================= grids: their own group under View, with Navisworks-style level modes ================= */
const GRIDDEF = {gridMode:dsp.gridAt && dsp.gridAt !== 'grid' ? 'fixed' : 'own', gridColA:'#e5484d', gridColB:'#16a34a', gridLabels:'both', gridLbl:1};
for (const [k, v] of Object.entries(GRIDDEF)) if (dsp[k] === undefined) dsp[k] = v;
const gridMats = new Map();
const gridMat = col => { let m = gridMats.get(col); if (!m) { m = new THREE.LineBasicMaterial({color:new THREE.Color(col), transparent:true, opacity:0.9}); gridMats.set(col, m); } m.depthTest = !dsp.gridTop; return m; };
function gridCamZ() { return fileXYZ(camera.position)[2]; }
function gridPlan() {
  const lv = gridLevels().slice().sort((a, b) => a.z - b.z), m = dsp.gridMode, z = gridCamZ();
  const below = [...lv].reverse().find(l => l.z <= z + 0.05) || lv[0], above = lv.find(l => l.z > z + 0.05);
  if (m === 'own' || !lv.length) return [{z:null, col:dsp.gridCol, main:true}];
  if (m === 'fixed') { const l = lv.find(x => x.name === dsp.gridAt) || below; return [{z:l?.z ?? null, col:dsp.gridCol, main:true, name:l?.name}]; }
  if (m === 'all') return lv.map(l => ({z:l.z, col:l === below ? dsp.gridCol : l.z > z ? dsp.gridColA : dsp.gridColB, main:l === below, name:l.name}));
  const out = [];
  if ((m === 'below' || m === 'both') && below) out.push({z:below.z, col:m === 'both' ? dsp.gridColB : dsp.gridCol, main:true, name:below.name});
  if ((m === 'above' || m === 'both') && above) out.push({z:above.z, col:m === 'both' ? dsp.gridColA : dsp.gridCol, main:m === 'above' || !below, name:above.name});
  return out.length ? out : [{z:null, col:dsp.gridCol, main:true}];
}
let gridPlanSig = '';
buildGrids = function () {
  clearGroup(gridG); gridSegs = []; gridG.visible = !!dsp.grids && views.length > 0; if (!gridG.visible) return redraw();
  const plan = gridPlan(); gridPlanSig = JSON.stringify(plan);
  for (const lvl of plan) {
    const mat = gridMat(lvl.col);
    for (const src of gridSources()) {
      const up = IFC2W(0, 0, 1).transformDirection(src.T).normalize(), toW = p => IFC2W(p[0], p[1], lvl.z ?? p[2]).applyMatrix4(src.T);
      for (const a of src.g.axes) {
        const W = a.pts.map(toW), pos = [];
        for (let i = 1; i < W.length; i++) { pos.push(...W[i-1].toArray(), ...W[i].toArray()); if (!lvl.main) continue; const d = W[i].clone().sub(W[i-1]); d.addScaledVector(up, -d.dot(up)); if (d.lengthSq() < 1e-10) continue; d.normalize(); gridSegs.push({tag:a.tag, a:W[i-1], b:W[i], dir:d, up, n:d.clone().cross(up).normalize()}); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const l = new THREE.LineSegments(g, mat); l.renderOrder = 990; l.raycast = () => {}; gridG.add(l);
        if (a.tag && lvl.main && dsp.gridLabels !== 'none') { const ends = dsp.gridLabels === 'start' ? [W[0]] : dsp.gridLabels === 'end' ? [W[W.length - 1]] : [W[0], W[W.length - 1]]; for (const p of ends) { const b = bubble(a.tag); b.userData.px = b.userData.px.map(v => v * dsp.gridLbl); spriteScale(b); b.position.copy(p); gridG.add(b); } }
      }
    }
  }
  redraw();
};
setInterval(() => { if (!dsp.grids || !views.length || !['below', 'above', 'both', 'all'].includes(dsp.gridMode)) return; const s = JSON.stringify(gridPlan()); if (s !== gridPlanSig) { try { buildGrids(); } catch (err) { console.warn(err); } } }, 700);
const gridGroup = ribGroup('view', tbBtn('gr-on', 'grid', 'Grids', 'Show or hide grid lines (G)') +
  '<label class="tsel"><select id="gr-mode" aria-label="Grid level mode"><option value="own">Grid’s own level</option><option value="below">Level below the camera</option><option value="above">Level above the camera</option><option value="both">Above and below</option><option value="all">All levels</option><option value="fixed">Fixed level</option></select><span>Mode</span></label>' +
  '<label class="tsel"><select id="gr-lvl" aria-label="Fixed level"></select><span>Level</span></label>' +
  '<div class="grcols"><label title="Grid colour (current level)"><input type="color" id="gr-col"></label><label title="Level above"><input type="color" id="gr-cola"></label><label title="Level below"><input type="color" id="gr-colb"></label><small>Colours</small></div>' +
  tbBtn('gr-more', '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', 'Options', 'Labels, size, draw over the model, snapping, import grids'), 'Grids');
const grPop = document.createElement('div'); grPop.className = 'zpop grpop'; grPop.hidden = true; document.body.appendChild(grPop);
function gridUI() {
  $('gr-on').classList.toggle('on', !!dsp.grids); $('gr-mode').value = dsp.gridMode; $('gr-col').value = dsp.gridCol; $('gr-cola').value = dsp.gridColA; $('gr-colb').value = dsp.gridColB;
  const lv = views.length ? gridLevels() : [], h = lv.length ? lv.map(l => '<option value="' + esc(l.name) + '"' + (l.name === dsp.gridAt ? ' selected' : '') + '>' + esc(l.name) + ' (' + fmtLen(l.z, true) + ')</option>').join('') : '<option value="">No levels</option>';
  if ($('gr-lvl').innerHTML !== h) $('gr-lvl').innerHTML = h;
  $('gr-lvl').closest('label').hidden = dsp.gridMode !== 'fixed';
  $('gr-cola').closest('label').hidden = !['above', 'both', 'all'].includes(dsp.gridMode); $('gr-colb').closest('label').hidden = !['both', 'all'].includes(dsp.gridMode);
}
function gridSet(k, v) { dsp[k] = v; saveDsp(); if (k === 'gridMode' && v === 'fixed' && (!dsp.gridAt || dsp.gridAt === 'grid')) dsp.gridAt = gridLevels()[0]?.name || 'grid'; dsp.gridAt = dsp.gridMode === 'own' ? 'grid' : dsp.gridAt; gridsDirty(); try { buildGrids(); } catch {} gridUI(); if (!grPop.hidden) renderGrPop(); }
$('gr-on').onclick = () => { gridSet('grids', !dsp.grids); if (dsp.grids && views.length && !gridSources().length) toast('The open models have no grid lines. Options › Import grids from an IFC'); };
$('gr-mode').onchange = e => gridSet('gridMode', e.target.value);
$('gr-lvl').onchange = e => { dsp.gridAt = e.target.value; gridSet('gridMode', 'fixed'); };
for (const [id, k] of [['gr-col', 'gridCol'], ['gr-cola', 'gridColA'], ['gr-colb', 'gridColB']]) $(id).oninput = e => { gridMats.clear(); gridSet(k, e.target.value); };
function renderGrPop() {
  const o = (v, l, c) => '<option value="' + v + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + l + '</option>', imp = gridImp?.project === projOf() ? gridImp : gridDoc();
  grPop.innerHTML = '<h4>Grid options</h4><div class="zr"><span style="padding:0 8px;flex:1">Labels</span><select data-gk="gridLabels">' + o('both', 'Both ends', dsp.gridLabels) + o('start', 'Start', dsp.gridLabels) + o('end', 'End', dsp.gridLabels) + o('none', 'None', dsp.gridLabels) + '</select></div>' +
    '<div class="zr"><span style="padding:0 8px;flex:1">Label size</span><input type="range" min="50" max="180" step="10" data-gk="gridLbl" value="' + Math.round(dsp.gridLbl*100) + '"></div>' +
    '<label class="chk" style="padding:4px 8px"><input type="checkbox" data-gk="gridTop"' + (dsp.gridTop ? ' checked' : '') + '> Draw over the model</label><label class="chk" style="padding:4px 8px"><input type="checkbox" data-gk="gridSnap"' + (dsp.gridSnap ? ' checked' : '') + '> Measure snaps to grids</label><hr>' +
    '<div class="zr"><label class="f btnl" for="gridfile2" style="margin:4px 8px">Import grids from an IFC…</label><input id="gridfile2" type="file" accept=".ifc" hidden></div>' + (imp ? '<button data-gx="rm">Remove imported “' + esc(imp.name || 'grids') + '”</button>' : '') +
    '<p class="mute" style="margin:4px 8px;font-size:12px">Modes follow Navisworks: the level below / above the camera changes as you move up and down.</p>';
  $('gridfile2').onchange = e => { const f = e.target.files[0]; if (f) importGrids(f); e.target.value = ''; grPop.hidden = true; };
}
$('gr-more').onclick = e => { e.stopPropagation(); grPop.hidden = !grPop.hidden; if (grPop.hidden) return; renderGrPop(); const r = $('gr-more').getBoundingClientRect(); grPop.style.left = Math.min(r.left, innerWidth - 300) + 'px'; grPop.style.top = (r.bottom + 4) + 'px'; };
grPop.addEventListener('change', e => { const k = e.target.dataset.gk; if (!k) return; gridSet(k, e.target.type === 'checkbox' ? e.target.checked : k === 'gridLbl' ? +e.target.value/100 : e.target.value); });
grPop.addEventListener('click', e => { if (e.target.closest('[data-gx="rm"]')) { removeImportedGrids().then(() => { grPop.hidden = true; }); } });
addEventListener('pointerdown', e => { if (!grPop.hidden && !grPop.contains(e.target) && !e.target.closest('#gr-more')) grPop.hidden = true; }, true);
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing() && views.length && !walk) $('gr-on').click(); });
setInterval(() => { if (views.length) gridUI(); }, 1500); gridUI();

/* ================= Display window: tidy groups that fold, more background choices ================= */
let dspOpen = store.get('dspOpen', {Background:true});
let bgPresets = store.get('bgPresets', []);
{ const f = applyBg; applyBg = function () {
  if (dsp.bg === 'custom' && dsp.bgStyle === 'horizon') { const s = stage.style; s.background = 'linear-gradient(180deg,' + dsp.bg1 + ' 0%,' + dsp.bg2 + ' 58%,' + (dsp.bg3 || '#c8c2b5') + ' 58.3%,' + (dsp.bg3 || '#c8c2b5') + ' 100%)'; s.backgroundColor = dsp.bg2; document.body.classList.remove('bgdark'); return redraw(); }
  if (dsp.bg === 'custom' && dsp.bgStyle === 'radial') { const s = stage.style; s.background = 'radial-gradient(ellipse at 50% 40%,' + dsp.bg1 + ' 0%,' + dsp.bg2 + ' 100%)'; s.backgroundColor = dsp.bg2; return redraw(); }
  return f();
}; }
{ const f = renderDsp; renderDsp = function () {
  f();
  for (const sec of [...dspPop.querySelectorAll(':scope > .dsps')]) {
    const t = sec.querySelector(':scope > b')?.textContent?.trim() || '';
    if (t === 'Grids') { sec.innerHTML = '<b>Grids</b><span class="mute">Grid lines now have their own group in the View tab: Grids.</span>'; }
    if (t === 'Panels and speed') { const g = sec.querySelector('[data-dk="glass"]')?.closest('label'); if (g) g.outerHTML = '<div class="row"><span class="mute">Glass</span><div class="seg2">' + [['off', 'Off'], ['frost', 'Frosted'], ['liquid', 'Liquid']].map(([v, l]) => '<button data-lgs="' + v + '"' + (glassMode() === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div></div>'; }
    if (t === 'Background' && dsp.bg === 'custom') sec.insertAdjacentHTML('beforeend', '<div class="row"><span class="mute">Style</span><div class="seg2">' + [['grad', 'Gradient'], ['radial', 'Radial'], ['horizon', 'Horizon'], ['solid', 'Solid']].map(([v, l]) => '<button data-bgs="' + v + '"' + ((dsp.bgStyle || (dsp.grad ? 'grad' : 'solid')) === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div></div>' +
      (dsp.bgStyle === 'horizon' ? '<label class="chk">Ground <input type="color" data-bg3 value="' + esc(dsp.bg3 || '#c8c2b5') + '"></label>' : '') + '<div class="row"><button data-bgsave>Save as a preset</button></div>');
    if (t === 'Background' && bgPresets.length) sec.insertAdjacentHTML('beforeend', '<div class="bgsw bgmine">' + bgPresets.map((p, i) => '<button data-bgp="' + i + '" title="Your preset (right-click to delete)" style="background:' + (p.bgStyle === 'horizon' ? 'linear-gradient(180deg,' + p.bg1 + ',' + p.bg2 + ' 58%,' + p.bg3 + ' 58%)' : 'linear-gradient(180deg,' + p.bg1 + ',' + p.bg2 + ')') + '"><span>Mine ' + (i + 1) + '</span></button>').join('') + '</div>');
    const d = document.createElement('details'); d.className = 'dsps dspd'; d.open = dspOpen[t] ?? false; d.dataset.t = t;
    const sm = document.createElement('summary'); sm.textContent = t; d.append(sm); sec.querySelector(':scope > b')?.remove(); while (sec.firstChild) d.append(sec.firstChild); sec.replaceWith(d);
  }
}; }
dspPop.addEventListener('toggle', e => { const d = e.target; if (d.classList?.contains('dspd')) { dspOpen[d.dataset.t] = d.open; store.set('dspOpen', dspOpen); } }, true);
dspPop.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.bgs) { e.stopImmediatePropagation(); dsp.bgStyle = b.dataset.bgs; dsp.grad = b.dataset.bgs !== 'solid'; saveDsp(); applyBg(); renderDsp(); }
  else if (b.dataset.bgsave !== undefined) { e.stopImmediatePropagation(); bgPresets.push({bg1:dsp.bg1, bg2:dsp.bg2, bg3:dsp.bg3 || '#c8c2b5', bgStyle:dsp.bgStyle || 'grad'}); store.set('bgPresets', bgPresets.slice(-8)); renderDsp(); toast('Saved as a preset'); }
  else if (b.dataset.bgp) { e.stopImmediatePropagation(); Object.assign(dsp, bgPresets[+b.dataset.bgp], {bg:'custom', grad:bgPresets[+b.dataset.bgp].bgStyle !== 'solid'}); saveDsp(); applyBg(); renderDsp(); }
  else if (b.dataset.lgs) { e.stopImmediatePropagation(); setGlass(b.dataset.lgs); renderDsp(); }
}, true);
dspPop.addEventListener('contextmenu', e => { const b = e.target.closest('[data-bgp]'); if (!b) return; e.preventDefault(); bgPresets.splice(+b.dataset.bgp, 1); store.set('bgPresets', bgPresets); renderDsp(); });
dspPop.addEventListener('input', e => { if (e.target.dataset.bg3 !== undefined) { dsp.bg3 = e.target.value; saveDsp(); applyBg(); } });

/* ================= glass: off, frosted, or liquid on every window, the toolbar, the side panel and the status bar ================= */
const glassMode = () => !dsp.glass ? 'off' : dsp.lg ? 'liquid' : 'frost';
function setGlass(m) { dsp.glass = m !== 'off'; dsp.lg = m === 'liquid'; saveDsp(); applyGlass(); }
{ const f = applyGlass; applyGlass = function () { f(); document.body.classList.toggle('lg', !!dsp.glass && !!dsp.lg); }; }
applyGlass();

/* ================= on-screen tools: show or hide the view cube, home, measurements, sections window, status bar ================= */
const UIT = [['cube', 'View cube'], ['home', 'Home button'], ['mk', 'Measurements window'], ['sec', 'Sections window'], ['stb', 'Status bar'], ['frtag', 'Axes note']];
let uiHide = new Set(store.get('uiHide', []));
function uiApply() { for (const [k] of UIT) document.body.classList.toggle('uh-' + k, uiHide.has(k)); }
function uiSet(k, show) { if (show) uiHide.delete(k); else uiHide.add(k); store.set('uiHide', [...uiHide]); uiApply(); if (!pnlPop.hidden) renderPnl(); if (!setDlg.hidden) renderSet(); }
uiApply();
const uiRows = () => UIT.map(([k, l]) => '<label class="chk uirow"><input type="checkbox" data-ui="' + k + '"' + (uiHide.has(k) ? '' : ' checked') + '> ' + l + '</label>').join('');
{ const f = renderPnl; renderPnl = function () { f(); if (pnlPop.hidden) return; pnlPop.querySelector('p.mute')?.insertAdjacentHTML('beforebegin', '<div class="pnlui"><b>On the 3D view</b>' + uiRows() + '</div>'); }; }
document.addEventListener('change', e => { const k = e.target.dataset?.ui; if (k) uiSet(k, e.target.checked); });

/* ================= view cube: perspective look, small home button, right-click menu, your own home view and front ================= */
$('home').innerHTML = SVG('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>'); $('home').setAttribute('aria-label', 'Home view'); $('home').title = 'Home view (right-click the cube to set your own)';
const homeKey = () => 'homeView.' + (currentCoord || active?.doc.id || 'any');
{ const f = setView; setView = function (v) { if (v === 'home') { const h = store.get(homeKey(), null); if (h) { autoProj(v); return flyTo(new THREE.Vector3(...h.pos), new THREE.Vector3(...h.target)); } } return f(v); }; }
const cubeMenu = document.createElement('div'); cubeMenu.className = 'zpop cubemenu'; cubeMenu.hidden = true; document.body.appendChild(cubeMenu);
function cubeMenuOpen(x, y) {
  const b = (a, l, t) => '<button data-cv="' + a + '"' + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>', hasHome = !!store.get(homeKey(), null);
  cubeMenu.innerHTML = '<h4>View cube</h4>' + b('home', 'Go home') + b('sethome', 'Set the current view as Home') + (hasHome ? b('rsthome', 'Reset Home to the default') : '') + '<hr>' +
    b('front', 'Set Front to the current view', 'Turns the cube (and the working axes in plan) so the side you are looking at becomes Front') + (frame.rz ? b('rstfront', 'Reset Front') : '') + '<hr>' +
    '<h4>Orient</h4><div class="zr cubegrid">' + [['top', 'Top'], ['bottom', 'Bottom'], ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right']].map(([v, l]) => '<button data-cv="v:' + v + '">' + l + '</button>').join('') + '</div>' +
    '<div class="zr cubegrid">' + [['ne', 'NE iso'], ['nw', 'NW iso'], ['se', 'SE iso'], ['sw', 'SW iso']].map(([v, l]) => '<button data-cv="iso:' + v + '">' + l + '</button>').join('') + '</div>' +
    b('face', 'Orient to a face…', 'Click a face: the view looks straight at it') + sxPlanes().map(s => b('sec:' + s.id, 'Orient to section “' + esc(s.name) + '”')).join('') + '<hr>' +
    b('proj', ortho ? 'Switch to perspective' : 'Switch to orthographic') + b('fit', 'Fit all') + b('hidecube', 'Hide the view cube');
  cubeMenu.hidden = false; const w = cubeMenu.offsetWidth, h = cubeMenu.offsetHeight;
  cubeMenu.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - w)) + 'px'; cubeMenu.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px';
}
$('cube').addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); cubeMenuOpen(e.clientX, e.clientY); });
$('home').addEventListener('contextmenu', e => { e.preventDefault(); cubeMenuOpen(e.clientX, e.clientY); });
let orientPick = false;
cubeMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-cv]'); if (!b) return; const a = b.dataset.cv; cubeMenu.hidden = true;
  if (a === 'home') setView('home');
  else if (a === 'sethome') { store.set(homeKey(), {pos:camera.position.toArray(), target:controls.target.toArray()}); toast('Home view set'); }
  else if (a === 'rsthome') { store.set(homeKey(), null); toast('Home is back to the default'); }
  else if (a === 'front') { const f0 = new THREE.Vector3(0, 0, 1).applyQuaternion(FQ), f1 = camera.position.clone().sub(controls.target); f0.y = 0; f1.y = 0; if (f1.lengthSq() < 1e-9) return toast('Look from the side first, not straight down'); f0.normalize(); f1.normalize();
    const ang = Math.atan2(f0.clone().cross(f1).y, f0.dot(f1)) * 180/Math.PI; setFrame({rx:frame.rx, ry:frame.ry, rz:frame.rz + ang}); toast('Front set to this view'); }
  else if (a === 'rstfront') setFrame({rx:frame.rx, ry:frame.ry, rz:0});
  else if (a.startsWith('v:')) setView(a.slice(2));
  else if (a.startsWith('iso:')) { const q = a.slice(4), d = new THREE.Vector3(q.includes('e') ? 1 : -1, 0.8, q.includes('s') ? 1 : -1).applyQuaternion(FQ).normalize(), dist = camera.position.distanceTo(controls.target); autoProj('home'); flyTo(controls.target.clone().addScaledVector(d, dist), controls.target.clone()); }
  else if (a === 'face') { orientPick = true; cv.classList.add('picking'); toast('Click a face to look straight at it (Esc to cancel)'); }
  else if (a.startsWith('sec:')) { const s = sections.find(x => x.id === +a.slice(4)); if (s) sxLook(s); }
  else if (a === 'proj') toggleOrtho(); else if (a === 'fit') fitAll(); else if (a === 'hidecube') { uiSet('cube', false); uiSet('home', false); toast('View cube hidden: View ▸ Panels brings it back'); }
});
addEventListener('pointerdown', e => { if (!cubeMenu.hidden && !cubeMenu.contains(e.target)) cubeMenu.hidden = true; }, true);
addEventListener('pointerdown', e => {
  if (!orientPick || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
  orientPick = false; cv.classList.remove('picking'); const h = pick(e.clientX, e.clientY); if (!h?.face) return toast('No face there');
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize(); if (n.dot(camera.position.clone().sub(h.point)) < 0) n.negate();
  const dist = Math.max(camera.position.distanceTo(h.point), 2); flyTo(h.point.clone().addScaledVector(n, dist), h.point.clone());
}, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && orientPick) { orientPick = false; cv.classList.remove('picking'); } if (e.key === 'Escape' && !cubeMenu.hidden) cubeMenu.hidden = true; }, true);

/* ================= working axes from two picked lines (e.g. a wall edge for X and a column edge for Z) ================= */
let lpk = null; const lpG = new THREE.Group(); scene.add(lpG);
const lpMat = new THREE.LineBasicMaterial({color:0xff2e7e, depthTest:false}), lpMat2 = new THREE.LineBasicMaterial({color:0x2563eb, depthTest:false});
function edgeAt(x, y) {
  const h = pick(x, y); if (!h) return null;
  const r = cv.getBoundingClientRect(), m = h.object, pos = m.geometry.attributes.position, P = [h.face.a, h.face.b, h.face.c].map(i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  const S = P.map(p => { const v = p.clone().project(camera); return [(v.x+1)/2*r.width + r.left, (1-v.y)/2*r.height + r.top]; });
  let best = null; for (let i = 0; i < 3; i++) { const a = S[i], b = S[(i+1)%3], dx = b[0]-a[0], dy = b[1]-a[1], L2 = dx*dx + dy*dy; if (!L2) continue; const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (y-a[1])*dy)/L2)), d = Math.hypot(a[0]+t*dx-x, a[1]+t*dy-y); if (!best || d < best.d) best = {d, a:P[i], b:P[(i+1)%3]}; }
  return best;
}
function lpDraw(e) { clearGroup(lpG); if (lpk?.d1) lpG.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(lpk.d1pts), lpMat2)); if (e) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([e.a, e.b]), lpMat); l.renderOrder = 1002; lpG.add(l); } redraw(); }
function lpStart(a1, a2) { lpk = {a1, a2, d1:null}; cv.classList.add('picking'); toast('Click an edge for the ' + a1.toUpperCase() + ' axis (Esc to cancel)'); }
function lpStop() { lpk = null; cv.classList.remove('picking'); clearGroup(lpG); redraw(); }
addEventListener('pointermove', e => { if (lpk && e.target === cv) lpDraw(edgeAt(e.clientX, e.clientY)); });
addEventListener('pointerdown', e => {
  if (!lpk || e.target !== cv || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
  const ed = edgeAt(e.clientX, e.clientY); if (!ed) return toast('Click on an edge of the model');
  const w = ed.b.clone().sub(ed.a); if (w.lengthSq() < 1e-12) return;
  if (!lpk.d1) { lpk.d1 = w.normalize(); lpk.d1pts = [ed.a.clone(), ed.b.clone()]; lpDraw(null); return toast('Now click an edge for the ' + lpk.a2.toUpperCase() + ' axis'); }
  const ifc = v => new THREE.Vector3(v.x, -v.z, v.y), A = ifc(lpk.d1).normalize(); let B = ifc(w).normalize(); B.addScaledVector(A, -B.dot(A));
  if (B.lengthSq() < 1e-6) { toast('The two lines are parallel; pick another'); return; } B.normalize();
  const E = {}; E[lpk.a1] = A; E[lpk.a2] = B; const miss = ['x', 'y', 'z'].find(k => !E[k]);
  if (miss === 'z') E.z = E.x.clone().cross(E.y); else if (miss === 'x') E.x = E.y.clone().cross(E.z); else E.y = E.z.clone().cross(E.x);
  if (E.z.z < 0) { E.z.negate(); E.y.negate(); }
  if (E.x.x < 0 && Math.abs(E.z.z) > 0.9) { E.x.negate(); E.y.negate(); }
  const M = new THREE.Matrix4().makeBasis(E.x, E.y, E.z), eu = new THREE.Euler().setFromRotationMatrix(M, 'ZYX'), deg = v => +(v*180/Math.PI).toFixed(4);
  lpStop(); setFrame({rx:deg(eu.x), ry:deg(eu.y), rz:deg(eu.z)}); toast('Axes set from the two lines');
}, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && lpk) { e.stopImmediatePropagation(); lpStop(); toast('Cancelled'); } }, true);
{ const f = renderFramePanel; renderFramePanel = function () { f(); const r = $('frpanel').querySelector('.row'); if (!r) return;
  r.insertAdjacentHTML('beforebegin', '<div class="row lprow"><span class="mute">Pick two lines:</span><select id="lp1"><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select><span class="mute">then</span><select id="lp2"><option value="y">Y</option><option value="z">Z</option><option value="x">X</option></select><button id="lppick" title="Click an edge for the first axis, then an edge for the second; the third follows">Pick 2 lines</button></div>'); }; }
$('frpanel').addEventListener('click', e => { if (e.target.id !== 'lppick') return; const a1 = $('lp1').value, a2 = $('lp2').value; if (a1 === a2) return toast('Pick two different axes'); lpStart(a1, a2); });

/* ================= walk like Enscape: smooth speed, Space for fly / gravity, Ctrl slow, Shift fast, + / − speed ================= */
if (walkOpt.speed == null) walkOpt.speed = 1.5; if (walkOpt.eye == null) walkOpt.eye = EYE_H;
WALKKEYS.add('control');
walkTick = function (now) {
  if (!walk) return; const dt = Math.min(0.1, (now - walk.t)/1000); walk.t = now;
  const k = walk.keys, p = walk.pad, mul = k.has('shift') ? 3 : k.has('control') ? 0.3 : 1, sp = walkOpt.speed * mul, EH = walkOpt.eye || EYE_H;
  let f = 0, s = 0, u = 0;
  if (k.has('w') || k.has('arrowup') || p.has('f')) f += 1; if (k.has('s') || k.has('arrowdown') || p.has('b')) f -= 1;
  if (k.has('d')) s += 1; if (k.has('a')) s -= 1;
  if (k.has('arrowleft') || p.has('l')) walk.yaw += 1.6 * dt; if (k.has('arrowright') || p.has('r')) walk.yaw -= 1.6 * dt;
  if (k.has('e') || p.has('u')) u += 1; if (k.has('q') || p.has('d')) u -= 1;
  const fwd = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x), pos = camera.position.clone();
  if (!walkOpt.grav) fwd.set(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  const tv = fwd.multiplyScalar(f).addScaledVector(right, s); if (tv.lengthSq() > 1) tv.normalize(); tv.multiplyScalar(sp);
  walk.v = (walk.v || new THREE.Vector3()).lerp(tv, Math.min(1, dt * 7));
  const mv = walk.v.clone().multiplyScalar(dt), near = (walkOpt.coll || walkOpt.grav) ? nearMeshes(pos, 3) : [];
  if (mv.lengthSq() > 1e-12) {
    if (walkOpt.coll) for (const ax of ['x', 'y', 'z']) { if (ax === 'y' && walkOpt.grav) continue; const v = new THREE.Vector3(); v[ax] = mv[ax]; const L = Math.abs(v[ax]); if (!L) continue; v.normalize();
      const knee = pos.clone(); knee.y -= EH - STEP_H - 0.05; if (Math.min(hitDist(pos, v, L + RAD_W, near), ax === 'y' ? Infinity : hitDist(knee, v, L + RAD_W, near)) < L + RAD_W) { mv[ax] = 0; walk.v[ax] = 0; } }
    pos.add(mv);
  }
  if (u) { walk.vy = 0; pos.y += u * Math.max(1.2, sp * 0.8) * dt; }
  else if (walkOpt.grav) {
    const fl = hitDist(pos, new THREE.Vector3(0, -1, 0), 60, near.length ? near : nearMeshes(pos, 60));
    if (fl === Infinity) walk.vy = 0;
    else if (fl < EH - 0.01) { if (EH - fl <= STEP_H + 0.05) pos.y += Math.min(EH - fl, 4 * dt); walk.vy = 0; }
    else if (fl > EH + 0.01) { walk.vy = Math.max(walk.vy - 9.8 * dt, -20); pos.y += Math.max(walk.vy * dt, -(fl - EH)); }
    else walk.vy = 0;
  }
  camera.position.copy(pos);
  const look = new THREE.Vector3(-Math.sin(walk.yaw)*Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw)*Math.cos(walk.pitch));
  controls.target.copy(pos).add(look); redraw();
  if (!walk.hudT || now - walk.hudT > 250) { walk.hudT = now; const st = $('walkhud')?.querySelector('.wstat'); if (st) st.innerHTML = '<b>' + (walkOpt.grav ? 'Walk' : 'Fly') + '</b> · ' + (+walkOpt.speed.toFixed(1)) + ' m/s' + (mul !== 1 ? ' ×' + mul : '') + ' · eye ' + fmtLen(walkOpt.eye || EYE_H); }
  walk.raf = requestAnimationFrame(walkTick);
};
const walkSave = () => store.set('walk', walkOpt);
addEventListener('keydown', e => {
  if (!walk || typing()) return; const k = e.key;
  if (k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); walkOpt.grav = !walkOpt.grav; walkSave(); const c = $('wgrav'); if (c) c.checked = walkOpt.grav; walk.vy = 0; toast(walkOpt.grav ? 'Walk: gravity on' : 'Fly: gravity off, W goes where you look'); }
  else if (k === '+' || k === '=') { e.preventDefault(); walkOpt.speed = Math.min(20, +(walkOpt.speed * 1.25).toFixed(2)); walkSave(); }
  else if (k === '-' || k === '_') { e.preventDefault(); walkOpt.speed = Math.max(0.2, +(walkOpt.speed / 1.25).toFixed(2)); walkSave(); }
}, true);
{ const f = startWalk; startWalk = function (...a) { const r = f(...a); const h = $('walkhud'); if (h && !h.querySelector('.wstat')) h.insertAdjacentHTML('afterbegin', '<div class="wstat"></div><div class="wkeys mute">W A S D move · Q / E down, up · Space fly or walk · Shift fast · Ctrl slow · + / − speed · drag to look · Esc stop</div>'); toast('Walk: W A S D, Q / E, Space for fly or walk, Shift fast, Ctrl slow, + / − speed'); return r; }; }
document.addEventListener('change', e => { if (e.target.id === 'wgrav') { walkOpt.grav = e.target.checked; walkSave(); } });

/* ================= side tabs as a rail: the panel opens beside it and folds away, or stays open when pinned ================= */
let railMode = store.get('railMode', false), railPin = store.get('railPin', false), railOpen = false;
const rail = document.createElement('nav'); rail.id = 'rail'; rail.setAttribute('aria-label', 'Panels'); document.body.appendChild(rail);
function railRender() {
  const on = railMode && !document.body.classList.contains('phone');
  document.body.classList.toggle('rail', on); document.body.classList.toggle('rail-pin', on && railPin); document.body.classList.toggle('rail-open', on && (railPin || railOpen));
  if (!on) return;
  if (document.body.classList.contains('side-min')) window.__sideSize?.('normal');
  const act = new Set([zWrap.dataset.curA, zWrap.dataset.curB].filter(Boolean)), list = (z) => zList(z).map(k => '<button data-rk="' + k + '" class="' + (act.has(k) && (railPin || railOpen) ? 'on' : '') + '" title="' + esc(pOf(k)?.t || k) + '">' + zLabel(k) + '</button>').join('');
  const h = list('A') + (zList('B').length ? '<i class="rsep"></i>' + list('B') : '') + '<span class="rgrow"></span><button data-rpin class="' + (railPin ? 'on' : '') + '" title="' + (railPin ? 'Unpin: the panel folds away when you click the 3D view' : 'Pin: keep the panel open') + '">' + SVG('<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>') + '</button>';
  if (rail.innerHTML !== h) rail.innerHTML = h;
}
rail.addEventListener('click', e => {
  const p = e.target.closest('[data-rpin]'); if (p) { railPin = !railPin; store.set('railPin', railPin); railOpen = railPin; railRender(); return; }
  const b = e.target.closest('[data-rk]'); if (!b) return; const k = b.dataset.rk;
  const showing = (railPin || railOpen) && (zWrap.dataset.curA === k || zWrap.dataset.curB === k);
  if (showing && !railPin) { railOpen = false; railRender(); return; }
  railOpen = true; zShow(k); railRender();
});
addEventListener('pointerdown', e => { if (railMode && railOpen && !railPin && e.target === cv) { railOpen = false; railRender(); } }, true);
{ const f = zApply; zApply = function (...a) { const r = f(...a); railRender(); return r; }; }
function railSet(on) { railMode = on; store.set('railMode', on); railOpen = false; railRender(); zApply(); }
railRender();

/* ================= Settings: Appearance section; rail and on-screen tools under Panels ================= */
SETSEC.splice(1, 0, ['look', 'Appearance']);
{ const f = renderSet; renderSet = function () {
  f(); if (setDlg.hidden) return; const pane = setDlg.querySelector('.setpane');
  if (setSec === 'look') pane.innerHTML = '<h3>Appearance</h3>' +
    sRow('Glass', '<div class="seg2">' + [['off', 'Off'], ['frost', 'Frosted'], ['liquid', 'Liquid glass']].map(([v, l]) => '<button data-ux="glass" data-v="' + v + '"' + (glassMode() === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>', 'Liquid glass makes the toolbar, side panel, windows and status bar see-through with a bright edge, so the model shows through.') +
    sRow('Model behind the side panel', '<input type="checkbox" class="setchk" data-ux="behind"' + (document.body.classList.contains('sidefloat') ? ' checked' : '') + '>', 'The side panel floats over the 3D view (it can still be dragged and resized). Best with glass on.') +
    sRow('Background', '<button data-ux="bg">Display options…</button>', 'Backgrounds, shading and lighting are in View ▸ Display.');
  if (setSec === 'panels') pane.insertAdjacentHTML('beforeend', sRow('Side tabs', '<div class="seg2"><button data-ux="rail" data-v="0"' + (railMode ? '' : ' class="on"') + '>Strips</button><button data-ux="rail" data-v="1"' + (railMode ? ' class="on"' : '') + '>Rail</button></div>', 'Rail: the tabs stay on the edge as a column; the selected panel opens beside them and folds away when you click the 3D view, unless you pin it.') +
    sRow('On the 3D view', '<div class="uigrid">' + uiRows() + '</div>', 'Show or hide the floating tools.'));
}; }
setDlg.addEventListener('click', e => {
  const b = e.target.closest('[data-ux]'); if (!b || b.type === 'checkbox') return; const k = b.dataset.ux;
  if (k === 'glass') { setGlass(b.dataset.v); renderSet(); } else if (k === 'rail') { railSet(b.dataset.v === '1'); renderSet(); } else if (k === 'bg') { setDlg.hidden = true; $('dspbtn').click(); }
});
setDlg.addEventListener('change', e => { if (e.target.dataset?.ux === 'behind') { if (e.target.checked) { sfl = {...sfl, on:true, x:8, y:8, w:Math.max(320, Math.min(420, sideEl.getBoundingClientRect().width || 380)), h:innerHeight - 16}; store.set('sidefloat', sfl); sfApply(); } else sfSet(false); } });

/* ================= Compare tab: what to show, select, list of changes, property differences, copy for Claude ================= */
{ const g0 = toolsEl.querySelector('.tgp[data-rib="compare"]');
  ribGroup('compare', '<label class="cxk" title="Show added items (green)"><input type="checkbox" id="cx-add" checked><i style="background:#22b45a"></i>Added</label><label class="cxk" title="Show changed items (orange)"><input type="checkbox" id="cx-mod" checked><i style="background:#f59e0b"></i>Changed</label>' +
    '<label class="cxk" title="Show removed items (red)"><input type="checkbox" id="cx-del" checked><i style="background:#e11d48"></i>Removed</label><label class="tsel"><select id="cx-unch" aria-label="Unchanged items"><option value="ghost">Faded</option><option value="normal">Normal colours</option><option value="hide">Hidden</option></select><span>Unchanged</span></label>', 'Show');
  ribGroup('compare', tbBtn('cx-sadd', 'all', 'Added', 'Select the added items') + tbBtn('cx-smod', 'all', 'Changed', 'Select the changed items') + tbBtn('cx-sdel', 'all', 'Removed', 'Select the removed items') + tbBtn('cx-fit', 'fit', 'Fit changes', 'Zoom to everything that changed'), 'Select');
  ribGroup('compare', tbBtn('cx-list', 'list', 'Changes', 'List every change; click one to zoom to it') + tbBtn('cx-diff', 'diff', 'Properties', 'For the selected item: what is different between the two versions') + tbBtn('cx-csv', 'csv', 'CSV', 'Download the list of changes') + tbBtn('cx-copy', 'copy', 'Copy', 'Copy a summary of the changes to paste for Claude') + tbBtn('cx-end', 'M18 6L6 18M6 6l12 12', 'End', 'End the comparison'), 'Review');
  if (g0) g0.querySelector('.rbb').textContent = 'Pick versions…';
}
const cxF = () => compare ? (compare.fl ||= {add:true, mod:true, unch:'ghost'}) : null;
{ const f = applyVis; applyVis = function (...a) {
  const r = f(...a); const fl = cxF(); if (!fl) return r;
  for (const m of compare.head.meshes.values()) { const k = m.userData.key; if (!m.visible) continue; if ((compare.add.has(k) && !fl.add) || (compare.mod.has(k) && !fl.mod) || (!compare.add.has(k) && !compare.mod.has(k) && fl.unch === 'hide')) m.visible = false; }
  redraw(); return r; }; }
{ const f = paint; paint = function (...a) { const r = f(...a); const fl = cxF(); if (fl?.unch === 'normal') { for (const m of compare.head.meshes.values()) { const k = m.userData.key; if (!sel.has(k) && !compare.add.has(k) && !compare.mod.has(k)) m.material = lookMat(k) || baseMat(m); } redraw(); } return r; }; }
function cxUI() {
  const on = !!compare; for (const id of ['cx-add', 'cx-mod', 'cx-del', 'cx-unch', 'cx-sadd', 'cx-smod', 'cx-sdel', 'cx-fit', 'cx-list', 'cx-diff', 'cx-csv', 'cx-copy', 'cx-end']) { const el = $(id); if (el) el.disabled = !on; }
  if (on) { const fl = cxF(); $('cx-add').checked = fl.add; $('cx-mod').checked = fl.mod; $('cx-del').checked = compare.showDel; $('cx-unch').value = fl.unch; }
  if (!on) { cxList.hidden = true; cxDiff.hidden = true; $('cx-list')?.classList.remove('on'); $('cx-diff')?.classList.remove('on'); } else { if (!cxList.hidden) renderCxList(); if (!cxDiff.hidden) renderCxDiff(); }
}
{ const f = renderBanner; renderBanner = function (...a) { const r = f(...a); cxUI(); return r; }; }
{ const f = exitCompare; exitCompare = function (...a) { const r = f(...a); cxUI(); return r; }; }
for (const k of ['add', 'mod']) $('cx-' + k).onchange = e => { cxF()[k] = e.target.checked; applyVis(); };
$('cx-del').onchange = e => { if (compare) { compare.showDel = e.target.checked; applyVis(); } };
$('cx-unch').onchange = e => { cxF().unch = e.target.value; applyVis(); paint(); };
for (const [id, k] of [['cx-sadd', 'add'], ['cx-smod', 'mod'], ['cx-sdel', 'del']]) $(id).onclick = () => { if (!compare) return; if (k === 'del' && !compare.showDel) { compare.showDel = true; applyVis(); } setSel([...compare[k]]); if (compare[k].size) fitSel(); toast(compare[k].size + ' selected'); };
$('cx-fit').onclick = () => { if (!compare) return; const ks = [...compare.add, ...compare.mod, ...(compare.showDel ? compare.del : [])]; if (!ks.length) return toast('No changes'); fitBox(boxOf(ks)); };
$('cx-end').onclick = () => exitCompare();
$('cx-csv').onclick = () => { const b = $('cmpcsv'); if (b) b.click(); else toast('Export is on the comparison banner'); };
function cxRows() {
  if (!compare) return []; const out = [], H = compare.head, B = compare.base, hg = guidMap(H), bg = guidMap(B), why = (g) => { const a = hg.get(g)?.sig.split('|'), b = bg.get(g)?.sig.split('|'); if (!a || !b) return ''; const r = []; if (a[0] !== b[0]) r.push('shape'); else if (a.slice(1, 7).join() !== b.slice(1, 7).join()) r.push(a.slice(1, 4).map((v, i) => +a[4+i] - +v).join() === b.slice(1, 4).map((v, i) => +b[4+i] - +v).join() ? 'moved' : 'size'); if (a[7] !== b[7]) r.push('name'); if (a[8] !== b[8]) r.push('type'); if (a[9] !== b[9]) r.push('tag'); return r.join(', '); };
  for (const [st, set, L] of [['added', compare.add, H], ['changed', compare.mod, H], ['removed', compare.del, B]]) for (const k of set) { const {id} = parseKey(k), g = val(lineOf(L, id).GlobalId); out.push({st, k, name:nameOf(L, id), cls:ifcClass(L, id), g, why:st === 'changed' ? why(g) : ''}); }
  return out;
}
const cxList = document.createElement('div'); cxList.className = 'svpanel cxwin'; cxList.id = 'cxlist'; cxList.hidden = true; $('svpanel').after(cxList);
const cxDiff = document.createElement('div'); cxDiff.className = 'svpanel cxwin cxdiff'; cxDiff.id = 'cxdiff'; cxDiff.hidden = true; cxList.after(cxDiff);
let cxFilt = 'all', cxQ = '';
function renderCxList() {
  if (cxList.hidden || !compare) return; const rows = cxRows(), n = s => rows.filter(r => r.st === s).length;
  const vis = rows.filter(r => (cxFilt === 'all' || r.st === cxFilt) && (!cxQ || (r.name + ' ' + r.cls + ' ' + r.g).toLowerCase().includes(cxQ)));
  const ae = document.activeElement?.id === 'cxq';
  cxList.innerHTML = '<div class="aphd"><b>Changes · V' + compare.head.n + ' vs V' + compare.base.n + '</b><button class="ic" data-cxx title="Close">✕</button></div>' +
    '<div class="seg2">' + [['all', 'All ' + rows.length], ['added', 'Added ' + n('added')], ['changed', 'Changed ' + n('changed')], ['removed', 'Removed ' + n('removed')]].map(([v, l]) => '<button data-cxf="' + v + '"' + (cxFilt === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>' +
    '<input id="cxq" placeholder="Filter by name, class or GUID" value="' + esc(cxQ) + '" style="width:100%;margin:6px 0">' +
    '<div class="cxrows">' + vis.slice(0, 800).map(r => '<div class="cxr" data-k="' + esc(r.k) + '"><i class="cx-' + r.st + '"></i><span>' + esc(r.name) + '<small class="mute">' + esc(r.cls) + (r.why ? ' · ' + esc(r.why) : '') + '</small></span></div>').join('') + (vis.length > 800 ? '<p class="mute">First 800 shown.</p>' : '') + (vis.length ? '' : '<p class="mute">Nothing here.</p>') + '</div>';
  if (ae) { const q = $('cxq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
cxList.addEventListener('click', e => {
  if (e.target.closest('[data-cxx]')) { cxList.hidden = true; $('cx-list').classList.remove('on'); return; }
  const f = e.target.closest('[data-cxf]'); if (f) { cxFilt = f.dataset.cxf; return renderCxList(); }
  const r = e.target.closest('.cxr'); if (r) { const k = r.dataset.k; if (compare.del.has(k) && !compare.showDel) { compare.showDel = true; applyVis(); cxUI(); } setSel([k]); fitSel(); if (!cxDiff.hidden) renderCxDiff(); }
});
cxList.addEventListener('input', e => { if (e.target.id === 'cxq') { cxQ = e.target.value.trim().toLowerCase(); renderCxList(); } });
$('cx-list').onclick = () => { if (!cmpPanel.hidden) cmpOpen(false); cxList.hidden = !cxList.hidden; $('cx-list').classList.toggle('on', !cxList.hidden); renderCxList(); };
let cxAll = false;
function renderCxDiff() {
  if (cxDiff.hidden || !compare) return; const k = [...sel][0];
  let h = '<div class="aphd"><b>Property differences</b><button class="ic" data-cxd title="Close">✕</button></div>';
  if (!k) { cxDiff.innerHTML = h + '<p class="mute">Select one item (in the 3D view or from Changes).</p>'; return; }
  const P = parseKey(k), g = val(lineOf(P.L, P.id).GlobalId), other = P.L === compare.head ? compare.base : compare.head, o = guidMap(other).get(g), Q = o ? parseKey(o.key) : null;
  const flat = (L, id) => { let e = null; try { e = buildIndex(L).get(id); } catch {} if (!e) return {}; const r = {}; for (const a of ATTRS) if (a !== 'Model') r[a] = e[a]; Object.assign(r, e.props); return r; };
  const hv = P.L === compare.head ? flat(P.L, P.id) : Q ? flat(Q.L, Q.id) : {}, bv = P.L === compare.base ? flat(P.L, P.id) : Q ? flat(Q.L, Q.id) : {};
  const keys = [...new Set([...Object.keys(hv), ...Object.keys(bv)])].sort((a, b) => (ATTRS.includes(a) ? 0 : 1) - (ATTRS.includes(b) ? 0 : 1) || a.localeCompare(b));
  const diff = keys.filter(x => String(hv[x] ?? '') !== String(bv[x] ?? '')), show = cxAll ? keys : diff;
  h += '<p class="mute" style="margin:2px 0 6px">' + esc(nameOf(P.L, P.id)) + ' · ' + (o || P.L === compare.base ? '' : 'only in V' + compare.head.n + ' · ') + (Q || P.L === compare.head ? '' : 'only in V' + compare.base.n + ' · ') + diff.length + ' different</p>' +
    '<label class="chk"><input type="checkbox" id="cxall"' + (cxAll ? ' checked' : '') + '> Show all properties</label>' +
    '<table class="cxt"><tr><th>Property</th><th>V' + compare.base.n + '</th><th>V' + compare.head.n + '</th></tr>' + show.map(x => { const d = String(hv[x] ?? '') !== String(bv[x] ?? ''); return '<tr' + (d ? ' class="d"' : '') + '><td>' + esc(x) + '</td><td>' + esc(String(bv[x] ?? '—')) + '</td><td>' + esc(String(hv[x] ?? '—')) + '</td></tr>'; }).join('') + '</table>' + (show.length ? '' : '<p class="mute">No property differences.</p>');
  cxDiff.innerHTML = h;
}
cxDiff.addEventListener('click', e => { if (e.target.closest('[data-cxd]')) { cxDiff.hidden = true; $('cx-diff').classList.remove('on'); } });
cxDiff.addEventListener('change', e => { if (e.target.id === 'cxall') { cxAll = e.target.checked; renderCxDiff(); } });
$('cx-diff').onclick = () => { if (!cmpPanel.hidden) cmpOpen(false); cxDiff.hidden = !cxDiff.hidden; $('cx-diff').classList.toggle('on', !cxDiff.hidden); renderCxDiff(); };
{ const f = setSel; setSel = function (...a) { const r = f(...a); if (!cxDiff.hidden) renderCxDiff(); return r; }; }
$('cx-copy').onclick = () => { if (!compare) return; const rows = cxRows(), by = s => rows.filter(r => r.st === s);
  const t = 'Comparison of ' + (compare.head.doc.name || '') + ' V' + compare.head.n + ' against V' + compare.base.n + ' (IFC Library):\n' +
    ['added', 'changed', 'removed'].map(s => { const l = by(s); return s[0].toUpperCase() + s.slice(1) + ': ' + l.length + (l.length ? '\n' + l.slice(0, 150).map(r => '- ' + r.name + ' (' + r.cls + ', GUID ' + r.g + ')' + (r.why ? ': ' + r.why : '')).join('\n') + (l.length > 150 ? '\n- …and ' + (l.length - 150) + ' more' : '') : ''); }).join('\n');
  copyText(t, 'Summary copied — paste it in a chat with Claude'); };
cxUI();


/* ================= liquid glass, round 14: the 3D view runs behind the top bar and the docked side panel (css/tools.css), so the glass has the model behind it.
   The camera keeps the area it framed before (the stage below the top bar) as its frame with setViewOffset, so zoom to fit, picking, pins,
   sketches and the site photo line up exactly as they did; the canvas only adds the strips under the glass. ================= */
function lgFit() {
  const C = cv.getBoundingClientRect(), S = stage.getBoundingClientRect(), bh = parseFloat(getComputedStyle(stage).getPropertyValue('--barh')) || 0;
  const F = {x: S.left, y: S.top + (barEl && !barEl.hidden ? bh : 0), w: S.width, h: S.height - (barEl && !barEl.hidden ? bh : 0)};
  const same = Math.abs(C.left - F.x) < 1 && Math.abs(C.top - F.y) < 1 && Math.abs(C.width - F.w) < 1 && Math.abs(C.height - F.h) < 1;
  if (!C.width || !C.height || F.w < 2 || F.h < 2 || same) { if (camera.view?.enabled) { camera.clearViewOffset(); camera.aspect = C.width / Math.max(C.height, 1); camera.updateProjectionMatrix(); } return; }
  camera.aspect = F.w / F.h; camera.setViewOffset(F.w, F.h, C.left - F.x, C.top - F.y, C.width, C.height); camera.updateProjectionMatrix();
}
{ const f = window.__rescale; window.__rescale = () => { lgFit(); f?.(); }; }
ro.observe(cv); new ResizeObserver(() => resize()).observe(barEl);
{ const f = applyGlass; applyGlass = function () { f(); requestAnimationFrame(() => resize()); }; }
requestAnimationFrame(() => resize());
