'use strict';
/* ui/tool-windows.js: tool windows: open, close, size to content */

let TOOLW;

function wire_ui_tool_windows() {
  ensureXfUi();   // the Transform box exists from the start so it can live in its window
  TOOLW = [
  {k:'measure', t:'Measurements', box:'mkbox', on:() => !$('mkbox').hidden && !$('mkbox').classList.contains('mkempty'),
    empty:'No measurements yet.', act:['Measure', () => setRib('measure')], close:() => { if (measureMode) setMeasure(null); }},
  {k:'sections', t:'Sections', box:'secbox', on:() => !$('secbox').hidden && $('secbox').classList.contains('show'),
    empty:'Sections are closed.', act:['Open Sections', () => secPanel(true)], close:() => secPanel(false)},
  {k:'move', t:'Move', box:'mvpanel', on:() => !$('mvpanel').hidden,
    empty:'Move is closed. Select items first.', act:['Open Move', () => { if ($('mvpanel').hidden) $('mv').click(); }], close:() => { $('mvpanel').hidden = true; }},
  {k:'axes', t:'Axes', box:'frpanel', on:() => !$('frpanel').hidden,
    empty:'Working axes are closed.', act:['Open Axes', () => { if ($('frpanel').hidden) $('frbtn').click(); }], close:() => { $('frpanel').hidden = true; }},
  {k:'compare', t:'Compare', box:'cmpbox', on:() => !$('cmpbox').hidden,   // js/compare/tab.js
    empty:'Compare is closed.', act:['Open Compare', () => cmpOpen(true)], close:() => cmpOpen(false)},
  {k:'transform', t:'Transform', box:'xfp', on:() => !$('xfp').hidden,   // js/model/transform.js
    empty:'Transform is closed. Use Transform on a model in the Models list.', act:['Open Transform', () => { const L = views.find(v => v.role === 'view'); if (L) openXf(L); else toast('Open a model first'); }], close:() => closeXf(true)},
  {k:'layers', t:'Sheet layers', box:'lypanel', on:() => !$('lypanel').hidden,   // js/sheets/layers.js
    empty:'Sheet layers are closed. Open them from a sheet.', act:['Show Sheets', () => zShow('sheets')], close:() => { $('lypanel').hidden = true; }},
  {k:'tests', t:'Test checklist', box:'tstbox', on:() => !$('tstbox').hidden,   // js/tests/checklist.js
    empty:'The test checklist is closed.', act:['Open checklist', () => tShow(true)], close:() => tShow(false)},
  {k:'cutview', t:'Cut view', box:'cvbox', w:560, on:() => !$('cvbox').hidden,   // js/sections/cutview.js
    empty:'The 2D cut view is closed.', act:['Open cut view', () => cvOpen(true)], close:() => cvOpen(false)},
  /* Colours and the Analyse tools are tools, not lists to browse, so they open as windows (AGENTS.md › Where a tool goes) */
  {k:'colours', t:'Colours', box:'p-look', w:380, on:() => !$('p-look').hidden,   // js/colours/profiles.js
    empty:'Colours is closed.', act:['Open Colours', () => tab('look')], close:() => { $('p-look').hidden = true; }},
  {k:'analyse', t:'Analyse', box:'p-more', w:440, on:() => !$('p-more').hidden,   // js/comments/dashboard.js renderMore hosts every Analyse page
    empty:'No Analyse tool is open. Pick one on the Analyse tab.', act:['Open', () => tab('more')], close:() => { $('p-more').hidden = true; }},
  {k:'table', t:'Table', box:'tblbox', w:640, on:() => !$('tblbox').hidden,   // js/ui/table.js
    empty:'No table open. Open one from search results, Measurements, Takeoff or the properties export.', act:['Open Search', () => zShow('search')], close:() => tableClose()},
].filter(T => $(T.box));
    // floating windows closed with ✕ while the tool stayed on (Measurements)

  /* hosts: each tool box sits in its own host, and the host is what moves between strips, windows and the right edge */
  TOOLW.forEach((T, i) => {
    const box = $(T.box), host = document.createElement('div'); host.className = 'twhost twoff'; host.id = 'tw-' + T.k; host.dataset.tw = T.k;
    host.innerHTML = '<div class="twempty"><span>' + esc(T.empty) + '</span> <button type="button" data-twact>' + esc(T.act[0]) + '</button></div>';
    box.parentElement.insertBefore(host, box); host.appendChild(box);
    box.classList.remove('rpinned', 'mkfree'); ['left', 'top', 'right', 'bottom', 'width', 'height'].forEach(p => box.style[p] = '');
    PANELS.push({k:T.k, t:T.t, els:[host.id], tool:true});
    pHome.set(host.id, {parent:host.parentElement, next:host.nextElementSibling});
    if (!ZK.includes(T.k)) ZK.push(T.k);
    if (!Z.A.includes(T.k) && !Z.B.includes(T.k)) Z.B.push(T.k);
    if (!pLay[T.k]) { const st = $('stage').getBoundingClientRect(); pLay[T.k] = {mode:'float', x:Math.max(10, Math.round(st.width - (T.w || 360) - 20 - i * 28)), y:120 + (i % 8) * 28, w:T.w || 360, h:Math.min(420, Math.round(st.height - 260))}; }
  });
}

const twOf = k => TOOLW.find(T => T.k === k);

/* the Analyse window takes the name of the tool it shows (Clashes, Quantities…), on its title bar and its tab */
const TW_PAGE = {ifcset:'IFC settings', sketch:'Sketch', dash:'All comments', timeline:'Versions', takeoff:'Takeoff', xpl:'Explode', export:'Export'};
function twTitle(k, t) {
  const P = typeof pOf === 'function' && pOf(k); if (!P || P.t === t) return; P.t = t;
  const hb = document.querySelector('.fwin[data-fw="' + k + '"] .fwhd b'); if (hb) hb.textContent = t;
  try { dkSig = {}; dkRender(); } catch {}
}
const twMoreTitle = sec => twTitle('analyse', TOOLOF['more:' + sec]?.[1] || TW_PAGE[sec] || 'Analyse');

const twWas = new Map();

   // last known on/off of each tool
const twShut = new Set();

function wire_ui_tool_windows_2() {
  zSave();
  /* windows pinned the old way move over to the same right-edge column as every other window */
  RD = RD.map(id => id === 'mk' ? 'fw:measure' : id === 'sec' ? 'fw:sections' : id);
  store.set('rdock', RD);
}

/* whether a tool is on decides whether its floating window shows; a docked tab shows a short note and a button instead */
function twSync(k, fromChange) {
  const T = twOf(k); if (!T) return; const on = !!T.on(), was = twWas.get(k); twWas.set(k, on);
  const host = $('tw-' + k); host.classList.toggle('twoff', !on);
  const mode = pMode(k), w = document.querySelector('.fwin[data-fw="' + k + '"]');
  if (on && was === false && fromChange) {   // the tool was just opened: bring its panel forward wherever it lives
    twShut.delete(k);
    if (mode === 'hide') return pSet(k, pLay[k]?.was === 'dock' ? 'dock' : 'float');
    if (mode === 'dock') zShow(k);
    if (mode === 'float') pFront(k);
  }
  if (mode === 'float' && w) w.hidden = !on || twShut.has(k);
  if (mode === 'hide') host.hidden = true;
  try { rdUI(); } catch {}
}

const twAll = () => TOOLW.forEach(T => twSync(T.k));

function wire_ui_tool_windows_3() {
  try { const mo = new MutationObserver(ms => { const ks = new Set(ms.map(m => m.target.closest?.('.twhost')?.dataset.tw).filter(Boolean)); ks.forEach(k => twSync(k, true)); });
    for (const T of TOOLW) mo.observe($(T.box), {attributes:true, attributeFilter:['hidden', 'class']}); } catch {}
}

function wire_ui_tool_windows_4() {
  /* ✕ on a tool's floating window closes the tool (Measurements: just the window; it comes back when you measure again) */
  document.addEventListener('click', e => {
    const b = e.target.closest('.fwin [data-fhide]'); if (!b) return; const k = b.closest('.fwin').dataset.fw, T = twOf(k); if (!T) return;
    e.stopImmediatePropagation(); e.preventDefault(); T.close(); twShut.add(k); twSync(k);
  }, true);
  document.addEventListener('click', e => { const b = e.target.closest('[data-twact]'); if (!b) return; e.stopPropagation(); const T = twOf(b.closest('.twhost').dataset.tw); T?.act[1](); setTimeout(() => twSync(T.k, true), 0); });
  /* the tool's own header no longer drags the box around (the window or tab around it does that) */
  addEventListener('pointerdown', e => { const hd = e.target.closest('.twhost .mkhd, .twhost .sechd'); if (hd && !e.target.closest('button,input,select,textarea,label')) e.stopPropagation(); }, true);
  addEventListener('pointermove', e => { if (e.buttons === 1 && document.querySelector('.side.dockhot')) fwLast = {x:e.clientX, y:e.clientY, t:performance.now()}; }, true);
}

function wire_ui_tool_windows_5() {
  twAll();
}

function wire_ui_tool_windows_6() {
  if (typeof twSync === 'function') { const f = twSync; twSync = function (k, fromChange) { const was = twWas.get(k), r = f(k, fromChange); if (fromChange && was === false && pMode(k) === 'float') fwFit(document.querySelector('.fwin[data-fw="' + k + '"]')); return r; }; }
  setFrame(projFrame, false);
  axUI();
  orgDraw();
  zApply();
}

function wire_ui_tool_windows_7() {
  /* ================= windows fit what they hold, and scroll when the screen is too small ================= */
  try { new MutationObserver(ms => { for (const m of ms) if (m.target.classList?.contains('fwin') && !m.target.hidden && m.oldValue !== null) fwFit(m.target); }).observe(stage, {subtree:true, attributes:true, attributeFilter:['hidden'], attributeOldValue:true}); } catch {}
}
