'use strict';
/* analyse/quantities.js: quantities and takeoff of the selection (Takeoff card, units, CSV) */

/* ---------- quantities ---------- */
const QK = {vol:['NetVolume', 'GrossVolume'], area:['NetSideArea', 'GrossSideArea', 'NetArea', 'GrossArea', 'NetSurfaceArea', 'GrossSurfaceArea', 'NetFootprintArea', 'GrossFootprintArea'], len:['Length']};

function qUnits() {
  const imp = units === 'ftin' || units === 'in', r = (x, d) => +x.toFixed(d);
  return imp ? {v:'ft³', a:'ft²', l:'ft', fv:x => r(x*35.3146667, 3), fa:x => r(x*10.7639104, 3), fl:x => r(x/0.3048, 3), rateU:'per ft²', rateK:10.7639104}
    : {v:'m³', a:'m²', l:'m', fv:x => r(x, 4), fa:x => r(x, 4), fl:x => r(x, 4), rateU:'per m²', rateK:1};
}

/* volume, surface area and size of one mesh, in metres, from its triangles (cached) */
function meshQty(m) {
  if (!m) return {vol:0, area:0, sx:0, sy:0, sz:0};
  if (m.userData.q) return m.userData.q;
  const p = m.geometry.attributes.position.array, ix = m.geometry.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  let vol = 0, area = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromArray(p, ix[i]*3); b.fromArray(p, ix[i+1]*3); c.fromArray(p, ix[i+2]*3);
    vol += a.dot(ab.copy(b).cross(c)) / 6; area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
  }
  const bb = m.geometry.boundingBox, s = bb.getSize(new THREE.Vector3());
  return m.userData.q = {vol:Math.abs(vol), area, sx:s.x, sy:s.z, sz:s.y};
}

let qto, qtoRes;

/* pieces for a row: the rate is per m² or per ft² (shown unit); areas are kept in m² */
const qPieces = (g, rate) => Math.ceil((g.iarea || g.face) * qUnits().rateK * rate);

function wire_analyse_quantities() {
  qto = store.get('qto', {scope:'vis', by:'Class', rate:''});
  qtoRes = null;
}

function qtoHtml() {
  const U = qUnits(), flds = [...ATTRS.filter(a => a !== 'GlobalId'), ...fieldList().filter(f => !ATTRS.includes(f))];
  let h = '<h3>Quantity takeoff</h3><div class="row"><select id="qsc" aria-label="Items">' + scopeOptions(qto.scope) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">Group by</span><input id="qby" list="qbyl" value="' + esc(qto.by) + '" style="flex:1 1 140px"><datalist id="qbyl">' + flds.slice(0, 400).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">Pieces ' + U.rateU + ' (optional, e.g. bricks)</span><input id="qrate" inputmode="decimal" value="' + esc(qto.rate) + '" style="flex:0 1 90px"></div>' +
    '<div class="row" style="margin-top:6px"><button id="qgo" class="on">Count and measure</button>' + (qtoRes ? '<button id="qcsv">Export CSV</button>' : '') + '</div>';
  if (qtoRes) {
    const r = qtoRes, rate = +qto.rate || 0;
    h += '<p class="mute">' + r.n + ' items in ' + esc(r.name) + ', grouped by ' + esc(r.by) + '. Geometry figures are measured from the 3D shapes; IFC figures are summed from the file\'s quantity sets where they exist.</p><div class="qtab"><table class="kv qt"><tr><th>' + esc(r.by) + '</th><th>Count</th><th>Volume ' + U.v + '</th><th>Face area ' + U.a + '</th><th>IFC volume</th><th>IFC area</th><th>IFC length ' + U.l + '</th>' + (rate ? '<th>Pieces</th>' : '') + '</tr>' +
      r.rows.map((g, i) => '<tr data-qg="' + i + '"><td><button class="ic" data-qsel="' + i + '" title="Select these items">' + esc(g.v || '(none)') + '</button></td><td>' + g.n + '</td><td>' + U.fv(g.vol) + '</td><td>' + U.fa(g.face) + '</td><td>' + (g.ivol ? U.fv(g.ivol) : '') + '</td><td>' + (g.iarea ? U.fa(g.iarea) : '') + '</td><td>' + (g.ilen ? U.fl(g.ilen) : '') + '</td>' + (rate ? '<td>' + qPieces(g, rate) + '</td>' : '') + '</tr>').join('') +
      '<tr class="tot"><td>Total</td><td>' + r.n + '</td><td>' + U.fv(r.rows.reduce((a, g) => a + g.vol, 0)) + '</td><td>' + U.fa(r.rows.reduce((a, g) => a + g.face, 0)) + '</td><td></td><td></td><td></td>' + (rate ? '<td></td>' : '') + '</tr></table></div>' +
      '<p class="mute">Face area is half the measured surface, which suits walls, slabs and panels. Pieces use the IFC area when the file has one, otherwise the face area.</p>';
  }
  return h;
}

function runQto() {
  const keys = scopeKeys(qto.scope); if (!keys.length) { qtoRes = null; renderMore(); return toast('No items in ' + scopeName(qto.scope).toLowerCase()); }
  const by = qto.by || 'Class', groups = new Map(), pick = (e, list) => { for (const n of list) for (const k in e.props) if (k.endsWith('.' + n)) { const v = num(e.props[k]); if (v != null) return v; } return 0; };
  for (const k of keys) {
    const e = entryOf(k), m = meshByKey.get(k), v = String((by === 'Class' ? m.userData.cls : fieldVal(e, by)) ?? ''), q = meshQty(m), U = r3UnitSet(m.userData.L);
    const g = groups.get(v) || groups.set(v, {v, n:0, vol:0, face:0, ivol:0, iarea:0, ilen:0, keys:[]}).get(v);
    /* IFC figures are in the model's own units (a millimetre model gives lengths in mm): convert to metres, m², m³ */
    g.n++; g.vol += q.vol; g.face += q.area/2; g.ivol += pick(e, QK.vol) * U.VOLUMEUNIT; g.iarea += pick(e, QK.area) * U.AREAUNIT; g.ilen += pick(e, QK.len) * U.LENGTHUNIT; g.keys.push(k);
  }
  qtoRes = {by, name:scopeName(qto.scope).toLowerCase(), n:keys.length, rows:[...groups.values()].sort((a, b) => String(a.v).localeCompare(String(b.v), undefined, {numeric:true}))};
  renderMore();
}

/* ---------- units of a model's quantities: factors from the model's own unit assignment to metres, m², m³, kg ---------- */
function r3UnitSet(L) {
  if (L.r3u) return L.r3u;
  const mid = L.modelID, pre = {EXA:1e18, PETA:1e15, TERA:1e12, GIGA:1e9, MEGA:1e6, KILO:1e3, HECTO:100, DECA:10, DECI:0.1, CENTI:0.01, MILLI:0.001, MICRO:1e-6, NANO:1e-9};
  const out = {LENGTHUNIT:ifcLenScale(mid), AREAUNIT:null, VOLUMEUNIT:null, MASSUNIT:null, names:{}};
  for (const id of lidsOf(mid, WebIFC.IFCUNITASSIGNMENT)) {
    const ua = gl(mid, id); for (const r of [].concat(ua?.Units || [])) {
      const u = gl(mid, vv(r)), t = u && vv(u.UnitType); if (!u || !(t in out) || t === 'LENGTHUNIT') continue;
      const nm = String(vv(u.Name) || ''), p = pre[vv(u.Prefix)] || 1;
      let k = null;
      if (nm === 'SQUARE_METRE') k = p * p; else if (nm === 'CUBIC_METRE') k = p * p * p; else if (nm === 'GRAM') k = p / 1000;
      else if (u.ConversionFactor) { const cf = gl(mid, vv(u.ConversionFactor)), base = cf?.UnitComponent && gl(mid, vv(cf.UnitComponent)), bn = String(vv(base?.Name) || ''), bp = pre[vv(base?.Prefix)] || 1;
        const bk = bn === 'SQUARE_METRE' ? bp * bp : bn === 'CUBIC_METRE' ? bp ** 3 : bn === 'GRAM' ? bp / 1000 : 1; k = (+vv(cf?.ValueComponent) || 0) * bk || null; }
      if (k) { out[t] = k; out.names[t] = nm; }
    }
  }
  const l = out.LENGTHUNIT; if (out.AREAUNIT == null) out.AREAUNIT = l * l; if (out.VOLUMEUNIT == null) out.VOLUMEUNIT = l ** 3; if (out.MASSUNIT == null) out.MASSUNIT = 1;
  return L.r3u = out;
}

/* ---------- selection takeoff: a small live box that adds up what is selected, one line per type. Per-element values are never changed. ---------- */
const R3Q = {len:['Length', 'CutLength', 'Span', 'NetLength', 'GrossLength'], area:['NetSideArea', 'GrossSideArea', 'NetArea', 'GrossArea', 'NetFloorArea', 'GrossFloorArea', 'NetSurfaceArea', 'OuterSurfaceArea', 'GrossSurfaceArea', 'NetFootprintArea', 'Area'], vol:['NetVolume', 'GrossVolume', 'Volume'], wt:['NetWeight', 'GrossWeight', 'Weight', 'Mass', 'NetMass', 'GrossMass']};

function r3PropNum(e, names) {
  const ks = Object.keys(e.props || {});
  for (const n of names) { const ln = n.toLowerCase(); const hit = ks.filter(k => k.slice(k.lastIndexOf('.') + 1).replace(/\s+/g, '').toLowerCase() === ln).sort((a, b) => (/^qto_|basequantities/i.test(b) ? 1 : 0) - (/^qto_|basequantities/i.test(a) ? 1 : 0)); for (const k of hit) { const v = r3Num(e.props[k]); if (v != null && v > 0) return v; } }
  return null;
}

function r3PerLen(e) { for (const k in e.props || {}) { if (/(weight|mass)\s*(per|\/)\s*(unit\s*)?(length|metre|meter|m)\b|weightperlength|massperlength|nominal\s*weight|kg\s*\/\s*m/i.test(k)) { const v = r3Num(e.props[k]); if (v != null && v > 0) return v; } } return null; }

function r3ItemQty(k) { // → {type, cls, len, area, vol, wt (SI), est:{len, area, vol, wt}}
  const m = meshByKey.get(k); if (!m) return null; const {L} = m.userData, e = entryOf(k), U = r3UnitSet(L), est = {};
  let len = r3PropNum(e, R3Q.len); if (len != null) len *= U.LENGTHUNIT; else { const q = meshQty(m); len = Math.max(q.sx, q.sy, q.sz); est.len = true; }
  let area = r3PropNum(e, R3Q.area); if (area != null) area *= U.AREAUNIT; else { area = meshQty(m).area / 2; est.area = true; }
  let vol = r3PropNum(e, R3Q.vol); if (vol != null) vol *= U.VOLUMEUNIT; else { vol = meshQty(m).vol; est.vol = true; }
  let wt = r3PropNum(e, R3Q.wt); if (wt != null) wt *= U.MASSUNIT; else { const pl = r3PerLen(e); if (pl != null) { wt = pl * len; est.wt = true; } }
  return {type:e.Type || e.ObjectType || e.Class || 'Untyped', cls:e.Class || '', len, area, vol, wt, est};
}

/* group key for the takeoff pivot: type (default), level, zone (room, via locOf) or level › type */
const R3TOPIV = [['type', 'Type'], ['level', 'Level'], ['room', 'Zone (room)'], ['level-type', 'Level › Type']];
const r3ToLevel = k => locOf(k)?.level || entryOf(k).Storey || '(no level)';
const r3ToKey = (piv, k, q) => piv === 'level' ? r3ToLevel(k) : piv === 'room' ? (locOf(k)?.rooms?.[0] || '(no room)') : piv === 'level-type' ? r3ToLevel(k) + ' › ' + q.type : q.type;

function r3TakeoffCalc(keys, piv) {
  const by = new Map(), tot = {n:0, len:0, area:0, vol:0, wt:0, wtN:0, est:{}};
  for (const k of keys.slice(0, 5000)) { const q = r3ItemQty(k); if (!q) continue;
    const gk = piv && piv !== 'type' ? r3ToKey(piv, k, q) : q.type;
    let g = by.get(gk); if (!g) by.set(gk, g = {type:gk, cls:q.cls, n:0, len:0, area:0, vol:0, wt:0, wtN:0, est:{}});
    for (const o of [g, tot]) { o.n++; o.len += q.len; o.area += q.area; o.vol += q.vol; if (q.wt != null) { o.wt += q.wt; o.wtN++; } for (const x in q.est) o.est[x] = (o.est[x] || 0) + 1; }
    if (g.cls !== q.cls) g.cls = 'mixed'; }
  const gs = [...by.values()]; if (piv && piv !== 'type') gs.sort((a, b) => a.type.localeCompare(b.type, undefined, {numeric:true})); else gs.sort((a, b) => b.n - a.n);
  return {groups:gs, tot, capped:keys.length > 5000};
}

const r3Imp = () => units === 'ftin' || units === 'in';

const r3L = m => r3Imp() ? r3Fmt(m / 0.3048, 1) + ' ft' : r3Fmt(m, 2) + ' m';

const r3A = m => r3Imp() ? r3Fmt(m * 10.7639104, 1) + ' ft²' : r3Fmt(m, 2) + ' m²';

const r3V = m => r3Imp() ? r3Fmt(m * 35.3146667, 2) + ' ft³' : r3Fmt(m, 3) + ' m³';

const r3W = kg => r3Imp() ? r3Fmt(kg / 0.45359237, 0) + ' lb' : kg >= 10000 ? r3Fmt(kg / 1000, 2) + ' t' : r3Fmt(kg, 1) + ' kg';

const r3Plural = (n, cls) => { const w = ({IfcColumn:'column', IfcBeam:'beam', IfcMember:'member', IfcPlate:'plate', IfcWall:'wall', IfcWallStandardCase:'wall', IfcSlab:'slab', IfcDoor:'door', IfcWindow:'window', IfcPipeSegment:'pipe', IfcDuctSegment:'duct', IfcFooting:'footing', IfcPile:'pile'})[cls] || 'pc'; return n + ' ' + (w === 'pc' ? 'pcs' : w + (n === 1 ? '' : 's')); };

function r3TakeoffLine(g, isTot) {
  const t = [r3Plural(g.n, isTot ? '' : g.cls)], a = x => g.est[x] ? '≈' : '';
  if (g.len > 0) t.push('length ' + a('len') + r3L(g.len)); if (g.area > 0) t.push('area ' + a('area') + r3A(g.area)); if (g.vol > 0) t.push('volume ' + a('vol') + r3V(g.vol));
  if (g.wtN) t.push('weight ' + (g.est.wt || g.wtN < g.n ? '≈' : '') + r3W(g.wt) + (g.wtN < g.n ? ' (' + g.wtN + ' of ' + g.n + ')' : ''));
  return t.join(', ');
}

function r3TakeoffCsv(asTable, r, by) {
  r = r || R3.to.rows || r3TakeoffCalc([...sel]); if (!r.tot.n) return toast(sel.size ? 'Nothing to add up' : 'Select items first');
  const imp = r3Imp(), cL = x => +(imp ? x / 0.3048 : x).toFixed(3), cA = x => +(imp ? x * 10.7639104 : x).toFixed(3), cV = x => +(imp ? x * 35.3146667 : x).toFixed(4), cW = x => +(imp ? x / 0.45359237 : x).toFixed(2);
  const head = [by || 'Type', 'Class', 'Count', 'Length (' + (imp ? 'ft' : 'm') + ')', 'Area (' + (imp ? 'ft²' : 'm²') + ')', 'Volume (' + (imp ? 'ft³' : 'm³') + ')', 'Weight (' + (imp ? 'lb' : 'kg') + ')', 'Items with weight', 'Measured from shape'];
  const row = (g, nm) => [nm ?? g.type, nm ? '' : g.cls, g.n, cL(g.len), cA(g.area), cV(g.vol), g.wtN ? cW(g.wt) : '', g.wtN, Object.entries(g.est).map(([k, n]) => ({len:'length', area:'area', vol:'volume', wt:'weight from kg/m'})[k] + ' ' + n).join('; ')];
  if (asTable) return tableAoa('takeoff', 'Takeoff' + (by ? ' by ' + by.toLowerCase() : ''), [head, ...r.groups.map(g => row(g)), row(r.tot, 'Total')], 'Takeoff_' + projOf());
  saveFile('Takeoff_' + fnSafe(projOf()) + '_' + today() + '.csv', toCsv([head, ...r.groups.map(g => row(g)), row(r.tot, 'Total')]), 'text/csv').then(ok => ok && toast('Takeoff exported'));
}

function wire_analyse_quantities_2() {
  document.addEventListener('click', e => { const t = e.target.closest?.('[data-r3to]'); if (!t) return; if (t.dataset.r3to === 'x') { R3.to.closed = true; r3TakeoffBox(); } else r3TakeoffCsv(t.dataset.r3to === 'tbl'); });
}

let r3ToT = 0;

function takeoffHtml() {
  let h = '<h3>Selection takeoff</h3><label class="chk"><input type="checkbox" id="r3toon"' + (R3.to.on ? ' checked' : '') + '> Show the takeoff box in the 3D view while items are selected</label>' +
    '<p class="mute" style="margin:2px 0 6px">Adds up count, length, area, volume and weight of whatever is selected, one line per type. It reads the quantities in the model (converted from the model’s units) and measures the 3D shape where a quantity is missing (marked ≈). Weight comes from Weight or Mass properties, or from a kg/m property × length. Property values of each element are not changed.</p>';
  const piv = R3.to.piv || 'type', sc = R3.to.scope || 'sel', o = (v, l, c) => '<option value="' + v + '"' + (v === c ? ' selected' : '') + '>' + l + '</option>';
  h += '<div class="r3row"><span class="mute">Add up</span><select id="r3tosc" style="flex:0 1 140px">' + o('sel', 'Selected items', sc) + o('vis', 'Everything visible', sc) + '</select><span class="mute">by</span><select id="r3topiv" style="flex:0 1 140px">' + R3TOPIV.map(([v, l]) => o(v, l, piv)).join('') + '</select></div>';
  const keys = sc === 'vis' ? scopeKeys('vis') : [...sel];
  if (!keys.length) return h + '<p class="mute">' + (sc === 'vis' ? 'Nothing is visible.' : 'Select some items to see their totals.') + '</p>';
  const r = R3.to.piv_r = r3TakeoffCalc(keys, piv), byL = R3TOPIV.find(x => x[0] === piv)[1];
  h += (r.capped ? '<p class="r3warn">Only the first 5000 items are added up.</p>' : '') + '<table class="r3t"><tr><th>' + byL + '</th><th class="n">Count</th><th class="n">Length</th><th class="n">Area</th><th class="n">Volume</th><th class="n">Weight</th></tr>' +
    r.groups.slice(0, 200).map(g => '<tr><td>' + esc(g.type) + '</td><td class="n">' + g.n + '</td><td class="n">' + (g.est.len ? '≈' : '') + r3L(g.len) + '</td><td class="n">' + (g.est.area ? '≈' : '') + r3A(g.area) + '</td><td class="n">' + (g.est.vol ? '≈' : '') + r3V(g.vol) + '</td><td class="n">' + (g.wtN ? (g.est.wt ? '≈' : '') + r3W(g.wt) : '—') + '</td></tr>').join('') +
    '<tr><th>Total</th><th class="n">' + r.tot.n + '</th><th class="n">' + r3L(r.tot.len) + '</th><th class="n">' + r3A(r.tot.area) + '</th><th class="n">' + r3V(r.tot.vol) + '</th><th class="n">' + (r.tot.wtN ? r3W(r.tot.wt) : '—') + '</th></tr></table>' +
    '<div class="r3row"><button id="r3totbl" class="on">Open as table</button><button id="r3tocsv">Export CSV</button></div>';
  return h;
}

function wire_analyse_quantities_3() {
  $('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'r3toon') r3TakeoffSet(t.checked); else if (t.id === 'r3topiv' || t.id === 'r3tosc') { R3.to[t.id === 'r3topiv' ? 'piv' : 'scope'] = t.value; r3Rerender('takeoff'); } });
  $('p-more').addEventListener('click', e => { const b = e.target.closest('#r3tocsv, #r3totbl'); if (!b) return; const by = R3TOPIV.find(x => x[0] === (R3.to.piv || 'type'))[1]; r3TakeoffCsv(b.id === 'r3totbl', R3.to.piv_r, by); });
}

function r3TakeoffBox() {
  const b = r3Float('r3to'); if (!R3.to.on || R3.to.closed || !sel.size || !views.length) { b.hidden = true; return; }
  const r = R3.to.rows = r3TakeoffCalc([...sel]); if (!r.tot.n) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = '<div class="hd"><span>Takeoff · ' + r.tot.n + ' selected' + (r.capped ? ' (first 5000)' : '') + '</span><span><button class="ic" data-r3to="tbl" title="See this takeoff as a table: sort, save as CSV or Excel">Table</button><button class="ic" data-r3to="csv" title="Export this takeoff as CSV">CSV</button><button class="ic" data-r3to="x" title="Hide until the selection changes">✕</button></span></div>' +
    r.groups.slice(0, 12).map(g => '<div class="ln"><b>' + esc(g.type) + '</b>: ' + esc(r3TakeoffLine(g)) + '</div>').join('') + (r.groups.length > 12 ? '<div class="ln mute">+' + (r.groups.length - 12) + ' more types in the CSV</div>' : '') +
    (r.groups.length > 1 ? '<div class="tot">Total: ' + esc(r3TakeoffLine(r.tot, true)) + '</div>' : '') +
    (Object.keys(r.tot.est).length ? '<div class="mute" style="margin-top:3px">≈ measured from the 3D shape where the model has no quantity.</div>' : '');
  const hd = b.querySelector('.hd span:last-child');
  if (hd && !hd.querySelector('[data-r3to2]')) hd.insertAdjacentHTML('afterbegin', '<button class="ic" data-r3to2="add" title="Keep the volume of the selection as a measurement">＋ Measurement</button><button class="ic" data-r3to2="off" title="Turn the takeoff box off. Turn it on again in Measurements ⚙ › Takeoff box">Off</button>');
}

function wire_analyse_quantities_4() {
  
  /* the takeoff box is off unless you turn it on (Measurements ⚙ › Takeoff box, or Analyse › Takeoff) */
  R3.to.on = r3Get('takeoffBox', false);
  document.addEventListener('click', e => { if (e.target.closest?.('[data-r3to2="off"]')) { e.stopPropagation(); r3TakeoffSet(false); } });
  r3TakeoffBox();
}

function r3TakeoffSet(on) {
  R3.to.on = !!on; R3.to.closed = false; r3Put('takeoffBox', R3.to.on);
  for (const id of ['r3toon', 'mktakeoff']) { const i = $(id); if (i) i.checked = R3.to.on; }
  r3TakeoffBox(); toast(R3.to.on ? 'Takeoff box on: it shows while items are selected' : 'Takeoff box off. Turn it on again in Measurements ⚙ › Takeoff box');
}
