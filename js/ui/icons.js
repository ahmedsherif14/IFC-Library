'use strict';
/* ui/icons.js: one icon style, tidy toolbar groups */

function wire_ui_icons() {
  Object.assign(ICN, {
    look:'<path d="M12 3a9 9 0 100 18c1.1 0 1.6-.8 1.3-1.7-.4-1.1.3-2.3 1.5-2.3H17a4 4 0 004-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
    find:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    cmts:'<path d="M4 5h16v11H9l-5 4z"/>',
    dash:'<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    clash:'<rect x="3" y="3" width="11" height="11" rx="1"/><rect x="10" y="10" width="11" height="11" rx="1"/><path d="M10 10h4v4h-4z" fill="currentColor" stroke="none" opacity=".35"/>',
    sketch:'<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
    timeline:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    share:'<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.9l7.6-3.8M8.2 13.1l7.6 3.8"/>',
    qto:'<path d="M17 5H7l6 7-6 7h10"/>',
    takeoff:'<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 4V3h6v1M8.5 10h7M8.5 14h7M8.5 18h4"/>',
    cost:'<circle cx="12" cy="12" r="9"/><path d="M15 8.5c-.6-.9-1.7-1.5-3-1.5-1.7 0-3 .9-3 2.3 0 3.2 6 1.6 6 4.8 0 1.4-1.3 2.4-3 2.4-1.4 0-2.6-.6-3.1-1.6M12 5.5v13"/>',
    ids:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    health:'<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    seq:'<rect x="3" y="5" width="18" height="16" rx="1.5"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M10 13v5l4-2.5z"/>',
    sched:'<rect x="3" y="5" width="18" height="16" rx="1.5"/><path d="M3 10h18M8 3v4M16 3v4M7 14h4M7 17h7"/>',
    ovl:'<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    xpl:'<rect x="9" y="9" width="6" height="6" rx="1"/><path d="M4 4l3 3M20 4l-3 3M4 20l3-3M20 20l-3-3M4 4h3M4 4v3M20 4h-3M20 4v3M4 20h3M4 20v-3M20 20h-3M20 20v-3"/>',
    export:'<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>',
    ifcset:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><circle cx="12" cy="14" r="2"/><path d="M12 10.5v1M12 16.5v1M8.5 14h1M14.5 14h1"/>',
    cmp:'<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/><path d="M7 9v6M15 12h4"/>',
    plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>', dot:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>',
    x:'<path d="M6 6l12 12M18 6L6 18"/>',
    pin:'<path d="M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
    tack:'<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/>',
    folder:'<path d="M3 7a1 1 0 011-1h5l2 2h9a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1z"/>',
    doc:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    db:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>'
  });
}

const ICO_S = (k, cls) => '<svg class="uic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICN[k] + '</svg>';

/* ---------- 1. tool buttons in Search / Review / Analyse / Compare: icon + label like the rest ---------- */
const UNI_TOOLIC = k => ICN[String(k).replace(/^more:/, '')] ? String(k).replace(/^more:/, '') : 'list';

function uniToolBtns() {
  for (const b of toolsEl.querySelectorAll('button.rbb[data-tool]')) {
    if (b.dataset.uni) continue;
    const lbl = b.textContent.trim(); b.dataset.uni = '1';
    b.classList.remove('rbb'); b.classList.add('tb');
    if (!b.title) b.title = lbl;
    b.innerHTML = SVG(ICN[UNI_TOOLIC(b.dataset.tool)]) + '<span>' + esc(lbl.replace(/…$/, '')) + '</span>';
  }
  for (const r of toolsEl.querySelectorAll('.tbs.rbrow')) if (r.querySelector('button.tb[data-tool]') && !r.querySelector('.rbb')) r.classList.remove('rbrow');
  /* Compare: distinct icons for Added / Changed / Removed */
  const swap = (id, k) => { const b = $(id); const s = b?.querySelector('svg'); if (s && !b.dataset.uni) { b.dataset.uni = '1'; s.outerHTML = SVG(ICN[k]); } };
  swap('cx-sadd', 'plus'); swap('cx-smod', 'dot'); swap('cx-sdel', 'minus');
}

/* ---------- 2. hide toolbar groups that have nothing visible in them ---------- */
function uniTidyGroups() {
  for (const g of toolsEl.querySelectorAll(':scope>.tgp')) {
    if (g.hidden || g.classList.contains('phonly')) continue;
    const kids = [...g.querySelectorAll('.tbs>*')];
    const any = kids.some(k => !k.hidden && getComputedStyle(k).display !== 'none');
    g.classList.toggle('uniempty', kids.length > 0 && !any);
  }
}

/* ---------- 3. one close icon and line icons in place of emoji, everywhere ---------- */
const UNI_EMOJI = {'📍':'pin', '📌':'tack', '📁':'folder', '📄':'doc', '🗄':'db'};

const UNI_RX = /[📍📌📁📄🗄]/u;

function uniNode(root) {
  if (!root || root.nodeType !== 1) return;
  /* close buttons whose whole text is ✕ or × */
  const btns = root.matches?.('button') ? [root, ...root.querySelectorAll('button')] : root.querySelectorAll('button');
  for (const b of btns) {
    if (b.childElementCount) continue;
    const t = b.textContent.trim();
    if (t === '✕' || t === '×') { b.innerHTML = ICO_S('x', 'uix'); b.classList.add('uiclose'); if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title || 'Close'); }
  }
  /* emoji in text: swap the character for a line icon (only text nodes, so handlers and data attributes stay) */
  if (!UNI_RX.test(root.textContent || '')) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), hits = [];
  while (w.nextNode()) { const n = w.currentNode; if (UNI_RX.test(n.nodeValue) && !n.parentElement?.closest('textarea,input,select,[contenteditable],option')) hits.push(n); }
  for (const n of hits) {
    const span = document.createElement('span'); span.className = 'uiw';
    span.innerHTML = esc(n.nodeValue).replace(/[📍📌📁📄🗄]️?/gu, m => ICO_S(UNI_EMOJI[m.replace('️', '')] || 'doc'));
    n.replaceWith(...span.childNodes);
  }
}

let uniQ = new Set(), uniRaf = 0;

const uniFlush = () => { uniRaf = 0; const q = uniQ; uniQ = new Set(); for (const n of q) if (n.isConnected) { try { uniNode(n); } catch {} } };

function wire_ui_icons_2() {
  try {
    new MutationObserver(ms => {
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.nodeType === 1) { if (n.closest?.('#cv, canvas, svg')) continue; uniQ.add(n); }
        else if (n.nodeType === 3 && n.parentElement && (/^[✕×]$/.test(n.nodeValue.trim()) || UNI_RX.test(n.nodeValue))) uniQ.add(n.parentElement);
      }
      if (uniQ.size && !uniRaf) uniRaf = requestAnimationFrame(uniFlush);
    }).observe(document.body, {childList: true, subtree: true});
  } catch (e) { console.warn('unify observer', e); }
  uniNode(document.body);
  try { uniToolBtns(); uniTidyGroups(); } catch (e) { console.warn('unify', e); }
  /* ---------- 4. Test checklist: one pin. "Dock on the right" replaces the old pin-to-edge, so release an old pin ---------- */
  try { if (typeof tPin !== 'undefined' && tPin && tWin.querySelector('[data-rpin]')) tWin.querySelector('[data-tpin]')?.click(); } catch {}
}

const uniDashMats = new Map();

function uniDash(line) {
  const pos = line.geometry.attributes.position; if (!pos || pos.count < 2) return;
  const a = new THREE.Vector3().fromBufferAttribute(pos, 0), b = new THREE.Vector3().fromBufferAttribute(pos, pos.count - 1), len = a.distanceTo(b); if (!(len > 0)) return;
  const d = +Math.max(len / 30, 0.015).toPrecision(2), m0 = line.material, k = m0.color.getHexString() + '|' + d + '|' + (m0.opacity ?? 1);
  let m = uniDashMats.get(k); if (!m) { m = new THREE.LineDashedMaterial({color:m0.color.clone(), dashSize:d, gapSize:d * 0.7, depthTest:false, transparent:true, opacity:m0.opacity ?? 1}); uniDashMats.set(k, m); }
  line.material = m; line.computeLineDistances();
}
