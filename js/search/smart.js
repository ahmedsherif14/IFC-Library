'use strict';
/* search/smart.js: smart search: plain-language parser and helpers */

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

let R3STOP;

function wire_search_smart() {
  R3STOP = new Set('a an the all any every show find select me give list with that which are is be on in at of for and or to from by as level levels storey storeys floor story items item elements element objects things there those these please where whose has have having get highlight'.split(' '));
}

const R3DIM = {width:['Width', 'OverallWidth', 'NominalWidth'], wide:['Width', 'OverallWidth'], wider:['Width', 'OverallWidth'], narrower:['Width', 'OverallWidth'], height:['Height', 'OverallHeight', 'NominalHeight'], high:['Height', 'OverallHeight'], tall:['Height', 'OverallHeight'], taller:['Height', 'OverallHeight'], higher:['Height', 'OverallHeight'], shorter:['Height', 'OverallHeight', 'Length'], length:['Length'], long:['Length'], longer:['Length'], thick:['Width', 'Thickness', 'Depth'], thicker:['Width', 'Thickness', 'Depth'], thickness:['Width', 'Thickness', 'Depth'], thinner:['Width', 'Thickness', 'Depth'], depth:['Depth'], deep:['Depth'], deeper:['Depth'], area:['NetArea', 'GrossArea', 'NetSideArea', 'GrossSideArea', 'NetFloorArea', 'GrossFloorArea', 'Area'], volume:['NetVolume', 'GrossVolume', 'Volume'], diameter:['NominalDiameter', 'Diameter', 'OuterDiameter'], elevation:['Elevation']};

const R3LESS = /^(less|under|below|smaller|narrower|shorter|thinner|lower|<|max|maximum|at most|up to)$/, R3MORE = /^(more|over|above|greater|bigger|larger|wider|taller|higher|longer|thicker|deeper|>|min|minimum|at least)$/;

function r3FieldsEnding(fields, names) { const out = []; for (const f of fields) { const p = f.includes('.') ? f.slice(f.lastIndexOf('.') + 1) : f; if (names.some(n => p.toLowerCase() === n.toLowerCase())) out.push(f); } return out; }

function r3FieldsLike(fields, word) { const w = word.toLowerCase().replace(/[\s_-]+/g, ''); if (w.length < 3) return []; return fields.filter(f => { const p = (f.includes('.') ? f.slice(f.lastIndexOf('.') + 1) : f).toLowerCase().replace(/[\s_-]+/g, ''); return p === w || (w.length >= 5 && p.includes(w)); }); }

/* IFC2x3 generic classes and the IFC4 classes that replaced them. In an IFC2x3 file a pipe is an IfcFlowSegment whose type is an
   IfcPipeSegmentType: buildIndex (find.js) stores that as the property "Class (IFC4)", so a search for pipes finds both. */
const R3GEN2X3 = {
  IfcFlowSegment:['IfcPipeSegment', 'IfcDuctSegment', 'IfcCableCarrierSegment', 'IfcCableSegment'],
  IfcFlowFitting:['IfcPipeFitting', 'IfcDuctFitting', 'IfcCableCarrierFitting', 'IfcCableFitting', 'IfcJunctionBox'],
  IfcFlowTerminal:['IfcAirTerminal', 'IfcSanitaryTerminal', 'IfcLightFixture', 'IfcLamp', 'IfcOutlet', 'IfcFireSuppressionTerminal', 'IfcWasteTerminal', 'IfcStackTerminal', 'IfcElectricAppliance', 'IfcAudioVisualAppliance', 'IfcCommunicationsAppliance'],
  IfcFlowController:['IfcValve', 'IfcDamper', 'IfcSwitchingDevice', 'IfcProtectiveDevice', 'IfcFlowMeter', 'IfcElectricTimeControl'],
  IfcFlowMovingDevice:['IfcPump', 'IfcFan', 'IfcCompressor'],
  IfcEnergyConversionDevice:['IfcBoiler', 'IfcChiller', 'IfcCoil', 'IfcHeatExchanger', 'IfcUnitaryEquipment', 'IfcAirToAirHeatRecovery', 'IfcSpaceHeater', 'IfcCoolingTower', 'IfcTransformer', 'IfcElectricMotor', 'IfcElectricGenerator'],
  IfcFlowStorageDevice:['IfcTank', 'IfcElectricFlowStorageDevice'], IfcFlowTreatmentDevice:['IfcFilter', 'IfcInterceptor'],
  IfcDistributionControlElement:['IfcSensor', 'IfcActuator', 'IfcAlarm', 'IfcController', 'IfcFlowInstrument'],
  IfcFurnishingElement:['IfcFurniture', 'IfcSystemFurnitureElement'], IfcElectricDistributionPoint:['IfcElectricDistributionBoard']
};
/* a class the user names → extra conditions so IFC2x3 and IFC4 files both match: an IFC4 class also matches the 2x3 property;
   a 2x3 generic class also matches the IFC4 classes it became */
function r3ClassX(c, present, has4) {
  const out = has4 ? [{f:'Class (IFC4)', op:'class4', v:c}] : [], gen = Object.keys(R3GEN2X3).find(g => g.toLowerCase() === c.toLowerCase());
  if (gen) for (const c4 of R3GEN2X3[gen]) out.push(...r3ClassConds(c4, present).filter(x => x.op !== 'starts with' || (present || []).some(p => p.toLowerCase().startsWith(c4.toLowerCase()))), ...(has4 ? [{f:'Class (IFC4)', op:'class4', v:c4}] : []));
  return out;
}

/* a class word → the classes in the model that are that class or its standard case, segment or flight (pipes → IfcPipeSegment, not IfcPipeFitting; rooms → IfcSpace, not IfcSpaceHeater) */
const R3CLSUFFIX = /^(standardcase|elementedcase|segment|carriersegment|flight)?$/;

function r3ClassConds(c, present) {
  if (!present?.length) return [{f:'Class', op:'starts with', v:c}];
  const lc = c.toLowerCase(), hit = present.filter(p => { const pl = String(p).toLowerCase(); return pl.startsWith(lc) && R3CLSUFFIX.test(pl.slice(lc.length)); });
  return (hit.length ? hit : [c]).map(v => ({f:'Class', op:'=', v}));
}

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

/* typed area / volume units → square / cubic metres, and the model's own area and volume units (IfcUnitAssignment) */
const R3AREA = {mm2:1e-6, 'mm²':1e-6, cm2:1e-4, 'cm²':1e-4, m2:1, 'm²':1, sqm:1, 'sq m':1, ft2:0.09290304, 'ft²':0.09290304, sqft:0.09290304, 'sq ft':0.09290304, sf:0.09290304};
const R3VOL = {mm3:1e-9, 'mm³':1e-9, cm3:1e-6, 'cm³':1e-6, m3:1, 'm³':1, cum:1, 'cu m':1, ft3:0.028316846592, 'ft³':0.028316846592, cuft:0.028316846592, 'cu ft':0.028316846592, l:0.001, litre:0.001, liter:0.001, litres:0.001, liters:0.001};
const R3UNITRE = "(mm2|mm²|cm2|cm²|m2|m²|sqm|sq m|ft2|ft²|sqft|sq ft|sf|mm3|mm³|cm3|cm³|m3|m³|cum|cu m|ft3|ft³|cuft|cu ft|litres|liters|litre|liter|l|mm|cm|m|ft|feet|foot|inches|inch|in|\"|')?(?![a-z0-9²³])";

function r3UnitScale(mid, kind, len) { // metres², metres³ per model area / volume unit
  const pre = {KILO:1e3, HECTO:100, DECA:10, DECI:0.1, CENTI:0.01, MILLI:0.001, MICRO:1e-6};
  const want = kind === 'area' ? 'AREAUNIT' : 'VOLUMEUNIT', p = kind === 'area' ? 2 : 3;
  for (const id of lidsOf(mid, WebIFC.IFCUNITASSIGNMENT)) for (const r of [].concat(gl(mid, id)?.Units || [])) {
    const u = gl(mid, vv(r)); if (!u || vv(u.UnitType) !== want) continue;
    if (u.Name && /METRE/.test(vv(u.Name))) return Math.pow(pre[vv(u.Prefix)] || 1, p);
    const cf = u.ConversionFactor && gl(mid, vv(u.ConversionFactor)); if (cf) { const k = +vv(cf.ValueComponent) || 0; if (k) return k; }
    const nm = String(vv(u.Name) || '').toUpperCase(); if (nm.includes('FOOT') || nm.includes('FEET')) return Math.pow(0.3048, p);
  }
  return Math.pow(len || 1, p);
}

/* a typed number + unit → the model's units for that quantity; kind comes from the unit, else from the property word */
function r3Qty(v, unit, word, ctx) {
  unit = (unit || '').trim();
  if (R3AREA[unit] != null) return v * R3AREA[unit] / (ctx.areaScale || 1);
  if (R3VOL[unit] != null) return v * R3VOL[unit] / (ctx.volScale || 1);
  if (unit) return r3ToUnits(v, unit, ctx.lenScale);
  return v;
}

const r3Op = w => /^(>=|≥|at least|min|minimum)$/.test(w) ? '≥' : /^(<=|≤|at most|up to|max|maximum)$/.test(w) ? '≤' : R3LESS.test(w) ? '<' : R3MORE.test(w) ? '>' : '=';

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
  const dimRe = new RegExp(String.raw`\b(width|wide|wider|narrower|height|high|tall|taller|higher|shorter|length|long|longer|thick|thicker|thinner|thickness|depth|deep|deeper|area|volume|diameter|elevation)\s*(?:is\s*|of\s*)?(less|under|below|smaller|narrower|shorter|thinner|lower|more|over|above|greater|bigger|larger|wider|taller|higher|longer|thicker|deeper|at least|at most|up to|max|min|>=|<=|≥|≤|>|<|=)?\s*(?:than\s*)?(-?\d+(?:\.\d+)?)\s*` + R3UNITRE, 'g');
  for (const m of take(dimRe)) {
    const word = m[1], cmpw = m[2] || (R3LESS.test(word) ? 'less' : R3MORE.test(word) ? 'more' : '='), op = r3Op(cmpw);
    const v = r3Qty(+m[3], m[4], word, ctx), fs = r3FieldsEnding(fields, R3DIM[word] || [word]);
    if (fs.length) { groups.push(fs.map(f => ({f, op, v:String(+v.toFixed(6))}))); chips.push(r3Friendly(R3DIM[word]?.[0] || word) + ' ' + op + ' ' + m[3] + (m[4] || '')); }
    else ignored.push(word + ' ' + m[3] + ' (no such property)');
  }
  /* "at least 3 m long", "over 900 wide", "under 2.1 m tall" */
  for (const m of take(new RegExp(String.raw`\b(at least|at most|more than|less than|over|under|above|below|up to|>=|<=|≥|≤|>|<)\s*(-?\d+(?:\.\d+)?)\s*` + R3UNITRE + String.raw`\s*(long|wide|tall|high|thick|deep|in length|in width|in height)\b`, 'g'))) {
    const word = {long:'length', 'in length':'length', wide:'width', 'in width':'width', tall:'height', high:'height', 'in height':'height', thick:'thick', deep:'depth'}[m[4]], fs = r3FieldsEnding(fields, R3DIM[word] || [word]);
    if (!fs.length) { ignored.push(word + ' (no such property)'); continue; }
    const op = r3Op(m[1].replace(/ than$/, '')), v = r3Qty(+m[2], m[3], word, ctx); groups.push(fs.map(f => ({f, op, v:String(+v.toFixed(6))}))); chips.push(r3Friendly(R3DIM[word]?.[0] || word) + ' ' + op + ' ' + m[2] + (m[3] || ''));
  }
  /* any property by name: "NetSideArea > 20 m2", "Qto length >= 3 m", "LoadCapacity < 500" */
  for (const m of take(new RegExp(String.raw`\b([a-z][a-z0-9_.]{2,40})\s*(>=|<=|≥|≤|>|<|=)\s*(-?\d+(?:\.\d+)?)\s*` + R3UNITRE, 'g'))) {
    let fs = r3FieldsEnding(fields, [m[1]]); if (!fs.length) fs = r3FieldsLike(fields, m[1]);
    if (!fs.length) { ignored.push(m[1] + ' (no such property)'); continue; }
    const v = r3Qty(+m[3], m[4], m[1], ctx), op = r3Op(m[2]); groups.push(fs.map(f => ({f, op, v:String(+v.toFixed(6))}))); chips.push(r3Friendly(fs[0].split('.').pop()) + ' ' + op + ' ' + m[3] + (m[4] ? ' ' + m[4] : ''));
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
  if (cls.size) { groups.push([...new Map([...cls].flatMap(c => [...r3ClassConds(c, ctx.classes), ...r3ClassX(c, ctx.classes, (ctx.classes4 || []).some(x => x.toLowerCase().startsWith(c.toLowerCase())) || Object.keys(R3GEN2X3).some(g => g.toLowerCase() === c.toLowerCase() && (ctx.classes4 || []).length))]).map(c => [c.f + c.op + c.v.toLowerCase(), c])).values()]); chips.push([...cls].map(c => c.replace(/^Ifc/, '')).join(' or ')); }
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
  if (c.op === 'class4') { const v = String(get(c.f) || '').toLowerCase(), w = String(c.v).toLowerCase(); return !!v && v.startsWith(w) && R3CLSUFFIX.test(v.slice(w.length)); }
  if (c.op === 'starts with' && c.f === 'Class') { const v = String(get('Class') || ''); return v.toLowerCase().startsWith(String(c.v).toLowerCase()); }
  return base(c);
}

function r3SmartCtx(vs) {
  const storeys = new Set(), classes = new Set(), classes4 = new Set();
  for (const L of vs) { if (!L.r3blob) { let b = ''; for (const e of L.idx.values()) b += ' ' + [e.Name, e.Type, e.ObjectType, e.Tag, e.Description, e.Material].join(' ').toLowerCase(); L.r3blob = b; }
    for (const e of L.idx.values()) { if (e.Storey) storeys.add(e.Storey); if (e.Class) classes.add(e.Class); const c4 = e.props['Class (IFC4)']; if (c4) classes4.add(c4); } }
  const sc = vs.length ? ifcLenScale((active?.role === 'view' ? active : vs[0]).modelID) : 1;
  const mid = vs.length ? (active?.role === 'view' ? active : vs[0]).modelID : null;
  return {storeys:[...storeys], fields:fieldList(), classes:[...classes], classes4:[...classes4], lenScale:sc, areaScale:mid != null ? r3UnitScale(mid, 'area', sc) : 1, volScale:mid != null ? r3UnitScale(mid, 'vol', sc) : 1, has:w => vs.some(L => L.r3blob.includes(String(w).toLowerCase()))};
}

async function r3SmartRun(text) {
  text = String(text || '').trim(); R3.ss.text = text; r3Put('sstext', text); if (!text) return;
  const vs = r3VL().filter(L => L.visible); if (!vs.length) return toast('Open a model first');
  vs.forEach(buildIndex); const ctx = r3SmartCtx(vs); R3.ss.busy = true;
  let r = null; if (typeof window.ifcSmartParse === 'function') { try { r = await window.ifcSmartParse(text, ctx); } catch (err) { console.warn('ifcSmartParse', err); r = null; } }
  const custom = !!(r && Array.isArray(r.groups)); if (!custom) r = smartParse(text, ctx); R3.ss.busy = false;
  if (!r.groups.length) { R3.ss.last = {...r, n:0, none:true, custom}; renderFind(); return; }
  const out = [];
  for (const L of vs) for (const [id, e] of L.idx) { if (!L.meshes.get(id)?.visible) continue; const get = f => fieldVal(e, f);
    if (r.groups.every(g => g.some(c => smartTest(get, c, c2 => test(e, c2))))) out.push(keyOf(L, id)); }
  R3.ss.last = {...r, n:out.length, custom}; findRes = out; if (out.length) r3HistAdd(text); setSel(out); if (out.length) fitSel();
  toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' found'); renderFind();
}

/* search history and saved quick queries: chips under the smart search box (recent: last 8 that found something; ★ saved: kept) */
const r3Hist = () => r3Get('sshist', []), r3Pins = () => r3Get('sspin', []);
function r3HistAdd(text) { if (!text) return; r3Put('sshist', [text, ...r3Hist().filter(t => t.toLowerCase() !== text.toLowerCase())].slice(0, 8)); }
function r3ChipsHtml() {
  const pins = r3Pins(), hist = r3Hist().filter(t => !pins.some(p => p.toLowerCase() === t.toLowerCase()));
  if (!pins.length && !hist.length) return '';
  const chip = (t, pinned) => '<span class="sschip' + (pinned ? ' pin' : '') + '"><button class="ic sst" data-ssrun="' + esc(t) + '" title="Search again: ' + esc(t) + '">' + (pinned ? '★ ' : '') + esc(t.length > 40 ? t.slice(0, 38) + '…' : t) + '</button>' +
    '<button class="ic ssx" data-sspin="' + esc(t) + '" title="' + (pinned ? 'Remove from saved searches' : 'Save as a quick search') + '" aria-label="' + (pinned ? 'Unsave' : 'Save') + '">' + (pinned ? '✕' : '☆') + '</button>' + (pinned ? '' : '<button class="ic ssx" data-ssdel="' + esc(t) + '" title="Remove from history" aria-label="Remove">✕</button>') + '</span>';
  return '<div class="sshist">' + pins.map(t => chip(t, true)).join('') + hist.map(t => chip(t, false)).join('') + '</div>';
}

const R3FINDOPS = new Set(['=', '≠', 'contains', 'not contains', 'starts with', '>', '<', '≥', '≤', 'exists', 'missing']);

const r3SmartAsConds = r => r && r.groups.length && r.groups.every(g => g.length === 1 && R3FINDOPS.has(g[0].op));

function r3ChipsRefresh() { const o = $('p-find')?.querySelector('.sshist'), h = r3ChipsHtml(); if (o) { if (h) o.outerHTML = h; else o.remove(); } else if (h) $('r3sq')?.closest('.row')?.insertAdjacentHTML('afterend', h); }

function wire_search_smart_2() {
  $('p-find').addEventListener('keydown', e => { if (e.target.id === 'r3sq' && e.key === 'Enter') { e.preventDefault(); r3SmartRun(e.target.value).then(() => { const q = $('r3sq'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }); } });
  $('p-find').addEventListener('click', e => {
    if (e.target.id === 'r3sgo') r3SmartRun($('r3sq').value);
    else if (e.target.closest?.('[data-ssrun]')) { const t = e.target.closest('[data-ssrun]').dataset.ssrun; if ($('r3sq')) $('r3sq').value = t; r3SmartRun(t); }
    else if (e.target.closest?.('[data-sspin]')) { const t = e.target.closest('[data-sspin]').dataset.sspin, pins = r3Pins(), on = pins.some(p => p.toLowerCase() === t.toLowerCase());
      r3Put('sspin', on ? pins.filter(p => p.toLowerCase() !== t.toLowerCase()) : [...pins, t].slice(-12)); if (on) r3HistAdd(t); r3ChipsRefresh(); toast(on ? 'Removed from saved searches' : 'Saved: it stays under the search box'); }
    else if (e.target.closest?.('[data-ssdel]')) { const t = e.target.closest('[data-ssdel]').dataset.ssdel; r3Put('sshist', r3Hist().filter(x => x !== t)); r3ChipsRefresh(); }
    else if (e.target.id === 'r3sconds' && r3SmartAsConds(R3.ss.last)) { find.conds = R3.ss.last.groups.map(g => ({f:g[0].f, op:g[0].op, v:g[0].v ?? ''})); find.match = 'all'; store.set('find', find); renderFind(); toast('Copied into the conditions'); }
  });
}
