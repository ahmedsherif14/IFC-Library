'use strict';
/* core/undo.js: undo / redo */

const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;

/* ================= undo / redo =================
   One list of steps. Most steps come from comparing snapshots of the state below (taken after clicks, keys and
   every 2.5 s): visibility, class filters, selection, sections, measurements, on-screen moves, colour overrides.
   Other tools add their own steps with pushUndo(label, undoFn, redoFn). Opening or closing a model keeps the list;
   a step only touches items of models that are open. */
const UND = {st:[], rd:[], last:null, lastS:'', busy:false, t:0, vsig:'', selHist:[], selBack:false};

function undoSnap() {
  return {hid:[...hidden], iso:isoSet ? [...isoSet] : null, cls:[...classes].filter(([, c]) => c.on === false).map(([n]) => n), sel:[...sel],
    secs:sections.map(x => ({name:x.name, kind:x.kind, n:x.n.toArray().map(v => +v.toFixed(9)), d:+(+x.d).toFixed(9), on:x.on, color:x.color || null, ...(x.box ? {box:x.box, axis:x.axis} : {})})),
    mk:markups.map(m => { const {id, ...r} = m; return r; }), mv:[...moves].map(([k, v]) => [k, v.W.toArray(), v.rot || 0, v.rots || [], v.c0?.toArray ? v.c0.toArray() : null]),
    ov:JSON.stringify(typeof ovItems === 'function' ? ovItems() : {})};
}

/* what changed between two snapshots, for the toast and the button tooltip */
const UNDO_NAMES = {sel:'selection', hid:'hide / show', iso:'isolate', cls:'class filter', secs:'sections', mk:'measurements', mv:'move', ov:'colours'};

function undoWhat(a, b) {
  if (!a || !b) return '';
  const k = Object.keys(UNDO_NAMES).filter(f => JSON.stringify(a[f]) !== JSON.stringify(b[f]));
  return k.length === 1 ? UNDO_NAMES[k[0]] : k.filter(f => f !== 'sel').map(f => UNDO_NAMES[f]).join(', ');
}

const undoTake = () => { const s = undoSnap(); return [s, JSON.stringify(s)]; };

function undoAdd(step) { UND.st.push(step); if (UND.st.length > 100) UND.st.shift(); UND.rd = []; }

function undoCheck() {
  if (UND.busy || !views.length) return;
  const vs = views.map(L => L.k).join(',');
  if (vs !== UND.vsig) { UND.vsig = vs; [UND.last, UND.lastS] = undoTake(); return undoUI(); } /* a model opened or closed: new starting point, history kept */
  const [s, j] = undoTake(); if (j === UND.lastS) return;
  if (UND.last) {
    if (JSON.stringify(UND.last.sel) !== JSON.stringify(s.sel)) { if (!UND.selBack && UND.last.sel.length) { UND.selHist.push(UND.last.sel); if (UND.selHist.length > 30) UND.selHist.shift(); try { renderSelPanel(); } catch {} } UND.selBack = false; }
    undoAdd({label:undoWhat(UND.last, s), from:UND.last, to:s});
  }
  UND.last = s; UND.lastS = j; undoUI();
}

const undoSoon = () => { clearTimeout(UND.t); UND.t = setTimeout(undoCheck, 300); };

/* for other tools: call right after your change. undoFn puts it back, redoFn does it again. Any change of the
   snapshot state made at the same time (sections, moves, ...) joins this step, so it is never undone twice. */
function pushUndo(label, undoFn, redoFn) {
  if (UND.busy) return;
  const [s, j] = undoTake(), from = UND.last && j !== UND.lastS ? UND.last : null;
  undoAdd({label, from, to:from ? s : null, undo:undoFn, redo:redoFn});
  UND.last = s; UND.lastS = j; undoUI();
}

function wire_core_undo() {
  for (const ev of ['pointerup', 'keyup', 'change', 'click']) addEventListener(ev, undoSoon, true);
  setInterval(undoCheck, 2500);
  addEventListener('keydown', e => {
    if (typing()) return; const k = e.key.toLowerCase();
    if (k === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && views.length && !$('lb')?.open && !$('shdlg')?.open) { e.preventDefault(); return selPrev(); }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); redo(); }
  }, true);
}

function undoRestore(s) {
  hidden = new Set(s.hid.filter(k => meshByKey.has(k)));
  const iso = s.iso ? s.iso.filter(k => meshByKey.has(k)) : null; isoSet = iso?.length ? new Set(iso) : null;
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
  applyVis();
  const want = (s.sel || []).filter(k => meshByKey.has(k));
  if (want.length !== sel.size || want.some(k => !sel.has(k))) setSel(want); else updateSelUI();
}

function undoRun(step, back) {
  UND.busy = true;
  try {
    if (back) { try { step.undo?.(); } catch (err) { console.warn('undo', step.label, err); } if (step.from) undoRestore(step.from); }
    else { if (step.to) undoRestore(step.to); try { step.redo?.(); } catch (err) { console.warn('redo', step.label, err); } }
  } finally { UND.busy = false; [UND.last, UND.lastS] = undoTake(); undoUI(); }
}

function undo() { undoCheck(); const p = UND.st.pop(); if (!p) return toast('Nothing to undo'); undoRun(p, true); UND.rd.push(p); undoUI(); toast('Undone' + (p.label ? ': ' + p.label : '')); }

function redo() { undoCheck(); const n = UND.rd.pop(); if (!n) return toast('Nothing to redo'); undoRun(n, false); UND.st.push(n); undoUI(); toast('Redone' + (n.label ? ': ' + n.label : '')); }

/* Select previous (P): step back through earlier selections; it is a selection change, so Ctrl+Z undoes it too */
function selPrev() {
  undoCheck();
  while (UND.selHist.length) {
    const ks = UND.selHist.pop().filter(k => meshByKey.has(k)); if (!ks.length) continue;
    UND.selBack = true; setSel(ks); undoCheck(); toast('Previous selection: ' + ks.length + ' item' + (ks.length === 1 ? '' : 's')); return;
  }
  toast('No earlier selection');
}

function undoUI() {
  const u = $('h-undo'), r = $('h-redo'), a = UND.st[UND.st.length - 1], b = UND.rd[UND.rd.length - 1];
  if (u) { u.disabled = !a; u.title = 'Undo' + (a?.label ? ': ' + a.label : '') + ' (Ctrl+Z)'; }
  if (r) { r.disabled = !b; r.title = 'Redo' + (b?.label ? ': ' + b.label : '') + ' (Ctrl+Y)'; }
}

const visibleViewKeys = () => [...meshByKey.values()].filter(m => m.visible && m.userData.L.role === 'view').map(m => m.userData.key);
