'use strict';
/* ui/phone.js: phone mode */

/* ---------- phone mode ---------- */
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

/* start */
function setPhone(on, quiet) {
  document.body.classList.toggle('phone', !!on); document.body.classList.remove('sheet-up'); if (!quiet) store.set('phoneSet', !!on);
  renderer.setPixelRatio(Math.min(devicePixelRatio, on ? 1.5 : 2)); resize(); const c = $('phonechk'); if (c) c.checked = !!on;
  if (!quiet) toast(on ? 'Phone mode on: tap Panel to show lists and properties' : 'Phone mode off');
  /* on touch devices this runs while the page loads, before the panel layout exists: the panels wiring lays them out for phone mode itself */
  if (!pLay) return;
  pApply(); renderPnl();
  sfApply();
  ptApply();
  zApply();
  try { rdApply(); zDirApply(); } catch {}
  dkSig = {}; zApply();
}

