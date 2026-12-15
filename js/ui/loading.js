'use strict';
/* ui/loading.js: loading card and bar */

let veil = veil_0;

/* several models opening together (a coordination model or saved view): {i, n} while they load */
let ldMulti = null;

const ldOverall = f => ldMulti ? Math.min(1, (ldMulti.i + f) / ldMulti.n) : f;

const ldStep = async fn => { try { return await fn(); } finally { if (ldMulti && ++ldMulti.i >= ldMulti.n) ldMulti = null; } };

const ldTitle = t => ldMulti ? 'Model ' + (ldMulti.i + 1) + ' of ' + ldMulti.n + ': ' + t : t;

function veil_0(title, sub, pct) { $('veil').hidden = !title; if (!title) return; $('vt').textContent = title; $('vs').textContent = sub || ''; $('prog').hidden = pct == null; if (pct != null) $('pbar').style.width = Math.round(pct*100) + '%'; }

/* ================= round 14 ================= */

/* ---------- loading bar: a slim strip under the top bar while a model downloads and builds (runs on the GPU side, so it keeps moving while geometry is built) ---------- */
let ldBar;

function wire_ui_loading() {
  ldBar = document.createElement('div');
}

function veil_1(title, sub, pct) { const f = veil_0;
  f(title, sub, pct);
  const busy = !!title && /…\s*$/.test(title); ldBar.hidden = !busy; if (!busy) return;
  ldBar.querySelector('span').textContent = title.replace(/…\s*$/, '…') + (sub ? '  ' + sub : '') + (pct != null ? '  ' + Math.round(pct * 100) + '%' : '');
  ldBar.classList.toggle('ind', pct == null); if (pct != null) ldBar.querySelector('i').style.width = Math.max(2, Math.round(pct * 100)) + '%';
}

function wire_ui_loading_2() {
  veil = veil_1;
}

/* lower resolution while moving now starts from about 0.6 million triangles (part 16) */

/* ================= loading: one small card ================= */
function veil_2(title, sub, pct) { const f = veil_1;
  f(title, sub, pct);
  const busy = !!title && /…\s*$/.test(title), v = $('veil');
  v.classList.toggle('ldcard', busy); ldBar.hidden = true;
  if (!busy) { v.querySelector('.ldall')?.remove(); return; }
  const m = /all models (\d+)%/.exec(sub || ''); let all = v.querySelector('.ldall');
  $('vs').textContent = (sub || '').replace(/\s*·\s*all models \d+%/, '') + (pct != null ? ' · ' + Math.round(pct * 100) + '%' : '');
  if (m) { if (!all) { all = document.createElement('div'); all.className = 'ldall'; all.innerHTML = '<span>All models</span><div class="prog"><i></i></div><b></b>'; v.firstElementChild.appendChild(all); } all.querySelector('i').style.width = m[1] + '%'; all.querySelector('b').textContent = m[1] + '%'; }
  else all?.remove();
}

function wire_ui_loading_3() {
  veil = veil_2;
}
