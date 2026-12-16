'use strict';
/* core/undo.js: undo / redo */

const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;

/* ================= undo / redo (visibility, sections, measurements, on-screen moves, colour overrides) ================= */
const UND = {st:[], rd:[], last:null, lastS:'', busy:false, t:0, vsig:''};

function undoSnap() {
  return {hid:[...hidden], iso:isoSet ? [...isoSet] : null, cls:[...classes].filter(([, c]) => c.on === false).map(([n]) => n),
    secs:sections.map(x => ({name:x.name, kind:x.kind, n:x.n.toArray().map(v => +v.toFixed(9)), d:+(+x.d).toFixed(9), on:x.on, color:x.color || null, ...(x.box ? {box:x.box, axis:x.axis} : {})})),
    mk:markups.map(m => { const {id, ...r} = m; return r; }), mv:[...moves].map(([k, v]) => [k, v.W.toArray(), v.rot || 0, v.rots || [], v.c0?.toArray ? v.c0.toArray() : null, v.sc || []]),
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

function wire_core_undo() {
  for (const ev of ['pointerup', 'keyup', 'change', 'click']) addEventListener(ev, undoSoon, true);
  setInterval(undoCheck, 2500);
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || typing()) return; const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); redo(); }
  }, true);
}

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
      for (const [k, W, rot, rots, c0, sc] of s.mv) { const m = meshByKey.get(k); if (!m) continue; const mv = {W:new THREE.Matrix4().fromArray(W), rot, rots:[...rots], sc:[...(sc || [])], c0:c0 ? new THREE.Vector3(...c0) : m.userData.wb.getCenter(new THREE.Vector3())}; moves.set(k, mv); setMeshMatrix(m, mv.W); }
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

const visibleViewKeys = () => [...meshByKey.values()].filter(m => m.visible && m.userData.L.role === 'view').map(m => m.userData.key);
