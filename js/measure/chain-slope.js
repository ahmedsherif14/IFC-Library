'use strict';
/* measure/chain-slope.js: two measuring tools.
   chain: chained dimensions along one line (Revit style). Click two points for the line, then more points; each point
          is projected onto that line. Double-click or Enter finishes. Shows every segment and the total.
   slope: grade between two points (rise over run, along the working Z) as % and degrees. Shift+click a face for its slope. */

/* the projected stations of a chain, sorted along its line */
function chainStations(mk) {
  const p = mk.pts.map(V); if (p.length < 2) return null;
  const u = p[1].clone().sub(p[0]); if (u.lengthSq() < 1e-12) return null; u.normalize();
  const st = p.map(q => ({t:q.clone().sub(p[0]).dot(u), q})).sort((a, b) => a.t - b.t);
  return {u, o:p[0], st:st.map(s => ({...s, f:p[0].clone().addScaledVector(u, s.t)}))};
}

const chainTotal = mk => { const c = chainStations(mk); return c ? c.st[c.st.length - 1].t - c.st[0].t : 0; };

function chainBuild(mk, g, light, lab, lm) {
  const c = chainStations(mk); if (!c) return;
  const a = c.st[0].f, b = c.st[c.st.length - 1].f; g.add(seg([a, b], lm));
  const tk = secWpp(a) * 7, up = fAxis('z'), side = Math.abs(c.u.dot(up)) > 0.9 ? fAxis('x') : up;
  for (const s of c.st) {
    g.add(seg([s.f.clone().addScaledVector(side, -tk), s.f.clone().addScaledVector(side, tk)], lm), dot(s.f));
    if (s.q.distanceTo(s.f) > 1e-6) { const l = seg([s.q, s.f], light ? mLineLight : mLine); l.userData.guide = true; g.add(l); }   // dashed
  }
  if (!light) for (let i = 1; i < c.st.length; i++) { const d = c.st[i].t - c.st[i - 1].t; if (d < 1e-6) continue; const L = labelSprite(fmtLen(d), true); L.position.copy(c.st[i - 1].f).lerp(c.st[i].f, 0.5); g.add(L); }
  const L = upLabel(lab, light, b); g.add(L);
}

/* rise, run, % and angle between two points, along the working Z */
function slopeOf(mk) {
  const p = mk.pts.map(V); if (p.length < 2) return null;
  const up = fAxis('z'), d = p[1].clone().sub(p[0]), rise = d.dot(up), run = d.addScaledVector(up, -rise).length();
  return {rise, run, pct:run > 1e-9 ? rise / run * 100 : Infinity * Math.sign(rise || 1), deg:Math.atan2(rise, run) * 180 / Math.PI};
}

let slopeFmt = 'both';

const fmtSlope = mk => {
  const s = slopeOf(mk); if (!s) return '';
  const pct = isFinite(s.pct) ? Math.abs(s.pct).toFixed(2) + ' %' : 'vertical', deg = Math.abs(s.deg).toFixed(2) + '°', ratio = Math.abs(s.rise) > 1e-9 ? '1:' + (s.run / Math.abs(s.rise)).toFixed(s.run / Math.abs(s.rise) < 10 ? 2 : 1) : 'flat';
  return (slopeFmt === 'pct' ? pct : slopeFmt === 'deg' ? deg : slopeFmt === 'ratio' ? ratio : pct + '  ' + deg) + (mk.face ? ' face' : '');
};

function slopeBuild(mk, g, light, lab, lm) {
  const p = mk.pts.map(V); if (p.length < 2) return;
  const up = fAxis('z'), rise = p[1].clone().sub(p[0]).dot(up), k = p[0].clone().addScaledVector(up, rise);   // corner of the rise/run triangle
  g.add(seg([p[0], p[1]], lm), dot(p[0]), dot(p[1]));
  for (const pr of [[p[0], k], [k, p[1]]]) { if (pr[0].distanceTo(pr[1]) < 1e-6) continue; const l = seg(pr, light ? mLineLight : mLine); l.userData.guide = true; g.add(l); }
  /* an arrow along the line, pointing down the slope */
  if (Math.abs(rise) > 1e-6) { const hi = rise > 0 ? p[1] : p[0], lo = rise > 0 ? p[0] : p[1], d = lo.clone().sub(hi).normalize(), m = hi.clone().lerp(lo, 0.72), a = secWpp(m) * 12;
    const side = new THREE.Vector3().crossVectors(d, up); if (side.lengthSq() < 1e-8) side.copy(fAxis('x')); side.normalize();
    const back = m.clone().addScaledVector(d, -a); g.add(seg([back.clone().addScaledVector(side, a * 0.55), m, back.clone().addScaledVector(side, -a * 0.55)], lm)); }
  const L = labelSprite(lab, light); L.position.copy(p[0]).lerp(p[1], 0.5); g.add(L);
}

/* Shift+click in Slope: the slope of the face under the cursor */
let slopeShift = false;

function slopeFace(s) {
  if (!s?.n) return false;
  const up = fAxis('z'), n = s.n.clone().normalize(), dn = up.clone().addScaledVector(n, -n.dot(up));   // uphill along the face
  const L = secWpp(s.p) * 80, dir = dn.lengthSq() > 1e-10 ? dn.normalize() : new THREE.Vector3().crossVectors(up, n.lengthSq() ? n : fAxis('x')).normalize();
  if (!(dir.lengthSq() > 0)) dir.copy(fAxis('x'));
  addMarkup({type:'slope', face:true, pts:[s.p.toArray(), s.p.clone().addScaledVector(dir, L).toArray()]}); return true;
}

function wire_measure_chain_slope() {
  MX.push('chain', 'slope', 'slopef');
  slopeFmt = store.get('slopeFmt', 'both');
  Object.assign(MNAME, {chain:'Aligned', slope:'Slope', slopef:'Face slope'});
  Object.assign(MHINT, {chain:'Aligned dimension (a string, like Revit): click two points to set the dimension line, then each point to dimension along it. Double-click or Enter to finish.', slope:'Slope between two points: click the high and the low point (or any two). An arrow points down the slope.', slopef:'Face slope: hover a face (it lights up) and click it. An arrow points down the slope.'});
  Object.assign(MXF, {chain:mk => fmtLen(chainTotal(mk)) + ' total (' + Math.max(0, mk.pts.length - 1) + ' seg.)', slope:mk => fmtSlope(mk)});
  Object.assign(MKICO, {chain:'<path d="M3 12h18M3 9v6M9 9v6M14 9v6M21 9v6"/>', slope:'<path d="M3 19h18L3 7z"/><path d="M8 19a5 5 0 0 0-1-3"/>', slopef:'<path d="M3 19h18L3 7z" fill="currentColor" fill-opacity=".25"/><path d="M9 11l5 3"/>'});
  const at = $('ms-rad') || $('ms-area');
  if (at) {
    at.insertAdjacentHTML('afterend', ['chain', 'slope', 'slopef'].map(k => '<button id="ms-' + k + '" class="tb" title="' + esc(MHINT[k]) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + MKICO[k] + '</svg><span>' + MNAME[k] + '</span></button>').join(''));
    for (const k of ['chain', 'slope', 'slopef']) $('ms-' + k).onclick = () => setMeasure(measureMode === k ? null : k);
  }
  slopeUnitsUI();
  cv.addEventListener('pointerdown', e => { slopeShift = e.shiftKey; }, true);
  cv.addEventListener('dblclick', e => { if (measureMode === 'chain') { e.stopImmediatePropagation(); chainFinish(); } }, true);
  addEventListener('keydown', e => { if (e.key === 'Enter' && measureMode === 'chain' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); chainFinish(); } });
}

function slopeUnitsUI() {
  const opt = document.querySelector('#mkpanel .mkopts'); if (!opt || $('mkslopefmt')) return;
  const d = document.createElement('div'); d.className = 'mko';
  d.innerHTML = '<span class="mkol">Slope</span><select id="mkslopefmt" aria-label="Slope units">' + [['both', '% and °'], ['pct', '%'], ['deg', '°'], ['ratio', '1:n']].map(([v, l]) => '<option value="' + v + '"' + (slopeFmt === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  opt.append(d); $('mkslopefmt').onchange = e => { slopeFmt = e.target.value; store.set('slopeFmt', slopeFmt); renderMarkups(); };
}

function chainFinish() {
  /* a double-click also adds the same point twice: drop repeats */
  const P = mPts.filter((p, i) => !i || p.distanceTo(mPts[i - 1]) > 1e-7);
  if (P.length >= 3) addMarkup({type:'chain', pts:P.map(v => v.toArray())}); else toast('Click at least three points: two for the line, then one or more to dimension');
  mPts = []; updatePreview(null);
}
