'use strict';
/* display/grids.js: grids: read from IFC, draw, levels, grid window */

/* ---------- grids: from the models (IfcGrid) or imported from a separate IFC, drawn at a chosen height, with Measure snapping ---------- */
const gridG = new THREE.Group();

let gridCache = new Map(), gridSegs = [], gridSig = '', gridImp = null;

const vv = x => x && typeof x === 'object' && !Array.isArray(x) && 'value' in x ? x.value : x;

const gl = (mid, id) => { try { return ifc.GetLine(mid, id, false); } catch { return null; } };

function lidsOf(mid, t) { const out = []; try { const v = ifc.GetLineIDsWithType(mid, t); for (let i = 0; i < v.size(); i++) out.push(v.get(i)); } catch {} return out; }

function ifcLenScale(mid) {
  const pre = {EXA:1e18, PETA:1e15, TERA:1e12, GIGA:1e9, MEGA:1e6, KILO:1e3, HECTO:100, DECA:10, DECI:0.1, CENTI:0.01, MILLI:0.001, MICRO:1e-6, NANO:1e-9};
  const si = u => u?.Name && vv(u.Name) === 'METRE' ? (pre[vv(u.Prefix)] || 1) : null;
  for (const id of lidsOf(mid, WebIFC.IFCUNITASSIGNMENT)) {
    const ua = gl(mid, id); for (const r of [].concat(ua?.Units || [])) {
      const u = gl(mid, vv(r)); if (!u || vv(u.UnitType) !== 'LENGTHUNIT') continue;
      const s = si(u); if (s) return s;
      const cf = u.ConversionFactor && gl(mid, vv(u.ConversionFactor));
      if (cf) { const k = +vv(cf.ValueComponent) || 0, uc = cf.UnitComponent && gl(mid, vv(cf.UnitComponent)); if (k) return k*(si(uc) || 1); }
      const nm = String(vv(u.Name) || '').toUpperCase(); if (nm.includes('FOOT')) return 0.3048; if (nm.includes('INCH')) return 0.0254;
    }
  }
  return 1;
}

const cpt = (mid, ref, sc) => { const p = ref != null ? gl(mid, vv(ref)) : null, c = [].concat(p?.Coordinates || []).map(x => +vv(x) || 0); return new THREE.Vector3((c[0] || 0)*sc, (c[1] || 0)*sc, (c[2] || 0)*sc); };

const cdir = (mid, ref) => { const d = ref != null ? gl(mid, vv(ref)) : null; if (!d) return null; const r = [].concat(d.DirectionRatios || []).map(x => +vv(x) || 0); const v = new THREE.Vector3(r[0] || 0, r[1] || 0, r[2] || 0); return v.lengthSq() > 1e-12 ? v.normalize() : null; };

function axis2M(mid, ref, sc) {
  const rp = ref != null ? gl(mid, vv(ref)) : null, M = new THREE.Matrix4(); if (!rp) return M;
  const z = cdir(mid, rp.Axis) || new THREE.Vector3(0, 0, 1); let x = cdir(mid, rp.RefDirection) || new THREE.Vector3(1, 0, 0);
  x.addScaledVector(z, -x.dot(z)); if (x.lengthSq() < 1e-10) x = Math.abs(z.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); x.addScaledVector(z, -x.dot(z)).normalize();
  return M.makeBasis(x, z.clone().cross(x), z).setPosition(cpt(mid, rp.Location, sc));
}

function placeM(mid, pid, sc, d = 0) {
  const M = new THREE.Matrix4(); if (pid == null || d > 40) return M;
  const pl = gl(mid, pid); if (!pl) return M;
  if (pl.PlacementRelTo != null && vv(pl.PlacementRelTo) != null) M.copy(placeM(mid, vv(pl.PlacementRelTo), sc, d + 1));
  return M.multiply(axis2M(mid, pl.RelativePlacement, sc));
}

function curvePts(mid, ref, sc, depth = 0) {
  const c = ref != null ? gl(mid, vv(ref)) : null; if (!c || depth > 4) return [];
  if (c.type === WebIFC.IFCPOLYLINE) return [].concat(c.Points || []).map(r => cpt(mid, r, sc));
  if (c.type === WebIFC.IFCLINE) { const p = cpt(mid, c.Pnt, sc), v = gl(mid, vv(c.Dir)), d = v && cdir(mid, v.Orientation), m = (+vv(v?.Magnitude) || 1)*sc; return d ? [p, p.clone().addScaledVector(d, m)] : []; }
  if (c.type === WebIFC.IFCTRIMMEDCURVE) {
    const b = gl(mid, vv(c.BasisCurve)), tr = t => { const a = [].concat(t || []); const pt = a.find(x => x?.type === 5); return pt ? {p:cpt(mid, pt, sc)} : {t:+vv(a[0]) || 0}; }, t1 = tr(c.Trim1), t2 = tr(c.Trim2);
    if (b?.type === WebIFC.IFCLINE) { const p = cpt(mid, b.Pnt, sc), v = gl(mid, vv(b.Dir)), d = v && cdir(mid, v.Orientation), m = (+vv(v?.Magnitude) || 1)*sc; if (!d) return []; const at = t => t.p || p.clone().addScaledVector(d, t.t*m); return [at(t1), at(t2)]; }
    if (b?.type === WebIFC.IFCCIRCLE) {
      const P = axis2M(mid, b.Position, sc), r = (+vv(b.Radius) || 0)*sc, c0 = new THREE.Vector3().setFromMatrixPosition(P), ang = t => t.p ? Math.atan2(t.p.clone().sub(c0).dot(new THREE.Vector3().setFromMatrixColumn(P, 1)), t.p.clone().sub(c0).dot(new THREE.Vector3().setFromMatrixColumn(P, 0))) : (Math.abs(t.t) > 2*Math.PI + 1e-6 ? t.t*Math.PI/180 : t.t);
      let a1 = ang(t1), a2 = ang(t2); if (vv(c.SenseAgreement) === false) [a1, a2] = [a2, a1]; while (a2 <= a1) a2 += 2*Math.PI;
      const out = []; for (let i = 0; i <= 32; i++) { const a = a1 + (a2 - a1)*i/32; out.push(new THREE.Vector3(r*Math.cos(a), r*Math.sin(a), 0).applyMatrix4(P)); } return out;
    }
    return [];
  }
  if (c.type === WebIFC.IFCCOMPOSITECURVE) return [].concat(c.Segments || []).flatMap(sr => { const s = gl(mid, vv(sr)); return s ? curvePts(mid, s.ParentCurve, sc, depth + 1) : []; });
  return [];
}

/* every grid of a model: axes as point lists in file coordinates (metres, IFC axes, Z up) plus the storeys and their heights */
function readGrids(mid) {
  const sc = ifcLenScale(mid), axes = [], storeys = [];
  for (const id of lidsOf(mid, WebIFC.IFCGRID)) {
    const g = gl(mid, id); if (!g) continue; const P = placeM(mid, vv(g.ObjectPlacement), sc);
    for (const [k, list] of [['U', g.UAxes], ['V', g.VAxes], ['W', g.WAxes]]) for (const r of [].concat(list || [])) {
      const a = gl(mid, vv(r)); if (!a) continue; const pts = curvePts(mid, a.AxisCurve, sc).map(p => p.applyMatrix4(P)); if (pts.length < 2) continue;
      axes.push({tag:String(vv(a.AxisTag) ?? '').trim(), dir:k, pts:pts.map(p => [+p.x.toFixed(6), +p.y.toFixed(6), +p.z.toFixed(6)])});
    }
  }
  for (const id of lidsOf(mid, WebIFC.IFCBUILDINGSTOREY)) { const s = gl(mid, id); if (!s) continue; const z = placeM(mid, vv(s.ObjectPlacement), sc).elements[14]; storeys.push({name:String(vv(s.Name) || vv(s.LongName) || 'Storey #' + id), z:+z.toFixed(6)}); }
  storeys.sort((a, b) => a.z - b.z);
  return {axes, storeys};
}

const gridDocId = p => 'grid-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);

const gridDoc = () => lookDocs.find(d => d.id === gridDocId(projOf()) && d.kind === 'grids') || null;

/* grid sources in view: each library model's own grids, plus one imported grid file for the project */
function gridSources() {
  const all = gridSourcesAll(), pick = all.filter(x => x.key === dsp.gridSrc);
  return dsp.gridSrc && dsp.gridSrc !== 'all' && pick.length ? pick : all;   // a chosen source that is not open falls back to all
}

function gridSourcesAll() {
  const out = [];
  for (const L of views) if (L.role === 'view' && L.visible) {
    let g = gridCache.get(L.k); if (!g) { g = readGrids(L.modelID); gridCache.set(L.k, g); }
    if (g.axes.length) out.push({key:'m:' + L.doc.name, name:L.doc.name, T:L.group.matrixWorld.clone().multiply(L.coord), g});
  }
  const d = gridImp?.project === projOf() ? gridImp : gridDoc();
  if (d?.axes?.length && anchor) out.push({key:'imported', name:(d.name || 'Imported grids') + ' (imported)', T:anchor.clone(), g:d, imported:true});
  return out;
}


function bubble(tag) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), t = String(tag || '?'), f = '600 24px Inter, system-ui, sans-serif'; x.font = f;
  const w = Math.max(44, Math.ceil(x.measureText(t).width) + 18), h = 44; c.width = w; c.height = h;
  const st = dsp.gridLblStyle || 'circle';   // circle (pill), box, or plain text with a halo
  if (st !== 'plain') { x.fillStyle = '#fff'; x.strokeStyle = dsp.gridCol; x.lineWidth = 3; x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, st === 'box' ? 4 : (h - 4)/2); x.fill(); x.stroke(); }
  x.font = f; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (st === 'plain') { x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,.9)'; x.strokeText(t, w/2, h/2 + 1); x.fillStyle = dsp.gridCol; } else x.fillStyle = '#0f172a';
  x.fillText(t, w/2, h/2 + 1);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, depthTest:false, sizeAttenuation:false, transparent:true})); sp.userData.px = [w/2*0.62, h/2*0.62]; sp.renderOrder = 995; sp.raycast = () => {}; spriteScale(sp); return sp;
}

function gridLevels() {   // heights (file metres) offered under "Show at"
  const lv = new Map(); for (const s of gridSources()) for (const st of s.g.storeys || []) if (!lv.has(st.name)) lv.set(st.name, st.z); return [...lv].map(([name, z]) => ({name, z}));
}

function gridsDirty() { gridSig = ''; }

const gridSigNow = () => (dsp.grids ? '1' : '0') + views.map(L => L.k + (L.visible ? 'v' : 'h') + L.group.matrixWorld.elements.map(v => v.toFixed(4)).join(',')).join('|') + '|' + (gridDoc()?.updatedAt || '') + (gridImp?.project === projOf() ? 'i' : '') + dsp.gridAt + dsp.gridTop + dsp.gridCol + (dsp.gridSrc || 'all') + (dsp.gridOff || []).join(',') + '|' + (dsp.levels ? 'L' : '') + (dsp.gridLblStyle || '');

function wire_display_grids() {
  setInterval(() => { if (!views.length && !gridG.children.length) return; const s = gridSigNow(); if (s !== gridSig) { gridSig = s; try { buildGrids(); } catch (err) { console.warn(err); } try { buildLevels(); } catch (err) { console.warn(err); } if (!$('dsppop').hidden) renderDsp(); } }, 500);
  levG.renderOrder = 991; scene.add(levG);
}

async function importGrids(file) {
  if (!views.length) return toast('Open a model first, so the grids land in its coordinates');
  try {
    await ready; const buf = new Uint8Array(await file.arrayBuffer()); if (!/FILE_SCHEMA/.test(new TextDecoder().decode(buf.subarray(0, 4000)))) return toast('That is not an IFC file');
    const mid = ifc.OpenModel(buf, {COORDINATE_TO_ORIGIN:false}); let g; try { g = readGrids(mid); } finally { ifc.CloseModel(mid); }
    if (!g.axes.length) return toast('No grid lines (IfcGrid) in ' + file.name);
    const p = projOf(), data = {kind:'grids', project:p, name:file.name.replace(/\.ifc$/i, ''), axes:g.axes, storeys:g.storeys, updatedAt:nowISO()};
    gridImp = data; dsp.grids = true; saveDsp(); gridsDirty();
    if (ensureDb()) await db.doc('looks/' + gridDocId(p)).set(data).catch(err => toast('Shown here, but not saved: ' + err.message));
    toast(g.axes.length + ' grid lines from ' + file.name + ' (saved for ' + p + ')');
  } catch (err) { toast('Could not read grids: ' + err.message); }
}

async function removeImportedGrids() {
  const p = projOf(), d = gridDoc(); gridImp = null; gridsDirty();
  if (d && ensureDb()) await db.doc('looks/' + d.id).delete().then(() => toast('Imported grids removed'), err => toast(err.message));
}

function wire_display_grids_2() {
  if ($('mkgsnap')) { $('mkgsnap').checked = dsp.gridSnap; $('mkgsnap').onchange = e => { dsp.gridSnap = e.target.checked; saveDsp(); if (dsp.gridSnap && !dsp.grids) { dsp.grids = true; saveDsp(); gridsDirty(); toast('Grids shown'); } }; }
}

/* ================= grids: their own group under View, with Navisworks-style level modes ================= */
let GRIDDEF;

function wire_display_grids_3() {
  GRIDDEF = {gridMode:dsp.gridAt && dsp.gridAt !== 'grid' ? 'fixed' : 'own', gridColA:'#e5484d', gridColB:'#16a34a', gridLabels:'both', gridLbl:1, gridSrc:'all', gridOff:[], levels:false, gridLblStyle:'circle'};
  for (const [k, v] of Object.entries(GRIDDEF)) if (dsp[k] === undefined) dsp[k] = v;
  setInterval(() => { if (!dsp.grids || !views.length || !['below', 'above', 'both', 'all'].includes(dsp.gridMode)) return; const s = JSON.stringify(gridPlan()); if (s !== gridPlanSig) { try { buildGrids(); } catch (err) { console.warn(err); } } }, 700);
  gridGroup = ribGroup('view', tbBtn('gr-on', 'grid', 'Grids', 'Show or hide grid lines (G)') +
  '<label class="tsel"><select id="gr-mode" aria-label="Grid level mode"><option value="own">Grid’s own level</option><option value="below">Level below the camera</option><option value="above">Level above the camera</option><option value="both">Above and below</option><option value="all">All levels</option><option value="fixed">Fixed level</option></select><span>Mode</span></label>' +
  '<label class="tsel"><select id="gr-lvl" aria-label="Fixed level"></select><span>Level</span></label>' +
  '<div class="grcols"><label title="Grid colour (current level)"><input type="color" id="gr-col"></label><label title="Level above"><input type="color" id="gr-cola"></label><label title="Level below"><input type="color" id="gr-colb"></label><small>Colours</small></div>' +
  tbBtn('gr-more', '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', 'Options', 'Labels, size, draw over the model, snapping, import grids'), 'Grids');
  grPop = popNew('grpop', {keep: '#gr-more'});
  $('gr-on').onclick = () => { gridSet('grids', !dsp.grids); if (dsp.grids && views.length && !gridSources().length) toast('The open models have no grid lines. Options › Import grids from an IFC'); };
  $('gr-mode').onchange = e => gridSet('gridMode', e.target.value);
  $('gr-lvl').onchange = e => { dsp.gridAt = e.target.value; gridSet('gridMode', 'fixed'); };
  for (const [id, k] of [['gr-col', 'gridCol'], ['gr-cola', 'gridColA'], ['gr-colb', 'gridColB']]) $(id).oninput = e => { gridMats.clear(); gridSet(k, e.target.value); };
  $('gr-more').onclick = e => { e.stopPropagation(); popToggle(grPop, $('gr-more'), renderGrPop); };
  grPop.addEventListener('change', e => { const k = e.target.dataset.gk; if (!k) return; gridSet(k, e.target.type === 'checkbox' ? e.target.checked : k === 'gridLbl' ? +e.target.value/100 : e.target.value); });
  grPop.addEventListener('click', e => {
    const ax = e.target.closest('[data-gax]'); if (ax) { const off = gridOffSet(), t = ax.dataset.gax; off.has(t) ? off.delete(t) : off.add(t); gridSet('gridOff', [...off]); return; }
    if (e.target.closest('[data-gx="axall"]')) return gridSet('gridOff', []);
    if (e.target.closest('[data-gx="go"]')) return gridGo($('grgo').value);
  });
  grPop.addEventListener('click', e => { if (e.target.closest('[data-gx="rm"]')) { removeImportedGrids().then(() => popClose(grPop)); } });
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing() && views.length && !walk) $('gr-on').click(); });
  setInterval(() => { if (views.length) gridUI(); }, 1500);
  gridUI();
}

const gridMats = new Map();

const gridMatD = col => { const k = 'd' + col; let m = gridMats.get(k); if (!m) { const r = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 40; m = new THREE.LineDashedMaterial({color:new THREE.Color(col), transparent:true, opacity:0.8, dashSize:r/120, gapSize:r/200}); gridMats.set(k, m); } m.depthTest = !dsp.gridTop; return m; };

const gridMat = col => { let m = gridMats.get(col); if (!m) { m = new THREE.LineBasicMaterial({color:new THREE.Color(col), transparent:true, opacity:0.9}); gridMats.set(col, m); } m.depthTest = !dsp.gridTop; return m; };

function gridCamZ() { return fileXYZ(camera.position)[2]; }

function gridPlan() {
  const lv = gridLevels().slice().sort((a, b) => a.z - b.z), m = dsp.gridMode, z = gridCamZ();
  const below = [...lv].reverse().find(l => l.z <= z + 0.05) || lv[0], above = lv.find(l => l.z > z + 0.05);
  if (m === 'own' || !lv.length) return [{z:null, col:dsp.gridCol, main:true}];
  if (m === 'fixed') { const l = lv.find(x => x.name === dsp.gridAt) || below; return [{z:l?.z ?? null, col:dsp.gridCol, main:true, name:l?.name}]; }
  if (m === 'all') return lv.map(l => ({z:l.z, col:l === below ? dsp.gridCol : l.z > z ? dsp.gridColA : dsp.gridColB, main:l === below, name:l.name}));
  const out = [];
  if ((m === 'below' || m === 'both') && below) out.push({z:below.z, col:m === 'both' ? dsp.gridColB : dsp.gridCol, main:true, name:below.name});
  if ((m === 'above' || m === 'both') && above) out.push({z:above.z, col:m === 'both' ? dsp.gridColA : dsp.gridCol, main:m === 'above' || !below, name:above.name});
  return out.length ? out : [{z:null, col:dsp.gridCol, main:true}];
}

let gridPlanSig = '';

function buildGrids() {
  clearGroup(gridG); gridSegs = []; gridG.visible = !!dsp.grids && views.length > 0; if (!gridG.visible) return redraw();
  const plan = gridPlan(); gridPlanSig = JSON.stringify(plan);
  for (const lvl of plan) {
    const mat = lvl.main ? gridMat(lvl.col) : gridMatD(lvl.col);   // levels above / below the current one are dashed
    for (const src of gridSources()) {
      const up = IFC2W(0, 0, 1).transformDirection(src.T).normalize(), toW = p => IFC2W(p[0], p[1], lvl.z ?? p[2]).applyMatrix4(src.T);
      for (const a of src.g.axes) {
        if (a.tag && gridOffSet().has(a.tag)) continue;   // hidden in Options › Axes
        const W = a.pts.map(toW), pos = [];
        for (let i = 1; i < W.length; i++) { pos.push(...W[i-1].toArray(), ...W[i].toArray()); if (!lvl.main) continue; const d = W[i].clone().sub(W[i-1]); d.addScaledVector(up, -d.dot(up)); if (d.lengthSq() < 1e-10) continue; d.normalize(); gridSegs.push({tag:a.tag, a:W[i-1], b:W[i], dir:d, up, n:d.clone().cross(up).normalize()}); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const l = new THREE.LineSegments(g, mat); if (!lvl.main) l.computeLineDistances(); l.renderOrder = 990; l.raycast = () => {}; gridG.add(l);
        if (a.tag && lvl.main && dsp.gridLabels !== 'none') { const ends = dsp.gridLabels === 'start' ? [W[0]] : dsp.gridLabels === 'end' ? [W[W.length - 1]] : [W[0], W[W.length - 1]]; for (const p of ends) { const b = bubble(a.tag); b.userData.px = b.userData.px.map(v => v * dsp.gridLbl); spriteScale(b); b.position.copy(p); gridG.add(b); } }
      }
    }
  }
  redraw();
}

let gridGroup;

let grPop;

function gridUI() {
  $('gr-on').classList.toggle('on', !!dsp.grids); $('gr-mode').value = dsp.gridMode; $('gr-col').value = dsp.gridCol; $('gr-cola').value = dsp.gridColA; $('gr-colb').value = dsp.gridColB;
  const lv = views.length ? gridLevels() : [], h = lv.length ? lv.map(l => '<option value="' + esc(l.name) + '"' + (l.name === dsp.gridAt ? ' selected' : '') + '>' + esc(l.name) + ' (' + fmtLen(l.z, true) + ')</option>').join('') : '<option value="">No levels</option>';
  if ($('gr-lvl').innerHTML !== h) $('gr-lvl').innerHTML = h;
  $('gr-lvl').closest('label').hidden = dsp.gridMode !== 'fixed';
  $('gr-cola').closest('label').hidden = !['above', 'both', 'all'].includes(dsp.gridMode); $('gr-colb').closest('label').hidden = !['both', 'all'].includes(dsp.gridMode);
}

function gridSet(k, v) { dsp[k] = v; saveDsp(); if (k === 'gridMode' && v === 'fixed' && (!dsp.gridAt || dsp.gridAt === 'grid')) dsp.gridAt = gridLevels()[0]?.name || 'grid'; dsp.gridAt = dsp.gridMode === 'own' ? 'grid' : dsp.gridAt; gridsDirty(); try { buildGrids(); } catch {} gridUI(); if (!grPop.hidden) renderGrPop(); }

function renderGrPop() {
  const o = (v, l, c) => '<option value="' + esc(v) + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + esc(l) + '</option>', imp = gridImp?.project === projOf() ? gridImp : gridDoc();
  const off = gridOffSet(), tags = views.length ? [...new Set(gridSources().flatMap(x => x.g.axes.map(a => a.tag)).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, {numeric:true})) : [];
  const srcs = views.length ? gridSourcesAll() : [], row = (l, c) => '<div class="grrow"><span>' + l + '</span>' + c + '</div>';
  grPop.innerHTML = '<h4>Grid options</h4>' +
    row('Source', '<select data-gk="gridSrc" title="Which file\u2019s grid lines to show">' + o('all', srcs.length > 1 ? 'All (' + srcs.length + ' files)' : 'All', dsp.gridSrc) + srcs.map(x => o(x.key, x.name + ' \u00b7 ' + x.g.axes.length + ' lines', dsp.gridSrc)).join('') + '</select>') +
    (views.length && !srcs.length ? '<p class="mute grnote">The open models have no IFC grids. Import them from a separate IFC below.</p>' : '') +
    '<div class="grgo"><input id="grgo" type="search" placeholder="Go to a crossing, e.g. A-3" aria-label="Go to grid crossing" autocomplete="off"><button data-gx="go">Go</button></div>' +
    (tags.length ? '<details class="grax"' + (grAxOpen ? ' open' : '') + '><summary>Axes <span class="mute">(' + (tags.length - off.size) + ' of ' + tags.length + ' shown)</span></summary><div class="graxl">' +
      tags.map(t => '<button data-gax="' + esc(t) + '" class="' + (off.has(t) ? '' : 'on') + '" title="Show or hide axis ' + esc(t) + '">' + esc(t) + '</button>').join('') +
      '</div><div class="gract"><button data-gx="axall">Show all</button></div></details>' : '') +
    '<label class="grchk"><input type="checkbox" data-gk="levels"' + (dsp.levels ? ' checked' : '') + '><span>Level markers (storey name and height)</span></label>' +
    row('Labels', '<select data-gk="gridLabels">' + o('both', 'Both ends', dsp.gridLabels) + o('start', 'Start', dsp.gridLabels) + o('end', 'End', dsp.gridLabels) + o('none', 'None', dsp.gridLabels) + '</select>') +
    row('Label style', '<select data-gk="gridLblStyle">' + o('circle', 'Circle', dsp.gridLblStyle) + o('box', 'Box', dsp.gridLblStyle) + o('plain', 'Text only', dsp.gridLblStyle) + '</select>') +
    row('Label size', '<input type="range" min="50" max="180" step="10" data-gk="gridLbl" value="' + Math.round(dsp.gridLbl*100) + '">') +
    '<label class="grchk"><input type="checkbox" data-gk="gridTop"' + (dsp.gridTop ? ' checked' : '') + '><span>Draw over the model</span></label>' +
    '<label class="grchk"><input type="checkbox" data-gk="gridSnap"' + (dsp.gridSnap ? ' checked' : '') + '><span>Measure snaps to grids</span></label><hr>' +
    '<div class="gract"><label class="btnl" for="gridfile2">Import grids from an IFC\u2026</label><input id="gridfile2" type="file" accept=".ifc" hidden>' + (imp ? '<button data-gx="rm">Remove imported \u201c' + esc(imp.name || 'grids') + '\u201d</button>' : '') + '</div>' +
    '<p class="mute grnote">Modes follow Navisworks: the level below / above the camera changes as you move up and down.</p>';
  $('grgo').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); gridGo(e.target.value); } };
  grPop.querySelector('.grax')?.addEventListener('toggle', e => { grAxOpen = e.target.open; });
  $('gridfile2').onchange = e => { const f = e.target.files[0]; if (f) importGrids(f); e.target.value = ''; popClose(grPop); };
}

/* ================= grids: hide single axes, go to a crossing (“A-3”), level markers ================= */
let grAxOpen = false;

const gridOffSet = () => new Set(dsp.gridOff || []);

/* "A-3", "A/3", "A 3", "A3": two axis tags; the crossing of their lines is framed from the current direction */
function gridGo(q) {
  q = String(q || '').trim(); if (!q) return;
  if (!dsp.grids) { gridSet('grids', true); }
  try { buildGrids(); } catch {}
  const segsOf = t => gridSegs.filter(g => g.tag.toLowerCase() === t.toLowerCase()), tags = [...new Set(gridSegs.map(g => g.tag))];
  let pair = null;
  for (let i = 1; i < q.length && !pair; i++) {   // try every split point, so tags with dashes still work
    const a = q.slice(0, i).replace(/[-\/,\s×x]+$/i, ''), b = q.slice(i).replace(/^[-\/,\s×x]+/i, '');
    if (a && b && segsOf(a).length && segsOf(b).length) pair = [a, b];
  }
  const hid = [...gridOffSet()].filter(t => q.toLowerCase().includes(t.toLowerCase()));
  if (!pair && hid.length) return toast('Axis ' + hid.join(', ') + ' is hidden: show it in Options \u203a Axes');
  if (!pair) return toast(tags.length ? 'No crossing “' + q + '”. Axes: ' + tags.slice(0, 20).join(', ') : 'No grid lines are shown');
  let best = null;
  for (const s1 of segsOf(pair[0])) for (const s2 of segsOf(pair[1])) {
    const den = s1.dir.dot(s2.n); if (Math.abs(den) < 1e-6) continue;
    const t = s2.a.clone().sub(s1.a).dot(s2.n)/den, P = s1.a.clone().addScaledVector(s1.dir, t), len = s1.a.distanceTo(s1.b);
    const out = Math.max(0, -t, t - len); if (!best || out < best.out) best = {P, out};
  }
  if (!best) return toast('Axes ' + pair[0] + ' and ' + pair[1] + ' are parallel');
  const r = Math.max(2, (sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 40)/25);
  fitBox(new THREE.Box3().setFromCenterAndSize(best.P, new THREE.Vector3(r, r, r)));
  toast('Grid ' + pair[0] + ' / ' + pair[1]); popClose(grPop);
}

const levG = new THREE.Group();

const levMat = new THREE.LineDashedMaterial({color:0x475569, dashSize:0.4, gapSize:0.25, transparent:true, opacity:0.85, depthTest:false});

function levTag(text) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = '600 22px Inter, system-ui, sans-serif'; x.font = f;
  const w = Math.ceil(x.measureText(text).width) + 22, h = 36; c.width = w; c.height = h;
  x.fillStyle = 'rgba(255,255,255,.92)'; x.strokeStyle = '#475569'; x.lineWidth = 2; x.beginPath(); x.roundRect(1, 1, w - 2, h - 2, 6); x.fill(); x.stroke();
  x.fillStyle = '#0f172a'; x.font = f; x.textBaseline = 'middle'; x.fillText(text, 11, h/2 + 1);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, depthTest:false, sizeAttenuation:false, transparent:true})); sp.center.set(0, 0.5); sp.userData.px = [w*0.55, h*0.55]; sp.renderOrder = 996; sp.raycast = () => {}; spriteScale(sp); return sp;
}

/* each storey of the open models: a dashed line along one edge of the model at that height, with its name and elevation */
function buildLevels() {
  clearGroup(levG); levG.visible = !!dsp.levels && views.length > 0 && sceneBox && !sceneBox.isEmpty(); if (!levG.visible) return redraw();
  const seen = new Set(), B = sceneBox, size = B.getSize(new THREE.Vector3());
  for (const L of views) if (L.role === 'view' && L.visible) {
    let g = gridCache.get(L.k); if (!g) { g = readGrids(L.modelID); gridCache.set(L.k, g); }
    const T = L.group.matrixWorld.clone().multiply(L.coord), up = IFC2W(0, 0, 1).transformDirection(T).normalize();
    for (const st of g.storeys || []) {
      const key = st.name + '@' + st.z.toFixed(3); if (seen.has(key)) continue; seen.add(key);
      const P = IFC2W(0, 0, st.z).applyMatrix4(T), c0 = new THREE.Vector3(B.max.x, B.min.y, B.max.z), c = c0.clone().addScaledVector(up, P.clone().sub(c0).dot(up));
      const a = c.clone().add(new THREE.Vector3(-size.x*0.25, 0, 0)), b = c.clone().add(new THREE.Vector3(size.x*0.04, 0, 0));
      const geo = new THREE.BufferGeometry().setFromPoints([a, b]), ln = new THREE.Line(geo, levMat); ln.computeLineDistances(); ln.renderOrder = 991; ln.raycast = () => {}; levG.add(ln);
      const sp = levTag(st.name + '  ' + (st.z >= 0 ? '+' : '') + fmtLen(st.z, true)); sp.position.copy(b); levG.add(sp);
    }
  }
  redraw();
}
