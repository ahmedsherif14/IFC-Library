'use strict';
/* core/hooks.js: hooks run after scene changes and when comments load */

let upgradesAfterScene = upgradesAfterScene_0;

/* ================= hooks into scene changes and saved views ================= */
let lastLookProj = null, lastFrameDoc = null, viewExtrasPending = null;

function upgradesAfterScene_0() {
  for (const k of [...moves.keys()]) if (!meshByKey.has(k)) moves.delete(k);
  const p = projOf();
  if (p !== lastLookProj) { lastLookProj = p; const s = store.get('look.' + p, null); lookChosen = s != null; lookSel = s ?? (profiles().find(x => x.auto && x.project === p)?.id || ''); lkDraft = null; matLocal = null; }
  const did = active?.doc.id || null;
  if (viewExtrasPending && viewExtrasPending !== currentView) viewExtrasPending = null;
  if (did !== lastFrameDoc && !viewExtrasPending) { lastFrameDoc = did; setFrame(did ? store.get('frame.' + did, {rx:0, ry:0, rz:0}) : {rx:0, ry:0, rz:0}, false); }
  if (!views.length) { $('frtag').hidden = true; $('frpanel').hidden = true; $('mvpanel').hidden = true; }
  scheduleLooks(); updateSelUI();
}

function viewExtras_0() { return {proj:projMode, ortho, frame:{...frame}, look:(lookSel.startsWith('p:') || profiles().some(p => p.id === lookSel)) ? lookSel : ''}; }

function applyViewExtras_0(v) {
  if (v.proj) { projMode = v.proj; store.set('proj', projMode); $('proj').value = projMode; }
  if (v.ortho != null) setOrtho(v.ortho); else if (v.proj) setOrtho(v.proj === 'ortho');
  viewExtrasPending = null; lastFrameDoc = active?.doc.id || null;
  setFrame(v.frame || (lastFrameDoc ? store.get('frame.' + lastFrameDoc, {rx:0, ry:0, rz:0}) : {rx:0, ry:0, rz:0}), false);
  if (v.look != null) { lookSel = v.look; lookChosen = true; lkDraft = null; scheduleLooks(); }
}

function extrasAfterScene() {
  for (const k of [...xpl.keys()]) if (!meshByKey.has(k)) xpl.delete(k);
  for (const s of [seqHide, seqMat]) for (const k of [...s.keys()]) if (!meshByKey.has(k)) s.delete(k);
  if (seqSt && !views.length) seqStop();
  if (walk && !views.length) stopWalk();
  if (clashRes) clashRes.rows = clashRes.rows.filter(x => meshByKey.has(x.a) && meshByKey.has(x.b));
  if (compare && !compare.pdone) { try { compareProps(); renderBanner(); } catch (err) { console.warn(err); } }
  qtoRes = null; renderMore(); if (!$('sbs').hidden) { sbHead(); sbDraw(); }
}

function extrasComments() {
  renderMore(); sbDraw();
  if (location.hash.slice(1).startsWith('c-') || location.hash.slice(1).startsWith('sel-')) route();
}

function applyViewExtras_1(v) { const f = applyViewExtras_0;
  f(v); if (v._keepSec) { applyPlanes(); sheets3D(); return; }
  (v.sections || []).forEach((x, i) => { if (x.color && sections[i]) sections[i].color = x.color; });
  shLink.clear(); for (const x of v.sheetLinks || []) { const sec = sections[x.sec]; if (sec) shLink.set(x.sheet, {sec, n0:V(x.n0), d0:x.d0, piv:V(x.piv), B:new THREE.Matrix4().fromArray(x.B)}); }
  applyPlanes(); sheets3D();
}

function upgradesAfterScene_1(...a) { const f = upgradesAfterScene_0; const r = f.apply(this, a); for (const k of [...gridCache.keys()]) if (!views.some(L => L.k === k)) gridCache.delete(k); gridsDirty(); return r; }

function wire_core_hooks() {
  upgradesAfterScene = upgradesAfterScene_1;
}

function upgradesAfterScene_2(...a) { const f = upgradesAfterScene_1; const r = f.apply(this, a); triN = triCount(); return r; }

function wire_core_hooks_2() {
  upgradesAfterScene = upgradesAfterScene_2;
}

function applyViewExtras(v) { const f = applyViewExtras_1;
  f(v); const s = currentView?.sketch;
  if (s?.strokes?.length) { R3.sk.strokes = s.strokes.map(x => ({...x, pts:x.pts.map(p => [...p])})); R3.sk.cam = s.cam; R3.sk.fromView = currentView.name; R3.sk.hiddenByMove = !r3SkSameCam(s.cam); }
  else if (R3.sk.fromView) { R3.sk.strokes = []; R3.sk.fromView = null; R3.sk.hiddenByMove = false; }
  r3SkDraw(); r3Rerender('sketch');
}

function upgradesAfterScene_3() { const f = upgradesAfterScene_2; f(); for (const k of [...r3Over.keys()]) if (!meshByKey.has(k)) r3Over.delete(k); r3LocSoon(); r3TakeoffBox(); r3SkDraw(); }

function wire_core_hooks_3() {
  upgradesAfterScene = upgradesAfterScene_3;
}

function viewExtras(...a) { const f = viewExtras_0; const r = f(...a); r.frame = {...projFrame}; return r; }
