'use strict';
/* ui/loading.js: loading card */

/* several models opening together (a coordination model or saved view): {i, n} while they load */
let ldMulti = null;

const ldOverall = f => ldMulti ? Math.min(1, (ldMulti.i + f) / ldMulti.n) : f;

const ldStep = async fn => { try { return await fn(); } finally { if (ldMulti && ++ldMulti.i >= ldMulti.n) ldMulti = null; } };

const ldTitle = t => ldMulti ? 'Model ' + (ldMulti.i + 1) + ' of ' + ldMulti.n + ': ' + t : t;

/* ================= loading: one small card ================= */
/* the loading card: title, step and percent, plus an All models bar when several load */
function veil(title, sub, pct) {
  $('veil').hidden = !title;
  if (title) { $('vt').textContent = title; $('vs').textContent = sub || ''; $('prog').hidden = pct == null; if (pct != null) $('pbar').style.width = Math.round(pct*100) + '%'; }
  const busy = !!title && /…\s*$/.test(title), v = $('veil');
  v.classList.toggle('ldcard', busy);
  if (!busy) { v.querySelector('.ldall')?.remove(); return; }
  const m = /all models (\d+)%/.exec(sub || ''); let all = v.querySelector('.ldall');
  $('vs').textContent = (sub || '').replace(/\s*·\s*all models \d+%/, '') + (pct != null ? ' · ' + Math.round(pct * 100) + '%' : '');
  if (m) { if (!all) { all = document.createElement('div'); all.className = 'ldall'; all.innerHTML = '<span>All models</span><div class="prog"><i></i></div><b></b>'; v.firstElementChild.appendChild(all); } all.querySelector('i').style.width = m[1] + '%'; all.querySelector('b').textContent = m[1] + '%'; }
  else all?.remove();
}

