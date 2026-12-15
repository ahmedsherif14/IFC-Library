'use strict';
/* analyse/explode.js: exploded view */

/* ---------- exploded view ---------- */
let xp;

function wire_analyse_explode() {
  xp = store.get('xpl', {scope:'vis', mode:'centre', amt:0.5});
  $('p-more').addEventListener('input', e => { if (e.target.id === 'xamt') { xp.amt = +e.target.value; store.set('xpl', xp); clearTimeout(xTimer); xTimer = setTimeout(explode, 16); } });
  $('p-more').addEventListener('change', e => { const t = e.target; if (t.id === 'xsc2') xp.scope = t.value; else if (t.id === 'xmode') xp.mode = t.value; else return; store.set('xpl', xp); if (xpl.size) explode(); });
  $('p-more').addEventListener('click', e => { if ((e.target.closest('button') || e.target).id === 'xoff') { xp.amt = 0; store.set('xpl', xp); explode(); renderMore(); } });
}

function xplHtml() {
  return '<h3>Exploded view</h3><p class="mute" style="margin:0 0 6px">Spreads items apart on screen to see inside. Nothing in the file changes.</p><div class="row"><select id="xsc2">' + scopeOptions(xp.scope) + '</select></div>' +
    '<div class="row" style="margin-top:4px"><select id="xmode"><option value="centre"' + (xp.mode === 'centre' ? ' selected' : '') + '>Out from the centre</option><option value="floors"' + (xp.mode === 'floors' ? ' selected' : '') + '>Floors apart (by storey)</option><option value="x"' + (xp.mode === 'x' ? ' selected' : '') + '>Along X</option><option value="y"' + (xp.mode === 'y' ? ' selected' : '') + '>Along Y</option><option value="z"' + (xp.mode === 'z' ? ' selected' : '') + '>Along Z</option></select></div>' +
    '<div class="row" style="margin-top:4px"><span class="mute">Amount</span><input type="range" id="xamt" min="0" max="2" step="0.02" value="' + xp.amt + '" style="flex:1;accent-color:var(--acc)" aria-label="Explode amount"><button id="xoff"' + (xpl.size ? '' : ' disabled') + '>Put back</button></div>';
}

function explode() {
  const keys = scopeKeys(xp.scope), old = [...xpl.keys()]; xpl = new Map();
  if (keys.length && +xp.amt > 0) {
    const tb = k => { const m = meshByKey.get(k); return m.geometry.boundingBox.clone().applyMatrix4(m.parent.matrixWorld); }, tbs = ks => ks.reduce((b, k) => b.union(tb(k)), new THREE.Box3());
    const C = tbs(keys).getCenter(new THREE.Vector3()), a = +xp.amt, ax = {x:new THREE.Vector3(1, 0, 0), y:new THREE.Vector3(0, 0, -1), z:new THREE.Vector3(0, 1, 0)}[xp.mode];
    if (ax) ax.applyQuaternion(FQ);
    if (xp.mode === 'floors') {
      const by = new Map(); for (const k of keys) { const s = entryOf(k).Storey || '(none)'; (by.get(s) || by.set(s, []).get(s)).push(k); }
      const fl = [...by].map(([s, ks]) => ({ks, y:ks.reduce((t, k) => t + tb(k).min.y, 0) / ks.length})).sort((p, q) => p.y - q.y), H = tbs(keys).getSize(new THREE.Vector3()).y / Math.max(fl.length, 1);
      fl.forEach((f, i) => { for (const k of f.ks) xpl.set(k, new THREE.Vector3(0, i * H * a, 0)); });
    } else for (const k of keys) { const c = tb(k).getCenter(new THREE.Vector3()).sub(C); xpl.set(k, ax ? ax.clone().multiplyScalar(c.dot(ax) * a) : c.multiplyScalar(a)); }
  }
  xplStamp++; for (const k of new Set([...old, ...xpl.keys()])) { const m = meshByKey.get(k); if (m) setMeshMatrix(m, moves.get(k)?.W || new THREE.Matrix4()); }
  computeAnchors(); refreshEdges(); redraw(); const b = $('xoff'); if (b) b.disabled = !xpl.size;
}

let xTimer = 0;
