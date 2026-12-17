'use strict';
/* sections/sweep.js: slices (one per level, or every N metres) that the selected plane steps through, and a scrubber
   with play / pause that sweeps the plane through the model (or plays its slices). A whole play or scrub is one undo step. */

const SX_PLAN_H = 1.2;   // plan cut height above each level for "One per level" (m)
const SW = {play:false, raf:0, t0:0, s:null, scrub:false, last:0};

/* light move while playing or scrubbing (like a handle drag): no material update until it stops */
function swLive(s, d) {
  s.d = d; s.plane.normal.copy(s.n); s.plane.constant = -s.d;
  if (s.helper && !s.box) { scene.remove(s.helper); s.helper.traverse(o => o.geometry?.dispose()); s.helper = showPlanes && s.on ? planeGizmo(s) : null; }
  try { drawSecHandles(); } catch {} computeAnchors(); redraw();
}

function swSlices(s, mode, step) {
  if (!mode) { delete s.slices; delete s.si; return sxApply(s); }
  let ds = [];
  if (mode === 'lvl') {
    if (Math.abs(s.n.y) < 0.9) return toast('One per level needs a flat plane: align it to Top or Bottom first');
    ds = sxStoreys().map(l => s.n.y * (l.y + SX_PLAN_H)); if (!ds.length) return toast('No levels (IfcBuildingStorey) in the open models');
  } else {
    const [lo, hi] = secRange(s.n), N = step > 0 ? step : 3, n = Math.floor((hi - lo) / N);
    if (n < 1) return toast('The model is shorter than one step along this plane'); if (n > 500) return toast('That makes more than 500 slices: use a bigger step');
    for (let k = 1; k <= n; k++) ds.push(lo + N * k);
  }
  ds.sort((a, b) => a - b); s.slices = ds;
  s.si = ds.reduce((bi, d, i) => Math.abs(d - s.d) < Math.abs(ds[bi] - s.d) ? i : bi, 0); s.d = ds[s.si];
  sxApply(s); toast(s.name + ': ' + ds.length + ' slices' + (mode === 'lvl' ? ', ' + SX_PLAN_H + ' m above each level' : '') + '. ‹ › step through them');
}

function swStep(dir) {
  const s = sxCur(); if (!s?.slices?.length) return toast('Make slices first');
  const i = (s.si ?? 0) + dir; if (i < 0 || i >= s.slices.length) return toast(dir > 0 ? 'Last slice' : 'First slice');
  s.si = i; s.d = s.slices[i]; sxApply(s);
}

function swPlay(on) {
  const s = sxCur();
  if (on && !s) return toast('Select a plane first');
  if (!on) { if (!SW.play) return; SW.play = false; cancelAnimationFrame(SW.raf); const t = SW.s; SW.s = null; sxUHold(false); if (t && sections.includes(t)) { applyPlanes(); try { sxUI(); } catch {} } swUI(); return; }
  if (SW.play) return; SW.play = true; SW.s = s; sxUHold(true); SW.last = performance.now(); SW.acc = 0;
  const tick = now => {
    if (!SW.play) return; const t = SW.s; if (!t || !sections.includes(t)) return swPlay(false);
    const dt = Math.min(0.1, (now - SW.last) / 1000); SW.last = now;
    if (t.slices?.length) { SW.acc += dt; if (SW.acc >= 0.9) { SW.acc = 0; t.si = ((t.si ?? -1) + 1) % t.slices.length; swLive(t, t.slices[t.si]); } }
    else { const [lo, hi] = secRange(t.n), sp = (hi - lo) / 8; let d = t.d + sp * dt; if (d > hi) d = lo; swLive(t, d); }
    swUI(); SW.raf = requestAnimationFrame(tick);
  };
  SW.raf = requestAnimationFrame(tick); swUI();
}

function swUI() {
  const s = sxCur(), b = $('sxw-play'), r = $('sxw-scr'), sl = s?.slices?.length;
  if (!b) return;
  b.textContent = SW.play ? '❚❚' : '▶'; b.title = SW.play ? 'Pause' : sl ? 'Play: step through the slices' : 'Play: sweep the plane through the model';
  b.disabled = r.disabled = !s;
  if (s && !SW.scrub) { const [lo, hi] = secRange(s.n); r.value = String(Math.round((s.d - lo) / Math.max(hi - lo, 1e-9) * 1000)); }
  $('sxw-sl2').hidden = !sl; if (sl) $('sxw-sli').textContent = ((s.si ?? 0) + 1) + ' / ' + sl;
  const m = $('sxw-slm'); if (m && document.activeElement !== m) m.value = s?.slices ? (s.slm || 'step') : '';
}

function wire_sections_sweep() {
  const mv = document.querySelector('#secpanel .sxtp[data-sxp=move]'); if (!mv) return;
  mv.insertAdjacentHTML('beforeend',
    '<div class="trrow"><b>Slices</b><select id="sxw-slm" aria-label="Slices"><option value="">Off</option><option value="lvl">One per level</option><option value="step">Every…</option></select><span class="frin"><input id="sxw-sls" placeholder="3 m" aria-label="Slice spacing" title="Spacing for Every… (3 m, 10\' …)"></span></div>' +
    '<div class="trrow" id="sxw-sl2" hidden><b id="sxw-sli">1 / 1</b><button id="sxw-slp" title="Previous slice">‹</button><button id="sxw-sln" title="Next slice">›</button></div>' +
    '<div class="trrow sxsweep"><b>Sweep</b><button id="sxw-play" title="Play">▶</button><input type="range" id="sxw-scr" min="0" max="1000" value="500" aria-label="Plane position through the model" title="Drag to move the plane through the model"></div>');
  const mk = () => { const s = sxCur(); if (!s) return; const m = $('sxw-slm').value; s.slm = m || undefined; swSlices(s, m, parseLen($('sxw-sls').value) || 3); swUI(); };
  $('sxw-slm').onchange = mk;
  $('sxw-sls').addEventListener('keydown', e => { if (e.key === 'Enter') { $('sxw-slm').value = 'step'; mk(); } });
  $('sxw-slp').onclick = () => { swStep(-1); swUI(); }; $('sxw-sln').onclick = () => { swStep(1); swUI(); };
  $('sxw-play').onclick = () => swPlay(!SW.play);
  const r = $('sxw-scr');
  r.addEventListener('pointerdown', () => { if (SW.play) swPlay(false); SW.scrub = true; sxUHold(true); });
  r.addEventListener('input', () => { const s = sxCur(); if (!s) return; if (!SW.scrub) { SW.scrub = true; sxUHold(true); } const [lo, hi] = secRange(s.n); swLive(s, lo + (hi - lo) * (+r.value / 1000)); });
  const end = () => { if (!SW.scrub) return; SW.scrub = false; sxUHold(false); const s = sxCur(); if (s) sxApply(s); swUI(); };
  r.addEventListener('change', end); addEventListener('pointerup', end, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && SW.play) swPlay(false); }, true);
  setInterval(() => { if (!$('secbox')?.classList.contains('show')) { if (SW.play) swPlay(false); return; } if (!SW.play) swUI(); }, 400);
  swUI();
}
