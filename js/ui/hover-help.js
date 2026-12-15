'use strict';
/* ui/hover-help.js: hover help pop-ups */

/* ---------- hover help: name, what it does and its shortcut, shown only when hovering ---------- */
let tipEl;

function wire_ui_hover_help() {
  tipEl = document.createElement('div');
}

let tipT = 0, tipFor = null;

function tipParse(b) {
  const raw = b.dataset.tip ?? b.title ?? ''; if (b.title) { b.dataset.tip = b.title; b.removeAttribute('title'); }
  let desc = raw, key = '';
  const m = /\s*\(([^()]{1,22})\)\s*$/.exec(raw); if (m && /^(ctrl|⌘|shift|alt|esc|space|enter|[a-z0-9 ,+/↑↓←→]{1,12}$|[a-z]( or |$))/i.test(m[1]) && !/\s{2}/.test(m[1])) { key = m[1]; desc = raw.slice(0, m.index); }
  const kb = b.querySelector('i.kb')?.textContent; if (kb && !key) key = kb;
  return {label:(b.querySelector('span')?.textContent || b.getAttribute('aria-label') || '').trim(), desc, key};
}
