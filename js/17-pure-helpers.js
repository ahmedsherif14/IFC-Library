'use strict';
/* IFC Library, part 17-pure-helpers.js: pure helpers (no DOM): friendly names, smart search parser, IDS, schedules, camera match, point clouds, xlsx, Arabic text.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 3 — pure helpers (no DOM, no scene): smart search parser, IDS, schedules, camera match, point clouds, xlsx ================= */

/* ---------- friendly names: FireRating → Fire rating, Pset_WallCommon → Common (wall) ---------- */
function r3Words(s) {
  return String(s ?? '').replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
}
function r3Friendly(s) {
  const w = r3Words(s); if (!w) return '';
  return w.split(' ').map((x, i) => /^[A-Z0-9]{2,}$/.test(x) ? x : i ? x.toLowerCase() : x[0].toUpperCase() + x.slice(1).toLowerCase()).join(' ');
}
function r3PsetTitle(n) {
  const s = String(n || '');
  let m = s.match(/^Pset_(.+?)Common$/); if (m) return 'Common (' + r3Friendly(m[1]).toLowerCase() + ')';
  m = s.match(/^Qto_(.+?)BaseQuantities$/); if (m) return 'Quantities (' + r3Friendly(m[1]).toLowerCase() + ')';
  if (s === 'BaseQuantities') return 'Quantities';
  m = s.match(/^(?:Pset|Qto|PSet|COBie)_(.+)$/); if (m) return r3Friendly(m[1]);
  return s;
}
const r3Bool = v => v === true || v === 'T' || v === '.T.' || String(v).toLowerCase() === 'true' ? true : v === false || v === 'F' || v === '.F.' || String(v).toLowerCase() === 'false' ? false : null;

/* ---------- smart search: a sentence → AND-groups of OR-conditions ----------
   ctx: {storeys:[names], fields:[field names], classes:[class names present], lenScale: metres per model unit, has(word) -> bool}
   Plug in your own (for example an AI parser) as window.ifcSmartParse = async (text, ctx) => same shape. */
const R3CLASS = [
  [/^curtain ?walls?$/, ['IfcCurtainWall']], [/^walls?$/, ['IfcWall']], [/^doors?$/, ['IfcDoor']], [/^windows?$/, ['IfcWindow']],
  [/^(slabs?|floors?|decks?)$/, ['IfcSlab']], [/^beams?$/, ['IfcBeam']], [/^columns?$/, ['IfcColumn']], [/^(stairs?|stairways?|stair ?flights?)$/, ['IfcStair']],
  [/^(railings?|handrails?|guardrails?)$/, ['IfcRailing']], [/^roofs?$/, ['IfcRoof']], [/^(ceilings?|coverings?|finishes)$/, ['IfcCovering']],
  [/^ducts?$/, ['IfcDuct']], [/^pipes?$/, ['IfcPipe']], [/^(cable ?trays?|cables?|conduits?)$/, ['IfcCable']], [/^(spaces?|rooms?)$/, ['IfcSpace']],
  [/^(furniture|furnishings?|desks?|chairs?|tables?)$/, ['IfcFurniture', 'IfcFurnishingElement', 'IfcSystemFurnitureElement']], [/^plates?$/, ['IfcPlate']], [/^members?$/, ['IfcMember']],
  [/^(footings?|foundations?)$/, ['IfcFooting']], [/^piles?$/, ['IfcPile']], [/^openings?$/, ['IfcOpeningElement']], [/^ramps?$/, ['IfcRamp']],
  [/^(toilets?|sinks?|basins?|sanitary|fixtures?)$/, ['IfcSanitaryTerminal']], [/^(lights?|lighting|luminaires?|lamps?)$/, ['IfcLightFixture', 'IfcLamp']], [/^valves?$/, ['IfcValve']],
  [/^pumps?$/, ['IfcPump']], [/^fans?$/, ['IfcFan']], [/^(air ?terminals?|diffusers?|grilles?)$/, ['IfcAirTerminal']], [/^(equipment)$/, ['IfcBuildingElementProxy', 'IfcFlowTerminal', 'IfcEnergyConversionDevice']],
  [/^(proxies|proxy|generic)$/, ['IfcBuildingElementProxy']], [/^(fittings?)$/, ['IfcPipeFitting', 'IfcDuctFitting', 'IfcCableCarrierFitting']], [/^(rebars?|reinforcement)$/, ['IfcReinforcingBar', 'IfcReinforcingMesh']]
];
const R3MAT = {concrete:'concrete', steel:'steel', brick:'brick', masonry:'brick', glass:'glass', glazed:'glass', glazing:'glass', wood:'wood', wooden:'wood', timber:'timber', gypsum:'gypsum', plasterboard:'plasterboard', drywall:'gypsum', cmu:'cmu', block:'block', blockwork:'block', aluminium:'alumin', aluminum:'alumin', stone:'stone', marble:'marble', tile:'tile', tiles:'tile', insulation:'insulation', copper:'copper', pvc:'pvc', plastic:'plastic'};
const R3STOP = new Set('a an the all any every show find select me give list with that which are is be on in at of for and or to from by as level levels storey storeys floor story items item elements element objects things there those these please where whose has have having get highlight'.split(' '));
const R3DIM = {width:['Width', 'OverallWidth', 'NominalWidth'], wide:['Width', 'OverallWidth'], wider:['Width', 'OverallWidth'], narrower:['Width', 'OverallWidth'], height:['Height', 'OverallHeight', 'NominalHeight'], high:['Height', 'OverallHeight'], tall:['Height', 'OverallHeight'], taller:['Height', 'OverallHeight'], higher:['Height', 'OverallHeight'], shorter:['Height', 'OverallHeight', 'Length'], length:['Length'], long:['Length'], longer:['Length'], thick:['Width', 'Thickness', 'Depth'], thicker:['Width', 'Thickness', 'Depth'], thickness:['Width', 'Thickness', 'Depth'], thinner:['Width', 'Thickness', 'Depth'], depth:['Depth'], deep:['Depth'], deeper:['Depth'], area:['NetArea', 'GrossArea', 'NetSideArea', 'GrossSideArea', 'NetFloorArea', 'GrossFloorArea', 'Area'], volume:['NetVolume', 'GrossVolume', 'Volume'], diameter:['NominalDiameter', 'Diameter', 'OuterDiameter'], elevation:['Elevation']};
const R3LESS = /^(less|under|below|smaller|narrower|shorter|thinner|lower|<|max|maximum|at most|up to)$/, R3MORE = /^(more|over|above|greater|bigger|larger|wider|taller|higher|longer|thicker|deeper|>|min|minimum|at least)$/;
function r3FieldsEnding(fields, names) { const out = []; for (const f of fields) { const p = f.includes('.') ? f.slice(f.lastIndexOf('.') + 1) : f; if (names.some(n => p.toLowerCase() === n.toLowerCase())) out.push(f); } return out; }
function r3FieldsLike(fields, word) { const w = word.toLowerCase().replace(/[\s_-]+/g, ''); if (w.length < 3) return []; return fields.filter(f => { const p = (f.includes('.') ? f.slice(f.lastIndexOf('.') + 1) : f).toLowerCase().replace(/[\s_-]+/g, ''); return p === w || (w.length >= 5 && p.includes(w)); }); }
function r3StoreyMatch(storeys, tok) {
  const t = String(tok).toLowerCase();
  const num = t.match(/^-?\d+$/) ? +t : null;
  return storeys.filter(s => {
    const n = String(s).toLowerCase();
    if (num != null) { const re = new RegExp('(^|[^0-9])0*' + Math.abs(num) + '([^0-9]|$)'); if (!re.test(n.replace(/-\s*(?=\d)/g, num < 0 ? '-' : ' '))) return false; if (num < 0 && !/(-|b|basement|minus|lower)/.test(n)) return false; if (num >= 0 && /(^|[^a-z])(b\d|basement|minus)/.test(n) && !/ground/.test(n)) return false; return true; }
    if (t === 'ground' || t === 'gf') return /ground|(^|[^a-z0-9])(gf|g|l0|level 0|lvl 0|00)([^a-z0-9]|$)/.test(n);
    if (t === 'basement') return /basement|(^|[^a-z0-9])b\d|-\s*\d|minus/.test(n);
    if (t === 'roof') return /roof/.test(n);
    if (t === 'mezzanine') return /mezz/.test(n);
    return n.includes(t);
  });
}
function r3ToUnits(v, unit, lenScale) { // a typed length → model units
  if (!unit) return v; const m = {mm:0.001, cm:0.01, m:1, ft:0.3048, foot:0.3048, feet:0.3048, in:0.0254, inch:0.0254, inches:0.0254, '"':0.0254, "'":0.3048}[unit]; return m ? v * m / (lenScale || 1) : v;
}
function smartParse(text, ctx) {
  const fields = ctx.fields || [], storeys = ctx.storeys || [], groups = [], chips = [], ignored = [];
  let s = ' ' + String(text || '').toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/fire[- ]rated|fire[- ]resistant/g, 'firerated').replace(/load[- ]bearing/g, 'loadbearing').replace(/non[- ]/g, 'non').replace(/curtain walls?/g, 'curtainwall').replace(/cable trays?/g, 'cabletray').replace(/air terminals?/g, 'airterminal') + ' ';
  const take = re => { const out = []; s = s.replace(re, (...m) => { out.push(m); return ' '; }); return out; };
  /* quoted text → Name or Type contains */
  for (const m of take(/"([^"]+)"/g)) { groups.push([{f:'Name', op:'contains', v:m[1]}, {f:'Type', op:'contains', v:m[1]}, {f:'ObjectType', op:'contains', v:m[1]}]); chips.push('Name has “' + m[1] + '”'); }
  /* storeys */
  const st = [];
  for (const m of take(/\b(?:on |at |in )?(?:the )?(?:level|lvl|floor|storey|story|l)\s*-?\s*(\d+|ground|basement|roof|mezzanine)\b/g)) st.push(m[1]);
  for (const m of take(/\b(?:on |at |in )?(?:the )?(ground|basement|roof|mezzanine)\s+(?:level|floor|storey|story)\b/g)) st.push(m[1]);
  for (const m of take(/\b(?:on |at |in )?(?:the )?(\d+)(?:st|nd|rd|th)\s+(?:level|floor|storey|story)\b/g)) st.push(m[1]);
  if (st.length) { const hit = [...new Set(st.flatMap(t => r3StoreyMatch(storeys, t)))]; if (hit.length) { groups.push(hit.map(v => ({f:'Storey', op:'=', v}))); chips.push('Level: ' + hit.join(' or ')); } else { ignored.push('level ' + st.join(', ') + ' (no such level in the model)'); groups.push([{f:'Storey', op:'=', v:'\u0000none'}]); } }
  /* numbers with a dimension word: "wider than 900", "height over 2.1m", "area > 20" */
  const dimRe = /\b(width|wide|wider|narrower|height|high|tall|taller|higher|shorter|length|long|longer|thick|thicker|thinner|thickness|depth|deep|deeper|area|volume|diameter|elevation)\s*(?:is\s*|of\s*)?(less|under|below|smaller|narrower|shorter|thinner|lower|more|over|above|greater|bigger|larger|wider|taller|higher|longer|thicker|deeper|at least|at most|up to|max|min|>|<|=)?\s*(?:than\s*)?(-?\d+(?:\.\d+)?)\s*(mm|cm|m|ft|feet|foot|in|inches|inch|"|')?/g;
  for (const m of take(dimRe)) {
    const word = m[1], cmpw = m[2] || (R3LESS.test(word) ? 'less' : R3MORE.test(word) ? 'more' : '='), op = R3LESS.test(cmpw) ? '<' : R3MORE.test(cmpw) ? '>' : '=';
    const isLen = !/area|volume/.test(word), v = isLen ? r3ToUnits(+m[3], m[4], ctx.lenScale) : +m[3], fs = r3FieldsEnding(fields, R3DIM[word] || [word]);
    if (fs.length) { groups.push(fs.map(f => ({f, op, v:String(+v.toFixed(6))}))); chips.push(r3Friendly(R3DIM[word]?.[0] || word) + ' ' + op + ' ' + m[3] + (m[4] || '')); }
    else ignored.push(word + ' ' + m[3] + ' (no such property)');
  }
  /* fire rating */
  const fr = r3FieldsEnding(fields, ['FireRating', 'FireResistanceRating', 'Fire Rating']);
  for (const m of take(/\bfire ?(?:rating|rated|resistance)?\s*(?:of|is|=)?\s*(\d+)\s*(min|mins|minutes|h|hr|hrs|hour|hours)?\b/g)) { if (!fr.length) { ignored.push('fire rating (the model has no fire rating property)'); continue; } groups.push(fr.map(f => ({f, op:'contains', v:m[1]}))); chips.push('Fire rating has ' + m[1] + (m[2] ? ' ' + m[2] : '')); }
  for (const m of take(/\b(non ?firerated|not firerated|without fire ?rating|no fire ?rating|missing fire ?rating)\b/g)) { void m; if (!fr.length) { ignored.push('fire rating (no such property)'); continue; } for (const f of fr) groups.push([{f, op:'unrated'}]); chips.push('No fire rating'); }
  for (const m of take(/\b(firerated|fire ?rating)\b/g)) { void m; if (!fr.length) { ignored.push('fire-rated (the model has no fire rating property)'); groups.push([{f:'\u0000none', op:'exists'}]); continue; } groups.push(fr.map(f => ({f, op:'rated'}))); chips.push('Fire rated'); }
  /* yes/no properties */
  const yn = [[/\b(external|exterior|outside|outer)\b/g, ['IsExternal'], true, 'External'], [/\b(internal|interior|inside|inner)\b/g, ['IsExternal'], false, 'Internal'],
    [/\bnonloadbearing\b/g, ['LoadBearing'], false, 'Not load-bearing'], [/\b(loadbearing|structural)\b/g, ['LoadBearing'], true, 'Load-bearing'], [/\b(accessible|handicap)\b/g, ['HandicapAccessible', 'Accessible'], true, 'Accessible'], [/\b(combustible)\b/g, ['Combustible'], true, 'Combustible']];
  for (const [re, names, want, label] of yn) { const ms = take(re); if (!ms.length) continue; const fs = r3FieldsEnding(fields, names); if (!fs.length) { ignored.push(label.toLowerCase() + ' (no ' + names[0] + ' property)'); continue; } groups.push(fs.map(f => ({f, op:want ? 'true' : 'false'}))); chips.push(label); }
  /* without / missing / with <property> */
  for (const m of take(/\b(?:without|missing|no|lacking|empty)\s+(?:a |an |the )?([a-z][a-z0-9 _-]{2,30}?)(?=\s|$)/g)) { const fs = r3FieldsLike(fields, m[1]); if (fs.length) { groups.push(fs.map(f => ({f, op:'missing'}))); for (let i = 1; i < fs.length; i++) groups[groups.length - 1] = fs.map(f => ({f, op:'missing'})); chips.push('Missing ' + r3Friendly(m[1])); } else ignored.push('missing ' + m[1] + ' (no such property)'); }
  for (const m of take(/\b(?:with|having|has)\s+(?:a |an |the )?([a-z][a-z0-9 _-]{2,30}?)(?=\s|$)/g)) { const fs = r3FieldsLike(fields, m[1]); if (fs.length) { groups.push(fs.map(f => ({f, op:'exists'}))); chips.push('Has ' + r3Friendly(m[1])); } else s += ' ' + m[1] + ' '; }
  /* classes */
  const words = s.split(/[\s,;/&+]+/).filter(Boolean), cls = new Set(), rest = [];
  for (const w of words) {
    let hit = null; for (const [re, cs] of R3CLASS) if (re.test(w.replace(/^curtainwall$/, 'curtain wall').replace(/^cabletray$/, 'cable tray').replace(/^airterminal$/, 'air terminal'))) { hit = cs; break; }
    if (!hit && /^ifc[a-z]+$/.test(w)) hit = [(ctx.classes || []).find(c => c.toLowerCase() === w) || 'Ifc' + w.slice(3)];
    if (!hit && ctx.classes) { const c = ctx.classes.find(c => c.toLowerCase() === 'ifc' + w.replace(/s$/, '')); if (c) hit = [c]; }
    if (hit) hit.forEach(c => cls.add(c)); else rest.push(w);
  }
  if (cls.size) { groups.push([...cls].map(c => ({f:'Class', op:'starts with', v:c}))); chips.push([...cls].map(c => c.replace(/^Ifc/, '')).join(' or ')); }
  /* materials */
  const mats = []; const rest2 = [];
  for (const w of rest) { if (R3MAT[w]) mats.push(R3MAT[w]); else rest2.push(w); }
  if (mats.length) { groups.push([...new Set(mats)].map(v => ({f:'Material', op:'contains', v}))); chips.push('Material: ' + [...new Set(mats)].join(' or ')); }
  /* leftover words: must appear in the name, type, object type, tag or description (dropped if nothing has them) */
  for (const w of rest2) {
    if (R3STOP.has(w) || w.length < 2 || /^(than|over|under|more|less|not|no|without|non)$/.test(w)) continue;
    const word = w.replace(/[^a-z0-9.\-_]/g, ''); if (!word) continue;
    if (ctx.has && !ctx.has(word) && !ctx.has(word.replace(/s$/, ''))) { ignored.push(word); continue; }
    const v = ctx.has && !ctx.has(word) ? word.replace(/s$/, '') : word;
    groups.push(['Name', 'Type', 'ObjectType', 'Tag', 'Description', 'Material'].map(f => ({f, op:'contains', v}))); chips.push('“' + v + '”');
  }
  return {groups, chips, ignored};
}
/* evaluate one smart condition; ops the Find panel lacks (rated, unrated, true, false) are handled here */
const R3NONE = new Set(['', 'none', 'n/a', 'na', '-', '0', 'no', 'not rated', 'nr', 'unrated', '0 min', '0min', 'null']);
function smartTest(get, c, base) {
  if (c.op === 'rated' || c.op === 'unrated') { const v = get(c.f), ok = v != null && !R3NONE.has(String(v).trim().toLowerCase()); return c.op === 'rated' ? ok : !ok; }
  if (c.op === 'true' || c.op === 'false') { const b = r3Bool(get(c.f)); return b === (c.op === 'true'); }
  if (c.op === 'starts with' && c.f === 'Class') { const v = String(get('Class') || ''); return v.toLowerCase().startsWith(String(c.v).toLowerCase()); }
  return base(c);
}

/* ---------- IDS 1.0 (buildingSMART Information Delivery Specification) ---------- */
const r3Kids = (el, name) => el ? [...el.childNodes].filter(n => n.nodeType === 1 && (n.localName || n.nodeName.replace(/^.*:/, '')) === name) : [];
const r3Kid = (el, name) => r3Kids(el, name)[0] || null;
const r3Text = el => el ? String(el.textContent || '').trim() : '';
function idsValue(el) { // <name>/<value>/<baseName>… → {simple} or {enum, pattern, min, max, len…} or null
  if (!el) return null;
  const sv = r3Kid(el, 'simpleValue'); if (sv) return {simple:r3Text(sv)};
  const r = r3Kid(el, 'restriction'); if (!r) { const t = r3Text(el); return t ? {simple:t} : null; }
  const o = {base:(r.getAttribute('base') || '').replace(/^.*:/, '')}; const a = n => r3Kids(r, n).map(x => x.getAttribute('value'));
  const en = a('enumeration'); if (en.length) o.enum = en; const pt = a('pattern'); if (pt.length) o.pattern = pt;
  for (const k of ['minInclusive', 'maxInclusive', 'minExclusive', 'maxExclusive', 'length', 'minLength', 'maxLength']) { const v = a(k)[0]; if (v != null) o[k] = +v; }
  return o;
}
function idsValueOk(rv, v, cs) {
  if (!rv) return true; if (v == null || v === '') return false;
  const sv = String(v), n = +sv, isN = sv.trim() !== '' && !isNaN(n);
  if (rv.simple != null) { const a = String(rv.simple); if (isN && a.trim() !== '' && !isNaN(+a)) return Math.abs(n - +a) <= Math.max(1e-6, Math.abs(+a) * 1e-6); const b = r3Bool(sv), c = r3Bool(a); if (b != null && c != null) return b === c; return cs === false ? sv.toLowerCase() === a.toLowerCase() : sv === a; }
  if (rv.enum && !rv.enum.some(e => isN && !isNaN(+e) ? Math.abs(n - +e) < 1e-6 : String(e) === sv || (cs === false && String(e).toLowerCase() === sv.toLowerCase()))) return false;
  if (rv.pattern) { for (const p of rv.pattern) { let ok = false; try { ok = new RegExp('^(?:' + p + ')$', 'u').test(sv); } catch { ok = false; } if (!ok) return false; } }
  if (rv.minInclusive != null && !(isN && n >= rv.minInclusive)) return false; if (rv.maxInclusive != null && !(isN && n <= rv.maxInclusive)) return false;
  if (rv.minExclusive != null && !(isN && n > rv.minExclusive)) return false; if (rv.maxExclusive != null && !(isN && n < rv.maxExclusive)) return false;
  if (rv.length != null && sv.length !== rv.length) return false; if (rv.minLength != null && sv.length < rv.minLength) return false; if (rv.maxLength != null && sv.length > rv.maxLength) return false;
  return true;
}
const idsShow = rv => !rv ? 'any value' : rv.simple != null ? '“' + rv.simple + '”' : [rv.enum ? 'one of ' + rv.enum.join(', ') : '', rv.pattern ? 'pattern ' + rv.pattern.join(' and ') : '', rv.minInclusive != null ? '≥ ' + rv.minInclusive : '', rv.minExclusive != null ? '> ' + rv.minExclusive : '', rv.maxInclusive != null ? '≤ ' + rv.maxInclusive : '', rv.maxExclusive != null ? '< ' + rv.maxExclusive : '', rv.length != null ? rv.length + ' characters' : '', rv.minLength != null ? 'at least ' + rv.minLength + ' characters' : '', rv.maxLength != null ? 'at most ' + rv.maxLength + ' characters' : ''].filter(Boolean).join(', ');
function idsCard(el, dflt) {
  const c = el.getAttribute('cardinality'); if (c) return c;
  const mn = el.getAttribute('minOccurs'), mx = el.getAttribute('maxOccurs');
  if (mx === '0') return 'prohibited'; if (mn === '0') return 'optional'; return mn == null && mx == null ? dflt : 'required';
}
function idsFacet(el) {
  const k = el.localName || el.nodeName.replace(/^.*:/, ''), f = {kind:k, card:idsCard(el, 'required')};
  if (k === 'entity') { f.name = idsValue(r3Kid(el, 'name')); f.ptype = idsValue(r3Kid(el, 'predefinedType')); }
  else if (k === 'attribute') { f.name = idsValue(r3Kid(el, 'name')); f.value = idsValue(r3Kid(el, 'value')); }
  else if (k === 'property') { f.pset = idsValue(r3Kid(el, 'propertySet')); f.name = idsValue(r3Kid(el, 'baseName') || r3Kid(el, 'name')); f.value = idsValue(r3Kid(el, 'value')); f.dataType = el.getAttribute('dataType') || ''; }
  else if (k === 'material') { f.value = idsValue(r3Kid(el, 'value')); }
  else if (k === 'classification') { f.system = idsValue(r3Kid(el, 'system')); f.value = idsValue(r3Kid(el, 'value')); }
  else if (k === 'partOf') { f.relation = el.getAttribute('relation') || ''; }
  return f;
}
function idsParseDoc(doc) {
  const root = doc.documentElement; if (!root || (root.localName || root.nodeName.replace(/^.*:/, '')) !== 'ids') throw new Error('This is not an IDS file (no <ids> root)');
  const info = r3Kid(root, 'info'), title = r3Text(r3Kid(info, 'title')) || 'IDS';
  const specs = r3Kids(r3Kid(root, 'specifications'), 'specification').map((sp, i) => {
    const ap = r3Kid(sp, 'applicability'), rq = r3Kid(sp, 'requirements');
    const mn = ap?.getAttribute('minOccurs') ?? sp.getAttribute('minOccurs'), mx = ap?.getAttribute('maxOccurs') ?? sp.getAttribute('maxOccurs');
    return {name:sp.getAttribute('name') || 'Specification ' + (i + 1), desc:sp.getAttribute('description') || sp.getAttribute('instructions') || '', ifcVersion:sp.getAttribute('ifcVersion') || '',
      occurs:mx === '0' ? 'prohibited' : mn === '0' ? 'optional' : mn != null ? 'required' : 'optional',
      app:ap ? [...ap.childNodes].filter(n => n.nodeType === 1).map(idsFacet) : [], req:rq ? [...rq.childNodes].filter(n => n.nodeType === 1).map(idsFacet) : []};
  });
  return {title, specs};
}
/* acc: {cls:'IFCWALL', attr(name) → value, props:{'Pset.Prop':v}, material:'a / b', classes:[texts]} */
function idsNameOk(rv, actual) { return !rv || idsValueOk(rv.simple != null ? {simple:String(rv.simple).toUpperCase()} : rv.enum ? {...rv, enum:rv.enum.map(x => String(x).toUpperCase())} : rv, String(actual || '').toUpperCase()); }
function idsFacetHits(f, acc) { // [matched?, reason when it fails]
  switch (f.kind) {
    case 'entity': { if (!idsNameOk(f.name, acc.cls)) return [false, 'class is ' + acc.cls]; if (f.ptype) { const p = acc.attr('PredefinedType'); if (!idsNameOk(f.ptype, p)) return [false, 'predefined type is ' + (p || 'empty')]; } return [true]; }
    case 'attribute': { const names = f.name?.simple != null ? [f.name.simple] : acc.attrNames().filter(n => idsValueOk(f.name, n)); const vals = names.map(n => acc.attr(n)).filter(v => v !== '' && v != null);
      if (!vals.length) return [false, (f.name ? idsShow(f.name).replace(/“|”/g, '') : 'attribute') + ' is empty']; if (f.value && !vals.some(v => idsValueOk(f.value, v))) return [false, idsShow(f.name).replace(/“|”/g, '') + ' is “' + vals[0] + '”, needs ' + idsShow(f.value)]; return [true]; }
    case 'property': { const hits = []; for (const k in acc.props) { const i = k.indexOf('.'), ps = k.slice(0, i), pn = k.slice(i + 1); if ((!f.pset || idsValueOk(f.pset, ps)) && (!f.name || idsValueOk(f.name, pn))) hits.push([k, acc.props[k]]); }
      const lbl = (f.pset ? idsShow(f.pset).replace(/“|”/g, '') + '.' : '') + (f.name ? idsShow(f.name).replace(/“|”/g, '') : 'property');
      const filled = hits.filter(h => h[1] !== '' && h[1] != null); if (!filled.length) return [false, lbl + ' is missing'];
      if (f.value && !filled.some(h => idsValueOk(f.value, h[1], false) || idsValueOk(f.value, h[1]))) return [false, lbl + ' is “' + filled[0][1] + '”, needs ' + idsShow(f.value)]; return [true]; }
    case 'material': { const ms = String(acc.material || '').split(' / ').map(x => x.trim()).filter(Boolean); if (!ms.length) return [false, 'no material']; if (f.value && !ms.some(m => idsValueOk(f.value, m, false))) return [false, 'material is “' + ms.join(' / ') + '”, needs ' + idsShow(f.value)]; return [true]; }
    case 'classification': { const cs = acc.classes || []; if (!cs.length) return [false, 'no classification']; if (f.value && !cs.some(c => f.value.simple != null ? String(c).toLowerCase().includes(String(f.value.simple).toLowerCase()) : idsValueOk(f.value, String(c).split(' ')[0]))) return [false, 'classification is “' + cs[0] + '”, needs ' + idsShow(f.value)]; if (f.system && !cs.some(c => String(c).toLowerCase().includes(String(f.system.simple ?? '').toLowerCase()))) return [false, 'classification system is not ' + idsShow(f.system)]; return [true]; }
    default: return [true, null, true]; // partOf and anything newer: not checked
  }
}
function idsApplies(spec, acc) { return spec.app.length > 0 && spec.app.every(f => idsFacetHits(f, acc)[0]); }
function idsCheck(spec, acc) { // → {ok, reasons[], skipped[]}
  const reasons = [], skipped = [];
  for (const f of spec.req) {
    const [hit, why, skip] = idsFacetHits(f, acc); if (skip) { skipped.push(f.kind); continue; }
    if (f.card === 'prohibited') { if (hit) reasons.push('must not have ' + (f.kind === 'property' ? (f.name ? idsShow(f.name).replace(/“|”/g, '') : 'property') + (f.value ? ' = ' + idsShow(f.value) : '') : f.kind)); }
    else if (f.card === 'optional') { if (!hit && why && !/missing|empty|^no /.test(why)) reasons.push(why); }
    else if (!hit) reasons.push(why);
  }
  return {ok:!reasons.length, reasons, skipped};
}
/* write quick rules back out as an IDS file */
function idsXml(title, specs) {
  const x = s => String(s ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&apos;'}[c]));
  const val = (tag, rv) => !rv ? '' : '<ids:' + tag + '>' + (rv.simple != null ? '<ids:simpleValue>' + x(rv.simple) + '</ids:simpleValue>' : '<xs:restriction base="xs:string">' + (rv.enum || []).map(e => '<xs:enumeration value="' + x(e) + '"/>').join('') + (rv.pattern || []).map(p => '<xs:pattern value="' + x(p) + '"/>').join('') + '</xs:restriction>') + '</ids:' + tag + '>';
  const facet = f => f.kind === 'entity' ? '<ids:entity>' + val('name', f.name) + val('predefinedType', f.ptype) + '</ids:entity>'
    : f.kind === 'attribute' ? '<ids:attribute cardinality="' + (f.card || 'required') + '">' + val('name', f.name) + val('value', f.value) + '</ids:attribute>'
    : f.kind === 'property' ? '<ids:property cardinality="' + (f.card || 'required') + '"' + (f.dataType ? ' dataType="' + x(f.dataType) + '"' : '') + '>' + val('propertySet', f.pset) + val('baseName', f.name) + val('value', f.value) + '</ids:property>'
    : f.kind === 'material' ? '<ids:material cardinality="' + (f.card || 'required') + '">' + val('value', f.value) + '</ids:material>' : '';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd">\n<ids:info><ids:title>' + x(title) + '</ids:title></ids:info>\n<ids:specifications>\n' +
    specs.map(s => '<ids:specification name="' + x(s.name) + '" ifcVersion="IFC2X3 IFC4"><ids:applicability minOccurs="0" maxOccurs="unbounded">' + s.app.map(facet).join('') + '</ids:applicability><ids:requirements>' + s.req.map(facet).join('') + '</ids:requirements></ids:specification>').join('\n') + '\n</ids:specifications>\n</ids:ids>\n';
}

/* ---------- schedules: Primavera XER, Primavera P6 XML, MS Project XML → [{code, name, start, end}] (dates as ms) ---------- */
function r3Date(s) { if (!s) return null; const t = String(s).trim(); if (!t) return null; let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/); if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return Date.UTC(+m[3], +m[1] - 1, +m[2]); const d = Date.parse(t); return isNaN(d) ? null : d; }
function parseXer(text) {
  const out = [], wbs = new Map(); let tbl = '', head = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const c = raw.split('\t');
    if (c[0] === '%T') { tbl = c[1]; head = []; continue; } if (c[0] === '%F') { head = c.slice(1); continue; } if (c[0] !== '%R') continue;
    const r = {}; head.forEach((h, i) => r[h] = c[i + 1] ?? '');
    if (tbl === 'PROJWBS') wbs.set(r.wbs_id, r.wbs_name || r.wbs_short_name || '');
    else if (tbl === 'TASK') { const start = r3Date(r.act_start_date) ?? r3Date(r.target_start_date) ?? r3Date(r.early_start_date) ?? r3Date(r.restart_date), end = r3Date(r.act_end_date) ?? r3Date(r.target_end_date) ?? r3Date(r.early_end_date) ?? r3Date(r.reend_date);
      out.push({code:r.task_code || r.task_id, id:r.task_id, name:r.task_name || '', start, end, wbs:r.wbs_id || '', pct:+r.phys_complete_pct || 0}); }
  }
  for (const a of out) { a.wbs = wbs.get(a.wbs) || ''; } return out;
}
function parseSchedXml(doc) {
  const root = doc.documentElement, ln = el => el.localName || el.nodeName.replace(/^.*:/, ''), all = (el, n) => { const o = []; const w = e => { for (const c of e.childNodes) if (c.nodeType === 1) { if (ln(c) === n) o.push(c); else w(c); } }; w(el); return o; };
  const t = (el, n) => r3Text(r3Kid(el, n));
  const acts = all(root, 'Activity');
  if (acts.length) return acts.map(a => ({code:t(a, 'Id') || t(a, 'ObjectId'), id:t(a, 'ObjectId'), name:t(a, 'Name'), start:r3Date(t(a, 'ActualStartDate')) ?? r3Date(t(a, 'PlannedStartDate')) ?? r3Date(t(a, 'StartDate')), end:r3Date(t(a, 'ActualFinishDate')) ?? r3Date(t(a, 'PlannedFinishDate')) ?? r3Date(t(a, 'FinishDate')), wbs:t(a, 'WBSName') || t(a, 'WBSCode') || '', pct:+t(a, 'PercentComplete') || 0}));
  const tasks = all(root, 'Task'); if (!tasks.length) throw new Error('No activities or tasks found in this XML');
  return tasks.filter(k => t(k, 'Summary') !== '1' && t(k, 'Name')).map(k => ({code:t(k, 'WBS') || t(k, 'ID') || t(k, 'UID'), id:t(k, 'UID'), alt:[t(k, 'ID'), t(k, 'UID'), t(k, 'WBS'), t(k, 'OutlineNumber')].filter(Boolean), name:t(k, 'Name'), start:r3Date(t(k, 'ActualStart')) ?? r3Date(t(k, 'Start')), end:r3Date(t(k, 'ActualFinish')) ?? r3Date(t(k, 'Finish')), wbs:t(k, 'OutlineNumber'), pct:+t(k, 'PercentComplete') || 0}));
}

/* ---------- camera match from 2D-3D point pairs (DLT, Hartley-normalised) ---------- */
function r3Jacobi(A) { // symmetric n×n (array of rows) → {vals, vecs (columns)}
  const n = A.length, a = A.map(r => r.slice()), v = A.map((r, i) => r.map((_, j) => i === j ? 1 : 0));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue; const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  return {vals:a.map((r, i) => r[i]), vecs:v};
}
const r3MM = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
function r3Inv3(m) { const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2], A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C; if (Math.abs(det) < 1e-300) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]]; }
const r3Det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
function r3RQ(M) { // M (3×3) = K·R, K upper triangular with positive diagonal, R orthonormal (Gram–Schmidt from the bottom row)
  const r3 = M[2].slice(), n3 = Math.hypot(...r3); const R3 = r3.map(x => x / n3);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const k23 = dot(M[1], R3), r2 = M[1].map((x, i) => x - k23 * R3[i]), n2 = Math.hypot(...r2), R2 = r2.map(x => x / n2);
  const k13 = dot(M[0], R3), k12 = dot(M[0], R2), r1 = M[0].map((x, i) => x - k13 * R3[i] - k12 * R2[i]), n1 = Math.hypot(...r1), R1 = r1.map(x => x / n1);
  return {K:[[n1, k12, k13], [0, n2, k23], [0, 0, n3]], R:[R1, R2, R3]};
}
function dltSolve(pairs) { // pairs: [{u, v, X:[x,y,z]}] (u right, v down, pixels) → {P, K, R (rows: right, down, forward), C, rms, perPoint}
  const n = pairs.length; if (n < 6) throw new Error('Need at least 6 point pairs');
  const mu = [0, 0], mX = [0, 0, 0]; for (const p of pairs) { mu[0] += p.u / n; mu[1] += p.v / n; for (let k = 0; k < 3; k++) mX[k] += p.X[k] / n; }
  let s2 = 0, s3 = 0; for (const p of pairs) { s2 += Math.hypot(p.u - mu[0], p.v - mu[1]) / n; s3 += Math.hypot(p.X[0] - mX[0], p.X[1] - mX[1], p.X[2] - mX[2]) / n; }
  if (s2 < 1e-9 || s3 < 1e-9) throw new Error('The points are all in one spot');
  const k2 = Math.SQRT2 / s2, k3 = Math.sqrt(3) / s3, T = [[k2, 0, -k2 * mu[0]], [0, k2, -k2 * mu[1]], [0, 0, 1]], U = [[k3, 0, 0, -k3 * mX[0]], [0, k3, 0, -k3 * mX[1]], [0, 0, k3, -k3 * mX[2]], [0, 0, 0, 1]];
  const AtA = Array.from({length:12}, () => new Array(12).fill(0));
  for (const p of pairs) {
    const u = k2 * (p.u - mu[0]), v = k2 * (p.v - mu[1]), X = [k3 * (p.X[0] - mX[0]), k3 * (p.X[1] - mX[1]), k3 * (p.X[2] - mX[2]), 1];
    const r1 = [...X, 0, 0, 0, 0, ...X.map(x => -u * x)], r2 = [0, 0, 0, 0, ...X, ...X.map(x => -v * x)];
    for (const r of [r1, r2]) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) AtA[i][j] += r[i] * r[j];
  }
  const {vals, vecs} = r3Jacobi(AtA); let mi = 0; for (let i = 1; i < 12; i++) if (vals[i] < vals[mi]) mi = i;
  const h = vecs.map(r => r[mi]), Pn = [h.slice(0, 4), h.slice(4, 8), h.slice(8, 12)];
  const Ti = r3Inv3(T); let P = r3MM(r3MM(Ti, Pn), U);
  if (r3Det3(P.map(r => r.slice(0, 3))) < 0) P = P.map(r => r.map(x => -x));
  const M = P.map(r => r.slice(0, 3)), Mi = r3Inv3(M); if (!Mi) throw new Error('The points do not fix a camera (are they all on one line or plane?)');
  const C = Mi.map(r => -(r[0] * P[0][3] + r[1] * P[1][3] + r[2] * P[2][3]));
  let {K, R} = r3RQ(M); const sc = K[2][2]; K = K.map(r => r.map(x => x / sc));
  let se = 0; const perPoint = pairs.map(p => { const X = [...p.X, 1], w = P[2].reduce((s, x, i) => s + x * X[i], 0), u = P[0].reduce((s, x, i) => s + x * X[i], 0) / w, v = P[1].reduce((s, x, i) => s + x * X[i], 0) / w, e = Math.hypot(u - p.u, v - p.v); se += e * e; return {u, v, err:e, front:w > 0}; });
  return {P, K, R, C, rms:Math.sqrt(se / n), perPoint, behind:perPoint.filter(x => !x.front).length};
}

/* ---------- point clouds: PLY (ascii, binary LE/BE), LAS 1.0–1.4 (not LAZ), XYZ/PTS/TXT/CSV ---------- */
const R3MAXPTS = 3000000;
function r3Cloud(n, hasCol) { const step = Math.max(1, Math.ceil(n / R3MAXPTS)), m = Math.ceil(n / step); return {step, m, pos:new Float64Array(m * 3), col:hasCol ? new Float32Array(m * 3) : null, k:0}; }
function parseLas(buf) {
  const dv = new DataView(buf), sig = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)); if (sig !== 'LASF') throw new Error('Not a LAS file');
  const minor = dv.getUint8(25), off = dv.getUint32(96, true), fmtRaw = dv.getUint8(104), fmt = fmtRaw & 0x3f, len = dv.getUint16(105, true);
  if (fmtRaw & 0x80) throw new Error('This LAS file is compressed (LAZ). Save it uncompressed (LAS), or as PLY or XYZ, and load it again.');
  let n = dv.getUint32(107, true); if (!n && minor >= 4 && buf.byteLength > 255) n = Number(dv.getBigUint64(247, true));
  const sx = dv.getFloat64(131, true), sy = dv.getFloat64(139, true), sz = dv.getFloat64(147, true), ox = dv.getFloat64(155, true), oy = dv.getFloat64(163, true), oz = dv.getFloat64(171, true);
  const rgbAt = {2:20, 3:28, 5:28, 7:30, 8:30, 10:30}[fmt]; n = Math.min(n, Math.floor((buf.byteLength - off) / len));
  const c = r3Cloud(n, rgbAt != null); let maxc = 0;
  for (let i = 0; i < n; i += c.step) { const b = off + i * len, j = c.k * 3; c.pos[j] = dv.getInt32(b, true) * sx + ox; c.pos[j + 1] = dv.getInt32(b + 4, true) * sy + oy; c.pos[j + 2] = dv.getInt32(b + 8, true) * sz + oz;
    if (c.col) { const r = dv.getUint16(b + rgbAt, true), g = dv.getUint16(b + rgbAt + 2, true), bl = dv.getUint16(b + rgbAt + 4, true); c.col[j] = r; c.col[j + 1] = g; c.col[j + 2] = bl; if (r > maxc) maxc = r; if (g > maxc) maxc = g; if (bl > maxc) maxc = bl; } c.k++; }
  if (c.col) { const k = maxc > 255 ? 65535 : 255; for (let i = 0; i < c.col.length; i++) c.col[i] /= k; if (!maxc) c.col = null; }
  return {pos:c.pos.subarray(0, c.k * 3), col:c.col?.subarray(0, c.k * 3) || null, n:c.k, total:n, fmt:'LAS 1.' + minor};
}
function parsePly(buf) {
  const u8 = new Uint8Array(buf); let hend = -1; const scan = Math.min(u8.length, 65536);
  for (let i = 0; i < scan - 10; i++) if (u8[i] === 101 && String.fromCharCode(...u8.subarray(i, i + 10)) === 'end_header') { hend = i + 10; while (u8[hend] === 13 || u8[hend] === 32) hend++; if (u8[hend] === 10) hend++; break; }
  if (hend < 0) throw new Error('Not a PLY file (no header)');
  const head = new TextDecoder().decode(u8.subarray(0, hend)).split(/\r?\n/), els = []; let format = 'ascii';
  for (const l of head) { const w = l.trim().split(/\s+/); if (w[0] === 'format') format = w[1]; else if (w[0] === 'element') els.push({name:w[1], n:+w[2], props:[]}); else if (w[0] === 'property' && els.length) els[els.length - 1].props.push(w[1] === 'list' ? {list:true, ct:w[2], it:w[3], name:w[4]} : {t:w[1], name:w[2]}); }
  const vi = els.findIndex(e => e.name === 'vertex'); if (vi < 0) throw new Error('PLY has no vertices');
  const V = els[vi], P = n => V.props.findIndex(p => p.name === n), ix = P('x'), iy = P('y'), iz = P('z'), ir = Math.max(P('red'), P('r'), P('diffuse_red')), ig = Math.max(P('green'), P('g'), P('diffuse_green')), ib = Math.max(P('blue'), P('b'), P('diffuse_blue'));
  if (ix < 0 || iy < 0 || iz < 0) throw new Error('PLY vertices have no x, y, z');
  const c = r3Cloud(V.n, ir >= 0 && ig >= 0 && ib >= 0), SZ = {char:1, uchar:1, int8:1, uint8:1, short:2, ushort:2, int16:2, uint16:2, int:4, uint:4, int32:4, uint32:4, float:4, float32:4, double:8, float64:8};
  let maxc = 0;
  if (format === 'ascii') {
    const lines = new TextDecoder().decode(u8.subarray(hend)).split(/\r?\n/); let li = 0;
    for (let e = 0; e < vi; e++) li += els[e].n;
    for (let i = 0; i < V.n; i++, li++) { if (i % c.step) continue; const w = (lines[li] || '').trim().split(/\s+/).map(Number), j = c.k * 3; c.pos[j] = w[ix]; c.pos[j + 1] = w[iy]; c.pos[j + 2] = w[iz]; if (c.col) { c.col[j] = w[ir]; c.col[j + 1] = w[ig]; c.col[j + 2] = w[ib]; maxc = Math.max(maxc, w[ir], w[ig], w[ib]); } c.k++; }
  } else {
    const le = format === 'binary_little_endian', dv = new DataView(buf); let o = hend;
    const rd = (t) => { let v; switch (t) { case 'char': case 'int8': v = dv.getInt8(o); o += 1; break; case 'uchar': case 'uint8': v = dv.getUint8(o); o += 1; break; case 'short': case 'int16': v = dv.getInt16(o, le); o += 2; break; case 'ushort': case 'uint16': v = dv.getUint16(o, le); o += 2; break; case 'int': case 'int32': v = dv.getInt32(o, le); o += 4; break; case 'uint': case 'uint32': v = dv.getUint32(o, le); o += 4; break; case 'float': case 'float32': v = dv.getFloat32(o, le); o += 4; break; default: v = dv.getFloat64(o, le); o += 8; } return v; };
    const skipEl = el => { const fixed = el.props.every(p => !p.list); if (fixed) { o += el.n * el.props.reduce((s, p) => s + (SZ[p.t] || 4), 0); return; } for (let i = 0; i < el.n; i++) for (const p of el.props) { if (p.list) { const k = rd(p.ct); o += k * (SZ[p.it] || 4); } else o += SZ[p.t] || 4; } };
    for (let e = 0; e < vi; e++) skipEl(els[e]);
    const offs = []; let rec = 0, fixed = true; for (const p of V.props) { if (p.list) fixed = false; offs.push(rec); rec += SZ[p.t] || 4; }
    for (let i = 0; i < V.n; i++) {
      if (fixed) { if (i % c.step) { o += rec; continue; } const b = o, j = c.k * 3, at = k => { o = b + offs[k]; return rd(V.props[k].t); }; c.pos[j] = at(ix); c.pos[j + 1] = at(iy); c.pos[j + 2] = at(iz); if (c.col) { c.col[j] = at(ir); c.col[j + 1] = at(ig); c.col[j + 2] = at(ib); maxc = Math.max(maxc, c.col[j], c.col[j + 1], c.col[j + 2]); } o = b + rec; c.k++; continue; }
      const vals = V.props.map(p => p.list ? (o += rd(p.ct) * (SZ[p.it] || 4), 0) : rd(p.t)); if (i % c.step) continue; const j = c.k * 3; c.pos[j] = vals[ix]; c.pos[j + 1] = vals[iy]; c.pos[j + 2] = vals[iz]; if (c.col) { c.col[j] = vals[ir]; c.col[j + 1] = vals[ig]; c.col[j + 2] = vals[ib]; maxc = Math.max(maxc, vals[ir], vals[ig], vals[ib]); } c.k++;
    }
  }
  if (c.col) { const k = maxc > 1.0001 ? (maxc > 255 ? 65535 : 255) : 1; for (let i = 0; i < c.k * 3; i++) c.col[i] /= k; }
  return {pos:c.pos.subarray(0, c.k * 3), col:c.col?.subarray(0, c.k * 3) || null, n:c.k, total:V.n, fmt:'PLY ' + format};
}
function parseXyz(text) {
  const lines = String(text).split(/\r?\n/); let start = 0;
  while (start < lines.length && !/^\s*-?\d/.test(lines[start])) start++;
  const first = lines[start]?.trim().split(/[\s,;]+/) || []; if (first.length === 1 && lines[start + 1]) start++; // PTS: a count line first
  const cols = (lines[start] || '').trim().split(/[\s,;]+/).length; if (cols < 3) throw new Error('Expected lines of x y z numbers');
  const rgb = cols >= 7 ? 4 : cols === 6 ? 3 : -1, n = lines.length - start, c = r3Cloud(n, rgb >= 0); let maxc = 0;
  for (let i = start; i < lines.length; i++) { if ((i - start) % c.step) continue; const w = lines[i].trim().split(/[\s,;]+/); if (w.length < 3) continue; const x = +w[0], y = +w[1], z = +w[2]; if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue; const j = c.k * 3; c.pos[j] = x; c.pos[j + 1] = y; c.pos[j + 2] = z; if (c.col) { c.col[j] = +w[rgb] || 0; c.col[j + 1] = +w[rgb + 1] || 0; c.col[j + 2] = +w[rgb + 2] || 0; maxc = Math.max(maxc, c.col[j], c.col[j + 1], c.col[j + 2]); } c.k++; }
  if (c.col) { const k = maxc > 1.0001 ? (maxc > 255 ? 65535 : 255) : 1; for (let i = 0; i < c.k * 3; i++) c.col[i] /= k; }
  return {pos:c.pos.subarray(0, c.k * 3), col:c.col?.subarray(0, c.k * 3) || null, n:c.k, total:n, fmt:'XYZ text'};
}

/* ---------- xlsx (SpreadsheetML in a zip) and Revit's user-defined property set file ---------- */
function r3Col(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function makeXlsx(sheets, zipSync) {
  const x = s => String(s ?? '').replace(/[<>&"]/g, c => ({'<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '');
  const enc = s => new TextEncoder().encode(s), files = {};
  files['[Content_Types].xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>');
  files['_rels/.rels'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  files['xl/workbook.xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + x(String(s.name).slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  files['xl/_rels/workbook.xml.rels'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  files['xl/styles.xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF99"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>');
  sheets.forEach((s, i) => {
    const rows = s.rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => { const ref = r3Col(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : ''; if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>'; if (v === '' || v == null) return ''; return '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + x(v) + '</t></is></c>'; }).join('') + '</row>').join('');
    files['xl/worksheets/sheet' + (i + 1) + '.xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>' + rows + '</sheetData></worksheet>');
  });
  return zipSync(files, {level:6});
}
const R3RVT_TYPES = ['Text', 'Label', 'Identifier', 'Integer', 'Real', 'Boolean', 'Logical', 'Length', 'PositiveLength', 'Area', 'Volume', 'Count', 'PlaneAngle', 'Ratio', 'NormalisedRatio', 'PositiveRatio', 'Currency', 'Power', 'Pressure', 'ThermalTransmittance', 'ThermodynamicTemperature', 'VolumetricFlowRate', 'Force', 'Frequency', 'ElectricalCurrent', 'ElectricalVoltage', 'Illuminance', 'LuminousFlux', 'ClassificationReference'];
function revitPsetTxt(maps) { // [{revit, pset, prop, type, cls:'IfcWall,IfcDoor', level:'I'|'T'}] → Revit IFC exporter user-defined property set file
  const groups = new Map(); for (const m of maps) { if (!m.pset || !m.prop) continue; const k = m.pset + '\t' + (m.level === 'T' ? 'T' : 'I'); (groups.get(k) || groups.set(k, []).get(k)).push(m); }
  let s = '# User Defined PropertySet Definition File\n# Made by the IFC Library. In Revit: IFC export > Modify setup > Property Sets > Export user defined property sets, and pick this file.\n#\n# Format:\n#   PropertySet:\t<Pset name>\tI[nstance]/T[ype]\t<IFC classes, comma separated>\n#\t<Property name in IFC>\t<Data type>\t<Revit parameter name (optional)>\n#\n';
  for (const [k, ms] of groups) { const [pset, lvl] = k.split('\t'), cls = [...new Set(ms.flatMap(m => String(m.cls || 'IfcElement').split(/[,\s]+/).filter(Boolean)))].join(','); s += 'PropertySet:\t' + pset + '\t' + lvl + '\t' + (cls || 'IfcElement') + '\n'; for (const m of ms) s += '\t' + m.prop + '\t' + (R3RVT_TYPES.includes(m.type) ? m.type : 'Text') + (m.revit && m.revit !== m.prop ? '\t' + m.revit : '') + '\n'; s += '\n'; }
  return s;
}

/* ---------- Arabic and other text the PDF's built-in font can't show ---------- */
const r3NeedsRaster = (s, code) => { for (const ch of String(s)) { if (ch === '?' || ch === '→') continue; if (code(ch) === 63) return true; } return false; };
const r3IsRtl = s => { for (const ch of String(s)) { const u = ch.codePointAt(0); if ((u >= 0x590 && u <= 0x8ff) || (u >= 0xfb1d && u <= 0xfdff) || (u >= 0xfe70 && u <= 0xfeff)) return true; if (/[A-Za-z]/.test(ch)) return false; } return false; };


