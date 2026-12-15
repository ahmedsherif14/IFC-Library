'use strict';
/* ui/phone.js: phone mode */

let setPhone = setPhone_0;

/* ---------- phone mode ---------- */
function setPhone_0(on, quiet) {
  document.body.classList.toggle('phone', !!on); document.body.classList.remove('sheet-up'); if (!quiet) store.set('phoneSet', !!on);
  renderer.setPixelRatio(Math.min(devicePixelRatio, on ? 1.5 : 2)); resize(); const c = $('phonechk'); if (c) c.checked = !!on;
  if (!quiet) toast(on ? 'Phone mode on: tap Panel to show lists and properties' : 'Phone mode off');
}

/* touchDev: phones and tablets (moved here from part 11, because the wiring below calls it while the page loads) */
function touchDev() {
  const mm = q => { try { return matchMedia(q).matches; } catch { return false; } };
  return (mm('(pointer:coarse)') && (mm('(hover:none)') || navigator.maxTouchPoints > 1)) || /iPhone|iPad|iPod|Android|Mobile|Tablet/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function wire_ui_phone() {
  $('phonechk').onchange = e => setPhone(e.target.checked);
}

function wire_ui_phone_2() {
  /* ---------- phone mode turns on by itself on phones and tablets (a choice made with the tick box is kept on that device) ---------- */
  { const ph = store.get('phoneSet', null); if ((ph ?? touchDev()) && !document.body.classList.contains('phone')) setPhone(true, true); }
}

function setPhone_1(...a) { const f = setPhone_0; const r = f(...a); pApply(); renderPnl(); return r; }

function wire_ui_phone_3() {
  setPhone = setPhone_1;
}

function setPhone_2(...a) { const f = setPhone_1; const r = f(...a); sfApply(); return r; }

function wire_ui_phone_4() {
  setPhone = setPhone_2;
}

function setPhone_3(...a) { const f = setPhone_2; const r = f(...a); ptApply(); return r; }

function wire_ui_phone_5() {
  setPhone = setPhone_3;
}

function setPhone_4(...a) { const f = setPhone_3; const r = f(...a); zApply(); return r; }

function wire_ui_phone_6() {
  setPhone = setPhone_4;
}

function setPhone_5(...a) { const f = setPhone_4; const r = f(...a); try { rdApply(); zDirApply(); } catch {} return r; }

function wire_ui_phone_7() {
  setPhone = setPhone_5;
}

/* start */
function setPhone_6(...a) { const f = setPhone_5; const r = f(...a); dkSig = {}; zApply(); return r; }

function wire_ui_phone_8() {
  setPhone = setPhone_6;
}
