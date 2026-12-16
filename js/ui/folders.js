'use strict';
/* ui/folders.js: the one folder header used by every list with folders (Measurements, Viewpoints, Sheets).
   fdHead(o) gives the header row's HTML: fold arrow (left), folder icon, name, count, then the tool's own buttons.
   fdBody(rows) gives the indented body under it. Only the look and structure are shared: each tool keeps its own
   data attributes, buttons and ⋯ menu (o.attrs on the row, o.fold on the fold button, o.tools after it).
     o = {name, count, shut, attrs, fold, tools, icon, note, cls, col}
   An empty folder is shown like any other, with 0 and nothing under it. */

const FD_ICON = '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>';
const FD_CAR = '<svg class="car" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

function fdHead(o) {
  return '<div class="mkfold' + (o.shut ? ' shut' : '') + (o.count ? '' : ' mkempty') + (o.cls ? ' ' + o.cls : '') + '"' + (o.attrs || '') + (o.col ? ' style="--fc:' + esc(o.col) + '"' : '') + '>' +
    '<button class="mkft"' + (o.fold || '') + ' title="Fold or unfold this folder" aria-expanded="' + !o.shut + '">' + FD_CAR +
    '<span class="fdi">' + SVG(o.icon || FD_ICON) + '</span><b>' + esc(o.name) + '</b>' + (o.note ? '<span class="mute fdnote">' + o.note + '</span>' : '') +
    '<span class="fdn">' + (o.count || 0) + '</span></button>' + (o.tools || '') + '</div>';
}

const fdBody = rows => rows ? '<div class="mkfin">' + rows + '</div>' : '';
