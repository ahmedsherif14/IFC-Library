'use strict';
/* model/tree.js: classes and the model tree */

/* ================= classes + tree ================= */
/* IFC class names for display in their schema spelling (IfcBuildingStorey, not IfcBuildingstorey); keys and saved values keep prettyClass */
let clsCase = null;
function clsNice(s) {
  s = String(s || ''); if (!/^ifc/i.test(s)) return s;
  if (!clsCase) { clsCase = new Map(); for (const ns of ['IFC2X3', 'IFC4', 'IFC4X3']) for (const k of Object.keys(window.WebIFC?.[ns] || {})) if (/^Ifc/.test(k)) clsCase.set(k.toUpperCase(), k); }
  return clsCase.get(s.toUpperCase()) || s;
}

function renderClasses() {
  const rows = [...classes].sort((a,b) => b[1].n - a[1].n);
  $('p-cls').innerHTML = rows.length ? rows.map(([c,o]) => '<div class="cls"><input type="checkbox" aria-label="Show ' + esc(c) + '" data-c="' + esc(c) + '"' + (o.on ? ' checked' : '') + '><span>' + esc(clsNice(c)) + '</span><em>' + o.n + '</em><button class="ic" data-pick="' + esc(c) + '" title="Select all of this class">Select</button></div>').join('') : '<p class="mute">Open a model to toggle IFC classes.</p>';
}

function wire_model_tree() {
  $('p-cls').addEventListener('change', e => { const c = classes.get(e.target.dataset.c); if (c) { c.on = e.target.checked; applyVis(); } });
  $('p-cls').addEventListener('click', e => { const c = e.target.dataset.pick; if (c) setSel([...meshByKey.values()].filter(m => m.visible && m.userData.cls === c && m.userData.L.role === 'view').map(m => m.userData.key), e.ctrlKey || e.metaKey ? 'add' : 'replace'); });
  $('p-tree').addEventListener('click', e => {
    treeClick = true;
    const t = e.target, li = t.closest('li'); if (!li) return; const ent = treeIdx.get(li.dataset.n); if (!ent) return;
    if (t.dataset.t !== undefined) { const ul = li.querySelector(':scope>ul'); if (!ul) return; if (ul.dataset.lazy !== undefined) { ul.innerHTML = (ent.n.children || []).map(k => treeNode(ent.L, k, 9)).join(''); delete ul.dataset.lazy; updateSelUI(); } ul.hidden = !ul.hidden; t.textContent = ul.hidden ? '▸' : '▾'; }
    else if (t.dataset.only !== undefined) { isoSet = new Set(descendants(ent.L, ent.n)); applyVis(); fitAll(); }
    else if (t.dataset.key || t.dataset.mk) { const ks = descendants(ent.L, ent.n); setSel(ks, e.ctrlKey || e.metaKey ? 'add' : e.shiftKey ? 'remove' : 'replace'); if (ks.length) fitSel(); }
  });
}

let treeIdx = new Map(), treeFor = null, treeParent = new Map();

/* the tree shows every model in the view, each under its own model row; node keys are "<model key>:<expressID>" */
const treeModels = () => views.filter(v => v.role === 'view');

const descendants = (L, n) => { const out = []; const w = x => { if (L.meshes.has(x.expressID)) out.push(keyOf(L, x.expressID)); (x.children || []).forEach(w); }; w(n); return out; };

function treeNode(L, n, depth) {
  const kids = n.children || [], open = depth < 3 && kids.length <= 60, tk = keyOf(L, n.expressID); treeIdx.set(tk, {L, n});
  return '<li data-n="' + tk + '"><div>' + (kids.length ? '<button class="tg" data-t aria-label="Expand">' + (open ? '▾' : '▸') + '</button>' : '<span style="width:20px;flex:none"></span>') +
    '<span class="nm" data-key="' + tk + '" title="' + esc(treeLabel(L, n)) + '">' + esc(treeLabel(L, n)) + '</span><span class="ty">' + esc(clsNice(n.type)) + (kids.length ? ' · ' + kids.length : '') + '</span>' +
    (kids.length ? '<button class="tg" data-only title="Show only this">◎</button>' : '') + '</div>' +
    (kids.length ? '<ul' + (open ? '' : ' hidden data-lazy') + '>' + (open ? kids.map(k => treeNode(L, k, depth+1)).join('') : '') + '</ul>' : '') + '</li>';
}

async function renderTree() {
  const pane = $('p-tree'), ms = treeModels();
  if (!ms.length) { treeFor = null; pane.innerHTML = '<p class="mute">Open a model to browse its spatial structure.</p>'; return; }
  const sig = ms.map(L => L.k).join(','); locBackground(); if (treeFor === sig) return treeTags(); treeFor = sig;
  pane.innerHTML = '<p class="mute">Reading structure…</p>'; treeIdx = new Map(); treeParent = new Map();
  let h = '';
  for (const L of ms) {
    try {
      const root = await ifc.properties.getSpatialStructure(L.modelID, false); if (treeFor !== sig) return;
      const walk = n => (n.children || []).forEach(c => { treeParent.set(keyOf(L, c.expressID), keyOf(L, n.expressID)); walk(c); }); walk(root);
      const mk = L.k + ':M'; treeIdx.set(mk, {L, n: {expressID: -1, children: [root]}}); treeParent.set(keyOf(L, root.expressID), mk);
      h += '<li data-n="' + mk + '" class="tmod"><div><button class="tg" data-t aria-label="Expand">▾</button><span class="nm" data-mk="' + mk + '" title="Select the whole model">' + esc(labelOf(L)) + '</span>' + '<span class="ty tvis">' + (L.visible ? '' : 'hidden') + '</span>' + '<button class="tg" data-only title="Show only this model">◎</button></div><ul>' + treeNode(L, root, ms.length > 1 ? 1 : 0) + '</ul></li>';
    } catch (err) { h += '<li><div><span class="mute">' + esc(labelOf(L)) + ': could not read its structure (' + esc(err.message) + ')</span></div></li>'; }
  }
  if (treeFor !== sig) return;
  pane.innerHTML = '<div class="tree"><ul>' + h + '</ul></div>'; updateSelUI(); revealSoon();
}

/* the "hidden" tag on each model row follows the model's eye in Models without rebuilding the tree */
function treeTags() {
  for (const li of $('p-tree').querySelectorAll('li.tmod')) { const L = treeIdx.get(li.dataset.n)?.L, tg = li.querySelector(':scope>div>.tvis'); if (L && tg) tg.textContent = L.visible ? '' : 'hidden'; }
}

let revealT = 0, treeClick = false;

function revealSoon() { cancelAnimationFrame(revealT); revealT = requestAnimationFrame(revealInTree); }

function openTreeNode(li) {
  const ul = li.querySelector(':scope>ul'); if (!ul) return;
  if (ul.dataset.lazy !== undefined) { const e = treeIdx.get(li.dataset.n); ul.innerHTML = (e.n.children || []).map(k => treeNode(e.L, k, 9)).join(''); delete ul.dataset.lazy; }
  ul.hidden = false; const tg = li.querySelector(':scope>div>[data-t]'); if (tg) tg.textContent = '▾';
}

function revealInTree() {
  if (!treeFor) return;
  const pane = $('p-tree'), keys = [...sel].filter(k => treeParent.has(k) || treeIdx.has(k)).slice(0, 150);
  for (const k of keys) {
    const chain = []; let p = k; while (treeParent.has(p)) { p = treeParent.get(p); chain.unshift(p); }
    for (const a of chain) { const li = pane.querySelector('li[data-n="' + a + '"]'); if (li) openTreeNode(li); }
  }
  updateSelUI();
  $('treenote').textContent = sel.size > 1 ? sel.size + ' selected · highlighted below' : '';
  if (!treeClick && !pane.hidden && keys.length) pane.querySelector('li[data-n="' + keys[0] + '"] > div')?.scrollIntoView({block:'nearest'});
  treeClick = false;
}
