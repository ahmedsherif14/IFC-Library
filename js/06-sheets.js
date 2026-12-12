'use strict';
/* IFC Library, part 06-sheets.js: PDF sheets: upload, Sheets tab, alignment maths, sheet window.
   A classic script: every part shares one global scope and runs in the order index.html lists it. See README.md. */
/* ================= PDF sheets: overlay drawings on the model, Revizto style =================
   sheets/<id>: {name, number, project, versions:[{n, assetId, fileName, rev, page, w, h, sizeBytes, addedAt}],
     align:{kind:'plan'|'vert', O,U,V,N:[x,y,z] in IFC coordinates (metres, Y up), c:[a,b], t:[tx,ty],
            s:[[x,y]…] sheet points, m:[[x,y,z]…] model points, ref:modelId, at} | null,
     crop:[x0,y0,x1,y1] | null, show:{opacity, mode:'red'|'lines'|'paper', top}}
   Sheet coordinates are PDF points (1/72") from the page's top-left corner, y down.
   A point (x,y) on the sheet maps to the model as O + U·p1 + V·p2 with p = c·(x − i·y) + t (complex numbers). */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.7.284/legacy/build/';
let pdfLibP = null;
const pdfLib = () => pdfLibP ||= import(PDFJS + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; return m; }).catch(err => { pdfLibP = null; throw new Error('the PDF reader did not load (' + err.message + ')'); });
const pdfDocs = new Map();
function pdfDoc(assetId) {
  if (!pdfDocs.has(assetId)) pdfDocs.set(assetId, (async () => { const lib = await pdfLib(), bytes = await fetchAsset(assetId); return lib.getDocument({data:bytes.slice(), isEvalSupported:false, useSystemFonts:true}).promise; })().catch(e => { pdfDocs.delete(assetId); throw e; }));
  return pdfDocs.get(assetId);
}
const MAXPX = 16e6;
/* thin lines: every stroke is drawn about one screen pixel wide, whatever pen the PDF uses (for picking points precisely) */
let thinLines = store.get('thinLines', false);
function thinCtx(ctx) {
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'lineWidth'); if (!d) return;
  Object.defineProperty(ctx, 'lineWidth', {configurable:true, get() { return d.get.call(this); }, set(v) { let s = 1; try { const m = this.getTransform(); s = Math.sqrt(Math.abs(m.a*m.d - m.b*m.c)) || 1; } catch {} d.set.call(this, Math.min(+v || 0, 0.9 / s) || 0.9 / s); }});
}
/* render rect (sheet points; null = whole page) at scale s, or so that its longest side is maxSide px */
async function renderPdf(assetId, pageNo, rect, {scale, maxSide = 4096, off = null, thin = false} = {}) {
  const pdf = await pdfDoc(assetId), page = await pdf.getPage(Math.min(Math.max(1, pageNo || 1), pdf.numPages)), vp1 = page.getViewport({scale:1});
  const r = rect || [0, 0, vp1.width, vp1.height], w = Math.max(1, r[2]-r[0]), h = Math.max(1, r[3]-r[1]);
  let s = scale || maxSide / Math.max(w, h); if (w*h*s*s > MAXPX) s = Math.sqrt(MAXPX/(w*h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w*s)); c.height = Math.max(1, Math.round(h*s));
  const ctx = c.getContext('2d', {willReadFrequently:true}); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); if (thin) thinCtx(ctx);
  let ocp = null; if (off?.size) { const cfg = await pdf.getOptionalContentConfig(); for (const [id] of cfg) cfg.setVisibility(id, !off.has(id), false); ocp = Promise.resolve(cfg); }
  await page.render({canvasContext:ctx, viewport:page.getViewport({scale:s, offsetX:-r[0]*s, offsetY:-r[1]*s}), ...(ocp ? {optionalContentConfigPromise:ocp} : {})}).promise;
  return {canvas:c, scale:s, w:vp1.width, h:vp1.height};
}
/* lines only: paper turns see-through, ink keeps its colour (or turns red) */
const hexRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); const n = m ? parseInt(m[1], 16) : 0xe11d48; return [n >> 16, (n >> 8) & 255, n & 255]; };
function tint(c, mode, color) {
  if (mode === 'paper') return c; const [cr, cg, cb] = hexRgb(color);
  const x = c.getContext('2d', {willReadFrequently:true}), im = x.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];
    d[i+3] = Math.min(255, (255 - lum) * 2.4);
    if (mode === 'red') { d[i] = cr; d[i+1] = cg; d[i+2] = cb; }
  }
  x.putImageData(im, 0, 0); return c;
}

/* ---------- scale text ---------- */
const PT_M = 0.0254/72;
const fracNum = s => String(s).trim().split(/\s+/).reduce((a, p) => { const [n, d] = p.split('/'); return a + (d ? +n/+d : +n); }, 0);
function parseScale(s) {
  s = String(s || '').replace(/[″“”]/g, '"').replace(/[′‘’]/g, "'").trim(); if (!s) return null;
  let m = s.match(/^1\s*:\s*([\d.]+)$/); if (m) return +m[1] > 0 ? +m[1] : null;
  m = s.match(/^([\d\s\/.]+)"?\s*=\s*([\d.]+)\s*'\s*(?:-?\s*([\d\s\/.]+)\s*"?)?$/);
  if (m) { const paper = fracNum(m[1]), real = +m[2]*12 + (m[3] ? fracNum(m[3]) : 0); return paper > 0 && real > 0 ? real/paper : null; }
  return null;
}
const IMP = [[1/32,'1/32"'],[1/16,'1/16"'],[3/32,'3/32"'],[1/8,'1/8"'],[3/16,'3/16"'],[1/4,'1/4"'],[3/8,'3/8"'],[1/2,'1/2"'],[3/4,'3/4"'],[1,'1"'],[1.5,'1 1/2"'],[3,'3"'],[6,'6"'],[12,'12"']];
function scaleText(k) { // k = metres per sheet point
  const R = k / PT_M, per = 12 / R, near = IMP.reduce((a, b) => Math.abs(Math.log(b[0]/per)) < Math.abs(Math.log(a[0]/per)) ? b : a);
  const off = Math.abs(near[0]/per - 1);
  return '1:' + (R >= 100 ? R.toFixed(1) : R.toFixed(2)) + (off < 0.03 ? ' (' + (off < 0.002 ? '' : '≈ ') + near[1] + " = 1'-0\")" : '');
}

/* ---------- alignment maths ---------- */
const cMul = (a, b) => [a[0]*b[0] - a[1]*b[1], a[0]*b[1] + a[1]*b[0]];
const cSub = (a, b) => [a[0]-b[0], a[1]-b[1]];
const cDiv = (a, b) => { const q = b[0]*b[0] + b[1]*b[1]; return [(a[0]*b[0] + a[1]*b[1])/q, (a[1]*b[0] - a[0]*b[1])/q]; };
const toIfc = p => p.clone().applyMatrix4(anchor.clone().invert());
const dirToIfc = n => n.clone().transformDirection(anchor.clone().invert());
/* sPts: sheet points [x,y]; mPts / nrm: model points and face normals in IFC coordinates; R: known scale (1:R) or null */
function solveAlign(kind, sPts, mPts, nrm, R) {
  let O, U, Vv, N;
  if (kind === 'plan') { O = new THREE.Vector3(0, mPts[0].y, 0); U = new THREE.Vector3(1,0,0); Vv = new THREE.Vector3(0,0,-1); N = new THREE.Vector3(0,1,0); }
  else {
    Vv = new THREE.Vector3(0,1,0);
    const face = nrm[0].clone().setY(0), d = mPts.length > 1 ? mPts[1].clone().sub(mPts[0]).setY(0) : new THREE.Vector3();
    if (d.length() > 0.05 * (mPts.length > 1 ? mPts[1].distanceTo(mPts[0]) : 1) && d.length() > 1e-3) {
      U = d.normalize();
      if (face.length() > 0.3) { if (U.clone().cross(Vv).dot(face) < 0) U.negate(); }
      else if (sPts[1][0] < sPts[0][0]) U.negate();
    } else {
      if (face.length() < 0.3) throw new Error('Click on a vertical face of the model, or pick two points side by side');
      face.normalize(); U = Vv.clone().cross(face);
    }
    N = U.clone().cross(Vv).normalize(); O = new THREE.Vector3(mPts[0].x, 0, mPts[0].z);
  }
  const w = mPts.map(P => { const q = P.clone().sub(O); return [q.dot(U), q.dot(Vv)]; }), z = sPts.map(([x, y]) => [x, -y]);
  let c;
  if (z.length > 1 && !R) {
    const dz = cSub(z[1], z[0]), dw = cSub(w[1], w[0]);
    if (Math.hypot(...dz) < 1e-6 || Math.hypot(...dw) < 1e-6) throw new Error('The two points are the same — pick two points far apart');
    c = kind === 'vert' ? [(dw[0]*dz[0] + dw[1]*dz[1]) / (dz[0]*dz[0] + dz[1]*dz[1]), 0] : cDiv(dw, dz);
  } else c = [R * PT_M, 0];
  if (c[0] <= 0 && kind === 'vert') throw new Error('Those points run opposite ways on the sheet and the model — check the order');
  const t = z.length > 1 && !R ? (() => { const a = cSub(w[0], cMul(c, z[0])), b = cSub(w[1], cMul(c, z[1])); return [(a[0]+b[0])/2, (a[1]+b[1])/2]; })() : cSub(w[0], cMul(c, z[0]));
  const err = z.length > 1 ? Math.hypot(...cSub(cSub(w[1], cMul(c, z[1])), t)) : 0;
  return {kind, O:O.toArray(), U:U.toArray(), V:Vv.toArray(), N:N.toArray(), c, t, err};
}
function sheetMatrix(al, lift = 0) { // sheet (x, −y, 0) → IFC coordinates
  const U = V(al.U), Vv = V(al.V), N = V(al.N), [a, b] = al.c, [tx, ty] = al.t, k = Math.hypot(a, b);
  const e1 = U.clone().multiplyScalar(a).addScaledVector(Vv, b), e2 = U.clone().multiplyScalar(-b).addScaledVector(Vv, a), e3 = N.clone().multiplyScalar(k);
  return new THREE.Matrix4().makeBasis(e1, e2, e3).setPosition(V(al.O).addScaledVector(U, tx).addScaledVector(Vv, ty).addScaledVector(N, lift));
}
const sheetWorld = (al, lift = 0) => anchor.clone().multiply(sheetMatrix(al, lift));

/* ---------- state ---------- */
let sheetDocs = [], sheetsOn = new Set(store.get('sheetsOn', [])), sheetOpen = null, sheetEdit = null, sheetVerPick = {}, sheetPick = null;
const sheetObjs = new Map(), sheetGroup = new THREE.Group(); scene.add(sheetGroup);
const sheetVer = s => verOf(s, sheetVerPick[s.id]);
const sheetShow = s => ({opacity:0.85, mode:'red', top:true, ...(s.show || {})});
const sheetLabel = s => s.name || s.number || 'Sheet';
const sheetRect = s => { const v = sheetVer(s); return s.crop || [0, 0, v?.w || 612, v?.h || 792]; };
function saveSheetsOn() { store.set('sheetsOn', [...sheetsOn]); }

function dropSheetObj(id) { const o = sheetObjs.get(id); if (!o) return; if (o.mesh) { sheetGroup.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.map?.dispose(); o.mesh.material.dispose(); } sheetObjs.delete(id); }
function placeSheet(o, s) {
  const sh = sheetShow(s), m = o.mesh; if (!m) return;
  m.matrix.copy(sheetWorldL(s, s.align.kind === 'plan' ? 0.004 : 0.002)); m.matrixWorldNeedsUpdate = true;
  m.material.opacity = Math.max(0.05, Math.min(1, +sh.opacity || 0.85)); m.material.depthTest = !sh.top; m.renderOrder = sh.top ? 990 : 1; m.material.needsUpdate = true;
}
async function buildSheetObj(s, o) {
  const v = sheetVer(s), r = sheetRect(s);
  try {
    const maxSide = Math.min(renderer.capabilities.maxTextureSize || 4096, 8192);
    const {canvas} = await sheetPaint(v, r, {maxSide}, sheetShow(s), false);
    if (sheetObjs.get(s.id) !== o) return;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const w = r[2]-r[0], h = r[3]-r[1], g = new THREE.PlaneGeometry(w, h); g.translate(r[0] + w/2, -(r[1] + h/2), 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({map:tex, transparent:true, depthWrite:false, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}));
    m.matrixAutoUpdate = false; m.userData.sheet = s.id; o.mesh = m; o.loading = false; sheetGroup.add(m);
    placeSheet(o, sheetDocs.find(x => x.id === s.id) || s); redraw(); renderSheets();
  } catch (err) { if (sheetObjs.get(s.id) === o) { o.loading = false; o.err = err.message; } toast('Could not draw ' + sheetLabel(s) + ': ' + err.message); renderSheets(); }
}
function sheets3D() {
  const want = anchor ? sheetDocs.filter(s => sheetsOn.has(s.id) && s.align && sheetVer(s)) : [];
  for (const id of [...sheetObjs.keys()]) if (!want.some(s => s.id === id)) dropSheetObj(id);
  for (const s of want) {
    const v = sheetVer(s), sh = sheetShow(s), key = [v.assetId, v.page, sheetRect(s).join(','), sh.mode, sh.mode === 'red' ? sh.color || '' : '', JSON.stringify(sh.lys || [])].join('|');
    let o = sheetObjs.get(s.id);
    if (o && o.key === key) { placeSheet(o, s); continue; }
    if (o) dropSheetObj(s.id);
    o = {key, loading:true, mesh:null}; sheetObjs.set(s.id, o); buildSheetObj(s, o);
  }
  redraw();
}
function sheetBoxWorld(s) {
  const r = sheetRect(s), M = sheetWorldL(s), b = new THREE.Box3();
  for (const [x, y] of [[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]]) b.expandByPoint(new THREE.Vector3(x, -y, 0).applyMatrix4(M));
  return b;
}
function goToSheet(s) {
  if (!anchor || !s.align) return toast('Open the model and align the sheet first');
  const b = sheetBoxWorld(s);
  fitBox(b, s.align.kind === 'plan' ? new THREE.Vector3(0, 1, 1e-4) : V(s.align.N).transformDirection(anchor));
}
function cutAtSheet(s) {
  if (!anchor || !s.align) return;
  const M = sheetWorldL(s), P0 = new THREE.Vector3().setFromMatrixPosition(M);
  if (s.align.kind === 'plan') { addSection('top', [0,-1,0], -(P0.y + 1.2192), 'Plan cut · ' + sheetLabel(s)); toast("Model cut 4'-0\" above the sheet — drag its slider in Sections to move it"); }
  else { const n = V(s.align.N).transformDirection(anchor).negate(); addSection('face', n.toArray(), n.dot(P0) - 0.01, 'Sheet cut · ' + sheetLabel(s)); toast('Model cut at the sheet plane — use Flip in Sections to keep the other side'); }
}
const shSaveT = {};
function saveSheet(s, data, quiet) {
  if (!ensureDb()) return Promise.resolve();
  clearTimeout(shSaveT[s.id]);
  return db.doc('sheets/' + s.id).update({...data, updatedAt:nowISO()}).catch(err => { if (!quiet) toast('Could not save: ' + err.message); });
}
function saveSheetLater(s, data) { Object.assign(s, data); clearTimeout(shSaveT[s.id]); shSaveT[s.id] = setTimeout(() => saveSheet(s, data, true), 700); }

/* ---------- upload ---------- */
async function guessNumber(page, vp) {
  try {
    const tc = await page.getTextContent(); let best = null;
    for (const it of tc.items) {
      const t = (it.str || '').trim(); if (!/^[A-Z]{1,4}[-.]?\d{1,4}(\.\d{1,3})?[A-Z]?$/.test(t)) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]), size = Math.hypot(it.transform[2], it.transform[3]);
      const score = size * (x > vp.width*0.55 ? 2 : 1) * (y > vp.height*0.55 ? 2 : 1);
      if (!best || score > best.score) best = {t, score};
    }
    return best?.t || '';
  } catch { return ''; }
}
async function addSheets(f, target) {
  const msg = $('shmsg');
  try {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') throw new Error('That is not a PDF');
    if (f.size > 32*1024*1024) throw new Error('Over 32 MB — too large to store');
    if (!db || !assets) throw new Error('Saving needs edit access');
    msg.textContent = 'Reading ' + f.name + '…';
    const buf = new Uint8Array(await f.arrayBuffer()), lib = await pdfLib(), pdf = await lib.getDocument({data:buf.slice(), isEvalSupported:false, useSystemFonts:true}).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 200); i++) { const p = await pdf.getPage(i), vp = p.getViewport({scale:1}); pages.push({i, w:vp.width, h:vp.height, no: await guessNumber(p, vp)}); }
    msg.textContent = 'Uploading ' + f.name + '…';
    const a = await assets.upload(new Blob([buf], {type:'application/pdf'})); bufCache.set(a.id, buf); pdfDocs.set(a.id, Promise.resolve(pdf));
    const base = {assetId:a.id, fileName:f.name, rev:(f.name.match(/Rev\s*\d+/i) || [''])[0].replace(/\s+/, '') || null, sizeBytes:f.size, addedAt:nowISO()};
    if (target) {
      const vs = versionsOf(target), last = vs[vs.length-1], pg = pages.find(p => p.no && target.number && p.no.toLowerCase() === target.number.toLowerCase()) || pages.find(p => p.i === (pages.length > 1 ? +($('shpage')?.value || last?.page || 1) : 1)) || pages[0];
      await db.doc('sheets/' + target.id).update({versions:[...vs, {n:(last?.n || 0) + 1, ...base, page:pg.i, w:pg.w, h:pg.h}], updatedAt:nowISO()});
      delete sheetVerPick[target.id]; msg.textContent = ''; toast('Saved as V' + ((last?.n || 0) + 1) + ' of ' + sheetLabel(target) + (pages.length > 1 ? ' (page ' + pg.i + ')' : '') + ' — alignment kept'); return;
    }
    const project = $('shtarget').value || UNSORTED, stem = f.name.replace(/\.pdf$/i, '').replace(/[_ -]*Rev\s*\d+$/i, '');
    let made = 0, revs = 0;
    for (const pg of pages) {
      const same = pg.no && sheetDocs.find(s => (s.project || UNSORTED) === project && s.number && s.number.toLowerCase() === pg.no.toLowerCase());
      if (same) { const vs = versionsOf(same); await db.doc('sheets/' + same.id).update({versions:[...vs, {n:vs[vs.length-1].n + 1, ...base, page:pg.i, w:pg.w, h:pg.h}], updatedAt:nowISO()}); delete sheetVerPick[same.id]; revs++; }
      else { await db.doc('sheets/' + uid('s-')).set({name:pg.no || stem + (pages.length > 1 ? ' p' + pg.i : ''), number:pg.no || '', project, versions:[{n:1, ...base, page:pg.i, w:pg.w, h:pg.h}], align:null, crop:null, show:{opacity:0.85, mode:'red', top:true}, addedAt:base.addedAt, updatedAt:base.addedAt}); made++; }
    }
    msg.textContent = '';
    toast([made ? made + ' new sheet' + (made === 1 ? '' : 's') : '', revs ? revs + ' new revision' + (revs === 1 ? '' : 's') + ' (alignment kept)' : ''].filter(Boolean).join(', ') + ' in ' + project + (pdf.numPages > 200 ? ' — only the first 200 pages were added' : ''));
  } catch (err) { msg.textContent = 'Could not add the PDF: ' + err.message; }
}

/* ---------- Sheets tab ---------- */
function renderSheets() {
  const p = $('p-sheets'); if (!p || p.hidden) return;
  if (document.activeElement?.closest?.('#p-sheets .shctl input[type=text], #p-sheets .edit')) return;
  const names = projectNames(), cur = active?.doc.project, tgt = $('shtarget')?.value || store.get('shtarget', cur || '');
  const projs = [...new Set([...(cur ? [cur] : []), ...names, ...sheetDocs.map(s => s.project || UNSORTED)])];
  let h = '<div class="drop" id="shdrop">Drop a PDF sheet set here or <label class="f" for="shfile">choose a file</label> → <select id="shtarget" aria-label="Add sheets to project" style="width:auto;padding:2px 6px;font-size:13px">' + (projs.length ? projs : [UNSORTED]).map(n => '<option' + (n === tgt ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><input id="shfile" type="file" accept=".pdf,application/pdf" hidden><div id="shmsg"></div></div>';
  if (!sheetDocs.length) h += '<p class="mute">Add a PDF of your plans, sections or elevations. Each page becomes a sheet you can line up with the model by clicking two matching points, then show over the model like an overlay. A sheet with the same number added later becomes its next revision and keeps the alignment.</p>';
  if (sheetDocs.length && !views.length) h += '<p class="mute">Open a model to show aligned sheets over it.</p>';
  for (const pr of projs) {
    const ss = sheetDocs.filter(s => (s.project || UNSORTED) === pr); if (!ss.length) continue;
    h += '<h3>' + esc(pr) + (pr === cur ? ' <span class="mute">· open model</span>' : '') + '</h3>';
    for (const s of ss) {
      const v = sheetVer(s), vs = versionsOf(s), o = sheetObjs.get(s.id), on = sheetsOn.has(s.id), sh = sheetShow(s);
      const state = !s.align ? 'not aligned' : o?.loading && on ? 'drawing…' : o?.err && on ? 'could not draw' : s.align.kind === 'plan' ? 'plan' : 'section / elevation';
      h += '<div class="shrow' + (sheetOpen === s.id ? ' cur' : '') + '" data-sh="' + esc(s.id) + '"><input type="checkbox" data-sa="on"' + (on ? ' checked' : '') + (s.align ? '' : ' disabled') + ' aria-label="Show over the model" title="' + (s.align ? 'Show over the model' : 'Align it first') + '">' +
        '<button class="op" data-sa="open"><b>' + esc(sheetLabel(s)) + '<span class="ver">V' + (v?.n || 1) + '</span>' + (v && v !== tipOf(s) ? ' <span class="mute">(older)</span>' : '') + '</b><span>' + esc([s.number && s.number !== s.name ? s.number : '', state, v?.rev ? 'file ' + v.rev : '', vs.length > 1 ? vs.length + ' revisions' : ''].filter(Boolean).join(' · ')) + '</span></button>' +
        '<button data-sa="align" title="Line the sheet up with the model">' + (s.align ? 'Re-align' : 'Align') + '</button><button class="ic" data-sa="edit" title="Name, revisions, delete">⋯</button></div>';
      if (sheetOpen === s.id && s.align) {
        const k = Math.hypot(...s.align.c);
        h += '<div class="shctl" data-sh="' + esc(s.id) + '">' +
          '<div class="shsec"><b>Display</b><label>Opacity <input type="range" min="5" max="100" value="' + Math.round(sh.opacity*100) + '" data-sa="op"></label>' +
          '<div class="row"><select data-sa="mode2" aria-label="Line colours" style="flex:1 1 130px"><option value="red"' + (sh.mode === 'red' ? ' selected' : '') + '>One colour</option><option value="lines"' + (sh.mode === 'lines' ? ' selected' : '') + '>Original colours</option><option value="paper"' + (sh.mode === 'paper' ? ' selected' : '') + '>Paper</option></select>' +
          (sh.mode === 'red' ? '<input type="color" data-sa="col" value="' + esc(sh.color || '#e11d48') + '" title="Line colour" aria-label="Line colour">' : '') + '<label class="chk"><input type="checkbox" data-sa="top"' + (sh.top ? ' checked' : '') + '> Draw on top</label></div></div>' +
          '<div class="shsec"><b>Layers</b>' + layersHtml(s) + '</div>' +
          '<div class="shsec"><b>Position</b>' + (s.align.kind === 'plan' ? (shLinked(s) ? '<div class="row"><span class="mute" style="flex:1 1 120px">Height follows the section “' + esc(shLinked(s).name) + '”</span><button disabled>−</button><button disabled>＋</button><button disabled>Pick height</button></div>' : '<div class="row"><span class="mute" style="flex:1 1 120px">Sheet height ' + esc(fmtLen(s.align.O[1], true)) + '</span><button data-sa="dn" title="Lower">−</button><button data-sa="up" title="Raise">＋</button><button data-sa="hgt" title="Click the model to set the sheet height">Pick height</button></div>') : '') +
          '<div class="row"><button data-sa="go">Go to sheet</button><button data-sa="cut" title="Add a section plane at the sheet; the sheet moves with it">Section here</button><button data-sa="tintc" title="Sheet in one colour, model as blue lines">Compare colours</button><button data-sa="crop">Crop…</button></div>' +
          '<label class="rbl">Moves with section ' + linkSel(s, 'data-sa="lnk"') + '</label></div>' +
          '<div class="shsec"><b>Scale and measuring</b><p class="mute" style="margin:2px 0">Scale ' + esc(scaleText(k)) + (s.align.err > 0.0005 ? ' · fit error ' + esc(fmtLen(s.align.err)) : '') + (s.align.ref ? ' · aligned on ' + esc(docs.find(d => d.id === s.align.ref)?.name || 'a model') : '') + (s.alignScale ? ' · fixed at ' + esc(s.alignScale) : '') + '</p>' +
          '<div class="row"><button data-sa="meas">Measure</button><button data-sa="cal">Calibrate</button><button data-sa="twod">Open in 2D</button></div></div>' +
          '<div class="row"><button data-sa="close">Close</button></div></div>';
      } else if (sheetOpen === s.id) h += '<div class="shctl" data-sh="' + esc(s.id) + '"><p class="mute">Not aligned yet. Press Align, click two points on the sheet that you can also find in the model (grid intersections work best), then click the same two points in the model.</p>' +
          '<div class="shsec"><b>Layers</b>' + layersHtml(s) + '</div><div class="row"><button data-sa="meas">Measure</button><button data-sa="cal">Calibrate</button><button data-sa="twod">Open in 2D</button><button data-sa="close">Close</button></div></div>';
      if (sheetEdit === s.id) {
        h += '<div class="edit" data-she="' + esc(s.id) + '"><label for="shn">Name</label><input id="shn" value="' + esc(s.name || '') + '"><label for="shno">Sheet number (new PDFs with this number become revisions)</label><input id="shno" value="' + esc(s.number || '') + '">' +
          '<label for="shp">Project</label><select id="shp">' + projs.map(n => '<option' + (n === (s.project || UNSORTED) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
          '<div class="row"><button data-sa="esave">Save</button><button data-sa="eclose">Close</button><button class="danger" data-sa="edel">Delete sheet</button></div><label>Revisions</label>' +
          vs.slice().reverse().map(x => '<div class="vrow" data-n="' + x.n + '"><b>V' + x.n + '</b><span>' + esc([fmtDate(x.addedAt), fmtSize(x.sizeBytes), x.rev ? 'file ' + x.rev : '', x.fileName, 'page ' + (x.page || 1)].filter(Boolean).join(' · ')) + '</span><button data-sa="vshow">' + (x === v ? 'Showing' : 'Show') + '</button></div>').join('') +
          '<div class="row" style="margin-top:6px"><label class="f" style="font-size:13px;color:var(--ink);text-decoration:underline;cursor:pointer" for="shvfile">Upload new revision…</label><input id="shvfile" type="file" accept=".pdf,application/pdf" hidden><label class="mute">Page <input id="shpage" type="number" min="1" value="' + (tipOf(s)?.page || 1) + '" style="width:70px;padding:3px 6px;font-size:14px"></label></div><span class="mute">The alignment and crop carry over to the new revision.</span></div>';
      }
    }
  }
  p.innerHTML = h;
  $('shfile').onchange = e => e.target.files[0] && addSheets(e.target.files[0]);
  $('shtarget').onchange = () => store.set('shtarget', $('shtarget').value);
  const vf = $('shvfile'); if (vf) vf.onchange = e => { const s = sheetDocs.find(x => x.id === sheetEdit); if (s && e.target.files[0]) addSheets(e.target.files[0], s); };
}
const sheetOf = t => { const el = t.closest?.('[data-sh],[data-she]'), id = el?.dataset.sh || el?.dataset.she; return id ? sheetDocs.find(s => s.id === id) : null; };
$('p-sheets').addEventListener('click', e => {
  const t = e.target.closest('button') || e.target, a = t.dataset?.sa, s = a && sheetOf(t); if (!s) return;
  if (a === 'open') { sheetOpen = sheetOpen === s.id ? null : s.id; if (sheetOpen && s.align && !sheetsOn.has(s.id) && views.length) { sheetsOn.add(s.id); saveSheetsOn(); sheets3D(); } return renderSheets(); }
  if (a === 'align') return openSheetDlg(s, 'align');
  if (a === 'crop') return openSheetDlg(s, 'crop');
  if (a === 'edit') { sheetEdit = sheetEdit === s.id ? null : s.id; return renderSheets(); }
  if (a === 'eclose') { sheetEdit = null; return renderSheets(); }
  if (a === 'esave') { const d = {name:$('shn').value.trim() || s.name, number:$('shno').value.trim(), project:$('shp').value}; sheetEdit = null; saveSheet(s, d).then(() => toast('Saved')); return; }
  if (a === 'edel') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again to delete'; return; } if (!ensureDb()) return; sheetsOn.delete(s.id); saveSheetsOn(); sheetEdit = null; db.doc('sheets/' + s.id).delete().then(() => toast('Sheet deleted')).catch(err => toast(err.message)); return; }
  if (a === 'vshow') { const n = +t.closest('.vrow').dataset.n; if (n === tipOf(s).n) delete sheetVerPick[s.id]; else sheetVerPick[s.id] = n; sheets3D(); return renderSheets(); }
  if (a === 'go') return goToSheet(s);
  if (a === 'cut') return cutAtSheet(s);
  if (a === 'tintc') { saveSheet(s, {show:{...sheetShow(s), mode:'red', top:true}}); setAppear('blue'); return; }
  if (a === 'up' || a === 'dn') { const st = units === 'mm' || units === 'm' ? 0.01 : 0.0254, O = [...s.align.O]; O[1] += a === 'up' ? st : -st; saveSheetLater(s, {align:{...s.align, O}}); sheets3D(); return renderSheets(); }
  if (a === 'hgt') { if (!views.length) return toast('Open the model first'); return startSheetPick({s, need:1, what:'the height to put the sheet at (for example the top of the floor slab)', done:sp => { const O = [...s.align.O]; O[1] = toIfc(sp.pts[0]).y; saveSheet(s, {align:{...s.align, O}}); }}); }
});
$('p-sheets').addEventListener('input', e => {
  const t = e.target, a = t.dataset.sa, s = a && sheetOf(t); if (!s) return;
  if (a === 'op') { saveSheetLater(s, {show:{...sheetShow(s), opacity:+t.value/100}}); sheets3D(); }
});
$('p-sheets').addEventListener('change', e => {
  const t = e.target, a = t.dataset.sa, s = a && sheetOf(t); if (!s) return;
  if (a === 'on') { t.checked ? sheetsOn.add(s.id) : sheetsOn.delete(s.id); saveSheetsOn(); sheets3D(); renderSheets(); if (t.checked && !views.length) toast('Open a model to see the sheet over it'); }
  else if (a === 'mode') saveSheet(s, {show:{...sheetShow(s), mode:t.value}});
  else if (a === 'top') saveSheet(s, {show:{...sheetShow(s), top:t.checked}});
});
$('p-sheets').addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); $('shdrop')?.classList.add('hot'); } });

/* ---------- picking points in the model for a sheet ---------- */
function startSheetPick(sp) {
  setMeasure(null); sheetPick = {pts:[], nrm:[], ...sp};
  cv.classList.add('picking'); controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; ['sel','orb','pan'].forEach(k => $('m-'+k).classList.remove('on'));
  sheetPickBanner();
}
function sheetPickBanner() {
  const b = $('shpick'); if (!sheetPick) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = '<span>' + esc(sheetLabel(sheetPick.s)) + ': click ' + (sheetPick.need > 1 ? '<b>point ' + (sheetPick.pts.length + 1) + ' of ' + sheetPick.need + '</b> in the model, the same spot as on the sheet' : esc(sheetPick.what)) + '. It snaps to corners and edges; drag to orbit.</span><button id="shpickx">Cancel</button>';
  $('shpickx').onclick = () => stopSheetPick(true);
}
function stopSheetPick(cancel) { const sp = sheetPick; sheetPick = null; cv.classList.remove('picking'); clearGroup(tmpGroup); setMode(navMode); sheetPickBanner(); redraw(); if (cancel && sp?.cancel) sp.cancel(); }
function sheetPickPreview(s) {
  clearGroup(tmpGroup); if (!sheetPick) return redraw();
  sheetPick.pts.forEach(p => tmpGroup.add(dot(p)));
  if (s) tmpGroup.add(dot(s.p, s.kind === 'face' ? ringTex : dotTex, s.kind === 'vertex' ? 9 : 7));
  redraw();
}
function sheetPickClick(x, y) {
  const s = snapAt(x, y); if (!s) return toast('Click on the model');
  sheetPick.pts.push(s.p.clone()); sheetPick.nrm.push(s.n.clone());
  if (sheetPick.pts.length >= sheetPick.need) { const sp = sheetPick; stopSheetPick(); try { sp.done(sp); } catch (err) { toast(err.message); } return; }
  sheetPickBanner(); sheetPickPreview(s);
}
let shHoverT = 0;
cv.addEventListener('pointermove', e => { if (!sheetPick || e.buttons) return; const xy = [e.clientX, e.clientY]; cancelAnimationFrame(shHoverT); shHoverT = requestAnimationFrame(() => sheetPickPreview(snapAt(...xy))); });

/* ---------- sheet window: pick sheet points, crop ---------- */
const SD = {s:null, mode:'align', base:null, patch:null, z:1, ox:0, oy:0, pts:[], crop:null, drag:null, job:0, hiT:0};
const sdc = $('shcv'), sdx = sdc.getContext('2d');
async function openSheetDlg(s, mode) {
  const v = sheetVer(s); if (!v) return toast('This sheet has no file');
  Object.assign(SD, {s, mode, base:null, patch:null, pts:(s.align?.s || []).map(p => [...p]), crop:s.crop ? [...s.crop] : null, drag:null});
  $('shdt').textContent = sheetLabel(s) + ' · V' + v.n;
  $('shkind').value = s.align?.kind || 'plan'; $('shscale').value = s.alignScale || '';
  sdMode(mode); $('shdlg').showModal(); sdSize(); sdHint('Loading the sheet…');
  try {
    SD.base = await renderPdf(v.assetId, v.page, null, {maxSide:4096, thin:thinLines});
    if (SD.s !== s) return;
    sdFit(); sdHint();
  } catch (err) { sdHint('Could not open the PDF: ' + err.message); }
}
function sdMode(m) { SD.mode = m; $('sh-al').classList.toggle('on', m === 'align'); $('sh-cr').classList.toggle('on', m === 'crop'); $('shalign').hidden = m !== 'align'; $('shcropb').hidden = m !== 'crop'; sdHint(); sdDraw(); }
function sdHint(t) {
  if (!t) {
    const R = parseScale($('shscale').value);
    if (SD.mode === 'crop') t = 'Drag a box around the part of the sheet to show over the model, to leave out the title block and borders. Right-drag pans, scroll zooms.';
    else if (!SD.pts.length) t = 'Click point 1 on the sheet: something you can also click in the model, like a grid intersection or a wall corner. Scroll to zoom in for accuracy, drag to pan.';
    else if (SD.pts.length === 1) t = R ? 'With the scale set, one point is enough — press "Pick in model", or click point 2 for a check. ' + ($('shkind').value === 'vert' ? 'In the model, click the point on the face the drawing looks at.' : 'One point assumes the sheet is not rotated against the model.') : 'Now click point 2, far from point 1, for example the opposite grid intersection.';
    else t = 'Both points set (click again to move the nearest one). Press "Pick in model" and click the same two points in the model.';
  }
  $('shhint').textContent = t;
  const R = parseScale($('shscale').value);
  $('shnext').disabled = !(SD.pts.length >= 2 || (SD.pts.length === 1 && R));
  $('shscale').classList.toggle('bad', !!$('shscale').value.trim() && !R);
}
function sdSize() { const r = $('shwrap').getBoundingClientRect(), d = devicePixelRatio || 1; sdc.width = Math.max(1, Math.round(r.width*d)); sdc.height = Math.max(1, Math.round(r.height*d)); sdc.style.width = r.width + 'px'; sdc.style.height = r.height + 'px'; sdDraw(); }
function sdFit() { if (!SD.base) return; const r = $('shwrap').getBoundingClientRect(); SD.z = Math.min(r.width/SD.base.w, r.height/SD.base.h) * 0.96; SD.ox = (r.width - SD.base.w*SD.z)/2; SD.oy = (r.height - SD.base.h*SD.z)/2; SD.patch = null; sdDraw(); }
const sdToPt = (cx, cy) => { const r = sdc.getBoundingClientRect(); return [(cx - r.left - SD.ox)/SD.z, (cy - r.top - SD.oy)/SD.z]; };
const sdToPx = ([x, y]) => [x*SD.z + SD.ox, y*SD.z + SD.oy];
function sdDraw(noHi) {
  const d = devicePixelRatio || 1, x = sdx; x.setTransform(1,0,0,1,0,0); x.clearRect(0, 0, sdc.width, sdc.height);
  if (!SD.base) return;
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.setTransform(d*SD.z/SD.base.scale, 0, 0, d*SD.z/SD.base.scale, d*SD.ox, d*SD.oy); x.drawImage(SD.base.canvas, 0, 0);
  const P = SD.patch; if (P && P.z === SD.z) { x.setTransform(d*SD.z/P.scale, 0, 0, d*SD.z/P.scale, d*(SD.ox + P.r[0]*SD.z), d*(SD.oy + P.r[1]*SD.z)); x.drawImage(P.canvas, 0, 0); }
  x.setTransform(d, 0, 0, d, 0, 0);
  const cr = SD.drag?.crop || SD.crop;
  if (cr) { const [a, b] = sdToPx([cr[0], cr[1]]), [c2, d2] = sdToPx([cr[2], cr[3]]); x.fillStyle = 'rgba(6,34,46,.35)'; x.beginPath(); x.rect(0, 0, sdc.width/d, sdc.height/d); x.rect(a, b, c2-a, d2-b); x.fill('evenodd'); x.strokeStyle = '#ff2e7e'; x.lineWidth = 2; x.setLineDash([6,4]); x.strokeRect(a, b, c2-a, d2-b); x.setLineDash([]); }
  if (SD.mode === 'align') SD.pts.forEach((p, i) => {
    const [px, py] = sdToPx(p); x.strokeStyle = '#ff2e7e'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px-14, py); x.lineTo(px-4, py); x.moveTo(px+4, py); x.lineTo(px+14, py); x.moveTo(px, py-14); x.lineTo(px, py-4); x.moveTo(px, py+4); x.lineTo(px, py+14); x.stroke();
    x.beginPath(); x.arc(px, py, 6, 0, 7); x.stroke();
    x.fillStyle = '#ff2e7e'; x.beginPath(); x.roundRect(px+8, py-28, 22, 20, 6); x.fill(); x.fillStyle = '#fff'; x.font = '600 12px Inter, sans-serif'; x.fillText(String(i+1), px+15, py-14);
  });
  if (!noHi) { clearTimeout(SD.hiT); SD.hiT = setTimeout(sdHiRes, 220); }
}
/* when zoomed past the base image, render just the visible part sharp */
async function sdHiRes() {
  if (!SD.base || !$('shdlg').open) return;
  const d = devicePixelRatio || 1, need = SD.z*d; if (need <= SD.base.scale*1.05) { SD.patch = null; return; }
  const r = sdc.getBoundingClientRect(), a = sdToPt(r.left, r.top), b = sdToPt(r.right, r.bottom);
  const rect = [Math.max(0, a[0]), Math.max(0, a[1]), Math.min(SD.base.w, b[0]), Math.min(SD.base.h, b[1])]; if (rect[2] <= rect[0] || rect[3] <= rect[1]) return;
  const job = ++SD.job, z = SD.z, v = sheetVer(SD.s);
  try { const out = await renderPdf(v.assetId, v.page, rect, {scale:need, thin:thinLines}); if (job === SD.job && z === SD.z) { SD.patch = {canvas:out.canvas, scale:out.scale, r:rect, z}; sdDraw(true); } } catch {}
}
sdc.addEventListener('wheel', e => {
  e.preventDefault(); if (!SD.base) return;
  const r = sdc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, px = e.deltaMode === 1 ? e.deltaY*33 : e.deltaY;
  const f = Math.exp(-Math.max(-300, Math.min(300, px)) * 0.0022), z = Math.max(0.05, Math.min(SD.z*f, 400));
  SD.ox = mx - (mx - SD.ox) * z/SD.z; SD.oy = my - (my - SD.oy) * z/SD.z; SD.z = z; sdDraw();
}, {passive:false});
sdc.addEventListener('contextmenu', e => e.preventDefault());
sdc.addEventListener('pointerdown', e => {
  if (!SD.base) return; sdc.setPointerCapture(e.pointerId);
  const pan = e.button !== 0 || SD.mode !== 'crop';
  SD.drag = {x:e.clientX, y:e.clientY, ox:SD.ox, oy:SD.oy, pan, moved:false, btn:e.button, p0:sdToPt(e.clientX, e.clientY)};
});
sdc.addEventListener('pointermove', e => {
  const g = SD.drag; if (!g) return;
  if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4) g.moved = true; if (!g.moved) return;
  if (g.pan) { SD.ox = g.ox + e.clientX - g.x; SD.oy = g.oy + e.clientY - g.y; }
  else { const p = sdToPt(e.clientX, e.clientY), cl = q => [Math.max(0, Math.min(SD.base.w, q[0])), Math.max(0, Math.min(SD.base.h, q[1]))], A = cl(g.p0), B = cl(p); g.crop = [Math.min(A[0],B[0]), Math.min(A[1],B[1]), Math.max(A[0],B[0]), Math.max(A[1],B[1])]; }
  sdDraw();
});
sdc.addEventListener('pointerup', e => {
  const g = SD.drag; SD.drag = null; if (!g) return;
  if (g.crop) { if (g.crop[2]-g.crop[0] > 10 && g.crop[3]-g.crop[1] > 10) { SD.crop = g.crop; saveSheet(SD.s, {crop:SD.crop}).then(() => toast('Crop saved')); } return sdDraw(); }
  if (g.moved || g.btn !== 0 || SD.mode !== 'align') return sdDraw();
  const p = sdToPt(e.clientX, e.clientY);
  if (SD.pts.length < 2) SD.pts.push(p);
  else { const i = Math.hypot(SD.pts[0][0]-p[0], SD.pts[0][1]-p[1]) < Math.hypot(SD.pts[1][0]-p[0], SD.pts[1][1]-p[1]) ? 0 : 1; SD.pts[i] = p; }
  sdHint(); sdDraw();
});
new ResizeObserver(() => { if ($('shdlg').open) sdSize(); }).observe($('shwrap'));
$('sh-al').onclick = () => sdMode('align'); $('sh-cr').onclick = () => sdMode('crop');
$('shfit').onclick = sdFit;
$('shclr').onclick = () => { SD.pts = []; sdHint(); sdDraw(); };
$('shcropclr').onclick = () => { SD.crop = null; saveSheet(SD.s, {crop:null}).then(() => toast('Crop removed')); sdDraw(); };
$('shscale').oninput = () => sdHint(); $('shkind').onchange = () => sdHint();
$('shclose').onclick = () => $('shdlg').close();
$('shdlg').addEventListener('close', () => { SD.base = null; SD.patch = null; SD.job++; });
$('shnext').onclick = () => {
  const s = SD.s, kind = $('shkind').value, R = parseScale($('shscale').value), scaleTxt = $('shscale').value.trim(), pts = SD.pts.slice(0, R ? SD.pts.length : 2).map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]);
  if (!views.length || !anchor) return toast('Open the model this sheet belongs to first, then align it');
  $('shdlg').close();
  const need = R ? 1 : 2, use = pts.slice(0, need);
  startSheetPick({s, need, done:sp => {
    const mI = sp.pts.map(toIfc), nI = sp.nrm.map(dirToIfc);
    const al = solveAlign(kind, use, mI, nI, R);
    const align = {kind, O:al.O, U:al.U, V:al.V, N:al.N, c:al.c, t:al.t, err:al.err, s:use, m:mI.map(p => p.toArray()), ref:active?.doc.id || null, at:nowISO()};
    const note = 'Aligned at ' + scaleText(Math.hypot(...al.c)) + (al.err > 0.0005 ? ' · the two points disagree by ' + fmtLen(al.err) : '');
    s.align = align; sheetsOn.add(s.id); saveSheetsOn(); sheetOpen = s.id;
    saveSheet(s, {align, alignScale:scaleTxt || null}).then(() => { toast(note); goToSheet(s); });
    sheets3D(); goToSheet(s); tab('sheets');
  }, cancel:() => toast('Alignment cancelled')});
};

