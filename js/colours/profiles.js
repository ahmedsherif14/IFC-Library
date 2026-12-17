'use strict';
/* colours/profiles.js: material colours and smart appearance profiles, legend */

/* ================= colours: material colour edits + smart appearance profiles =================
   looks/<id>: {kind:'materials', project, by:{'Material:<name>'|'Type:<name>'|'Class:<name>': {color:'#rrggbb', opacity}}, updatedAt}
               {kind:'profile', name, project, auto, colorBy, rest:'keep'|'grey'|'hide', rules:[{f, op, v, color, opacity}], createdAt, updatedAt}
   Only the viewer's colours change; the IFC files are never written. */
const SPECIAL = ['Comment status', 'Clash status', 'Version change', 'Moved', 'Set'];

const PRESETS = [
  {id:'p:class', name:'Colour by class', colorBy:'Class'}, {id:'p:storey', name:'Colour by storey', colorBy:'Storey'},
  {id:'p:material', name:'Colour by material', colorBy:'Material'}, {id:'p:type', name:'Colour by type', colorBy:'Type'},
  {id:'p:cmt', name:'Comment status (open red, to review amber)', rest:'grey', rules:[{f:'Comment status', op:'=', v:'open', color:'#e11d48', opacity:1}, {f:'Comment status', op:'=', v:'review', color:'#f5a524', opacity:1}]},
  {id:'p:moved', name:'Items moved on screen', rest:'grey', rules:[{f:'Moved', op:'=', v:'yes', color:'#f97316', opacity:1}]},
  {id:'p:clash', name:'Clash status (open red, closed green)', rest:'grey', rules:[{f:'Clash status', op:'=', v:'closed', color:'#30a46c', opacity:1}, {f:'Clash status', op:'=', v:'open', color:'#e5484d', opacity:1}]},
  {id:'p:ver', name:'Version change (added, changed, removed)', rest:'grey', rules:[{f:'Version change', op:'=', v:'added', color:'#22b45a', opacity:1}, {f:'Version change', op:'=', v:'changed', color:'#f76b15', opacity:1}, {f:'Version change', op:'=', v:'removed', color:'#e5484d', opacity:1}]},
  {id:'p:sets', name:'Auto colour all sets', colorBy:'Set', rest:'grey'}];

/* A profile rule is one row of the profiler: {type:'cond', join:'and'|'or', conds:[{f, op, v}]} or {type:'set', set:<set name>},
   each with {on, color, opacity}. Older rules {f, op, v, color, opacity} still load (one condition; Set = name becomes a set row). */
const condsOf = ru => ru.type === 'set' ? [] : (ru.conds || (ru.f ? [{f:ru.f, op:ru.op || '=', v:ru.v ?? ''}] : []));

function normRule(ru) {
  const base = {on:ru.on !== false, color:ru.color || '#ff2e7e', opacity:ru.opacity ?? 1};
  if (ru.type === 'set' || (!ru.type && ru.f === 'Set' && ru.op === '=')) return {...base, type:'set', set:ru.set ?? ru.v ?? ''};
  const conds = condsOf(ru).map(c => ({f:c.f || '', op:c.op || '=', v:c.v ?? ''}));
  return {...base, type:'cond', join:ru.join === 'or' ? 'or' : 'and', conds:conds.length ? conds : [{f:'', op:'=', v:''}]};
}

const condText = c => (c.f || '?') + ' ' + (c.op || '=') + (c.op === 'exists' || c.op === 'missing' ? '' : ' ' + (c.v ?? ''));

const ruleLabel = ru => ru.type === 'set' ? 'Set: ' + (ru.set || '?') : condsOf(ru).map(condText).join(ru.join === 'or' ? ' OR ' : ' AND ') || '?';

let ruleCounts = [];

const projOf = () => active?.doc.project || UNSORTED;

const matDocId = p => 'mat-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);

const profiles = () => lookDocs.filter(d => d.kind === 'profile');

function matEdits() { if (!matOn) return null; const p = projOf(); return matLocal?.project === p ? matLocal.by : (lookDocs.find(d => d.id === matDocId(p))?.by || null); }

const lookUses = f => { const p = currentProfile(); return !!p && (p.colorBy === f || (p.rules || []).some(r => (r.type === 'set' || (!r.type && r.f === 'Set')) ? f === 'Set' : condsOf(r).some(c => c.f === f))); };

let lookTimer = 0;

function scheduleLooks() { clearTimeout(lookTimer); lookTimer = setTimeout(computeLooks, 30); }

const PAL0 = ['#4e79a7','#f28e2b','#59a14f','#e15759','#76b7b2','#edc948','#b07aa1','#ff9da7','#9c755f','#2f6fbf','#8cd17d','#d4a6c8','#86bcb6','#f1ce63','#a0cbe8','#ffbe7d','#499894','#d37295','#bab0ac','#6b4c9a'];

const PAL = i => { if (i < PAL0.length) return PAL0[i]; const c = new THREE.Color().setHSL(((i*137.508) % 360)/360, 0.55, i % 2 ? 0.45 : 0.6); return '#' + c.getHexString(); };

function commentStatusMap() {
  const out = new Map(), rank = {open:3, review:2, closed:1};
  for (const c of comments) { const s = statusOf(c); for (const k of keysForComment(c)) if ((rank[s] || 0) > (rank[out.get(k)] || 0)) out.set(k, s); }
  return out;
}

/* clash results of the last run (analyse/clash.js): open if any clash on the item is not resolved or approved */
function clashStatusMap() {
  const out = new Map(); if (typeof clashRes === 'undefined' || !clashRes?.rows) return out;
  for (const x of clashRes.rows) { const s = typeof ckOpen === 'function' && !ckOpen(x.st) ? 'closed' : 'open'; for (const k of [x.a, x.b]) if (k && out.get(k) !== 'open') out.set(k, s); }
  return out;
}

/* version compare (compare/compare.js): added / changed / removed / unchanged; none when no compare is running */
const verChange = k => typeof compare === 'undefined' || !compare ? 'none' : compare.add?.has(k) ? 'added' : compare.mod?.has(k) ? 'changed' : compare.del?.has?.(k) ? 'removed' : 'unchanged';

function computeLooks() {
  lookMap.clear(); lookHide.clear(); legend = null;
  const prof = currentProfile(), me = matEdits(), hasMe = me && Object.keys(me).length;
  const ovm = ovKeyMap();
  if (views.length && (prof || hasMe || ovm.size)) {
    const cst = lookUses('Comment status') ? commentStatusMap() : null;
    const smem = lookUses('Set') ? setMembership() : null;
    const cls = lookUses('Clash status') ? clashStatusMap() : null;
    const getV = (e, k, f) => f === 'Comment status' ? (cst?.get(k) || 'none') : f === 'Clash status' ? (cls?.get(k) || 'none') : f === 'Version change' ? verChange(k) : f === 'Moved' ? (moves.has(k) ? 'yes' : 'no') : f === 'Set' ? (smem?.first.get(k) || '') : fieldVal(e, f);
    const okC = (e, k, r) => { if (!r.f || !(r.op === 'exists' || r.op === 'missing' || String(r.v ?? '') !== '')) return false; if (r.f === 'Set') { const inS = n => !!smem?.by.get(String(n).toLowerCase())?.has(k), any = !!smem?.first.get(k); return r.op === 'exists' ? any : r.op === 'missing' ? !any : r.op === '≠' || r.op === 'not contains' ? !inS(r.v) : r.op === 'contains' ? [...(smem?.by || [])].some(([n, s]) => n.includes(String(r.v).toLowerCase()) && s.has(k)) : inS(r.v); } return SPECIAL.includes(r.f) ? test({props:{[r.f]:getV(e, k, r.f)}}, r) : test(e, r); };
    const items = [];
    for (const L of views) if (L.role === 'view') { const idx = buildIndex(L); for (const [id, m] of L.meshes) items.push([m.userData.key, idx.get(id) || {props:{}}, m]); }
    const okR = (e, k, ru) => { if (ru.type === 'set' || (!ru.type && ru.f === 'Set' && ru.op === '=')) { const n = ru.type === 'set' ? ru.set : ru.v; return !!n && !!smem?.by.get(String(n).toLowerCase())?.has(k); }
      const cs = condsOf(ru).filter(c => c.f && (c.op === 'exists' || c.op === 'missing' || String(c.v ?? '') !== '')); if (!cs.length) return false;
      return ru.join === 'or' ? cs.some(c => okC(e, k, c)) : cs.every(c => okC(e, k, c)); };
    let pal = null; const ruleHits = new Map(), rules = prof?.rules || []; ruleCounts = rules.map(() => []);
    if (prof?.colorBy) {
      const cnt = new Map(), keys = new Map();
      for (const [k, e] of items) { const v = getV(e, k, prof.colorBy); if (v === '' || v == null) continue; const s = String(v); cnt.set(s, (cnt.get(s) || 0) + 1); (keys.get(s) || keys.set(s, []).get(s)).push(k); }
      const vals = [...cnt.keys()].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));
      const nums = vals.map(lkNum), grad = LK_GRAD[store.get('lkGrad', 'bluered')];
      if (grad && vals.length > 1 && nums.every(x => x != null)) {
        let lo = Math.min(...nums), hi = Math.max(...nums); const gmin = store.get('lkGmin', ''), gmax = store.get('lkGmax', '');
        if (gmin !== '' && isFinite(+gmin)) lo = +gmin; if (gmax !== '' && isFinite(+gmax)) hi = +gmax; const span = hi - lo || 1;
        pal = new Map(vals.map((v, i) => [v, lkRamp(grad, (nums[i] - lo) / span)]));
        const B = Math.min(8, vals.length), rows = Array.from({length:B}, (_, b) => ({a:lo + span*b/B, z:lo + span*(b + 1)/B, n:0, keys:[]}));
        vals.forEach((v, i) => { const b = Math.max(0, Math.min(B - 1, Math.floor((nums[i] - lo) / span * B))); rows[b].n += cnt.get(v); rows[b].keys.push(...keys.get(v)); });
        const f = x => +x.toPrecision(4);
        legend = {field:prof.colorBy, numeric:true, rows:rows.filter(r => r.n).map(r => ({v:f(r.a) + ' – ' + f(r.z), c:lkRamp(grad, ((r.a + r.z)/2 - lo) / span), n:r.n, keys:r.keys}))};
      } else {
        pal = new Map(vals.map((v, i) => [v, PAL(i)]));
        legend = {field:prof.colorBy, numeric:nums.every(x => x != null) && vals.length > 1, rows:vals.map(v => ({v, c:pal.get(v), n:cnt.get(v), keys:keys.get(v)}))};
      }
    }
    for (const [k, e, m] of items) {
      let r = null;
      if (hasMe) r = (e.Material && me['Material:' + e.Material]) || (e.Type && me['Type:' + e.Type]) || me['Class:' + m.userData.cls] || me['Class:' + clsOld(m.userData.cls)] || null;
      if (r) r = {c:r.color, o:r.opacity ?? 1};
      if (prof) {
        let hit = false;
        if (pal) { const v = getV(e, k, prof.colorBy); if (v !== '' && v != null) { r = {c:pal.get(String(v)), o:1}; hit = true; } }
        let rw = -1; rules.forEach((ru, ri) => { if (ru.on === false || !okR(e, k, ru)) return; ruleCounts[ri].push(k); r = {c:ru.color || '#ff2e7e', o:ru.opacity ?? 1}; hit = true; rw = ri; });
        if (rw >= 0) (ruleHits.get(rw) || ruleHits.set(rw, []).get(rw)).push(k);
        if (!hit && prof.rest === 'grey') r = {c:'#b4bec3', o:0.25}; else if (!hit && prof.rest === 'hide') r = {o:0};
      }
      const ov = ovm.get(k); if (ov) r = {c:ov.c || r?.c || null, o:ov.o ?? r?.o ?? 1};
      if (r) { if (r.o <= 0.001) lookHide.add(k); else lookMap.set(k, r); }
    }
    if (ruleHits.size) { const rr = [...ruleHits].sort((a, b) => a[0] - b[0]).map(([ri, ks]) => ({v:ruleLabel(rules[ri]), c:rules[ri].color || '#ff2e7e', n:ks.length, keys:ks}));
      legend = legend ? {field:legend.field + ' + rules', rows:[...rr, ...legend.rows]} : {field:'Rules', rows:rr}; }
  }
  if (!views.length || !prof) ruleCounts = [];
  lkFloatRender();
  applyVis(); paint(); if (!$('p-look').hidden) { renderLooks(true); $('p-look').querySelectorAll('[data-rsel]').forEach(b => { const n = ruleCounts[+b.closest('[data-r]').dataset.r]?.length || 0; b.textContent = n; b.disabled = !n; }); }
}

function lookMat(k) {
  const r = lookMap.get(k); if (!r) return null; const id = r.c + '|' + r.o;
  let m = lookMatCache.get(id);
  if (!m) { m = mat({...(r.c ? {color:new THREE.Color(r.c)} : {vertexColors:true}), ...(r.o < 0.999 ? {transparent:true, opacity:r.o, depthWrite:false, ...SP} : {}), ...PO}); lookMatCache.set(id, m); }
  return m;
}

function fileColour(m) { const c = m.geometry.attributes.color; return c ? '#' + new THREE.Color().setRGB(c.getX(0), c.getY(0), c.getZ(0)).getHexString() : '#cccccc'; }

/* floating legend over the 3D view: toggled from the legend header, dragged by its title, position kept */
let lkFl = null;

function lkFloatRender() {
  const on = store.get('lkFloat', false) && legend && legend.rows.length;
  if (!on) { if (lkFl) lkFl.hidden = true; return; }
  if (!lkFl) { lkFl = document.createElement('div'); lkFl.id = 'lkfloat'; lkFl.className = 'lkfloat'; ($('cv')?.parentElement || document.body).append(lkFl);
    lkFl.addEventListener('pointerdown', e => { if (!e.target.closest('.lkflh') || e.target.closest('button')) return; e.preventDefault(); const r = lkFl.getBoundingClientRect(), pr = lkFl.parentElement.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const mv = ev => { const x = Math.max(0, Math.min(pr.width - r.width, ev.clientX - pr.left - dx)), y = Math.max(0, Math.min(pr.height - r.height, ev.clientY - pr.top - dy)); lkFl.style.left = x + 'px'; lkFl.style.top = y + 'px'; lkFl.style.right = lkFl.style.bottom = 'auto'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); store.set('lkFloatPos', [lkFl.style.left, lkFl.style.top]); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); });
    lkFl.addEventListener('click', e => { if (e.target.closest('[data-lkfx]')) { store.set('lkFloat', false); lkFloatRender(); if (!$('p-look').hidden) renderLooks(); } });
    const pos = store.get('lkFloatPos', null); if (pos) { lkFl.style.left = pos[0]; lkFl.style.top = pos[1]; lkFl.style.right = lkFl.style.bottom = 'auto'; } }
  lkFl.hidden = false;
  lkFl.innerHTML = '<div class="lkflh"><b>' + esc(currentProfile()?.name || legend.field) + '</b><button class="ic mkb" data-lkfx title="Hide the floating legend">✕</button></div>' +
    legend.rows.slice(0, 20).map(r => '<div class="lkfr"><i style="background:' + r.c + '"></i><span>' + esc(r.v) + '</span><span class="mute">' + r.n + '</span></div>').join('') + (legend.rows.length > 20 ? '<div class="mute">+' + (legend.rows.length - 20) + ' more</div>' : '');
}

/* draws the floating legend onto a screenshot canvas: lkLegendDraw(ctx, width, height) from the screenshot code */
function lkLegendDraw(ctx, W, H) {
  if (!lkFl || lkFl.hidden || !legend) return;
  const pr = lkFl.parentElement.getBoundingClientRect(), r = lkFl.getBoundingClientRect(), sx = W / pr.width, sy = H / pr.height, rows = legend.rows.slice(0, 20);
  const x = (r.left - pr.left) * sx, y = (r.top - pr.top) * sy, lh = 18 * sy, w = r.width * sx, h = (rows.length + 1.6) * lh;
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#111'; ctx.font = 'bold ' + Math.round(12*sy) + 'px sans-serif'; ctx.textBaseline = 'middle';
  ctx.fillText(currentProfile()?.name || legend.field, x + 8*sx, y + lh*0.8, w - 16*sx); ctx.font = Math.round(12*sy) + 'px sans-serif';
  rows.forEach((rw, i) => { const cy = y + lh*(i + 1.8); ctx.fillStyle = rw.c; ctx.fillRect(x + 8*sx, cy - 6*sy, 12*sx, 12*sy); ctx.fillStyle = '#111'; ctx.fillText(rw.v + '  (' + rw.n + ')', x + 26*sx, cy, w - 34*sx); });
  ctx.restore();
}

/* number properties: gradient presets (colour stops), min / max kept per user */
const LK_GRAD = {bluered:['#2f6fbf', '#f5f5f5', '#e5484d'], greenred:['#30a46c', '#ffd60a', '#e5484d'], viridis:['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'], heat:['#ffffcc', '#fd8d3c', '#800026']};
const LK_GRADN = {bluered:'Blue → red', greenred:'Green → red', viridis:'Viridis', heat:'Heat', off:'Categories'};

const lkNum = v => { const s = String(v).trim(); if (!/^[-+]?(\d|\.\d)/.test(s)) return null; const x = parseFloat(s); return isFinite(x) ? x : null; };

function lkRamp(stops, t) {
  t = Math.max(0, Math.min(1, t || 0)); const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p));
  return '#' + new THREE.Color(stops[i]).lerp(new THREE.Color(stops[i + 1]), p - i).getHexString();
}

function legendHtml() {
  if (!legend) return '';
  const rows = legend.rows, g = store.get('lkGrad', 'bluered');
  return '<div class="lghd"><b>' + esc(legend.field) + '</b><span class="mute">' + rows.length + '</span><button class="ic mkb' + (store.get('lkFloat', false) ? ' on' : '') + '" id="lkflt" title="Show this legend over the 3D view">⧉</button>' +
    (legend.numeric ? '<span class="lkfill"></span><select id="lkgrad" title="Colours for a number property">' + Object.keys(LK_GRADN).map(k => '<option value="' + k + '"' + (k === g ? ' selected' : '') + '>' + LK_GRADN[k] + '</option>').join('') + '</select>' +
      (g !== 'off' ? '<input id="lkgmin" placeholder="min" value="' + esc(store.get('lkGmin', '')) + '" title="Lowest value (blank: from the model)"><input id="lkgmax" placeholder="max" value="' + esc(store.get('lkGmax', '')) + '" title="Highest value (blank: from the model)">' : '') : '') + '</div>' +
    rows.slice(0, 60).map((r, i) => '<div class="lgline"><button class="lgrow" data-lg="' + i + '" title="Select these items (Ctrl+click adds)"><i style="background:' + r.c + '"></i><span>' + esc(r.v) + '</span><span class="mute">' + r.n + '</span></button><button class="ic mkb" data-lgiso="' + i + '" title="Isolate these items">◎</button></div>').join('') + (rows.length > 60 ? '<p class="mute">…and ' + (rows.length - 60) + ' more</p>' : '');
}

const LK_OPS = ['=','≠','contains','not contains','starts with','>','<','≥','≤','exists','missing'];

const lkSw = (attr, c, title) => '<button class="lksw" ' + attr + ' style="--c:' + esc(c || '#ff2e7e') + '" title="' + (title || 'Colour') + '" aria-label="' + (title || 'Colour') + '"></button>';

const LK_TR = [0, 25, 50, 75, 90, 100];

let lkOpen = -1;

function condHtml(c, i, j, join) {
  return '<div class="lkcond" data-c="' + j + '"><span class="lkj">' + (j ? (join === 'or' ? 'or' : 'and') : 'where') + '</span>' + fieldSel('data-ck="f" aria-label="Property"', c.f) +
    '<select data-ck="op" aria-label="Condition">' + LK_OPS.map(o => '<option' + (o === c.op ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>' +
    valCtl(c, i + '_' + j).replace(/data-rk="v"/g, 'data-ck="v"') + '<button class="ic mkb" data-crm title="Remove condition" aria-label="Remove condition">✕</button></div>';
}

function ruleHtml(r, i) {
  const sets = projSets(), n = ruleCounts[i]?.length || 0, tr = Math.round((1 - (r.opacity ?? 1)) * 100), open = lkOpen === i;
  const lab = r.type === 'set' ? (r.set ? '▣ ' + esc(r.set) : '<span class="mute">▣ pick a set</span>') : (condsOf(r).some(c => c.f) ? esc(ruleLabel(r)) : '<span class="mute">Items where… (click to set)</span>');
  const trs = LK_TR.includes(tr) ? LK_TR : [...LK_TR, tr].sort((a, b) => a - b);
  let h = '<div class="mkrow lkrow' + (r.on === false ? ' off' : '') + (open ? ' sel' : '') + '" data-r="' + i + '"><span class="lkgrip" draggable="true" title="Drag to reorder; lower rows win">⠿</span>' +
    '<input type="checkbox" data-rk="on"' + (r.on !== false ? ' checked' : '') + ' title="On / off" aria-label="Rule on">' + lkSw('data-rcol', r.color) +
    '<button class="lktx" data-ropen title="' + (open ? 'Close' : 'Edit') + '">' + lab + '</button>' +
    '<select class="lktr" data-rk="tr" title="Transparency" aria-label="Transparency">' + trs.map(v => '<option value="' + v + '"' + (v === tr ? ' selected' : '') + '>' + (v === 100 ? 'Hide' : v + '%') + '</option>').join('') + '</select>' +
    '<button class="lkn" data-rsel title="Select the ' + n + ' matching items"' + (n ? '' : ' disabled') + '>' + n + '</button><button class="ic mkb" data-rrm title="Remove rule" aria-label="Remove rule">✕</button></div>';
  if (open) h += '<div class="lkrb" data-r="' + i + '">' + (r.type === 'set'
    ? (sets.length ? '<select data-rk="set" aria-label="Set"><option value="">— pick a set —</option>' + sets.map(x => '<option value="' + esc(x.name) + '"' + (x.name === r.set ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + (r.set && !sets.some(x => x.name === r.set) ? '<option selected>' + esc(r.set) + '</option>' : '') + '</select>' : '<span class="mute">No sets yet (Sets panel)</span>')
    : r.conds.map((c, j) => condHtml(c, i, j, r.join)).join('') + '<div class="lkcf"><button data-cadd>＋ Condition</button>' + (r.conds.length > 1 ? '<select data-rk="join" aria-label="How conditions combine"><option value="and"' + (r.join !== 'or' ? ' selected' : '') + '>All (AND)</option><option value="or"' + (r.join === 'or' ? ' selected' : '') + '>Any (OR)</option></select>' : '') + '<span class="lkfill"></span><button data-rset title="Save these conditions as a search set in the Sets panel">Save as set</button></div>') + '</div>';
  return h;
}

function draftHtml() {
  const d = lkDraft;
  return '<div class="lked"><div class="lkhd"><input data-d="name" value="' + esc(d.name) + '" placeholder="Profile name">' +
    '<label class="chk" title="Apply automatically when ' + esc(d.project) + ' models open"><input type="checkbox" data-d="auto"' + (d.auto ? ' checked' : '') + '> Auto</label></div>' +
    (d.colorBy ? '<div class="lkhd mute"><span>+ every value of <b>' + esc(d.colorBy) + '</b></span><button class="ic mkb" data-dcb title="Remove">✕</button><input type="hidden" data-d="colorBy" value="' + esc(d.colorBy) + '"></div>' : '') +
    '<div class="lklist">' + (d.rules.length ? d.rules.map(ruleHtml).join('') : '<p class="mute lkempty">No rules yet</p>') + '</div>' +
    '<div class="lkhd"><button id="lkradd" title="Items matching conditions">＋ Rule</button><button id="lksadd" title="A saved set">＋ Set</button><button id="lkfadd" title="A rule from the conditions now in the Search tab">＋ From Search</button><span class="lkfill"></span>' +
    '<label class="mute lkrest">Others <select data-d="rest" title="Everything else"><option value="keep"' + (d.rest === 'keep' ? ' selected' : '') + '>as is</option><option value="grey"' + (d.rest === 'grey' ? ' selected' : '') + '>grey</option><option value="hide"' + (d.rest === 'hide' ? ' selected' : '') + '>hidden</option></select></label></div>' +
    '<div class="lkhd lkft">' + (d.saved ? '<button id="lkdel" class="danger">Delete</button>' : '') + '<span class="lkfill"></span><button id="lkcancel">Cancel</button><button id="lksave" class="on">Save</button></div></div>';
}

function materialHtml() {
  const by = matBy, me = matEdits() || {}, groups = new Map();
  for (const L of views) if (L.role === 'view') for (const [id, m] of L.meshes) {
    const e = L.idx?.get(id); const v = by === 'Class' ? m.userData.cls : e?.[by]; if (!v) continue;
    const g = groups.get(v) || groups.set(v, {n:0, m}).get(v); g.n++;
  }
  const rows = [...groups].sort((a, b) => b[1].n - a[1].n).slice(0, 200);
  return '<details class="mtdet"' + (store.get('mtOpen', false) ? ' open' : '') + '><summary title="Starting colour per material, type or class, saved for the project; profiles paint on top"><b>Base colours</b></summary><div class="row"><label class="chk"><input type="checkbox" id="mton"' + (matOn ? ' checked' : '') + '> Use edited colours</label><div class="seg2">' + ['Material','Type','Class'].map(b => '<button data-mby="' + b + '"' + (b === by ? ' class="on"' : '') + '>' + (b === 'Class' ? 'Classes' : b + 's') + '</button>').join('') + '</div></div>' +
    (rows.length ? rows.map(([v, g]) => { const ed = me[by + ':' + v]; return '<div class="mtrow' + (ed ? ' ed' : '') + '" data-mk="' + esc(by + ':' + v) + '" data-mc="' + esc(ed?.color || fileColour(g.m)) + '">' + lkSw('data-mtc', ed?.color || fileColour(g.m), 'Colour of ' + esc(v)) + '<span title="' + esc(v) + '">' + esc(v) + '</span><span class="mute">' + g.n + '</span><input type="range" min="0" max="100" value="' + Math.round((ed?.opacity ?? 1)*100) + '" title="Opacity: drag left to make them see-through (0 hides)" aria-label="Opacity"><button class="ic" data-mtrm title="Back to the file colour"' + (ed ? '' : ' disabled') + '>↺</button></div>'; }).join('')
      : '<p class="mute">' + (by === 'Material' ? 'No IFC materials in these models — try Types or Classes.' : 'Nothing to list.') + '</p>') +
    '</details>';
}

/* the Search tab's conditions become a rule of the profile being edited; with no profile open for editing a new one
   starts (the Search tab's "Colour by this" calls this too). Returns false when Search has no conditions. */
function lkFromSearch() {
  const cs = (find?.conds || []).filter(c => c.f); if (!cs.length) { toast('Set up conditions in the Search tab first'); return false; }
  if (lkDraft) readDraft();
  else { lkDraft = {id:uid('lk-'), name:'', project:projOf(), auto:false, colorBy:'', rest:'keep', rules:[], saved:false}; lookSel = lkDraft.id; }
  lkDraft.rules.push(normRule({type:'cond', join:find.match === 'any' ? 'or' : 'and', conds:JSON.parse(JSON.stringify(cs.map(c => ({f:c.f, op:c.op || '=', v:c.v ?? ''})))), color:MK_PAL[lkDraft.rules.length % MK_PAL.length]}));
  lkOpen = lkDraft.rules.length - 1; scheduleLooks(); renderLooks(); return true;
}

function setLook(id, remember = true) {
  lookSel = id || ''; if (remember) { lookChosen = true; store.set('look.' + projOf(), lookSel); }
  if (lkDraft && lkDraft.id !== lookSel) lkDraft = null;
  scheduleLooks(); renderLooks();
}

function wire_colours_profiles() {
  $('p-look').addEventListener('change', e => {
    const t = e.target, row = t.closest('.mtrow'), rr = t.closest('.lkrule');
    if (t.id === 'lksel') return setLook(t.value);
    if (t.id === 'lkgrad') { store.set('lkGrad', t.value); return scheduleLooks(); }
    if (t.id === 'lkgmin' || t.id === 'lkgmax') { store.set(t.id === 'lkgmin' ? 'lkGmin' : 'lkGmax', t.value.trim()); return scheduleLooks(); }
    if (t.id === 'mton') { matOn = t.checked; store.set('matOn', matOn); return scheduleLooks(); }
    if (row) return saveMatEdits();
    if (lkDraft && (t.dataset.d || t.closest('.lkrow,.lkrb'))) { readDraft(); if (t.dataset.ck === 'op' || t.dataset.ck === 'f' || ['set', 'join', 'on'].includes(t.dataset.rk)) renderLooks(); }
  });
  $('p-look').addEventListener('input', e => {
    const t = e.target, row = t.closest('.mtrow');
    if (row) { if (!matOn) { matOn = true; store.set('matOn', true); const cb = $('mton'); if (cb) cb.checked = true; } const me = {...(matEdits() || {})}, [c, r] = [row.dataset.mc, +row.querySelector('input[type=range]').value/100]; me[row.dataset.mk] = {color:c, opacity:r}; matLocal = {project:projOf(), by:me}; row.classList.add('ed'); return scheduleLooks(); }
    if (lkDraft && t.dataset.d === 'name') readDraft();
  });
  $('p-look').addEventListener('click', async e => {
    const t = e.target, lg = t.closest('[data-lg]'), mrow = t.closest('.mtrow'), rr = t.closest('.lkrule');
    if (t.closest('#lkflt')) { store.set('lkFloat', !store.get('lkFloat', false)); lkFloatRender(); return renderLooks(); }
    const li = t.closest('[data-lgiso]'); if (li && legend) { const r = legend.rows[+li.dataset.lgiso]; if (r) { setSel(r.keys); $('iso')?.click(); } return; }
    if (lg && legend) { const r = legend.rows[+lg.dataset.lg]; if (r) { setSel(r.keys, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel(); } return; }
    if (t.dataset.mby) { matBy = t.dataset.mby; store.set('matBy', matBy); return renderLooks(); }
    if (mrow && t.closest('[data-mtrm]')) { const me = {...(matEdits() || {})}; delete me[mrow.dataset.mk]; matLocal = {project:projOf(), by:me}; saveMatEdits(); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lknew') { lkDraft = {id:uid('lk-'), name:'', project:projOf(), auto:false, colorBy:'', rest:'keep', rules:[normRule({color:MK_PAL[0]})], saved:false}; lkOpen = 0; lookSel = lkDraft.id; scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkedit') { const c = currentProfile(); if (c) { lkDraft = JSON.parse(JSON.stringify({rest:'keep', ...c, rules:(c.rules || []).map(normRule), saved:true})); lkOpen = -1; } return renderLooks(); }
    if (t.id === 'lkcopy') { const c = currentProfile(); if (!c) return; const sets = c.colorBy === 'Set', rules = sets ? projSets().map((x, i) => normRule({type:'set', set:x.name, color:MK_PAL[i % MK_PAL.length]})) : (c.rules || []).map(normRule);
      lkDraft = {id:uid('lk-'), name:(c.name || 'Profile') + ' (copy)', project:projOf(), auto:false, colorBy:sets ? '' : (c.colorBy || ''), rest:c.rest || 'keep', rules:JSON.parse(JSON.stringify(rules)), saved:false}; lkOpen = -1; lookSel = lkDraft.id; scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkreset') return setLook('');
    if (t.id === 'lkexp') { const c = currentProfile(); if (!c) return; const out = {ifcLibraryProfile:1, name:c.name || 'Profile', colorBy:c.colorBy || '', rest:c.rest || 'keep', rules:(c.rules || []).map(normRule)};
      return saveFile(fnSafe((c.name || 'profile') + '_colour-profile') + '.json', new Blob([JSON.stringify(out, null, 2)], {type:'application/json'}), 'application/json').then(ok => ok && toast('Profile exported')); }
    if (t.id === 'lkimp') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.rules) && !j.colorBy) throw new Error('not a colour profile');
        const rules = (j.rules || []).slice(0, 200).map(normRule).map(r => ({...r, color:/^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#ff2e7e', opacity:Math.max(0, Math.min(1, +r.opacity || 0))}));
        lkDraft = {id:uid('lk-'), name:String(j.name || 'Imported profile').slice(0, 80), project:projOf(), auto:false, colorBy:String(j.colorBy || ''), rest:['keep', 'grey', 'hide'].includes(j.rest) ? j.rest : 'keep', rules, saved:false}; lkOpen = -1; lookSel = lkDraft.id; scheduleLooks(); renderLooks(); toast('Imported: check it, then Save');
      } catch (err) { toast('Could not import: ' + err.message); } }; return inp.click(); }
    if (mrow && t.closest('[data-mtc]')) { const b = t.closest('[data-mtc]'); return colPick(b, mrow.dataset.mc, c => { if (!c) return; mrow.dataset.mc = c; b.style.setProperty('--c', c); mrow.querySelector('input[type=range]').dispatchEvent(new Event('input', {bubbles:true})); saveMatEdits(); }); }
    if (t.id === 'ovc') return colPick(t, ovCol, c => { if (!c) return; ovCol = c; store.set('ovCol', c); t.style.setProperty('--c', c); });
    if (!lkDraft) return;
    const rr2 = t.closest('.lkrow,.lkrb'), ri = rr2 ? +rr2.dataset.r : -1;
    if (rr2 && t.closest('[data-ropen]')) { readDraft(); lkOpen = lkOpen === ri ? -1 : ri; return renderLooks(); }
    if (rr2 && t.closest('[data-rcol]')) { const b = t.closest('[data-rcol]'); return colPick(b, lkDraft.rules[ri].color, c => { if (!c || !lkDraft?.rules[ri]) return; readDraft(); lkDraft.rules[ri].color = c; scheduleLooks(); renderLooks(); }); }
    if (t.id === 'lkradd' || t.id === 'lksadd') { readDraft(); lkDraft.rules.push(normRule(t.id === 'lksadd' ? {type:'set', color:MK_PAL[lkDraft.rules.length % MK_PAL.length]} : {color:MK_PAL[lkDraft.rules.length % MK_PAL.length]})); lkOpen = lkDraft.rules.length - 1; scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkfadd') return lkFromSearch();
    if (rr2 && t.closest('[data-rset]')) { readDraft(); const r = lkDraft.rules[ri], cs = (r?.conds || []).filter(c => c.f); if (!cs.length) return toast('Add a condition first'); if (!ensureDb()) return;
      const name = ruleLabel({...r, conds:cs}).slice(0, 80), now = nowISO();
      try { await db.doc('sets/' + uid('s-')).set({name, project:projOf(), kind:'search', match:r.join === 'or' ? 'any' : 'all', scope:'view', conds:cs, createdAt:now, updatedAt:now}); toast('Set “' + name + '” saved'); } catch (err) { toast('Could not save: ' + err.message); } return; }
    if (t.closest('[data-dcb]')) { readDraft(); lkDraft.colorBy = ''; scheduleLooks(); return renderLooks(); }
    if (rr2 && t.closest('[data-rsel]')) { const ks = ruleCounts[ri] || []; if (ks.length) { setSel(ks, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel(); } return; }
    if (rr2 && t.closest('[data-rrm]')) { readDraft(); lkDraft.rules.splice(ri, 1); lkOpen = -1; scheduleLooks(); return renderLooks(); }
    if (rr2 && t.closest('[data-cadd]')) { readDraft(); lkDraft.rules[ri].conds.push({f:'', op:'=', v:''}); return renderLooks(); }
    if (rr2 && t.closest('[data-crm]')) { readDraft(); const r = lkDraft.rules[ri]; r.conds.splice(+t.closest('[data-c]').dataset.c, 1); if (!r.conds.length) r.conds.push({f:'', op:'=', v:''}); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkcancel') { const was = lkDraft; lkDraft = null; if (!was.saved) lookSel = store.get('look.' + projOf(), ''); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lksave') {
      readDraft(); if (!ensureDb()) return; const d = lkDraft;
      if (!d.name.trim()) { $('p-look').querySelector('[data-d=name]')?.focus(); return toast('Name the profile first'); }
      const data = {kind:'profile', name:d.name.trim(), project:d.project, auto:!!d.auto, colorBy:(d.colorBy || '').trim(), rest:d.rest || 'keep', rules:d.rules.map(normRule).filter(r => r.type === 'set' ? r.set : r.conds.some(c => c.f)).map(r => r.type === 'set' ? {type:'set', set:r.set, on:r.on, color:r.color, opacity:+r.opacity} : {type:'cond', join:r.join, conds:r.conds.filter(c => c.f), on:r.on, color:r.color, opacity:+r.opacity}), updatedAt:nowISO()};
      try { await db.doc('looks/' + d.id).set({...data, createdAt:d.createdAt || nowISO()}); lkDraft = null; setLook(d.id); toast('Profile saved'); } catch (err) { toast('Could not save: ' + err.message); }
    }
    if (t.id === 'lkdel') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } try { await db.doc('looks/' + lkDraft.id).delete(); lkDraft = null; setLook(''); toast('Profile deleted'); } catch (err) { toast(err.message); } }
  });
  let dragR = -1;
  $('p-look').addEventListener('dragstart', e => { const g = e.target.closest?.('.lkgrip'); if (!g) return; e.stopPropagation(); dragR = +g.closest('.lkrow').dataset.r; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'lkrule'); });
  $('p-look').addEventListener('dragover', e => { const r = dragR >= 0 && e.target.closest?.('.lkrow'); if (!r) return; e.preventDefault(); e.stopPropagation(); $('p-look').querySelectorAll('.lkrow.drop').forEach(x => x !== r && x.classList.remove('drop')); r.classList.add('drop'); });
  $('p-look').addEventListener('drop', e => { const r = dragR >= 0 && e.target.closest?.('.lkrow'); if (!r || !lkDraft) return; e.preventDefault(); e.stopPropagation(); readDraft(); const to = +r.dataset.r, [m] = lkDraft.rules.splice(dragR, 1); lkDraft.rules.splice(to, 0, m); dragR = -1; lkOpen = -1; scheduleLooks(); renderLooks(); });
  $('p-look').addEventListener('dragend', () => { dragR = -1; $('p-look').querySelectorAll('.lkrow.drop').forEach(x => x.classList.remove('drop')); });
}

function readDraft() {
  const p = $('p-look'), d = lkDraft; if (!d) return;
  p.querySelectorAll('[data-d]').forEach(el => { d[el.dataset.d] = el.type === 'checkbox' ? el.checked : el.value; });
  p.querySelectorAll('.lkrow,.lkrb').forEach(row => { const r = d.rules[+row.dataset.r]; if (!r) return;
    row.querySelectorAll('[data-rk]').forEach(el => { const k = el.dataset.rk; if (k === 'on') r.on = el.checked; else if (k === 'tr') r.opacity = 1 - el.value/100; else r[k] = el.value; });
    if (r.type === 'cond' && !r.conds) Object.assign(r, normRule({...r, type:'cond'})); if (r.type === 'set' && r.set == null) r.set = '';
    row.querySelectorAll('.lkcond').forEach(cr => { const c = r.conds?.[+cr.dataset.c]; if (c) cr.querySelectorAll('[data-ck]').forEach(el => { c[el.dataset.ck] = el.value; }); }); });
  lookSel = d.id; scheduleLooks();
}

let matSaveT = 0;

function saveMatEdits() {
  clearTimeout(matSaveT); matSaveT = setTimeout(async () => {
    if (!matLocal || !ensureDb()) return;
    const {project, by} = matLocal;
    try { await db.doc('looks/' + matDocId(project)).set({kind:'materials', project, by, updatedAt:nowISO()}); } catch (err) { toast('Could not save colours: ' + err.message); }
  }, 400);
}

function onLooksLoaded() {
  if (!lookChosen && views.length) { const a = profiles().find(p => p.auto && p.project === projOf()); if (a && lookSel !== a.id) { lookSel = a.id; } }
  scheduleLooks(); if (!$('p-look').hidden) renderLooks(true);
}

function currentProfile() {
  if (lkDraft && lkDraft.id === lookSel) return lkDraft;
  if (lookSel?.startsWith('p:by:')) return byProfile(lookSel);
  return PRESETS.find(p => p.id === lookSel) || profiles().find(p => p.id === lookSel) || null;
}

function profileOptions() {
  const by = {}; for (const p of profiles()) (by[p.project || UNSORTED] ||= []).push(p);
  if (lkDraft && !lkDraft.saved) (by[lkDraft.project] ||= []).push(lkDraft);
  const quick = lookSel?.startsWith('p:by:') ? '<option value="' + esc(lookSel) + '" selected>' + esc(byProfile(lookSel).name) + '</option>' : '';
  return '<option value="">None (file colours)</option>' + quick + '<optgroup label="Smart presets">' + PRESETS.filter(p => p.id !== 'p:mysets' || p.rules.length || lookSel === p.id).map(p => '<option value="' + p.id + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</optgroup>' +
    Object.keys(by).sort().map(pr => '<optgroup label="' + esc(pr) + '">' + by[pr].map(p => '<option value="' + esc(p.id) + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name || 'Untitled') + (p.auto ? ' · auto' : '') + '</option>').join('') + '</optgroup>').join('');
}

/* ---------- Colours panel: profile first, then the quick colour-by, the selected-items colours and the base colours ---------- */
function renderLooks(keepFocus) {
  mySetsApply();
  const p = $('p-look'); if (!p || p.hidden) return;
  if (!views.length) { p.innerHTML = '<p class="mute">Open a model to colour it by profile or edit its material colours.</p>'; return; }
  const unindexed = views.filter(L => L.role === 'view' && !L.idx);
  if (keepFocus && p.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const lg = $('lklegend'); if (lg) lg.innerHTML = legendHtml(); }
  else if (unindexed.length) { p.innerHTML = '<p class="mute">Reading materials and properties…</p>'; setTimeout(() => { unindexed.forEach(buildIndex); renderLooks(); }, 20); }
  else {
    const cur = currentProfile(), custom = cur && !cur.id.startsWith('p:');
    let h = '<h3 title="A list of rules: items matching conditions, or a saved set, each with a colour and transparency. Only this viewer changes.">Appearance profile</h3><div class="row lktop"><select id="lksel" style="flex:1 1 180px">' + profileOptions() + '</select>' + (custom ? '<button id="lkedit">Edit</button>' : cur && !lkDraft ? '<button id="lkcopy" title="Start a new profile from this one">Copy</button>' : '') + '<button id="lknew">＋ New</button>' + (lookSel ? '<button id="lkreset" title="Back to the file colours">Reset</button>' : '') + (cur && !lkDraft ? '<button class="ic mkb" id="lkexp" title="Export this profile as a JSON file">⤓</button>' : '') + '<button class="ic mkb" id="lkimp" title="Import a profile from a JSON file (into this project)">⤒</button>' + '</div>' +
      '<span class="lknote"></span><div id="lklegend">' + legendHtml() + '</div>';
    if (lkDraft) h += draftHtml();
    h += materialHtml();
    p.innerHTML = h;
  }
  /* quick colour by a property */
  if (!$('lkby')) {
    const flds = [...ATTRS.filter(a => a !== 'GlobalId'), ...fieldList().filter(f => !ATTRS.includes(f))], cur = lookSel?.startsWith('p:by:') ? decodeURIComponent(lookSel.slice(5)) : '';
    const d = document.createElement('div'); d.className = 'lkby';
    d.innerHTML = '<h3 title="Each value gets its own colour; click a legend row to select those items">Quick colour</h3><div class="row">' + fieldSel('id="lkby" aria-label="Property to colour by"', cur, true) + '<button id="lkbygo">Colour</button></div>';
    p.insertBefore(d, p.firstChild);
  }
  /* colour or hide the selected items */
  if (!$('lkov')) {
    const n = ovCount(), d = document.createElement('div'); d.id = 'lkov'; d.className = 'lkov';
    d.innerHTML = '<h3 title="Paints over the profile and base colours. Saved with the project; also on the right-click menu">Selected items</h3><div class="row"><button class="lksw" id="ovc" style="--c:' + esc(ovCol) + '" title="Colour" aria-label="Override colour"></button><button id="ovcgo"' + (sel.size ? '' : ' disabled') + '>Colour ' + (sel.size || '') + ' selected</button></div>' +
      '<div class="row"><label class="chk" style="flex:1 1 150px;margin:0">Transparency <input type="range" id="ovt" min="0" max="90" step="5" value="' + ovTr + '" style="flex:1"> <span id="ovtv">' + ovTr + '%</span></label><button id="ovtgo"' + (sel.size ? '' : ' disabled') + '>Apply</button></div>' +
      '<div class="row"><button id="ovclr"' + (sel.size ? '' : ' disabled') + '>Clear selected</button><button id="ovall"' + (n ? '' : ' disabled') + '>Clear all (' + n + ')</button><button id="ovsel"' + (n ? '' : ' disabled') + '>Select overridden</button></div>' +
      '';
    const by = p.querySelector('.lkby'); if (by) by.after(d); else p.prepend(d);
  }
  /* order: quick colour, legend, selected items, base colours */
  const by = p.querySelector('.lkby'), ov = $('lkov'), lg = $('lklegend'), mt = p.querySelector('.mtdet');
  if (lg) {
    const top = p.querySelector('.lked') || p.querySelector('.lknote');
    if (by && top && top.nextElementSibling !== by) top.after(by);
    if (by && by.nextElementSibling !== lg) by.after(lg);
    if (ov) { if (mt) { if (ov.nextElementSibling !== mt) mt.before(ov); } else if (p.lastElementChild !== ov) p.append(ov); }
  }
  const sum = p.querySelector('.mtdet > summary b'); if (sum) sum.textContent = 'Base colours';
}

