'use strict';
/* analyse/ids.js: model check against IDS rules: parse, run, colour, CSV */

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

/* IDS writes measure values in SI units (m, m², m³, kg); the model may use mm and so on. Factor from model units to SI for a facet's dataType. */
function idsSiK(f, acc) {
  const dt = String(f.dataType || '').toUpperCase(), U = acc.U; if (!U || !/MEASURE$/.test(dt)) return 1;
  if (/^IFC(POSITIVE|NONNEGATIVE)?LENGTHMEASURE$/.test(dt)) return U.LENGTHUNIT; if (dt === 'IFCAREAMEASURE') return U.AREAUNIT; if (dt === 'IFCVOLUMEMEASURE') return U.VOLUMEUNIT; if (dt === 'IFCMASSMEASURE') return U.MASSUNIT;
  return 1;
}

function idsFacetHits(f, acc) { // [matched?, reason when it fails]
  switch (f.kind) {
    case 'entity': { if (!idsNameOk(f.name, acc.cls)) return [false, 'class is ' + acc.cls]; if (f.ptype) { const p = acc.attr('PredefinedType'); if (!idsNameOk(f.ptype, p)) return [false, 'predefined type is ' + (p || 'empty')]; } return [true]; }
    case 'attribute': { const names = f.name?.simple != null ? [f.name.simple] : acc.attrNames().filter(n => idsValueOk(f.name, n)); const vals = names.map(n => acc.attr(n)).filter(v => v !== '' && v != null);
      if (!vals.length) return [false, (f.name ? idsShow(f.name).replace(/“|”/g, '') : 'attribute') + ' is empty']; if (f.value && !vals.some(v => idsValueOk(f.value, v))) return [false, idsShow(f.name).replace(/“|”/g, '') + ' is “' + vals[0] + '”, needs ' + idsShow(f.value)]; return [true]; }
    case 'property': { const hits = []; for (const k in acc.props) { const i = k.indexOf('.'), ps = k.slice(0, i), pn = k.slice(i + 1); if ((!f.pset || idsValueOk(f.pset, ps)) && (!f.name || idsValueOk(f.name, pn))) hits.push([k, acc.props[k]]); }
      const lbl = (f.pset ? idsShow(f.pset).replace(/“|”/g, '') + '.' : '') + (f.name ? idsShow(f.name).replace(/“|”/g, '') : 'property');
      const k = idsSiK(f, acc), filled = hits.filter(h => h[1] !== '' && h[1] != null).map(h => k !== 1 && num(h[1]) != null ? [h[0], +(num(h[1]) * k).toPrecision(12)] : h); if (!filled.length) return [false, lbl + ' is missing'];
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

function wire_analyse_ids() {
  /* ---------- version timeline: step through a model's versions; each step compares with the one before ---------- */
  R3.tl = {model:null, cmp:true, play:null, counts:r3Get('tlcounts', {})};
}

function wire_analyse_ids_2() {
  /* ---------- sketch markups on the 3D view: pen, arrow, cloud, text; saved with viewpoints, exported as PNG ---------- */
  R3.sk = {tool:'off', color:'#e11d48', width:3, strokes:[], cam:null, text:'', cur:null, hiddenByMove:false, fromView:null};
}

function wire_analyse_ids_3() {
  $('p-more').addEventListener('input', e => { const t = e.target; if (t.id === 'r3sktext') R3.sk.text = t.value; else if (t.id === 'r3skc') R3.sk.color = t.value; else if (t.id === 'r3skw') R3.sk.width = +t.value; });
  /* ---------- model location check: survey points, levels and extents against the first model; a warning only, never an automatic move ---------- */
  R3.loc = {byModel:new Map(), t:0};
}

function wire_analyse_ids_4() {
  /* ---------- smart search: type a sentence, matching items are selected; window.ifcSmartParse can replace the parser (e.g. an AI) ---------- */
  R3.ss = {text:r3Get('sstext', ''), last:null, busy:false};
}

function wire_analyse_ids_5() {
  /* ---------- model check (IDS): load an .ids file or write quick rules; pass/fail per element ---------- */
  R3.ids = {res:null, scope:'vis'};
  R3.db = {checks:new Map(), rates:new Map(), ifcsettings:new Map(), schedules:new Map(), clashtests:new Map(), health:new Map()};
}

const r3DbDoc = col => R3.db[col].get(r3Proj()) || null;

async function r3DbSave(col, local, c) { c = {...c, updatedAt:nowISO()}; r3Put(local + '.' + r3Proj(), c); R3.db[col].set(r3Proj(), c); if (!db) return c; try { await db.doc(col + '/' + r3Proj()).set({...c, project:projOf()}); } catch (err) { toast('Saved on this device only (' + err.message + ')'); } return c; }

const r3IdsCur = () => r3DbDoc('checks') || r3Get('ids.' + r3Proj(), null) || {title:'', quick:[], specs:[], file:null};

function r3QuickToSpecs(quick) {
  return quick.filter(q => q.kind === 'name' ? q.regex : q.prop).map(q => {
    const app = [{kind:'entity', name:q.cls ? {simple:String(q.cls).toUpperCase()} : {pattern:['IFC.*']}}];
    const req = q.kind === 'name' ? [{kind:'attribute', card:'required', name:{simple:'Name'}, value:{pattern:[q.regex]}}]
      : [{kind:'property', card:q.card || 'required', pset:q.pset ? {simple:q.pset} : null, name:{simple:q.prop}, value:q.value !== '' && q.value != null ? {simple:q.value} : null}];
    const verb = {prohibited:' must not have ', optional:' may have '}[q.card] || ' has ';
    const name = q.kind === 'name' ? (q.cls ? r3Friendly(q.cls.replace(/^ifc/i, '')) + ' names' : 'Names') + ' match ' + q.regex : (q.cls ? r3Friendly(q.cls.replace(/^ifc/i, '')) : 'Every element') + verb + (q.pset ? q.pset + '.' : '') + q.prop + (q.value ? (q.card === 'optional' ? ', if so = ' : ' = ') + q.value : '');
    return {name, desc:'', ifcVersion:'', occurs:'', app, req, quick:true};
  });
}

const r3IdsSpecs = () => { const c = r3IdsCur(); return [...(c.specs || []), ...r3QuickToSpecs(c.quick || [])]; };

const r3IdsSave = c => r3DbSave('checks', 'ids', c);

function r3IdsAcc(L, id, e) {
  const line = lineOf(L, id); let cls = ''; try { cls = String(ifc.GetNameFromTypeCode(ifc.GetLineType(L.modelID, id))).toUpperCase(); } catch {}
  return {cls, U:r3UnitSet(L), attr:n => { const v = val(line[n]); return v === '' ? null : v; }, attrNames:() => Object.keys(line).filter(k => k !== 'expressID' && k !== 'type'), props:e.props, material:e.Material, classes:[...(L.clsRef?.get(id) || []), ...(e.typeId != null ? L.clsRef?.get(e.typeId) || [] : [])]};
}

function r3IdsRun() {
  const specs = r3IdsSpecs(); if (!specs.length) return toast('Add a rule or load an IDS file first');
  const vs = r3VL().filter(L => L.visible); vs.forEach(buildIndex); const selOnly = R3.ids.scope === 'sel' ? new Set(sel) : null;
  const res = specs.map(s => ({name:s.name, desc:s.desc, app:0, pass:[], fail:[], why:new Map(), skipped:new Set()}));
  let n = 0;
  items: for (const L of vs) for (const [id, e] of L.idx) { const k = keyOf(L, id); if (selOnly ? !selOnly.has(k) : !L.meshes.get(id)?.visible) continue; if (++n > 200000) { n--; break items; }
    const acc = r3IdsAcc(L, id, e);
    specs.forEach((s, i) => { if (!idsApplies(s, acc)) return; const r = res[i], c = idsCheck(s, acc); r.app++; c.skipped.forEach(x => r.skipped.add(x)); if (c.ok) r.pass.push(k); else { r.fail.push(k); r.why.set(k, c.reasons.join('; ')); } }); }
  /* the specification's own cardinality: required = at least one such element must exist, prohibited = none may exist */
  specs.forEach((s, i) => { const r = res[i];
    if (s.occurs === 'required' && !r.app) r.specFail = 'No matching elements found; this rule needs at least one';
    else if (s.occurs === 'prohibited' && r.app) { r.specFail = 'These elements must not exist'; for (const k of r.pass) r.why.set(k, r.specFail); r.fail.push(...r.pass); r.pass = []; } });
  R3.ids.res = {at:Date.now(), rows:res, n}; r3Rerender('ids');
  toast(res.reduce((a, r) => a + r.fail.length, 0) + ' failing item(s)' + (res.some(r => r.specFail && !r.app) ? ', ' + res.filter(r => r.specFail && !r.app).length + ' rule(s) found nothing to check' : '') + ' across ' + res.length + ' rule(s)');
}

function r3IdsColour(i) {
  const R = R3.ids.res; if (!R) return; r3Over.clear(); r3OverWhy = 'ids';
  for (const r of i == null ? R.rows : [R.rows[i]]) { for (const k of r.pass) if (!r3Over.has(k)) r3Over.set(k, matPass); for (const k of r.fail) r3Over.set(k, matFail); }
  r3Ghost = true; paint(); r3ChipUi();
}

function r3IdsCsv() {
  const R = R3.ids.res; if (!R) return; const rows = [['Rule', 'Model', 'GlobalId', 'Name', 'Class', 'Problem']];
  for (const r of R.rows) if (r.specFail && !r.app) rows.push([r.name, '', '', '', '', r.specFail]);
  for (const r of R.rows) for (const k of r.fail) { const {L, id} = parseKey(k); if (!L) continue; const e = L.idx.get(id) || {}; rows.push([r.name, L.doc.name || '', e.GlobalId || '', e.Name || '', e.Class || '', r.why.get(k) || '']); }
  const csv = '﻿' + rows.map(r => r.map(x => { const s = String(x ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  saveFile(fnSafe((r3IdsCur().title || 'model-check') + '_failures') + '_' + today() + '.csv', new Blob([csv], {type:'text/csv'}), 'text/csv').then(ok => ok && toast('CSV saved'));
}

/* ready rule sets, added to the quick rules (edit them after); kinds as in quick rules: prop (card required / prohibited / optional) or name */
const r3P = (cls, pp, card, value) => { const i = pp.lastIndexOf('.'); return {kind:'prop', cls, pset:pp.slice(0, i), prop:pp.slice(i + 1), card:card || 'required', value:value || ''}; };
const R3IDSSETS = {
  cobie:{name:'COBie basics', rules:[{kind:'name', cls:'IfcSpace', regex:'.*\\S.*'}, {kind:'name', cls:'IfcDoor', regex:'.*\\S.*'}, {kind:'name', cls:'IfcWindow', regex:'.*\\S.*'},
    r3P('IfcDoor', 'Pset_ManufacturerTypeInformation.Manufacturer'), r3P('IfcDoor', 'Pset_ManufacturerTypeInformation.ModelLabel'), r3P('IfcWindow', 'Pset_ManufacturerTypeInformation.Manufacturer'),
    r3P('IfcFlowTerminal', 'Pset_ManufacturerTypeInformation.Manufacturer'), r3P('IfcFlowTerminal', 'Pset_ManufacturerOccurrence.SerialNumber', 'optional'), r3P('IfcSpace', 'Pset_SpaceCommon.Reference')]},
  lod300:{name:'LOD 300 (design)', rules:[r3P('IfcWall', 'Pset_WallCommon.IsExternal'), r3P('IfcWall', 'Pset_WallCommon.LoadBearing'), r3P('IfcWall', 'Pset_WallCommon.FireRating'), r3P('IfcSlab', 'Pset_SlabCommon.LoadBearing'),
    r3P('IfcColumn', 'Pset_ColumnCommon.LoadBearing'), r3P('IfcBeam', 'Pset_BeamCommon.LoadBearing'), r3P('IfcDoor', 'Pset_DoorCommon.FireRating'), r3P('IfcDoor', 'Pset_DoorCommon.IsExternal'), r3P('IfcWindow', 'Pset_WindowCommon.IsExternal')]},
  eir:{name:'Sample client EIR', rules:[{kind:'name', cls:'', regex:'.*\\S.*'}, {kind:'name', cls:'IfcSpace', regex:'[0-9A-Z]{1,3}[.-]?[0-9]{2,4}.*'}, r3P('IfcWall', 'Pset_WallCommon.FireRating'), r3P('IfcDoor', 'Pset_DoorCommon.FireRating'),
    r3P('IfcDoor', 'Pset_DoorCommon.Reference'), r3P('IfcSpace', 'Pset_SpaceCommon.IsExternal', 'prohibited', 'TRUE'), r3P('IfcBuildingElementProxy', 'Pset_BuildingElementProxyCommon.Reference')]},
};

function idsHtml() {
  const c = r3IdsCur(), R = R3.ids.res, flds = fieldList().filter(f => f.includes('.'));
  let h = '<h3>Model check</h3><p class="mute" style="margin:0 0 6px">Checks that elements carry the information they should (IDS, the buildingSMART format), and that names follow your pattern. Rules are kept per project.</p>' +
    '<div class="r3row"><label class="ic" style="cursor:pointer">Load IDS file<input id="r3idsf" type="file" accept=".ids,.xml" hidden></label>' + (c.file ? '<span class="mute">' + esc(c.file) + ' · ' + (c.specs || []).length + ' rule(s)</span><button data-r3ids="dropfile" class="ic">Remove file</button>' : '') + '</div>' +
    '<h3>Quick rules</h3><datalist id="r3idsfl">' + flds.slice(0, 1500).map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>';
  (c.quick || []).forEach((q, i) => {
    h += '<div class="r3row" data-qi="' + i + '"><select data-q="kind" style="width:auto;flex:none"><option value="prop"' + (q.kind !== 'name' ? ' selected' : '') + '>Property</option><option value="name"' + (q.kind === 'name' ? ' selected' : '') + '>Name must match</option></select>' +
      (q.kind === 'name' ? '' : '<select data-q="card" style="width:auto;flex:none" title="Cardinality">' + [['required', 'must have'], ['prohibited', 'must not have'], ['optional', 'if present, must be']].map(([v, l]) => '<option value="' + v + '"' + ((q.card || 'required') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>') +
      '<input data-q="cls" placeholder="Class (blank = all), e.g. IfcDoor" value="' + esc(q.cls || '') + '" style="flex:1 1 110px">' +
      (q.kind === 'name' ? '<input data-q="regex" placeholder="Pattern, e.g. [A-Z]{2}-\\d{3}" value="' + esc(q.regex || '') + '" style="flex:2 1 140px">'
        : '<input data-q="pp" list="r3idsfl" placeholder="Pset.Property" value="' + esc((q.pset ? q.pset + '.' : '') + (q.prop || '')) + '" style="flex:2 1 160px"><input data-q="value" placeholder="= value (optional)" value="' + esc(q.value || '') + '" style="flex:1 1 80px">') +
      '<button class="ic" data-r3ids="rm" data-i="' + i + '" title="Remove">✕</button></div>';
  });
  h += '<div class="r3row"><select id="r3idsset" style="flex:0 1 170px"><option value="">Add a ready rule set…</option>' + Object.entries(R3IDSSETS).map(([k, v]) => '<option value="' + k + '">' + esc(v.name) + '</option>').join('') + '</select></div>' +
    '<div class="r3row"><button data-r3ids="add">＋ Rule</button><select id="r3idsscope" style="width:auto;flex:none"><option value="vis"' + (R3.ids.scope === 'vis' ? ' selected' : '') + '>Visible items</option><option value="sel"' + (R3.ids.scope === 'sel' ? ' selected' : '') + '>Selection</option></select><button data-r3ids="run" class="on">Run check</button><button data-r3ids="ids" title="Download the quick rules as an IDS file">Save as IDS</button></div>';
  if (R) {
    h += '<h3>Results</h3><p class="mute" style="margin:0 0 4px">' + R.n + ' item(s) checked · ' + new Date(R.at).toLocaleTimeString() + '</p><table class="kv r3t2"><tr><th>Rule</th><th>Applies</th><th>Pass</th><th>Fail</th><th></th></tr>' +
      R.rows.map((r, i) => '<tr><td title="' + esc(r.desc || '') + '">' + esc(r.name) + (r.skipped.size ? ' <span class="mute" title="Parts of this rule are not checked here">(partly: ' + esc([...r.skipped].join(', ')) + ' not checked)</span>' : '') + '</td><td>' + r.app + '</td><td class="r3good">' + r.pass.length + '</td><td class="' + (r.fail.length || r.specFail ? 'r3bad' : '') + '">' + (r.specFail && !r.app ? '✕' : r.fail.length) + '</td><td style="white-space:nowrap"><button class="ic" data-r3ids="selfail" data-i="' + i + '"' + (r.fail.length ? '' : ' disabled') + '>Select failing</button><button class="ic" data-r3ids="colour" data-i="' + i + '">Colour</button></td></tr>' +
        (r.specFail && !r.app ? '<tr><td colspan="5" class="r3bad">' + esc(r.specFail) + '</td></tr>' : r.fail.length ? '<tr><td colspan="5" class="mute">' + esc([...new Set([...r.why.values()])].slice(0, 3).join(' · ')) + '</td></tr>' : '')).join('') + '</table>' +
      '<div class="r3row"><button data-r3ids="colour">Colour all (green pass, red fail)</button><button data-r3ids="csv">Failures CSV</button></div>';
  }
  return h;
}

function wire_analyse_ids_6() {
  $('p-more').addEventListener('change', async e => { const t = e.target; if (t.id !== 'r3idsset' || !t.value) return; const set = R3IDSSETS[t.value], c = r3IdsCur(), has = new Set((c.quick || []).map(q => JSON.stringify(q)));
    const add = set.rules.map(r => ({...r})).filter(r => !has.has(JSON.stringify(r))); await r3IdsSave({...c, quick:[...(c.quick || []), ...add]}); toast(add.length + ' rule(s) added from ' + set.name + '. Edit them, run the check, or save them as an IDS file'); R3.ids.res = null; r3Rerender('ids'); });
  $('p-more').addEventListener('click', async e => {
    const t = e.target.closest('[data-r3ids]'); if (!t) return; const a = t.dataset.r3ids, c = r3IdsCur();
    if (a === 'add') { await r3IdsSave({...c, quick:[...(c.quick || []), {kind:'prop', cls:'', pset:'', prop:'', value:''}]}); r3Rerender('ids'); }
    else if (a === 'rm') { const q = [...(c.quick || [])]; q.splice(+t.dataset.i, 1); await r3IdsSave({...c, quick:q}); r3Rerender('ids'); }
    else if (a === 'dropfile') { await r3IdsSave({...c, specs:[], file:null}); R3.ids.res = null; r3Rerender('ids'); }
    else if (a === 'run') r3IdsRun();
    else if (a === 'selfail') { const r = R3.ids.res?.rows[+t.dataset.i]; if (r) { setSel(r.fail); fitSel(); } }
    else if (a === 'colour') r3IdsColour(t.dataset.i != null ? +t.dataset.i : null);
    else if (a === 'csv') r3IdsCsv();
    else if (a === 'ids') { const q = r3QuickToSpecs(c.quick || []); if (!q.length) return toast('No quick rules to save'); saveFile(fnSafe(projOf() + '_rules') + '.ids', new Blob([idsXml(projOf() + ' rules', q)], {type:'application/xml'}), 'application/xml').then(ok => ok && toast('IDS file saved')); }
  });
  /* ---------- cost: unit rates per type (or class), priced from the takeoff quantities, live total ---------- */
  R3.cost = {scope:'vis', res:null, t:0};
}
