'use strict';
/* ui/dock-guides.js: docking guides, right-edge dock with pins */

let rdEl = rdEl_0;

let rdButtons = rdButtons_0;

let rdUI = rdUI_0;

let rdPin = rdPin_0;

/* ================= docking: drop guides instead of the dashed line, split either way, pin windows to the right ================= */
/* tab groups: a tab dropped on an edge of a group splits it, top/bottom or left/right */
let zGuide;

function wire_ui_dock_guides() {
  zGuide = document.createElement('div');
  zGuide.id = 'zguide';
  zGuide.hidden = true;
  zGuide.innerHTML = '<div class="zgprev"></div><div class="zgpad"><i data-g="top"></i><i data-g="left"></i><i data-g="center"></i><i data-g="right"></i><i data-g="bottom"></i></div><div class="zgtip"></div>';
  document.body.appendChild(zGuide);
  zWrap.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes('text/x-panel')) return; const zEl = e.target.closest('.zone'); if (!zEl) return;
    if (zgShow(zEl, e.clientX, e.clientY)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  }, true);
  zWrap.addEventListener('dragleave', e => { if (!zWrap.contains(e.relatedTarget)) zgHide(); });
  addEventListener('dragend', zgHide);
  addEventListener('drop', zgHide);
  zWrap.addEventListener('drop', e => {
    const k = e.dataTransfer?.getData('text/x-panel'), zEl = e.target.closest('.zone'); zgHide(); if (!k || !zEl || !pOf(k) || !ZK.includes(k)) return;
    const R = zgRegion(zEl, e.clientX, e.clientY); if (!R) return;   // the strip: the old drop handles it
    e.preventDefault(); e.stopImmediatePropagation(); document.body.classList.remove('zdrag'); zClr();
    const X = zEl.id.slice(1), O = X === 'A' ? 'B' : 'A';
    if (R.g === 'center') return zMove(k, X);
    Z.dir = R.g === 'left' || R.g === 'right' ? 'row' : 'col';
    const before = R.g === 'top' || R.g === 'left';   // the new group goes before the one it was dropped on
    Z.flip = X === 'A' ? before : !before;
    zMove(k, O); zSave(); zApply();
    toast('Split ' + (Z.dir === 'row' ? 'side by side' : 'top and bottom') + '. Drag the bar between them to resize.');
  }, true);
}

const ZG_TIP = {center:'Add as a tab here', top:'Split: put it above', bottom:'Split: put it below', left:'Split: put it on the left', right:'Split: put it on the right'};

function zgRegion(zEl, x, y) {
  const hd = zEl.querySelector('.zhd'), zr = zEl.getBoundingClientRect(), top = hd ? hd.getBoundingClientRect().bottom : zr.top;
  const r = {left:zr.left, top, width:zr.width, height:Math.max(20, zr.bottom - top)};
  const fx = (x - r.left) / r.width, fy = (y - r.top) / r.height;
  if (y < top) return null;   // over the strip: the strip's own drop places the tab between tabs
  let g = 'center'; const m = Math.min(fx, 1 - fx, fy, 1 - fy);
  if (m < 0.28 && !zPhone()) g = m === fy ? 'top' : m === 1 - fy ? 'bottom' : m === fx ? 'left' : 'right';
  return {g, r};
}

function zgShow(zEl, x, y) {
  const R = zgRegion(zEl, x, y); if (!R) { zGuide.hidden = true; return null; }
  const {g, r} = R, pv = zGuide.querySelector('.zgprev');
  zGuide.hidden = false; Object.assign(zGuide.style, {left:r.left + 'px', top:r.top + 'px', width:r.width + 'px', height:r.height + 'px'});
  const P = {center:[0, 0, 1, 1], top:[0, 0, 1, .5], bottom:[0, .5, 1, .5], left:[0, 0, .5, 1], right:[.5, 0, .5, 1]}[g];
  Object.assign(pv.style, {left:P[0] * 100 + '%', top:P[1] * 100 + '%', width:P[2] * 100 + '%', height:P[3] * 100 + '%'});
  zGuide.querySelectorAll('[data-g]').forEach(i => i.classList.toggle('on', i.dataset.g === g));
  zGuide.querySelector('.zgpad').hidden = zPhone(); zGuide.querySelector('.zgtip').textContent = ZG_TIP[g];
  return g;
}

const zgHide = () => { zGuide.hidden = true; };

/* the two groups follow the chosen direction and order */
function zDirApply() {
  const on = !!Z.dir && !zPhone() && !document.body.classList.contains('side-min');
  zWrap.classList.toggle('zrow', on && Z.dir === 'row');
  zWrap.style.flexDirection = on ? (Z.dir === 'row' ? 'row' : 'column') + (Z.flip ? '-reverse' : '') : '';
}

function wire_ui_dock_guides_2() {
  $('zsplit').addEventListener('pointerdown', e => {
    if (!Z.dir || zPhone()) return;   // the usual bar
    e.stopImmediatePropagation(); e.preventDefault(); const bar = e.currentTarget; bar.setPointerCapture?.(e.pointerId);
    const mv = ev => { const r = zWrap.getBoundingClientRect(); let t = Z.dir === 'row' ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height; if (Z.flip) t = 1 - t; Z.split = Math.max(0.12, Math.min(0.88, t)); zApply(); };
    const up = () => { bar.removeEventListener('pointermove', mv); zSave(); };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up, {once:true}); bar.addEventListener('pointercancel', up, {once:true});
  }, true);
  zDirApply();
  sGuide = document.createElement('div');
  sGuide.id = 'sguide';
  sGuide.hidden = true;
  sGuide.innerHTML = '<div class="sgfloat">Float here</div><div class="sgpin">Pin to the right</div>';
  stage.appendChild(sGuide);
  stage.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('text/x-panel')) { sgShow(e.clientX, e.clientY); zgHide(); } }, true);
  stage.addEventListener('dragleave', e => { if (!stage.contains(e.relatedTarget)) sGuide.hidden = true; });
  addEventListener('dragend', () => { sGuide.hidden = true; });
  stage.addEventListener('drop', e => {
    sGuide.hidden = true; const k = e.dataTransfer?.getData('text/x-panel'); if (!k || !pOf(k) || sgAt(e.clientX) !== 'pin') return;
    e.preventDefault(); e.stopImmediatePropagation(); document.body.classList.remove('zdrag');
    pSet(k, 'float'); rdPin('fw:' + k);
  }, true);
  rdock = document.createElement('div');
  rdock.id = 'rdock';
  rdock.hidden = true;
  rdock.innerHTML = '<div class="rdgrip" title="Drag to change the width"></div>';
  stage.appendChild(rdock);
  RD = store.get('rdock', []);
  if (!Array.isArray(RD)) RD = [];
  document.documentElement.style.setProperty('--rdw', store.get('rdockW', 340) + 'px');
  document.addEventListener('click', e => { const b = e.target.closest('[data-rpin]'); if (!b) return; e.preventDefault(); e.stopPropagation(); rdPin(b.dataset.rpin, !RD.includes(b.dataset.rpin)); }, true);
  try { const mo = new MutationObserver(() => rdUI()); for (const id of ['mkbox', 'secbox']) if ($(id)) mo.observe($(id), {attributes:true, attributeFilter:['hidden', 'class']}); new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('fwin')) mo.observe(n, {attributes:true, attributeFilter:['hidden', 'class']}); }).observe(stage, {childList:true}); document.querySelectorAll('.fwin').forEach(w => mo.observe(w, {attributes:true, attributeFilter:['hidden', 'class']})); } catch {}
  /* a pinned window's title drags it back out; dragging any window to the right edge pins it */
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; const hd = e.target.closest('.fwhd,.mkhd,.sechd'); if (!hd || e.target.closest('button,input,select,textarea,label')) return;
    const box = hd.closest('.fwin,#mkbox,#secbox'); if (!box) return;
    const id = box.id === 'mkbox' ? 'mk' : box.id === 'secbox' ? 'sec' : 'fw:' + box.dataset.fw;
    if (box.parentElement === rdock) {
      e.stopPropagation(); e.preventDefault(); const x0 = e.clientX, y0 = e.clientY;
      const mv = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 30) return; done(); const s = stage.getBoundingClientRect(), w = Math.min(340, box.offsetWidth);
        rdPin(id, false);
        if (id === 'mk') { box.classList.add('mkfree'); box.style.left = Math.max(0, ev.clientX - s.left - w + 40) + 'px'; box.style.top = Math.max(0, ev.clientY - s.top - 14) + 'px'; }
        else if (id === 'sec') { box.style.left = Math.max(0, ev.clientX - s.left - 40) + 'px'; box.style.top = Math.max(0, ev.clientY - s.top - 14) + 'px'; box.style.bottom = 'auto'; }
        else { box.style.left = Math.max(0, ev.clientX - s.left - 40) + 'px'; box.style.top = Math.max(0, ev.clientY - s.top - 14) + 'px'; }
        toast('Unpinned'); };
      const done = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', done); };
      addEventListener('pointermove', mv); addEventListener('pointerup', done);
      return;
    }
    if (zPhone()) return;
    let hot = false; const side = document.querySelector('.side');
    const mv = ev => { const s = stage.getBoundingClientRect(), sr = side?.getBoundingClientRect(), overSide = sr && ev.clientX >= sr.left && ev.clientX <= sr.right && ev.clientY >= sr.top && ev.clientY <= sr.bottom;
      hot = !overSide && ev.clientX > s.right - 40 && ev.clientX < s.right + 4; sGuide.hidden = !hot; sGuide.classList.toggle('pin', hot); sGuide.querySelector('.sgfloat').hidden = true; };
    const up = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); sGuide.hidden = true; sGuide.querySelector('.sgfloat').hidden = false; if (hot) setTimeout(() => rdPin(id), 0); };
    addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true);
  }, true);
  /* the dock's width */
  rdock.querySelector('.rdgrip').addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); const g = e.currentTarget; g.setPointerCapture?.(e.pointerId);
    const mv = ev => { const s = stage.getBoundingClientRect(), w = Math.round(Math.max(240, Math.min(s.width * 0.6, s.right - ev.clientX))); document.documentElement.style.setProperty('--rdw', w + 'px'); store.set('rdockW', w); };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', () => g.removeEventListener('pointermove', mv), {once:true});
  });
}

/* over the 3D view: float it where it is dropped, or pin it to the right edge */
let sGuide;

const RD_BAND = 110;

const sgAt = x => { const r = stage.getBoundingClientRect(); return !zPhone() && x > r.right - RD_BAND ? 'pin' : 'float'; };

function sgShow(x, y) {
  const w = sgAt(x); sGuide.hidden = false; sGuide.classList.toggle('pin', w === 'pin');
  const fl = sGuide.querySelector('.sgfloat'), r = stage.getBoundingClientRect();
  fl.style.left = Math.max(0, x - r.left - 40) + 'px'; fl.style.top = Math.max(0, y - r.top - 14) + 'px';
  sGuide.querySelector('.sgpin').hidden = zPhone();
}

/* the right dock: a column at the right edge of the 3D view; pinned windows stack in it */
let rdock;

let RD;

const PIN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v8"/></svg>';

function rdEl_0(id) { if (id === 'mk') return $('mkbox'); if (id === 'sec') return $('secbox'); if (id.startsWith('fw:')) return document.querySelector('.fwin[data-fw="' + id.slice(3) + '"]'); return null; }

function rdBtn(id) { const b = document.createElement('button'); b.className = 'ic rdpin'; b.dataset.rpin = id; b.type = 'button'; b.innerHTML = PIN_SVG; return b; }

function rdButtons_0() {
  const add = (hd, id, before) => { if (!hd || hd.querySelector('[data-rpin]')) return; const b = rdBtn(id); if (before && before.parentElement === hd) hd.insertBefore(b, before); else hd.appendChild(b); };
  add($('mkbox')?.querySelector('.mkhd'), 'mk', $('mkbox')?.querySelector('.mkhd')?.lastElementChild);
  add($('secbox')?.querySelector('.sechd'), 'sec', $('secx'));
  document.querySelectorAll('.fwin').forEach(w => add(w.querySelector('.fwhd'), 'fw:' + w.dataset.fw, w.querySelector('[data-fdock]')));
  document.querySelectorAll('[data-rpin]').forEach(b => { const on = RD.includes(b.dataset.rpin); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.title = on ? 'Unpin from the right edge' : 'Pin to the right edge'; b.setAttribute('aria-label', b.title); });
}

function rdApply() {
  const phone = zPhone();
  for (const id of RD) { const el = rdEl(id); if (!el) continue;
    if (phone) { if (el.parentElement === rdock) { stage.appendChild(el); el.classList.remove('rpinned'); } continue; }
    if (el.parentElement !== rdock) rdock.appendChild(el); el.classList.add('rpinned'); }
  rdUI(); rdButtons();
}

function rdUI_0() {
  const any = !zPhone() && [...rdock.children].some(c => c.classList.contains('rpinned') && !c.hidden && getComputedStyle(c).display !== 'none');
  rdock.hidden = !any; document.body.classList.toggle('rdock', any);
}

function rdPin_0(id, on = true) {
  const el = rdEl(id); RD = RD.filter(x => x !== id); if (on) RD.push(id); store.set('rdock', RD);
  if (!on && el && el.parentElement === rdock) { el.classList.remove('rpinned'); stage.appendChild(el); }
  rdApply(); if (on && el) toast('Pinned to the right edge. Press the pin again, or drag its title out, to unpin.');
}

function wire_ui_dock_guides_3() {
  setTimeout(rdApply, 0);
}

function rdEl_1(id) { const f = rdEl_0; if (id === 'mk' || id === 'sec') return null; return f(id); }

function wire_ui_dock_guides_4() {
  rdEl = rdEl_1;
}

function wire_ui_dock_guides_5() {
  rdApply();
}

function rdUI_1() { rdock.hidden = true; }

function wire_ui_dock_guides_6() {
  rdUI = rdUI_1;
  rdPin = rdPin_1;
  rdButtons = rdButtons_1;
}

function rdPin_1(id, on = true) { const k = String(id).startsWith('fw:') ? id.slice(3) : null; if (!k || !pOf(k)) return; if (on) zMove(k, 'R'); else pSet(k, 'float'); }

function rdButtons_1() {
  document.querySelectorAll('.fwin').forEach(w => { const hd = w.querySelector('.fwhd'); if (!hd || hd.querySelector('[data-rpin]')) return; const b = rdBtn('fw:' + w.dataset.fw); const d = w.querySelector('[data-fdock]'); if (d && d.parentElement === hd) hd.insertBefore(b, d); else hd.appendChild(b); });
  document.querySelectorAll('[data-rpin]').forEach(b => { b.title = 'Dock on the right, as a tab'; b.setAttribute('aria-label', b.title); b.classList.remove('on'); });
}
