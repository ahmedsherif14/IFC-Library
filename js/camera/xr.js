'use strict';
/* camera/xr.js: QR code to a view or model (deep link), Enter VR (WebXR, only when the browser offers it),
   and phone look-around (turn the phone to look while walking). No native apps, no libraries. */

/* ================= QR code encoder (byte mode, error correction level M, versions 1-40), after the public QR spec ================= */
const QR_ECC_M = [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28];
const QR_BLK_M = [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49];

function qrRawModules(v) { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; }
const qrDataCw = v => Math.floor(qrRawModules(v) / 8) - QR_ECC_M[v] * QR_BLK_M[v];
function qrMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; }
function qrDivisor(deg) { const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = qrMul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = qrMul(root, 2); } return r; }
function qrRemainder(data, div) { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= qrMul(c, f); }); } return r; }
function qrAlignPos(v, size) { if (v === 1) return []; const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p); return r; }

/* returns a square array of booleans (true = dark), or null when the text is too long */
function qrEncode(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1; for (; v <= 40; v++) if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= qrDataCw(v) * 8) break; if (v > 40) return null;
  const bits = [], put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); bytes.forEach(b => put(b, 8));
  const cap = qrDataCw(v) * 8; put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
  for (let pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  /* split into blocks, add error correction, interleave */
  const nb = QR_BLK_M[v], ecl = QR_ECC_M[v], raw = Math.floor(qrRawModules(v) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = qrDivisor(ecl), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const dat = data.slice(k, k + shortLen - ecl + (i < nShort ? 0 : 1)); k += dat.length; const ecc = qrRemainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ecc)); }
  const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= nShort) all.push(b[i]); });
  /* the grid */
  const size = v * 4 + 17, M = [...Array(size)].map(() => new Array(size).fill(false)), F = [...Array(size)].map(() => new Array(size).fill(false));
  const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); }
  const al = qrAlignPos(v, size), na = al.length;
  for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  const fmt = mask => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, g = i => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i)); set(8, size - 8, true); };
  fmt(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, d); set(c, a, d); } }
  let i = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert; if (!F[y][x] && i < all.length * 8) { M[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; } } }
  /* mask 0 is valid for every reader; the format bits say which mask is used */
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && (x + y) % 2 === 0) M[y][x] = !M[y][x];
  return M;
}

function qrCanvas(text, px = 6) {
  const M = qrEncode(text); if (!M) return null; const q = 4, n = M.length, c = document.createElement('canvas'); c.width = c.height = (n + q * 2) * px;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (M[y][x]) g.fillRect((x + q) * px, (y + q) * px, px, px);
  return c;
}

/* ================= QR window: a link that opens the app at this viewpoint, comment or model ================= */
let qrPop;
const QR_APP = 'https://claude.ai/artifact/Dy1BUovAjm39Btuvgw1qLV';

function qrShow(id, title) {
  const url = QR_APP + '#' + id, c = qrCanvas(url); if (!c) return toast('That link is too long for a QR code');
  qrPop.innerHTML = '<div class="qrhd"><b>' + esc(title) + '</b><button class="wib" data-qr="x" aria-label="Close">✕</button></div>';
  c.className = 'qrimg'; qrPop.appendChild(c);
  qrPop.insertAdjacentHTML('beforeend', '<p class="mute">Scan with a phone to open the IFC Library at this place. It opens only for people the library is shared with.</p><div class="row"><button data-qr="copy">Copy link</button><button data-qr="png">Save picture</button><button data-qr="print">Print</button></div>');
  qrPop.dataset.url = url; qrPop.dataset.name = title; qrPop.hidden = false;
}

function qrHere() {
  if (typeof currentView !== 'undefined' && currentView?.id) return qrShow(currentView.id, 'Viewpoint: ' + (currentView.name || 'this view'));
  if (active?.doc?.id) return qrShow(active.doc.id, 'Model: ' + (active.doc.name || 'this model'));
  toast('Open a saved model or viewpoint first: the QR code opens a saved place');
}

/* ================= Enter VR: WebXR, shown only when the browser says it can ================= */
let xrOK = false, xrSess = null, xrBack = null;

async function xrCheck() { try { xrOK = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch { xrOK = false; } }

async function xrEnter() {
  if (xrSess) return xrSess.end();
  if (!views.length) return toast('Open a model first');
  try {
    if (walk) stopWalk(); if (ortho) setOrtho(false);
    const s = await navigator.xr.requestSession('immersive-vr', {optionalFeatures:['local-floor']});
    xrBack = {p:camera.position.clone(), t:controls.target.clone()};
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(s); xrSess = s;
    /* stand where the camera was, feet one eye height below it */
    const base = renderer.xr.getReferenceSpace(), p = xrBack.p;
    if (base && window.XRRigidTransform) renderer.xr.setReferenceSpace(base.getOffsetReferenceSpace(new XRRigidTransform({x:-p.x, y:-(p.y - (walkOpt?.eye || EYE_H)), z:-p.z})));
    const tick = () => { if (!xrSess) return; redraw(); xrSess.requestAnimationFrame(tick); }; xrSess.requestAnimationFrame(tick);
    s.addEventListener('end', () => { xrSess = null; renderer.xr.enabled = false; if (xrBack) { camera.position.copy(xrBack.p); controls.target.copy(xrBack.t); camera.lookAt(controls.target); controls.update(); } resize(); redraw(); toast('Left VR'); });
    toast('VR: look around with the headset. Take it off or press its menu button to leave');
  } catch (e) { toast('VR could not start here (' + (e?.message || 'not allowed') + ')'); }
}

/* ================= phone look-around: while walking, turn the phone to look (device orientation) ================= */
let ornOn = false, ornYaw0 = null, ornGot = false;
const ornQ = new THREE.Quaternion(), ornE = new THREE.Euler(), ornX = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), ornZ = new THREE.Quaternion();
const ornCan = () => 'DeviceOrientationEvent' in window && (navigator.maxTouchPoints > 0 || zPhone());

function ornMove(e) {
  if (!ornOn || !walk || e.alpha == null) return; ornGot = true; const r = Math.PI / 180, so = (screen.orientation?.angle || window.orientation || 0) * r;
  ornE.set(e.beta * r, e.alpha * r, -e.gamma * r, 'YXZ'); ornQ.setFromEuler(ornE).multiply(ornX).multiply(ornZ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -so));
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(ornQ), yaw = Math.atan2(-d.x, -d.z);
  if (ornYaw0 == null) ornYaw0 = walk.yaw - yaw;   // keep looking the way you were when it was switched on
  walk.yaw = yaw + ornYaw0; walk.pitch = Math.max(-1.45, Math.min(1.45, Math.asin(Math.max(-1, Math.min(1, d.y)))));
}

async function ornToggle(on) {
  on = on == null ? !ornOn : on;
  if (on && typeof DeviceOrientationEvent.requestPermission === 'function') { try { if (await DeviceOrientationEvent.requestPermission() === 'denied') return toast('Motion access was not allowed'); } catch { return toast('Motion access was not allowed'); } }
  ornOn = on; ornYaw0 = null; ornGot = false; walkGrp?.querySelector('[data-wk2=orn]')?.classList.toggle('on', ornOn);
  if (ornOn) { toast('Turn the phone to look around. Drag still works'); setTimeout(() => { if (ornOn && !ornGot) { ornOn = false; walkGrp?.querySelector('[data-wk2=orn]')?.classList.remove('on'); toast('This browser gives no motion data here'); } }, 2000); }
}

function wire_camera_xr() {
  qrPop = document.createElement('div'); qrPop.className = 'qrpop'; qrPop.hidden = true; document.body.appendChild(qrPop);
  qrPop.addEventListener('click', e => {
    const a = e.target.closest('[data-qr]')?.dataset.qr; if (!a) return; const url = qrPop.dataset.url, c = qrPop.querySelector('canvas');
    if (a === 'x') qrPop.hidden = true;
    else if (a === 'copy') navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast(url));
    else if (a === 'png') { const l = document.createElement('a'); l.href = c.toDataURL('image/png'); l.download = 'QR ' + qrPop.dataset.name.replace(/[\\/:*?"<>|]/g, '') + '.png'; l.click(); }
    else if (a === 'print') { const w = open(''); if (!w) return toast('Printing is blocked here: use Save picture'); w.document.write('<title>QR</title><body style="text-align:center;font:16px sans-serif"><h3>' + esc(qrPop.dataset.name) + '</h3><img src="' + c.toDataURL() + '" style="width:60mm"><p>' + esc(url) + '</p>'); w.document.close(); w.print(); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !qrPop.hidden) { qrPop.hidden = true; e.stopImmediatePropagation(); } }, true);
  addEventListener('deviceorientation', ornMove);
  xrCheck();
  /* the phone look-around switch lives in the Walk group in the toolbar, on touch devices only */
  if (walkGrp && ornCan()) {
    const stop = walkGrp.querySelector('[data-wk2=stop]');
    stop?.insertAdjacentHTML('beforebegin', '<button class="tb" data-wk2="orn" title="Turn the phone to look around">' + SVG('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M3 8a9 9 0 000 8M21 8a9 9 0 010 8"/>') + '<span>Phone look</span></button>');
    walkGrp.addEventListener('click', e => { if (e.target.closest('[data-wk2=orn]')) ornToggle(); });
  }
}
