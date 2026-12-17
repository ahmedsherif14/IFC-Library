'use strict';
/* search/select-more.js: more ways to select (right-click menu and Home > Selection) and the hover highlight.
   - selConnected / selHosted / selHost: items linked by the IFC's own relations (relGraph, read once per model)
   - selSameRoom: items in the same room(s) as the selection (locOf in model/rooms.js)
   - selInSections: everything the section box or planes keep on screen
   - hover: the item under the pointer gets a light outline-like tint and a small name · class tooltip */

/* ---------- IFC relations: connected (RelConnects*, ports, coverings) and hosted (openings → fillers, voids, aggregates) ---------- */
function relGraph(L) {
  if (L.selRel) return L.selRel;
  const M = L.modelID, con = new Map(), host = new Map(), hostOf = new Map();
  const ids = t => { if (t == null) return []; try { const v = ifc.GetLineIDsWithType(M, t), o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); return o; } catch { return []; } };
  const line = id => { try { return ifc.GetLine(M, id, false); } catch { return null; } };
  const ref = r => r?.value ?? r?.expressID ?? null;
  const link = (a, b) => { if (a == null || b == null || a === b) return; (con.get(a) || con.set(a, new Set()).get(a)).add(b); (con.get(b) || con.set(b, new Set()).get(b)).add(a); };
  const hosts = (h, c) => { if (h == null || c == null || h === c) return; (host.get(h) || host.set(h, new Set()).get(h)).add(c); if (!hostOf.has(c)) hostOf.set(c, h); };
  for (const t of [WebIFC.IFCRELCONNECTSELEMENTS, WebIFC.IFCRELCONNECTSPATHELEMENTS, WebIFC.IFCRELCONNECTSWITHREALIZINGELEMENTS])
    for (const rid of ids(t)) { const r = line(rid); if (r) link(ref(r.RelatingElement), ref(r.RelatedElement)); }
  for (const rid of ids(WebIFC.IFCRELCOVERSBLDGELEMENTS)) { const r = line(rid); if (r) for (const c of [].concat(r.RelatedCoverings || [])) link(ref(r.RelatingBuildingElement), ref(c)); }
  /* MEP: port → element (IFC2x3 RelConnectsPortToElement, IFC4 ports nested in their element), then port ↔ port */
  const portEl = new Map();
  for (const rid of ids(WebIFC.IFCRELCONNECTSPORTTOELEMENT)) { const r = line(rid); if (r) portEl.set(ref(r.RelatingPort), ref(r.RelatedElement)); }
  const nests = ids(WebIFC.IFCRELNESTS).map(line).filter(Boolean);
  for (const r of nests) for (const o of [].concat(r.RelatedObjects || [])) { const p = ref(o); if (!portEl.has(p) && !L.meshes.has(p)) portEl.set(p, ref(r.RelatingObject)); }
  for (const rid of ids(WebIFC.IFCRELCONNECTSPORTS)) { const r = line(rid); if (r) link(portEl.get(ref(r.RelatingPort)), portEl.get(ref(r.RelatedPort))); }
  /* hosted: wall → opening (voids) → door/window (fills); the opening itself is not drawn, so the wall hosts the filler */
  const openHost = new Map();
  for (const rid of ids(WebIFC.IFCRELVOIDSELEMENT)) { const r = line(rid); if (!r) continue; const h = ref(r.RelatingBuildingElement), o = ref(r.RelatedOpeningElement); openHost.set(o, h); if (L.meshes.has(o)) hosts(h, o); }
  for (const rid of ids(WebIFC.IFCRELFILLSELEMENT)) { const r = line(rid); if (!r) continue; const o = ref(r.RelatingOpeningElement), f = ref(r.RelatedBuildingElement); hosts(openHost.get(o) ?? o, f); }
  for (const rid of ids(WebIFC.IFCRELPROJECTSELEMENT)) { const r = line(rid); if (r) hosts(ref(r.RelatingElement), ref(r.RelatedFeatureElement)); }
  /* parts: an assembly (stair, curtain wall, roof…) hosts its parts; spatial wholes (site, storey, space) are left out */
  const spatial = id => /^Ifc(Project|Site|Building|BuildingStorey|Space|Facility|Bridge|Road|Railway|MarineFacility)/i.test(ifcClass(L, id));
  for (const rid of ids(WebIFC.IFCRELAGGREGATES)) { const r = line(rid); if (!r) continue; const w = ref(r.RelatingObject); if (spatial(w)) continue; for (const o of [].concat(r.RelatedObjects || [])) hosts(w, ref(o)); }
  for (const r of nests) { const w = ref(r.RelatingObject); if (spatial(w)) continue; for (const o of [].concat(r.RelatedObjects || [])) { const p = ref(o); if (L.meshes.has(p)) hosts(w, p); } }
  return (L.selRel = {con, host, hostOf});
}

/* drawn items under an id: an assembly with no geometry of its own counts through its parts */
function relDrawn(L, id, out, seen = new Set()) {
  if (seen.has(id)) return; seen.add(id);
  if (L.meshes.has(id)) out.add(L.k + ':' + id);
  else for (const c of relGraph(L).host.get(id) || []) relDrawn(L, c, out, seen);
}

function relPick(kind) {
  const out = new Set(), keys = [...sel];
  for (const k of keys) {
    const {L, id} = parseKey(k); if (!L) continue; const g = relGraph(L);
    if (kind === 'con') for (const o of g.con.get(id) || []) relDrawn(L, o, out);
    else if (kind === 'host') { const h = g.hostOf.get(id); if (h != null) { out.add(L.k + ':' + h); relDrawn(L, h, out); } }
    else for (const o of g.host.get(id) || []) relDrawn(L, o, out);
  }
  return [...out].filter(k => meshByKey.has(k) && !sel.has(k));
}

/* what the right-click menu can offer for the selection: {con, hosted, host} counts (cheap after the first call per model) */
function relCounts() {
  if (!sel.size || sel.size > 5000) return {con:0, hosted:0, host:0};
  try { return {con:relPick('con').length, hosted:relPick('hosted').length, host:relPick('host').length}; } catch (err) { console.warn('relations', err); return {con:0, hosted:0, host:0}; }
}

function selRel(kind, add) {
  const k = relPick(kind), what = kind === 'con' ? 'connected' : kind === 'host' ? 'host' : 'hosted';
  if (!k.length) return toast('No ' + what + ' items for this selection in the IFC');
  setSel(add ? [...sel, ...k] : k); toast(k.length + ' ' + what + ' item' + (k.length > 1 ? 's' : '') + (add ? ' added' : ' selected'));
}

/* ---------- rooms (zones): the rooms the selected items are in, or the selected spaces themselves ---------- */
function roomsOfSel() {
  const out = new Set();
  for (const k of sel) { const {L, id} = parseKey(k); if (!L) continue;
    const sp = L.loc?.ready && L.loc.sp.get(id); if (sp) { out.add(sp); continue; }
    const o = locOf(L, id); for (const r of o?.rooms || []) out.add(r); }
  return out;
}

function selSameRoom() {
  if (views.some(L => L.role === 'view' && !L.loc?.ready)) { locBackground?.(); return toast('Still working out the rooms, try again in a moment'); }
  const rs = roomsOfSel(); if (!rs.size) return toast('The selection is not in a room (the IFC has no spaces around it)');
  const k = visibleViewKeys().filter(key => { const {L, id} = parseKey(key); const sp = L.loc.sp.get(id); if (sp) return rs.has(sp); return (locOf(L, id)?.rooms || []).some(r => rs.has(r)); });
  setSel(k); toast(k.length + ' in ' + [...rs].slice(0, 3).join(', ') + (rs.size > 3 ? ' +' + (rs.size - 3) : ''));
}

/* ---------- everything the section box / planes keep: an item counts when its box is at least partly on the kept side of every plane ---------- */
function selInSections(add) {
  if (!activePlanes.length) return toast('Turn on a section box or plane first');
  const c = new THREE.Vector3(), keep = b => activePlanes.every(pl => { for (let i = 0; i < 8; i++) { c.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z); if (pl.distanceToPoint(c) >= -1e-4) return true; } return false; });
  const k = visibleViewKeys().filter(key => { const b = meshByKey.get(key)?.userData.wb; return b && !b.isEmpty() && keep(b); });
  setSel(add ? [...sel, ...k] : k); toast(k.length + ' inside the sections');
}

/* ---------- hover highlight + tooltip ---------- */
/* drag shape in Select mode (and with Alt in any mode): 'box' or 'lasso' (Home > Selection > Lasso) */
let selShape = 'box';

let hovOn = true, hovKey = null, hovMesh = null, hovT = 0, hovTip = null, hovMat = null;

function hovClear() {
  clearTimeout(hovT); hovKey = null; if (hovTip) hovTip.hidden = true;
  if (hovMesh) { scene.remove(hovMesh); hovMesh = null; redraw(); }
}

function hovAt(x, y) {
  if (!hovOn || !views.length || navMode !== 'sel' || measureMode || sheetPick || framePick || XF.pick || drag || orbit || walk || tween) return hovClear();
  const h = pick(x, y), m = h?.object, k = m?.userData.key;
  if (!k) return hovClear();
  if (k !== hovKey) {
    if (hovMesh) scene.remove(hovMesh);
    hovMat ||= new THREE.MeshBasicMaterial({color:0x2f8fff, transparent:true, opacity:0.28, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2});
    hovMat.clippingPlanes = activePlanes;
    hovMesh = new THREE.Mesh(m.geometry, hovMat); hovMesh.matrixAutoUpdate = false; m.updateWorldMatrix(true, false); hovMesh.matrix.copy(m.matrixWorld); hovMesh.renderOrder = 5; hovMesh.raycast = () => {};
    scene.add(hovMesh); hovKey = k; redraw();
    const {L, id} = parseKey(k), multi = views.filter(v => v.role === 'view').length > 1;
    hovTip.innerHTML = '<b>' + esc(nameOf(L, id)) + '</b><span>' + esc(ifcClass(L, id) + (multi ? ' · ' + (L.doc.name || '') : '')) + '</span>';
  }
  const r = stage.getBoundingClientRect(); hovTip.hidden = false;
  const w = hovTip.offsetWidth, ht = hovTip.offsetHeight;
  hovTip.style.left = Math.min(x - r.left + 14, r.width - w - 4) + 'px'; hovTip.style.top = Math.min(y - r.top + 18, r.height - ht - 4) + 'px';
}

function hovSet(on) { hovOn = !!on; store.set('hoverHL', hovOn); if (!hovOn) hovClear(); toast(hovOn ? 'Hover highlight on' : 'Hover highlight off'); }

function wire_search_select_more() {
  hovOn = store.get('hoverHL', true) !== false;
  hovTip = document.createElement('div'); hovTip.className = 'hovtip'; hovTip.hidden = true; stage.appendChild(hovTip);
  /* wait until the pointer rests a moment, so orbiting and big models stay smooth */
  cv.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) { hovClear(); return; }
    clearTimeout(hovT); if (hovTip && !hovTip.hidden && hovKey) { const r = stage.getBoundingClientRect(); hovTip.style.left = Math.min(e.clientX - r.left + 14, r.width - hovTip.offsetWidth - 4) + 'px'; hovTip.style.top = Math.min(e.clientY - r.top + 18, r.height - hovTip.offsetHeight - 4) + 'px'; }
    const x = e.clientX, y = e.clientY; hovT = setTimeout(() => hovAt(x, y), 90);
  });
  for (const ev of ['pointerleave', 'pointerdown', 'wheel']) cv.addEventListener(ev, hovClear, {passive:true});
  addEventListener('keydown', hovClear, true);
  selShape = store.get('selShape', 'box') === 'lasso' ? 'lasso' : 'box';
  /* Home > Selection: lasso and in the sections */
  const inv = $('hs-inv'); if (inv && !$('hs-box')) { inv.insertAdjacentHTML('afterend', tbBtn('hs-box', '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3 2"/><path d="M8 12l3 3 5-6"/>', 'In box', 'Select everything the section box or planes keep (Shift+click adds)')); $('hs-box').onclick = e => selInSections(e.shiftKey || e.ctrlKey); }
  if (inv && !$('hs-lasso')) { inv.insertAdjacentHTML('afterend', tbBtn('hs-lasso', '<path d="M12 4c5 0 8 2.5 8 5.5S16.5 15 12 15s-8-2.5-8-5.5S7 4 12 4z" stroke-dasharray="3 2"/><path d="M7 14c-1 2-.5 4 1.5 4.5S11 20 10 22"/>', 'Lasso', 'Drag a freehand loop instead of a box. Drawn to the right: items fully inside; to the left: items it touches. Alt+drag selects in Orbit and Pan too'));
    const lb = $('hs-lasso'); lb.classList.toggle('on', selShape === 'lasso');
    lb.onclick = () => { selShape = selShape === 'lasso' ? 'box' : 'lasso'; store.set('selShape', selShape); lb.classList.toggle('on', selShape === 'lasso'); toast(selShape === 'lasso' ? 'Lasso: drag a loop around items' : 'Box select'); }; }
}
