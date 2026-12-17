'use strict';
/* ui/workspace.js: named workspaces (saved panel and tool-window layouts), the status bar's live part
   (selection, units, active tool, snap) and accessibility basics (labels on icon buttons, Esc closes drop-downs) */

/* ---------- named workspaces: a snapshot of every stored layout key, switched in place ---------- */
const WS_KEYS = ['dock3', 'zones2', 'panels', 'rdock', 'dkPins', 'tabOrder', 'uiHide', 'sideSize', 'sidepos', 'sidefloat'];
let wsAll;

const wsNames = () => Object.keys(wsAll).sort((a, b) => a.localeCompare(b));

/* the layout now, as stored keys (the in-memory layout is the truth: some parts only store on change) */
function wsKeys() {
  const keys = {}; for (const k of WS_KEYS) { const v = store.get(k, undefined); if (v !== undefined) keys[k] = v; }
  keys.dock3 = JSON.parse(JSON.stringify(D)); keys.zones2 = JSON.parse(JSON.stringify(Z)); keys.panels = JSON.parse(JSON.stringify(pLay));
  keys.rdock = [...RD]; keys.dkPins = [...dkPins]; keys.uiHide = [...uiHide]; keys.sidepos = sidePos; keys.sidefloat = {...sfl};
  return keys;
}

function wsSave(name) {
  name = String(name || '').trim().slice(0, 40); if (!name) return toast('Type a name for the workspace');
  wsAll[name] = {ver: STATE_VER, at: nowISO(), keys: wsKeys()}; store.set('workspaces', wsAll); store.set('wsCur', name); toast('Workspace "' + name + '" saved');
}

/* put a stored layout back in place; throws when a part cannot be applied */
function wsSetKeys(keys) {
  for (const [k, v] of Object.entries(keys)) store.set(k, v);
  if (keys.dock3) { D = JSON.parse(JSON.stringify(keys.dock3)); for (const s of ['L', 'R', 'B']) D[s] = dkFix(D[s]); dkSave(); }
  if (keys.zones2) Z = JSON.parse(JSON.stringify(keys.zones2));
  if (keys.panels) pLay = JSON.parse(JSON.stringify(keys.panels));
  if (keys.rdock) RD = [...keys.rdock];
  if (keys.dkPins) { dkPins.clear(); keys.dkPins.forEach(k => dkPins.add(k)); }
  if (keys.uiHide) { uiHide = new Set(keys.uiHide); uiApply(); }
  if (keys.sidefloat) sfl = {...keys.sidefloat};
  if (keys.sidepos) sidePos = keys.sidepos;
  if (keys.sideSize) window.__sideSize?.(keys.sideSize);
  document.querySelectorAll('.fwin').forEach(f => { f.hidden = true; });
  spApply(); sfApply(); dkSig = {}; pApply(); try { rdApply(); zDirApply(); } catch {}
}

function wsApply(name) {
  const w = wsAll[name]; if (!w) return;
  /* a workspace from an older layout version: keep only the keys that still have a valid shape */
  const keys = {}; for (const [k, v] of Object.entries(w.keys || {})) if (WS_KEYS.includes(k) && (!STATE_SHAPE[k] || (() => { try { return STATE_SHAPE[k](v); } catch { return false; } })())) keys[k] = v;
  try {
    wsSetKeys(keys);
    store.set('wsCur', name); toast('Workspace "' + name + '"');
  } catch (err) { errNote('workspace', err); toast('Could not switch in place; reloading to apply "' + name + '"'); store.set('wsCur', name); setTimeout(() => location.reload(), 900); }
  if (!setDlg.hidden) renderSet();
}

function wsDelete(name) { delete wsAll[name]; store.set('workspaces', wsAll); if (store.get('wsCur', '') === name) store.set('wsCur', ''); toast('Workspace "' + name + '" deleted'); }

function wsRow() {
  const cur = store.get('wsCur', ''), names = wsNames();
  return sRow('Workspaces', '<div class="row wsrow">' + (names.length ? '<select id="wssel" aria-label="Saved workspaces">' + names.map(n => '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><button data-ws="use">Switch</button><button data-ws="del" aria-label="Delete the chosen workspace">Delete</button>' : '') +
    '<input id="wsname" placeholder="Name, e.g. Review" aria-label="Workspace name" value="' + esc(cur) + '"><button data-ws="save">Save layout</button></div>',
    'Saves where every panel and tool window sits, under a name. Switch between them here or with Ctrl+K. Kept in this browser.');
}

/* ---------- undo for layout changes: docking, floating, hiding, moving and resizing panels and tool windows ----------
   A watcher compares the layout every 0.8 s (not while a button is held) and adds one undo step per change;
   changes within 3 s of each other (a drag, a window fitting itself) join the same step. Switching tabs is not a change. */
const LU = {sig: '', keys: null, step: null, t: 0, down: false};
/* not a layout change: which tab is showing, generated ids, and window sizes (tool windows fit themselves to their content) */
const luSig = k => JSON.stringify(k, (key, v) => ['act', 'actA', 'actB', 'id', 'w', 'h'].includes(key) ? undefined : v);

function luSync() { const k = wsKeys(); LU.keys = k; LU.sig = luSig(k); }

function luApply(keys) { try { wsSetKeys(keys); } catch (err) { errNote('layout undo', err); } luSync(); if (!setDlg.hidden) renderSet(); }

function luTick() {
  if (LU.down || UND.busy || !LU.keys) return;
  const k = wsKeys(), sig = luSig(k); if (sig === LU.sig) return;
  const prev = LU.keys, now = performance.now();
  if (LU.step?._lu && now - LU.t < 3000 && UND.st[UND.st.length - 1] === LU.step) LU.step._lu.next = k;   // same gesture: move the step's end
  else { const st = {prev, next: k}; pushUndo('layout', () => luApply(st.prev), () => luApply(st.next)); LU.step = UND.st[UND.st.length - 1] || null; if (LU.step) LU.step._lu = st; }
  LU.keys = k; LU.sig = sig; LU.t = now;
}

/* ---------- status bar: selection, units, active tool, snap ---------- */
const STX_UNITS = {ftin: 'ft-in', in: 'in', mm: 'mm', m: 'm'};
let stxEl, stxLast = '';

function stxTool() {
  const lbl = b => (b?.querySelector('span')?.textContent || b?.title || '').trim();
  if (typeof walk !== 'undefined' && walk) return 'Walk';
  if (typeof measureMode !== 'undefined' && measureMode) return lbl(document.querySelector('.bar [data-rib="measure"] .tb.on')) || measureMode;
  return lbl($('m-' + navMode)) || ({sel: 'Select', orb: 'Orbit', pan: 'Pan'})[navMode] || '';
}

function stxSnap() {
  if (typeof snapOpt === 'undefined' || !snapOpt) return '';
  const on = [['v', 'corners'], ['e', 'edges'], ['m', 'mid'], ['c', 'centres'], ['f', 'faces']].filter(([k]) => snapOpt[k]).map(x => x[1]);
  return on.length ? on.join(', ') : 'off';
}

function stxTick() {
  if (!stxEl || document.hidden) return;
  const parts = [[sel?.size ? sel.size + ' selected' : 'Nothing selected', 'Selection'], [STX_UNITS[units] || units || '', 'Units'], [stxTool(), 'Tool'], [stxSnap() ? 'Snap: ' + stxSnap() : '', 'Measure snapping']].filter(p => p[0]);
  const key = parts.map(p => p[0]).join('|'); if (key === stxLast) return; stxLast = key;
  stxEl.replaceChildren(...parts.map(([t, l]) => { const s = document.createElement('span'); s.textContent = t; s.title = l; return s; }));
}

/* ---------- accessibility: icon-only buttons get a spoken name from their tooltip ---------- */
const a11yIconOnly = b => !/[\p{L}\p{N}]/u.test(b.textContent || '');
function a11yLabel(root) {
  for (const b of (root || document).querySelectorAll('button:not([aria-label]):not([aria-labelledby]), [role="button"]:not([aria-label])')) {
    if (!a11yIconOnly(b)) continue; const t = (b.title || b.dataset.tip || '').trim(); if (t) b.setAttribute('aria-label', t.split(/[.(]/)[0].trim() || t);
  }
}

function wire_ui_workspace() {
  wsAll = store.get('workspaces', {}); if (!wsAll || typeof wsAll !== 'object' || Array.isArray(wsAll)) wsAll = {};
  setDlg.addEventListener('click', e => {
    const b = e.target.closest('[data-ws]'); if (!b) return; const pick = $('wssel')?.value;
    if (b.dataset.ws === 'save') { wsSave($('wsname').value); renderSet(); }
    else if (b.dataset.ws === 'use' && pick) wsApply(pick);
    else if (b.dataset.ws === 'del' && pick) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Delete?'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Delete'; }, 4000); return; } wsDelete(pick); renderSet(); }
  });
  setDlg.addEventListener('keydown', e => { if (e.target.id === 'wsname' && e.key === 'Enter') { e.preventDefault(); wsSave(e.target.value); renderSet(); } });
  /* layout undo */
  setTimeout(luSync, 1500); addEventListener('pointerdown', () => { LU.down = true; }, true); addEventListener('pointerup', () => { LU.down = false; }, true); addEventListener('pointercancel', () => { LU.down = false; }, true); setInterval(luTick, 800);
  /* status bar */
  const sb = $('stb'); if (sb) { stxEl = document.createElement('div'); stxEl.className = 'stx'; stxEl.setAttribute('aria-live', 'polite'); stxEl.setAttribute('aria-label', 'Status'); sb.appendChild(stxEl); setInterval(stxTick, 400); stxTick(); }
  /* accessibility: label icon buttons now and whenever new ones appear */
  a11yLabel(); let t = 0; new MutationObserver(() => { if (!t) t = setTimeout(() => { t = 0; a11yLabel(); }, 300); }).observe(document.body, {childList: true, subtree: true});
  /* Esc closes an open drop-down (details) when nothing else took it, and puts focus back on its summary */
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const d = document.activeElement?.closest?.('details[open]') || [...document.querySelectorAll('details[open].shdd, details[open][data-dd]')].pop();
    if (d) { d.open = false; d.querySelector('summary')?.focus(); e.preventDefault(); }
  });
}
