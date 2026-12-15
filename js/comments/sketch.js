'use strict';
/* comments/sketch.js: sketch markups on a snapshot */

let r3SkCv;

function wire_comments_sketch() {
  r3SkCv = (() => { const c = document.createElement('canvas'); c.id = 'r3sk'; stage.appendChild(c); return c; })();
  r3SkNote = r3Float('r3sknote');
  controls.addEventListener('change', () => { if (!R3.sk.strokes.length || R3.sk.cur) return; const moved = !r3SkSameCam(R3.sk.cam); if (moved !== R3.sk.hiddenByMove) { R3.sk.hiddenByMove = moved; r3SkDraw(); } });
  addEventListener('resize', () => r3SkDraw());
  r3SkCv.addEventListener('pointerdown', e => {
    if (R3.sk.tool === 'off') return; e.preventDefault(); e.stopPropagation();
    if (!R3.sk.strokes.length || R3.sk.hiddenByMove) { R3.sk.strokes = R3.sk.hiddenByMove ? [] : R3.sk.strokes; R3.sk.cam = r3SkCam(); R3.sk.hiddenByMove = false; R3.sk.fromView = null; }
    const p = r3SkXY(e);
    if (R3.sk.tool === 'text') { const t = ($('r3sktext')?.value || R3.sk.text || '').trim(); if (!t) { toast('Type the text in the Sketch panel first'); $('r3sktext')?.focus(); return; } R3.sk.strokes.push({t:'text', c:R3.sk.color, w:R3.sk.width, pts:[p], text:t}); r3SkDraw(); r3Rerender('sketch'); return; }
    R3.sk.cur = {t:R3.sk.tool, c:R3.sk.color, w:R3.sk.width, pts:[p]}; r3SkCv.setPointerCapture(e.pointerId);
  });
  r3SkCv.addEventListener('pointermove', e => { const s = R3.sk.cur; if (!s) return; const p = r3SkXY(e); if (s.t === 'pen') s.pts.push(p); else s.pts[1] = p; r3SkDraw(); });
  r3SkCv.addEventListener('pointerup', () => { const s = R3.sk.cur; if (!s) return; R3.sk.cur = null; if (s.pts.length > 1) R3.sk.strokes.push(s); r3SkDraw(); r3Rerender('sketch'); });
  document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-r3skt],[data-r3sk]'); if (!t) return;
    if (t.dataset.r3skt) { r3SkSetTool(t.dataset.r3skt); r3Rerender('sketch'); return; }
    const a = t.dataset.r3sk;
    if (a === 'undo') { R3.sk.strokes.pop(); if (!R3.sk.strokes.length) R3.sk.hiddenByMove = false; }
    else if (a === 'clear') { R3.sk.strokes = []; R3.sk.hiddenByMove = false; R3.sk.fromView = null; }
    else if (a === 'back' && R3.sk.cam) { camera.position.fromArray(R3.sk.cam.pos); controls.target.fromArray(R3.sk.cam.target); camera.lookAt(controls.target); controls.update(); R3.sk.hiddenByMove = false; }
    else if (a === 'png') { r3SkPng(); return; }
    else if (a === 'save') { if (R3.sk.hiddenByMove) return toast('Go back to the sketch view first'); openSavePanel(); return; }
    r3SkDraw(); r3Rerender('sketch');
  });
}

let r3SkNote;

function r3SkCam() { return {pos:camera.position.toArray().map(x => +x.toFixed(5)), target:controls.target.toArray().map(x => +x.toFixed(5))}; }

function r3SkSameCam(c) { if (!c) return true; const p = new THREE.Vector3(...c.pos), t = new THREE.Vector3(...c.target), d = Math.max(1e-3, p.distanceTo(t)); return p.distanceTo(camera.position) < d * 0.002 && t.distanceTo(controls.target) < d * 0.002; }

function r3SkPaint(ctx, W, H, strokes) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of strokes) {
    const P = s.pts.map(([x, y]) => [x * W, y * H]), k = Math.max(W, H) / 1000; ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = s.w * k;
    if (s.t === 'pen' && P.length) { ctx.beginPath(); ctx.moveTo(...P[0]); for (const p of P.slice(1)) ctx.lineTo(...p); ctx.stroke(); }
    else if (s.t === 'arrow' && P.length > 1) { const [a, b] = [P[0], P[P.length - 1]], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), hl = Math.max(10, s.w * 4) * k;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.beginPath(); ctx.moveTo(...b); ctx.lineTo(b[0] - hl * Math.cos(ang - 0.45), b[1] - hl * Math.sin(ang - 0.45)); ctx.lineTo(b[0] - hl * Math.cos(ang + 0.45), b[1] - hl * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill(); }
    else if (s.t === 'cloud' && P.length > 1) { const [a, b] = [P[0], P[P.length - 1]], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), r = Math.max(6, 14 * k);
      const edge = (xa, ya, xb, yb) => { const L = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(L / (2 * r))), dx = (xb - xa) / n, dy = (yb - ya) / n, ang = Math.atan2(dy, dx);
        for (let i = 0; i < n; i++) { const cx = xa + dx * (i + 0.5), cy = ya + dy * (i + 0.5), rr = Math.hypot(dx, dy) / 2; ctx.beginPath(); ctx.arc(cx, cy, rr, ang + Math.PI, ang + 2 * Math.PI); ctx.stroke(); } };
      edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0); }
    else if (s.t === 'text' && P.length && s.text) { ctx.font = '600 ' + Math.round((12 + s.w * 3) * k) + 'px system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4 * k; ctx.strokeStyle = '#fff'; ctx.strokeText(s.text, ...P[0]); ctx.fillText(s.text, ...P[0]); }
  }
}

function r3SkDraw() {
  const r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (r3SkCv.width !== W || r3SkCv.height !== H) { r3SkCv.width = W; r3SkCv.height = H; }
  const ctx = r3SkCv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const show = R3.sk.strokes.length && !R3.sk.hiddenByMove; r3SkCv.style.display = show || R3.sk.cur ? '' : 'none';
  if (show) r3SkPaint(ctx, W, H, R3.sk.strokes); if (R3.sk.cur) r3SkPaint(ctx, W, H, [R3.sk.cur]);
  r3SkNote.hidden = !(R3.sk.strokes.length && R3.sk.hiddenByMove);
  if (!r3SkNote.hidden) r3SkNote.innerHTML = '<span class="mute">Sketch hidden: the view moved.</span> <button class="ic" data-r3sk="back">Back to sketch view</button> <button class="ic" data-r3sk="clear">Clear sketch</button>';
}

const r3SkXY = e => { const r = r3SkCv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };

function r3SkSetTool(t) { R3.sk.tool = t; r3SkCv.classList.toggle('draw', t !== 'off'); if (t !== 'off') { setMeasure?.(null); } }

async function r3SkPng() {
  const b = await captureCanvas('image/png'); if (!b) return toast('Could not capture the view');
  const bmp = await createImageBitmap(b), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  if (!R3.sk.hiddenByMove) r3SkPaint(x, c.width, c.height, R3.sk.strokes);
  const out = await new Promise(r => c.toBlob(r, 'image/png'));
  saveFile(fnSafe((currentView?.name || active?.doc.name || 'view') + '_sketch') + '_' + today() + '.png', out, 'image/png').then(ok => ok && toast('Picture saved'));
}

function sketchHtml() {
  const tb = (t, l) => '<button data-r3skt="' + t + '"' + (R3.sk.tool === t ? ' class="on"' : '') + '>' + l + '</button>';
  return '<h3>Sketch on the view</h3><p class="mute" style="margin:0 0 6px">Draw over the 3D view, then save a viewpoint (the sketch is stored with it) or export a picture. If the view moves, the sketch hides until you go back.</p>' +
    '<div class="r3pg">' + tb('pen', 'Pen') + tb('arrow', 'Arrow') + tb('cloud', 'Cloud') + tb('text', 'Text') + tb('off', 'Stop drawing') + '</div>' +
    '<div class="r3row"><input id="r3sktext" placeholder="Text to place (then click in the view)" value="' + esc(R3.sk.text) + '"></div>' +
    '<div class="r3row"><label class="mute">Colour <input id="r3skc" type="color" value="' + R3.sk.color + '" style="width:40px;flex:none"></label><label class="mute">Width <input id="r3skw" type="range" min="1" max="10" value="' + R3.sk.width + '" style="width:100px;flex:none"></label></div>' +
    '<div class="r3row"><button data-r3sk="undo"' + (R3.sk.strokes.length ? '' : ' disabled') + '>Undo</button><button data-r3sk="clear"' + (R3.sk.strokes.length ? '' : ' disabled') + '>Clear</button><button data-r3sk="png">Export picture</button><button data-r3sk="save" class="on"' + (R3.sk.strokes.length ? '' : ' disabled') + '>' + (currentView ? 'Save into “' + esc(currentView.name) + '”' : 'Save as viewpoint') + '</button></div>' +
    '<p class="mute">' + R3.sk.strokes.length + ' mark' + (R3.sk.strokes.length === 1 ? '' : 's') + (R3.sk.fromView ? ' · from viewpoint “' + esc(R3.sk.fromView) + '”' : '') + '</p>';
}
