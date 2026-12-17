'use strict';
/* ui/menus.js: right-click menu in the 3D view, Select same menu */

/* ================= right-click menu in the 3D view ================= */
let ctx3;

function wire_ui_menus() {
  ctx3 = popNew('ctx3', {onClose: () => ctx3.classList.remove('smmenu')});
  cv.addEventListener('pointerdown', e => { if (e.button === 2) rDown = {x:e.clientX, y:e.clientY}; });
  cv.addEventListener('pointerup', e => {
    if (e.button !== 2 || !rDown) return; const d = rDown; rDown = null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || !views.length) return;
    if (measureMode === 'poly' || measureMode === 'area') return mxFinish();
    if (measureMode) return setMeasure(null);
    const h = pick(e.clientX, e.clientY); ctxHit = h;
    if (h && !sel.has(h.object.userData.key)) setSel([h.object.userData.key]);
    ctxOpen(e.clientX, e.clientY);
  });
  ctx3.addEventListener('click', e => {
    const t = e.target.closest('[data-cx]'); if (!t || t.disabled || t.type === 'color') return; const a = t.dataset.cx; popClose(ctx3);
    const keys = [...sel];
    if (a === 'zoom') fitSel(); else if (a === 'hide') $('hide').click(); else if (a === 'iso') $('iso').click();
    else if (a === 'trn') { fadeKeys = new Set([...meshByKey.keys()].filter(k => !sel.has(k))); scheduleLooks(); toast('Others faded for now — right-click › Unhide all to undo'); }
    else if (a.startsWith('rel:')) selRel(a.slice(4), e.ctrlKey || e.metaKey);
    else if (a === 'room') selSameRoom(); else if (a === 'selbox') selInSections(e.ctrlKey || e.metaKey);
    else if (a === 'selall') $('hs-all').click(); else if (a === 'selinv') $('hs-inv').click(); else if (a === 'isooff') $('iso').click(); else if (a === 'hover') hovSet(!hovOn);
    else if (a.startsWith('same:')) { const P = parseKey(keys[0]), e2 = buildIndex(P.L).get(P.id), f = a.slice(5); findSimilar(f, e2[f]); }
    else if (a.startsWith('tr:')) setOverride(keys, {o:1 - +a.slice(3)/100});
    else if (a === 'ovclr') setOverride(keys, null);
    else if (a === 'cmt') $('cmt').click(); else if (a === 'move') { if ($('mvpanel').hidden) $('mv').click(); }
    else if (a === 'props') zShow('props');
    else if (a === 'newset') { zShow('selection'); setTimeout(() => $('zsname')?.focus(), 50); }
    else if (a.startsWith('addset:')) { const st = sets.find(x => x.id === a.slice(7)); if (st) updSet(st, {items:mergeItems(st.items, selItems(sel))}, 'Added to “' + st.name + '”'); }
    else if (a === 'secface' && ctxHit?.face) { const h = ctxHit, fn = h.face.normal.clone().transformDirection(h.object.matrixWorld); const n = fn.dot(camera.getWorldDirection(new THREE.Vector3())) > 0 ? fn : fn.negate(); addSection('face', n.toArray(), n.dot(h.point) - 0.001); toast('Section placed on the face'); }
    else if (a === 'secbox') { if (sections.some(s => s.box)) $('sx-box').click(); addSectionBox(); }
    else if (a === 'mshort') { const k = keys[0]; setMeasure('short'); mShortA = k; toast('Now click the second element'); }
    else if (a === 'vol') $('ms-vol').click();
    else if (a === 'guid') { const g = keys.map(k => { const P = parseKey(k); return P.L ? val(lineOf(P.L, P.id).GlobalId) : ''; }).filter(Boolean).join('\n'); navigator.clipboard?.writeText(g).then(() => toast('Copied ' + keys.length + ' GUID' + (keys.length > 1 ? 's' : '')), () => toast(g.slice(0, 200))); }
    else if (a === 'unhide') { $('reset').click(); if (fadeKeys) { fadeKeys = null; scheduleLooks(); } }
    else if (a === 'fit') fitAll(); else if (a === 'clear') setSel([]); else if (a === 'selprev') selPrev();
  });
  ctx3.addEventListener('change', e => { if (e.target.dataset.cx === 'col') { ovCol = e.target.value; store.set('ovCol', ovCol); setOverride([...sel], {c:ovCol}); popClose(ctx3); } });
  /* Select same menu (sameMenu below) */
  ctx3.addEventListener('click', e => { const b = e.target.closest('[data-smgo]'); if (!b) return; e.stopPropagation(); smRun([...ctx3.querySelectorAll('[data-smf]:checked')].map(c => ({f: c.dataset.smf, op: '=', v: c.dataset.smv})), b.dataset.smgo); });
  ctx3.addEventListener('dblclick', e => { const r = e.target.closest('.smrow'); if (!r) return; const c = r.querySelector('input'); smRun([{f: c.dataset.smf, op: '=', v: c.dataset.smv}], 'all'); });
  ctx3.addEventListener('input', e => { if (!e.target.classList.contains('smq')) return; const q = e.target.value.trim().toLowerCase(); ctx3.querySelectorAll('.smprops .smrow').forEach(r => r.hidden = !!q && !r.textContent.toLowerCase().includes(q)); });
  ctx3.addEventListener('keydown', e => { if (e.target.classList?.contains('smq')) e.stopPropagation(); });
}

let rDown = null, ctxHit = null;

function ctxOpen(x, y) {
  const n = sel.size, k1 = [...sel][0], P = k1 && parseKey(k1), e = P?.L ? (() => { try { return buildIndex(P.L).get(P.id); } catch { return null; } })() : null;
  const b = (a, l, dis, t) => '<button data-cx="' + a + '"' + (dis ? ' disabled' : '') + (t ? ' title="' + esc(t) + '"' : '') + '>' + l + '</button>';
  const same = e ? ['Class', 'Type', 'Name', 'Material', 'Storey', 'ObjectType'].filter(f => e[f]).map(f => b('same:' + f, f + ': <span class="zst">' + esc(String(e[f]).slice(0, 40)) + '</span>')).join('') : '';
  const ss = projSets().filter(s => s.kind === 'selection'), rc = n ? relCounts() : {}, rooms = n && n <= 2000 ? roomsOfSel() : new Set();
  let h = n ? '<h4>' + (n === 1 && P?.L ? esc(nameOf(P.L, P.id)) : n + ' items selected') + '</h4>' +
      b('zoom', 'Zoom to') + b('hide', 'Hide') + b('iso', 'Isolate (hide others)') + b('trn', 'Make others see-through', false, 'Everything else turns faded while you look at these') + '<hr>' +
      (same ? '<h4>Select all with the same</h4>' + same + (rooms.size ? b('room', 'Room: <span class="zst">' + esc([...rooms].slice(0, 2).join(', ').slice(0, 40)) + (rooms.size > 2 ? ' +' + (rooms.size - 2) : '') + '</span>', false, 'Everything in the same room(s)') : '') + '<hr>' : '') +
      (rc.con || rc.hosted || rc.host ? '<h4>Select related (from the IFC)</h4>' + (rc.con ? b('rel:con', 'Connected items <span class="zst">' + rc.con + '</span>', false, 'Items joined to these (wall joins, coverings, connected pipes and ducts). Ctrl+click adds.') : '') +
        (rc.hosted ? b('rel:hosted', 'Hosted items <span class="zst">' + rc.hosted + '</span>', false, 'Doors and windows in these walls, and the parts of an assembly. Ctrl+click adds.') : '') + (rc.host ? b('rel:host', 'Host <span class="zst">' + rc.host + '</span>', false, 'The wall a door or window sits in, or the assembly a part belongs to') : '') + '<hr>' : '') +
      '<h4>Appearance</h4><div class="zr"><span style="padding:0 8px">Colour</span><input type="color" data-cx="col" value="' + esc(ovCol) + '"></div><div class="zr"><span style="padding:0 8px">See-through</span>' + [25, 50, 75, 90].map(v => b('tr:' + v, v + '%')).join('') + '</div>' + b('ovclr', 'Back to normal colour') + '<hr>' +
      b('cmt', 'Comment…') + b('move', 'Move / rotate…') + b('props', 'Properties') + b('newset', 'Save as a set…') +
      (ss.length ? '<details><summary style="padding:5px 8px;cursor:pointer">Add to set</summary>' + ss.map(s => b('addset:' + s.id, esc(s.name))).join('') + '</details>' : '') + '<hr>' +
      (ctxHit?.face ? b('secface', 'Section plane on this face') : '') + b('secbox', 'Section box around these') + b('mshort', 'Measure shortest distance from here') + b('vol', 'Volume') + b('guid', 'Copy GUID' + (n > 1 ? 's' : '')) + '<hr>'
    : '<h4>3D view</h4>';
  h += b('selall', 'Select all visible', false, 'Ctrl+A') + b('selinv', 'Invert selection') + (activePlanes.length ? b('selbox', 'Select inside the sections', false, 'Everything the section box or planes keep') : '') + '<hr>' +
    (isoSet ? b('isooff', 'Isolate off', false, 'I') : '') + b('unhide', 'Unhide all') + b('fit', 'Fit all') + b('hover', (hovOn ? '✓ ' : '') + 'Hover highlight', false, 'Light up the item under the pointer and show its name and class') + b('selprev', 'Select previous', !UND.selHist.length, 'Go back to the selection before this one (P)') + (n ? b('clear', 'Clear selection') : '');
  ctx3.innerHTML = h; popAt(ctx3, x + 2, y + 2);
}

/* ---------- Select same: attributes and every property, tick one or several, match all or any ---------- */
function sameMenu(x, y) {
  const P = parseKey([...sel][0]); let e = null; try { e = buildIndex(P.L).get(P.id); } catch {}
  if (!e) return toast('No properties for this item');
  const F = ['Class', 'Type', 'Name', 'ObjectType', 'PredefinedType', 'Material', 'Storey', 'Tag', 'Description', 'Model'].filter(f => e[f] !== '' && e[f] != null).map(f => [f, e[f]]);
  const PR = Object.entries(e.props || {}).filter(([, v]) => v !== '' && v != null).sort((a, b) => a[0].localeCompare(b[0]));
  const row = ([f, v]) => '<label class="smrow" title="' + esc(f + ' = ' + v) + '"><input type="checkbox" data-smf="' + esc(f) + '" data-smv="' + esc(String(v)) + '"><span class="smf">' + esc(f) + '</span><span class="zst">' + esc(String(v).slice(0, 50)) + '</span></label>';
  ctx3.innerHTML = '<h4>Select all with the same…</h4><p class="mute smhint">Tick one or more, then Select. Double-click a line to use it alone.</p>' +
    '<div class="smlist">' + F.map(row).join('') + (PR.length ? '<div class="smsub">Properties (' + PR.length + ')</div><input class="smq" placeholder="Filter properties">' + '<div class="smprops">' + PR.map(row).join('') + '</div>' : '') + '</div>' +
    '<div class="smgo"><button data-smgo="all" class="on">Select: match all ticked</button><button data-smgo="any">Match any</button></div>';
  ctx3.classList.add('smmenu'); popAt(ctx3, x, y);
  (ctx3.querySelector('[data-smf="Type"]') || ctx3.querySelector('[data-smf="Class"]'))?.click();
}

function smRun(conds, match) {
  if (!conds.length) return toast('Tick at least one line');
  find = {conds, match, scope: find.scope === 'sel' ? 'view' : find.scope}; store.set('find', find);
  views.filter(L => L.role === 'view' && !L.idx).forEach(buildIndex); runFind(find);
  popClose(ctx3);
}
