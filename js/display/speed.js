'use strict';
/* display/speed.js: lighter drawing while navigating */

const triCount = () => { let n = 0; for (const L of views) for (const m of L.meshes.values()) n += (m.geometry.index?.count || 0)/3; return n; };

let triN = 0;

const fastNavOn = () => dsp.fastNav === 'on' || (dsp.fastNav === 'auto' && (triN > 6e5 || (devicePixelRatio > 1.25 && triN > 3e5)));

const camSig = () => camera.matrixWorld.elements.map(v => v.toFixed(5)).join(',') + '|' + camera.projectionMatrix.elements[0].toFixed(6) + camera.projectionMatrix.elements[5].toFixed(6);

function wire_display_speed() {
  /* ================= speed while navigating ================= */
  { let was = false;
    const tick = () => { const m = !!AO.moving; if (m !== was) { was = m; document.body.classList.toggle('navmoving', m); } requestAnimationFrame(tick); };
    requestAnimationFrame(tick); }
}
