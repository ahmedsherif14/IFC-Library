'use strict';
/* model/batching.js: batched rendering (few big meshes per model) */

/* ================= batched rendering: each model draws as a few big meshes instead of one draw call per element =================
   Element meshes stay the source of truth (picking, visibility, materials, other tools). Just before each frame, elements are
   grouped by their current material into shared-geometry "proxy" meshes; during the draw the element meshes are switched off.
   Elements moved on screen (own matrix) or with per-element materials simply draw on their own. */
function buildStatic(L) {
  const lists = {o:[], g:[]};
  for (const m of L.meshes.values()) lists[m.userData.base === matGlass ? 'g' : 'o'].push(m);
  L.srcs = {}; L.bstate = new Map(); L.bdirty = true;
  for (const k of ['o', 'g']) {
    const list = lists[k]; if (!list.length) continue;
    let nv = 0, ni = 0; for (const m of list) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
    const pos = new Float32Array(nv*3), nor = new Float32Array(nv*3), col = new Float32Array(nv*3), idx = new Uint32Array(ni); let ov = 0, oi = 0;
    for (const m of list) {
      const g = m.geometry, a = g.attributes, gi = g.index.array;
      pos.set(a.position.array, ov*3); if (a.normal) nor.set(a.normal.array, ov*3); if (a.color) col.set(a.color.array, ov*3);
      for (let q = 0; q < gi.length; q++) idx[oi + q] = gi[q] + ov;
      m.userData.pr = {src:k, start:oi, count:gi.length}; ov += a.position.count; oi += gi.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    L.srcs[k] = {geo, idx, proxies:new Map()};
  }
}

const SHARED = ['position', 'normal', 'color'];

function makeProxy(L, src, mt, cap) {
  const g = new THREE.BufferGeometry(); for (const a of SHARED) g.setAttribute(a, src.geo.attributes[a]);
  const ia = new THREE.BufferAttribute(new Uint32Array(cap), 1); ia.setUsage(THREE.DynamicDrawUsage); g.setIndex(ia);
  g.boundingBox = src.geo.boundingBox; g.boundingSphere = src.geo.boundingSphere;
  const p = new THREE.Mesh(g, mt); p.matrixAutoUpdate = false; p.raycast = () => {}; p.visible = false; p.userData.proxy = true;
  L.group.add(p); p.updateMatrixWorld(true); src.proxies.set(mt, p); return p;
}

function dropProxy(L, src, mt, p) { L.group.remove(p); for (const a of SHARED) p.geometry.deleteAttribute(a); p.geometry.dispose(); src.proxies.delete(mt); }

const staticMesh = m => { const e = m.matrix.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };

function syncBatches(L) {
  const st = L.bstate; let changed = L.bdirty; L.bdirty = false;
  for (const m of L.meshes.values()) {
    const s = m.visible && m.userData.pr && !Array.isArray(m.material) && staticMesh(m) && m.parent === L.group ? m.material : null;
    if (st.get(m) !== s) { st.set(m, s); changed = true; }
  }
  if (!changed) return;
  const buckets = new Map();
  for (const [m, mt] of st) { if (!mt) continue; let b = buckets.get(mt); if (!b) buckets.set(mt, b = {o:[], g:[]}); b[m.userData.pr.src].push(m); }
  const keep = new Set();
  for (const [mt, b] of buckets) for (const k of ['o', 'g']) {
    const list = b[k], src = L.srcs[k]; if (!list.length || !src) continue;
    let n = 0; for (const m of list) n += m.userData.pr.count;
    let p = src.proxies.get(mt);
    if (p && p.geometry.index.array.length < n) { dropProxy(L, src, mt, p); p = null; }
    if (!p) p = makeProxy(L, src, mt, Math.max(1024, Math.ceil(n*1.25)));
    const arr = p.geometry.index.array; let o = 0;
    for (const m of list) { const pr = m.userData.pr; arr.set(src.idx.subarray(pr.start, pr.start + pr.count), o); o += pr.count; }
    const ia = p.geometry.index; ia.clearUpdateRanges(); ia.addUpdateRange(0, n); ia.needsUpdate = true;
    p.geometry.setDrawRange(0, n); keep.add(p);
  }
  for (const src of Object.values(L.srcs)) for (const [mt, p] of [...src.proxies]) if (!keep.has(p)) dropProxy(L, src, mt, p);
}

function wire_model_batching() {
  {
    const draw = renderer.render.bind(renderer);
    renderer.render = (sc, cam) => {
      if (sc !== scene || !views.length) return draw(sc, cam);
      const off = [], on = [];
      for (const L of views) {
        if (!L.srcs) continue;
        syncBatches(L);
        for (const [m, mt] of L.bstate) if (mt && m.visible) { m.visible = false; off.push(m); }
        for (const src of Object.values(L.srcs)) for (const p of src.proxies.values()) { p.visible = true; on.push(p); }
      }
      try { draw(sc, cam); } finally { for (const m of off) m.visible = true; for (const p of on) p.visible = false; }
    };
  }
  $('list').addEventListener('click', e => {
    const b = e.target.closest('[data-lf]'); if (!b) return; e.stopPropagation(); e.preventDefault();
    const k = b.dataset.lf;
    libFilt = {...libFilt, [k]: !libFilt[k]};   /* each chip turns its list on or off */
    store.set('libFilt', libFilt); renderList();
  }, true);
}
