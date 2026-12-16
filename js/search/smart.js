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
  if (cls.size) { groups.push([...new Map([...cls].flatMap(c => r3ClassConds(c, ctx.classes)).map(c => [c.op + c.v.toLowerCase(), c])).values()]); chips.push([...cls].map(c => c.replace(/^Ifc/, '')).join(' or ')); }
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

function r3SmartCtx(vs) {
  const storeys = new Set(), classes = new Set();
  for (const L of vs) { if (!L.r3blob) { let b = ''; for (const e of L.idx.values()) b += ' ' + [e.Name, e.Type, e.ObjectType, e.Tag, e.Description, e.Material].join(' ').toLowerCase(); L.r3blob = b; }
    for (const e of L.idx.values()) { if (e.Storey) storeys.add(e.Storey); if (e.Class) classes.add(e.Class); } }
  const sc = vs.length ? ifcLenScale((active?.role === 'view' ? active : vs[0]).modelID) : 1;
  return {storeys:[...storeys], fields:fieldList(), classes:[...classes], lenScale:sc, has:w => vs.some(L => L.r3blob.includes(String(w).toLowerCase()))};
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
  R3.ss.last = {...r, n:out.length, custom}; findRes = out; setSel(out); if (out.length) fitSel();
  toast(out.length + ' item' + (out.length === 1 ? '' : 's') + ' found'); renderFind();
}

const R3FINDOPS = new Set(['=', '≠', 'contains', 'not contains', 'starts with', '>', '<', '≥', '≤', 'exists', 'missing']);

const r3SmartAsConds = r => r && r.groups.length && r.groups.every(g => g.length === 1 && R3FINDOPS.has(g[0].op));

function wire_search_smart_2() {
  $('p-find').addEventListener('keydown', e => { if (e.target.id === 'r3sq' && e.key === 'Enter') { e.preventDefault(); r3SmartRun(e.target.value).then(() => { const q = $('r3sq'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }); } });
  $('p-find').addEventListener('click', e => {
    if (e.target.id === 'r3sgo') r3SmartRun($('r3sq').value);
    else if (e.target.id === 'r3sconds' && r3SmartAsConds(R3.ss.last)) { find.conds = R3.ss.last.groups.map(g => ({f:g[0].f, op:g[0].op, v:g[0].v ?? ''})); find.match = 'all'; store.set('find', find); renderFind(); toast('Copied into the conditions'); }
  });
}
