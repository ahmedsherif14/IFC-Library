'use strict';
/* tests/issues.js: your own issues in the test checklist */

let tiDraft = null, tiPicking = false, tiHot = null, tiSwallow = 0;

function wire_tests_issues() {
  addEventListener('click', e => { if (Date.now() - tiSwallow < 400 && e.target === cv) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  tiBox = document.createElement('div');
  tiBox.className = 'tihl';
  tiBox.hidden = true;
  tiBox.innerHTML = '<span></span>';
  document.body.appendChild(tiBox);
  addEventListener('pointermove', e => {
    if (!tiPicking) return; const t = tiTarget(e.target); if (!t || tiMine(t)) { tiBox.hidden = true; tiHot = null; return; }
    tiHot = t; tiShowBox(t, (tiPath(t) ? tiPath(t) + ' › ' : '') + (t === cv ? '3D view (the point under the cursor)' : tiTxt(t) || t.tagName.toLowerCase()));
  }, true);
  for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu']) addEventListener(ev, e => {
    if (!tiPicking) return; const t = tiTarget(e.target); if (!t || tiMine(t)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (ev === 'click' || (ev === 'pointerup' && t === cv)) { if (!tiDraft) return tiPickStop(); tiDraft.ui = tiDescribe(t, e); tiDraft.ctxP = tiContext(t); tiPickStop(); tiSwallow = Date.now(); tiFormRender(); }
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && tiPicking) { e.preventDefault(); e.stopImmediatePropagation(); tiPickStop(); } }, true);
  tiForm = document.createElement('div');
  tiForm.className = 'tiform';
  tiForm.hidden = true;
  tWin.querySelector('.tstbar').after(tiForm);
  tiForm.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !tiDraft) return;
    if (b.id === 'tipick') { tiDraft.cat = tiDraft.catSet ? $('ticat').value : null; tiDraft.check = $('tit').value; tiDraft.note = $('tidet').value; tiDraft.area = $('tiarea').value; tiDraft.res = $('tires').value; tiPickStart(); }
    else if (b.dataset.tigo != null) tiGo(tiDraft.ui);
    else if (b.dataset.tiunpick != null) { tiDraft.ui = null; tiFormRender(); }
    else if (b.id === 'ticancel') { tiDraft = null; tiFormRender(); }
    else if (b.id === 'tisave') tiSave();
    else if (b.dataset.tidupok != null) { tiDraft.dupOk = true; tiSave(); }
    else if (b.dataset.tidupadd != null) tiAddToDup();
  });
  tiForm.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tit') { e.preventDefault(); tiSave(); } });
  /* ---------- the Tests window: "+ Issue" button, a 📍 on items that point somewhere, "Your issue" tag ---------- */
  tWin.querySelector('.tsthd .tstsum').insertAdjacentHTML('afterend', '<button class="ic tiadd" data-tiadd title="Add your own issue to the checklist and point to where it is in the app">＋ Issue</button>');
  tWin.querySelector('[data-tiadd]').addEventListener('click', e => { e.stopPropagation(); tiStart(); });
  { const f = tRender; tRender = function (...a) {
    const r = f(...a); if (tWin.hidden) return r;
    for (const t of tests) { if (!t.ui && t.by !== 'you') continue; const it = tWin.querySelector('.tstit[data-tid="' + CSS.escape(t.id) + '"]'); if (!it || it.querySelector('.tiloc,.tiyou')) continue;
      const tags = it.querySelector('.tsttags'); if (t.by === 'you' && tags) tags.insertAdjacentHTML('afterbegin', '<span class="tiyou">Your issue</span>');
      if (t.ui) it.querySelector('.tsttx')?.insertAdjacentHTML('beforeend', '<button class="tiloc" data-tigo="' + esc(t.id) + '" title="Go there and flash it">📍 ' + esc((t.ui.path ? t.ui.path + ' › ' : '') + t.ui.label) + '</button>');
      else if (t.by === 'you') it.querySelector('.tsttx')?.insertAdjacentHTML('beforeend', '<button class="tiloc add" data-tipt="' + esc(t.id) + '" title="Point to where this is in the app">◎ Point to it</button>'); }
    return r;
  }; }
  tWin.addEventListener('click', e => {
    const g = e.target.closest('[data-tigo]'); if (g && g.dataset.tigo) { e.stopPropagation(); const t = tests.find(x => x.id === g.dataset.tigo); if (t) tiGo(t.ui); return; }
    const p = e.target.closest('[data-tipt]'); if (p) { e.stopPropagation(); const t = tests.find(x => x.id === p.dataset.tipt); if (!t) return;
      tiDraft = {repoint:t.id, ui:null}; tiPickStart(); }
  }, true);
  /* shortcut: Ctrl+Shift+I opens a new issue */
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); tiStart(); } });
  /* a list refresh from the library must not replace the button you are pressing (that lost the click right after typing a note) */
  { let down = false, pending = false; const f = tRender;
    tWin.addEventListener('pointerdown', () => { down = true; }, true);
    addEventListener('pointerup', () => { if (!down) return; down = false; if (pending) { pending = false; setTimeout(() => tRender(), 0); } }, true);
    tRender = function (...a) { if (down) { pending = true; return; } return f(...a); }; }
}

let tiBox;

/* ---------- describing a place in the app ---------- */
const tiTxt = el => {
  const own = el.getAttribute?.('aria-label') || el.dataset?.tip || el.title || (el.matches?.('input,select,textarea') ? (el.placeholder || el.closest('label')?.querySelector('span')?.textContent || el.name || '') : '');
  if (own) return own.replace(/\s+/g, ' ').trim().slice(0, 70);
  const small = el.matches?.('button,a,label,summary,[role=tab],.pin') || (el.textContent || '').length < 50;
  const t = small ? el.textContent : (el.querySelector('.fwhd b, .aphd b, .mkhd b, .sechd b, h3, h4, b')?.textContent || el.id || '');
  return (t || '').replace(/\s+/g, ' ').trim().slice(0, 70);
};

function tiTarget(el) {
  if (!el || el === document.body || el.closest?.('.tihl')) return null;
  return el.closest('button, a, label, select, input, textarea, summary, [role=tab], .pin, .tsel, .zstrip button, .cube, .mkhd, .sechd, .stb, .aphd, .fwhd, .row, li, tr') || el;
}

function tiSel(el) {
  if (el.id) return '#' + CSS.escape(el.id);
  const parts = []; let e = el;
  while (e && e !== document.body && parts.length < 7) {
    if (e.id) { parts.unshift('#' + CSS.escape(e.id)); break; }
    const p = e.parentElement; if (!p) break; const same = [...p.children].filter(x => x.tagName === e.tagName);
    let s = e.tagName.toLowerCase(); for (const a of ['data-zk', 'data-rib-t', 'data-cx', 'data-tf', 'data-k']) if (e.hasAttribute(a)) { s += '[' + a + '="' + CSS.escape(e.getAttribute(a)) + '"]'; break; }
    if (!/\[/.test(s) && same.length > 1) s += ':nth-of-type(' + (same.indexOf(e) + 1) + ')';
    parts.unshift(s); e = p;
  }
  return parts.join(' > ');
}

function tiPath(el) {
  const out = [];
  const tg = el.closest('.bar .tgp'); if (tg) { const rb = tg.dataset.rib, t = ribEl.querySelector('[data-rib-t="' + rb + '"]')?.textContent?.trim(); out.push('Toolbar' + (t ? ' › ' + t : ''), tg.querySelector(':scope > small')?.textContent?.trim()); }
  else if (el.closest('.bar')) out.push('Toolbar');
  const pane = el.closest('#zones .pane, #zones #propsBox'); if (pane) { const p = PANELS.find(x => x.els.includes(pane.id)); out.push('Side panel › ' + (p?.t || pane.id)); }
  else if (el.closest('#zones .zhd')) out.push('Side panel tabs');
  else if (el.closest('.side')) out.push('Side panel');
  const win = el.closest('.fwin, .svpanel, .zpop, .ctx3, .mk, .sec, .setdlg, .dsppop, .cmpban, .walkhud, .r3box');
  if (win && !tiMine(win)) { const h = win.querySelector('.fwhd b, .aphd b, h3, h4, .mkhd b, .sechd b, b')?.textContent?.trim(); out.push((win.classList.contains('setdlg') ? 'Settings' : win.classList.contains('zpop') || win.classList.contains('ctx3') ? 'Menu' : 'Window') + (h ? ' › ' + h.slice(0, 40) : '')); }
  if (el.closest('.cube') || el.id === 'home') out.push('View cube');
  if (el.closest('.stb')) out.push('Status bar');
  if (el === cv || el.closest('#pins')) out.push('3D view');
  return out.filter(Boolean).join(' › ');
}

function tiDescribe(el, ev) {
  const r = el.getBoundingClientRect(), d = {label:tiTxt(el) || el.tagName.toLowerCase(), path:tiPath(el), sel:tiSel(el), rect:[r.left, r.top, r.width, r.height].map(Math.round), vw:innerWidth, vh:innerHeight,
    rib:el.closest('.bar .tgp')?.dataset.rib || null, panel:(() => { const pane = el.closest('#zones .pane, #zones #propsBox'); return pane ? PANELS.find(x => x.els.includes(pane.id))?.k || null : null; })()};
  if (el === cv && ev) {
    const s = snapAt(ev.clientX, ev.clientY);
    d.label = s ? '3D point on ' + (meshByKey.get(s.hit.object.userData.key) ? nameOf(parseKey(s.hit.object.userData.key).L, parseKey(s.hit.object.userData.key).id) : 'the model') : '3D view';
    d.view = {pos:camera.position.toArray().map(v => +v.toFixed(4)), target:controls.target.toArray().map(v => +v.toFixed(4)), ...(s ? {p:s.p.toArray().map(v => +v.toFixed(4)), file:fileXYZ(s.p).map(v => +v.toFixed(4)), snap:s.kind} : {}), model:active?.doc.id || null};
  }
  return d;
}

/* ---------- picking: hover outlines what you would point at; click keeps it; Esc stops ---------- */
function tiPickStart() {
  tiPicking = true; document.body.classList.add('tipicking'); tiAway(true);
  toast('Click the button, field, tab, window or 3D spot the issue is about. Esc to stop.');
}

function tiPickStop() { tiPicking = false; tiHot = null; tiBox.hidden = true; document.body.classList.remove('tipicking'); tiAway(false); }

function tiShowBox(el, label) { const r = el.getBoundingClientRect(); Object.assign(tiBox.style, {left:r.left - 3 + 'px', top:r.top - 3 + 'px', width:r.width + 6 + 'px', height:r.height + 6 + 'px'}); tiBox.querySelector('span').textContent = label; tiBox.hidden = false; }

/* ---------- going back to a place: open its toolbar tab or side tab, scroll to it and flash it ---------- */
function tiGo(ui) {
  if (!ui) return;
  if (ui.view?.pos && views.length) flyTo(new THREE.Vector3(...ui.view.pos), new THREE.Vector3(...ui.view.target));
  if (ui.rib && typeof setRib === 'function') setRib(ui.rib);
  if (ui.panel && typeof zShow === 'function') zShow(ui.panel);
  setTimeout(() => {
    let el = null; try { el = ui.sel ? document.querySelector(ui.sel) : null; } catch {}
    if (ui.view?.p) el = null;
    if (el && el.getClientRects().length) { el.scrollIntoView({block:'nearest', inline:'nearest'}); tiShowBox(el, ui.label); tiBox.classList.add('flash'); setTimeout(() => { tiBox.hidden = true; tiBox.classList.remove('flash'); }, 2200); }
    else if (ui.view?.p) { const v = new THREE.Vector3(...ui.view.p).project(camera), r = cv.getBoundingClientRect(); Object.assign(tiBox.style, {left:r.left + (v.x+1)/2*r.width - 14 + 'px', top:r.top + (1-v.y)/2*r.height - 14 + 'px', width:'28px', height:'28px'}); tiBox.querySelector('span').textContent = ui.label; tiBox.hidden = false; tiBox.classList.add('flash'); setTimeout(() => { tiBox.hidden = true; tiBox.classList.remove('flash'); }, 2600); }
    else if (ui.rect) { const [x, y, w, h] = ui.rect; Object.assign(tiBox.style, {left:x - 3 + 'px', top:y - 3 + 'px', width:w + 6 + 'px', height:h + 6 + 'px'}); tiBox.querySelector('span').textContent = ui.label + ' (was here; it is not on screen now: ' + (ui.path || 'open the same panel') + ')'; tiBox.hidden = false; tiBox.classList.add('flash'); setTimeout(() => { tiBox.hidden = true; tiBox.classList.remove('flash'); }, 3200); }
  }, 250);
}

/* ---------- the form at the top of the Tests window ---------- */
let tiForm;

const tiAreas = () => [...new Set(tests.map(t => t.area).filter(Boolean))].sort();

function tiGuessArea(ui) { const p = ui.path || ''; const m = /Toolbar › ([^›]+)/.exec(p) || /Side panel › ([^›]+)/.exec(p) || /Window › ([^›]+)/.exec(p); return m ? m[1].trim() : /3D view/.test(p) ? '3D view' : /View cube/.test(p) ? 'View cube' : ''; }

function tiStart() { tiDraft = {ui:null}; if (tWin.hidden) tShow(true); tiFormRender(); }

async function tiSave() {
  const check = $('tit').value.trim(); if (!check) { $('tit').focus(); return toast('Say what is wrong in one line'); }
  const now = nowISO(), order = tests.reduce((m, t) => Math.max(m, t.order ?? 0), 0) + 1, id = 'ti-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  $('tisave').disabled = true;
  const ctx = tiDraft.ctxP ? await tiDraft.ctxP.catch(() => null) : null;
  /* 17 Dec: warn before adding what looks like an issue already in the list */
  if (!tiDraft.dupOk) { const d = tiDupOf(check, $('tidet').value, ctx, tiDraft.ui); if (d) { $('tisave').disabled = false; return tiDupShow(d); } }
  if (!db) { $('tisave').disabled = false; return toast('Library storage is not reachable'); }
  const prio = $('tiprio')?.value || '';
  const doc = {...(prio ? {prio} : {}), by:'you', kind:'issue', cat:(tiDraft.catSet ? $('ticat').value : ctx?.cat || $('ticat').value) || 'General', ...(ctx ? {ctx} : {}), order, round:'Your issues', area:$('tiarea').value.trim() || (tiDraft.ui ? tiGuessArea(tiDraft.ui) : '') || 'General', check, how:'', note:$('tidet').value.trim(), result:$('tires').value, createdAt:now, updatedAt:now, ...(tiDraft.ui ? {ui:tiDraft.ui} : {})};
  try { await db.doc('tests/' + id).set(doc); tiDraft = null; tiFormRender(); tFilter = 'all'; store.set('testsFilter', 'all'); tRender(); toast('Issue added to the checklist'); }
  catch (err) { $('tisave').disabled = false; toast('Could not save: ' + err.message); }
}

/* re-pointing an existing item saves straight away */
function tiFormRender() {
  if (tiDraft?.repoint) { /* re-pointing an existing issue: save its new place, no form */
    const id = tiDraft.repoint, ui = tiDraft.ui, cp = tiDraft.ctxP; tiDraft = null;
    if (ui) { tWrite(id, {ui}); cp?.then(ctx => { if (ctx) tWrite(id, {ctx}); }); const t = tests.find(x => x.id === id); if (t) t.ui = ui; tRender(); toast('Place saved'); }
    return;
  }
  if (!tiDraft) { tiForm.hidden = true; return; }
  const d = tiDraft, ae = document.activeElement?.id, keep = {};
  for (const id of ['tit', 'tidet', 'tiarea']) { const el = document.getElementById(id); if (el) keep[id] = el.value; }
  tiForm.innerHTML = '<b>New issue</b>' +
    '<input id="tit" placeholder="What is wrong? (one line)" maxlength="200">' +
    '<textarea id="tidet" rows="3" placeholder="Steps, what you expected, what happened instead"></textarea>' +
    '<div class="tirow"><button id="tipick" class="' + (d.ui ? '' : 'on') + '" title="Click the place in the app this is about">◎ ' + (d.ui ? 'Point again' : 'Point to it in the app') + '</button>' +
    (d.ui ? '<button class="tiloc" data-tigo title="Show it">📍 ' + esc((d.ui.path ? d.ui.path + ' › ' : '') + d.ui.label) + '</button><button class="ic" data-tiunpick title="Remove the place">✕</button>' : '<span class="mute">optional</span>') + '</div>' +
    '<div class="tirow"><input id="tiarea" list="tiareas" placeholder="Area (e.g. Sections)" style="flex:1"><datalist id="tiareas">' + tiAreas().map(a => '<option value="' + esc(a) + '">').join('') + '</datalist>' +
    '<select id="ticat" title="Fix category (guessed from the files that build what you pointed at)">' + T_CATS.map(([c]) => '<option>' + esc(c) + '</option>').join('') + '</select>' +
    '<select id="tiprio" title="Priority"><option value="">Priority</option><option value="high">High</option><option value="med">Medium</option><option value="low">Low</option></select>' +
    '<select id="tires" title="How bad is it?"><option value="fail">Broken</option><option value="partly">Partly works</option><option value="todo">Idea / to check</option></select></div>' +
    '<div class="tidup" hidden></div><div class="tirow"><button id="tisave" class="on">Add to checklist</button><button id="ticancel">Cancel</button></div>';
  tiForm.hidden = false;
  $('tit').value = keep.tit ?? d.check ?? ''; $('tidet').value = keep.tidet ?? d.note ?? ''; $('tiarea').value = keep.tiarea ?? d.area ?? (d.ui ? tiGuessArea(d.ui) : '');
  if (d.res) $('tires').value = d.res; if (d.prio) $('tiprio').value = d.prio; $('tiprio').onchange = e => { d.prio = e.target.value; };
  $('ticat').value = d.cat || (T_CATS.some(([c]) => c === tCat) ? tCat : 'General');
  if (d.ctxP && !d.cat) d.ctxP.then(c => { if (tiDraft === d && c?.cat && !d.catSet) { d.cat = c.cat; if ($('ticat')) $('ticat').value = c.cat; } });
  $('ticat').onchange = e => { d.cat = e.target.value; d.catSet = true; };
  (document.getElementById(ae) || $('tit')).focus();
}

/* ---------- Round 32: the picker also records which files build the element, a short HTML snippet, and for a 3D spot a
   small screenshot. With these, a fix needs no searching: Claude opens the named file at the named element. ---------- */
const tiMine = el => !!el?.closest?.('.tstbox, [data-tw="tests"], .fwin[data-fw="tests"]');

function tiAway(on) { for (const el of [tWin, tWin.closest('.fwin'), tWin.closest('.twhost')]) el?.classList.toggle('tiaway', on); }

let tiSrcP = null;

/* the app's own source files, fetched once (the browser has them cached already) */
function tiSources() {
  if (tiSrcP) return tiSrcP;
  tiSrcP = (async () => {
    const get = async u => { try { const r = await fetch(new URL(u, document.baseURI)); return r.ok ? await r.text() : ''; } catch { return ''; } };
    const ld = await get('js/loader.js'), blk = /const PARTS\s*=\s*\[([\s\S]*?)\]/.exec(ld)?.[1] || '';
    const files = ['index.html', ...[...blk.matchAll(/'([^']+\.js)'/g)].map(m => 'js/' + m[1])];
    const txt = await Promise.all(files.map(get));
    return files.map((f, i) => [f, txt[i]]).filter(([, t]) => t);
  })();
  return tiSrcP;
}

const TI_PLAIN = /^(on|ic|row|mute|danger|show|hidden|sel|active|open|small|tiny|btn|fw[a-z]*|tw[a-z]*|uic|z[a-z]{0,3}|pane)$/;

async function tiContext(el) {
  const ctx = {};
  const shotP = el === cv ? null : tiPanelShot(el);   // drawn from the page as it is now, before anything moves
  try {
    /* what to look for: ids and distinctive classes of the element and a few of its parents, nearest weighs most */
    const keys = []; let e = el, w = 12;
    while (e && e !== document.body && keys.length < 8 && w >= 1) {
      if (e.id && !/^tw-/.test(e.id)) keys.push(['id', e.id, w]);
      for (const c of [...(e.classList || [])].filter(c => !TI_PLAIN.test(c) && c.length > 2).slice(0, 2)) keys.push(['cls', c, w * 0.75]);
      e = e.parentElement; w = e === el.parentElement ? 4 : w / 2;
    }
    const firstId = keys.find(k => k[0] === 'id'); if (firstId) ctx.id = firstId[1];
    const src = await tiSources(), score = new Map();
    for (const [kind, k, wt] of keys) {
      const q = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = kind === 'id' ? new RegExp(k.length < 4 ? "(\\$\\(['\"]" + q + "['\"]|getElementById\\(['\"]" + q + "['\"]|#" + q + "\\b|id=\\\\?[\"']" + q + "[\"'])" : "(['\"#]" + q + "['\"\\s>.:\\[)]|id=\\\\?[\"']" + q + ")", 'g') : new RegExp("(class=\\\\?[\"'][^\"']*\\b" + q + "\\b|['\"]" + q + "['\"]|\\." + q + "\\b)", 'g');
      const hits = src.map(([f, t]) => [f, (t.match(rx) || []).length]).filter(([, n]) => n);
      if (hits.length > 6) continue;   // too common to say anything
      for (const [f, n] of hits) score.set(f, (score.get(f) || 0) + wt * Math.min(n, 4));
    }
    ctx.files = [...score].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f]) => f);
    const code = ctx.files.find(f => f.startsWith('js/'));
    ctx.cat = tiCatHint(el) || (code ? tCatForFile(code) : 'General');
    /* the element itself, without icons and inline styles, kept short */
    const c = el.cloneNode(true); c.querySelectorAll?.('svg').forEach(x => x.replaceWith('[icon]')); c.querySelectorAll?.('[style]').forEach(x => x.removeAttribute('style')); c.removeAttribute?.('style');
    ctx.html = (c.outerHTML || '').replace(/\s+/g, ' ').slice(0, 400);
    /* a small picture only for a spot in the 3D view (the panels themselves cannot be photographed from the page) */
    if (el === cv && assets && typeof captureCanvas === 'function') {
      const b = await captureCanvas('image/jpeg', 0.6);
      if (b && b.size < 900000) { const a = await assets.upload(b); ctx.shot = a.id; }
    }
    if (!ctx.shot && shotP && assets) { const b = await shotP.catch(() => null); if (b && b.size < 900000) { const a = await assets.upload(b); ctx.shot = a.id; ctx.shotOf = 'panel'; } }
  } catch (err) { console.warn('issue context', err); }
  return ctx;
}

/* the place you pointed at names the tool better than the files do (toolbar buttons are all built by ui/toolbar.js) */
const TI_HINTS = [[/Measure/, 'Measurements'], [/Section/, 'Sections'], [/Sheet|PDF/, 'Sheets (PDF)'], [/Transform|Move|Rotate|Scale/, 'Transform'],
  [/axes|Axes|origin/, 'Working axes'], [/Colour/, 'Colours'], [/Display|Grid/, 'Display & grids'], [/Compare/, 'Compare'],
  [/Search|Selection|Sets\b/, 'Selection & search'], [/Library|Viewpoints|Backup/, 'Loading & library'], [/View cube|Walk/, 'Navigation'],
  [/Comment/, 'Comments'], [/Test checklist/, 'Checklist'], [/Settings|Menu|Status bar|Side panel tabs/, 'General']];

const TI_RIB = {measure: 'Measurements', section: 'Sections', compare: 'Compare', review: 'Comments'};

function tiCatHint(el) {
  const rib = el.closest?.('[data-rib-t]')?.dataset.ribT || el.closest?.('.bar .tgp')?.dataset.rib; if (rib && TI_RIB[rib]) return TI_RIB[rib];
  if (el === cv) { try { return TI_RIB[ribTab] || ''; } catch { return ''; } }
  const segs = (tiPath(el) || '').split(' › ').reverse();
  for (const sg of segs) for (const [rx, c] of TI_HINTS) if (rx.test(sg)) return c;
  return '';
}

/* ---------- 17 Dec: duplicate warning and panel screenshots ---------- */
const tiWords = s => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !/^(the|and|for|not|with|when|that|this|does|doesn|from|but|are|was|can|its|you|have)$/.test(w)));

/* the closest open item: same picked element, or most of the same words */
function tiDupOf(check, note, ctx, ui) {
  const a = tiWords(check + ' ' + note); let best = null, bs = 0;
  for (const t of tests) {
    if (t.archived || tStage(t) === 'pass') continue;
    let sc = 0;
    if (ctx?.id && t.ctx?.id === ctx.id) sc += 0.4;
    if (ui?.sel && t.ui?.sel === ui.sel) sc += 0.3;
    const b = tiWords((t.check || '') + ' ' + (t.note || '')); if (a.size && b.size) { let n = 0; for (const w of a) if (b.has(w)) n++; sc += n / Math.min(a.size, b.size) * (n >= 2 ? 0.8 : 0.3); }
    if (sc > bs) { bs = sc; best = t; }
  }
  return bs >= 0.55 ? best : null;
}

function tiDupShow(t) {
  tiDraft.dupId = t.id; const el = tiForm.querySelector('.tidup'); el.hidden = false;
  el.innerHTML = '⚠ This looks like <b>' + esc(t.check || t.id) + '</b> <span class="mute">(' + esc(T_ST[T_STN[tStage(t)]][1]) + (tCatOf(t) ? ', ' + esc(tCatOf(t)) : '') + ')</span>' +
    '<div class="tirow"><button data-tidupadd class="on">Add my text to that item</button><button data-tidupok>Save as new anyway</button></div>';
}

function tiAddToDup() {
  const t = tests.find(x => x.id === tiDraft.dupId); if (!t) { tiDraft.dupOk = true; return tiSave(); }
  const add = [$('tit').value.trim(), $('tidet').value.trim()].filter(Boolean).join(': '), res = $('tires').value;
  const note = (t.note ? t.note + '\n' : '') + 'Again (' + nowISO().slice(0, 10) + '): ' + add;
  const w = {note}; if (res !== 'todo') Object.assign(w, tResData(t, res));
  t.note = note; if (w.result) t.result = w.result; tWrite(t.id, w);
  tiDraft = null; tiFormRender(); tRender(); toast('Added to the existing item');
}

/* a picture of the panel or window around what you picked, drawn by the browser from the page's own HTML and CSS
   (SVG foreignObject); the picked element gets a red outline. Web fonts and pictures from other sites may be missing. */
let tiCssP = null;
function tiPanelShot(el) {
  const box = el.closest('.fwin, .twhost, .zone, .dkR, .side, .rib, .ribbon, header, [role=dialog], .menu, .popmenu') || el;
  const r = box.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return Promise.resolve(null);
  const W = Math.min(Math.ceil(r.width), 1400), H = Math.min(Math.ceil(r.height), 1000);
  el.setAttribute('data-tishot', ''); const c = box.cloneNode(true); el.removeAttribute('data-tishot');
  c.querySelectorAll('canvas, video, iframe, script').forEach(x => x.remove());
  { const src = box.querySelectorAll('input, select, textarea'), dst = c.querySelectorAll('input, select, textarea'); src.forEach((s, i) => { const d = dst[i]; if (!d) return; if (s.type === 'checkbox' || s.type === 'radio') { if (s.checked) d.setAttribute('checked', ''); } else if (s.tagName === 'TEXTAREA') d.textContent = s.value; else if (s.tagName === 'SELECT') d.querySelectorAll('option')[s.selectedIndex]?.setAttribute('selected', ''); else d.setAttribute('value', s.value); }); }
  c.style.cssText += ';position:static;left:0;top:0;transform:none;margin:0;width:' + r.width + 'px;height:' + r.height + 'px;opacity:1';
  const cs = getComputedStyle(document.documentElement), vars = []; for (let i = 0; i < cs.length; i++) { const k = cs[i]; if (k.startsWith('--')) vars.push(k + ':' + cs.getPropertyValue(k)); }
  const bcs = getComputedStyle(document.body);
  tiCssP ||= Promise.resolve([...document.styleSheets].map(sh => { try { return [...sh.cssRules].map(x => x.cssText).filter(t => !/@font-face|url\(/.test(t)).join('\n'); } catch { return ''; } }).join('\n'));
  const html = new XMLSerializer().serializeToString(c);
  return tiCssP.then(css => new Promise(res => {
    const wrap = '<div xmlns="http://www.w3.org/1999/xhtml" class="' + esc(document.body.className) + '" style="' + esc(vars.join(';')) + ';font:' + esc(bcs.font) + ';color:' + bcs.color + ';background:' + bcs.backgroundColor + ';width:' + W + 'px;height:' + H + 'px;overflow:hidden"><style>' +
      css.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '\n[data-tishot]{outline:3px solid #e11 !important;outline-offset:1px}</style>' + html + '</div>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject width="100%" height="100%">' + wrap + '</foreignObject></svg>';
    const img = new Image(), k = Math.min(1, 900 / W);
    img.onload = () => { try { const cvs = document.createElement('canvas'); cvs.width = Math.round(W * k); cvs.height = Math.round(H * k); const g = cvs.getContext('2d'); g.fillStyle = bcs.backgroundColor || '#fff'; g.fillRect(0, 0, cvs.width, cvs.height); g.scale(k, k); g.drawImage(img, 0, 0); cvs.toBlob(b => res(b), 'image/jpeg', 0.75); } catch { res(null); } };
    img.onerror = () => res(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }));
}
