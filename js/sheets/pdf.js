'use strict';
/* sheets/pdf.js: PDF rendering and sheet maths */

let sheetMatrix = sheetMatrix_0;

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
let thinLines;

function wire_sheets_pdf() {
  thinLines = store.get('thinLines', false);
}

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

function sheetMatrix_0(al, lift = 0) { // sheet (x, −y, 0) → IFC coordinates
  const U = V(al.U), Vv = V(al.V), N = V(al.N), [a, b] = al.c, [tx, ty] = al.t, k = Math.hypot(a, b);
  const e1 = U.clone().multiplyScalar(a).addScaledVector(Vv, b), e2 = U.clone().multiplyScalar(-b).addScaledVector(Vv, a), e3 = N.clone().multiplyScalar(k);
  return new THREE.Matrix4().makeBasis(e1, e2, e3).setPosition(V(al.O).addScaledVector(U, tx).addScaledVector(Vv, ty).addScaledVector(N, lift));
}

function sheetMatrix_1(al, lift = 0) {
  if (!al?.A) return _sheetMatrix0(al, lift);
  const U = V(al.U), Vv = V(al.V), N = V(al.N), [a, b, c, d] = al.A, [tx, ty] = al.t, k = Math.sqrt(Math.abs(a*d - b*c));
  return new THREE.Matrix4().makeBasis(U.clone().multiplyScalar(a).addScaledVector(Vv, c), U.clone().multiplyScalar(b).addScaledVector(Vv, d), N.clone().multiplyScalar(k)).setPosition(V(al.O).addScaledVector(U, tx).addScaledVector(Vv, ty).addScaledVector(N, lift));
}

function wire_sheets_pdf_2() {
  sheetMatrix = sheetMatrix_1;
}
