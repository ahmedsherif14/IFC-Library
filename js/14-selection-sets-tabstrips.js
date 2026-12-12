'use strict';
/* IFC Library, part 14-selection-sets-tabstrips.js: round 10/11: handle size, sheet align lines, PDF layer pick, Selection and Sets panels, two tab strips, handle placement.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 10: section handles keep their size on screen ================= */
{ const f = renderer.render.bind(renderer);
  renderer.render = function (s, c) {
    if (secPxRef && !secPxT && secHG.children.length) { const r = secWpp(controls.target) / secPxRef; if (r > 1.3 || r < 0.77) secPxT = setTimeout(() => { secPxT = 0; drawSecHandles(); }, 50); }
    return f(s, c);
  }; }

/* ---------- thin lines while aligning a sheet ---------- */
async function thinRedo() {
  if (ALG.s && ALG.base) { const s = ALG.s, v = sheetVer(s); try { const b = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines}); if (ALG.s === s) { ALG.base = b; ALG.patch = null; algDraw(); } } catch {} }
  if (SD.s && SD.base && $('shdlg').open) { const s = SD.s, v = sheetVer(s); try { const b = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines}); if (SD.s === s) { SD.base = b; SD.patch = null; sdDraw(); } } catch {} }
}
function thinSet(on) { thinLines = !!on; store.set('thinLines', thinLines); document.querySelectorAll('[data-thin]').forEach(c => c.checked = thinLines); thinRedo(); }
{ const c = $('algthin'); if (c) { c.dataset.thin = 1; c.checked = thinLines; c.onchange = () => thinSet(c.checked); }
  const sc = $('shscale'); if (sc) { const lb = document.createElement('label'); lb.className = 'chk'; lb.style.margin = '0'; lb.title = 'Draw every line one pixel thin, to pick points precisely'; lb.innerHTML = '<input type="checkbox" data-thin' + (thinLines ? ' checked' : '') + '> Thin lines'; (sc.closest('label') || sc).after(lb); lb.querySelector('input').onchange = e => thinSet(e.target.checked); } }

/* ---------- PDF layers: pick a line on the sheet (2D panel or 3D) to find its layer, then hide, delete or recolour it ---------- */
var lyPick = null;
const lyPop = document.createElement('div'); lyPop.className = 'lypop'; lyPop.hidden = true; document.body.appendChild(lyPop);
function lyPickSet(s) {
  lyPick = s && lyPick?.sid !== s.id ? {sid:s.id} : null; lyPop.hidden = true;
  cv.classList.toggle('picking', !!lyPick);
  if (lyPick) toast('Click a line on the sheet — in the 2D panel or on the sheet in 3D. Esc to stop.');
  lyRender(); renderSheets();
}
document.addEventListener('click', e => { const b = e.target.closest?.('[data-lypick]'); if (!b) return; const s = sheetDocs.find(x => x.id === b.closest('[data-sh]')?.dataset.sh); if (s) lyPickSet(s); });
addEventListener('keydown', e => { if (e.key === 'Escape' && (lyPick || !lyPop.hidden)) { e.stopImmediatePropagation(); lyPop.hidden = true; if (lyPick) lyPickSet(null); } }, true);
function segNearest(g, x, y, tol) {
  if (!g || !g.ns) return -1;
  const c0x = Math.max(0, Math.floor((x - tol - g.x0)/g.cs)), c1x = Math.min(g.gx-1, Math.floor((x + tol - g.x0)/g.cs));
  const c0y = Math.max(0, Math.floor((y - tol - g.y0)/g.cs)), c1y = Math.min(g.gy-1, Math.floor((y + tol - g.y0)/g.cs));
  let best = -1, bs = Infinity; const S = g.S;
  for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) for (const s of g.segCells.get(cy*g.gx + cx) || []) {
    const i = s*5, ax = S[i], ay = S[i+1], dx = S[i+2] - ax, dy = S[i+3] - ay, L2 = dx*dx + dy*dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax)*dx + (y - ay)*dy) / L2)), d = Math.hypot(ax + t*dx - x, ay + t*dy - y);
    if (d > tol) continue; const sc = d * (g.oc?.[s] ? 1 : 1.6); if (sc < bs) { bs = sc; best = s; }
  }
  return best;
}
async function lyPickAt(s, X, Y, tol, cx, cy) {
  const v = sheetVer(s); if (!v) return;
  let g, L; try { [g, L] = await Promise.all([sheetGeom(v.assetId, v.page), pdfLayers(v.assetId)]); } catch (err) { return toast('Could not read the sheet: ' + err.message); }
  if (!L.length) return toast('This PDF has no layers');
  const sid = segNearest(g, X, Y, tol); if (sid < 0) return toast('No line there — click right on a line (zoom in for small ones)');
  const oc = g.oc?.[sid], lay = oc && L.find(x => x.ids.includes(oc));
  if (!lay) return toast('That line is not on any layer');
  lyPopShow(s, lay.name, cx, cy);
}
function lyPut(s, name, p) {
  const cur = lyMap(sheetShow(s)), x = {...(cur[name] || {}), ...p, n:name};
  for (const k of Object.keys(x)) if (x[k] == null) delete x[k];
  if (Object.keys(x).length > 1) cur[name] = x; else delete cur[name];
  setShow(s, {lys:Object.values(cur)});
}
function lyPopShow(s, name, cx, cy) {
  const x = lyMap(sheetShow(s))[name] || {};
  lyPop.dataset.sh = s.id; lyPop.dataset.ly = name;
  lyPop.innerHTML = '<div><span class="mute">Layer</span><br><b>' + esc(name) + '</b></div><div class="row"><button data-lp="hide">Hide</button><button data-lp="iso">Show only this</button><button data-lp="del" class="danger" title="Hide it and take it off the layer list (Restore deleted brings it back)">Delete</button></div>' +
    '<div class="row"><label class="chk" style="margin:0">Colour <input type="color" data-lp="col" value="' + esc(x.color || '#e11d48') + '"></label>' + (x.color ? '<button data-lp="nocol">No colour</button>' : '') + '<button data-lp="x" style="margin-left:auto">Close</button></div><span class="mute" style="font-size:11px">Saved with the sheet. Keep clicking lines to pick more; Esc stops.</span>';
  lyPop.hidden = false; const w = lyPop.offsetWidth || 240, h = lyPop.offsetHeight || 150;
  lyPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, cx + 12)) + 'px'; lyPop.style.top = Math.max(6, Math.min(innerHeight - h - 6, cy + 12)) + 'px';
}
lyPop.addEventListener('click', e => {
  const a = e.target.closest('[data-lp]')?.dataset.lp; if (!a || a === 'col') return;
  const s = sheetDocs.find(x => x.id === lyPop.dataset.sh), name = lyPop.dataset.ly; if (a === 'x' || !s) { lyPop.hidden = true; return; }
  if (a === 'hide') lyPut(s, name, {off:true});
  else if (a === 'del') lyPut(s, name, {off:true, del:true});
  else if (a === 'nocol') lyPut(s, name, {color:null});
  else if (a === 'iso') { const v = sheetVer(s), L = pdfLayerList.get(v?.assetId) || []; const cur = lyMap(sheetShow(s)); for (const g of L) { const x = {...(cur[g.name] || {}), n:g.name, off:g.name !== name}; cur[g.name] = x; } setShow(s, {lys:Object.values(cur)}); }
  lyPop.hidden = true;
});
lyPop.addEventListener('change', e => { if (e.target.dataset.lp !== 'col') return; const s = sheetDocs.find(x => x.id === lyPop.dataset.sh); if (s) lyPut(s, lyPop.dataset.ly, {color:e.target.value}); });
/* in the 2D panel */
{ const f = sbClick; sbClick = function (px, py) {
  const s = sbSheet(); if (!lyPick || !s || !SB) return f(px, py);
  const [X, Y] = sbFromPx(px, py), r = sbCv().getBoundingClientRect(); lyPickAt(s, X, Y, 7 / (SB.scale * SB.z), r.left + px, r.top + py);
}; }
/* on a sheet in 3D */
let lyDown = null;
function lyHit3D(x, y) {
  const r = cv.getBoundingClientRect(); ndc.set((x - r.left)/r.width*2 - 1, -(y - r.top)/r.height*2 + 1); castRay(ndc);
  const h = ray.intersectObjects(sheetGroup.children.filter(m => m.visible), false)[0]; if (!h) return null;
  const s = sheetDocs.find(z => z.id === h.object.userData.sheet); return s ? {s, h} : null;
}
addEventListener('pointerdown', e => { if (!lyPick || e.target !== cv || e.button !== 0) return; const hit = lyHit3D(e.clientX, e.clientY); if (!hit) return; e.stopImmediatePropagation(); e.preventDefault(); lyDown = {x:e.clientX, y:e.clientY, hit}; }, true);
addEventListener('pointerup', e => {
  if (!lyDown) return; const d = lyDown; lyDown = null; e.stopImmediatePropagation();
  const {s, h} = d.hit, M = sheetWorldL(s), k = new THREE.Vector3().setFromMatrixScale(M).x || 1, q = h.point.clone().applyMatrix4(M.clone().invert());
  lyPickAt(s, q.x, -q.y, 7 * secWpp(h.point) / k, e.clientX, e.clientY);
}, true);
addEventListener('click', e => { if (lyPick && e.target === cv) e.stopImmediatePropagation(); }, true);

/* ================= Selection and Sets panels ================= */
for (const [id, t] of [['p-sel', 'Selection'], ['p-zsets', 'Sets']]) { const d = document.createElement('div'); d.className = 'pane'; d.id = id; d.hidden = true; $('browser').appendChild(d); }
PANELS.push({k:'selection', t:'Selection', tab:'sel', els:['p-sel']}, {k:'sets', t:'Sets', tab:'sets', els:['p-zsets']});
for (const id of ['p-sel', 'p-zsets']) pHome.set(id, {parent:$('browser'), next:null});
{ const f = pRefresh; pRefresh = function (p) { if (p.k === 'selection') return renderSelPanel(); if (p.k === 'sets') return renderSetsPanel(); if (p.k === 'props') return renderProps(); return f(p); }; }

/* what a set holds in the models now open (search sets re-run, selection sets by GUID); cached until the view or the set changes */
const setCache = new Map(); let setSig = '';
function setKeys(st) {
  const sig = views.map(v => v.k + ':' + v.role).join(','); if (sig !== setSig) { setCache.clear(); setSig = sig; }
  const ck = st.id + '|' + (st.updatedAt || st.createdAt || '') + '|' + (st.kind === 'search' ? JSON.stringify([st.conds, st.match]) : Object.entries(st.items || {}).map(([k, g]) => k + g.length).join(','));
  if (setCache.has(ck)) return setCache.get(ck);
  const out = new Set();
  if (st.kind === 'search') {
    const conds = (st.conds || []).filter(c => c.f && (c.op === 'exists' || c.op === 'missing' || String(c.v ?? '') !== ''));
    if (conds.length) for (const L of views) if (L.role === 'view') { const idx = buildIndex(L); for (const [id, e] of idx) if (st.match === 'any' ? conds.some(c => test(e, c)) : conds.every(c => test(e, c))) out.add(keyOf(L, id)); }
  } else for (const [mid, gs] of Object.entries(st.items || {})) { const L = views.find(v => v.doc.id === mid && v.role === 'view'); if (!L) continue; const G = guidMap(L); for (const g of gs) { const h = G.get(g); if (h) out.add(h.key); } }
  setCache.set(ck, out); return out;
}
function projSets() { const p = projOf(), mine = sets.filter(s => (s.project || UNSORTED) === p); return mine.length ? mine : sets; }
function setMembership() { const by = new Map(), first = new Map(); for (const st of projSets()) { const ks = setKeys(st); by.set(String(st.name).toLowerCase(), ks); for (const k of ks) if (!first.has(k)) first.set(k, st.name); } return {by, first}; }
function selItems(keys) { const items = {}; for (const k of keys) { const {L, id} = parseKey(k); if (!L?.doc?.id || L.role !== 'view') continue; const g = val(lineOf(L, id).GlobalId); if (g) (items[L.doc.id] ||= []).push(g); } for (const k in items) items[k] = [...new Set(items[k])].slice(0, 5000); return items; }
async function newSet(name, kind) {
  if (!ensureDb()) return; if (!name) { $('zsn')?.focus(); $('zsname')?.focus(); return toast('Name the set first'); }
  const project = active?.doc.project || projOf(), id = uid('s-'), now = nowISO();
  const doc = kind === 'search' ? {name, project, kind:'search', match:find.match, scope:find.scope === 'sel' ? 'view' : find.scope, conds:find.conds.filter(c => c.f), createdAt:now, updatedAt:now}
    : {name, project, kind:'selection', items:selItems(sel), createdAt:now, updatedAt:now};
  if (kind === 'search' && !doc.conds.length) return toast('Set up conditions in the Search tab first');
  if (kind !== 'search' && !sel.size) return toast('Select items first');
  try { await db.doc('sets/' + id).set(doc); toast('Set “' + name + '” saved'); for (const i of ['zsn', 'zsname']) { const el = $(i); if (el) { el.value = ''; el.blur(); } } renderSelPanel(); renderSetsPanel(); } catch (err) { toast('Could not save: ' + err.message); }
}
async function updSet(st, patch, msg) { if (!ensureDb()) return; try { await db.doc('sets/' + st.id).update({...patch, updatedAt:nowISO()}); toast(msg || 'Set updated'); } catch (err) { toast('Could not save: ' + err.message); } }
function mergeItems(a, b, remove) { const out = {}; for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) { const s = new Set(a?.[k] || []); for (const g of b?.[k] || []) remove ? s.delete(g) : s.add(g); if (s.size) out[k] = [...s].slice(0, 5000); } return out; }
/* sets list moves out of the Search tab */
setsHtml = () => '<p class="mute" style="margin-top:10px">Saved sets are in the <a href="#" data-gosets>Sets</a> tab.</p>';
document.addEventListener('click', e => { if (e.target.closest?.('[data-gosets]')) { e.preventDefault(); zShow('sets'); } });
{ const f = renderFind; renderFind = function (...a) { const r = f(...a); renderSetsPanel(); if (lookUses('Set')) scheduleLooks(); return r; }; }

let setsAll = store.get('setsAll', false);
function renderSetsPanel() {
  const p = $('p-zsets'); if (!p || p.hidden) return;
  if (p.contains(document.activeElement) && /^(text|search|)$/.test(document.activeElement.type || '') && document.activeElement.tagName === 'INPUT') return;
  const cp = projOf(), list = setsAll ? sets : sets.filter(s => (s.project || UNSORTED) === cp), open = views.some(v => v.role === 'view');
  let h = '<h3>Sets</h3><div class="row"><input id="zsn" placeholder="Name for a new set" style="flex:1 1 140px"><button id="zsfromsel"' + (sel.size ? '' : ' disabled') + ' title="Keeps exactly the selected items (by GUID)">＋ From selection</button><button id="zsfromq" title="Keeps the conditions now in the Search tab and re-runs them, so it follows new versions">＋ From search</button></div>' +
    '<div class="scopebar">' + (setsAll ? 'Sets from all projects' : 'Sets in <b>' + esc(cp) + '</b>') + '<button class="ic" data-zsall>' + (setsAll ? 'Only this project' : 'All projects') + '</button></div>';
  if (!list.length) h += '<p class="mute">No sets yet. A selection set keeps the exact items; a search set keeps conditions and re-runs them.</p>';
  else h += list.map(st => { const n = open ? setKeys(st).size : null, srch = st.kind === 'search';
    return '<div class="zset" data-zs="' + esc(st.id) + '"><button class="zsop" data-zsa="sel" title="Select these items (Ctrl+click adds to the selection)"><b>' + (srch ? '⌕ ' : '▣ ') + esc(st.name || 'Untitled') + '</b><span class="mute">' + (srch ? 'Search set' : 'Selection set') + (n != null ? ' · ' + n + ' in view' : '') + (setsAll ? ' · ' + esc(st.project || UNSORTED) : '') + '</span></button>' +
      '<button class="ic" data-zsa="upd" title="' + (srch ? 'Update: use the conditions now in the Search tab' : 'Update: replace its items with the current selection') + '">⟳</button>' +
      (srch ? '<button class="ic" data-zsa="load" title="Open its conditions in the Search tab">⌕</button>' : '<button class="ic" data-zsa="add" title="Add the selected items to this set">＋</button><button class="ic" data-zsa="rem" title="Take the selected items out of this set">−</button>') +
      '<button class="ic" data-zsa="iso" title="Isolate these items">◎</button><button class="ic" data-zsa="ren" title="Rename">✎</button><button class="ic" data-zsa="del" title="Delete this set">✕</button></div>'; }).join('');
  if (list.length) h += '<div class="row" style="margin-top:8px"><button data-zsa="colour" title="Colour the model by these sets, everything else faded (Colours tab)">Colour by sets</button></div>';
  p.innerHTML = h;
}
function sure(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; const t = b.textContent; b.textContent = 'Sure?'; b.classList.add('sure'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = t; b.classList.remove('sure'); } }, 3000); return false; }
$('p-zsets').addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-zsall]')) { setsAll = !setsAll; store.set('setsAll', setsAll); return renderSetsPanel(); }
  if (t.id === 'zsfromsel') return newSet($('zsn').value.trim(), 'selection');
  if (t.id === 'zsfromq') return newSet($('zsn').value.trim(), 'search');
  if (t.closest('.zsren')) return;
  const b = t.closest('[data-zsa]'), a = b?.dataset.zsa, row = t.closest('[data-zs]'), st = row && sets.find(x => x.id === row.dataset.zs); if (!a) return;
  if (a === 'colour') { setLook('p:sets'); scheduleLooks(); return zShow('colours'); }
  if (!st) return;
  const ks = () => [...setKeys(st)];
  if (a === 'sel') { const k = ks(); setSel(k, e.ctrlKey || e.metaKey ? 'add' : 'replace'); if (k.length) fitSel(); toast(k.length + ' item' + (k.length === 1 ? '' : 's') + (k.length ? '' : ' of this set in the open models')); }
  else if (a === 'iso') { const k = ks(); if (!k.length) return toast('Nothing from this set in the open models'); setSel(k); $('iso').click(); }
  else if (a === 'upd') { if (st.kind === 'search') { const conds = find.conds.filter(c => c.f); if (!conds.length) return toast('Set up conditions in the Search tab first'); if (sure(b)) updSet(st, {conds, match:find.match}, 'Search set updated'); } else { if (!sel.size) return toast('Select the items first'); if (sure(b)) updSet(st, {items:selItems(sel)}, 'Set now holds the ' + sel.size + ' selected items'); } }
  else if (a === 'add' || a === 'rem') { if (!sel.size) return toast('Select items first'); updSet(st, {items:mergeItems(st.items, selItems(sel), a === 'rem')}, a === 'rem' ? 'Removed from the set' : 'Added to the set'); }
  else if (a === 'load') { find = {conds:JSON.parse(JSON.stringify(st.conds || [])), match:st.match || 'all', scope:st.scope || 'view'}; store.set('find', find); zShow('search'); }
  else if (a === 'ren') { const op = row.querySelector('.zsop'); const inp = document.createElement('input'); inp.className = 'zsren'; inp.value = st.name || ''; op.replaceWith(inp); inp.focus(); inp.select();
    let done = false; const fin = ok => { if (done) return; done = true; const n = inp.value.trim(); if (ok && n && n !== st.name) updSet(st, {name:n}, 'Renamed'); renderSetsPanel(); };
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') fin(true); else if (ev.key === 'Escape') { ev.stopPropagation(); fin(false); } }); inp.addEventListener('blur', () => fin(true)); }
  else if (a === 'del') { if (sure(b)) db?.doc('sets/' + st.id).delete().catch(err => toast(err.message)); }
});

function renderSelPanel() {
  const p = $('p-sel'); if (!p || p.hidden) return;
  if (p.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const selSets = projSets().filter(s => s.kind === 'selection');
  const setRow = '<div class="row"><input id="zsname" placeholder="Name for a new set" style="flex:1 1 140px"><button id="zsnew"' + (sel.size ? '' : ' disabled') + '>Save as set</button></div>' +
    (selSets.length && sel.size ? '<div class="row"><select id="zsto" style="flex:1 1 140px" aria-label="Set">' + selSets.map(s => '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>').join('') + '</select><button id="zsto-add" title="Add the selected items to this set">Add to set</button><button id="zsto-rep" title="Replace what the set holds with the selected items">Replace set</button></div>' : '');
  if (!sel.size) { p.innerHTML = '<h3>Selection</h3><p class="mute">Nothing selected. Click items in the 3D view or the tree; Ctrl+click adds, Shift+click removes, drag a box to select many.</p>'; return; }
  const keys = [...sel], by = new Map(), multi = views.filter(v => v.role === 'view').length > 1;
  for (const k of keys) { const c = meshByKey.get(k)?.userData.cls || '?'; by.set(c, (by.get(c) || 0) + 1); }
  p.innerHTML = '<h3>Selection · ' + keys.length + '</h3>' + selBtns().replace('</div>', '<button data-zsclear>Clear</button></div>') + setRow +
    '<div class="selcls">' + [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => '<button data-scls="' + esc(c) + '" title="Keep only these in the selection">' + esc(c) + '<em>' + n + '</em></button>').join('') + '</div>' +
    keys.slice(0, 1000).map(k => { const {L, id} = parseKey(k); return L ? '<div class="zselrow" data-zone="' + esc(k) + '" title="Click: zoom to it · double-click: select only this"><span>' + esc(nameOf(L, id)) + '</span><span class="mute">' + esc((multi ? (L.doc.name || '') + ' · ' : '') + ifcClass(L, id)) + '</span><button class="ic" data-unsel="' + esc(k) + '" title="Take out of the selection">✕</button></div>' : ''; }).join('') +
    (keys.length > 1000 ? '<p class="mute">First 1000 shown.</p>' : '');
}
$('p-sel').addEventListener('click', e => {
  const t = e.target;
  const u = t.closest('[data-unsel]'); if (u) return setSel([u.dataset.unsel], 'remove');
  if (t.closest('[data-zsclear]')) return setSel([]);
  const c = t.closest('[data-scls]'); if (c) return setSel([...sel].filter(k => (meshByKey.get(k)?.userData.cls || '?') === c.dataset.scls));
  const a = t.closest('[data-a]')?.dataset.a; if (a && !composing) return $(a).click();
  if (t.id === 'zsnew') return newSet($('zsname').value.trim(), 'selection');
  if (t.id === 'zsto-add' || t.id === 'zsto-rep') { const st = sets.find(x => x.id === $('zsto').value); if (st) updSet(st, {items:t.id === 'zsto-add' ? mergeItems(st.items, selItems(sel)) : selItems(sel)}, t.id === 'zsto-add' ? 'Added to “' + st.name + '”' : '“' + st.name + '” now holds the ' + sel.size + ' selected items'); return; }
  const r = t.closest('[data-zone]'); if (r) { const m = meshByKey.get(r.dataset.zone); if (m?.userData.wb) fitBox(m.userData.wb.clone()); }
});
$('p-sel').addEventListener('dblclick', e => { const r = e.target.closest('[data-zone]'); if (r) { setSel([r.dataset.zone]); fitSel(); } });

/* Properties with several items selected: the values they share, "varies" where they differ (the item list is in the Selection tab) */
{ const f = renderProps; renderProps = async function () {
  renderSelPanel(); zBadges();
  if (sel.size < 2 || composing || !views.length) return f();
  const p = $('p-props'), tok = ++propsToken, keys = [...sel].slice(0, 4000), by = {}, F = new Map(); let n = 0;
  for (const k of keys) { const {L, id} = parseKey(k); if (!L) continue; let e = null; try { e = buildIndex(L).get(id); } catch {} if (!e) continue; n++;
    const c = e.Class || '?'; by[c] = (by[c] || 0) + 1;
    const row = {}; for (const a of ATTRS) if (a !== 'GlobalId') row[a] = e[a]; Object.assign(row, e.props);
    if (n === 1) for (const [f2, v] of Object.entries(row)) F.set(f2, {v, same:true, cnt:1});
    else { for (const [f2, o] of F) { const v = row[f2]; if (v === undefined) { o.same = false; continue; } o.cnt++; if (o.same && String(v) !== String(o.v)) o.same = false; } for (const f2 of Object.keys(row)) if (!F.has(f2)) F.set(f2, {v:row[f2], same:false, cnt:1}); } }
  const attrs = [], groups = new Map();
  for (const [f2, o] of F) { if (o.v === '' || o.v == null) { if (o.same) continue; } const r = o.same && o.cnt === n ? [f2.includes('.') ? f2.slice(f2.indexOf('.') + 1) : f2, o.v, f2] : [f2.includes('.') ? f2.slice(f2.indexOf('.') + 1) : f2, '‹varies›', null];
    if (ATTRS.includes(f2)) attrs.push(r); else { const g = f2.slice(0, f2.indexOf('.')) || 'Properties'; (groups.get(g) || groups.set(g, []).get(g)).push(r); } }
  let h = '<h3>' + sel.size + ' items selected</h3>' + selBtns() + '<p class="mute" style="margin:0 0 6px">Values they all share; ‹varies› where they differ. The list of items is in the <a href="#" data-gosel>Selection</a> tab.' + (sel.size > keys.length ? ' Based on the first ' + keys.length + '.' : '') + '</p>' +
    kv(Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, m]) => [c, m])) + '<h3>Common</h3>' + kv(attrs);
  for (const [g, rows] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) h += '<h3>' + esc(g) + '</h3>' + kv(rows);
  if (tok === propsToken) { p.innerHTML = h; if (typeof propFilter === 'function') propFilter(); }
}; }
document.addEventListener('click', e => { if (e.target.closest?.('[data-gosel]')) { e.preventDefault(); zShow('selection'); } });

/* ================= side panel: two tab strips; any tab goes in either strip, floats over the 3D view, or hides ================= */
const ZK = ['library', 'models', 'viewpoints', 'tree', 'sheets', 'search', 'sets', 'comments', 'colours', 'analyse', 'props', 'selection'];
let Z = store.get('zones2', null);
if (!Z || !Array.isArray(Z.A) || !Array.isArray(Z.B)) Z = {A:['library', 'models', 'viewpoints', 'tree', 'sheets', 'search', 'sets', 'comments', 'colours', 'analyse'], B:['props', 'selection'], actA:'library', actB:'props', split:store.get('split', 0.58)};
Z.A = Z.A.filter(k => ZK.includes(k)); Z.B = Z.B.filter(k => ZK.includes(k) && !Z.A.includes(k));
for (const k of ZK) if (!Z.A.includes(k) && !Z.B.includes(k)) (k === 'props' || k === 'selection' ? Z.B : Z.A).push(k);
const zSave = () => store.set('zones2', Z);
function zoneOf(k) { return Z.A.includes(k) ? 'A' : Z.B.includes(k) ? 'B' : null; }
const zWrap = document.createElement('div'); zWrap.id = 'zones';
zWrap.innerHTML = ['A', 'B'].map(z => '<div class="zone" id="z' + z + '"><div class="zhd"><div class="zstrip" data-z="' + z + '" role="tablist" aria-label="' + (z === 'A' ? 'Top' : 'Bottom') + ' tabs"></div><button class="zmore" data-zm="' + z + '" title="All panels: show, move, float or hide" aria-label="All panels">⋯</button></div><div class="zbody" data-z="' + z + '"></div></div>').join('<div id="zsplit" title="Drag to resize"></div>');
$('browser').before(zWrap); document.body.classList.add('zl');
const zBody = z => zWrap.querySelector('.zbody[data-z="' + z + '"]');
const zPhone = () => document.body.classList.contains('phone');
const zAvail = k => k === 'library' || views.length > 0;
function zList(z) { const l = z === 'A' ? (zPhone() ? [...Z.A, ...Z.B] : Z.A) : (zPhone() ? [] : Z.B); return l.filter(k => zAvail(k) && pOf(k) && pMode(k) === 'dock'); }
function zLabel(k) {
  const t = pOf(k)?.t || k, c = k === 'comments' ? ($('cmtn')?.textContent || '').trim() : k === 'selection' && sel.size ? String(sel.size) : '';
  return esc(t) + (c ? '<em>' + esc(c) + '</em>' : '');
}
let zBusy = false;
function zApply() {
  if (zBusy) return; zBusy = true;
  try {
    for (const z of ['A', 'B']) {
      const list = zList(z), body = zBody(z), strip = zWrap.querySelector('.zstrip[data-z="' + z + '"]');
      let act = zPhone() && z === 'A' ? (list.includes(Z.actA) ? Z.actA : list.includes(Z.actB) ? Z.actB : null) : Z['act' + z]; if (!list.includes(act)) act = list[0] || null;
      $('z' + z).hidden = !list.length;
      for (const k of list) for (const id of pOf(k).els) { const el = $(id); if (!el) continue; if (el.parentElement !== body) body.appendChild(el); el.hidden = k !== act; }
      if (act === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; }
      const html = list.map(k => '<button data-zk="' + k + '" draggable="true" role="tab" aria-selected="' + (k === act) + '"' + (k === act ? ' class="on"' : '') + ' title="Drag along the strip, to the other strip, or onto the 3D view. Right-click for options.">' + zLabel(k) + '</button>').join('');
      if (strip.innerHTML !== html) strip.innerHTML = html;
      const b = strip.querySelector('.on'); if (b) { if (b.offsetLeft < strip.scrollLeft) strip.scrollLeft = b.offsetLeft - 8; else if (b.offsetLeft + b.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = b.offsetLeft + b.offsetWidth - strip.clientWidth + 8; }
      zWrap.dataset['cur' + z] = act || '';
    }
    for (const p of PANELS) { if (!ZK.includes(p.k)) continue; const z = zPhone() ? 'A' : zoneOf(p.k) || 'A';
      for (const id of p.els) { const h = pHome.get(id); if (h) { h.parent = zBody(z); h.next = null; } const el = $(id); if (el && pMode(p.k) === 'dock' && !zAvail(p.k) && el.closest('#zones')) el.hidden = true; } }
    const both = !$('zA').hidden && !$('zB').hidden; $('zsplit').hidden = !both;
    $('zA').style.flex = both ? Z.split + ' 1 0' : '1 1 0'; $('zB').style.flex = both ? (1 - Z.split) + ' 1 0' : '1 1 0';
  } finally { zBusy = false; }
}
function zBadges() { for (const k of ['comments', 'selection']) { const b = zWrap.querySelector('[data-zk="' + k + '"]'); if (b) { const h = zLabel(k); if (b.innerHTML !== h) b.innerHTML = h; } } }
function zRefresh(k) { const p = pOf(k); if (p) pRefresh(p); }
function zShow(k) {
  const p = pOf(k); if (!p) return;
  if (k === 'models' || k === 'viewpoints') { viewPart = k === 'viewpoints' ? 'vp' : 'models'; store.set('viewPart', viewPart); }
  const m = pMode(k);
  if (m === 'hide') return pSet(k, 'dock');
  if (m === 'float') { pFront(k); return pRefresh(p); }
  let z = zoneOf(k); if (!z) { Z.A.push(k); z = 'A'; }
  Z['act' + z] = k; if (zPhone()) Z.actA = k; zSave(); zApply(); zRefresh(k);
}
function zMove(k, z, before) {
  Z.A = Z.A.filter(x => x !== k); Z.B = Z.B.filter(x => x !== k);
  const L = Z[z], i = before ? L.indexOf(before) : -1; if (i < 0) L.push(k); else L.splice(i, 0, k);
  Z['act' + z] = k; zSave();
  if (pMode(k) !== 'dock') pSet(k, 'dock'); else { zApply(); zRefresh(k); }
}
/* every way of opening a panel goes through the strips */
const T2K = {models:'library', view:'models', viewpoints:'viewpoints', tree:'tree', sheets:'sheets', find:'search', cmts:'comments', look:'colours', more:'analyse', props:'props', sel:'selection', sets:'sets'};
{ const f = tab; tab = function (n) {
  n = String(n);
  if (n.startsWith('more:')) { moreSec = n.slice(5); store.set('moreSec', moreSec); n = 'more'; }
  const k = T2K[n]; if (!k) return f(n);
  zShow(k);
}; }
{ const f = pSet; pSet = function (k, mode, at) { const r = f(k, mode, at); if (mode === 'dock' && ZK.includes(k)) { if (!zoneOf(k)) Z.A.push(k); zSave(); zShow(k); } else zApply(); return r; }; }
{ const f = pApply; pApply = function (...a) { const r = f(...a); zApply(); return r; }; }
{ const f = pStrip; pStrip = function (...a) { const r = f(...a); zApply(); return r; }; }
{ const f = sideTabsUI; sideTabsUI = function (...a) { const r = f(...a); zApply(); return r; }; }
{ const f = ptApply; ptApply = function (...a) { const r = f(...a); zApply(); return r; }; }
{ const f = setPhone; setPhone = function (...a) { const r = f(...a); zApply(); return r; }; }
pTabs = false; store.set('ptabs', false); propsTabOn = false; ptApply();
{ const f = renderView; renderView = function (...a) { const r = f(...a); zApply(); return r; }; }
try { new MutationObserver(zBadges).observe($('cmtn'), {childList:true, characterData:true, subtree:true}); } catch {}

/* strip: click, right-click, wheel, drag */
zWrap.addEventListener('click', e => {
  const b = e.target.closest('[data-zk]'); if (b) { if (document.body.classList.contains('side-min')) window.__sideSize?.('normal'); return zShow(b.dataset.zk); }
  const m = e.target.closest('[data-zm]'); if (m) { e.stopPropagation(); const r = m.getBoundingClientRect(); zMenu(m.dataset.zm, null, r.right, r.bottom); }
});
zWrap.addEventListener('contextmenu', e => { const b = e.target.closest('[data-zk]'); if (!b) return; e.preventDefault(); zMenu(b.closest('.zstrip').dataset.z, b.dataset.zk, e.clientX, e.clientY); });
zWrap.querySelectorAll('.zstrip').forEach(st => st.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && st.scrollWidth > st.clientWidth) { st.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive:false}));
let zDrag = null;
const zClr = () => zWrap.querySelectorAll('.zdropb,.zdropz').forEach(x => x.classList.remove('zdropb', 'zdropz'));
zWrap.addEventListener('dragstart', e => { const b = e.target.closest?.('[data-zk]'); if (!b) return; zDrag = b.dataset.zk; e.dataTransfer.setData('text/x-panel', zDrag); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => document.body.classList.add('zdrag'), 0); });
addEventListener('dragend', () => { zDrag = null; document.body.classList.remove('zdrag'); zClr(); });
zWrap.addEventListener('dragover', e => { if (!e.dataTransfer.types.includes('text/x-panel')) return; const zEl = e.target.closest('.zone'); if (!zEl) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; zClr(); const b = e.target.closest('[data-zk]'); if (b && b.dataset.zk !== zDrag) b.classList.add('zdropb'); else zEl.classList.add('zdropz'); });
zWrap.addEventListener('drop', e => {
  const k = e.dataTransfer.getData('text/x-panel'), zEl = e.target.closest('.zone'); if (!k || !zEl || !pOf(k)) return;
  e.preventDefault(); e.stopPropagation(); document.body.classList.remove('zdrag'); zClr();
  const b = e.target.closest('[data-zk]'); zMove(k, zEl.id.slice(1), b && b.dataset.zk !== k ? b.dataset.zk : null);
});
dragger($('zsplit'), e => { const r = zWrap.getBoundingClientRect(), row = getComputedStyle(zWrap).flexDirection === 'row'; Z.split = Math.max(0.12, Math.min(0.88, row ? (e.clientX - r.left)/r.width : (e.clientY - r.top)/r.height)); zSave(); zApply(); });

/* menu: every panel, with where it is and quick moves */
const zPop = document.createElement('div'); zPop.className = 'zpop'; zPop.hidden = true; document.body.appendChild(zPop);
function zMenu(z, k, x, y) {
  const other = z === 'A' ? 'B' : 'A', nm = q => esc(pOf(q)?.t || q), where = q => { const m = pMode(q); return m === 'float' ? 'floating' : m === 'hide' ? 'hidden' : zPhone() ? '' : zoneOf(q) === 'A' ? 'top' : 'bottom'; };
  let h = '';
  if (k) h += '<h4>' + nm(k) + '</h4>' + (zPhone() ? '' : '<button data-zp="move" data-k="' + k + '" data-z="' + other + '">Move to the ' + (other === 'A' ? 'top' : 'bottom') + ' strip</button>') + '<button data-zp="float" data-k="' + k + '">Float over the 3D view</button><button data-zp="hide" data-k="' + k + '">Hide</button><hr>';
  h += '<h4>All panels' + (zPhone() ? '' : ' · click to show in the ' + (z === 'A' ? 'top' : 'bottom') + ' strip') + '</h4>' + ZK.filter(q => pOf(q)).map(q => '<div class="zr"><button data-zp="here" data-k="' + q + '" data-z="' + z + '"' + (zAvail(q) ? '' : ' disabled title="Open a model first"') + '>' + nm(q) + '<span class="zst">' + where(q) + '</span></button>' + (pMode(q) !== 'float' ? '<button class="ic" data-zp="float" data-k="' + q + '" title="Float">⧉</button>' : '') + (pMode(q) !== 'hide' ? '<button class="ic" data-zp="hide" data-k="' + q + '" title="Hide">✕</button>' : '') + '</div>').join('') +
    '<hr><button data-zp="reset">Reset the layout</button>';
  zPop.innerHTML = h; zPop.hidden = false;
  const w = zPop.offsetWidth, hh = zPop.offsetHeight; zPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, x - (k ? 0 : w))) + 'px'; zPop.style.top = Math.max(6, Math.min(innerHeight - hh - 6, y + 4)) + 'px';
}
zPop.addEventListener('click', e => {
  const b = e.target.closest('[data-zp]'); if (!b || b.disabled) return; const a = b.dataset.zp, k = b.dataset.k; zPop.hidden = true;
  if (a === 'move') zMove(k, b.dataset.z);
  else if (a === 'here') { if (zoneOf(k) === b.dataset.z || zPhone()) { if (pMode(k) !== 'dock') pSet(k, 'dock'); else zShow(k); } else zMove(k, b.dataset.z); }
  else if (a === 'float') pSet(k, 'float');
  else if (a === 'hide') pSet(k, 'hide');
  else if (a === 'reset') zReset();
});
addEventListener('pointerdown', e => { if (!zPop.hidden && !zPop.contains(e.target)) zPop.hidden = true; }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !zPop.hidden) { zPop.hidden = true; e.stopImmediatePropagation(); } }, true);
function zReset() { Z = {A:['library', 'models', 'viewpoints', 'tree', 'sheets', 'search', 'sets', 'comments', 'colours', 'analyse'], B:['props', 'selection'], actA:'library', actB:'props', split:0.58}; zSave(); pLay = {}; pSave(); document.querySelectorAll('.fwin').forEach(w => w.hidden = true); pApply(); zApply(); renderPnl?.(); toast('Layout reset'); }
setDlg.addEventListener('click', e => { if (e.target.closest('button[data-sset="preset"]')) zReset(); });
zApply(); zRefresh(zWrap.dataset.curA); zRefresh(zWrap.dataset.curB);

/* ================= round 11 ================= */
function shLinked(s) { try { const L = shLink.get(s.id); return L && sections.includes(L.sec) ? L.sec : null; } catch { return null; } }

/* ---------- section handles: placed where the view is looking, kept there as you move around ---------- */
function secHandleC(s) {
  const t = controls.target.clone();
  if (sceneBox && !sceneBox.isEmpty()) sceneBox.clampPoint(t, t);
  return t.addScaledVector(s.n, s.d - s.n.dot(t));
}
let secTgtRef = null;
{ const f = renderer.render.bind(renderer);
  renderer.render = function (sc, c) {
    if (!secPxT && secHG.children.length && secPxRef) {
      const w = secWpp(controls.target);
      if (!secTgtRef) secTgtRef = controls.target.clone();
      else if (secTgtRef.distanceTo(controls.target) > w * Math.max(80, cv.clientHeight * 0.25)) { secTgtRef.copy(controls.target); secPxT = setTimeout(() => { secPxT = 0; drawSecHandles(); }, 120); }
    }
    return f(sc, c);
  }; }

/* ---------- where to turn the working axes: also on the Measure tab and in Settings ---------- */
{ const a = $('ms-angle'); if (a) a.insertAdjacentHTML('afterend', '<button id="ms-axes" class="tb" title="Project axes: turn the X, Y, Z used for dimensions, moves and the view cube (View only)"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><path d="M5 19V5" stroke="#2563eb"/><path d="M5 19h14" stroke="#e5484d"/><path d="M5 19l8-8" stroke="#2f9e44"/></svg><span>Axes</span></button>'); }
document.addEventListener('click', e => { if (e.target.closest?.('#ms-axes,[data-axes]')) { e.preventDefault(); setDlg.hidden = true; $('frbtn').click(); } });
{ const f = renderSet; renderSet = function () { f(); if (setSec === 'units' && !setDlg.querySelector('[data-axes]')) setDlg.querySelector('.setpane')?.insertAdjacentHTML('beforeend', sRow('Project axes', '<button data-axes>Set up…</button>', 'Turn the X, Y and Z used by dimensions, moves, sections and the view cube (for a building that is not square to the file). ' + (frame.rx || frame.ry || frame.rz ? 'Now turned Z ' + frame.rz + '°' + (frame.rx ? ', X ' + frame.rx + '°' : '') + (frame.ry ? ', Y ' + frame.ry + '°' : '') + '.' : 'Now square to the file.'))); }; }

