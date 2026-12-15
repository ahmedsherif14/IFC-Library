'use strict';
/* sheets/layers.js: PDF layers */

/* ================= round 3: line colours, PDF layers, sheets that move with a section, PDF measuring and calibration,
   one sections panel with coloured planes and arrows, ribbon tabs over the toolbar, a clear way out of every mode.
   View-side only, except: sheet display settings, calibration and alignment scale are saved on the sheet when changed. ================= */

/* ---------- PDF layers (optional content groups), grouped by name ---------- */
const pdfLayerP = new Map(), pdfLayerList = new Map();

function pdfLayers(assetId) {
  if (!pdfLayerP.has(assetId)) pdfLayerP.set(assetId, (async () => {
    const pdf = await pdfDoc(assetId), cfg = await pdf.getOptionalContentConfig(), by = new Map();
    for (const [id, g] of cfg || []) { const n = String(g?.name || '').trim() || 'Unnamed layer', x = by.get(n) || {name:n, ids:[], def:false}; x.ids.push(id); x.def = x.def || g?.visible !== false; by.set(n, x); }
    return [...by.values()];
  })().then(L => { pdfLayerList.set(assetId, L); return L; }, () => { pdfLayerList.set(assetId, []); return []; }));
  return pdfLayerP.get(assetId);
}

const lyMap = sh => Object.fromEntries((sh.lys || []).map(x => [x.n, x]));

const lumAt = (d, i) => 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];

/* the sheet as drawn: hidden layers left out, coloured layers in their colour; paper = keep the white paper (2D panel) */
async function sheetPaint(v, r, opts, sh, paper) {
  const L = await pdfLayers(v.assetId).catch(() => []), st = lyMap(sh), off = new Set(), col = [];
  for (const g of L) { const x = st[g.name] || {}, on = x.del ? false : x.off != null ? !x.off : g.def; if (!on) g.ids.forEach(i => off.add(i)); else if (x.color) col.push({g, color:x.color}); }
  const offAll = new Set([...off, ...col.flatMap(c => c.g.ids)]);
  const base = await renderPdf(v.assetId, v.page, r, {...opts, off:col.length ? offAll : off});
  const c = base.canvas, w = c.width, h = c.height, masks = [];
  if (col.length) {
    const B = c.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, w, h).data;
    for (const k of col) {
      const o2 = new Set(offAll); k.g.ids.forEach(i => o2.delete(i));
      const lay = await renderPdf(v.assetId, v.page, r, {scale:base.scale, off:o2}); if (lay.canvas.width !== w || lay.canvas.height !== h) continue;
      const D = lay.canvas.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, w, h).data, a = new Uint8Array(w*h);
      for (let i = 0, j = 0; i < D.length; i += 4, j++) { const ll = lumAt(D, i); if (lumAt(B, i) - ll > 10) a[j] = Math.min(255, (255 - ll) * 2.4); }
      masks.push({a, rgb:hexRgb(k.color)});
    }
  }
  if (!paper) tint(c, sh.mode, sh.color);
  if (masks.length) {
    const x = c.getContext('2d', {willReadFrequently:true}), im = x.getImageData(0, 0, w, h), d = im.data, clear = !paper && sh.mode !== 'paper';
    for (const {a, rgb} of masks) for (let j = 0, i = 0; j < a.length; j++, i += 4) {
      const t = a[j]; if (!t) continue;
      if (clear) { d[i] = rgb[0]; d[i+1] = rgb[1]; d[i+2] = rgb[2]; d[i+3] = Math.max(d[i+3], t); }
      else { const f = t/255; d[i] = d[i]*(1-f) + rgb[0]*f; d[i+1] = d[i+1]*(1-f) + rgb[1]*f; d[i+2] = d[i+2]*(1-f) + rgb[2]*f; }
    }
    x.putImageData(im, 0, 0);
  }
  return base;
}

/* change how a sheet is shown: saved on the sheet, redrawn in 3D and in the 2D panel */
function setShow(s, patch) {
  s.show = {...sheetShow(s), ...patch}; saveSheet(s, {show:s.show});
  sheets3D(); if (!$('sbs').hidden && sb.id === s.id) sbLoad(true);
  renderSheets(); lyRender();
}

function layersHtml(s) {
  const v = sheetVer(s); if (!v) return '';
  const L = pdfLayerList.get(v.assetId);
  if (!L) { pdfLayers(v.assetId).then(() => { renderSheets(); lyRender(); }); return '<p class="mute">Reading the layers…</p>'; }
  if (!L.length) return '<p class="mute">This PDF has no layers.</p>';
  const st = lyMap(sheetShow(s));
  const nDel = L.filter(g => st[g.name]?.del).length;
  return '<div class="lys" data-sh="' + esc(s.id) + '"><div class="row"><button data-lypick title="Click a line on the sheet (2D panel or 3D) to find its layer"' + (lyPick?.sid === s.id ? ' class="on"' : '') + '>◎ Pick a line</button>' + (nDel ? '<button data-ly-a="undel" title="Bring back the layers you deleted">Restore deleted (' + nDel + ')</button>' : '') + '</div>' + L.filter(g => !st[g.name]?.del).map(g => { const x = st[g.name] || {}, on = x.off != null ? !x.off : g.def;
    return '<div class="lyr" data-ly="' + esc(g.name) + '"><label class="chk"><input type="checkbox" data-ly-a="on"' + (on ? ' checked' : '') + '> <span title="' + esc(g.name) + '">' + esc(g.name) + '</span></label>' +
      '<input type="color" data-ly-a="col" value="' + esc(x.color || '#e11d48') + '"' + (x.color ? ' class="set"' : '') + ' title="Colour this layer" aria-label="Colour of ' + esc(g.name) + '">' +
      (x.color ? '<button data-ly-a="nocol" title="Back to the sheet colour" aria-label="Remove the colour">✕</button>' : '') + '<button data-ly-a="iso" title="Show only this layer">Isolate</button></div>'; }).join('') +
    '<div class="row"><button data-ly-a="all">Show all</button><button data-ly-a="reset">Clear colours</button></div></div>';
}

function lyAct(t, a) {
  const box = t.closest('[data-sh]'), s = box && sheetDocs.find(x => x.id === box.dataset.sh); if (!s) return;
  const v = sheetVer(s), L = pdfLayerList.get(v?.assetId) || [], name = t.closest('[data-ly]')?.dataset.ly, cur = lyMap(sheetShow(s));
  const put = (n, p) => { const x = {...(cur[n] || {}), ...p, n}; for (const k of Object.keys(x)) if (x[k] == null) delete x[k]; if (Object.keys(x).length > 1) cur[n] = x; else delete cur[n]; };
  if (a === 'on') put(name, {off:!t.checked});
  else if (a === 'col') put(name, {color:t.value});
  else if (a === 'nocol') put(name, {color:null});
  else if (a === 'iso') L.forEach(g => put(g.name, {off:g.name !== name}));
  else if (a === 'all') L.forEach(g => put(g.name, {off:null}));
  else if (a === 'reset') L.forEach(g => put(g.name, {color:null}));
  else if (a === 'undel') L.forEach(g => put(g.name, {del:null}));
  else return;
  setShow(s, {lys:Object.values(cur)});
}

function wire_sheets_layers() {
  document.addEventListener('change', e => { const a = e.target.dataset?.lyA; if (a === 'on' || a === 'col') lyAct(e.target, a); });
  document.addEventListener('click', e => { const b = e.target.closest?.('button[data-ly-a]'); if (b) lyAct(b, b.dataset.lyA); });
  lyPanel = document.createElement('div');
  lyPanel.className = 'svpanel lypanel';
  lyPanel.id = 'lypanel';
  lyPanel.hidden = true;
  stage.appendChild(lyPanel);
  lyPanel.addEventListener('click', e => { if (e.target.closest('[data-lyx]')) lyPanel.hidden = true; });
}

/* floating layers panel (from the toolbar and the 2D panel) */
let lyPanel;

let lyId = null;

function lyOpen(s) { if (!s) return; if (!lyPanel.hidden && lyId === s.id) { lyPanel.hidden = true; return; } lyId = s.id; lyPanel.hidden = false; lyRender(); }

function lyRender() {
  if (lyPanel.hidden) return; const s = sheetDocs.find(x => x.id === lyId); if (!s) { lyPanel.hidden = true; return; }
  if (lyPanel.contains(document.activeElement) && document.activeElement.type === 'color') return;
  lyPanel.innerHTML = '<div class="row" style="justify-content:space-between"><b>Layers · ' + esc(sheetLabel(s)) + '</b><button class="ic" data-lyx aria-label="Close layers">✕</button></div>' + layersHtml(s) +
    '<span class="mute">Untick to hide a layer, pick a colour to show its lines in it, Isolate to see one layer alone. Saved with the sheet.</span>';
}

function nextSecColor() { const used = new Set(sections.map(s => s.color)); return SEC_COLS.find(c => !used.has(c)) || SEC_COLS[sections.length % SEC_COLS.length]; }

function wire_sheets_layers_2() {
  scene.add(secPrevG);
}

let spRaf = 0;

function wire_sheets_layers_3() {
  $('p-sheets').addEventListener('change', e => {
    const t = e.target, a = t.dataset.sa, s = a && sheetOf(t); if (!s) return;
    if (a === 'mode2') setShow(s, {mode:t.value});
    else if (a === 'col') setShow(s, {color:t.value, mode:'red'});
    else if (a === 'lnk') linkSheet(s, sections.find(x => x.id === +t.value) || null);
  });
}

function wire_sheets_layers_4() {
  /* ---------- ribbon: tabs over the toolbar so each set of tools has its own place ---------- */
  rbHost = null;
}

function wire_sheets_layers_5() {
  ribEl.className = 'ribtabs';
  ribEl.id = 'ribtabs';
  ribEl.setAttribute('role', 'tablist');
  ribEl.setAttribute('aria-label', 'Toolbar tabs');
  barEl.prepend(ribEl);
  rbHost = document.createElement('div');
  rbHost.hidden = true;
}

function wire_sheets_layers_6() {
  rbHost.addEventListener('change', e => {
    const t = e.target, s = rbSheet(); if (!s) return;
    if (t.id === 'rbsel') { rbId = t.value; sheetOpen = t.value; const n = sheetDocs.find(x => x.id === t.value); if (n && !$('sbs').hidden) sbShow(n); t.blur(); renderSheets(); }
    else if (t.id === 'rbmode') { t.blur(); setShow(s, {mode:t.value}); }
    else if (t.id === 'rbcol') { t.blur(); setShow(s, {color:t.value}); }
    else if (t.id === 'rblink') { t.blur(); linkSheet(s, sections.find(x => x.id === +t.value) || null); }
    else if (t.id === 'rbop') t.blur();
  });
}

function wire_sheets_layers_7() {
  modeBar.className = 'shpick modebar';
  modeBar.id = 'modebar';
  modeBar.hidden = true;
  stage.appendChild(modeBar);
}

function wire_sheets_layers_8() {
  /* side tabs by stage: Library until a model is open, then Models · Viewpoints · Tree · Search · Sheets · Review · Analyse */
  if (gLast.model) { if (gLast.model === 'tree' || gLast.model === 'find') gLast[gLast.model] = gLast.model; delete gLast.model; store.set('gLast', gLast); }
}

function wire_sheets_layers_9() {
  { const b = $('sbbtn'); if (b) b.style.display = 'none'; }
}

function wire_sheets_layers_10() {
  document.body.classList.toggle('inproj', !!libProj);
}

/* ---------- thin lines while aligning a sheet ---------- */
async function thinRedo() {
  if (ALG.s && ALG.base) { const s = ALG.s, v = sheetVer(s); try { const b = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines}); if (ALG.s === s) { ALG.base = b; ALG.patch = null; algDraw(); } } catch {} }
  if (SD.s && SD.base && $('shdlg').open) { const s = SD.s, v = sheetVer(s); try { const b = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines}); if (SD.s === s) { SD.base = b; SD.patch = null; sdDraw(); } } catch {} }
}

function thinSet(on) { thinLines = !!on; store.set('thinLines', thinLines); document.querySelectorAll('[data-thin]').forEach(c => c.checked = thinLines); thinRedo(); }

/* ---------- PDF layers: pick a line on the sheet (2D panel or 3D) to find its layer, then hide, delete or recolour it ---------- */
var lyPick = null;

let lyPop;

function wire_sheets_layers_11() {
  lyPop = document.createElement('div');
}

function lyPickSet(s) {
  lyPick = s && lyPick?.sid !== s.id ? {sid:s.id} : null; lyPop.hidden = true;
  cv.classList.toggle('picking', !!lyPick);
  if (lyPick) toast('Click a line on the sheet — in the 2D panel or on the sheet in 3D. Esc to stop.');
  lyRender(); renderSheets();
}

async function lyPickAt(s, X, Y, tol, cx, cy) {
  const v = sheetVer(s); if (!v) return;
  let g, L; try { [g, L] = await Promise.all([sheetGeom(v.assetId, v.page), pdfLayers(v.assetId)]); } catch (err) { return toast('Could not read the sheet: ' + err.message); }
  if (!L.length) return toast('This PDF has no layers');
  const sid = segNearest(g, X, Y, tol); if (sid < 0) return toast('No line there — click right on a line (zoom in for small ones)');
  const oc = g.oc?.[sid], lay = oc && L.find(x => x.ids.includes(oc));
  if (!lay) return toast('That line is not on any layer');
  lyPopShow(s, lay.name, cx, cy);
}

function lyPut(s, name, p) {
  const cur = lyMap(sheetShow(s)), x = {...(cur[name] || {}), ...p, n:name};
  for (const k of Object.keys(x)) if (x[k] == null) delete x[k];
  if (Object.keys(x).length > 1) cur[name] = x; else delete cur[name];
  setShow(s, {lys:Object.values(cur)});
}

function lyPopShow(s, name, cx, cy) {
  const x = lyMap(sheetShow(s))[name] || {};
  lyPop.dataset.sh = s.id; lyPop.dataset.ly = name;
  lyPop.innerHTML = '<div><span class="mute">Layer</span><br><b>' + esc(name) + '</b></div><div class="row"><button data-lp="hide">Hide</button><button data-lp="iso">Show only this</button><button data-lp="del" class="danger" title="Hide it and take it off the layer list (Restore deleted brings it back)">Delete</button></div>' +
    '<div class="row"><label class="chk" style="margin:0">Colour <input type="color" data-lp="col" value="' + esc(x.color || '#e11d48') + '"></label>' + (x.color ? '<button data-lp="nocol">No colour</button>' : '') + '<button data-lp="x" style="margin-left:auto">Close</button></div><span class="mute" style="font-size:11px">Saved with the sheet. Keep clicking lines to pick more; Esc stops.</span>';
  lyPop.hidden = false; const w = lyPop.offsetWidth || 240, h = lyPop.offsetHeight || 150;
  lyPop.style.left = Math.max(6, Math.min(innerWidth - w - 6, cx + 12)) + 'px'; lyPop.style.top = Math.max(6, Math.min(innerHeight - h - 6, cy + 12)) + 'px';
}

/* on a sheet in 3D */
let lyDown = null;

function lyHit3D(x, y) {
  const r = cv.getBoundingClientRect(); ndc.set((x - r.left)/r.width*2 - 1, -(y - r.top)/r.height*2 + 1); castRay(ndc);
  const h = ray.intersectObjects(sheetGroup.children.filter(m => m.visible), false)[0]; if (!h) return null;
  const s = sheetDocs.find(z => z.id === h.object.userData.sheet); return s ? {s, h} : null;
}
