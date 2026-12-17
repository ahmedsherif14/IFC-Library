'use strict';
/* search/sets-panel.js: Selection and Sets panels */

function wire_search_sets_panel() {
  fqWatch('sets', renderSetsPanel);
  /* ================= Selection and Sets panels ================= */
  for (const [id, t] of [['p-sel', 'Selection'], ['p-zsets', 'Sets']]) { const d = document.createElement('div'); d.className = 'pane'; d.id = id; d.hidden = true; $('browser').appendChild(d); }
  PANELS.push({k:'selection', t:'Selection', tab:'sel', els:['p-sel']});
  pOf('search').els.push('p-zsets');   // saved sets sit under the search in the Search tab (one place for finding items)
  for (const id of ['p-sel', 'p-zsets']) pHome.set(id, {parent:$('browser'), next:null});
}

/* what a set holds in the models now open (search sets re-run, selection sets by GUID); cached until the view or the set changes */
const setCache = new Map();

let setSig = '';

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

function wire_search_sets_panel_2() {
  document.addEventListener('click', e => { if (e.target.closest?.('[data-gosets]')) { e.preventDefault(); zShow('search'); } });
}

let setsAll;

function wire_search_sets_panel_3() {
  setsAll = store.get('setsAll', false);
  $('p-zsets').addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-zsall]')) { setsAll = !setsAll; store.set('setsAll', setsAll); return renderSetsPanel(); }
    if (t.id === 'zsfromsel') return newSet($('zsn').value.trim(), 'selection');
    if (t.id === 'zsfromq') return newSet($('zsn').value.trim(), 'search');
    if (t.closest('.zsren')) return;
    const b = t.closest('[data-zsa]'), a = b?.dataset.zsa, row = t.closest('[data-zs]'), st = row && sets.find(x => x.id === row.dataset.zs); if (!a) return;
    if (a === 'colour') { setLook('p:sets'); scheduleLooks(); return tab('look'); }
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
  $('p-sel').addEventListener('click', e => {
    const t = e.target;
    const u = t.closest('[data-unsel]'); if (u) return setSel([u.dataset.unsel], 'remove');
    if (t.closest('[data-zsclear]')) return setSel([]);
    if (t.closest('[data-zsprev]')) return selPrev();
    const c = t.closest('[data-scls]'); if (c) return setSel([...sel].filter(k => (meshByKey.get(k)?.userData.cls || '?') === c.dataset.scls));
    const a = t.closest('[data-a]')?.dataset.a; if (a && !composing) return $(a).click();
    if (t.id === 'zsnew') return newSet($('zsname').value.trim(), 'selection');
    if (t.id === 'zsto-add' || t.id === 'zsto-rep') { const st = sets.find(x => x.id === $('zsto').value); if (st) updSet(st, {items:t.id === 'zsto-add' ? mergeItems(st.items, selItems(sel)) : selItems(sel)}, t.id === 'zsto-add' ? 'Added to “' + st.name + '”' : '“' + st.name + '” now holds the ' + sel.size + ' selected items'); return; }
    const r = t.closest('[data-zone]'); if (r) { const m = meshByKey.get(r.dataset.zone); if (m?.userData.wb) fitBox(m.userData.wb.clone()); }
  });
  $('p-sel').addEventListener('dblclick', e => { const r = e.target.closest('[data-zone]'); if (r) { setSel([r.dataset.zone]); fitSel(); } });
}

function renderSetsPanel() {
  const p = $('p-zsets'); if (!p || p.hidden) return;
  const ae = document.activeElement; if (p.contains(ae) && /^(text|search|)$/.test(ae.type || '') && ae.tagName === 'INPUT' && ae.dataset.fq !== 'sets') return;
  const cp = projOf(), all = setsAll ? sets : sets.filter(s => (s.project || UNSORTED) === cp), open = views.some(v => v.role === 'view');
  const list = fqOn('sets') ? all.filter(s => fqHit('sets', s.name, s.kind === 'search' ? 'search set' : 'selection set', setsAll ? s.project || UNSORTED : '')) : all;
  let h = '<h3>Sets</h3><div class="row"><input id="zsn" placeholder="Name for a new set" style="flex:1 1 140px"><button id="zsfromsel"' + (sel.size ? '' : ' disabled') + ' title="Keeps exactly the selected items (by GUID)">＋ From selection</button><button id="zsfromq" title="Keeps the conditions now in the Search tab and re-runs them, so it follows new versions">＋ From search</button></div>' +
    '<div class="scopebar">' + (setsAll ? 'Sets from all projects' : 'Sets in <b>' + esc(cp) + '</b>') + '<button class="ic" data-zsall>' + (setsAll ? 'Only this project' : 'All projects') + '</button></div>';
  if (all.length > 1 || fqOn('sets')) h += fqHtml('sets', 'Search sets');
  if (!all.length) h += '<p class="mute">No sets yet. A selection set keeps the exact items; a search set keeps conditions and re-runs them.</p>';
  else if (!list.length) h += '<p class="mute fqnone">No sets match. Esc clears the search.</p>';
  else h += list.map(st => { const n = open ? setKeys(st).size : null, srch = st.kind === 'search';
    return '<div class="zset" data-zs="' + esc(st.id) + '"><button class="zsop" data-zsa="sel" title="Select these items (Ctrl+click adds to the selection)"><b>' + (srch ? '⌕ ' : '▣ ') + esc(st.name || 'Untitled') + '</b><span class="mute">' + (srch ? 'Search set' : 'Selection set') + (n != null ? ' · ' + n + ' in view' : '') + (setsAll ? ' · ' + esc(st.project || UNSORTED) : '') + '</span></button>' +
      '<button class="ic" data-zsa="upd" title="' + (srch ? 'Update: use the conditions now in the Search tab' : 'Update: replace its items with the current selection') + '">⟳</button>' +
      (srch ? '<button class="ic" data-zsa="load" title="Open its conditions in the Search tab">⌕</button>' : '<button class="ic" data-zsa="add" title="Add the selected items to this set">＋</button><button class="ic" data-zsa="rem" title="Take the selected items out of this set">−</button>') +
      '<button class="ic" data-zsa="iso" title="Isolate these items">◎</button><button class="ic" data-zsa="ren" title="Rename">✎</button><button class="ic" data-zsa="del" title="Delete this set">✕</button></div>'; }).join('');
  if (all.length) h += '<div class="row" style="margin-top:8px"><button data-zsa="colour" title="Colour the model by these sets, everything else faded (Colours tab)">Colour by sets</button></div>';
  p.innerHTML = h;
}

function sure(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; const t = b.textContent; b.textContent = 'Sure?'; b.classList.add('sure'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = t; b.classList.remove('sure'); } }, 3000); return false; }

function renderSelPanel() {
  const p = $('p-sel'); if (!p || p.hidden) return;
  if (p.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const selSets = projSets().filter(s => s.kind === 'selection');
  const setRow = '<div class="row"><input id="zsname" placeholder="Name for a new set" style="flex:1 1 140px"><button id="zsnew"' + (sel.size ? '' : ' disabled') + '>Save as set</button></div>' +
    (selSets.length && sel.size ? '<div class="row"><select id="zsto" style="flex:1 1 140px" aria-label="Set">' + selSets.map(s => '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>').join('') + '</select><button id="zsto-add" title="Add the selected items to this set">Add to set</button><button id="zsto-rep" title="Replace what the set holds with the selected items">Replace set</button></div>' : '');
  const prev = '<button data-zsprev title="Go back to the selection before this one (P)"' + (UND.selHist.length ? '' : ' disabled') + '>Select previous</button>';
  if (!sel.size) { p.innerHTML = '<h3>Selection</h3><p class="mute">Nothing selected. Click items in the 3D view or the tree; Ctrl+click adds, Shift+click removes, drag a box to select many.</p><div class="row">' + prev + '</div>'; return; }
  const keys = [...sel], by = new Map(), multi = views.filter(v => v.role === 'view').length > 1;
  for (const k of keys) { const c = meshByKey.get(k)?.userData.cls || '?'; by.set(c, (by.get(c) || 0) + 1); }
  p.innerHTML = '<h3>Selection · ' + keys.length + '</h3>' + selBtns().replace('</div>', '<button data-zsclear>Clear</button>' + prev + '</div>') + setRow +
    '<div class="selcls">' + [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => '<button data-scls="' + esc(c) + '" title="Keep only these in the selection">' + esc(c) + '<em>' + n + '</em></button>').join('') + '</div>' +
    keys.slice(0, 1000).map(k => { const {L, id} = parseKey(k); return L ? '<div class="zselrow" data-zone="' + esc(k) + '" title="Click: zoom to it · double-click: select only this"><span>' + esc(nameOf(L, id)) + '</span><span class="mute">' + esc((multi ? (L.doc.name || '') + ' · ' : '') + ifcClass(L, id)) + '</span><button class="ic" data-unsel="' + esc(k) + '" title="Take out of the selection">✕</button></div>' : ''; }).join('') +
    (keys.length > 1000 ? '<p class="mute">First 1000 shown.</p>' : '');
}

function wire_search_sets_panel_4() {
  document.addEventListener('click', e => { if (e.target.closest?.('[data-gosel]')) { e.preventDefault(); zShow('selection'); } });
}
