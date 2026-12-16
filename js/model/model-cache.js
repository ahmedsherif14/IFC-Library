'use strict';
/* model/model-cache.js: NWC-style cache of built models in this browser (IndexedDB), so a model opened before
   skips the download and the geometry build. Keyed by the version's file id, so a new version never reuses an old
   entry. The IFC file in the library stays the source of truth: the cache is rebuilt whenever it is missing.
   Stores per version: the IFC bytes (the page still opens them for names and properties), the mesh records from
   model/geo-worker.js and the coordination matrix. Least recently used entries go first above MC_MAX bytes.
   Any storage error turns the cache off for the session; loading then works as before. */

const MC_NAME = 'ifclib-model-cache', MC_FMT = 1, MC_MAX = 1.5 * 1024 ** 3;

let mcDbP = null, mcOff = null;   // null: read the Settings choice on first use

const mcKey = assetId => assetId + '@' + MC_FMT;

const mcReq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

function mcDb() {
  if (mcOff == null) mcOff = !store.get('mcOn', true);
  if (mcOff || typeof indexedDB === 'undefined') return Promise.resolve(null);
  mcDbP ||= new Promise(res => {
    let r; try { r = indexedDB.open(MC_NAME, 1); } catch { mcOff = true; return res(null); }
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta', {keyPath: 'id'}); d.createObjectStore('data'); };
    r.onsuccess = () => res(r.result);
    r.onerror = r.onblocked = () => { mcOff = true; res(null); };
  });
  return mcDbP;
}

/* a cached version: {buf, coord, recs} or null */
async function mcGet(assetId) {
  if (!assetId) return null;
  try {
    const d = await mcDb(); if (!d) return null;
    const t = d.transaction(['meta', 'data'], 'readwrite'), k = mcKey(assetId);
    const [m, v] = await Promise.all([mcReq(t.objectStore('meta').get(k)), mcReq(t.objectStore('data').get(k))]);
    if (!m || !v?.recs?.length || !v.buf) return null;
    m.used = Date.now(); t.objectStore('meta').put(m);
    return {buf: new Uint8Array(v.buf), coord: v.coord, recs: v.recs};
  } catch (e) { console.warn('Model cache read failed', e); return null; }
}

async function mcPut(assetId, buf, coord, recs) {
  if (!assetId || !recs.length) return;
  recs = recs.slice();   // the caller empties its list once the meshes are made
  try {
    const d = await mcDb(); if (!d) return;
    let bytes = buf.byteLength; for (const r of recs) bytes += r.pos.byteLength + r.nor.byteLength + r.col.byteLength + r.idx.byteLength;
    if (bytes > MC_MAX / 2) return;
    const k = mcKey(assetId), t = d.transaction(['meta', 'data'], 'readwrite');
    t.objectStore('data').put({buf: buf.buffer.byteLength === buf.byteLength ? buf.buffer : buf.slice().buffer, coord, recs}, k);
    t.objectStore('meta').put({id: k, bytes, used: Date.now()});
    await new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
    await mcTrim(); mcUI();
  } catch (e) { console.warn('Model cache write failed', e); }
}

/* drop least recently used entries above the size cap */
async function mcTrim(max = MC_MAX) {
  const d = await mcDb(); if (!d) return;
  const ms = (await mcReq(d.transaction('meta').objectStore('meta').getAll())).sort((a, b) => b.used - a.used);
  let tot = 0; const drop = [];
  for (const m of ms) { tot += m.bytes; if (tot > max) drop.push(m.id); }
  if (!drop.length) return;
  const t = d.transaction(['meta', 'data'], 'readwrite');
  for (const k of drop) { t.objectStore('meta').delete(k); t.objectStore('data').delete(k); }
}

/* {n, bytes} for Settings */
async function mcStats() {
  try { const d = await mcDb(); if (!d) return null; const ms = await mcReq(d.transaction('meta').objectStore('meta').getAll()); return {n: ms.length, bytes: ms.reduce((a, m) => a + m.bytes, 0)}; }
  catch { return null; }
}

async function mcClear() { try { const d = await mcDb(); if (d) await mcTrim(0); } catch (e) { console.warn(e); } }

const mcOn = () => mcOff !== true;

function mcSetOn(on) { store.set('mcOn', !!on); mcOff = !on; if (!on) mcDbP = null; }

/* forget one version (its file was deleted forever) */
async function mcDrop(assetId) { try { const d = await mcDb(); if (!d) return; const t = d.transaction(['meta', 'data'], 'readwrite'), k = mcKey(assetId); t.objectStore('meta').delete(k); t.objectStore('data').delete(k); } catch {} }
