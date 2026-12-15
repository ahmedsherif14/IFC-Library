'use strict';
/* ui/dock-tree.js: docking as a layout tree: side, right, bottom; drag, split, menus */

let dkRender = dkRender_0;

let dkSeq = 0;

const dkG = tabs => ({t:'g', id:'g' + (++dkSeq), tabs:[...tabs], act:tabs[0] || null});

let D;

function wire_ui_dock_tree() {
  D = store.get('dock3', null);
  if (D && typeof D === 'object') { for (const s of ['L', 'R', 'B']) D[s] = dkFix(D[s]); }
  else {
    D = {L:null, R:null, B:null};
    const A = Z.A.filter(k => pOf(k)), Bs = Z.B.filter(k => pOf(k)), Rs = (Z.R || []).filter(k => pOf(k));
    const gA = dkG(A); gA.act = Z.actA || A[0];
    if (Bs.length) { const gB = dkG(Bs); gB.act = Z.actB || Bs[0]; const kids = Z.flip ? [gB, gA] : [gA, gB], sp = Z.split || 0.58; D.L = {t:'s', dir:Z.dir === 'row' ? 'row' : 'col', kids, sz:Z.flip ? [1 - sp, sp] : [sp, 1 - sp]}; }
    else D.L = gA;
    if (Rs.length) D.R = dkG(Rs);
  }
  for (const k of ZK) if (pOf(k) && !dkFind(k)) dkAddL(k);
  dkSite = {L:document.createElement('div'), R:document.createElement('div'), B:document.createElement('div')};
  for (const [s, el] of Object.entries(dkSite)) { el.id = 'dk' + s; el.className = 'dksite'; el.dataset.site = s; }
  zWrap.after(dkSite.L);
  stage.appendChild(dkSite.R);
  stage.appendChild(dkSite.B);
  dkSite.R.insertAdjacentHTML('afterbegin', '<div class="dkgrip dkgripR" title="Drag to change the width"></div>');
  dkSite.B.insertAdjacentHTML('afterbegin', '<div class="dkgrip dkgripB" title="Drag to change the height"></div>');
  document.documentElement.style.setProperty('--bdh', store.get('dockBH', 260) + 'px');
  dkRO = new ResizeObserver(es => { for (const e of es) dkOvf(e.target); });
  dkPark = document.createElement('div');
  dkPark.hidden = true;
  document.body.appendChild(dkPark);
}

function dkFix(n) { if (!n) return null; if (n.t === 'g') { n.id = 'g' + (++dkSeq); n.tabs = (n.tabs || []).filter(k => pOf(k) && ZK.includes(k)); return n; } n.kids = (n.kids || []).map(dkFix).filter(Boolean); n.sz = (n.sz || []).slice(0, n.kids.length); while (n.sz.length < n.kids.length) n.sz.push(1); return n; }

const dkSave = () => store.set('dock3', D);

/* every panel that should be docked is somewhere in the tree */
function dkWalk(n, fn, par = null, site = null) { if (!n) return; fn(n, par, site); if (n.t === 's') for (const c of n.kids) dkWalk(c, fn, n, site); }

function dkEach(fn) { for (const s of ['L', 'R', 'B']) dkWalk(D[s], fn, null, s); }

function dkGroups() { const out = []; dkEach((n, p, s) => { if (n.t === 'g') out.push({g:n, p, s}); }); return out; }

function dkFind(k) { return dkGroups().find(x => x.g.tabs.includes(k)) || null; }

function dkGid(id) { return dkGroups().find(x => x.g.id === id) || null; }

function dkFirst(site) { let n = D[site]; while (n && n.t === 's') n = n.kids[0]; return n; }

function dkAddL(k) { const g = dkFirst('L'); if (g) g.tabs.push(k); else D.L = dkG([k]); }

function dkRemove(k) { for (const x of dkGroups()) x.g.tabs = x.g.tabs.filter(q => q !== k); }

function dkClean(n) {
  if (!n) return null;
  if (n.t === 'g') { if (!n.tabs.length) return null; if (!n.tabs.includes(n.act)) n.act = n.tabs[0]; return n; }
  const kids = [], sz = []; n.kids.forEach((c, i) => { const r = dkClean(c); if (r) { kids.push(r); sz.push(n.sz[i] || 1); } });
  if (!kids.length) return null; if (kids.length === 1) return kids[0];
  /* a split inside a split of the same direction joins its parent */
  const K = [], S = []; kids.forEach((c, i) => { if (c.t === 's' && c.dir === n.dir) { const tot = c.sz.reduce((a, b) => a + b, 0) || 1; c.kids.forEach((cc, j) => { K.push(cc); S.push(sz[i] * c.sz[j] / tot); }); } else { K.push(c); S.push(sz[i]); } });
  n.kids = K; n.sz = S; return n;
}

const dkCleanAll = () => { for (const s of ['L', 'R', 'B']) D[s] = dkClean(D[s]); };

function dkParent(root, node) { let res = null; dkWalk(root, (n, p) => { if (n === node) res = p; }); return res; }

/* split group g: put k in a new group on that side */
function dkSplit(site, g, side, k) {
  const ng = dkG([k]), dir = side === 'left' || side === 'right' ? 'row' : 'col', before = side === 'left' || side === 'top';
  const p = dkParent(D[site], g);
  if (p && p.dir === dir) { const i = p.kids.indexOf(g), half = (p.sz[i] || 1) / 2; p.sz[i] = half; p.kids.splice(before ? i : i + 1, 0, ng); p.sz.splice(before ? i : i + 1, 0, half); return; }
  const sp = {t:'s', dir, kids:before ? [ng, g] : [g, ng], sz:[1, 1]};
  if (!p) D[site] = sp; else p.kids[p.kids.indexOf(g)] = sp;
}

/* ================= rendering ================= */
const dkVis = k => !!pOf(k) && zAvail(k) && pMode(k) === 'dock';

const dkLegacy = () => { const c = document.body.classList; return zPhone() || c.contains('rail') || (c.contains('side-min') && (c.contains('sp-top') || c.contains('sp-bottom'))); };

const dkMin = () => !dkLegacy() && document.body.classList.contains('side-min');

let dkSite;

const dkNodeVis = n => n.t === 'g' ? n.tabs.some(dkVis) : n.kids.some(dkNodeVis);

let dkSig = {};

function dkBuild(n) {
  if (n.t === 'g') { const d = document.createElement('div'); d.className = 'dkg'; d.dataset.g = n.id; d.innerHTML = '<div class="dkhd"><button class="dksc" data-dksc="-1" title="Scroll the tabs left" aria-label="Scroll left">‹</button><div class="dkstrip" role="tablist"></div><button class="dksc" data-dksc="1" title="Scroll the tabs right" aria-label="Scroll right">›</button><button class="dklist" data-dklist title="All tabs in this group" aria-label="All tabs">▾</button><button class="dkmore" data-dkmore title="Options for this tab" aria-label="Options">⋯</button></div><div class="dkbody"></div>'; dkRO.observe(d.querySelector('.dkstrip')); return d; }
  const d = document.createElement('div'); d.className = 'dks dk-' + n.dir; const vis = n.kids.map(dkNodeVis); let first = true;
  n.kids.forEach((c, i) => { if (!vis[i]) return; if (!first) { const b = document.createElement('div'); b.className = 'dkbar'; b.dataset.i = i; d.appendChild(b); } first = false; const e = dkBuild(c); e.dataset.i = i; d.appendChild(e); });
  d._node = n; dkFlex(d); return d;
}

/* sizes are shares of the visible parts only, so the groups always fill the dock (no empty space left over) */
function dkFlex(sp) { const n = sp._node, kids = [...sp.children].filter(c => c.dataset.i != null && !c.classList.contains('dkbar')), tot = kids.reduce((a, c) => a + (n.sz[+c.dataset.i] || 1), 0) || 1; for (const c of kids) c.style.flex = ((n.sz[+c.dataset.i] || 1) / tot) * 100 + ' 1 0'; }

/* tab strips that do not fit get ‹ › and a list of all tabs, like Excel's sheet tabs */
let dkRO;

function dkOvf(st) { const hd = st.closest('.dkhd'); if (hd) hd.classList.toggle('ovf', st.scrollWidth > st.clientWidth + 2); }

const dkShape = n => !n ? '' : n.t === 'g' ? n.id + '[' + n.tabs.filter(dkVis).length + ']' : n.dir + '(' + n.kids.map(dkShape).join(',') + ')';

function dkSafe() {
  for (const p of PANELS) for (const id of p.els) {
    const e = $(id) || dkLost.get(id), h = pHome.get(id);
    if (h && (!h.parent || !h.parent.isConnected)) { h.parent = dkPark; h.next = null; }
    if (e && !e.isConnected) dkPark.appendChild(e);
    if (e) dkLost.set(id, e);
  }
}

const dkLost = new Map();

function dkRender_0() {
  if (dkLegacy()) return;
  dkSafe();
  dkCleanAll();
  for (const s of ['L', 'R', 'B']) {
    const host = dkSite[s], root = D[s], show = !!root && dkNodeVis(root), sig = show ? dkShape(root) : '';
    if (sig !== dkSig[s]) {
      dkSig[s] = sig;
      /* park the panels before the old structure goes away, so nothing they hold is lost */
      for (const b of host.querySelectorAll('.dkbody')) for (const c of [...b.children]) dkPark.appendChild(c);
      for (const [, h] of pHome) if (h.parent && host.contains(h.parent)) { h.parent = dkPark; h.next = null; }
      host.querySelectorAll(':scope > .dkg, :scope > .dks').forEach(e => e.remove());
      if (show) { const e = dkBuild(root); e.style.flex = '1 1 0'; host.appendChild(e); }
    }
    host.hidden = s === 'L' ? false : !show;
    if (s === 'L') host.classList.toggle('dkempty', !show);
  }
  document.body.classList.toggle('dkR', !dkSite.R.hidden); document.body.classList.toggle('dkB', !dkSite.B.hidden);
  for (const {g} of dkGroups()) try {
    const el = document.querySelector('.dkg[data-g="' + g.id + '"]'); if (!el) continue;
    const vt = g.tabs.filter(dkVis); let act = vt.includes(g.act) ? g.act : vt[0]; if (act) g.act = act;
    const body = el.querySelector('.dkbody');
    for (const k of vt) if (!dkMinOwns(k)) for (const id of pOf(k).els) { const e = $(id); if (!e) continue; const h = pHome.get(id); if (h) { h.parent = body; h.next = null; } if (e.parentElement !== body) body.appendChild(e); e.hidden = k !== act; }
    if (act === 'tree') { $('treesw').hidden = false; $('p-tree').hidden = treeMode !== 'str'; $('p-cls').hidden = treeMode !== 'cls'; }
    const strip = el.querySelector('.dkstrip'), html = vt.map(k => '<button data-dkt="' + k + '" role="tab" aria-selected="' + (k === act) + '"' + (k === act ? ' class="on"' : '') + ' title="Drag to move or split. Right-click for options.">' + zLabel(k) + '</button>').join('');
    if (strip.innerHTML !== html) { strip.innerHTML = html; dkOvf(strip); strip.querySelector('.on')?.scrollIntoView({block:'nearest', inline:'nearest'}); }
  } catch (err) { console.error('dock group', g.id, err); }
  /* docked panels with nothing to show yet (no model open) wait out of sight, so the start page is the Library alone */
  for (const {g} of dkGroups()) for (const k of g.tabs) if (pOf(k) && pMode(k) === 'dock' && !dkVis(k)) for (const id of pOf(k).els) { const e = $(id); if (e && e.parentElement !== dkPark) dkPark.appendChild(e); }
  for (const T of (typeof TOOLW !== 'undefined' ? TOOLW : [])) if (pMode(T.k) === 'hide') { const h = $('tw-' + T.k); if (h) h.hidden = true; }
  /* a floating panel always lives in its window (never left parked out of sight) */
  for (const p of PANELS) if (pMode(p.k) === 'float') { const e = $(p.els[0]); if (e && !e.closest('.fwin')) setTimeout(() => pPlace(p), 0); }
  dkSave();
}

let dkPark;

function dkMode() {
  const leg = dkLegacy(); document.body.classList.toggle('dk', !leg);
  if (leg) {   // the simple strips get every docked tab in tree order
    const all = []; for (const s of ['L', 'R', 'B']) dkWalk(D[s], n => { if (n.t === 'g') all.push(...n.tabs); });
    Z.A = all.filter((k, i) => all.indexOf(k) === i); Z.B = []; if (Z.R) Z.R = [];
    for (const s of ['R', 'B']) dkSite[s].hidden = true; dkSig = {};
  }
  return leg;
}

function dkDone(k) { dkCleanAll(); dkSave(); if (k && pMode(k) !== 'dock') pSet(k, 'dock'); else { dkRender(); if (k) zRefresh(k); } }

function wire_ui_dock_tree_2() {
  /* the old right-edge pin: dock on the right, as a tab */
  RD = [];
  store.set('rdock', RD);
  rdock.hidden = true;
}

function dkRender_1(...a) { const f = dkRender_0; const r = f(...a); try { dkMinRender(); } catch (e) { console.error(e); } return r; }

function wire_ui_dock_tree_3() {
  dkRender = dkRender_1;
}
