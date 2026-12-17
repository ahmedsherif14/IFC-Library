'use strict';
/* sheets/tags.js: click a tag or label on a PDF sheet (in the 2D panel) to select the IFC elements it names.
   A label matches an element's Tag, any property called Mark, Tag, Reference or Number, or a space's Name (room number).
   Works on sheets that are not aligned too; on aligned sheets a click that is not on a matching label still picks what lies under it. */
const shTextCache = new Map();
let shTagIx = null;

/* the page's words as boxes in sheet units (PDF points from the top-left, y down), the frame the 2D panel uses */
function sheetText(v) {
  const k = v.assetId + '#' + (v.page || 1); if (shTextCache.has(k)) return shTextCache.get(k);
  const p = (async () => {
    const pdf = await pdfDoc(v.assetId), page = await pdf.getPage(Math.min(Math.max(1, v.page || 1), pdf.numPages)), vp = page.getViewport({scale:1}), tc = await page.getTextContent(), out = [];
    for (const it of tc.items) {
      const t = (it.str || '').trim(); if (!t || t.length > 40) continue;
      const m = it.transform, h = Math.hypot(m[2], m[3]) || 1, l = Math.hypot(m[0], m[1]) || 1, ux = m[0] / l, uy = m[1] / l, w = it.width || t.length * h * 0.55;
      const cs = [[m[4], m[5]], [m[4] + ux*w, m[5] + uy*w], [m[4] - uy*h, m[5] + ux*h], [m[4] + ux*w - uy*h, m[5] + uy*w + ux*h]].map(([x, y]) => vp.convertToViewportPoint(x, y));
      const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]);
      out.push({t, x0:Math.min(...xs), x1:Math.max(...xs), y0:Math.min(...ys), y1:Math.max(...ys)});
    }
    return out;
  })();
  shTextCache.set(k, p); while (shTextCache.size > 6) shTextCache.delete(shTextCache.keys().next().value);
  p.catch(() => shTextCache.delete(k));
  return p;
}

const SH_TAG_PROP = /(^|\.)(mark|tag|reference|number|door number|room number|window number)$/i;

/* label text (lower case) → element keys of the open models; rebuilt when the open models change */
function sheetTagIndex() {
  const ls = apiLoaded(), sig = ls.map(L => L.k + ':' + L.n).join();
  if (shTagIx?.sig === sig) return shTagIx.map;
  const map = new Map(), add = (v, k) => { v = String(v ?? '').trim().toLowerCase(); if (!v || v.length > 40) return; (map.get(v) || map.set(v, new Set()).get(v)).add(k); };
  for (const L of ls) for (const [id, e] of buildIndex(L)) {
    const k = keyOf(L, id); add(e.Tag, k);
    if (/space|room|zone/i.test(e.Class || '')) add(e.Name, k);
    for (const [p, v] of Object.entries(e.props || {})) if (SH_TAG_PROP.test(p)) add(v, k);
  }
  shTagIx = {sig, map}; return map;
}

/* the label under a sheet point (tol in sheet units), nearest first */
async function sheetLabelsAt(s, vn, X, Y, tol) {
  const v = vn ? verOf(s, vn) : sheetVer(s); if (!v) return [];
  const words = await sheetText(v);
  return words.filter(w => X >= w.x0 - tol && X <= w.x1 + tol && Y >= w.y0 - tol && Y <= w.y1 + tol)
    .sort((a, b) => (a.x1 - a.x0) * (a.y1 - a.y0) - (b.x1 - b.x0) * (b.y1 - b.y0));
}

/* select what a clicked label names. Returns {label, keys} for the first label that names elements, {label} when only text was hit, or null */
async function sheetTagPick(s, vn, X, Y, tol) {
  let hits; try { hits = await sheetLabelsAt(s, vn, X, Y, tol); } catch { return null; } if (!hits.length) return null;
  if (!apiLoaded().length) return {label:hits[0].t};
  const ix = sheetTagIndex();
  for (const w of hits) {
    const cands = [w.t, ...w.t.split(/\s+/)].map(x => x.trim().toLowerCase()).filter(Boolean);
    for (const c of cands) { const ks = ix.get(c); if (ks?.size) return {label:w.t, keys:[...ks].filter(k => meshByKey.has(k))}; }
  }
  return {label:hits[0].t};
}
