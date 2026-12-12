'use strict';
/* IFC Library, part 18-clash-takeoff.js: round 3 shared state, clashes red/green, quantity units, selection takeoff.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= round 3: smart search, model check, cost, schedule, site overlay, sharing, COBie, clearer properties,
   IFC export settings, location check, takeoff, sketches, model health, version timeline ================= */
const R3 = {};
{ const st = document.createElement('style');
  st.textContent = '.r3box{position:absolute;z-index:6;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 6px 20px #0002;font-size:12.5px;padding:8px 10px}' +
  '#r3to{left:10px;bottom:10px;max-width:min(460px,calc(100% - 20px));max-height:40%;overflow:auto}#r3to .hd{display:flex;gap:6px;align-items:center;justify-content:space-between;font-weight:600;margin-bottom:4px}#r3to .ln{padding:2px 0;border-top:1px dashed var(--line)}#r3to .ln:first-of-type{border-top:0}#r3to .tot{font-weight:600;border-top:1px solid var(--line);margin-top:3px;padding-top:3px}' +
  '#r3chip{left:50%;top:10px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:4px 6px 4px 10px}#r3chip i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:3px;vertical-align:-1px}' +
  '#r3loc{left:50%;top:46px;transform:translateX(-50%);max-width:min(620px,calc(100% - 20px));border-color:#f59e0b;background:color-mix(in srgb,var(--panel) 88%,#f59e0b);display:grid;gap:6px}#r3loc b{color:#b45309}' +
  '#r3sk{position:absolute;inset:0;z-index:5;pointer-events:none;touch-action:none}#r3sk.draw{pointer-events:auto;cursor:crosshair}#r3sknote{left:10px;top:10px}' +
  '#r3ovl{position:absolute;inset:0;z-index:4;pointer-events:none;display:flex;align-items:center;justify-content:center;overflow:hidden}#r3ovl img{width:100%;height:100%;object-fit:contain}#r3ovl.pick{pointer-events:auto;cursor:crosshair}#r3ro{right:10px;bottom:10px;max-width:340px}#r3ovl svg{position:absolute;inset:0;width:100%;height:100%}' +
  '.r3chips{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}.r3chips span{background:color-mix(in srgb,var(--acc) 14%,transparent);border-radius:99px;padding:1px 8px;font-size:12px}.r3chips span.no{background:#e11d4818;text-decoration:line-through}' +
  '.r3b{font-size:11px;border-radius:99px;padding:0 6px;margin-left:4px;font-weight:600}.r3b.new{background:#e11d4822;color:#be123c}.r3b.open{background:#f59e0b22;color:#b45309}.r3b.ok{background:#16a34a22;color:#15803d}' +
  '.r3t{width:100%;border-collapse:collapse;font-size:12.5px}.r3t td,.r3t th{padding:3px 4px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.r3t th{font-weight:600}.r3t td.n,.r3t th.n{text-align:right;white-space:nowrap}.r3t input,.r3t select{width:100%;min-width:0}' +
  '.r3g{border:1px solid var(--line);border-radius:8px;margin:6px 0;padding:2px 8px}.r3g>summary{cursor:pointer;font-weight:600;padding:4px 0}' +
  '.r3pg{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0 2px}.r3pg button{font-size:12px;padding:2px 8px}.r3pg button.on{background:var(--acc);color:#fff}' +
  '.r3pr td:first-child{width:44%}.r3pr .ty{opacity:.6;font-size:11px;margin-left:4px}.r3pr .pin{background:none;border:0;padding:0 2px;cursor:pointer;opacity:.35}.r3pr .pin.on,.r3pr .pin:hover{opacity:1;color:#f59e0b}' +
  '.r3row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0}.r3row>input,.r3row>select{flex:1 1 120px;min-width:0}.r3warn{color:#b45309}.r3bad{color:#be123c}.r3good{color:#15803d}.r3mono{font-family:ui-monospace,monospace;font-size:12px}' +
  '.r3t2 th{font-weight:600;text-align:left}.r3t2 input,.r3t2 select{width:100%;min-width:0}.r3tag{font-size:10px;opacity:.65;border:1px solid var(--line);border-radius:4px;padding:0 3px;margin-left:3px}.r3pa{float:right;white-space:nowrap}.r3pa button{padding:0 3px;opacity:.35}.r3kv tr:hover .r3pa button,.r3pa .on{opacity:1}.r3pin.on{color:#f59e0b;opacity:1}';
  document.head.appendChild(st); }
const r3VL = () => views.filter(v => v.role === 'view');
const r3Proj = () => fnSafe(projOf());
const r3Get = (k, d) => store.get('r3.' + k, d), r3Put = (k, v) => store.set('r3.' + k, v);
const r3Num = v => { const n = num(v); return n == null ? null : n; };
const r3Fmt = (x, d = 2) => (+x).toLocaleString(undefined, {maximumFractionDigits:d});
const r3Stage = () => stage;
function r3Float(id, cls) { let e = $(id); if (!e) { e = document.createElement('div'); e.id = id; e.className = 'r3box ' + (cls || ''); e.hidden = true; r3Stage().appendChild(e); } return e; }
/* materials this round adds follow the section planes like the built-in ones */
const r3Mats = [];
const r3Mat = o => { const m = mat(o); r3Mats.push(m); return m; };
{ const f = applyPlanes; applyPlanes = function () { f(); for (const m of r3Mats) { m.clippingPlanes = activePlanes; m.needsUpdate = true; } redraw(); }; }
const matA = r3Mat({color:0xe11d48, emissive:0x4a0010}), matB = r3Mat({color:0x16a34a, emissive:0x053a18}), matPass = r3Mat({color:0x22c55e, emissive:0x063a17}), matFail = r3Mat({color:0xef4444, emissive:0x4a0b0b}), matWip = r3Mat({color:0xf59e0b, emissive:0x3a2400});
/* per-element colour overrides (clash A/B, model check pass/fail) and "grey out the rest", applied after the normal paint */
const r3Over = new Map(); let r3Ghost = false, r3OverWhy = '';
{ const f = paint; paint = function () {
  f(); if (!r3Over.size && !r3Ghost) { r3ChipUi(); return; }
  for (const L of views) for (const m of L.meshes.values()) { const k = m.userData.key, o = r3Over.get(k); if (o) m.material = o; else if (r3Ghost && !sel.has(k)) m.material = matGhost; }
  r3ChipUi(); redraw();
}; }
function r3ClearColours(quiet) {
  const had = r3Over.size || r3Ghost; r3Over.clear(); r3Ghost = false;
  if (R3.isoMine) { isoSet = null; R3.isoMine = false; applyVis(); }
  r3OverWhy = ''; paint(); if (had && !quiet) toast('Colours cleared');
}
function r3ChipUi() {
  const c = r3Float('r3chip'), on = r3Over.size > 0 || r3Ghost || R3.isoMine; c.hidden = !on; if (!on) return;
  const sw = (c, t, ml) => '<i style="background:' + c + (ml ? ';margin-left:6px' : '') + '"></i>' + t + ' ', LG = {clash:[['#e11d48', 'A'], ['#16a34a', 'B']], ids:[['#22c55e', 'passes'], ['#ef4444', 'fails']], sched:[['#f59e0b', 'in progress'], ['#cbd5e1', 'not started']], dev:[['#22c55e', 'within'], ['#f59e0b', 'near'], ['#ef4444', 'outside']]}[r3OverWhy];
  const legend = LG ? '<span>' + LG.map((x, i) => sw(x[0], x[1], i)).join('') + '</span>' : '';
  const html = legend + '<span class="mute">' + ({clash:'Clash colours', ids:'Model check colours', sched:'Schedule colours', dev:'Deviation colours'}[r3OverWhy] || 'Highlight') + (r3Ghost ? ', rest greyed' : R3.isoMine ? ', isolated' : '') + '</span><button class="ic" data-r3clr>Clear</button>';
  if (c.innerHTML !== html) c.innerHTML = html;
}
document.addEventListener('click', e => { if (e.target.closest?.('[data-r3clr]')) r3ClearColours(); });
/* toolbar sections this round adds (panels open in the side panel like the other tools) */
const R3SECTIONS = [['share', 'Share', 'review'], ['timeline', 'Versions', 'review'], ['sketch', 'Sketch', 'review'], ['takeoff', 'Takeoff', 'analyse'], ['ids', 'Model check', 'analyse'], ['health', 'Model health', 'analyse'], ['cost', 'Cost', 'analyse'], ['sched', 'Schedule', 'analyse'], ['ovl', 'Site overlay', 'analyse'], ['ifcset', 'IFC settings', 'analyse']];
for (const [k, l] of R3SECTIONS) if (!MORE.some(x => x[0] === k)) MORE.push([k, l]);
const r3Rerender = sec => { if (moreSec === sec && !$('p-more')?.hidden) renderMore(); };

/* ---------- clashes: A red, B green, grey out / isolate the rest, section box, groups, status across runs, settings per pair ---------- */
R3.ck = r3Get('ckui', {mode:'ghost', box:false, group:'none'});
const R3TRADE = [[/struct|\bstr\b|_st_|steel|concrete|rebar|precast/i, 'Structure'], [/arch|\bar\b|_ar_|interior|facade|façade/i, 'Architecture'], [/mech|hvac|\bme\b|_me_|duct|ventil/i, 'Mechanical'], [/plumb|drain|sanit|\bpl\b|_pl_|water|pipe/i, 'Plumbing'], [/elec|\bel\b|_el_|power|light|cable/i, 'Electrical'], [/fire|sprink|\bfp\b|_fp_/i, 'Fire protection'], [/civil|site|landsc/i, 'Civil']];
const R3TRADECLS = [[/^Ifc(Beam|Column|Slab|Footing|Pile|Member|Plate|ReinforcingBar|ReinforcingMesh|Tendon|StructuralCurveMember)/, 'Structure'], [/^Ifc(Wall|Door|Window|Roof|Stair|Ramp|Railing|Covering|CurtainWall|Furnishing|Furniture|Space|Chimney|ShadingDevice)/, 'Architecture'], [/^Ifc(Duct|AirTerminal|Fan|UnitaryEquipment|Damper|Coil|Boiler|Chiller|AirToAir)/, 'Mechanical'], [/^Ifc(Pipe|SanitaryTerminal|Valve|Pump|Tank|WasteTerminal|FlowMeter)/, 'Plumbing'], [/^Ifc(Cable|Light|Lamp|Electric|Outlet|SwitchingDevice|Junction|ProtectiveDevice|Transformer)/, 'Electrical'], [/^Ifc(FireSuppression|Alarm|Sensor)/, 'Fire protection']];
function r3Trade(k) {
  const m = meshByKey.get(k); if (!m) return 'Other'; const nm = m.userData.L.doc.name || '';
  for (const [re, t] of R3TRADE) if (re.test(nm)) return t;
  for (const [re, t] of R3TRADECLS) if (re.test(m.userData.cls || '')) return t;
  return 'Other';
}
const r3PairKey = () => scopeName(clash.a) + ' | ' + scopeName(clash.b);
const r3GuidOf = k => { const {L, id} = parseKey(k); return L ? (L.doc.id || L.doc.name || '') + ':' + val(lineOf(L, id).GlobalId) : k; };
const r3ClashId = x => { const a = r3GuidOf(x.a), b = r3GuidOf(x.b); return a < b ? a + '|' + b : b + '|' + a; };
showClash = function (x) {
  if (!x) return; const A = meshByKey.get(x.a), B = meshByKey.get(x.b); if (!A || !B) return toast('Those items are no longer loaded');
  r3Over.clear(); r3Over.set(x.a, matA); r3Over.set(x.b, matB); r3OverWhy = 'clash';
  r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set([x.a, x.b]); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel([x.a, x.b]); applyVis();
  if (R3.ck.box) addSectionBox();
  fitBox(boxOf([x.a, x.b]));
};
function r3ShowAllClashes() {
  if (!clashRes?.rows.length) return; r3Over.clear(); r3OverWhy = 'clash';
  for (const x of clashRes.rows) { if (meshByKey.has(x.a)) r3Over.set(x.a, matA); if (meshByKey.has(x.b)) r3Over.set(x.b, matB); }
  const ks = [...r3Over.keys()]; r3Ghost = R3.ck.mode === 'ghost';
  if (R3.ck.mode === 'iso') { isoSet = new Set(ks); R3.isoMine = true; } else if (R3.isoMine) { isoSet = null; R3.isoMine = false; }
  setSel([]); applyVis(); fitBox(boxOf(ks));
}
{ const f = runClash; runClash = async function () {
  const pk = r3PairKey(); const per = r3Get('ckpair', {}); per[pk] = {kind:clash.kind, tol:clash.tol, gap:clash.gap}; r3Put('ckpair', per);
  await f();
  if (!clashRes) return;
  const runKey = pk + ' | ' + clashRes.kind, runs = r3Get('ckruns', {}), prev = new Set(runs[runKey]?.ids || []), now = new Set();
  for (const x of clashRes.rows) { const id = r3ClashId(x); now.add(id); x.st = prev.has(id) ? 'open' : 'new'; }
  clashRes.resolved = [...prev].filter(id => !now.has(id)).length; clashRes.hadPrev = !!runs[runKey];
  runs[runKey] = {ids:[...now].slice(0, 20000), at:nowISO()}; const ks = Object.keys(runs); if (ks.length > 40) delete runs[ks[0]]; r3Put('ckruns', runs);
  renderMore();
}; }
{ const f = clashHtml; clashHtml = function () {
  const r = clashRes; clashRes = null; let h; try { h = f(); } finally { clashRes = r; }
  h = h.replace('</h3>', '</h3><p class="mute" style="margin:0 0 6px">Tolerance and test type are remembered for each pair of groups.</p>');
  if (!r || clashJob) return h;
  const st = {new:0, open:0}; for (const x of r.rows) if (x.st) st[x.st]++;
  h += '<p class="mute">' + r.rows.length + ' clash' + (r.rows.length === 1 ? '' : 'es') + ' between ' + esc(r.an) + ' and ' + esc(r.bn) + (r.capped ? ' (very dense items were sampled, so a few may be missed)' : '') + '.' +
    (r.hadPrev ? ' Since the last run: ' + st.new + ' new, ' + st.open + ' still open, ' + (r.resolved || 0) + ' resolved.' : '') + '</p>';
  if (!r.rows.length) return h;
  const o = (v, l, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>';
  h += '<div class="r3row"><span class="mute">Show clash</span><select id="r3ckmode">' + o('ghost', 'Grey out the rest', R3.ck.mode) + o('iso', 'Isolate the two items', R3.ck.mode) + o('normal', 'Keep the rest as is', R3.ck.mode) + '</select></div>' +
    '<label class="chk"><input type="checkbox" id="r3ckbox"' + (R3.ck.box ? ' checked' : '') + '> Put a section box around each clash</label>' +
    '<p class="mute" style="margin:2px 0"><span style="color:#e11d48;font-weight:600">A in red</span>, <span style="color:#16a34a;font-weight:600">B in green</span>. The colours stay on in every view, plan or section until you clear them.</p>' +
    '<div class="r3row"><button id="r3ckall">Show all clashes</button><button data-r3clr>Clear colours</button><span class="mute">Group by</span><select id="r3ckgrp" style="flex:0 1 150px">' + o('none', 'No grouping', R3.ck.group) + o('level', 'Level', R3.ck.group) + o('elem', 'Element in A', R3.ck.group) + o('cls', 'Class pair', R3.ck.group) + o('trade', 'Trade pair', R3.ck.group) + o('status', 'Status', R3.ck.group) + '</select></div>' +
    '<div class="r3row"><button id="ckall">Select all</button><button id="ckcsv">Export CSV</button><button id="r3ckiss"' + (r.rows.some(x => !x.cmt) ? '' : ' disabled') + ' title="Saves each clash as an open issue with a picture">' + (R3.ckIssSure ? 'Press again to save ' + Math.min(100, r.rows.filter(x => !x.cmt).length) + ' issues' : 'Save all as issues') + '</button></div>';
  const keyOfRow = x => { const g = R3.ck.group; if (g === 'level') return entryOf(x.a).Storey || entryOf(x.b).Storey || '(no level)'; if (g === 'elem') return nmOf(x.a); if (g === 'cls') return (meshByKey.get(x.a)?.userData.cls || '?') + ' × ' + (meshByKey.get(x.b)?.userData.cls || '?'); if (g === 'trade') return r3Trade(x.a) + ' × ' + r3Trade(x.b); if (g === 'status') return x.st === 'new' ? 'New' : x.st === 'open' ? 'Still open' : '—'; return ''; };
  const row = (x, i) => { const A = meshByKey.get(x.a), B = meshByKey.get(x.b);
    return '<div class="drow' + (x.cmt ? ' done' : '') + '"><span class="no">' + (i + 1) + '</span><button class="op" data-ckgo="' + i + '"><b><span style="color:#e11d48">' + esc(nmOf(x.a)) + '</span> × <span style="color:#16a34a">' + esc(nmOf(x.b)) + '</span>' + (x.st && r.hadPrev ? '<span class="r3b ' + x.st + '">' + (x.st === 'new' ? 'new' : 'open') + '</span>' : '') + '</b><span>' + esc((A?.userData.cls || '') + ' × ' + (B?.userData.cls || '') + ' · ' + clashWord(x)) + '</span></button><button class="ic" data-ckc="' + i + '" title="Save this clash as an issue (an open comment with a picture)"' + (x.cmt ? ' disabled' : '') + '>' + (x.cmt ? '#' + x.cmt : 'Issue') + '</button></div>'; };
  const idx = r.rows.map((x, i) => [x, i]).slice(0, 300);
  if (R3.ck.group === 'none') h += idx.map(([x, i]) => row(x, i)).join('');
  else { const by = new Map(); for (const [x, i] of idx) { const k = keyOfRow(x); (by.get(k) || by.set(k, []).get(k)).push([x, i]); }
    h += [...by].sort((a, b) => b[1].length - a[1].length).map(([k, xs]) => '<details class="r3g"' + (by.size <= 4 ? ' open' : '') + '><summary>' + esc(k) + ' · ' + xs.length + '</summary>' + xs.map(([x, i]) => row(x, i)).join('') + '</details>').join(''); }
  if (r.rows.length > 300) h += '<p class="mute">First 300 listed; the CSV has all.</p>';
  return h;
}; }
$('p-more').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'r3ckmode') { R3.ck.mode = t.value; r3Put('ckui', R3.ck); }
  else if (t.id === 'r3ckbox') { R3.ck.box = t.checked; r3Put('ckui', R3.ck); }
  else if (t.id === 'r3ckgrp') { R3.ck.group = t.value; r3Put('ckui', R3.ck); renderMore(); }
  else if (t.id === 'cka' || t.id === 'ckb') { const s = r3Get('ckpair', {})[r3PairKey()]; if (s) { Object.assign(clash, s); store.set('clash', clash); toast('Using the settings last used for this pair'); } renderMore(); }
});
$('p-more').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'r3ckall') r3ShowAllClashes();
  else if (t.id === 'r3ckiss' && clashRes) {
    if (!R3.ckIssSure) { R3.ckIssSure = true; renderMore(); setTimeout(() => { if (R3.ckIssSure) { R3.ckIssSure = false; r3Rerender('clash'); } }, 6000); return; }
    R3.ckIssSure = false; const todo = clashRes.rows.map((x, i) => [x, i]).filter(([x]) => !x.cmt).slice(0, 100); let n = 0;
    for (const [, i] of todo) { if (!clashRes) break; await clashComment(i); n++; if (n % 5 === 0) toast('Saved ' + n + ' of ' + todo.length + ' issues…'); }
    toast(n + ' issue' + (n === 1 ? '' : 's') + ' saved'); renderMore();
  }
});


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
R3.to = {on:r3Get('takeoff', true), closed:false, rows:null};
function r3TakeoffCalc(keys) {
  const by = new Map(), tot = {n:0, len:0, area:0, vol:0, wt:0, wtN:0, est:{}};
  for (const k of keys.slice(0, 5000)) { const q = r3ItemQty(k); if (!q) continue;
    let g = by.get(q.type); if (!g) by.set(q.type, g = {type:q.type, cls:q.cls, n:0, len:0, area:0, vol:0, wt:0, wtN:0, est:{}});
    for (const o of [g, tot]) { o.n++; o.len += q.len; o.area += q.area; o.vol += q.vol; if (q.wt != null) { o.wt += q.wt; o.wtN++; } for (const x in q.est) o.est[x] = (o.est[x] || 0) + 1; }
    if (g.cls !== q.cls) g.cls = 'mixed'; }
  return {groups:[...by.values()].sort((a, b) => b.n - a.n), tot, capped:keys.length > 5000};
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
function r3TakeoffBox() {
  const b = r3Float('r3to'); if (!R3.to.on || R3.to.closed || !sel.size || !views.length) { b.hidden = true; return; }
  const r = R3.to.rows = r3TakeoffCalc([...sel]); if (!r.tot.n) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = '<div class="hd"><span>Takeoff · ' + r.tot.n + ' selected' + (r.capped ? ' (first 5000)' : '') + '</span><span><button class="ic" data-r3to="csv" title="Export this takeoff as CSV">CSV</button><button class="ic" data-r3to="x" title="Hide until the selection changes">✕</button></span></div>' +
    r.groups.slice(0, 12).map(g => '<div class="ln"><b>' + esc(g.type) + '</b>: ' + esc(r3TakeoffLine(g)) + '</div>').join('') + (r.groups.length > 12 ? '<div class="ln mute">+' + (r.groups.length - 12) + ' more types in the CSV</div>' : '') +
    (r.groups.length > 1 ? '<div class="tot">Total: ' + esc(r3TakeoffLine(r.tot, true)) + '</div>' : '') +
    (Object.keys(r.tot.est).length ? '<div class="mute" style="margin-top:3px">≈ measured from the 3D shape where the model has no quantity.</div>' : '');
}
function r3TakeoffCsv() {
  const r = R3.to.rows || r3TakeoffCalc([...sel]); if (!r.tot.n) return toast('Select items first');
  const imp = r3Imp(), cL = x => +(imp ? x / 0.3048 : x).toFixed(3), cA = x => +(imp ? x * 10.7639104 : x).toFixed(3), cV = x => +(imp ? x * 35.3146667 : x).toFixed(4), cW = x => +(imp ? x / 0.45359237 : x).toFixed(2);
  const head = ['Type', 'Class', 'Count', 'Length (' + (imp ? 'ft' : 'm') + ')', 'Area (' + (imp ? 'ft²' : 'm²') + ')', 'Volume (' + (imp ? 'ft³' : 'm³') + ')', 'Weight (' + (imp ? 'lb' : 'kg') + ')', 'Items with weight', 'Measured from shape'];
  const row = (g, nm) => [nm ?? g.type, nm ? '' : g.cls, g.n, cL(g.len), cA(g.area), cV(g.vol), g.wtN ? cW(g.wt) : '', g.wtN, Object.entries(g.est).map(([k, n]) => ({len:'length', area:'area', vol:'volume', wt:'weight from kg/m'})[k] + ' ' + n).join('; ')];
  saveFile('Takeoff_' + fnSafe(projOf()) + '_' + today() + '.csv', toCsv([head, ...r.groups.map(g => row(g)), row(r.tot, 'Total')]), 'text/csv').then(ok => ok && toast('Takeoff exported'));
}
document.addEventListener('click', e => { const t = e.target.closest?.('[data-r3to]'); if (!t) return; if (t.dataset.r3to === 'x') { R3.to.closed = true; r3TakeoffBox(); } else r3TakeoffCsv(); });
let r3ToT = 0;
{ const f = setSel; setSel = function (keys, how) { f(keys, how); R3.to.closed = false; clearTimeout(r3ToT); r3ToT = setTimeout(() => { r3TakeoffBox(); r3Rerender('takeoff'); }, 120); }; }
function takeoffHtml() {
  let h = '<h3>Selection takeoff</h3><label class="chk"><input type="checkbox" id="r3toon"' + (R3.to.on ? ' checked' : '') + '> Show the takeoff box in the 3D view while items are selected</label>' +
    '<p class="mute" style="margin:2px 0 6px">Adds up count, length, area, volume and weight of whatever is selected, one line per type. It reads the quantities in the model (converted from the model’s units) and measures the 3D shape where a quantity is missing (marked ≈). Weight comes from Weight or Mass properties, or from a kg/m property × length. Property values of each element are not changed.</p>';
  if (!sel.size) return h + '<p class="mute">Select some items to see their totals.</p>';
  const r = r3TakeoffCalc([...sel]);
  h += '<table class="r3t"><tr><th>Type</th><th class="n">Count</th><th class="n">Length</th><th class="n">Area</th><th class="n">Volume</th><th class="n">Weight</th></tr>' +
    r.groups.slice(0, 200).map(g => '<tr><td>' + esc(g.type) + '</td><td class="n">' + g.n + '</td><td class="n">' + (g.est.len ? '≈' : '') + r3L(g.len) + '</td><td class="n">' + (g.est.area ? '≈' : '') + r3A(g.area) + '</td><td class="n">' + (g.est.vol ? '≈' : '') + r3V(g.vol) + '</td><td class="n">' + (g.wtN ? (g.est.wt ? '≈' : '') + r3W(g.wt) : '—') + '</td></tr>').join('') +
    '<tr><th>Total</th><th class="n">' + r.tot.n + '</th><th class="n">' + r3L(r.tot.len) + '</th><th class="n">' + r3A(r.tot.area) + '</th><th class="n">' + r3V(r.tot.vol) + '</th><th class="n">' + (r.tot.wtN ? r3W(r.tot.wt) : '—') + '</th></tr></table>' +
    '<div class="r3row"><button id="r3tocsv" class="on">Export CSV</button></div>';
  return h;
}
$('p-more').addEventListener('change', e => { if (e.target.id === 'r3toon') { R3.to.on = e.target.checked; r3Put('takeoff', R3.to.on); r3TakeoffBox(); } });
$('p-more').addEventListener('click', e => { if (e.target.closest('#r3tocsv')) r3TakeoffCsv(); });

