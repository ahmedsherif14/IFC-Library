'use strict';
/* core/errors.js: catches errors the app did not handle, shows a small toast with "Copy details", keeps a short log
   (errLog) that the checklist's "Copy for Claude" adds to its brief; and versions the layout and settings kept on this
   device so a layout saved by an older round is migrated or reset instead of half-applied (stateMigrate). */

const ERR_MAX = 25;
let errLog = [], errLast = 0;

/* "ifc-library-app.js:1234:5" → "ui/panels.js:88" so the log names the file to look in */
function errWhere(stack) {
  return String(stack || '').split('\n').slice(0, 6).map(l => l.replace(/ifc-library-app\.js:(\d+)(?::\d+)?/g, (m, n) => { try { return window.__ifcWhere ? window.__ifcWhere(+n) : m; } catch { return m; } }).trim()).join('\n');
}

function errNote(kind, err, extra) {
  const msg = String(err?.message || err || 'Unknown error').slice(0, 300);
  if (/ResizeObserver loop|Script error\.?$/i.test(msg)) return;   // browser noise, not app errors
  const at = new Date().toISOString(), where = errWhere(err?.stack || extra || '');
  const last = errLog[errLog.length - 1];
  if (last && last.msg === msg && last.where === where) { last.n = (last.n || 1) + 1; last.at = at; }
  else errLog.push({at, kind, msg, where, n: 1});
  if (errLog.length > ERR_MAX) errLog = errLog.slice(-ERR_MAX);
  store.set('errLog', errLog);
  if (performance.now() - errLast > 4000) { errLast = performance.now(); errToast(msg); }
}

function errText(list = errLog) {
  if (!list.length) return '';
  return 'Recent app errors (newest last), ' + navigator.userAgent.replace(/^Mozilla\/5\.0 /, '') + ':\n' +
    list.map(e => '- ' + e.at.slice(0, 19).replace('T', ' ') + ' ' + e.kind + (e.n > 1 ? ' ×' + e.n : '') + ': ' + e.msg + (e.where ? '\n    ' + e.where.split('\n').slice(0, 3).join('\n    ') : '')).join('\n');
}

function errToast(msg) {
  document.querySelectorAll('.errtoast').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'errtoast'; d.setAttribute('role', 'alert');
  d.innerHTML = '<span>Something went wrong: ' + esc(msg.slice(0, 120)) + '</span><button type="button" data-errcopy>Copy details</button><button type="button" class="ic" data-errx aria-label="Close">✕</button>';
  d.addEventListener('click', e => {
    if (e.target.closest('[data-errcopy]')) { copyText(errText(), 'Error details copied: paste them to Claude'); d.remove(); }
    else if (e.target.closest('[data-errx]')) d.remove();
  });
  document.body.appendChild(d); setTimeout(() => d.remove(), 9000);
}

/* ---------- stored layout and settings: one version for everything kept on this device ---------- */
const STATE_VER = 2;
/* key → check that the stored value still has the shape this version reads; a value that fails is dropped (the app then uses its default) */
const STATE_SHAPE = {
  dock3: v => v && typeof v === 'object' && !Array.isArray(v) && ['L', 'R', 'B'].every(s => v[s] == null || typeof v[s] === 'object'),
  zones2: v => v && typeof v === 'object' && Array.isArray(v.A) && Array.isArray(v.B),
  panels: v => v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => x && typeof x === 'object' && (!x.mode || ['dock', 'float', 'hide'].includes(x.mode))),
  rdock: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
  dkPins: v => Array.isArray(v),
  tabOrder: v => Array.isArray(v),
  uiHide: v => Array.isArray(v),
  sideSize: v => ['min', 'normal', 'max'].includes(v),
  sidepos: v => ['left', 'right', 'top', 'bottom'].includes(v),
  sidefloat: v => v == null || typeof v === 'object',
  setWin: v => v == null || (typeof v === 'object' && [v.x, v.y, v.w, v.h].every(Number.isFinite) && v.w > 200 && v.h > 150),
  keymap: v => v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => typeof x === 'string'),
  units: v => ['ftin', 'in', 'mm', 'm'].includes(v),
  theme: v => ['system', 'light', 'dark'].includes(v),
  uiSize: v => ['compact', 'normal', 'large'].includes(v),
  qa: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
  ribHide: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
  workspaces: v => v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(w => w && typeof w === 'object' && w.keys && typeof w.keys === 'object'),
};

function stateMigrate() {
  const was = store.get('stateVer', 0), dropped = [];
  for (const [k, ok] of Object.entries(STATE_SHAPE)) {
    const raw = localStorage.getItem('ifclib.' + k); if (raw == null) continue;
    let v, good = false; try { v = JSON.parse(raw); good = !!ok(v); } catch {}
    if (!good) { localStorage.removeItem('ifclib.' + k); dropped.push(k); }
  }
  /* version steps: add one block per future change of a stored shape, e.g. if (was < 3) { … rename or convert keys … } */
  if (was < 2) { /* round 37: first versioned layout; nothing to convert, the shape checks above clean old values */ }
  if (was !== STATE_VER) store.set('stateVer', STATE_VER);
  if (dropped.length) { stateDropped = dropped; console.warn('IFC Library: reset stored', dropped.join(', '), 'from an older layout'); }
}

let stateDropped = [];

/* Settings › Panels and layout › Reset everything on this device (keeps nothing but the library itself, which lives online) */
function stateResetAll() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('ifclib.') && k !== 'ifclib.errLog') localStorage.removeItem(k);
  location.reload();
}

function wire_core_errors() {
  errLog = store.get('errLog', []); if (!Array.isArray(errLog)) errLog = [];
  addEventListener('error', e => { if (e.target && e.target !== window) return; errNote('Error', e.error || e.message, e.filename ? e.filename + ':' + e.lineno : ''); });
  addEventListener('unhandledrejection', e => errNote('Promise', e.reason));
  try { stateMigrate(); } catch (e) { console.warn('stateMigrate', e); }
  window.__ifcErrors = () => errText();
}

function wire_core_errors_2() {
  if (stateDropped.length) setTimeout(() => toast('Your saved layout was from an older version, so part of it was reset'), 1500);
}
