'use strict';
/* comments/markup-bar.js: markups on viewpoints (a draw bar over the 3D view, a Markup button on each viewpoint)
   and the markup a comment carries. The strokes themselves are drawn by comments/sketch.js (R3.sk). */

let mkbEl = null, mkbFor = null, mkbSig = '', mkbTxt = null;

const MKB_TOOLS = [
  ['sel', 'Pick a mark: drag it to move it, Delete removes it', '<path d="M5 3l14 8-6 1.5L10 19z"/>'],
  ['pen', 'Pen: draw freehand', '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'],
  ['hl', 'Highlighter: a wide see-through stroke', '<path d="M9 15l-4 4h6l2-2"/><path d="M9 15l8-8 3 3-8 8z"/>'],
  ['line', 'Line: drag from one end to the other', '<path d="M5 19L19 5"/>'],
  ['arrow', 'Arrow: drag from the tail to the point', '<path d="M5 19L19 5"/><path d="M10 5h9v9"/>'],
  ['rect', 'Rectangle: drag a box', '<rect x="4" y="6" width="16" height="12" rx="1"/>'],
  ['ellipse', 'Ellipse: drag a box', '<ellipse cx="12" cy="12" rx="8.5" ry="6"/>'],
  ['cloud', 'Revision cloud: drag a box', '<path d="M7 18a4 4 0 0 1-.6-7.9 5.5 5.5 0 0 1 10.7-1.4A4.6 4.6 0 0 1 17.4 18z"/>'],
  ['text', 'Text: click where it goes, type, press Enter', '<path d="M5 6h14"/><path d="M12 6v13"/>'],
  ['leader', 'Leader text: drag from the point to where the text goes, then type', '<path d="M4 20l7-7"/><path d="M4 20l1-4M4 20l4-1"/><path d="M13 9h7"/><path d="M13 13h5"/>']];
const MKB_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg>';

function wire_comments_markup_bar() {
  mkbEl = r3Float('mkbar', 'mkbset');
  /* one set of controls for the Markup bar over the view and the Sketch panel (Review > Sketch); both use data-mkb */
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-mkb]'); if (b && !b.disabled) mkbAct(b.dataset.mkb, b); });
  /* colour and width also restyle the picked mark */
  const pk = () => R3.sk.pick != null ? R3.sk.strokes[R3.sk.pick] : null;
  document.addEventListener('change', e => { if (e.target.dataset?.mkbc != null) { R3.sk.color = e.target.value; const s = pk(); if (s) { skSnap(); s.c = R3.sk.color; } r3SkDraw(); mkbRender(true); } });
  document.addEventListener('input', e => { if (e.target.dataset?.mkbw != null) { R3.sk.width = +e.target.value; const s = pk(); if (s) { s.w = R3.sk.width; r3SkDraw(); } } });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || mkbTxt || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    if (mkbEl.hidden) { if (R3.sk.tool !== 'off') { e.preventDefault(); e.stopImmediatePropagation(); r3SkSetTool('off'); r3Rerender('sketch'); } return; }   // Sketch panel: Esc stops drawing
    e.preventDefault(); e.stopImmediatePropagation(); mkbClose();
  }, true);
  addEventListener('pointerup', () => { if (!mkbEl.hidden) setTimeout(() => mkbRender(), 60); }, true);
  $('mkup')?.addEventListener('click', () => mkbEl.hidden ? mkbOpen() : mkbClose());
  pvOn('click', e => {
    const b = e.target.closest('[data-vmk]'); if (!b || e.currentTarget.id !== 'p-vp') return;
    e.stopImmediatePropagation(); e.preventDefault(); mkbOpenView(b.closest('[data-v]')?.dataset.v);
  }, true);
}

/* the saved viewpoint that is open now, if any */
const mkbCurView = () => currentView && savedViews.some(x => x.id === currentView.id) ? currentView.id : null;

function mkbAct(a, b) {
  if (mkbEl.hidden && (a === 'save' || a === 'rm')) mkbFor = mkbCurView();   // from the Sketch panel: the open viewpoint
  if (a.startsWith('t:')) { const t = a.slice(2); r3SkSetTool(R3.sk.tool === t && mkbEl.hidden ? 'off' : t); }
  else if (a === 'off') r3SkSetTool('off');
  else if (a === 'undo') skUndo();
  else if (a === 'del') return skDelPick();
  else if (a === 'clear') { if (R3.sk.strokes.length) skSnap(); R3.sk.strokes = []; R3.sk.pick = null; R3.sk.hiddenByMove = false; R3.sk.fromView = null; }
  else if (a === 'back') r3SkBack();
  else if (a === 'png') return r3SkPng();
  else if (a === 'bar') return mkbOpen();
  else if (a === 'save') return mkbSave();
  else if (a === 'rm') return mkbRemove(b);
  else if (a === 'cmt') { if (!sel.size) return toast('Select the items to comment on first, then press Comment'); compose(); return; }
  else if (a === 'done') return mkbClose();
  r3SkDraw(); r3Rerender('sketch'); mkbRender(true);
}

/* the strokes in the form viewpoints and comments store them */
function skData() {
  return {strokes:R3.sk.strokes.slice(0, 400).map(s => ({...s, pts:s.pts.slice(0, 2000).map(p => [+p[0].toFixed(4), +p[1].toFixed(4)])})),
    cam:R3.sk.cam || r3SkCam(), aspect:+(stage.clientWidth / Math.max(1, stage.clientHeight)).toFixed(4)};
}

/* show a stored markup (from a viewpoint or a comment) on the view */
function skShow(s, from) {
  if (!s?.strokes?.length) return false;
  R3.sk.strokes = s.strokes.map(x => ({...x, pts:x.pts.map(p => [...p])})); R3.sk.undo = []; R3.sk.pick = null; R3.sk.cam = s.cam; R3.sk.fromView = from; R3.sk.hiddenByMove = !r3SkSameCam(s.cam);
  r3SkDraw(); r3Rerender('sketch'); return true;
}

const mkbView = () => mkbFor ? savedViews.find(x => x.id === mkbFor) || null : null;

function mkbOpen(id) {
  if (!views.length) return toast('Open a model first');
  mkbFor = id || mkbCurView();
  if (R3.sk.tool === 'off') r3SkSetTool('pen');
  mkbEl.hidden = false; mkbRender(true); r3Rerender('sketch');
}

function mkbClose() { mkbTxtEnd(false); r3SkSetTool('off'); mkbEl.hidden = true; r3SkDraw(); r3Rerender('sketch'); }

/* Markup on a viewpoint row: open the viewpoint, then draw on it */
function mkbOpenView(id) {
  const v = savedViews.find(x => x.id === id); if (!v) return;
  if (currentView?.id === id && (!v.camera?.pos || r3SkSameCam(v.camera))) return mkbOpen(id);
  if (location.hash.slice(1) === id) route(true); else location.hash = id;
  const t0 = Date.now(), wait = () => { if (currentView?.id === id) return setTimeout(() => mkbOpen(id), 700); if (Date.now() - t0 < 15000) setTimeout(wait, 150); };
  wait();
}

async function mkbSave() {
  if (!R3.sk.strokes.length) return toast('Draw something first');
  if (R3.sk.hiddenByMove) return toast('The view moved: go back to the markup view first');
  const v = mkbView();
  if (!v) { await vpQuickSave(vpTarget()); mkbFor = currentView?.id || null; R3.sk.fromView = currentView?.name || null; return mkbRender(true); }
  if (!ensureDb()) return;
  const sk = skData(), moved = !v.camera?.pos || !r3SkSameCam(v.camera), cam = {...(v.camera || {}), pos:sk.cam.pos, target:sk.cam.target};
  try {
    await db.doc('views/' + v.id).update({sketch:sk, ...(moved ? {camera:cam} : {}), updatedAt:nowISO()});
    v.sketch = sk; if (moved) v.camera = cam; if (currentView?.id === v.id) { currentView.sketch = sk; if (moved) currentView.camera = cam; }
    R3.sk.fromView = v.name; toast('Markup saved in “' + v.name + '”' + (moved ? ' (its camera now matches the markup)' : '')); renderView(); mkbRender(true); r3Rerender('sketch');
  } catch (err) { toast('Could not save the markup: ' + err.message); }
}

async function mkbRemove(b) {
  const v = mkbView(); if (!v?.sketch || !ensureDb()) return;
  if (b && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again'; return; }
  try {
    await db.doc('views/' + v.id).update({sketch:null, updatedAt:nowISO()}); v.sketch = null; if (currentView?.id === v.id) currentView.sketch = null;
    R3.sk.strokes = []; R3.sk.undo = []; R3.sk.pick = null; R3.sk.hiddenByMove = false; R3.sk.fromView = null; r3SkDraw(); r3Rerender('sketch'); renderView(); mkbRender(true); toast('Markup removed from “' + v.name + '”');
  } catch (err) { toast('Could not remove it: ' + err.message); }
}

/* the bar redraws only when something it shows changes (r3SkDraw calls this on every stroke move) */
function mkbRender(force) {
  if (!mkbEl || mkbEl.hidden) return;
  const v = mkbView(), sig = [R3.sk.strokes.length, R3.sk.pick, (R3.sk.undo || []).length, R3.sk.hiddenByMove, R3.sk.tool, R3.sk.color, mkbFor, !!v?.sketch, sel.size].join('|');
  if (!force && sig === mkbSig) return; mkbSig = sig;
  mkbEl.innerHTML = '<div class="mkbhd"><b>Markup</b><span class="mute">' + (v ? 'on viewpoint “' + esc(v.name) + '”' : 'saves as a new viewpoint') + '</span><button class="ic" data-mkb="done" title="Stop drawing (Esc)" aria-label="Close markup">✕</button></div>' + mkbBody(v, false);
}

/* the controls the bar and the Sketch panel share: tools, colour, width, then Undo, Clear, picture, Comment, Save */
function mkbBody(v, panel) {
  const n = R3.sk.strokes.length, ok = n && !R3.sk.hiddenByMove, nu = n || (R3.sk.undo || []).length, pk = R3.sk.pick != null && R3.sk.strokes[R3.sk.pick];
  const tb = ([t, tip, p]) => '<button class="ic' + (R3.sk.tool === t ? ' on' : '') + '" data-mkb="t:' + t + '" title="' + esc(tip + (panel && R3.sk.tool === t ? ' (click again to stop drawing)' : '')) + '" aria-pressed="' + (R3.sk.tool === t) + '"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg></button>';
  return '<div class="mkbrow">' + MKB_TOOLS.map(tb).join('') + '<span class="mkbsep"></span>' +
    '<input type="color" data-mkbc value="' + esc(R3.sk.color) + '" title="Markup colour" aria-label="Markup colour">' +   // the app's palette pop-up (colours/palette.js)
    '<input data-mkbw type="range" min="1" max="10" value="' + R3.sk.width + '" title="Line width" aria-label="Line width"></div>' +
    (R3.sk.hiddenByMove ? '<div class="mkbrow mute">The view moved, so the markup is hidden. <button data-mkb="back">Back to markup view</button></div>' : '') +
    '<div class="mkbrow"><button data-mkb="undo"' + (nu ? '' : ' disabled') + '>Undo</button>' + (pk ? '<button data-mkb="del" title="Remove the picked mark (Delete)">Delete mark</button>' : '') + '<button data-mkb="clear"' + (n ? '' : ' disabled') + '>Clear</button>' +
    '<button class="ic" data-mkb="png" title="Export a picture of the view with the markup" aria-label="Export picture"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg></button>' +
    (v?.sketch ? '<button class="danger" data-mkb="rm" title="Delete the markup stored in this viewpoint">Remove from viewpoint</button>' : '') + '<span style="flex:1"></span>' +
    '<button data-mkb="cmt" title="' + (sel.size ? 'Comment on the ' + sel.size + ' selected item' + (sel.size === 1 ? '' : 's') + ', with this markup' : 'Select items first to comment on them with this markup') + '">Comment' + (sel.size ? ' (' + sel.size + ')' : '') + '</button>' +
    '<button class="on" data-mkb="save"' + (ok ? '' : ' disabled') + '>' + (v ? 'Save to viewpoint' : 'Save as viewpoint') + '</button></div>';
}

/* text tool: a box at the click point; Enter places the text, Esc cancels */
function mkbTxtAt(p, e, lead) {
  mkbTxtEnd(true);
  const r = stage.getBoundingClientRect(), i = document.createElement('input');
  i.className = 'mkbtxt'; i.placeholder = 'Type, then Enter'; i.style.left = (e.clientX - r.left) + 'px'; i.style.top = (e.clientY - r.top - 14) + 'px'; i.style.color = R3.sk.color;
  stage.appendChild(i); mkbTxt = {i, p, lead};
  i.addEventListener('keydown', k => { if (k.key === 'Enter') { k.preventDefault(); mkbTxtEnd(true); } else if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); mkbTxtEnd(false); } });
  i.addEventListener('blur', () => setTimeout(() => mkbTxtEnd(true), 0));
  i.addEventListener('pointerdown', k => k.stopPropagation());
  setTimeout(() => i.focus({preventScroll:true}), 30);
}

function mkbTxtEnd(keep) {
  const t = mkbTxt; if (!t) return; mkbTxt = null; const s = t.i.value.trim(); t.i.remove();
  if (keep && s) { R3.sk.text = s; skSnap(); R3.sk.strokes.push(t.lead ? {...t.lead, text:s} : {t:'text', c:R3.sk.color, w:R3.sk.width, pts:[t.p], text:s}); }
  r3SkDraw(); r3Rerender('sketch');
}

/* the viewpoint row gets a Markup button; it is filled in when the viewpoint holds a markup */
function vpMkBtn(v) {
  const n = v.sketch?.strokes?.length || 0;
  return '<button class="ic vpmk' + (n ? ' has' : '') + '" data-vmk title="' + (n ? 'Markup: ' + n + ' mark' + (n === 1 ? '' : 's') + ' saved. Open the viewpoint and edit them' : 'Add a markup: open this viewpoint and draw on it') + '" aria-label="Markup">' + MKB_ICON + (n ? '<em>' + n + '</em>' : '') + '</button>';
}
