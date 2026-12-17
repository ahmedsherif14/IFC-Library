'use strict';
/* display/settings.js: display settings: background, light, glass, Display window */

/* ================= round 12: true file colours, display settings (background, ambient shading, lighting, glass panels, faster navigation),
   grid lines with Measure snapping, arrow keys, and a sheets library with search, sorting, grouping and folders ================= */
function s2l(c) { return c <= 0.04045 ? c/12.92 : Math.pow((c + 0.055)/1.055, 2.4); }

   // IFC colours are sRGB; the renderer works in linear light

/* ---------- display settings ---------- */
const DSP0 = {bg:'auto', bg1:'#f4f6f8', bg2:'#c9d4dc', grad:true, ao:'still', aoQ:'high', aoK:0.7, light:1, glass:true, fastNav:'auto', pr:'auto', navGlass:'simple', edges:false, edgeCol:'#1f2937', edgeW:1, edgeA:30, edgeMove:'hide', autoPerf:'on', fpsShow:false, shotK:2, shotT:false, grids:false, gridTop:true, gridCol:'#2563eb', gridAt:'grid', gridSnap:true};

let dsp;

function wire_display_settings() {
  dsp = {...DSP0, ...store.get('display', {})};
  aoQuad.frustumCulled = false;
  aoScene.add(aoQuad);
}

const saveDsp = () => store.set('display', dsp);

const BGP = [['auto', 'Theme', null], ['white', 'White', ['#ffffff', '#ffffff']], ['light', 'Light grey', ['#f6f7f9', '#d9dfe4']], ['nav', 'Blue-grey', ['#e4ecf1', '#9fb2c1']],
  ['sky', 'Sky', ['#f3f8fd', '#a9c4de']], ['studio', 'Studio', ['#fbfbfb', '#bdbdbd']], ['sand', 'Warm', ['#faf6f0', '#d8cfc2']], ['dark', 'Dark', ['#39424a', '#161b1f']], ['black', 'Black', ['#000000', '#000000']]];

function bgPair() { if (dsp.bg === 'custom') return [dsp.bg1, dsp.grad ? dsp.bg2 : dsp.bg1]; return BGP.find(b => b[0] === dsp.bg)?.[2] || null; }

/* performance: resolution cap for the 3D view, and whether glass panels drop their blur while the view moves (css/tools.css: body.navmoving) */
function applyPerf() {
  document.body.classList.toggle('navglasskeep', dsp.navGlass === 'keep');
  const cap = dsp.pr === 'auto' ? 2 : +dsp.pr || 2, pr = Math.min(devicePixelRatio, cap);
  if (AO.low) AO.pr = pr;   // changed while the view moves: use it once the view stops, instead of the old value
  else if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) { renderer.setPixelRatio(pr); try { resize(); } catch {} }
  redraw();
}

function applyLight() { hemi.intensity = 2.0*dsp.light; sun.intensity = 1.1*dsp.light; redraw(); }

function wire_display_settings_2() {
  gridG.visible = false;
  gridG.renderOrder = 990;
  scene.add(gridG);
}

function wire_display_settings_3() {
  { const ax = document.querySelector('#mkpanel .axrow'); if (ax) ax.querySelector('[data-axl="z"]').insertAdjacentHTML('afterend', '<button data-axl="gp" class="ax-g" title="Keep the dimension parallel to the nearest grid line">∥ Grid</button><button data-axl="gn" class="ax-g" title="Keep the dimension perpendicular to the nearest grid line">⊥ Grid</button><label class="mute gsnap" title="Snap to grid lines and their crossings"><input type="checkbox" id="mkgsnap"> Snap to grids</label>'); }
}

/* ---------- Display popover: next to the appearance style in the View tab ---------- */
const dspIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

function wire_display_settings_4() {
  $('xray').insertAdjacentHTML('afterend', '<button id="dspbtn" class="tb" title="Background, ambient shading, lighting and glass panels">' + dspIco + '<span>Display</span></button>');
  dspPop = document.createElement('div');
  dspPop.id = 'dsppop';
  dspPop.className = 'dsppop';
  dspPop.hidden = true;
  document.body.appendChild(dspPop);
  $('dspbtn').onclick = () => { dspPop.hidden = !dspPop.hidden; $('dspbtn').classList.toggle('on', !dspPop.hidden); if (!dspPop.hidden) { renderDsp(); placeDsp(); } };
  dspPop.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dx === 'close') { dspPop.hidden = true; $('dspbtn').classList.remove('on'); return; }
    if (b.dataset.dx === 'gridrm') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to remove'; return; } removeImportedGrids().then(renderDsp); return; }
    if (b.dataset.bg) { dsp.bg = b.dataset.bg; saveDsp(); applyBg(); return renderDsp(); }
    if (b.dataset.dv === 'ao') { dsp.ao = b.dataset.v; saveDsp(); redraw(); return renderDsp(); }
  });
  dspPop.addEventListener('input', e => { const k = e.target.dataset.dk; if (!k) return; const t = e.target; if (t.type === 'range') { const v = +t.value/100; dspSet(k, v); const sp = t.nextElementSibling; if (sp) sp.textContent = t.value + '%'; } else if (t.type === 'color') dspSet(k, t.value); });
  dspPop.addEventListener('change', e => { const k = e.target.dataset.dk; if (!k) return; const t = e.target; if (t.type === 'checkbox') dspSet(k, t.checked); else if (t.tagName === 'SELECT' || t.type === 'date' || t.type === 'time' || t.type === 'number') dspSet(k, t.value); else return; renderDsp(); });
  addEventListener('pointerdown', e => { if (!dspIn && !dspPop.hidden && !dspPop.contains(e.target) && !e.target.closest('#dspbtn')) { dspPop.hidden = true; $('dspbtn').classList.remove('on'); } }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !dspIn && !dspPop.hidden) { dspPop.hidden = true; $('dspbtn').classList.remove('on'); e.stopImmediatePropagation(); } }, true);
  addEventListener('resize', () => { if (!dspPop.hidden) placeDsp(); });
  applyBg();
  applyLight();
  applyGlass();
  applyPerf();
}

let dspPop;

function placeDsp() { const b = $('dspbtn').getBoundingClientRect(), w = 320; dspPop.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left)) + 'px'; dspPop.style.top = Math.min(b.bottom + 6, innerHeight - 200) + 'px'; }

function dspSet(k, v) {
  dsp[k] = v; saveDsp();
  if (k === 'bg1' || k === 'bg2' || k === 'grad') applyBg(); else if (k === 'light') applyLight(); else if (k === 'glass') applyGlass(); else if (k === 'pr' || k === 'navGlass') applyPerf();
  else if (k.startsWith('grid')) { gridsDirty(); if (k === 'gridSnap' && $('mkgsnap')) $('mkgsnap').checked = v; } else redraw();
}

function wire_display_settings_5() {
  $('mvpanel').addEventListener('input', e => { if (e.target.id === 'mvnudge') { nudgeIn = e.target.value; store.set('nudge', nudgeIn); } });
  $('mvpanel').addEventListener('keydown', e => { if (e.target.id === 'mvnudge' && e.key === 'Enter') e.target.blur(); });
}

function wire_display_settings_6() {
  $('p-sheets').addEventListener('toggle', e => { const d = e.target; if (!d.classList?.contains('shgrp')) return; d.open ? shClosed.delete(d.dataset.g) : shClosed.add(d.dataset.g); store.set('shClosed', [...shClosed].slice(-200)); }, true);
}

/* ================= Display window: tidy groups that fold, more background choices ================= */
let dspOpen;

function wire_display_settings_7() {
  dspOpen = store.get('dspOpen', {Background:true}); dspOpen.Presets ??= true;
  bgPresets = store.get('bgPresets', []);
  
  dspPop.addEventListener('toggle', e => { const d = e.target; if (d.classList?.contains('dspd')) { dspOpen[d.dataset.t] = d.open; store.set('dspOpen', dspOpen); } }, true);
  dspPop.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.bgs) { e.stopImmediatePropagation(); dsp.bgStyle = b.dataset.bgs; dsp.grad = b.dataset.bgs !== 'solid'; saveDsp(); applyBg(); renderDsp(); }
    else if (b.dataset.bgsave !== undefined) { e.stopImmediatePropagation(); bgPresets.push({bg1:dsp.bg1, bg2:dsp.bg2, bg3:dsp.bg3 || '#c8c2b5', bgStyle:dsp.bgStyle || 'grad'}); store.set('bgPresets', bgPresets.slice(-8)); renderDsp(); toast('Saved as a preset'); }
    else if (b.dataset.bgp) { e.stopImmediatePropagation(); Object.assign(dsp, bgPresets[+b.dataset.bgp], {bg:'custom', grad:bgPresets[+b.dataset.bgp].bgStyle !== 'solid'}); saveDsp(); applyBg(); renderDsp(); }
    else if (b.dataset.lgs) { e.stopImmediatePropagation(); setGlass(b.dataset.lgs); renderDsp(); }
  }, true);
  dspPop.addEventListener('contextmenu', e => { const b = e.target.closest('[data-bgp]'); if (!b) return; e.preventDefault(); bgPresets.splice(+b.dataset.bgp, 1); store.set('bgPresets', bgPresets); renderDsp(); });
  dspPop.addEventListener('input', e => { if (e.target.dataset.bg3 !== undefined) { dsp.bg3 = e.target.value; saveDsp(); applyBg(); } });
  
  applyGlass();
}

let bgPresets;

/* ================= glass: off, frosted, or liquid on every window, the toolbar, the side panel and the status bar ================= */
const glassMode = () => !dsp.glass ? 'off' : dsp.lg ? 'liquid' : 'frost';

function setGlass(m) { dsp.glass = m !== 'off'; dsp.lg = m === 'liquid'; saveDsp(); applyGlass(); }

/* ================= liquid glass, round 14: the 3D view runs behind the top bar and the docked side panel (css/tools.css), so the glass has the model behind it.
   The camera keeps the area it framed before (the stage below the top bar) as its frame with setViewOffset, so zoom to fit, picking, pins,
   sketches and the site photo line up exactly as they did; the canvas only adds the strips under the glass. ================= */
function lgFit() {
  const C = cv.getBoundingClientRect(), S = stage.getBoundingClientRect(), bh = parseFloat(getComputedStyle(stage).getPropertyValue('--barh')) || 0;
  const F = {x: S.left, y: S.top + (barEl && !barEl.hidden ? bh : 0), w: S.width, h: S.height - (barEl && !barEl.hidden ? bh : 0)};
  const same = Math.abs(C.left - F.x) < 1 && Math.abs(C.top - F.y) < 1 && Math.abs(C.width - F.w) < 1 && Math.abs(C.height - F.h) < 1;
  if (!C.width || !C.height || F.w < 2 || F.h < 2 || same) { if (camera.view?.enabled) { camera.clearViewOffset(); camera.aspect = C.width / Math.max(C.height, 1); camera.updateProjectionMatrix(); } return; }
  camera.aspect = F.w / F.h; camera.setViewOffset(F.w, F.h, C.left - F.x, C.top - F.y, C.width, C.height); camera.updateProjectionMatrix();
}

function wire_display_settings_8() {
  { const f = window.__rescale; window.__rescale = () => { lgFit(); f?.(); }; }
  ro.observe(cv);
  new ResizeObserver(() => resize()).observe(barEl);
  
  requestAnimationFrame(() => resize());
}

/* the page behind the docked side panel gets the 3D view's background, so the side panel's glass tints exactly like the top bar's */
function lgBehind() {
  const s = getComputedStyle($('stage')), bgi = s.backgroundImage, bgc = s.backgroundColor;
  const v = bgi && bgi !== 'none' ? bgi + ', ' + bgc : bgc && bgc !== 'rgba(0, 0, 0, 0)' ? bgc : '';
  document.body.style.setProperty('--lgbehind', v || 'var(--vp, var(--bg))');
}

/* dark 3D background → light text on the view (horizon and radial now follow the colours too, not only the presets) */
function dspDark(c) { const l = new THREE.Color(c); document.body.classList.toggle('bgdark', 0.2126*l.r + 0.7152*l.g + 0.0722*l.b < 0.18); }

function applyBg() {
  const s = stage.style;
  if (dsp.bg === 'custom' && dsp.bgStyle === 'horizon') { s.background = 'linear-gradient(180deg,' + dsp.bg1 + ' 0%,' + dsp.bg2 + ' 58%,' + (dsp.bg3 || '#c8c2b5') + ' 58.3%,' + (dsp.bg3 || '#c8c2b5') + ' 100%)'; s.backgroundColor = dsp.bg2; dspDark(dsp.bg2); }
  else if (dsp.bg === 'custom' && dsp.bgStyle === 'radial') { s.background = 'radial-gradient(ellipse at 50% 40%,' + dsp.bg1 + ' 0%,' + dsp.bg2 + ' 100%)'; s.backgroundColor = dsp.bg2; dspDark(dsp.bg2); }
  else {
    const pr = bgPair();
    if (!pr) { s.background = ''; s.backgroundColor = ''; document.body.classList.remove('bgdark'); }
    else {
      const [a, b] = pr, mid = '#' + new THREE.Color(a).lerp(new THREE.Color(b), 0.5).getHexString();
      s.background = a === b ? a : 'linear-gradient(180deg,' + a + ' 0%,' + b + ' 100%)'; s.backgroundColor = mid;   // background-color is what screenshots use
      const l = new THREE.Color(mid); document.body.classList.toggle('bgdark', 0.2126*l.r + 0.7152*l.g + 0.0722*l.b < 0.18);
    }
  }
  redraw();
  try { lgBehind(); } catch {}
}

function wire_display_settings_9() {
  
  
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(lgBehind, 50)); } catch {}
  lgBehind();
  /* clicks inside Settings must not close the embedded display options */
  addEventListener('pointerdown', e => { if (dspIn && setDlg.contains(e.target)) setTimeout(() => { if (dspIn) dspPop.hidden = false; }, 0); }, true);
  try { new MutationObserver(() => { if (setDlg.hidden) dspHome(); }).observe(setDlg, {attributes:true, attributeFilter:['hidden']}); } catch {}
  /* the toolbar's Display button opens the popup as before; if it is in Settings at that moment, it comes back out first */
  $('dspbtn')?.addEventListener('click', () => { if (dspIn) { dspHome(); dspPop.hidden = false; renderDsp(); placeDsp(); $('dspbtn').classList.add('on'); } }, true);
}

/* Settings › Appearance: the display options (background, shading, lighting, glass, grids) sit right in the pane */
let dspIn = false;

/* ================= display presets: three built in, plus your own saved for the open project; the last one you pick is
   applied again when that project opens ================= */
const DSP_PK = ['bg', 'bg1', 'bg2', 'bg3', 'bgStyle', 'grad', 'ao', 'aoQ', 'aoK', 'light', 'glass', 'lg', 'edges', 'edgeCol', 'edgeW', 'edgeA', 'edgeMove', 'pr', 'fastNav', 'navGlass'];

const DSP_BUILTIN = [
  ['coord', 'Coordination', 'Light background, shading when still, thin edges', {bg:'light', ao:'still', aoQ:'high', aoK:0.7, light:1, glass:true, lg:false, edges:true, edgeCol:'#1f2937', edgeW:1, edgeA:30, edgeMove:'hide', pr:'auto', fastNav:'auto', navGlass:'simple'}],
  ['present', 'Presentation', 'Sky background, shading always, liquid glass, no edges', {bg:'sky', ao:'always', aoQ:'high', aoK:0.9, light:1.1, glass:true, lg:true, edges:false, pr:'auto', fastNav:'auto', navGlass:'keep'}],
  ['fast', 'Fast', 'Plain background, no shading or edges, lower resolution', {bg:'light', ao:'off', light:1, glass:false, lg:false, edges:false, pr:'1', fastNav:'on', navGlass:'simple'}]];

let dspUserP, dspPick, dspPickProj = null;

function dspPresetsHtml() {
  dspUserP ??= store.get('dspPresets', {}); dspPick ??= store.get('dspPick', {});
  const p = projOf(), mine = dspUserP[p] || [], cur = dspPick[p];
  return '<div class="dsps"><b>Presets</b><div class="row dspre">' + DSP_BUILTIN.map(([k, l, t]) => '<button data-dpre="' + k + '" title="' + esc(t) + '"' + (cur === k ? ' class="on"' : '') + '>' + esc(l) + '</button>').join('') +
    mine.map((m, i) => '<button data-dpre="u' + i + '" title="Saved for ' + esc(p) + ' (right-click to delete)"' + (cur === 'u' + i ? ' class="on"' : '') + '>' + esc(m.name) + '</button>').join('') + '</div>' +
    '<div class="row"><button data-dpsave>Save current for ' + esc(p) + '</button></div><span class="mute">The preset you pick is used again whenever ' + esc(p) + ' opens.</span></div>';
}

function dspApplyAll() { applyBg(); applyLight(); applyGlass(); applyPerf(); redraw(); }

function dspUsePreset(k, quiet) {
  const p = projOf(), v = k[0] === 'u' ? (dspUserP[p] || [])[+k.slice(1)]?.v : DSP_BUILTIN.find(b => b[0] === k)?.[3]; if (!v) return;
  for (const key of DSP_PK) if (key in v) dsp[key] = v[key];
  saveDsp(); dspPick[p] = k; store.set('dspPick', dspPick); dspApplyAll(); if (!dspPop.hidden) renderDsp();
  if (!quiet) toast('Display: ' + (k[0] === 'u' ? dspUserP[p][+k.slice(1)].name : DSP_BUILTIN.find(b => b[0] === k)[1]) + ' (kept for ' + p + ')');
}

/* ================= high-resolution picture: the 3D view drawn again at 2× or 4× its pixels (shading, edges, grids included),
   on the view's background or transparent ================= */
async function dspShot() {
  const k = +dsp.shotK || 2, pr0 = renderer.getPixelRatio(), W = cv.clientWidth, H = cv.clientHeight, pr = Math.min(Math.max(1, devicePixelRatio)*k, 8192/Math.max(W, H));
  let blob;
  try {
    renderer.setPixelRatio(pr); renderer.render(scene, camera);
    const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height; const x = out.getContext('2d');
    if (!dsp.shotT) {
      const pair = bgPair(); if (pair && !(dsp.bg === 'custom' && dsp.bgStyle && dsp.bgStyle !== 'grad' && dsp.bgStyle !== 'solid')) { const g = x.createLinearGradient(0, 0, 0, out.height); g.addColorStop(0, pair[0]); g.addColorStop(1, pair[1]); x.fillStyle = g; }
      else x.fillStyle = getComputedStyle(stage).backgroundColor || '#ffffff';
      x.fillRect(0, 0, out.width, out.height);
    }
    x.drawImage(cv, 0, 0);
    try { if (typeof lkLegendDraw === 'function') lkLegendDraw(x, out.width, out.height); } catch (err) { console.warn(err); }   // the colour legend (colours/), a DOM overlay
    blob = await new Promise(r => out.toBlob(r, 'image/png'));
  } finally { renderer.setPixelRatio(pr0); try { resize(); } catch {} redraw(); }
  if (!blob) return toast('The picture could not be made (too large for this browser)');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (active?.doc?.name || 'view').replace(/[^\w.-]+/g, '_') + ' ' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.png';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Picture saved (' + Math.round(cv.clientWidth*pr) + ' \u00d7 ' + Math.round(cv.clientHeight*pr) + ' px)');
}

function wire_display_presets() {
  dspUserP = store.get('dspPresets', {}); dspPick = store.get('dspPick', {});
  dspPop.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dshot !== undefined) { e.stopImmediatePropagation(); if (!views.length) return toast('Open a model first'); dspShot().catch(err => toast('Picture failed: ' + err.message)); }
    else if (b.dataset.dpre) { e.stopImmediatePropagation(); dspUsePreset(b.dataset.dpre); }
    else if (b.dataset.dpsave !== undefined) {
      e.stopImmediatePropagation(); const p = projOf(), list = dspUserP[p] ||= [], v = {}; for (const k of DSP_PK) if (dsp[k] !== undefined) v[k] = dsp[k];
      list.push({name:'Mine ' + (list.length + 1), v}); if (list.length > 6) list.shift(); store.set('dspPresets', dspUserP);
      dspPick[p] = 'u' + (list.length - 1); store.set('dspPick', dspPick); renderDsp(); toast('Saved for ' + p);
    }
  }, true);
  dspPop.addEventListener('contextmenu', e => { const b = e.target.closest('[data-dpre^="u"]'); if (!b) return; e.preventDefault(); const p = projOf(), i = +b.dataset.dpre.slice(1); (dspUserP[p] || []).splice(i, 1); if (dspPick[p]?.[0] === 'u') delete dspPick[p]; store.set('dspPresets', dspUserP); store.set('dspPick', dspPick); renderDsp(); });
  /* a project opens: use its preset */
  setInterval(() => { if (!views.length) return; const p = projOf(); if (p === dspPickProj) return; dspPickProj = p; if (dspPick[p]) dspUsePreset(dspPick[p], true); }, 1000);
}

function dspHome() { if (!dspIn) return; dspIn = false; dspPop.classList.remove('dspin'); document.body.appendChild(dspPop); dspPop.hidden = true; $('dspbtn')?.classList.remove('on'); }

function applyGlass() {
  document.body.classList.toggle('glass', !!dsp.glass);
  document.body.classList.toggle('lg', !!dsp.glass && !!dsp.lg);
  requestAnimationFrame(() => resize());
  try { lgBehind(); } catch {}
  setTimeout(pinsAlign, 0);
}

/* ================= Settings ================= */
/* display options: background, shading, lighting, glass. Grids live in View › Grids, keys in Settings › Keyboard shortcuts */
function renderDsp() {
  const ae = document.activeElement; if (dspPop.contains(ae) && (ae.type === 'range' || ae.type === 'color')) return;
  const o = (v, l, c) => '<option value="' + esc(v) + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + esc(l) + '</option>';
  dspPop.innerHTML = '<div class="dsphd"><b>Display</b><button class="ic" data-dx="close" aria-label="Close">✕</button></div>' +
    dspPresetsHtml() +
    '<div class="dsps"><b>Background</b><div class="bgsw">' + BGP.map(([k, l, c]) => '<button data-bg="' + k + '" title="' + esc(l) + '" class="' + (dsp.bg === k ? 'on' : '') + '" style="background:' + (c ? (c[0] === c[1] ? c[0] : 'linear-gradient(180deg,' + c[0] + ',' + c[1] + ')') : 'var(--vp)') + '"><span>' + esc(l) + '</span></button>').join('') +
    '<button data-bg="custom" class="' + (dsp.bg === 'custom' ? 'on' : '') + '" style="background:linear-gradient(180deg,' + dsp.bg1 + ',' + (dsp.grad ? dsp.bg2 : dsp.bg1) + ')"><span>Custom</span></button></div>' +
    (dsp.bg === 'custom' ? '<div class="row"><label class="chk">Top <input type="color" data-dk="bg1" value="' + esc(dsp.bg1) + '"></label><label class="chk"><input type="checkbox" data-dk="grad"' + (dsp.grad ? ' checked' : '') + '> Gradient</label>' + (dsp.grad ? '<label class="chk">Bottom <input type="color" data-dk="bg2" value="' + esc(dsp.bg2) + '"></label>' : '') + '</div>' : '') + '</div>' +
    '<div class="dsps"><b>Ambient shading</b><span class="mute">Soft shadows in corners and where items meet, like Revit and Revizto.</span>' +
    '<div class="row"><div class="seg2">' + [['off', 'Off'], ['still', 'When still'], ['always', 'Always']].map(([v, l]) => '<button data-dv="ao" data-v="' + v + '"' + (dsp.ao === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>' +
    '<select data-dk="aoQ" aria-label="Shading quality" style="width:auto">' + o('high', 'High quality', dsp.aoQ) + o('fast', 'Fast', dsp.aoQ) + '</select></div>' +
    '<label class="chk">Strength <input type="range" min="20" max="150" step="5" data-dk="aoK" value="' + Math.round(dsp.aoK*100) + '"></label>' +
    (aoSupported() ? '<span class="mute">“When still” draws the shading a moment after the view stops moving, so navigation stays fast.</span>' : '<span class="mute">' + esc(AO.why) + '</span>') + '</div>' +
    '<div class="dsps"><b>Edges</b><span class="mute">Outlines and creases on the model, like Navisworks and Revizto.</span>' +
    '<label class="chk"><input type="checkbox" data-dk="edges"' + (dsp.edges ? ' checked' : '') + '> Show edges</label>' +
    (dsp.edges ? '<div class="row"><label class="chk">Colour <input type="color" data-dk="edgeCol" value="' + esc(dsp.edgeCol) + '"></label></div>' +
    '<label class="dspr"><span>Thickness</span><select data-dk="edgeW">' + o(1, 'Thin', dsp.edgeW) + o(2, 'Medium', dsp.edgeW) + o(3, 'Thick', dsp.edgeW) + '</select></label>' +
    '<label class="dspr"><span>Creases</span><select data-dk="edgeA" title="How sharp a fold must be to get a line">' + o(15, 'Most folds', dsp.edgeA) + o(30, 'Normal', dsp.edgeA) + o(60, 'Sharp corners only', dsp.edgeA) + '</select></label>' +
    '<label class="dspr"><span>While moving</span><select data-dk="edgeMove">' + o('hide', 'Hide (faster)', dsp.edgeMove) + o('keep', 'Keep', dsp.edgeMove) + '</select></label>' : '') +
    (aoSupported() ? '' : '<span class="mute">' + esc(AO.why) + '</span>') + '</div>' +
    '<div class="dsps"><b>Lighting</b><label class="chk">Brightness <input type="range" min="60" max="140" step="5" data-dk="light" value="' + Math.round(dsp.light*100) + '"> <span>' + Math.round(dsp.light*100) + '%</span></label></div>' +
    sunHtml(o) +
    '<div class="dsps"><b>Panels</b><label class="chk"><input type="checkbox" data-dk="glass"' + (dsp.glass ? ' checked' : '') + '> Glass-style panels (frosted, see-through)</label></div>' +
    '<div class="dsps"><b>Picture</b><span class="mute">Save the view as a sharp PNG with the current display settings.</span>' +
    '<div class="row"><select data-dk="shotK" aria-label="Picture size" style="width:auto">' + o(2, '2\u00d7 screen', dsp.shotK) + o(4, '4\u00d7 screen', dsp.shotK) + '</select>' +
    '<label class="chk"><input type="checkbox" data-dk="shotT"' + (dsp.shotT ? ' checked' : '') + '> Transparent background</label></div>' +
    '<div class="row"><button data-dshot>Save picture</button></div></div>' +
    '<div class="dsps"><b>Performance</b>' +
    '<label class="dspr"><span>Resolution</span><select data-dk="pr">' + o('auto', 'Sharp', dsp.pr) + o('1.5', 'Balanced', dsp.pr) + o('1', 'Fast', dsp.pr) + '</select></label>' +
    '<label class="dspr"><span>Lower resolution while moving</span><select data-dk="fastNav" title="Auto: only for big models">' + o('auto', 'Auto', dsp.fastNav) + o('on', 'Always', dsp.fastNav) + o('off', 'Never', dsp.fastNav) + '</select></label>' +
    '<label class="dspr"><span>Glass while moving</span><select data-dk="navGlass">' + o('simple', 'Simplify', dsp.navGlass) + o('keep', 'Keep', dsp.navGlass) + '</select></label>' +
    '<label class="dspr"><span>Auto performance</span><select data-dk="autoPerf" title="Steps quality down while the view moves slowly, and back up when it is smooth">' + o('on', 'On', dsp.autoPerf) + o('off', 'Off', dsp.autoPerf) + '</select></label>' +
    '<label class="chk"><input type="checkbox" data-dk="fpsShow"' + (dsp.fpsShow ? ' checked' : '') + '> Show FPS while moving</label>' +
    (perfLvl ? '<span class="mute">Auto is on step ' + perfLvl + ': ' + PERF_TXT[perfLvl].toLowerCase() + '.</span>' : '') +
    '<span class="mute">Sharp draws at up to 2\u00d7 screen pixels, Balanced 1.5\u00d7, Fast 1\u00d7. Simplify drops the glass blur while the view moves. Ambient shading “When still” or Off is fastest.</span></div>';
  /* each section folds (or becomes plain rows inside Settings) */
  for (const sec of [...dspPop.querySelectorAll(':scope > .dsps')]) {
    const t = sec.querySelector(':scope > b')?.textContent?.trim() || '';
    if (t === 'Panels') { const g = sec.querySelector('[data-dk="glass"]')?.closest('label'); if (g) g.outerHTML = '<div class="row"><span class="mute">Glass</span><div class="seg2">' + [['off', 'Off'], ['frost', 'Frosted'], ['liquid', 'Liquid']].map(([v, l]) => '<button data-lgs="' + v + '"' + (glassMode() === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div></div>'; }
    if (t === 'Background' && dsp.bg === 'custom') sec.insertAdjacentHTML('beforeend', '<div class="row"><span class="mute">Style</span><div class="seg2">' + [['grad', 'Gradient'], ['radial', 'Radial'], ['horizon', 'Horizon'], ['solid', 'Solid']].map(([v, l]) => '<button data-bgs="' + v + '"' + ((dsp.bgStyle || (dsp.grad ? 'grad' : 'solid')) === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div></div>' +
      (dsp.bgStyle === 'horizon' ? '<label class="chk">Ground <input type="color" data-bg3 value="' + esc(dsp.bg3 || '#c8c2b5') + '"></label>' : '') + '<div class="row"><button data-bgsave>Save as a preset</button></div>');
    if (t === 'Background' && bgPresets.length) sec.insertAdjacentHTML('beforeend', '<div class="bgsw bgmine">' + bgPresets.map((p, i) => '<button data-bgp="' + i + '" title="Your preset (right-click to delete)" style="background:' + (p.bgStyle === 'horizon' ? 'linear-gradient(180deg,' + p.bg1 + ',' + p.bg2 + ' 58%,' + p.bg3 + ' 58%)' : 'linear-gradient(180deg,' + p.bg1 + ',' + p.bg2 + ')') + '"><span>Mine ' + (i + 1) + '</span></button>').join('') + '</div>');
    if (dspIn) continue;   // inside Settings: plain sections like the rest of Settings, no folding
    const d = document.createElement('details'); d.className = 'dsps dspd'; d.open = dspOpen[t] ?? false; d.dataset.t = t;
    const sm = document.createElement('summary'); sm.textContent = t; d.append(sm); sec.querySelector(':scope > b')?.remove(); while (sec.firstChild) d.append(sec.firstChild); sec.replaceWith(d);
  }
  if (dspIn) dspAsRows();
}

/* inside Settings › Appearance each display group becomes a normal Settings row (name and note on the left, controls on the right),
   so it reads as part of the tab; Glass is already a row of its own there, so the Panels group is left out */
function dspAsRows() {
  for (const sec of [...dspPop.querySelectorAll(':scope > .dsps')]) {
    const t = sec.querySelector(':scope > b')?.textContent?.trim() || '';
    if (t === 'Panels') { sec.remove(); continue; }
    sec.querySelector(':scope > b')?.remove();
    const notes = [...sec.querySelectorAll(':scope > span.mute')];
    const row = document.createElement('div'); row.className = 'setrow dsprow';
    const l = document.createElement('div'); l.innerHTML = '<div class="setl">' + esc(t) + '</div>';
    if (notes.length) { const n = document.createElement('div'); n.className = 'mute setn'; n.textContent = notes.map(x => x.textContent).join(' '); l.append(n); notes.forEach(x => x.remove()); }
    const c = document.createElement('div'); c.className = 'setc dspc'; while (sec.firstChild) c.append(sec.firstChild);
    row.append(l, c); sec.replaceWith(row);
  }
}
