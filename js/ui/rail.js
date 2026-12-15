'use strict';
/* ui/rail.js: side tabs as a rail */

/* ================= side tabs as a rail: the panel opens beside it and folds away, or stays open when pinned ================= */
let railMode, railPin, railOpen;

function wire_ui_rail() {
  railMode = store.get('railMode', false);
  railPin = store.get('railPin', false);
  railOpen = false;
  rail = document.createElement('nav');
  rail.id = 'rail';
  rail.setAttribute('aria-label', 'Panels');
  document.body.appendChild(rail);
  rail.addEventListener('click', e => {
    const p = e.target.closest('[data-rpin]'); if (p) { railPin = !railPin; store.set('railPin', railPin); railOpen = railPin; railRender(); return; }
    const b = e.target.closest('[data-rk]'); if (!b) return; const k = b.dataset.rk;
    const showing = (railPin || railOpen) && (zWrap.dataset.curA === k || zWrap.dataset.curB === k);
    if (showing && !railPin) { railOpen = false; railRender(); return; }
    railOpen = true; zShow(k); railRender();
  });
  addEventListener('pointerdown', e => { if (railMode && railOpen && !railPin && e.target === cv) { railOpen = false; railRender(); } }, true);
}

let rail;

function railRender() {
  const on = railMode && !document.body.classList.contains('phone');
  document.body.classList.toggle('rail', on); document.body.classList.toggle('rail-pin', on && railPin); document.body.classList.toggle('rail-open', on && (railPin || railOpen));
  if (!on) return;
  if (document.body.classList.contains('side-min')) window.__sideSize?.('normal');
  const act = new Set([zWrap.dataset.curA, zWrap.dataset.curB].filter(Boolean)), list = (z) => zList(z).map(k => '<button data-rk="' + k + '" class="' + (act.has(k) && (railPin || railOpen) ? 'on' : '') + '" title="' + esc(pOf(k)?.t || k) + '">' + zLabel(k) + '</button>').join('');
  const h = list('A') + (zList('B').length ? '<i class="rsep"></i>' + list('B') : '') + '<span class="rgrow"></span><button data-rpin class="' + (railPin ? 'on' : '') + '" title="' + (railPin ? 'Unpin: the panel folds away when you click the 3D view' : 'Pin: keep the panel open') + '">' + SVG('<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>') + '</button>';
  if (rail.innerHTML !== h) rail.innerHTML = h;
}

function railSet(on) { railMode = on; store.set('railMode', on); railOpen = false; railRender(); zApply(); }

function wire_ui_rail_2() {
  railRender();
}
