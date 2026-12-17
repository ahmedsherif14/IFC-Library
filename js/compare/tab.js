'use strict';
/* compare/tab.js: Compare tab: list of changes, property differences, copy for Claude */

/* ---------- Compare: its own toolbar tab, with a window to pick the model and the two versions ---------- */
let cmpPanel;

function wire_compare_tab() {
  cmpPanel = document.createElement('div');
}

let cmpPick = null;

function renderCmp() {
  if (cmpPanel.hidden) return;
  const ls = coLoaded(), c = curCoord();
  let h = '<div class="aphd"><b>Compare versions</b><button class="ic" data-cmp="close" title="Close">✕</button></div>';
  if (!ls.length) { cmpPanel.innerHTML = h + '<span class="mute">Open a coordination model or a model from the Library first.</span>'; return; }
  if (compare) {
    /* while comparing, this part only says what is compared; showing and selecting live on the Compare toolbar (one place, always in sync) */
    cmpPanel.innerHTML = h + '<div class="cmpnow"><b>' + esc(compare.head.doc.name || '') + '</b> <span class="mute">V' + compare.head.n + ' against ' + esc(cmpV(compare.base)) + '</span></div>' +
      '<div class="cmpcnt"><span><i class="cx-added"></i>' + compare.add.size + ' added</span><span><i class="cx-changed"></i>' + compare.mod.size + ' changed</span><span><i class="cx-removed"></i>' + compare.del.size + ' removed</span>' + (compare.reid.size ? '<span><i class="cx-reid"></i>' + compare.reid.size + ' new GUID</span>' : '') + '</div>' +
      '<div class="row"><button data-cmpt2="list">Changes list</button><button data-cmp="end">End compare</button></div>' + cmpRulesHtml() + '<span class="mute">Show, hide and select added, changed or removed items with the Compare toolbar. Changed means the same item (same GlobalId, or the same class, name and shape when the GlobalId is new) with a different shape, position, Name, ObjectType, Tag or property value.</span>';
    return;
  }
  const L = ls.find(x => x.doc.id === cmpPick) || (active && ls.includes(active) ? active : ls[0]); cmpPick = L.doc.id;
  const vs = versionsOf(L.doc).slice().reverse(), o = (n, cur) => '<option value="' + n + '"' + (n === cur ? ' selected' : '') + '>V' + n + '</option>';
  /* a re-render (library update, scene change) keeps what was already picked in the two lists */
  const keepH = cmpPanel.dataset.m === L.doc.id ? +$('cmph')?.value : 0, keepB = cmpPanel.dataset.m === L.doc.id ? $('cmpb')?.value : ''; cmpPanel.dataset.m = L.doc.id;
  const head = vs.some(v => v.n === keepH) ? keepH : L.n, base = (vs.find(v => v.n < head) || vs.find(v => v.n !== head))?.n;
  h += '<label class="rbl">Model' + (c ? ' in ' + esc(c.name) : '') + ' <select id="cmpm">' + ls.map(x => '<option value="' + esc(x.doc.id) + '"' + (x === L ? ' selected' : '') + '>' + esc(x.doc.name || '') + '</option>').join('') + '</select></label>';
  /* against: another version of this model, or any version of any other library model */
  const others = (typeof docs !== 'undefined' ? docs : []).filter(d => d.id && d.id !== L.doc.id && versionsOf(d).length);
  if (vs.length < 2 && !others.length) { cmpPanel.innerHTML = h + '<span class="mute">This model has a single version. Add a new version, or another model to the Library, to compare.</span>'; return; }
  const ob = (d, n, on) => '<option value="' + esc(d.id) + ':' + n + '"' + (on ? ' selected' : '') + '>' + (d === L.doc ? '' : esc(d.name || '') + ' ') + 'V' + n + '</option>';
  const bsel = (vs.length > 1 ? '<optgroup label="' + esc(L.doc.name || 'This model') + '">' + vs.map(v => ob(L.doc, v.n, v.n === base)).join('') + '</optgroup>' : '') +
    others.map(d => '<optgroup label="' + esc(d.name || '') + '">' + versionsOf(d).slice().reverse().map((v, i) => ob(d, v.n, vs.length < 2 && d === others[0] && i === 0)).join('') + '</optgroup>').join('');
  cmpPanel.innerHTML = h + '<div class="row"><label class="rbl">Version <select id="cmph">' + vs.map(v => o(v.n, head)).join('') + '</select></label><label class="rbl">against <select id="cmpb">' + bsel + '</select></label></div>' +
    '<div class="row"><button data-cmp="go" class="on">Compare</button><button data-cmp="close">Cancel</button></div><span class="mute">Added elements show in green, changed in orange, removed in red. Against another model, items are matched by GlobalId, then by class, name and shape.</span>' + cmpRulesHtml();
  if (keepB && [...$('cmpb').options].some(x => x.value === keepB)) $('cmpb').value = keepB;
}

/* change rules: tolerance and ignored properties (compare.js cmpTol); open while any is set */
function cmpRulesHtml() {
  const t = cmpTol(), on = +t.pos || +t.size || t.ignore;
  return '<details class="cmprules"' + (on ? ' open' : '') + '><summary>Change rules' + (on ? ' <span class="mute">· ' + [+t.pos ? 'position ±' + t.pos + ' mm' : '', +t.size ? 'size ±' + t.size + ' mm' : '', t.ignore ? 'ignoring ' + esc(t.ignore) : ''].filter(Boolean).join(', ') + '</span>' : '') + '</summary>' +
    '<div class="row"><label class="rbl">Position ± <input id="cmptp" type="number" min="0" step="1" value="' + (+t.pos || 0) + '" style="width:70px"> mm</label><label class="rbl">Size ± <input id="cmpts" type="number" min="0" step="1" value="' + (+t.size || 0) + '" style="width:70px"> mm</label></div>' +
    '<label class="rbl">Ignore properties <input id="cmpti" value="' + esc(t.ignore) + '" placeholder="e.g. Volume*, Qto_*, Tag"></label>' +
    '<span class="mute">Moves and size changes up to the tolerance count as unchanged. Ignored properties (comma separated, * for any text) never count as a change.</span></details>';
}

/* Compare is one tool window (js/ui/tool-windows.js, key 'compare') with three parts: Versions, Changes, Properties */
let cmpBox, cmpTab = 'pick';

function cmpOpen(on, part) {
  if (on) { cmpTab = part || (cmpBox.hidden ? 'pick' : cmpTab); $('svpanel').hidden = true; }
  cmpBox.hidden = !on; cmpShow();
}

function cmpShow() {
  if (!cmpBox) return; const on = !cmpBox.hidden;
  if (!compare && cmpTab !== 'pick') cmpTab = 'pick';
  cmpPanel.hidden = !on || cmpTab !== 'pick'; cxList.hidden = !on || cmpTab !== 'list'; cxDiff.hidden = !on || cmpTab !== 'diff';
  for (const b of cmpBox.querySelectorAll('[data-cmpt]')) { b.classList.toggle('on', b.dataset.cmpt === cmpTab); b.disabled = b.dataset.cmpt !== 'pick' && !compare; }
  for (const b of toolsEl.querySelectorAll('[data-tool="cmp"]')) b.classList.toggle('on', on && cmpTab === 'pick');
  $('cx-list')?.classList.toggle('on', on && cmpTab === 'list'); $('cx-diff')?.classList.toggle('on', on && cmpTab === 'diff');
  if (on) { if (cmpTab === 'pick') renderCmp(); else if (cmpTab === 'list') renderCxList(); else renderCxDiff(); }
  if (on && cmpShown !== cmpTab + !!compare) { cmpShown = cmpTab + !!compare; try { fwFitOf(cmpBox); } catch {} }   // the window fits each part when it is shown
  if (!on) cmpShown = '';
}

let cmpShown = '';

/* a ribbon button opens its part of the window, or closes the window when that part is already showing */
const cmpToggle = part => cmpOpen(cmpBox.hidden || cmpTab !== part, part);

function wire_compare_tab_2() {
  cmpPanel.addEventListener('change', e => {
    if (e.target.id === 'cmpm') { cmpPick = e.target.value; renderCmp(); }
    if (['cmptp', 'cmpts', 'cmpti'].includes(e.target.id)) {
      store.set('cmp.tol', {pos:Math.max(0, +$('cmptp').value || 0), size:Math.max(0, +$('cmpts').value || 0), ignore:$('cmpti').value.trim()});
      if (compare) { cmpRecalc(); toast('Comparison updated with the new rules'); }
    }
  });
  cmpPanel.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.cmp;
    if (a === 'close') return cmpOpen(false);
    if (a === 'end') { exitCompare(); return renderCmp(); }
    if (a === 'go') {
      const h = +$('cmph').value, bv = $('cmpb').value, i = bv.lastIndexOf(':'), bd = bv.slice(0, i), bs = +bv.slice(i + 1);
      if (bd === cmpPick && h === bs) return toast('Pick two different versions');
      const bDoc = bd === cmpPick ? null : docs.find(d => d.id === bd); if (bd !== cmpPick && !bDoc) return toast('That model is no longer in the Library');
      let L = coLoaded().find(x => x.doc.id === cmpPick); if (!L) return;
      active = L; if (L.n !== h) { await switchVersion(L, h); L = coLoaded().find(x => x.doc.id === cmpPick); if (!L) return; active = L; }
      await runCompare(bs, bDoc); cmpShow();
    }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && cmpBox && !cmpBox.hidden && !e.target.closest?.('input,select,textarea')) cmpOpen(false); });
}

function wire_compare_tab_3() {
  toolsEl.addEventListener('click', e => { const b = e.target.closest('[data-tool="cmp"]'); if (b) { e.stopImmediatePropagation(); cmpToggle('pick'); } }, true);
  ribEl.addEventListener('click', e => { const b = e.target.closest('[data-rib-t="compare"]'); if (b) cmpOpen(true); });
}

function wire_compare_tab_4() {
  /* ================= Compare tab: what to show, select, list of changes, property differences, copy for Claude ================= */
  { const g0 = toolsEl.querySelector('.tgp[data-rib="compare"]');
    ribGroup('compare', '<label class="cxk" title="Show added items (green)"><input type="checkbox" id="cx-add" checked><i style="background:#22b45a"></i>Added</label><label class="cxk" title="Show changed items (orange)"><input type="checkbox" id="cx-mod" checked><i style="background:#f59e0b"></i>Changed</label>' +
      '<label class="cxk" title="Show removed items (red)"><input type="checkbox" id="cx-del" checked><i style="background:#e11d48"></i>Removed</label><label class="cxk" title="Show a pale copy where moved or resized items were"><input type="checkbox" id="cx-gh" checked><i style="background:#64748b;opacity:.5"></i>Old position</label><label class="tsel"><select id="cx-unch" aria-label="Unchanged items"><option value="ghost">Faded</option><option value="normal">Normal colours</option><option value="hide">Hidden</option></select><span>Unchanged</span></label>', 'Show');
    ribGroup('compare', tbBtn('cx-sadd', 'all', 'Added', 'Select the added items') + tbBtn('cx-smod', 'all', 'Changed', 'Select the changed items') + tbBtn('cx-sdel', 'all', 'Removed', 'Select the removed items') + tbBtn('cx-fit', 'fit', 'Fit changes', 'Zoom to everything that changed'), 'Select');
    ribGroup('compare', tbBtn('cx-list', 'list', 'Changes', 'List every change; click one to zoom to it') + tbBtn('cx-diff', 'diff', 'Properties', 'For the selected item: what is different between the two versions') + tbBtn('cx-csv', 'csv', 'CSV', 'Download the list of changes') + tbBtn('cx-copy', 'copy', 'Copy', 'Copy a summary of the changes to paste for Claude') + tbBtn('cx-rep', 'M3 5h18v14H3zM3 10h18M9 5v14', 'Report', 'Open every change in a table: sort, filter, save as CSV or Excel') + tbBtn('cx-cmt', 'M4 5h16v11H9l-5 4z', 'Comment', 'Comment on the selected change, filled in with what changed') + tbBtn('cx-end', 'M18 6L6 18M6 6l12 12', 'End', 'End the comparison'), 'Review');
    if (g0) g0.querySelector('.rbb').textContent = 'Pick versions…';
  }
}

const cxF = () => compare ? (compare.fl ||= {add:true, mod:true, unch:'ghost'}) : null;

function cxUI() {
  const on = !!compare; for (const id of ['cx-add', 'cx-mod', 'cx-del', 'cx-gh', 'cx-unch', 'cx-sadd', 'cx-smod', 'cx-sdel', 'cx-fit', 'cx-list', 'cx-diff', 'cx-csv', 'cx-copy', 'cx-rep', 'cx-cmt', 'cx-end']) { const el = $(id); if (el) el.disabled = !on; }
  if (on) { const fl = cxF(); $('cx-add').checked = fl.add; $('cx-mod').checked = fl.mod; $('cx-del').checked = compare.showDel; $('cx-gh').checked = fl.ghost !== false; $('cx-unch').value = fl.unch; }
  cmpShow();
}

function wire_compare_tab_5() {
  for (const k of ['add', 'mod']) $('cx-' + k).onchange = e => { cxF()[k] = e.target.checked; applyVis(); };
  cxGrp = store.get('cmp.grp', '');
  $('cx-gh').onchange = e => { if (!compare) return; cxF().ghost = e.target.checked; applyVis(); paint(); };
  $('cx-del').onchange = e => { if (compare) { compare.showDel = e.target.checked; applyVis(); } };
  $('cx-unch').onchange = e => { cxF().unch = e.target.value; applyVis(); paint(); };
  for (const [id, k] of [['cx-sadd', 'add'], ['cx-smod', 'mod'], ['cx-sdel', 'del']]) $(id).onclick = () => { if (!compare) return; if (k === 'del' && !compare.showDel) { compare.showDel = true; applyVis(); } setSel([...compare[k]]); if (compare[k].size) fitSel(); toast(compare[k].size + ' selected'); };
  $('cx-fit').onclick = () => { if (!compare) return; const ks = [...compare.add, ...compare.mod, ...(compare.showDel ? compare.del : [])]; if (!ks.length) return toast('No changes'); fitBox(boxOf(ks)); };
  $('cx-end').onclick = () => exitCompare();
  $('cx-csv').onclick = () => { const b = $('cmpcsv'); if (b) b.click(); else toast('Export is on the comparison banner'); };
  cxList = document.createElement('div');
  cxList.className = 'cxwin cmpsec';
  cxList.id = 'cxlist';
  cxList.hidden = true;
  $('svpanel').after(cxList);
  cxDiff = document.createElement('div');
  cxDiff.className = 'cxwin cxdiff cmpsec';
  cxDiff.id = 'cxdiff';
  cxDiff.hidden = true;
  cxList.after(cxDiff);
  cxList.addEventListener('click', e => {
    if (e.target.closest('[data-cxx]')) return cmpOpen(false);
    const f = e.target.closest('[data-cxf]'); if (f) { cxFilt = f.dataset.cxf; return renderCxList(); }
    const gh = e.target.closest('[data-cxg]'); if (gh) { const g = gh.dataset.cxg; cxShut.has(g) ? cxShut.delete(g) : cxShut.add(g); return renderCxList(); }
    const r = e.target.closest('.cxr'); if (r) { const k = r.dataset.k; if (compare.del.has(k) && !compare.showDel) { compare.showDel = true; applyVis(); cxUI(); } setSel([k]); fitSel(); if (!cxDiff.hidden) renderCxDiff(); }
  });
  cxList.addEventListener('input', e => { if (e.target.id === 'cxq') { cxQ = e.target.value.trim().toLowerCase(); renderCxList(); } });
  cxList.addEventListener('change', e => { if (e.target.id === 'cxgrp') { cxGrp = e.target.value; store.set('cmp.grp', cxGrp); cxShut.clear(); renderCxList(); } });
  $('cx-list').onclick = () => cmpToggle('list');
  cxDiff.addEventListener('click', e => { if (e.target.closest('[data-cxd]')) cmpOpen(false); if (e.target.closest('[data-cxc]')) cmpComment([...sel][0]); });
  $('cx-rep').onclick = () => cmpReport();
  $('cx-cmt').onclick = () => { if (sel.size !== 1) return toast('Select one item (in the 3D view or from Changes), then press Comment'); cmpComment([...sel][0]); };
  cxDiff.addEventListener('change', e => { if (e.target.id === 'cxall') { cxAll = e.target.checked; renderCxDiff(); } });
  $('cx-diff').onclick = () => cmpToggle('diff');
  /* the window that holds the three parts, with a tab row on top (same as Transform's Move / Rotate / Scale) */
  cmpBox = document.createElement('div'); cmpBox.className = 'svpanel cmpbox'; cmpBox.id = 'cmpbox'; cmpBox.hidden = true;
  cmpBox.innerHTML = '<div class="seg2 cmptabs">' + [['pick', 'Versions'], ['list', 'Changes'], ['diff', 'Properties']].map(([k, l]) => '<button type="button" data-cmpt="' + k + '">' + l + '</button>').join('') + '</div>';
  $('svpanel').after(cmpBox); cmpBox.append(cmpPanel, cxList, cxDiff); cmpPanel.hidden = cxList.hidden = cxDiff.hidden = false;
  cmpBox.addEventListener('click', e => { const b = e.target.closest('[data-cmpt],[data-cmpt2]'); if (b?.dataset.cmpt2) { cmpTab = b.dataset.cmpt2; return cmpShow(); } if (b && !b.disabled) { cmpTab = b.dataset.cmpt; cmpShow(); } });
}

/* why an item counts as changed: shape, moved or size (from the world box), name, type, tag, and properties (from compareProps) */
function cxWhy(k) {
  const a = compare.sig.get(k)?.split('|'), b = compare.sig.get(compare.pairs.get(k))?.split('|'); if (!a || !b) return ''; const r = [];
  if (compare.reid.has(k)) r.push('new GUID');
  const t = cmpTol(), sizeSame = [1, 2, 3].every(i => Math.abs((+a[i + 3] - +a[i]) - (+b[i + 3] - +b[i])) <= +t.size);
  if (a[0] !== b[0]) r.push('shape'); else if (!cmpGeoSame(a.join('|'), b.join('|'))) r.push(sizeSame ? 'moved' : 'size');
  if (a[7] !== b[7] && !cmpIgn('Name')) r.push('name'); if (a[8] !== b[8] && !cmpIgn('ObjectType')) r.push('type'); if (a[9] !== b[9] && !cmpIgn('Tag')) r.push('tag');
  if ((compare.pdiff?.get(k)?.d || []).some(([p]) => !['Name', 'ObjectType', 'Tag'].includes(p))) r.push('properties');
  return r.join(', ');
}

function cxRows() {
  if (!compare) return []; const out = [], H = compare.head, B = compare.base;
  const reidOnly = new Set([...compare.reid].filter(k => !compare.mod.has(k)));
  for (const [st, set, L] of [['added', compare.add, H], ['changed', compare.mod, H], ['removed', compare.del, B], ['reid', reidOnly, H]]) for (const k of set) { const {id} = parseKey(k), g = val(lineOf(L, id).GlobalId); out.push({st, k, name:nameOf(L, id), cls:ifcClass(L, id), g, why:st === 'changed' ? cxWhy(k) : st === 'reid' ? 'same item, new GUID' : ''}); }
  return out;
}

let cxList;

let cxDiff;

let cxFilt = 'all', cxQ = '';

/* the groups a row belongs to: its class, its storey, or each property that changed on it */
function cxGroupsOf(r) {
  if (cxGrp === 'cls') return [r.cls];
  const L = r.st === 'removed' ? compare.base : compare.head, id = parseKey(r.k).id;
  if (cxGrp === 'storey') { let e = null; try { e = buildIndex(L).get(id); } catch {} return [e?.Storey || '(no storey)']; }
  if (r.st !== 'changed') return ['(' + (r.st === 'reid' ? 'new GUID' : r.st) + ')'];
  const ps = (compare.pdiff?.get(r.k)?.d || []).map(([p]) => p), why = (r.why || '').split(', ').filter(w => ['shape', 'moved', 'size'].includes(w));
  return [...why.map(w => '(' + w + ')'), ...ps].length ? [...why.map(w => '(' + w + ')'), ...ps] : ['(other)'];
}

const cxRowHtml = r => '<div class="cxr" data-k="' + esc(r.k) + '"><i class="cx-' + r.st + '"></i><span>' + esc(r.name) + '<small class="mute">' + esc(r.cls) + (r.why ? ' · ' + esc(r.why) : '') + '</small></span></div>';

function renderCxList() {
  if (cxList.hidden || !compare) return; const rows = cxRows(), n = s => rows.filter(r => r.st === s).length;
  const vis = rows.filter(r => (cxFilt === 'all' || r.st === cxFilt) && (!cxQ || (r.name + ' ' + r.cls + ' ' + r.g).toLowerCase().includes(cxQ)));
  const ae = document.activeElement?.id === 'cxq';
  let body;
  if (cxGrp) {
    /* grouped: each group has a bar (green added, orange changed, red removed, grey new GUID) sized against the biggest group, so the headers read as a small chart */
    const G = new Map(); for (const r of vis) for (const g of cxGroupsOf(r)) { const x = G.get(g) || G.set(g, {rows:[], c:{added:0, changed:0, removed:0, reid:0}}).get(g); x.rows.push(r); x.c[r.st]++; }
    const gs = [...G].sort((a, b) => b[1].rows.length - a[1].rows.length || String(a[0]).localeCompare(String(b[0]))), max = Math.max(1, ...gs.map(([, x]) => x.rows.length)); let left = 800;
    body = gs.map(([g, x]) => { const shut = cxShut.has(g), rs = shut ? [] : x.rows.slice(0, Math.max(0, left)); left -= rs.length;
      return '<div class="cxg" data-cxg="' + esc(g) + '"><span class="cxga">' + (shut ? '▸' : '▾') + '</span><b>' + esc(g) + '</b><span class="cxbar">' + ['added', 'changed', 'removed', 'reid'].map(st => x.c[st] ? '<i class="cx-' + st + '" style="width:' + (100 * x.c[st] / max).toFixed(1) + '%"></i>' : '').join('') + '</span><span class="mute">' + x.rows.length + '</span></div>' + rs.map(cxRowHtml).join(''); }).join('');
  } else body = vis.slice(0, 800).map(cxRowHtml).join('');
  cxList.innerHTML = '<div class="aphd"><b>Changes · V' + compare.head.n + ' vs ' + esc(cmpV(compare.base)) + '</b><button class="ic" data-cxx title="Close">✕</button></div>' +
    '<div class="seg2">' + [['all', 'All ' + rows.length], ['added', 'Added ' + n('added')], ['changed', 'Changed ' + n('changed')], ['removed', 'Removed ' + n('removed')], ...(n('reid') ? [['reid', 'New GUID ' + n('reid')]] : [])].map(([v, l]) => '<button data-cxf="' + v + '"' + (cxFilt === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>' +
    '<div class="row" style="margin:6px 0;flex-wrap:nowrap"><input id="cxq" placeholder="Filter by name, class or GUID" value="' + esc(cxQ) + '" style="flex:1;min-width:140px"><select id="cxgrp" title="Group the changes" style="width:auto"><option value="">No groups</option><option value="cls"' + (cxGrp === 'cls' ? ' selected' : '') + '>By class</option><option value="storey"' + (cxGrp === 'storey' ? ' selected' : '') + '>By storey</option><option value="prop"' + (cxGrp === 'prop' ? ' selected' : '') + '>By property</option></select></div>' +
    '<div class="cxrows">' + body + (vis.length > 800 ? '<p class="mute">First 800 shown.</p>' : '') + (vis.length ? '' : '<p class="mute">Nothing here.</p>') + '</div>';
  if (ae) { const q = $('cxq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  else cmpRefit();
}

let cxGrp = '', cxShut = new Set();   // cxGrp is read from storage at start-up (wire_compare_tab_5)

/* the window grows or shrinks with what its part shows (a new selection, a filter), unless it was resized by hand */
const cmpRefit = () => { try { const w = cmpBox?.closest('.fwin'); if (w) fwFit(w, true); } catch {} };

let cxAll = false;

function renderCxDiff() {
  if (cxDiff.hidden || !compare) return; const k = [...sel][0];
  let h = '<div class="aphd"><b>Property differences</b><button class="ic" data-cxd title="Close">✕</button></div>';
  if (!k) { cxDiff.innerHTML = h + '<p class="mute">Select one item (in the 3D view or from Changes).</p>'; return; }
  const P = parseKey(k), o = (P.L === compare.head ? compare.pairs.get(k) : P.L === compare.base ? compare.rev.get(k) : null) || null, Q = o ? parseKey(o) : null;
  const flat = (L, id) => { let e = null; try { e = buildIndex(L).get(id); } catch {} if (!e) return {}; const r = {}; for (const a of ATTRS) if (a !== 'Model') r[a] = e[a]; for (const [x, v] of Object.entries(e.props)) if (!x.startsWith('Location.')) r[x] = v; return r; };
  const hv = P.L === compare.head ? flat(P.L, P.id) : Q ? flat(Q.L, Q.id) : {}, bv = P.L === compare.base ? flat(P.L, P.id) : Q ? flat(Q.L, Q.id) : {};
  const keys = [...new Set([...Object.keys(hv), ...Object.keys(bv)])].sort((a, b) => (ATTRS.includes(a) ? 0 : 1) - (ATTRS.includes(b) ? 0 : 1) || a.localeCompare(b));
  const diff = keys.filter(x => String(hv[x] ?? '') !== String(bv[x] ?? '')), show = cxAll ? keys : diff;
  h += '<p class="mute" style="margin:2px 0 6px">' + esc(nameOf(P.L, P.id)) + ' · ' + (o || P.L === compare.base ? '' : 'only in ' + esc(cmpV(compare.head)) + ' · ') + (Q || P.L === compare.head ? '' : 'only in ' + esc(cmpV(compare.base)) + ' · ') + diff.length + ' different</p>' +
    (P.L === compare.head && compare.mod.has(k) && (w => w ? '<p class="mute" style="margin:0 0 6px">Changed: ' + esc(w) + '</p>' : '')(cxWhy(k)) || '') +
    '<div class="row" style="margin:0 0 6px"><button data-cxc title="Open a new comment on this item, filled in with what changed">Comment on this change</button></div>' +
    '<label class="chk"><input type="checkbox" id="cxall"' + (cxAll ? ' checked' : '') + '> Show all properties</label>' +
    '<table class="cxt"><tr><th>Property</th><th>' + esc(cmpV(compare.base)) + '</th><th>' + esc(cmpV(compare.head)) + '</th></tr>' + show.map(x => { const d = String(hv[x] ?? '') !== String(bv[x] ?? ''); return '<tr' + (d ? ' class="d"' : '') + '><td>' + esc(x) + '</td><td>' + esc(String(bv[x] ?? '—')) + '</td><td>' + esc(String(hv[x] ?? '—')) + '</td></tr>'; }).join('') + '</table>' + (show.length ? '' : '<p class="mute">No property differences.</p>');
  cxDiff.innerHTML = h; cmpRefit();
}

function wire_compare_tab_6() {
  $('cx-copy').onclick = () => { if (!compare) return; const rows = cxRows(), by = s => rows.filter(r => r.st === s);
    const t = 'Comparison of ' + (compare.head.doc.name || '') + ' V' + compare.head.n + ' against ' + cmpV(compare.base) + ' (IFC Library):\n' +
      ['added', 'changed', 'removed', 'reid'].filter(s => s !== 'reid' || by(s).length).map(s => { const l = by(s); return ({added:'Added', changed:'Changed', removed:'Removed', reid:'Same item with a new GUID'})[s] + ': ' + l.length + (l.length ? '\n' + l.slice(0, 150).map(r => '- ' + r.name + ' (' + r.cls + ', GUID ' + r.g + ')' + (r.why ? ': ' + r.why : '')).join('\n') + (l.length > 150 ? '\n- …and ' + (l.length - 150) + ' more' : '') : ''); }).join('\n');
    copyText(t, 'Summary copied — paste it in a chat with Claude'); };
  cxUI();
}
