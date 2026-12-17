'use strict';
/* model/tree.js: classes and the model tree */

/* ================= classes + tree ================= */
function renderClasses() {
  const LS = views.filter(L => L.role === 'view'), per = new Map();
  for (const m of meshByKey.values()) { const L = m.userData.L; if (L?.role !== 'view') continue; const o = per.get(L) || per.set(L, new Map()).get(L), c = m.userData.cls, x = o.get(c) || o.set(c, {n:0, v:0}).get(c); x.n++; if (m.visible) x.v++; }
  const row = (c, x) => { const o = classes.get(c) || {on:true}; return '<div class="cls"><input type="checkbox" aria-label="Show ' + esc(prettyClass(c)) + '" data-c="' + esc(c) + '"' + (o.on ? ' checked' : '') + '><span>' + esc(prettyClass(c)) + '</span><em title="' + x.v + ' shown, ' + (x.n - x.v) + ' hidden">' + (x.v === x.n ? x.n : x.v + ' / ' + x.n) + '</em><button class="ic" data-pick="' + esc(c) + '" title="Select all of this class">Select</button></div>'; };
  if (!LS.length || !per.size) { $('p-cls').innerHTML = '<p class="mute">Open a model to toggle IFC classes.</p>'; return; }
  $('p-cls').innerHTML = '<p class="mute clsnote">Counts: shown / all. A class box turns the class on or off in every model.</p>' + LS.filter(L => per.has(L)).map(L => { const o = per.get(L), rs = [...o].sort((a, b) => b[1].n - a[1].n), n = rs.reduce((t, r) => t + r[1].n, 0), v = rs.reduce((t, r) => t + r[1].v, 0);
    return '<div class="clsm"><div class="clsh"><b>' + esc(labelOf(L)) + '</b><em>' + v + ' shown · ' + (n - v) + ' hidden</em></div>' + rs.map(([c, x]) => row(c, x)).join('') + '</div>'; }).join('');
}

/* the counts change with what is shown: refresh them when the list is looked at */
let clsT = 0;
const clsSoon = () => { clearTimeout(clsT); clsT = setTimeout(() => { if (!$('p-cls').hidden && !$('p-cls').matches(':focus-within')) renderClasses(); }, 120); };

function wire_model_tree() {
  $('p-cls').addEventListener('change', e => { const c = classes.get(e.target.dataset.c); if (c) { c.on = e.target.checked; applyVis(); setTimeout(renderClasses, 0); } });
  $('p-cls').addEventListener('pointerenter', clsSoon);
  $('tm-cls')?.addEventListener('click', () => setTimeout(renderClasses, 0));
  $('p-cls').addEventListener('click', e => { const c = e.target.dataset.pick; if (c) setSel([...meshByKey.values()].filter(m => m.visible && m.userData.cls === c && m.userData.L.role === 'view').map(m => m.userData.key), e.ctrlKey || e.metaKey ? 'add' : 'replace'); });
  $('p-tree').addEventListener('click', e => {
    treeClick = true;
    const t = e.target, li = t.closest('li'); if (!li) return; const ent = treeIdx.get(li.dataset.n); if (!ent) return;
    if (t.dataset.t !== undefined) { const ul = li.querySelector(':scope>ul'); if (!ul) return; if (ul.dataset.lazy !== undefined) { ul.innerHTML = (ent.n.children || []).map(k => treeNode(ent.L, k, 9)).join(''); delete ul.dataset.lazy; updateSelUI(); } ul.hidden = !ul.hidden; t.textContent = ul.hidden ? '▸' : '▾'; }
    else if (t.closest('[data-eye]')) treeHide(descendants(ent.L, ent.n));
    else if (t.dataset.only !== undefined) { isoSet = new Set(descendants(ent.L, ent.n)); applyVis(); fitAll(); }
    else if (t.closest('[data-key],[data-mk]')) { const ks = descendants(ent.L, ent.n); setSel(ks, e.ctrlKey || e.metaKey ? 'add' : e.shiftKey ? 'remove' : 'replace'); if (ks.length) fitSel(); }
  });
}

function wire_model_tree_2() {
  treeCtx = popNew('treectx');
  fqWatch('tree', () => { clearTimeout(treeQT); treeQT = setTimeout(treeBody, fqOn('tree') ? 150 : 0); });
  $('p-tree').addEventListener('pointerenter', () => treeEyes());
  $('p-tree').addEventListener('change', e => {
    if (e.target.id === 'trby') { treeBy = {...treeBy, by:e.target.value}; store.set('treeBy', treeBy); treeMode2(); }
    else if (e.target.id === 'trf') { treeBy = {...treeBy, f:e.target.value.trim()}; store.set('treeBy', treeBy); treeMode2(); }
  });
  $('p-tree').addEventListener('contextmenu', e => {
    const li = e.target.closest('li[data-n]'), ent = li && treeIdx.get(li.dataset.n); if (!ent) return;
    e.preventDefault(); treeCtxFill(li.dataset.n, ent); popAt(treeCtx, e.clientX, e.clientY);
  });
  treeCtx.addEventListener('click', e => {
    const b = e.target.closest('[data-tc]'); if (!b || !treeCtxK) return; const ent = treeIdx.get(treeCtxK); popClose(treeCtx); if (!ent) return;
    const {L, n} = ent, ks = descendants(L, n), a = b.dataset.tc, line = n.expressID > 0 ? lineOf(L, n.expressID) : {};
    if (a === 'zoom') { if (ks.length) fitBox(boxOf(ks)); }
    else if (a === 'sel') { setSel(ks); if (ks.length) fitSel(); }
    else if (a === 'iso') { if (!ks.length) return; isoSet = new Set(ks); applyVis(); fitBox(boxOf(ks)); }
    else if (a === 'hide') treeHide(ks);
    else if (a === 'cls') { const c = L.meshes.get(n.expressID)?.userData.cls; if (c) { const out = [...meshByKey.values()].filter(m => m.visible && m.userData.cls === c && m.userData.L.role === 'view').map(m => m.userData.key); setSel(out); toast(out.length + ' ' + c + ' selected'); } }
    else if (a === 'guid') copyText(String(val(line.GlobalId)), 'GlobalId copied');
    else if (a === 'name') copyText(n.syn ? n.label : n.expressID > 0 ? treeLabel(L, n) : labelOf(L), 'Name copied');
  });
}

let treeIdx = new Map(), treeFor = null, treeParent = new Map(), treeRoots = [], treeCtx = null, treeCtxK = null, treeQT = 0;

/* eye on a tree row: hide every item under it, or show them all again when they are all hidden */
function treeHide(ks) {
  if (!ks.length) return toast('Nothing to hide under this row');
  const back = ks.every(k => hidden.has(k)); for (const k of ks) back ? hidden.delete(k) : hidden.add(k);
  paint(); applyVis(); updateSelUI(); treeEyes(); toast((back ? 'Shown: ' : 'Hidden: ') + ks.length + ' item' + (ks.length === 1 ? '' : 's'));
}

/* each row's eye: closed when every item under it is hidden (one pass over the whole structure) */
function treeEyes() {
  const pane = $('p-tree'); if (!treeRoots.length || !pane.querySelector('[data-eye]')) return;
  const st = new Map(); /* key → 0 no items, 1 some shown, 2 all hidden */
  const w = (L, n) => { const k = keyOf(L, n.expressID); let any = false, shown = false;
    if (L.meshes.has(n.expressID)) { any = true; if (!hidden.has(k)) shown = true; }
    for (const c of n.children || []) { const r = w(L, c); if (r) { any = true; if (r === 1) shown = true; } }
    const r = !any ? 0 : shown ? 1 : 2; st.set(k, r); return r; };
  for (const {L, root} of treeRoots) st.set(L.k + ':M', w(L, root));
  for (const b of pane.querySelectorAll('[data-eye]')) { const r = st.get(b.closest('li').dataset.n) ?? 0, off = r === 2;
    if (b.classList.contains('off') !== off) { b.classList.toggle('off', off); b.innerHTML = SVG(off ? MKEYEOFF : MKEYE); b.title = off ? 'Show again' : 'Hide'; }
    b.hidden = r === 0; b.closest('div').classList.toggle('hid', off); }
}

/* right-click a row: zoom, select, isolate, hide, same class, copy */
function treeCtxFill(k, {L, n}) {
  treeCtxK = k; const ks = descendants(L, n), m = L.meshes.get(n.expressID), line = n.expressID > 0 ? lineOf(L, n.expressID) : {}, g = val(line.GlobalId), allHid = ks.length && ks.every(x => hidden.has(x));
  treeCtx.innerHTML = '<div class="pophd"><b>' + esc(n.syn ? n.label : n.expressID > 0 ? treeLabel(L, n) : labelOf(L)) + '</b><span class="mute">' + esc(n.syn ? 'Group' : n.expressID > 0 ? prettyClass(n.type) : 'Model') + ' · ' + ks.length + ' item' + (ks.length === 1 ? '' : 's') + '</span></div>' +
    '<button data-tc="zoom"' + (ks.length ? '' : ' disabled') + '>Zoom to</button><button data-tc="sel"' + (ks.length ? '' : ' disabled') + '>Select</button>' +
    '<button data-tc="iso"' + (ks.length ? '' : ' disabled') + '>Isolate</button><button data-tc="hide"' + (ks.length ? '' : ' disabled') + '>' + (allHid ? 'Show again' : 'Hide') + '</button>' +
    (m ? '<button data-tc="cls">Select all ' + esc(m.userData.cls) + '</button>' : '') + '<hr>' +
    '<button data-tc="name">Copy name</button>' + (g ? '<button data-tc="guid">Copy GlobalId</button>' : '');
}

/* text a search matches: name, long name, object type, tag, class and GlobalId (read once per row) */
const treeTxtC = new Map();
function treeTxt(L, n) {
  const k = keyOf(L, n.expressID); let t = treeTxtC.get(k); if (t != null) return t;
  if (n.syn) return String(n.label).toLowerCase();
  const l = lineOf(L, n.expressID) || {}; t = [val(l.Name), val(l.LongName), val(l.ObjectType), val(l.Tag), prettyClass(n.type), val(l.GlobalId)].join(' ').toLowerCase(); treeTxtC.set(k, t); return t;
}

/* the tree shows every model in the view, each under its own model row; node keys are "<model key>:<expressID>" */
const treeModels = () => views.filter(v => v.role === 'view');

const descendants = (L, n) => { const out = []; const w = x => { if (L.meshes.has(x.expressID)) out.push(keyOf(L, x.expressID)); (x.children || []).forEach(w); }; w(n); return out; };

function treeNode(L, n, depth) {
  const kids = n.children || [], open = depth < 3 && kids.length <= 60, tk = keyOf(L, n.expressID); treeIdx.set(tk, {L, n});
  return '<li data-n="' + tk + '"><div>' + (kids.length ? '<button class="tg" data-t aria-label="Expand">' + (open ? '▾' : '▸') + '</button>' : '<span style="width:20px;flex:none"></span>') +
    '<span class="nm" data-key="' + tk + '" title="' + esc(treeName(L, n)) + '">' + esc(treeName(L, n)) + '</span><span class="ty">' + (n.syn ? '' : esc(prettyClass(n.type))) + (n.syn ? n.count : kids.length ? ' · ' + kids.length : '') + '</span>' +
    TEYE + (kids.length ? '<button class="tg" data-only title="Show only this">◎</button>' : '') + '</div>' +
    (kids.length ? '<ul' + (open ? '' : ' hidden data-lazy') + '>' + (open ? kids.map(k => treeNode(L, k, depth+1)).join('') : '') + '</ul>' : '') + '</li>';
}

const treeName = (L, n) => n.syn ? n.label : treeLabel(L, n);

const TEYE = '<button class="tg teye" data-eye title="Hide"></button>';

/* a search: only the rows that match and the rows above them, all open; matches are marked */
function treeNodeF(L, n, keep, hit) {
  const k = keyOf(L, n.expressID); treeIdx.set(k, {L, n}); const kids = (n.children || []).filter(c => keep.has(keyOf(L, c.expressID)));
  return '<li data-n="' + k + '"><div' + (hit.has(k) ? ' class="hit"' : '') + '>' + (kids.length ? '<button class="tg" data-t aria-label="Collapse">▾</button>' : '<span style="width:20px;flex:none"></span>') +
    '<span class="nm" data-key="' + k + '" title="' + esc(treeName(L, n)) + '">' + esc(treeName(L, n)) + '</span><span class="ty">' + (n.syn ? n.count : esc(prettyClass(n.type)) + ((n.children || []).length ? ' · ' + n.children.length : '')) + '</span>' +
    TEYE + ((n.children || []).length ? '<button class="tg" data-only title="Show only this">◎</button>' : '') + '</div>' +
    (kids.length ? '<ul>' + kids.map(c => treeNodeF(L, c, keep, hit)).join('') + '</ul>' : '') + '</li>';
}

const TREE_MAX = 300;

/* the tree under the search box: the full structure, or only what matches the search */
function treeBody() {
  const body = $('treebody'); if (!body) return; const multi = treeRoots.length > 1, words = fqOn('tree') ? (FBQ.tree || '').toLowerCase().split(/\s+/).filter(Boolean) : null;
  let h = '', nHit = 0;
  for (const {L, root, err} of treeRoots) {
    const mk = L.k + ':M';
    if (err) { h += '<li><div><span class="mute">' + esc(labelOf(L)) + ': could not read its structure (' + esc(err) + ')</span></div></li>'; continue; }
    const head = '<li data-n="' + mk + '" class="tmod"><div><button class="tg" data-t aria-label="Expand">▾</button><span class="nm" data-mk="' + mk + '" title="Select the whole model">' + esc(labelOf(L)) + '</span><span class="ty tvis">' + (L.visible ? '' : 'hidden') + '</span>' + TEYE + '<button class="tg" data-only title="Show only this model">◎</button></div><ul>';
    if (!words) { h += head + (root.syn ? root.children.map(c => treeNode(L, c, 2)).join('') : treeNode(L, root, multi ? 1 : 0)) + '</ul></li>'; continue; }
    const keep = new Set(), hit = new Set();
    const w = n => { if (nHit >= TREE_MAX) return false; const k = keyOf(L, n.expressID), t = treeTxt(L, n), me = words.every(x => t.includes(x)); let any = me; if (me) { hit.add(k); nHit++; }
      for (const c of n.children || []) if (w(c)) any = true; if (any) keep.add(k); return any; };
    if (w(root)) h += head + (root.syn ? root.children.filter(c => keep.has(keyOf(L, c.expressID))).map(c => treeNodeF(L, c, keep, hit)).join('') : treeNodeF(L, root, keep, hit)) + '</ul></li>';
  }
  body.innerHTML = words && !nHit ? '<p class="mute fqnone">Nothing in the tree matches “' + esc(FBQ.tree) + '”.</p>' : '<div class="tree"><ul>' + h + '</ul></div>' + (words && nHit >= TREE_MAX ? '<p class="mute fqnone">Showing the first ' + TREE_MAX + ' matches: type more to narrow it.</p>' : '');
  updateSelUI(); treeEyes(); if (!words) revealSoon();
}

async function renderTree() {
  const pane = $('p-tree'), ms = treeModels();
  if (!ms.length) { treeFor = null; pane.innerHTML = '<p class="mute">Open a model to browse its spatial structure.</p>'; return; }
  const sig = ms.map(L => L.k).join(','); locBackground(); if (treeFor === sig) return treeTags(); treeFor = sig;
  pane.innerHTML = '<p class="mute">Reading structure…</p>'; treeIdx = new Map(); treeParent = new Map(); treeTxtC.clear();
  const roots = [];
  for (const L of ms) {
    try {
      const root = await ifc.properties.getSpatialStructure(L.modelID, false); if (treeFor !== sig) return;
      const walk = n => (n.children || []).forEach(c => { treeParent.set(keyOf(L, c.expressID), keyOf(L, n.expressID)); walk(c); }); walk(root);
      const mk = L.k + ':M'; treeIdx.set(mk, {L, n: {expressID: -1, children: [root]}}); treeParent.set(keyOf(L, root.expressID), mk);
      roots.push({L, root});
    } catch (err) { roots.push({L, err: err.message}); }
  }
  if (treeFor !== sig) return;
  treeSpatial = roots; treeRoots = roots; pane.innerHTML = '<div class="trbar" id="trbar"></div>' + fqHtml('tree', 'Find in tree: name, class or GlobalId') + '<div id="treebody"></div>'; treeMode2();
}

/* ---------- tree modes: the spatial structure, or the items grouped by storey > class, type, system, zone or any property ---------- */
const TREE_BY = [['spatial', 'Spatial structure'], ['storey', 'Storey › class'], ['type', 'Type'], ['system', 'System'], ['zone', 'Zone'], ['prop', 'A property…']];
let treeSpatial = [], treeBy = null;

function treeBar() {
  const b = $('trbar'); if (!b) return; treeBy ||= store.get('treeBy', {by:'spatial', f:''});
  b.innerHTML = '<select id="trby" aria-label="Group the tree by">' + TREE_BY.map(([k, t]) => '<option value="' + k + '"' + (k === treeBy.by ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
    (treeBy.by === 'prop' ? '<input id="trf" list="trfl" placeholder="Property, e.g. Pset_WallCommon.FireRating" value="' + esc(treeBy.f || '') + '"><datalist id="trfl">' + fieldList().slice(0, 400).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>' : '');
}

/* switch to the chosen mode: group roots are built from the property index (read first if it is not there yet) */
function treeMode2() {
  treeBy ||= store.get('treeBy', {by:'spatial', f:''}); treeBar();
  if (treeBy.by === 'spatial' || (treeBy.by === 'prop' && !treeBy.f)) { treeRoots = treeSpatial; treeReindex(); return treeBody(); }
  const unread = treeSpatial.filter(r => r.root && !r.L.idx);
  if (unread.length) { $('treebody').innerHTML = '<p class="mute">Reading the properties of ' + esc(unread.map(r => labelOf(r.L)).join(', ')) + '…</p>';
    return setTimeout(() => { unread.forEach(r => { try { buildIndex(r.L); } catch {} }); if ($('treebody')) treeMode2(); }, 30); }
  treeRoots = treeSpatial.map(r => r.err ? r : {L:r.L, root:treeGroupRoot(r.L, treeBy)}); treeReindex(); treeBody();
}

function treeGroupRoot(L, by) {
  const idx = buildIndex(L), lv = id => locOf(L, id)?.level || idx.get(id)?.Storey || '(no level)';
  const val1 = (id, m) => { const e = idx.get(id) || {props:{}};
    if (by.by === 'type') return [e.Type || e.ObjectType || '(no type)'];
    if (by.by === 'system') { try { const g = relGroupNames(L, id, /SYSTEM/i); return g.length ? g : ['(no system)']; } catch { return ['(no system)']; } }
    if (by.by === 'zone') { try { const g = relGroupNames(L, id, /ZONE/i); return g.length ? g : ['(no zone)']; } catch { return ['(no zone)']; } }
    if (by.by === 'prop') { const v = fieldVal(e, by.f); return [v === '' || v == null ? '(empty)' : String(v)]; }
    return [lv(id)]; };
  let n = 0; const node = (label, kids) => ({expressID:'g' + (++n), label, syn:true, children:kids, count:0});
  const sortK = (a, b) => (a.startsWith('(') - b.startsWith('(')) || a.localeCompare(b, undefined, {numeric:true});
  const groups = new Map();
  for (const [id, m] of L.meshes) for (const g of val1(id, m)) (groups.get(g) || groups.set(g, []).get(g)).push({expressID:id, type:m.userData.cls});
  const kids = [...groups.keys()].sort(sortK).map(g => { const items = groups.get(g);
    if (by.by !== 'storey') { const x = node(g, items); x.count = items.length; return x; }
    const byC = new Map(); for (const it of items) (byC.get(it.type) || byC.set(it.type, []).get(it.type)).push(it);
    const x = node(g, [...byC.keys()].sort(sortK).map(c => { const y = node(prettyClass(c), byC.get(c)); y.count = byC.get(c).length; return y; })); x.count = items.length; return x; });
  const root = node('', kids); root.count = L.meshes.size; return root;
}

/* parent links for "reveal the selection in the tree", for whatever roots are shown */
function treeReindex() {
  treeParent = new Map();
  for (const {L, root} of treeRoots) { if (!root) continue; const mk = L.k + ':M';
    const walk = n => (n.children || []).forEach(c => { treeParent.set(keyOf(L, c.expressID), keyOf(L, n.expressID)); walk(c); }); walk(root);
    treeIdx.set(mk, {L, n:{expressID:-1, children:[root]}}); treeParent.set(keyOf(L, root.expressID), mk); if (root.syn) for (const c of root.children) treeParent.set(keyOf(L, c.expressID), mk); }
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
  treeClick = false; treeEyes();
}
