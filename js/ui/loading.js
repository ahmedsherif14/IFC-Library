'use strict';
/* ui/loading.js: loading card */

/* several models opening together (a coordination model or saved view): {i, n} while they load */
let ldMulti = null;

const ldOverall = f => ldMulti ? Math.min(1, (ldMulti.i + f) / ldMulti.n) : f;

const ldStep = async fn => { try { return await fn(); } finally { if (ldMulti && ++ldMulti.i >= ldMulti.n) ldMulti = null; } };

const ldTitle = t => ldMulti ? 'Model ' + (ldMulti.i + 1) + ' of ' + ldMulti.n + ': ' + t : t;

/* ================= loading: one small card ================= */
/* Cancel on the card while a load can be stopped (set by guarded in model/load.js) */
let ldCancel = null;

/* buttons on the card: [[label, fn], …]; kept when unchanged so a click isn't lost to a re-render */
function ldButtons(v, btns) {
  let r = v.querySelector('.ldbtns');
  if (!btns.length) return r?.remove();
  if (!r) { r = document.createElement('div'); r.className = 'ldbtns'; v.firstElementChild.appendChild(r); }
  const k = btns.map(b => b[0]).join('|');
  if (r.dataset.k !== k) { r.dataset.k = k; r.innerHTML = btns.map((b, i) => '<button data-ldb="' + i + '"' + (i === 0 && btns.length > 1 ? ' class="on"' : '') + '>' + esc(b[0]) + '</button>').join(''); }
  r.onclick = e => { const b = e.target.closest('[data-ldb]'); if (b) btns[+b.dataset.ldb]?.[1](); };
}

/* the loading card: title, step and percent, plus an All models bar when several load.
   pct: 0..1, null = no bar, 'ind' = moving bar when the size of the step isn't known */
function veil(title, sub, pct) {
  const v = $('veil'), ind = pct === 'ind'; if (ind) pct = null;
  v.hidden = !title; v.classList.remove('lderr');
  if (title) { $('vt').textContent = title; $('vs').textContent = sub || ''; $('prog').hidden = pct == null && !ind; $('prog').classList.toggle('ind', ind); if (pct != null) $('pbar').style.width = Math.round(pct*100) + '%'; }
  const busy = !!title && /…\s*$/.test(title);
  v.classList.toggle('ldcard', busy);
  if (!busy) { v.querySelector('.ldall')?.remove(); ldButtons(v, []); return; }
  const m = /all models (\d+)%/.exec(sub || ''); let all = v.querySelector('.ldall');
  $('vs').textContent = (sub || '').replace(/\s*·\s*all models \d+%/, '') + (pct != null ? ' · ' + Math.round(pct * 100) + '%' : '');
  if (m) { if (!all) { all = document.createElement('div'); all.className = 'ldall'; all.innerHTML = '<span>All models</span><div class="prog"><i></i></div><b></b>'; v.firstElementChild.insertBefore(all, v.querySelector('.ldbtns')); } all.querySelector('i').style.width = m[1] + '%'; all.querySelector('b').textContent = m[1] + '%'; }
  else all?.remove();
  ldButtons(v, ldCancel ? [['Cancel', () => ldCancel?.()]] : []);
}

/* nothing loading: an empty view asks for a model, otherwise the card goes away */
function veilIdle() { if (views.length) veil(null); else veil('Pick a model from the library', 'IFC files Claude makes in any chat land here, grouped by project.'); }

/* a failed load: small card with the reason, Retry and Close */
function ldError(title, msg, retry) {
  veil(title, msg); const v = $('veil');
  v.classList.add('ldcard', 'lderr');
  ldButtons(v, [...(retry ? [['Retry', () => { veilIdle(); retry(); }]] : []), ['Close', veilIdle]]);
}
