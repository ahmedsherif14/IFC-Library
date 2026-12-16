'use strict';
/* ui/filterbox.js: one small filter box for lists (Viewpoints, Sets; Properties keeps its own #propq).
   fqHtml(k, placeholder) gives the box; fqOn(k) says whether it holds text; fqHit(k, ...texts) says whether a row
   matches (every typed word appears in one of the texts, any case). fqWatch(k, render) names the function that draws
   the list again: typing calls it, keeps the caret in the box, and Esc empties the box first.
   While a filter is on, a list shows every folder that has a match open, and hides folders and rows without one. */
const FBQ = {}, FBR = {};

const fqOn = k => !!(FBQ[k] || '').trim();

function fqHit(k, ...texts) {
  const words = (FBQ[k] || '').toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return true;
  const t = texts.map(x => String(x ?? '')).join(' ').toLowerCase();
  return words.every(w => t.includes(w));
}

const fqHtml = (k, ph) => '<div class="fqbox"><input type="search" id="fq-' + k + '" data-fq="' + k + '" placeholder="' + esc(ph) + '" aria-label="' + esc(ph) + '" value="' + esc(FBQ[k] || '') + '" autocomplete="off" spellcheck="false"></div>';

const fqWatch = (k, render) => { FBR[k] = render; };

function fqSet(k, v) {
  FBQ[k] = v; const was = document.activeElement?.dataset?.fq === k;
  try { FBR[k]?.(); } catch (err) { console.warn('filter', k, err); }
  const i = $('fq-' + k); if (was && i && document.activeElement !== i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

function wire_ui_filterbox() {
  document.addEventListener('input', e => { const k = e.target.dataset?.fq; if (k) fqSet(k, e.target.value); });
  document.addEventListener('keydown', e => { const k = e.target.dataset?.fq; if (!k || e.key !== 'Escape' || !e.target.value) return; e.preventDefault(); e.stopPropagation(); e.target.value = ''; fqSet(k, ''); }, true);
}
