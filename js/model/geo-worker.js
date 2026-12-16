/* model/geo-worker.js: builds IFC geometry away from the page, so big models don't freeze it.
   A module file, NOT in loader.js PARTS. It runs two ways:
   - as a Web Worker (model/load.js starts it): opens its own copy of the file and posts ready-made mesh buffers back;
   - imported on the page (fallback when a worker can't start): load.js calls buildParts with the page's own web-ifc.
   Mesh records: {id, pos, nor, col, idx, glass, box:[minX,minY,minZ,maxX,maxY,maxZ], type (IFC class name)}, positions in model space. */
import * as WebIFC from '../../lib/web-ifc-api.js';

const s2l = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

const tick = () => new Promise(r => setTimeout(r, 0));

/* one element's geometry pieces → one set of flat buffers (same maths the page used before) */
function merge(id, list) {
  let nv = 0, ni = 0; for (const p of list) { nv += p.v.length / 6; ni += p.ix.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0, glass = false, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of list) {
    const me = p.m; if (p.c.w < 0.99) glass = true;
    /* normal matrix = inverse transpose of the upper 3x3 */
    const a00 = me[0], a01 = me[1], a02 = me[2], a10 = me[4], a11 = me[5], a12 = me[6], a20 = me[8], a21 = me[9], a22 = me[10];
    const b01 = a22 * a11 - a12 * a21, b11 = -a22 * a10 + a12 * a20, b21 = a21 * a10 - a11 * a20, det = a00 * b01 + a01 * b11 + a02 * b21 || 1;
    const ne = [b01 / det, (-a22 * a01 + a02 * a21) / det, (a12 * a01 - a02 * a11) / det, b11 / det, (a22 * a00 - a02 * a20) / det, (-a12 * a00 + a02 * a10) / det, b21 / det, (-a21 * a00 + a01 * a20) / det, (a11 * a00 - a01 * a10) / det];
    const cnt = p.v.length / 6, V = p.v, cr = s2l(p.c.x), cg = s2l(p.c.y), cb = s2l(p.c.z);
    for (let q = 0; q < cnt; q++) {
      const o = (ov + q) * 3, i = q * 6, x = V[i], y = V[i + 1], z = V[i + 2], a = V[i + 3], b = V[i + 4], c = V[i + 5];
      const px = me[0] * x + me[4] * y + me[8] * z + me[12], py = me[1] * x + me[5] * y + me[9] * z + me[13], pz = me[2] * x + me[6] * y + me[10] * z + me[14];
      pos[o] = px; pos[o + 1] = py; pos[o + 2] = pz;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
      const nx = ne[0] * a + ne[1] * b + ne[2] * c, ny = ne[3] * a + ne[4] * b + ne[5] * c, nz = ne[6] * a + ne[7] * b + ne[8] * c, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l;
      col[o] = cr; col[o + 1] = cg; col[o + 2] = cb;
    }
    for (let q = 0; q < p.ix.length; q++) idx[oi + q] = p.ix[q] + ov;
    ov += cnt; oi += p.ix.length;
  }
  return {id, pos, nor, col, idx, glass, box: [x0, y0, z0, x1, y1, z1]};
}

/* stream an open model's geometry: onChunk(records) per batch, onProg(0..1), stop() → true to cancel */
export async function buildParts(api, modelID, {onChunk, onProg, stop}) {
  const take = (parts) => fm => {
    const list = parts.get(fm.expressID) || [];
    for (let i = 0; i < fm.geometries.size(); i++) {
      const pg = fm.geometries.get(i), g = api.GetGeometry(modelID, pg.geometryExpressID);
      list.push({v: api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()).slice(), ix: api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize()).slice(), m: pg.flatTransformation, c: pg.color});
      g.delete();
    }
    parts.set(fm.expressID, list);
  };
  const typeName = id => { try { return api.GetNameFromTypeCode(api.GetLineType(modelID, id)); } catch { return null; } };
  const flush = parts => { if (!parts.size) return 0; const out = []; for (const [id, list] of parts) { const r = merge(id, list); r.type = typeName(id); out.push(r); } onChunk(out); return out.length; };
  let ids = null, sent = 0;
  try {
    const skip = new Set([WebIFC.IFCOPENINGELEMENT, WebIFC.IFCSPACE, WebIFC.IFCOPENINGSTANDARDCASE].filter(x => x != null));
    const v = api.GetLineIDsWithType(modelID, WebIFC.IFCPRODUCT, true); ids = [];
    for (let i = 0; i < v.size(); i++) { const id = v.get(i); if (!skip.has(api.GetLineType(modelID, id))) ids.push(id); }
  } catch { ids = null; }
  if (ids && ids.length) {
    const B = 150; let t0 = performance.now();
    for (let i = 0; i < ids.length; i += B) {
      if (stop?.()) throw new Error('cancelled');
      const parts = new Map(); api.StreamMeshes(modelID, ids.slice(i, i + B), take(parts)); sent += flush(parts);
      if (performance.now() - t0 > 60) { onProg?.(Math.min(1, (i + B) / ids.length)); await tick(); t0 = performance.now(); }
    }
  }
  if (!sent) { const parts = new Map(); api.StreamAllMeshes(modelID, take(parts)); sent += flush(parts); }   // fallback: the old one-shot way
  onProg?.(1);
  return Array.from(api.GetCoordinationMatrix(modelID));
}

/* ---------- worker side ---------- */
const inWorker = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
if (inWorker) {
  const api = new WebIFC.IfcAPI();
  api.SetWasmPath(new URL('../../lib/', import.meta.url).href, true);
  const ready = api.Init(undefined, true);
  ready.then(() => postMessage({t: 'ready'}), e => postMessage({t: 'fail', msg: String(e?.message || e)}));
  onmessage = async ({data: m}) => {
    if (m.t !== 'build') return;
    let modelID = null;
    try {
      await ready;
      modelID = api.OpenModel(new Uint8Array(m.buf), {COORDINATE_TO_ORIGIN: true});
      const coord = await buildParts(api, modelID, {
        onChunk: recs => postMessage({t: 'chunk', job: m.job, recs}, recs.flatMap(r => [r.pos.buffer, r.nor.buffer, r.col.buffer, r.idx.buffer])),
        onProg: f => postMessage({t: 'prog', job: m.job, f}),
      });
      postMessage({t: 'done', job: m.job, coord});
    } catch (e) { postMessage({t: 'err', job: m.job, msg: String(e?.message || e)}); }
    finally { if (modelID != null) try { api.CloseModel(modelID); } catch {} }
  };
}
