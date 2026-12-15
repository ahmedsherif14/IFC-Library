'use strict';
/* ui/dock-drag.js: one drag for tabs and windows, drop targets */

/* ================= one drag for tabs and windows ================= */
let dkGhost;

function wire_ui_dock_drag() {
  dkGhost = document.createElement('div');
  dkGhost.className = 'dkghost';
  dkGhost.hidden = true;
  document.body.appendChild(dkGhost);
  dkIns = document.createElement('div');
  dkIns.className = 'dkins';
  dkIns.hidden = true;
  document.body.appendChild(dkIns);
  dkPrev = document.createElement('div');
  dkPrev.className = 'dkprev';
  dkPrev.hidden = true;
  dkPrev.innerHTML = '<div class="dkpad"><i data-r="top"></i><i data-r="left"></i><i data-r="center"></i><i data-r="right"></i><i data-r="bottom"></i></div><div class="dkbox"></div><div class="dktip"></div>';
  document.body.appendChild(dkPrev);
  addEventListener('pointerdown', e => {
    if (e.button !== 0 || dkLegacy()) return;
    const hdk = e.target.closest('[data-dkdrag]'); if (hdk && e.target.closest('button')) return;
    const tab = e.target.closest('.dkstrip [data-dkt], .dkrail [data-dkt]') || hdk, hd = tab ? null : e.target.closest('.fwhd'), w = hd ? hd.closest('.fwin') : null;
    if (!tab && !w) return; if (w && e.target.closest('button,input,select,textarea,label')) return;
    e.stopImmediatePropagation(); if (w || hdk) e.preventDefault();
    const k = tab ? (tab.dataset.dkt || tab.dataset.dkdrag) : w.dataset.fw; if (w) pFront(k);
    const r = w ? w.getBoundingClientRect() : null, st = stage.getBoundingClientRect();
    dkDrag = {k, tab, w, x0:e.clientX, y0:e.clientY, dx:r ? e.clientX - r.left : 0, dy:r ? e.clientY - r.top : 0, st, on:false, tg:null, raf:0, last:null};
    addEventListener('pointermove', dkMove, true); addEventListener('pointerup', dkUp, true);
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && dkDrag) { const d = dkDrag; dkDrag = null; removeEventListener('pointermove', dkMove, true); removeEventListener('pointerup', dkUp, true); dkGhost.hidden = dkIns.hidden = dkPrev.hidden = true; document.body.classList.remove('dkdragging'); d.tab?.classList.remove('dksrc'); d.w?.classList.remove('dkmoving'); e.stopImmediatePropagation(); } }, true);
  /* split bars and the size of the right and bottom docks */
  addEventListener('pointerdown', e => {
    const bar = e.target.closest('.dkbar'); if (!bar) return; e.preventDefault(); e.stopPropagation();
    const sp = bar.parentElement, n = sp._node, i = +bar.nextElementSibling.dataset.i, prev = bar.previousElementSibling, next = bar.nextElementSibling, j = +prev.dataset.i, row = n.dir === 'row';
    const mv = ev => { const a = prev.getBoundingClientRect(), b = next.getBoundingClientRect(), tot = row ? a.width + b.width : a.height + b.height, pos = row ? ev.clientX - a.left : ev.clientY - a.top, f = Math.max(0.08, Math.min(0.92, pos / tot)), sum = (n.sz[j] || 1) + (n.sz[i] || 1);
      n.sz[j] = sum * f; n.sz[i] = sum * (1 - f); dkFlex(sp); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); dkSave(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }, true);
  for (const [cls, prop, key, fn] of [['.dkgripR', '--rdw', 'rdockW', (ev, s) => Math.max(220, Math.min(s.width * 0.7, s.right - ev.clientX))], ['.dkgripB', '--bdh', 'dockBH', (ev, s) => Math.max(120, Math.min(s.height * 0.7, s.bottom - 28 - ev.clientY))]])
    document.querySelector(cls).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const g = e.currentTarget; g.setPointerCapture?.(e.pointerId);
      const mv = ev => { const v = Math.round(fn(ev, stage.getBoundingClientRect())); document.documentElement.style.setProperty(prop, v + 'px'); store.set(key, v); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', () => g.removeEventListener('pointermove', mv), {once:true}); });
}

let dkIns;

let dkPrev;

const DK_TIP = {center:'Add as a tab here', top:'Split: new row above', bottom:'Split: new row below', left:'Split: new column on the left', right:'Split: new column on the right'};

function dkHit(x, y, k) {
  const el = document.elementFromPoint(x, y); if (!el) return null;
  const pinsEl = dkMin() ? el.closest('.dkpins') : null;
  if (pinsEl) { const sec = el.closest('.dkpsec'), r = pinsEl.getBoundingClientRect(); let before = null, by = r.bottom - 3;
    if (sec) { const sr = sec.getBoundingClientRect(); if (y < sr.top + sr.height / 2) { before = sec.dataset.k; by = sr.top; } else { const nx = sec.nextElementSibling; before = nx?.dataset.k || null; by = nx ? nx.getBoundingClientRect().top : sr.bottom - 3; } }
    return {t:'pin', before, rect:r, by}; }
  const rl = el.closest('.dkrailw');
  if (rl) {
    const btns = [...rl.querySelectorAll('[data-dkt]')]; if (!btns.length) return {t:'site', s:'L'};
    let i = btns.findIndex(b => { const r = b.getBoundingClientRect(); return y < r.top + r.height / 2; }), by;
    const ref = i < 0 ? btns[btns.length - 1] : btns[i], rr = ref.getBoundingClientRect(), wr = rl.querySelector('.dkrail').getBoundingClientRect();
    by = i < 0 ? rr.bottom + 1 : rr.top - 2;
    return {t:'ins', gid:ref.dataset.g, before:i < 0 ? null : ref.dataset.dkt, after:i < 0 ? ref.dataset.dkt : null, horiz:true, bx:wr.left + 3, by, bw:wr.width - 6};
  }
  const strip = el.closest('.dkstrip, .dkhd');
  if (strip) {
    const gEl = strip.closest('.dkg'), st = gEl.querySelector('.dkstrip'), btns = [...st.querySelectorAll('[data-dkt]')]; let idx = btns.length, bx = null;
    for (let i = 0; i < btns.length; i++) { const r = btns[i].getBoundingClientRect(); if (x < r.left + r.width / 2) { idx = i; bx = r.left - 1; break; } }
    if (bx == null) { const r = btns.length ? btns[btns.length - 1].getBoundingClientRect() : st.getBoundingClientRect(); bx = btns.length ? r.right + 1 : r.left + 2; }
    const sr = st.getBoundingClientRect(); return {t:'ins', gid:gEl.dataset.g, idx, before:btns[idx]?.dataset.dkt || null, bx, by:sr.top, bh:sr.height};
  }
  const gEl = el.closest('.dkg');
  if (gEl) {
    const b = gEl.querySelector('.dkbody').getBoundingClientRect(), fx = (x - b.left) / b.width, fy = (y - b.top) / b.height, m = Math.min(fx, 1 - fx, fy, 1 - fy);
    const r = m > 0.25 ? 'center' : m === fy ? 'top' : m === 1 - fy ? 'bottom' : m === fx ? 'left' : 'right';
    return {t:'g', gid:gEl.dataset.g, r, rect:b};
  }
  if (el.closest('.side')) return {t:'site', s:'L'};
  const st = stage.getBoundingClientRect(), bot = st.bottom - 28;
  if (x < st.left || x > st.right || y < st.top || y > st.bottom) return null;
  if (x > st.right - 120 && dkSite.R.hidden) return {t:'site', s:'R'};
  if (y > bot - 100 && y < bot + 28 && dkSite.B.hidden) return {t:'site', s:'B'};
  return {t:'float'};
}

function dkShowT(tg, x, y, win) {
  dkIns.hidden = true; dkPrev.hidden = true; if (!tg) return;
  if (tg.t === 'ins') { Object.assign(dkIns.style, tg.horiz ? {left:tg.bx + 'px', top:tg.by - 1 + 'px', width:tg.bw + 'px', height:'3px'} : {left:tg.bx - 1 + 'px', top:tg.by + 'px', width:'3px', height:tg.bh + 'px'}); dkIns.hidden = false; return; }
  if (tg.t === 'pin') { Object.assign(dkIns.style, {left:tg.rect.left + 4 + 'px', top:tg.by - 1 + 'px', width:tg.rect.width - 8 + 'px', height:'3px'}); dkIns.hidden = false;
    Object.assign(dkPrev.style, {left:tg.rect.left + 'px', top:tg.rect.top + 'px', width:tg.rect.width + 'px', height:tg.rect.height + 'px'}); Object.assign(dkPrev.querySelector('.dkbox').style, {left:'0', top:'0', width:'100%', height:'100%'});
    dkPrev.querySelector('.dkpad').hidden = true; dkPrev.querySelector('.dktip').textContent = 'Pin here'; dkPrev.classList.remove('dkfl'); dkPrev.hidden = false; return; }
  let r, reg = 'center', tip, pad = false;
  if (tg.t === 'g') { r = tg.rect; reg = tg.r; tip = DK_TIP[reg]; pad = true; }
  else if (tg.t === 'site') {
    const st = stage.getBoundingClientRect(), barh = parseInt(getComputedStyle(stage).getPropertyValue('--barh')) || 0;
    if (tg.s === 'R') { const w = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--rdw')) || 340; r = {left:st.right - w, top:st.top + barh, width:w, height:st.height - barh - 28}; tip = 'Dock on the right'; }
    else if (tg.s === 'B') { const h = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--bdh')) || 260, rw = dkSite.R.hidden ? 0 : dkSite.R.offsetWidth; r = {left:st.left, top:st.bottom - 28 - h, width:st.width - rw, height:h}; tip = 'Dock at the bottom'; }
    else { r = document.querySelector('.side').getBoundingClientRect(); tip = 'Add to the side panel'; }
  } else { if (win) return; r = {left:x - 60, top:y - 16, width:120, height:32}; tip = 'Float here'; }
  Object.assign(dkPrev.style, {left:r.left + 'px', top:r.top + 'px', width:r.width + 'px', height:r.height + 'px'});
  const P = {center:[0, 0, 1, 1], top:[0, 0, 1, .5], bottom:[0, .5, 1, .5], left:[0, 0, .5, 1], right:[.5, 0, .5, 1]}[reg];
  Object.assign(dkPrev.querySelector('.dkbox').style, {left:P[0] * 100 + '%', top:P[1] * 100 + '%', width:P[2] * 100 + '%', height:P[3] * 100 + '%'});
  dkPrev.querySelector('.dkpad').hidden = !pad; dkPrev.querySelectorAll('[data-r]').forEach(i => i.classList.toggle('on', i.dataset.r === reg));
  dkPrev.querySelector('.dktip').textContent = tip; dkPrev.classList.toggle('dkfl', tg.t === 'float'); dkPrev.hidden = false;
}

/* pin a panel in the folded side panel, before another pinned one (or last) */
function dkPinAt(k, before) {
  if (before === k) return;
  dkRemove(k);
  const x = before ? dkFind(before) : null;
  if (x && x.s === 'L') x.g.tabs.splice(x.g.tabs.indexOf(before), 0, k); else dkAddL(k);
  dkPins.add(k); dkPinSave(); if (dkFly === k) dkFly = null; dkSig = {}; dkDone(k);
}

function dkDrop(k, tg, x, y) {
  if (!tg || !pOf(k)) return;
  if (tg.t === 'float') { const r = stage.getBoundingClientRect(); pSet(k, 'float', {x:Math.max(0, Math.round(x - r.left - 40)), y:Math.max(0, Math.round(y - r.top - 14))}); return; }
  if (tg.t === 'pin') return dkPinAt(k, tg.before);
  if (tg.t === 'site') { dkRemove(k); if (tg.s === 'L') dkAddL(k); else if (D[tg.s]) { const g = dkFirst(tg.s); g.tabs.push(k); g.act = k; } else D[tg.s] = dkG([k]); return dkDone(k); }
  const x0 = dkGid(tg.gid); if (!x0) return; const g = x0.g;
  if (tg.t === 'ins') { if (tg.before === k || tg.after === k) return; dkRemove(k); let i = tg.before ? g.tabs.indexOf(tg.before) : tg.after ? g.tabs.indexOf(tg.after) + 1 : -1; if (i < 0 || i > g.tabs.length) g.tabs.push(k); else g.tabs.splice(i, 0, k); g.act = k; return dkDone(k); }
  if (tg.r === 'center') { dkRemove(k); g.tabs.push(k); g.act = k; return dkDone(k); }
  if (g.tabs.filter(q => q !== k && dkVis(q)).length === 0 && g.tabs.includes(k)) { g.act = k; return dkDone(k); }   // alone there: nothing to split
  dkRemove(k); dkSplit(x0.s, g, tg.r, k); dkDone(k);
  toast(tg.r === 'left' || tg.r === 'right' ? 'New column. Drag the bar between them to resize.' : 'New row. Drag the bar between them to resize.');
}

/* start a drag from a tab or a window title; a click without moving just picks the tab */
let dkDrag = null;

function dkMove(e) {
  const d = dkDrag; if (!d) return;
  if (!d.on) { if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return; d.on = true; document.body.classList.add('dkdragging');
    if (d.tab) { dkGhost.textContent = pOf(d.k)?.t || d.k; dkGhost.hidden = false; d.tab.classList.add('dksrc'); } else d.w.classList.add('dkmoving'); }
  d.last = {x:e.clientX, y:e.clientY};
  if (d.tab) { dkGhost.style.left = e.clientX + 12 + 'px'; dkGhost.style.top = e.clientY + 10 + 'px'; }
  else { const x = Math.min(Math.max(0, e.clientX - d.st.left - d.dx), d.st.width - 60), y = Math.min(Math.max(0, e.clientY - d.st.top - d.dy), d.st.height - 30); d.w.style.left = x + 'px'; d.w.style.top = y + 'px'; }
  if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; if (!d.last || dkDrag !== d) return; d.tg = dkHit(d.last.x, d.last.y, d.k); if (d.w && d.tg?.t === 'float') d.tg = null; dkShowT(d.tg, d.last.x, d.last.y, !!d.w); });
}

function dkUp(e) {
  removeEventListener('pointermove', dkMove, true); removeEventListener('pointerup', dkUp, true);
  const d = dkDrag; dkDrag = null; if (!d) return; cancelAnimationFrame(d.raf);
  dkGhost.hidden = true; dkIns.hidden = true; dkPrev.hidden = true; document.body.classList.remove('dkdragging'); d.tab?.classList.remove('dksrc'); d.w?.classList.remove('dkmoving');
  if (!d.on) { if (d.tab && d.tab.closest('.dkstrip')) { const x = dkFind(d.k); if (x) { x.g.act = d.k; zShow(d.k); } } return; }   // folded tabs and headers: their own click does the rest
  const eat = ev => { ev.stopImmediatePropagation(); ev.preventDefault(); }; addEventListener('click', eat, {capture:true, once:true}); setTimeout(() => removeEventListener('click', eat, true), 300);
  const tg = dkHit(e.clientX, e.clientY, d.k);
  if (d.w) { if (tg && tg.t !== 'float') return dkDrop(d.k, tg, e.clientX, e.clientY); pLay[d.k] = {...(pLay[d.k] || {}), x:parseInt(d.w.style.left), y:parseInt(d.w.style.top)}; pSave(); return; }
  dkDrop(d.k, tg, e.clientX, e.clientY);
}
