'use strict';
/* model/ifc-settings.js: IFC settings and clearer property display (Revit psets, value text) */

/* ---------- IDS 1.0 (buildingSMART Information Delivery Specification) ---------- */
const r3Kids = (el, name) => el ? [...el.childNodes].filter(n => n.nodeType === 1 && (n.localName || n.nodeName.replace(/^.*:/, '')) === name) : [];

const r3Kid = (el, name) => r3Kids(el, name)[0] || null;

const r3Text = el => el ? String(el.textContent || '').trim() : '';

const R3RVT_TYPES = ['Text', 'Label', 'Identifier', 'Integer', 'Real', 'Boolean', 'Logical', 'Length', 'PositiveLength', 'Area', 'Volume', 'Count', 'PlaneAngle', 'Ratio', 'NormalisedRatio', 'PositiveRatio', 'Currency', 'Power', 'Pressure', 'ThermalTransmittance', 'ThermodynamicTemperature', 'VolumetricFlowRate', 'Force', 'Frequency', 'ElectricalCurrent', 'ElectricalVoltage', 'Illuminance', 'LuminousFlux', 'ClassificationReference'];

function revitPsetTxt(maps) { // [{revit, pset, prop, type, cls:'IfcWall,IfcDoor', level:'I'|'T'}] → Revit IFC exporter user-defined property set file
  const groups = new Map(); for (const m of maps) { if (!m.pset || !m.prop) continue; const k = m.pset + '\t' + (m.level === 'T' ? 'T' : 'I'); (groups.get(k) || groups.set(k, []).get(k)).push(m); }
  let s = '# User Defined PropertySet Definition File\n# Made by the IFC Library. In Revit: IFC export > Modify setup > Property Sets > Export user defined property sets, and pick this file.\n#\n# Format:\n#   PropertySet:\t<Pset name>\tI[nstance]/T[ype]\t<IFC classes, comma separated>\n#\t<Property name in IFC>\t<Data type>\t<Revit parameter name (optional)>\n#\n';
  for (const [k, ms] of groups) { const [pset, lvl] = k.split('\t'), cls = [...new Set(ms.flatMap(m => String(m.cls || 'IfcElement').split(/[,\s]+/).filter(Boolean)))].join(','); s += 'PropertySet:\t' + pset + '\t' + lvl + '\t' + (cls || 'IfcElement') + '\n'; for (const m of ms) s += '\t' + m.prop + '\t' + (R3RVT_TYPES.includes(m.type) ? m.type : 'Text') + (m.revit && m.revit !== m.prop ? '\t' + m.revit : '') + '\n'; s += '\n'; }
  return s;
}

const r3IfsCur = () => r3DbDoc('ifcsettings') || r3Get('ifs.' + r3Proj(), null) || {fav:[], cols:[], useCols:false, maps:[]};

let r3IfsT = 0;

function r3IfsSave(c, now) { c = {...c, updatedAt:nowISO()}; R3.db.ifcsettings.set(r3Proj(), c); r3Put('ifs.' + r3Proj(), c); clearTimeout(r3IfsT); r3IfsT = setTimeout(() => r3DbSave('ifcsettings', 'ifs', c), now ? 0 : 700); }

function r3ValText(q, U) { // a property or quantity → [text, unit kind]
  const nv = q.NominalValue, lab = String(nv?.label || nv?.constructor?.name || '').toUpperCase();
  const one = (v, kind) => { const n = +v; if (v === '' || v == null || !isFinite(n)) return [String(v ?? ''), '']; return kind === 'len' ? [r3L(n * U.LENGTHUNIT), kind] : kind === 'area' ? [r3A(n * U.AREAUNIT), kind] : kind === 'vol' ? [r3V(n * U.VOLUMEUNIT), kind] : kind === 'wt' ? [r3W(n * U.MASSUNIT), kind] : [String(+n.toFixed(6)), '']; };
  if (q.LengthValue != null) return one(val(q.LengthValue), 'len'); if (q.AreaValue != null) return one(val(q.AreaValue), 'area'); if (q.VolumeValue != null) return one(val(q.VolumeValue), 'vol'); if (q.WeightValue != null) return one(val(q.WeightValue), 'wt'); if (q.CountValue != null) return one(val(q.CountValue), '');
  if (nv) { const v = val(nv); if (/BOOLEAN|LOGICAL/.test(lab) || typeof v === 'boolean') { const b = r3Bool(v); if (b != null) return [b ? 'Yes' : 'No', '']; }
    if (/POSITIVELENGTH|LENGTHMEASURE|NONNEGATIVELENGTH/.test(lab)) return one(v, 'len'); if (/AREAMEASURE/.test(lab)) return one(v, 'area'); if (/VOLUMEMEASURE/.test(lab)) return one(v, 'vol'); if (/MASSMEASURE/.test(lab)) return one(v, 'wt'); }
  const t = propText(q); return [typeof t === 'number' ? String(+t.toFixed(6)) : String(t ?? ''), ''];
}

function r3PsetRows(s, src, U, out, pre = '') {
  const ps = val(s.Name) || 'Properties', isQ = !!s.Quantities;
  const walk = (items, p) => { for (const q of [].concat(items || [])) { if (!q || typeof q !== 'object') continue; const n = p + val(q.Name), kids = q.HasProperties || q.HasQuantities; if (kids) { walk(kids, n + ' › '); continue; }
    const [v] = r3ValText(q, U); out.push({pset:ps, g:isQ ? 'Quantities' : ps, label:r3Friendly(n.replace(/ › /g, ' ')), raw:n, f:ps + '.' + n, v, src}); } };
  walk(s.HasProperties || s.Quantities, pre);
}

const r3GroupRank = g => g === 'Pinned' ? 0 : g === 'Element' ? 1 : g === 'Custom' ? 1.5 : g === 'Identity' ? 2 : /^(Pset_|Qto_|COBie)/.test(g) ? 4 : g === 'Quantities' ? 5 : g === 'Material' ? 6 : g === 'Classification' ? 7 : 3;

/* the grouped rows of one item (Clear view, and the two-item comparison in properties.js) */
async function r3RowsOf(L, id) {
  const line = lineOf(L, id), e = buildIndex(L).get(id) || {props:{}}, U = r3UnitSet(L), rows = [], key = keyOf(L, id), cfg = r3IfsCur(), fav = new Set(cfg.fav || []);
  const A = (g, label, v, f) => { if (v !== '' && v != null) rows.push({g, label, v:String(v), f:f || null, src:'inst'}); };
  A('Element', 'Name', val(line.Name), 'Name'); A('Element', 'Category', r3Friendly(prettyClass(e.Class || ifcClass(L, id)).replace(/^Ifc/, '')), 'Class'); A('Element', 'Type', e.Type, 'Type'); const loc = locRows(L, id); if (!loc.some(r => r[0] === 'Level')) A('Element', 'Level', e.Storey, 'Storey'); for (const [k, v, f] of loc) A('Element', k, v, f);
  rows.push(...cpRows(L, id));
  A('Element', 'Material', e.Material, 'Material'); A('Element', 'Model', labelOf(L) + (L.role === 'base' ? ' (removed in V' + compare?.head.n + ')' : ''), L.role === 'view' ? 'Model' : null);
  if (compare && L === compare.head) A('Element', 'Compare', compare.add.has(key) ? 'Added in V' + L.n : compare.mod.has(key) ? 'Changed since V' + compare.base.n : 'Unchanged');
  A('Identity', 'Description', val(line.Description), 'Description'); A('Identity', 'Object type', val(line.ObjectType), 'ObjectType'); A('Identity', 'Tag', val(line.Tag), 'Tag'); A('Identity', 'Predefined type', val(line.PredefinedType), 'PredefinedType');
  A('Identity', 'IFC class', prettyClass(ifcClass(L, id)), 'Class'); A('Identity', 'GlobalId', val(line.GlobalId), 'GlobalId'); A('Identity', 'Express ID', id);
  for (const [k, v] of attrRows(line, ['Name', 'GlobalId', 'Description', 'ObjectType', 'Tag', 'PredefinedType'])) A('Identity', r3Friendly(k.replace(/ /g, '')), v);
  const sets = await ifc.properties.getPropertySets(L.modelID, id, true); let types = []; try { types = await ifc.properties.getTypeProperties(L.modelID, id, true); } catch {}
  for (const s of sets) r3PsetRows(s, 'inst', U, rows);
  const have = new Set(rows.filter(r => r.f).map(r => r.f));
  for (const t of types) for (const s of (t.HasPropertySets || [])) { const tmp = []; r3PsetRows(s, 'type', U, tmp); for (const r of tmp) if (!have.has(r.f)) { rows.push(r); have.add(r.f); } }
  for (const [k, v] of matRows(L, id, e)) if (k !== 'Material') A('Material', k, v);
  const cref = [...new Set([...(L.clsRef?.get(id) || []), ...(e.typeId != null ? L.clsRef?.get(e.typeId) || [] : [])])]; cref.forEach((c, i) => A('Classification', i ? '' : 'Reference', c));
  for (const f of fav) { const v = f === 'Class' ? prettyClass(fieldVal(e, f)) : fieldVal(e, f); if (v !== '' && v != null) rows.push({g:'Pinned', label:r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f), v:String(r3Bool(v) != null && typeof v !== 'number' ? (r3Bool(v) ? 'Yes' : 'No') : v), f, src:'inst', pset:f.includes('.') ? f.slice(0, f.indexOf('.')) : ''}); }
  return {line, e, rows, fav};
}

async function r3ClearProps(L, id) {
  const {line, e, rows, fav} = await r3RowsOf(L, id);
  const groups = new Map(); let hiddenN = 0;
  for (const r of rows) { const blank = r.v === '' || r.v === 'null' || r.v === 'undefined'; if (blank && !R3.pv.empty) { hiddenN++; continue; } const g = groups.get(r.g) || groups.set(r.g, []).get(r.g);
    if (r.g !== 'Pinned' && g.some(x => x.label.toLowerCase() === r.label.toLowerCase() && x.v === r.v)) { hiddenN++; continue; } g.push(r); }
  // the same value under the same name in two property sets shows once (Revit often writes it twice)
  const seen = new Map(); for (const [g, rs] of groups) if (g !== 'Pinned' && g !== 'Element' && g !== 'Identity') for (let i = rs.length - 1; i >= 0; i--) { const k2 = rs[i].label.toLowerCase() + '\u0000' + rs[i].v; if (seen.has(k2)) { rs.splice(i, 1); hiddenN++; } else seen.set(k2, g); }
  const row = r => '<tr><td title="' + esc(r.f || r.label) + '">' + esc(r.label) + (r.src === 'type' ? ' <span class="r3tag" title="Value comes from the element’s type">type</span>' : '') + '</td><td>' + esc(r.v) +
    '<span class="r3pa">' + (r.f ? '<button class="ic r3pin' + (fav.has(r.f) ? ' on' : '') + '" data-r3pin="' + esc(r.f) + '" title="' + (fav.has(r.f) ? 'Unpin' : 'Pin to the top for this project') + '">' + (fav.has(r.f) ? '★' : '☆') + '</button>' : '') + (r.cp ? '<button class="ic" data-cprm="' + esc(r.cp) + '" title="Remove this property from the item">✕</button>' : '') + '<button class="ic" data-r3cp="' + esc(r.v) + '" title="Copy value">⧉</button>' + (r.f && r.v !== '' ? '<button class="sim" data-f="' + esc(r.f) + '" data-v="' + esc(fieldVal(e, r.f) ?? r.v) + '" title="Find items with the same value">≈</button>' : '') + '</span></td></tr>';
  let h = '<h3>' + esc(val(line.Name) || ifcClass(L, id)) + '</h3>' + selBtns();
  for (const [g, rs] of [...groups].sort((a, b) => r3GroupRank(a[0]) - r3GroupRank(b[0]) || a[0].localeCompare(b[0]))) { if (!rs.length) continue; const title = g === 'Pinned' ? '★ Pinned' : g === 'Custom' ? 'Custom (added in the app)' : r3PsetTitle(g);
    h += '<h3 title="' + esc(g) + '">' + esc(title) + '</h3><table class="kv r3kv">' + rs.map(row).join('') + '</table>'; }
  if (typeof relHtml === 'function') h += relHtml(L, id);
  h += '<p class="mute" style="margin-top:8px">' + (hiddenN ? hiddenN + ' empty or repeated value' + (hiddenN === 1 ? '' : 's') + ' hidden · ' : '') + '<a href="#" data-r3pe>' + (R3.pv.empty ? 'Hide empty values' : 'Show empty values') + '</a> · <a href="#" data-r3pm="ifc">Original IFC view</a></p>';
  return h;
}

function wire_model_ifc_settings() {
  $('p-props').addEventListener('click', e => {
    const t = e.target.closest('[data-r3pin],[data-r3cp],[data-r3pe],[data-r3pm]'); if (!t) return; e.preventDefault(); e.stopPropagation();
    if (t.dataset.r3pin) { const c = r3IfsCur(), s = new Set(c.fav || []), f = t.dataset.r3pin; if (s.has(f)) s.delete(f); else s.add(f); r3IfsSave({...c, fav:[...s]}); renderProps(); r3Rerender('ifcset'); }
    else if (t.dataset.r3cp != null) navigator.clipboard?.writeText(t.dataset.r3cp).then(() => toast('Copied'), () => toast('Copy did not work here'));
    else if (t.dataset.r3pe != null) { R3.pv.empty = !R3.pv.empty; renderProps(); }
    else if (t.dataset.r3pm) { R3.pv.mode = 'ifc'; r3Put('propmode', 'ifc'); const s = $('r3pmode'); if (s) s.value = 'ifc'; renderProps(); }
  }, true);
}

function r3GuessType(f) { let n = 0, b = 0, s = 0; for (const L of r3VL()) { if (!L.idx) continue; for (const e of L.idx.values()) { const v = fieldVal(e, f); if (v === '' || v == null) continue; if (typeof v === 'number' || (!isNaN(+v) && String(v).trim() !== '')) n++; else if (r3Bool(v) != null) b++; else s++; if (n + b + s > 40) break; } }
  return b > n && b > s ? 'Boolean' : n > s ? (/(length|width|height|depth|thickness|elevation|offset|perimeter|diameter|radius)$/i.test(f) ? 'Length' : /area$/i.test(f) ? 'Area' : /volume$/i.test(f) ? 'Volume' : /count|number$/i.test(f) ? 'Integer' : 'Real') : 'Text'; }

/* presets: named IFC settings shared by every project (db collection ifcpresets, one doc each) */
let IFP = new Map();
const ifpId = n => 'p-' + String(n).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const ifpList = () => [...IFP.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
async function ifpSave(name, c) {
  const d = {name, fav:c.fav || [], cols:c.cols || [], useCols:!!c.useCols, maps:c.maps || [], from:projOf(), updatedAt:nowISO()}, id = ifpId(name);
  IFP.set(id, d); if (!db) return toast('Presets need the library'); try { await db.doc('ifcpresets/' + id).set(d); toast('Preset “' + name + '” saved'); } catch (err) { toast('Could not save the preset: ' + err.message); }
}

/* a Pset_ name that buildingSMART does not define: [{name, where, hint}] */
function ifpPsetWarn(c) {
  const out = [], seen = new Set(), low = new Map([...PSET_STD].map(n => [n.toLowerCase(), n]));
  const chk = (ps, where) => { if (!/^pset_/i.test(ps) || PSET_STD.has(ps) || seen.has(ps)) return; seen.add(ps); out.push({name:ps, where, hint:low.get(ps.toLowerCase()) || ''}); };
  for (const f of [...(c.cols || []), ...(c.fav || [])]) if (f.includes('.')) chk(f.slice(0, f.indexOf('.')), (c.cols || []).includes(f) ? 'CSV column' : 'pinned');
  for (const m of c.maps || []) if (m.pset) chk(m.pset, 'mapping');
  return out;
}

function ifcsetHtml() {
  const c = r3IfsCur(), fav = new Set(c.fav || []), cols = c.cols || [], q = R3.ifs.q.toLowerCase(), vs = r3VL(); vs.forEach(L => { if (!L.idx) buildIndex(L); });
  const all = fieldList(), list = all.filter(f => !q || f.toLowerCase().includes(q) || r3Friendly(f).toLowerCase().includes(q));
  let h = '<h3>IFC settings · ' + esc(projOf()) + '</h3><p class="mute" style="margin:0 0 6px">Choose the parameters this project cares about. Pinned ones show first in Properties; ticked ones become the CSV columns. The mapping below says which Revit parameter goes to which IFC property, ready for the exporter.</p>';
  const pres = ifpList(), warn = ifpPsetWarn(c);
  h += '<h3>Presets (all projects)</h3><div class="r3row"><select id="r3ifpre" aria-label="Preset" style="flex:1 1 140px">' + (pres.length ? pres.map(p => '<option value="' + esc(ifpId(p.name)) + '">' + esc(p.name) + ' (' + ((p.cols || []).length) + ' columns, ' + ((p.maps || []).length) + ' mappings)</option>').join('') : '<option value="">No presets yet</option>') + '</select>' +
    '<button data-r3if="papply"' + (pres.length ? '' : ' disabled') + ' title="Replace this project’s pinned parameters, columns and mapping with the preset">Use in this project</button><button data-r3if="pdel"' + (pres.length ? '' : ' disabled') + '>Delete</button></div>' +
    '<div class="r3row"><input id="r3ifpn" placeholder="Preset name" aria-label="Preset name" style="flex:1 1 140px"><button data-r3if="psave">Save these settings as a preset</button></div>';
  if (warn.length) h += '<div class="r3warn" id="r3ifwarn"><b>Check these property set names</b>' + warn.map(w => '<div>' + esc(w.name) + ' (' + w.where + '): ' + (w.hint ? 'not standard; did you mean ' + esc(w.hint) + '?' : 'not a standard buildingSMART set. Only standard sets should start with Pset_; give your own sets another prefix.') + '</div>').join('') + '</div>';
  h += '<h3>Parameters</h3><div class="r3row"><input id="r3ifq" type="search" placeholder="Search ' + all.length + ' parameters" value="' + esc(R3.ifs.q) + '" style="flex:1 1 200px"></div>' + (vs.length ? '' : '<p class="mute">Open a model of this project to list its parameters.</p>') +
    '<table class="kv r3t2"><tr><th>Parameter</th><th title="Pin in Properties">★</th><th title="CSV column">CSV</th></tr>' + list.slice(0, R3.ifs.show).map(f => '<tr><td title="' + esc(f) + '">' + esc(r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f)) + (f.includes('.') ? ' <span class="mute">' + esc(r3PsetTitle(f.slice(0, f.indexOf('.')))) + '</span>' : '') + '</td><td><button class="ic r3pin' + (fav.has(f) ? ' on' : '') + '" data-r3if="fav" data-f="' + esc(f) + '">' + (fav.has(f) ? '★' : '☆') + '</button></td><td><input type="checkbox" data-r3if="col" data-f="' + esc(f) + '"' + (cols.includes(f) ? ' checked' : '') + '></td></tr>').join('') + '</table>' +
    (list.length > R3.ifs.show ? '<button data-r3if="more">Show more (' + (list.length - R3.ifs.show) + ')</button>' : '');
  h += '<h3>CSV columns (' + cols.length + ')</h3>' + (cols.length ? '<table class="kv r3t2">' + cols.map((f, i) => '<tr><td title="' + esc(f) + '">' + esc(r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f)) + '</td><td style="white-space:nowrap"><button class="ic" data-r3if="up" data-i="' + i + '"' + (i ? '' : ' disabled') + '>↑</button><button class="ic" data-r3if="down" data-i="' + i + '"' + (i < cols.length - 1 ? '' : ' disabled') + '>↓</button><button class="ic" data-r3if="uncol" data-i="' + i + '">✕</button></td></tr>').join('') + '</table>' : '<p class="mute">Tick parameters above.</p>') +
    '<label class="chk"><input type="checkbox" id="r3ifuse"' + (c.useCols ? ' checked' : '') + (cols.length ? '' : ' disabled') + '> Use these columns in Export CSV (model, version, GlobalId, name and class come first)</label>';
  const maps = c.maps || [];
  h += '<h3>Revit → IFC property sets</h3><table class="kv r3t2"><tr><th>Revit parameter</th><th>Property set</th><th>IFC property</th><th>Type</th><th>IFC classes</th><th>On</th><th></th></tr>' + maps.map((m, i) => '<tr data-mi="' + i + '"><td><input data-m="revit" value="' + esc(m.revit || '') + '"></td><td><input data-m="pset" value="' + esc(m.pset || '') + '" placeholder="e.g. ACME_Common"></td><td><input data-m="prop" value="' + esc(m.prop || '') + '"></td><td><select data-m="type">' + R3RVT_TYPES.map(t => '<option' + ((m.type || 'Text') === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></td><td><input data-m="cls" value="' + esc(m.cls || '') + '" placeholder="IfcWall,IfcDoor (blank = all)"></td><td><select data-m="level"><option value="I"' + (m.level !== 'T' ? ' selected' : '') + '>Instance</option><option value="T"' + (m.level === 'T' ? ' selected' : '') + '>Type</option></select></td><td><button class="ic" data-r3if="mrm" data-i="' + i + '">✕</button></td></tr>').join('') + '</table>' +
    '<div class="r3row"><button data-r3if="madd">＋ Mapping</button><button data-r3if="mfill"' + ([...fav, ...cols].some(f => f.includes('.')) ? '' : ' disabled') + ' title="Adds a row for each pinned or ticked property-set parameter not mapped yet (Name, Class and other attributes are not mapped)">Add rows from chosen parameters</button></div>' +
    '<div class="r3row"><button data-r3if="json" class="on">Download settings (JSON)</button><button data-r3if="txt"' + (maps.length ? '' : ' disabled') + '>Download Revit property set file (.txt)</button><label class="ic" style="cursor:pointer">Load settings<input id="r3ifload" type="file" accept=".json" hidden></label></div>' +
    '<p class="mute">The .txt file is the “user defined property sets” file that Revit’s IFC exporter reads. The JSON keeps everything for the export plug-in later.</p>';
  return h;
}

function r3IfsJson() { const c = r3IfsCur(), fav = new Set(c.fav || []), cols = c.cols || [], fs = [...new Set([...fav, ...cols])];
  return {format:'ifc-library-export-settings', version:1, project:projOf(), createdAt:nowISO(),
    parameters:fs.map(f => ({field:f, propertySet:f.includes('.') ? f.slice(0, f.indexOf('.')) : null, name:f.includes('.') ? f.slice(f.indexOf('.') + 1) : f, label:r3Friendly(f.includes('.') ? f.slice(f.indexOf('.') + 1) : f), favourite:fav.has(f), csvColumn:cols.includes(f)})),
    csvColumns:cols, useCsvColumns:!!c.useCols,
    psetMapping:(c.maps || []).filter(m => m.pset && m.prop).map(m => ({revitParameter:m.revit || m.prop, propertySet:m.pset, property:m.prop, dataType:m.type || 'Text', ifcClasses:String(m.cls || '').split(/[,\s]+/).filter(Boolean), level:m.level === 'T' ? 'type' : 'instance'}))}; }

function wire_model_ifc_settings_2() {
  $('p-more').addEventListener('change', async e => {
    const t = e.target, c = r3IfsCur();
    if (t.dataset.r3if === 'col') { const cols = [...(c.cols || [])], f = t.dataset.f; if (t.checked && !cols.includes(f)) cols.push(f); else if (!t.checked && cols.includes(f)) cols.splice(cols.indexOf(f), 1); r3IfsSave({...c, cols}); r3Rerender('ifcset'); }
    else if (t.id === 'r3ifuse') r3IfsSave({...c, useCols:t.checked});
    else if (t.closest('[data-mi]') && t.dataset.m) { const maps = (c.maps || []).map(m => ({...m})), m = maps[+t.closest('[data-mi]').dataset.mi]; if (m) { m[t.dataset.m] = t.value.trim(); r3IfsSave({...c, maps}); if (t.dataset.m === 'pset') r3Rerender('ifcset'); } }
    else if (t.id === 'r3ifload' && t.files?.[0]) { try { const j = JSON.parse(await t.files[0].text()); if (j.format !== 'ifc-library-export-settings') throw new Error('not an IFC Library settings file');
        r3IfsSave({fav:(j.parameters || []).filter(p => p.favourite).map(p => p.field), cols:j.csvColumns || [], useCols:!!j.useCsvColumns, maps:(j.psetMapping || []).map(m => ({revit:m.revitParameter, pset:m.propertySet, prop:m.property, type:m.dataType, cls:(m.ifcClasses || []).join(','), level:m.level === 'type' ? 'T' : 'I'}))}, true);
        toast('Settings loaded into ' + projOf()); r3Rerender('ifcset'); renderProps(); } catch (err) { toast('Could not load: ' + err.message); } t.value = ''; }
  });
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('[data-r3if]'); if (!t || t.type === 'checkbox') return; const a = t.dataset.r3if, c = r3IfsCur();
    if (a === 'fav') { const s = new Set(c.fav || []), f = t.dataset.f; if (s.has(f)) s.delete(f); else s.add(f); r3IfsSave({...c, fav:[...s]}); renderProps(); }
    else if (a === 'more') R3.ifs.show += 200;
    else if (a === 'up' || a === 'down' || a === 'uncol') { const cols = [...(c.cols || [])], i = +t.dataset.i; if (a === 'uncol') cols.splice(i, 1); else { const j = a === 'up' ? i - 1 : i + 1; [cols[i], cols[j]] = [cols[j], cols[i]]; } r3IfsSave({...c, cols}); }
    else if (a === 'psave') { const n = ($('r3ifpn')?.value || '').trim(); if (!n) return toast('Give the preset a name'); ifpSave(n, c).then(() => r3Rerender('ifcset')); return; }
    else if (a === 'papply') { const p = IFP.get($('r3ifpre')?.value); if (!p) return; r3IfsSave({...c, fav:[...(p.fav || [])], cols:[...(p.cols || [])], useCols:!!p.useCols, maps:(p.maps || []).map(m => ({...m}))}, true); toast('Preset “' + p.name + '” now used in ' + projOf()); renderProps(); }
    else if (a === 'pdel') { const id = $('r3ifpre')?.value, p = IFP.get(id); if (!p) return; IFP.delete(id); if (db) db.doc('ifcpresets/' + id).delete().catch(err => toast('Could not delete: ' + err.message)); toast('Preset “' + p.name + '” deleted'); }
    else if (a === 'madd') r3IfsSave({...c, maps:[...(c.maps || []), {revit:'', pset:'', prop:'', type:'Text', cls:'', level:'I'}]});
    else if (a === 'mrm') { const maps = [...(c.maps || [])]; maps.splice(+t.dataset.i, 1); r3IfsSave({...c, maps}); }
    else if (a === 'mfill') { const have = new Set((c.maps || []).map(m => m.revit + '|' + m.prop)), add = [];
      for (const f of [...new Set([...(c.fav || []), ...(c.cols || [])])]) { if (!f.includes('.')) continue; const ps = f.slice(0, f.indexOf('.')), pr = f.slice(f.indexOf('.') + 1); if (have.has(pr + '|' + pr)) continue; add.push({revit:pr, pset:/^(Pset_|Qto_)/.test(ps) ? ps : projOf().replace(/[^A-Za-z0-9]+/g, '').slice(0, 12) + '_' + ps.replace(/[^A-Za-z0-9]+/g, ''), prop:pr, type:r3GuessType(f), cls:'', level:'I'}); }
      r3IfsSave({...c, maps:[...(c.maps || []), ...add]}); toast(add.length ? add.length + ' mapping row' + (add.length === 1 ? '' : 's') + ' added; check the names' : 'Nothing new to add: every pinned or ticked property-set parameter is mapped already'); }
    else if (a === 'json') { saveFile(fnSafe(projOf() + '_ifc-settings') + '.json', new Blob([JSON.stringify(r3IfsJson(), null, 2)], {type:'application/json'}), 'application/json').then(ok => ok && toast('Settings saved')); return; }
    else if (a === 'txt') { saveFile(fnSafe(projOf() + '_ifc-property-sets') + '.txt', new Blob([revitPsetTxt(c.maps || [])], {type:'text/plain'}), 'text/plain').then(ok => ok && toast('Revit file saved')); return; }
    r3Rerender('ifcset');
  });
}
