'use strict';
/* display/speed.js: lighter drawing while navigating */

const triCount = () => { let n = 0; for (const L of views) for (const m of L.meshes.values()) n += (m.geometry.index?.count || 0)/3; return n; };

let triN = 0;

const fastNavOn = () => dsp.fastNav === 'on' || perfLvl >= 2 || (dsp.fastNav === 'auto' && (triN > 6e5 || (devicePixelRatio > 1.25 && triN > 3e5)));

const camSig = () => camera.matrixWorld.elements.map(v => v.toFixed(5)).join(',') + '|' + camera.projectionMatrix.elements[0].toFixed(6) + camera.projectionMatrix.elements[5].toFixed(6);

function wire_display_speed() {
  /* ================= speed while navigating ================= */
  { let was = false;
    const tick = t => { const m = !!AO.moving; if (m !== was) { was = m; document.body.classList.toggle('navmoving', m); } perfTick(t, m); requestAnimationFrame(tick); };
    requestAnimationFrame(tick); }
}

/* ================= auto performance: an FPS meter while the view moves; when it stays slow, step down (1: shading and edges
   only when still, 2: lower resolution while moving, 3: even lower), and step back up once it is smooth again ================= */
let perfLvl = 0, perfFps = 0;

const PERF_TXT = ['Full quality', 'Shading and edges when still', 'Lower resolution while moving', 'Lowest resolution while moving'];

let perfWin = {t0:0, n:0, slow:0, fast:0, last:0};

function perfTick(t, moving) {
  const w = perfWin;
  if (!moving) { w.t0 = 0; w.n = 0; if (perfFps && t - w.last > 1500) { perfFps = 0; perfBadge(); } return; }
  if (!w.t0) { w.t0 = t; w.n = 0; return; }
  w.n++; if (t - w.t0 < 1000) return;
  perfFps = Math.round(w.n*1000/(t - w.t0)); w.t0 = t; w.n = 0; w.last = t;
  if (dsp.autoPerf === 'on') {
    if (perfFps < 24) { w.fast = 0; if (++w.slow >= 1 && perfLvl < 3) { perfLvl++; w.slow = 0; perfNote(); } }
    else if (perfFps > 50) { w.slow = 0; if (++w.fast >= 2 && perfLvl > 0) { perfLvl--; w.fast = 0; perfNote(); } }
    else { w.slow = 0; w.fast = 0; }
  } else if (perfLvl) { perfLvl = 0; perfNote(); }
  perfBadge();
}

function perfNote() { if (!dspPop?.hidden) try { renderDsp(); } catch {} }

function perfBadge() {
  let b = $('fpsb'); const show = dsp.fpsShow && perfFps > 0;
  if (!b) { if (!show) return; b = document.createElement('div'); b.id = 'fpsb'; b.className = 'fpsb'; stage.appendChild(b); }
  b.hidden = !show; if (!show) return;
  b.textContent = perfFps + ' fps' + (perfLvl ? ' \u00b7 auto ' + perfLvl : ''); b.classList.toggle('slow', perfFps < 24);
  b.title = 'Frames per second while the view moves' + (perfLvl ? '. Auto performance: ' + PERF_TXT[perfLvl] : '');
}
