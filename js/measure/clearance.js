'use strict';
/* measure/clearance.js: clearance check between two groups of elements (A and B, from the selection or a set).
   Shortest gap A↔B as a 'clr' measurement (pts = the two closest points, n = minimum clearance in metres, 0 = none):
   green when it meets the minimum, red when not. "Each in A" lists, for every element of A, its nearest element in B (table). */

const CLR_OK = '#16a34a', CLR_BAD = '#dc2626';
let clrA = [], clrB = [], clrBox;

const clrLim = mk => +mk.n || 0;
const clrPass = mk => { const d = V(mk.pts[0]).distanceTo(V(mk.pts[1])); return d + 1e-9 >= clrLim(mk); };
function clrCol(mk) { if (mk.id === mkSel || mk.col || (mk.folder && mkFolderCol?.[mk.folder])) return null; return !clrLim(mk) ? null : clrPass(mk) ? CLR_OK : CLR_BAD; }

const clrKeys = () => [...sel].filter(k => meshByKey.get(k)?.visible);
const clrName = k => { const m = meshByKey.get(k), L = m?.userData.L; try { return nameOf(L, m.userData.id); } catch { return k; } };
const boxGap = (a, b) => Math.hypot(Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x), Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y), Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z));

/* nearest pair between two lists of element keys: pairs are tried closest-box first and skipped once they can't win */
function clrNearest(A, B) {
  const P = [];
  for (const a of A) { const ma = meshByKey.get(a); if (!ma) continue; for (const b of B) { if (a === b) continue; const mb = meshByKey.get(b); if (mb) P.push([boxGap(ma.userData.wb, mb.userData.wb), a, b]); } }
  P.sort((x, y) => x[0] - y[0]);
  let best = null, n = 0;
  for (const [g, a, b] of P) { if (best && g >= best.d) break; if (++n > 400) break; const r = shortestBetween(meshByKey.get(a), meshByKey.get(b)); if (r.a && (!best || r.d < best.d)) best = {...r, ka:a, kb:b}; }
  return best;
}

function clrLimit() { const v = $('clrlim')?.value.trim(); if (!v) return 0; const m = parseLen(v); return isFinite(m) && m > 0 ? m : 0; }

function clrUI() {
  if (!clrBox) return;
  clrBox.querySelector('[data-clr-n="a"]').textContent = clrA.length ? clrA.length + ' element' + (clrA.length > 1 ? 's' : '') : 'not set';
  clrBox.querySelector('[data-clr-n="b"]').textContent = clrB.length ? clrB.length + ' element' + (clrB.length > 1 ? 's' : '') : 'not set';
  for (const k of ['go', 'each']) clrBox.querySelector('[data-clr="' + k + '"]').disabled = !clrA.length || !clrB.length;
}

function clrCard(on) {
  clrBox.hidden = !on; $('ms-clr')?.classList.toggle('on', on);
  if (!on) return;
  $('mkpanel').classList.add('open'); $('mkpanel').classList.remove('mkcol');
  const ks = clrKeys(); if (ks.length && !clrA.length) clrA = ks;
  clrUI(); clrStep();
}

/* what to do next, as a toast and a highlighted step */
function clrStep() {
  const st = !clrA.length ? 0 : !clrB.length ? 1 : 3;
  clrBox.querySelectorAll('ol > li').forEach((li, i) => li.classList.toggle('on', i === st));
  toast(st === 0 ? 'Clearance step 1: select the A elements (Ctrl+click adds), then press Enter' : st === 1 ? 'A = ' + clrA.length + ' element' + (clrA.length > 1 ? 's' : '') + '. Step 2: select the B elements, then press Enter' : 'Ready: type a minimum if you like, then press Enter to check A ↔ B');
}

function clrRun() {
  const lim = clrLimit(); toast('Checking clearance…');
  setTimeout(() => {
    const r = clrNearest(clrA, clrB); if (!r) return toast('No geometry to compare');
    addMarkup({type:'clr', pts:[r.a.toArray(), r.b.toArray()], n:+lim.toFixed(6), name:clrName(r.ka) + ' ↔ ' + clrName(r.kb)});
    toast('Clearance ' + fmtLen(r.d) + (lim ? (r.d + 1e-9 >= lim ? ' ✓ meets ' : ' ✗ below ') + fmtLen(lim) : '') + (r.d < 1e-6 ? ' (they touch or overlap)' : ''));
  }, 30);
}

function clrEach() {
  const lim = clrLimit(); if (clrA.length > 500) return toast('Pick 500 elements or fewer for A');
  toast('Checking ' + clrA.length + ' element' + (clrA.length > 1 ? 's' : '') + '…');
  setTimeout(() => {
    const rows = [];
    for (const a of clrA) { const r = clrNearest([a], clrB); if (!r) continue; rows.push({a:clrName(a), b:clrName(r.kb), d:+r.d.toFixed(6), dist:fmtLen(r.d), res:lim ? (r.d + 1e-9 >= lim ? 'Pass' : 'Fail') : '', ka:a, kb:r.kb, pa:r.a, pb:r.b}); }
    rows.sort((x, y) => x.d - y.d);
    tableOpen({id:'clearance', title:'Clearance' + (lim ? ' (min ' + fmtLen(lim) + ')' : ''), file:'clearance',
      cols:[{k:'a', t:'Element A'}, {k:'b', t:'Nearest in B'}, {k:'dist', t:'Clearance'}, {k:'d', t:'Metres', num:true}, {k:'res', t:'Result'}],
      rows, onRow:row => { setSel([row.ka, row.kb]); addMarkup({type:'clr', pts:[row.pa.toArray(), row.pb.toArray()], n:+lim.toFixed(6), name:row.a + ' ↔ ' + row.b}); }});
    const bad = rows.filter(r => r.res === 'Fail').length; toast(rows.length + ' checked' + (lim ? ', ' + bad + ' below the minimum' : '') + '. Click a row to add it as a measurement.');
  }, 30);
}

function wire_measure_clearance() {
  Object.assign(MXF, {clr:mk => { const d = V(mk.pts[0]).distanceTo(V(mk.pts[1])), l = clrLim(mk); return 'Clr ' + fmtLen(d) + (l ? (clrPass(mk) ? ' ✓' : ' ✗ < ' + fmtLen(l)) : ''); }});
  MNAME.clr = 'Clearance'; MKICO.clr = '<path d="M4 4v16M20 4v16"/><path d="M8 12h8M8 12l2-2M8 12l2 2M16 12l-2-2M16 12l-2 2"/>';
  const v = $('ms-vol'); if (!v) return;
  v.insertAdjacentHTML('afterend', '<button id="ms-clr" class="tb" title="Clearance: shortest gap between two groups of elements, with a minimum to pass"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + MKICO.clr + '</svg><span>Clearance</span></button>');
  clrBox = document.createElement('div'); clrBox.className = 'mkvol'; clrBox.hidden = true;
  clrBox.innerHTML = '<div class="mkvhd"><b>Clearance</b><button class="ic" data-clr="x" title="Close">✕</button></div><ol>' +
    '<li><b>A:</b> select elements (or a set), then <button data-clr="a">Use selection</button> <span class="mute" data-clr-n="a"></span></li>' +
    '<li><b>B:</b> select the others, then <button data-clr="b">Use selection</button> <span class="mute" data-clr-n="b"></span></li>' +
    '<li><b>Minimum</b> (optional) <input id="clrlim" placeholder="e.g. 2\'-0&quot; or 600 mm" style="width:130px"></li>' +
    '<li><button data-clr="go" class="on">Check A ↔ B</button> <button data-clr="each" title="Nearest element of B for every element of A, as a table">Each in A…</button> <button data-clr="reset">Start over</button></li></ol>' +
    '<p class="mute">How: select A, press Enter; select B, press Enter; Enter again checks. Green meets the minimum, red is below it. Results stay in the measurement list.</p>';
  ($('mkpanel').querySelector('.mkvol') || document.querySelector('#mkpanel .mkopts') || $('mklist')).after(clrBox);
  $('ms-clr').onclick = () => clrCard(clrBox.hidden);
  clrBox.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target.id === 'clrlim') { e.preventDefault(); if (clrA.length && clrB.length) clrRun(); } });
  /* Enter moves through the steps while the card is open */
  addEventListener('keydown', e => {
    if (e.key !== 'Enter' || clrBox.hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return; e.preventDefault();
    const ks = clrKeys();
    if (!clrA.length) { if (!ks.length) return toast('Select the A elements first'); clrA = ks; setSel([]); }
    else if (!clrB.length) { if (!ks.length) return toast('Select the B elements first'); clrB = ks; }
    else return clrRun();
    clrUI(); clrStep();
  });
  clrBox.addEventListener('click', e => {
    const b = e.target.closest('[data-clr]'); if (!b) return; e.stopPropagation(); const k = b.dataset.clr;
    if (k === 'x') return clrCard(false);
    if (k === 'a' || k === 'b') { const ks = clrKeys(); if (!ks.length) return toast('Select elements first'); if (k === 'a') clrA = ks; else clrB = ks; clrUI(); return clrStep(); }
    if (k === 'reset') { clrA = []; clrB = []; clrUI(); return clrStep(); }
    if (k === 'go') return clrRun();
    if (k === 'each') return clrEach();
  });
}
