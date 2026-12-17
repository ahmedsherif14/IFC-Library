'use strict';
/* comments/sketch.js: sketch markups over the view. Marks are stored in screen fractions (0..1) with the camera they were drawn from.
   Kinds: pen, hl (highlighter), line, arrow, rect, ellipse, cloud, text, leader (an arrow to a point with text at its tail).
   The select tool (sel) picks one mark: drag to move it, Delete to remove it. */

let r3SkCv;

function wire_comments_sketch() {
  r3SkCv = (() => { const c = document.createElement('canvas'); c.id = 'r3sk'; stage.appendChild(c); return c; })();
  r3SkNote = r3Float('r3sknote');
  controls.addEventListener('change', () => { if (!R3.sk.strokes.length || R3.sk.cur) return; const moved = !r3SkSameCam(R3.sk.cam); if (moved !== R3.sk.hiddenByMove) { R3.sk.hiddenByMove = moved; r3SkDraw(); } });
  addEventListener('resize', () => r3SkDraw());
  r3SkCv.addEventListener('pointerdown', e => {
    if (R3.sk.tool === 'off') return; e.preventDefault(); e.stopPropagation();
    const p = r3SkXY(e);
    if (R3.sk.tool === 'sel') {
      if (R3.sk.hiddenByMove) return;
      const i = skHit(p); R3.sk.pick = i < 0 ? null : i; R3.sk.drag = i < 0 ? null : {p, moved:false};
      if (i >= 0) r3SkCv.setPointerCapture(e.pointerId);
      r3SkDraw(); r3Rerender('sketch'); return;
    }
    if (!R3.sk.strokes.length || R3.sk.hiddenByMove) { R3.sk.strokes = R3.sk.hiddenByMove ? [] : R3.sk.strokes; R3.sk.cam = r3SkCam(); R3.sk.hiddenByMove = false; R3.sk.fromView = null; R3.sk.undo = []; }
    R3.sk.pick = null;
    if (R3.sk.tool === 'text') { mkbTxtAt(p, e); return; }
    R3.sk.cur = {t:R3.sk.tool, c:R3.sk.color, w:R3.sk.width, pts:[p]}; r3SkCv.setPointerCapture(e.pointerId);
  });
  r3SkCv.addEventListener('pointermove', e => {
    const d = R3.sk.drag;
    if (d && R3.sk.pick != null) {   /* move the picked mark */
      const p = r3SkXY(e, true), dx = p[0] - d.p[0], dy = p[1] - d.p[1], s = R3.sk.strokes[R3.sk.pick]; if (!s || (!dx && !dy)) return;
      if (!d.moved) { skSnap(); d.moved = true; }
      s.pts = s.pts.map(q => [q[0] + dx, q[1] + dy]); d.p = p; r3SkDraw(); return;
    }
    const s = R3.sk.cur; if (!s) return; const p = r3SkXY(e); if (s.t === 'pen' || s.t === 'hl') s.pts.push(p); else s.pts[1] = p; r3SkDraw();
  });
  r3SkCv.addEventListener('pointerup', e => {
    if (R3.sk.drag) { R3.sk.drag = null; r3SkDraw(); r3Rerender('sketch'); return; }
    const s = R3.sk.cur; if (!s) return; R3.sk.cur = null;
    if (s.pts.length > 1 && skBig(s)) {
      if (s.t === 'leader') { mkbTxtAt(s.pts[1], e, s); r3SkDraw(); return; }   // the text goes at the tail; the mark is added once it is typed
      skSnap(); R3.sk.strokes.push(s);
    }
    r3SkDraw(); r3Rerender('sketch');
  });
  /* Delete or Backspace removes the picked mark (before the app's own Delete, which hides the selected items) */
  addEventListener('keydown', e => {
    if (!/^(Delete|Backspace)$/.test(e.key) || R3.sk.tool !== 'sel' || R3.sk.pick == null || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    e.preventDefault(); e.stopImmediatePropagation(); skDelPick();
  }, true);
}

let r3SkNote;

/* undo history: a copy of the marks before each change */
function skSnap() { (R3.sk.undo ||= []).push(R3.sk.strokes.map(s => ({...s, pts:s.pts.map(p => [...p])}))); if (R3.sk.undo.length > 60) R3.sk.undo.shift(); }

function skUndo() {
  const u = R3.sk.undo || []; R3.sk.pick = null;
  if (u.length) R3.sk.strokes = u.pop(); else R3.sk.strokes.pop();
  if (!R3.sk.strokes.length) { R3.sk.hiddenByMove = false; R3.sk.fromView = null; }
}

function skDelPick() { const i = R3.sk.pick; if (i == null || !R3.sk.strokes[i]) return; skSnap(); R3.sk.strokes.splice(i, 1); R3.sk.pick = null; r3SkDraw(); r3Rerender('sketch'); }

/* a drag shorter than a few pixels is a click, not a mark */
const skBig = s => { const r = stage.getBoundingClientRect(), a = s.pts[0], b = s.pts[s.pts.length - 1]; return s.t === 'pen' || s.t === 'hl' ? s.pts.length > 2 || Math.hypot((b[0] - a[0]) * r.width, (b[1] - a[1]) * r.height) > 3 : Math.hypot((b[0] - a[0]) * r.width, (b[1] - a[1]) * r.height) > 4; };

/* back to the camera the sketch was drawn from */
function r3SkBack() { if (!R3.sk.cam) return; camera.position.fromArray(R3.sk.cam.pos); controls.target.fromArray(R3.sk.cam.target); camera.lookAt(controls.target); controls.update(); R3.sk.hiddenByMove = false; }

function r3SkCam() { return {pos:camera.position.toArray().map(x => +x.toFixed(5)), target:controls.target.toArray().map(x => +x.toFixed(5))}; }

function r3SkSameCam(c) { if (!c) return true; const p = new THREE.Vector3(...c.pos), t = new THREE.Vector3(...c.target), d = Math.max(1e-3, p.distanceTo(t)); return p.distanceTo(camera.position) < d * 0.002 && t.distanceTo(controls.target) < d * 0.002; }

/* a mark as polylines in screen fractions (for picking, BCF lines and the pick box); text has none */
function skOutline(s) {
  const P = s.pts; if (!P.length) return [];
  const a = P[0], b = P[P.length - 1], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  if (s.t === 'pen' || s.t === 'hl') return [P];
  if (s.t === 'line' || s.t === 'leader') return [[a, b]];
  if (s.t === 'arrow') { const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), hl = Math.min(0.03, Math.hypot(b[0] - a[0], b[1] - a[1]) / 3);
    return [[a, b], [[b[0] - hl * Math.cos(ang - 0.45), b[1] - hl * Math.sin(ang - 0.45)], b, [b[0] - hl * Math.cos(ang + 0.45), b[1] - hl * Math.sin(ang + 0.45)]]]; }
  if (s.t === 'rect' || s.t === 'cloud') return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
  if (s.t === 'ellipse') { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2; return [Array.from({length:33}, (_, i) => [cx + rx * Math.cos(i / 16 * Math.PI), cy + ry * Math.sin(i / 16 * Math.PI)])]; }
  return [];
}

const skFont = (s, k) => Math.round((12 + s.w * 3) * k);

/* the box a text label takes, in pixels of a W x H picture */
function skTextBox(s, W, H) {
  const k = Math.max(W, H) / 1000, f = skFont(s, k), p = s.t === 'leader' ? s.pts[1] : s.pts[0]; if (!p || !s.text) return null;
  const c = skTextBox.cv || (skTextBox.cv = document.createElement('canvas').getContext('2d')); c.font = '600 ' + f + 'px system-ui,sans-serif';
  const w = c.measureText(s.text).width, x = p[0] * W, y = p[1] * H, left = s.t === 'leader' && s.pts[0][0] > p[0] ? x - w - 6 * k : x + (s.t === 'leader' ? 6 * k : 0);
  return {x:left - 4 * k, y:y - f * 0.75, w:w + 8 * k, h:f * 1.5, tx:left, ty:y, f};
}

/* the topmost mark under a point, or -1 */
function skHit(p) {
  const r = stage.getBoundingClientRect(), W = r.width, H = r.height, X = p[0] * W, Y = p[1] * H;
  const seg = (a, b) => { const ax = a[0] * W, ay = a[1] * H, bx = b[0] * W, by = b[1] * H, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / L)) : 0; return Math.hypot(X - ax - t * dx, Y - ay - t * dy); };
  for (let i = R3.sk.strokes.length - 1; i >= 0; i--) {
    const s = R3.sk.strokes[i], tol = 7 + (s.t === 'hl' ? s.w * 2 : s.w / 2);
    const b = skTextBox(s, W, H); if (b && X >= b.x && X <= b.x + b.w && Y >= b.y && Y <= b.y + b.h) return i;
    for (const pl of skOutline(s)) for (let j = 1; j < pl.length; j++) if (seg(pl[j - 1], pl[j]) < tol) return i;
    if (s.t === 'pen' && s.pts.length === 1 && seg(s.pts[0], s.pts[0]) < tol) return i;
  }
  return -1;
}

function r3SkPaint(ctx, W, H, strokes) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of strokes) {
    const P = s.pts.map(([x, y]) => [x * W, y * H]), k = Math.max(W, H) / 1000; ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = s.w * k; ctx.globalAlpha = 1;
    const a = P[0], b = P[P.length - 1], poly = pl => { ctx.beginPath(); ctx.moveTo(...pl[0]); for (const q of pl.slice(1)) ctx.lineTo(...q); ctx.stroke(); };
    const head = (from, to, hl) => { const ang = Math.atan2(to[1] - from[1], to[0] - from[0]); ctx.beginPath(); ctx.moveTo(...to); ctx.lineTo(to[0] - hl * Math.cos(ang - 0.45), to[1] - hl * Math.sin(ang - 0.45)); ctx.lineTo(to[0] - hl * Math.cos(ang + 0.45), to[1] - hl * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill(); };
    const label = () => { const t = skTextBox(s, W, H); if (!t) return; ctx.font = '600 ' + t.f + 'px system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4 * k; ctx.strokeStyle = '#fff'; ctx.strokeText(s.text, t.tx, t.ty); ctx.fillStyle = s.c; ctx.fillText(s.text, t.tx, t.ty); };
    if (!P.length) continue;
    if (s.t === 'pen') poly(P);
    else if (s.t === 'hl') { ctx.globalAlpha = 0.35; ctx.lineWidth = Math.max(8, s.w * 5) * k; ctx.lineCap = 'butt'; poly(P); ctx.lineCap = 'round'; ctx.globalAlpha = 1; }
    else if (P.length < 2) { if (s.t === 'text' && s.text) label(); }
    else if (s.t === 'line') poly([a, b]);
    else if (s.t === 'arrow') { poly([a, b]); head(a, b, Math.max(10, s.w * 4) * k); }
    else if (s.t === 'leader') { poly([b, a]); head(b, a, Math.max(9, s.w * 3.5) * k); label(); }
    else if (s.t === 'rect') ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    else if (s.t === 'ellipse') { ctx.beginPath(); ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, 2 * Math.PI); ctx.stroke(); }
    else if (s.t === 'cloud') { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), r = Math.max(6, 14 * k);
      const edge = (xa, ya, xb, yb) => { const L = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(L / (2 * r))), dx = (xb - xa) / n, dy = (yb - ya) / n, ang = Math.atan2(dy, dx);
        for (let i = 0; i < n; i++) { const cx = xa + dx * (i + 0.5), cy = ya + dy * (i + 0.5), rr = Math.hypot(dx, dy) / 2; ctx.beginPath(); ctx.arc(cx, cy, rr, ang + Math.PI, ang + 2 * Math.PI); ctx.stroke(); } };
      edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0); }
    if (s.t === 'text' && s.text) label();
  }
  ctx.globalAlpha = 1;
}

/* the dashed box round the picked mark (on screen only, never in pictures) */
function skPickBox(ctx, W, H) {
  const s = R3.sk.strokes[R3.sk.pick]; if (!s) return;
  const xs = [], ys = []; for (const pl of skOutline(s)) for (const p of pl) { xs.push(p[0] * W); ys.push(p[1] * H); }
  const t = skTextBox(s, W, H); if (t) { xs.push(t.x, t.x + t.w); ys.push(t.y, t.y + t.h); }
  if (!xs.length) return; const pad = 6 * (W / Math.max(1, r3SkCv.clientWidth)), x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  ctx.save(); ctx.setLineDash([5 * pad / 6, 4 * pad / 6]); ctx.lineWidth = pad / 4; ctx.strokeStyle = '#2563eb'; ctx.strokeRect(x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0); ctx.restore();
}

function r3SkDraw() {
  const r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (r3SkCv.width !== W || r3SkCv.height !== H) { r3SkCv.width = W; r3SkCv.height = H; }
  const ctx = r3SkCv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  if (R3.sk.pick != null && (!R3.sk.strokes[R3.sk.pick] || R3.sk.tool !== 'sel')) R3.sk.pick = null;
  const show = R3.sk.strokes.length && !R3.sk.hiddenByMove; r3SkCv.style.display = show || R3.sk.cur || R3.sk.tool !== 'off' ? '' : 'none';
  if (show) r3SkPaint(ctx, W, H, R3.sk.strokes); if (R3.sk.cur) r3SkPaint(ctx, W, H, [R3.sk.cur]);
  if (show && R3.sk.pick != null) skPickBox(ctx, W, H);
  r3SkNote.hidden = !(R3.sk.strokes.length && R3.sk.hiddenByMove);
  mkbRender();
  if (!r3SkNote.hidden) r3SkNote.innerHTML = '<span class="mute">Sketch hidden: the view moved.</span> <button class="ic" data-mkb="back">Back to sketch view</button> <button class="ic" data-mkb="clear">Clear sketch</button>';
}

/* screen fractions of a pointer event; free = not held inside the view (for moving a mark) */
const r3SkXY = (e, free) => { const r = r3SkCv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; return free ? [x, y] : [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]; };

function r3SkSetTool(t) { R3.sk.tool = t; if (t !== 'sel') R3.sk.pick = null; r3SkCv.classList.toggle('draw', t !== 'off'); r3SkCv.classList.toggle('pick', t === 'sel'); if (t !== 'off') { setMeasure?.(null); } r3SkDraw(); }

async function r3SkPng() {
  const b = await captureCanvas('image/png'); if (!b) return toast('Could not capture the view');
  const bmp = await createImageBitmap(b), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  if (!R3.sk.hiddenByMove) r3SkPaint(x, c.width, c.height, R3.sk.strokes);
  const out = await new Promise(r => c.toBlob(r, 'image/png'));
  saveFile(fnSafe((currentView?.name || active?.doc.name || 'view') + '_sketch') + '_' + today() + '.png', out, 'image/png').then(ok => ok && toast('Picture saved'));
}

/* Review > Sketch: the Markup bar's controls in the side panel (one look, one set of actions: mkbBody in markup-bar.js) */
function sketchHtml() {
  const vid = mkbEl.hidden ? mkbCurView() : mkbFor, v = vid ? savedViews.find(x => x.id === vid) || null : null, n = R3.sk.strokes.length;
  return '<h3>Sketch on the view</h3><p class="mute" style="margin:0 0 6px">Pick a tool and draw over the 3D view. Click the tool again to stop drawing. With the arrow pointer, click a mark to move it or press Delete to remove it. If the view moves, the sketch hides until you go back.</p>' +
    '<div class="mkbset mkbpanel"><div class="mkbhd"><span class="mute">' + (v ? 'On viewpoint “' + esc(v.name) + '”' : 'Saves as a new viewpoint') + ' · ' + n + ' mark' + (n === 1 ? '' : 's') + '</span>' +
    (mkbEl.hidden ? '<button data-mkb="bar" title="Show these tools as a bar over the view">Open on the view</button>' : '') + '</div>' + mkbBody(v, true) + '</div>';
}
