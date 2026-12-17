'use strict';
/* measure/pick-tools.js: element picking for Shortest (click elements, they light up; or select two first),
   the face under the cursor lights up for Face area and Face slope, point and elevation symbols, polyline segment labels on/off */

/* ---------- Shortest: whole elements, not points ---------- */
function shortDo(a, b) {
  const r = shortestBetween(meshByKey.get(a), meshByKey.get(b)); mShortA = null;
  if (!r.a) return toast('Could not measure between these');
  addMarkup({type:'short', pts:[r.a.toArray(), r.b.toArray()]}); toast('Shortest ' + fmtLen(r.d) + (r.d < 1e-6 ? ' (they touch or overlap)' : ''));
}

function shortClick(x, y) {
  const h = pick(x, y), k = h?.object?.userData.key; if (!k) return toast('Click an element');
  if (!mShortA) { mShortA = k; setSel([k]); toast('First: ' + (h.object.userData.cls || 'element') + '. Now click the second element.'); return updatePreview(null); }
  if (k === mShortA) return toast('Pick a different element');
  setSel([mShortA, k]); shortDo(mShortA, k); updatePreview(null);
}

let shortHovBox = null;

function shortHover(s) {
  const h = hoverXY ? pick(...hoverXY) : null, m = h?.object; if (!m || m.userData.key === mShortA) return;
  const b = new THREE.Box3Helper(m.userData.wb, 0x2563eb); b.material.depthTest = false; b.material.transparent = true; b.material.opacity = 0.7; b.renderOrder = 999; tmpGroup.add(b);
}

/* ---------- the flat face under the cursor, lit up before you click ---------- */
const faceHiMat = new THREE.MeshBasicMaterial({color:0x2563eb, transparent:true, opacity:0.22, side:THREE.DoubleSide, depthTest:false, depthWrite:false});
const faceHiLine = new THREE.LineBasicMaterial({color:0x2563eb, depthTest:false, transparent:true});
let faceHiT = 0, faceHiKey = '', faceHiG = null;

function faceHighlight(h) {
  try {
    if (!faceArea(h)) return null; const {T, seen} = faceArea.last, P = [], cnt = new Map(), K = i => Math.round(T[i]*1e4) + ',' + Math.round(T[i+1]*1e4) + ',' + Math.round(T[i+2]*1e4);
    for (const t of seen) { for (let k = 0; k < 9; k++) P.push(T[t*9 + k]); for (let k = 0; k < 3; k++) { const a = K(t*9 + k*3), b = K(t*9 + ((k+1)%3)*3), e = a < b ? a + '|' + b : b + '|' + a; const o = cnt.get(e); cnt.set(e, o ? {n:o.n + 1, i:o.i} : {n:1, i:[t*9 + k*3, t*9 + ((k+1)%3)*3]}); } }
    const g = new THREE.Group(), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const m = new THREE.Mesh(geo, faceHiMat); m.renderOrder = 998; g.add(m);
    const E = []; for (const {n, i} of cnt.values()) if (n === 1) for (const j of i) E.push(T[j], T[j+1], T[j+2]);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(E, 3)); const l = new THREE.LineSegments(lg, faceHiLine); l.renderOrder = 999; g.add(l);
    return g;
  } catch { return null; }
}

function wire_measure_pick_tools() {
  mkPolySeg = store.get('mkPolySeg', true);
  /* Shortest with two elements already selected: measure at once */
  const b = $('ms-short'); if (b) b.onclick = () => { const ks = [...sel].filter(k => meshByKey.get(k)?.visible); if (measureMode !== 'short' && ks.length === 2) return shortDo(ks[0], ks[1]); setMeasure(measureMode === 'short' ? null : 'short'); };
  /* Face area / Face slope: light up the face under the cursor */
  cv.addEventListener('pointermove', e => {
    if ((measureMode !== 'farea' && measureMode !== 'slopef') || e.buttons) return;
    clearTimeout(faceHiT); faceHiT = setTimeout(() => {
      const h = pick(e.clientX, e.clientY), key = h ? h.object.userData.key + ':' + h.faceIndex : '';
      tmpGroup.children.filter(o => o.userData.faceHi).forEach(o => tmpGroup.remove(o));
      if (key !== faceHiKey) { faceHiKey = key; faceHiG = h ? faceHighlight(h) : null; if (faceHiG) faceHiG.userData.faceHi = true; }
      if (faceHiG) tmpGroup.add(faceHiG); redraw();
    }, 60);
  });
  cv.addEventListener('pointerleave', () => { faceHiKey = ''; });
  /* polyline segment lengths on or off */
  const opt = document.querySelector('#mkpanel .mkopts');
  if (opt && !$('mkpolyseg')) {
    const d = document.createElement('div'); d.className = 'mko';
    d.innerHTML = '<span class="mkol">Polyline</span><label class="chk"><input type="checkbox" id="mkpolyseg"' + (mkPolySeg ? ' checked' : '') + '> Segment lengths</label>';
    opt.append(d); $('mkpolyseg').onchange = e => { mkPolySeg = e.target.checked; store.set('mkPolySeg', mkPolySeg); renderMarkups(); };
  }
}

let mkPolySeg = true;

const ptArrowMats = new Map();

/* ---------- point: a crosshair; elevation: an arrow down onto a level line ---------- */
function mkPtSymbol(type, p, g, lm) {
  const s = secWpp(p) * 14, X = fAxis('x'), Y = fAxis('y'), Z = fAxis('z');
  if (type === 'pt') { for (const a of [X, Y, Z]) g.add(seg([p.clone().addScaledVector(a, -s), p.clone().addScaledVector(a, s)], lm)); g.add(dot(p, ringTex, 9)); return; }
  const top = p.clone().addScaledVector(Z, s * 2);
  g.add(seg([p.clone().addScaledVector(X, -s * 1.4), p.clone().addScaledVector(X, s * 1.4)], lm), seg([top, p], lm));
  const tip = p.clone(), w = s * 0.45, hgt = s * 0.8, base = p.clone().addScaledVector(Z, hgt);
  const geo = new THREE.BufferGeometry().setFromPoints([tip, base.clone().addScaledVector(X, -w), base.clone().addScaledVector(X, w), tip, base.clone().addScaledVector(Y, -w), base.clone().addScaledVector(Y, w)]);
  const c = lm.color.getHex(); let mt = ptArrowMats.get(c); if (!mt) { mt = new THREE.MeshBasicMaterial({color:c, side:THREE.DoubleSide, depthTest:false, transparent:true}); ptArrowMats.set(c, mt); }
  const m = new THREE.Mesh(geo, mt); m.renderOrder = 999; g.add(m);
}
