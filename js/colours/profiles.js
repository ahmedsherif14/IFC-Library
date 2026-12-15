'use strict';
/* colours/profiles.js: material colours and smart appearance profiles, legend */

let currentProfile = currentProfile_0;

let profileOptions = profileOptions_0;

let renderLooks = renderLooks_0;

/* ================= colours: material colour edits + smart appearance profiles =================
   looks/<id>: {kind:'materials', project, by:{'Material:<name>'|'Type:<name>'|'Class:<name>': {color:'#rrggbb', opacity}}, updatedAt}
               {kind:'profile', name, project, auto, colorBy, rest:'keep'|'grey'|'hide', rules:[{f, op, v, color, opacity}], createdAt, updatedAt}
   Only the viewer's colours change; the IFC files are never written. */
const SPECIAL = ['Comment status', 'Moved', 'Set'];

const PRESETS = [
  {id:'p:class', name:'Colour by class', colorBy:'Class'}, {id:'p:storey', name:'Colour by storey', colorBy:'Storey'},
  {id:'p:material', name:'Colour by material', colorBy:'Material'}, {id:'p:type', name:'Colour by type', colorBy:'Type'},
  {id:'p:cmt', name:'Comment status (open red, to review amber)', rest:'grey', rules:[{f:'Comment status', op:'=', v:'open', color:'#e11d48', opacity:1}, {f:'Comment status', op:'=', v:'review', color:'#f5a524', opacity:1}]},
  {id:'p:moved', name:'Items moved on screen', rest:'grey', rules:[{f:'Moved', op:'=', v:'yes', color:'#f97316', opacity:1}]},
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

function currentProfile_0() { if (lkDraft && lkDraft.id === lookSel) return lkDraft; return PRESETS.find(p => p.id === lookSel) || profiles().find(p => p.id === lookSel) || null; }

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

function computeLooks() {
  lookMap.clear(); lookHide.clear(); legend = null;
  const prof = currentProfile(), me = matEdits(), hasMe = me && Object.keys(me).length;
  const ovm = ovKeyMap();
  if (views.length && (prof || hasMe || ovm.size)) {
    const cst = lookUses('Comment status') ? commentStatusMap() : null;
    const smem = lookUses('Set') ? setMembership() : null;
    const getV = (e, k, f) => f === 'Comment status' ? (cst?.get(k) || 'none') : f === 'Moved' ? (moves.has(k) ? 'yes' : 'no') : f === 'Set' ? (smem?.first.get(k) || '') : fieldVal(e, f);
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
      pal = new Map(vals.map((v, i) => [v, PAL(i)]));
      legend = {field:prof.colorBy, rows:vals.map(v => ({v, c:pal.get(v), n:cnt.get(v), keys:keys.get(v)}))};
    }
    for (const [k, e, m] of items) {
      let r = null;
      if (hasMe) r = (e.Material && me['Material:' + e.Material]) || (e.Type && me['Type:' + e.Type]) || me['Class:' + m.userData.cls] || null;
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
  applyVis(); paint(); if (!$('p-look').hidden) { renderLooks(true); $('p-look').querySelectorAll('[data-rsel]').forEach(b => { const n = ruleCounts[+b.closest('[data-r]').dataset.r]?.length || 0; b.textContent = n; b.disabled = !n; }); }
}

function lookMat(k) {
  const r = lookMap.get(k); if (!r) return null; const id = r.c + '|' + r.o;
  let m = lookMatCache.get(id);
  if (!m) { m = mat({...(r.c ? {color:new THREE.Color(r.c)} : {vertexColors:true}), ...(r.o < 0.999 ? {transparent:true, opacity:r.o, depthWrite:false, ...SP} : {}), ...PO}); lookMatCache.set(id, m); }
  return m;
}

function fileColour(m) { const c = m.geometry.attributes.color; return c ? '#' + new THREE.Color().setRGB(c.getX(0), c.getY(0), c.getZ(0)).getHexString() : '#cccccc'; }

function profileOptions_0() {
  const by = {}; for (const p of profiles()) (by[p.project || UNSORTED] ||= []).push(p);
  if (lkDraft && !lkDraft.saved) (by[lkDraft.project] ||= []).push(lkDraft);
  return '<option value="">None (file colours)</option><optgroup label="Smart presets">' + PRESETS.filter(p => p.id !== 'p:mysets' || p.rules.length || lookSel === p.id).map(p => '<option value="' + p.id + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</optgroup>' +
    Object.keys(by).sort().map(pr => '<optgroup label="' + esc(pr) + '">' + by[pr].map(p => '<option value="' + esc(p.id) + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name || 'Untitled') + (p.auto ? ' · auto' : '') + '</option>').join('') + '</optgroup>').join('');
}

function renderLooks_0(keepFocus) {
  const p = $('p-look'); if (p.hidden) return;
  if (keepFocus && p.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const lg = $('lklegend'); if (lg) lg.innerHTML = legendHtml(); return; }
  if (!views.length) { p.innerHTML = '<p class="mute">Open a model to colour it by profile or edit its material colours.</p>'; return; }
  const unindexed = views.filter(L => L.role === 'view' && !L.idx);
  if (unindexed.length) { p.innerHTML = '<p class="mute">Reading materials and properties…</p>'; setTimeout(() => { unindexed.forEach(buildIndex); renderLooks(); }, 20); return; }
  const cur = currentProfile(), custom = cur && !cur.id.startsWith('p:');
  let h = '<h3>Appearance profile</h3><div class="row"><select id="lksel" style="flex:1 1 180px">' + profileOptions() + '</select>' + (custom ? '<button id="lkedit">Edit</button>' : cur && !lkDraft ? '<button id="lkcopy" title="Start a new profile from this one">Copy</button>' : '') + '<button id="lknew">＋ New</button>' + (lookSel ? '<button id="lkreset" title="Back to the file colours">Reset</button>' : '') + '</div>' +
    '<p class="mute lknote" style="margin:4px 0">A profile is a list of rules: items that match conditions, or a saved set, each with its own colour and transparency. Only this viewer changes; the IFC files are not.</p><div id="lklegend">' + legendHtml() + '</div>';
  if (lkDraft) h += draftHtml();
  h += materialHtml();
  p.innerHTML = h;
}

function legendHtml() {
  if (!legend) return '';
  const rows = legend.rows;
  return '<div class="mute" style="font-weight:600;margin:6px 0 2px">' + esc(legend.field) + ' · ' + rows.length + ' value' + (rows.length === 1 ? '' : 's') + ' (click to select)</div>' +
    rows.slice(0, 60).map((r, i) => '<button class="lgrow" data-lg="' + i + '"><i style="background:' + r.c + '"></i><span>' + esc(r.v) + '</span><span class="mute">' + r.n + '</span></button>').join('') + (rows.length > 60 ? '<p class="mute">…and ' + (rows.length - 60) + ' more</p>' : '');
}

const LK_OPS = ['=','≠','contains','not contains','starts with','>','<','≥','≤','exists','missing'];

function condHtml(c, i, j, join) {
  return '<div class="lkcond" data-c="' + j + '"><span class="lkj">' + (j ? (join === 'or' ? 'or' : 'and') : 'where') + '</span>' + fieldSel('data-ck="f" aria-label="Property"', c.f) +
    '<select data-ck="op" aria-label="Condition">' + LK_OPS.map(o => '<option' + (o === c.op ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>' +
    valCtl(c, i + '_' + j).replace(/data-rk="v"/g, 'data-ck="v"') + '<button class="ic" data-crm title="Remove this condition" aria-label="Remove condition">✕</button></div>';
}

function ruleHtml(r, i) {
  const sets = projSets(), n = ruleCounts[i]?.length || 0, tr = Math.round((1 - (r.opacity ?? 1)) * 100);
  const head = '<div class="lkrh"><span class="lkgrip" draggable="true" title="Drag to reorder (lower rows win)">⠿</span><input type="checkbox" data-rk="on"' + (r.on !== false ? ' checked' : '') + ' title="Rule on or off" aria-label="Rule on">' +
    '<select data-rk="type" aria-label="Rule type"><option value="cond"' + (r.type !== 'set' ? ' selected' : '') + '>Items where…</option><option value="set"' + (r.type === 'set' ? ' selected' : '') + '>Saved set</option></select>' +
    '<input type="color" data-rk="color" value="' + esc(r.color || '#ff2e7e') + '" title="Colour" aria-label="Colour">' +
    '<label class="lktr" title="Transparency (100% hides)"><input type="range" min="0" max="100" step="5" data-rk="tr" value="' + tr + '" aria-label="Transparency"><span>' + tr + '%</span></label>' +
    '<button class="lkn" data-rsel title="Items this rule matches: click to select them"' + (n ? '' : ' disabled') + '>' + n + '</button><button class="ic" data-rrm title="Remove this rule" aria-label="Remove rule">✕</button></div>';
  const body = r.type === 'set'
    ? (sets.length ? '<select data-rk="set" aria-label="Set"><option value="">— pick a saved set —</option>' + sets.map(x => '<option value="' + esc(x.name) + '"' + (x.name === r.set ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + (r.set && !sets.some(x => x.name === r.set) ? '<option selected>' + esc(r.set) + '</option>' : '') + '</select>'
      : '<span class="mute">No saved sets in this project yet. Make one in the Sets panel (from a search or a selection).</span>')
    : r.conds.map((c, j) => condHtml(c, i, j, r.join)).join('') + '<div class="lkcf"><button data-cadd>＋ Condition</button>' + (r.conds.length > 1 ? '<select data-rk="join" aria-label="How conditions combine"><option value="and"' + (r.join !== 'or' ? ' selected' : '') + '>Match all (AND)</option><option value="or"' + (r.join === 'or' ? ' selected' : '') + '>Match any (OR)</option></select>' : '') + '</div>';
  return '<div class="lkrule2' + (r.on === false ? ' off' : '') + '" data-r="' + i + '">' + head + '<div class="lkrb">' + body + '</div></div>';
}

function draftHtml() {
  const d = lkDraft;
  return '<div class="lked"><h3>' + (d.saved ? 'Edit profile' : 'New profile') + '</h3>' +
    '<input data-d="name" value="' + esc(d.name) + '" placeholder="Profile name, e.g. Fire ratings">' +
    '<label class="chk"><input type="checkbox" data-d="auto"' + (d.auto ? ' checked' : '') + '> Apply automatically when ' + esc(d.project) + ' models open</label>' +
    (d.colorBy ? '<div class="row mute"><span>Also colours every value of <b>' + esc(d.colorBy) + '</b> under the rules.</span><button data-dcb>Remove</button><input type="hidden" data-d="colorBy" value="' + esc(d.colorBy) + '"></div>' : '') +
    '<div class="mute">Rules apply top to bottom; a lower row wins where rules overlap. Drag ⠿ to reorder.</div>' +
    (d.rules.length ? d.rules.map(ruleHtml).join('') : '<p class="mute">No rules yet. Add items by their properties, or a saved set.</p>') +
    '<div class="row"><button id="lkradd">＋ Rule by properties</button><button id="lksadd">＋ Set colour</button></div>' +
    '<label class="mute" style="display:flex;gap:6px;align-items:center">Everything else <select data-d="rest" style="width:auto"><option value="keep"' + (d.rest === 'keep' ? ' selected' : '') + '>as is</option><option value="grey"' + (d.rest === 'grey' ? ' selected' : '') + '>faded grey</option><option value="hide"' + (d.rest === 'hide' ? ' selected' : '') + '>hidden</option></select></label>' +
    '<div class="row"><button id="lksave" class="on">Save profile</button>' + (d.saved ? '<button id="lkdel" class="danger">Delete</button>' : '') + '<button id="lkcancel">Cancel</button></div>' +
    '<span class="mute">Conditions work like Search. Comment status (open, review, closed, none) and Moved (yes, no) are conditions too.</span></div>';
}

function materialHtml() {
  const by = matBy, me = matEdits() || {}, groups = new Map();
  for (const L of views) if (L.role === 'view') for (const [id, m] of L.meshes) {
    const e = L.idx?.get(id); const v = by === 'Class' ? m.userData.cls : e?.[by]; if (!v) continue;
    const g = groups.get(v) || groups.set(v, {n:0, m}).get(v); g.n++;
  }
  const rows = [...groups].sort((a, b) => b[1].n - a[1].n).slice(0, 200);
  return '<details class="mtdet"' + (store.get('mtOpen', false) ? ' open' : '') + '><summary><b>Base colours by material, type or class</b></summary><p class="mute" style="margin:4px 0">Changes the starting colour of everything with that material (or type, or class). Each row: its colour swatch, its name, how many items, and a bar for opacity (drag left to make them see-through). Profiles and per-item overrides above paint on top of these.</p><div class="row"><label class="chk"><input type="checkbox" id="mton"' + (matOn ? ' checked' : '') + '> Use edited colours</label><div class="seg2">' + ['Material','Type','Class'].map(b => '<button data-mby="' + b + '"' + (b === by ? ' class="on"' : '') + '>' + (b === 'Class' ? 'Classes' : b + 's') + '</button>').join('') + '</div></div>' +
    (rows.length ? rows.map(([v, g]) => { const ed = me[by + ':' + v]; return '<div class="mtrow' + (ed ? ' ed' : '') + '" data-mk="' + esc(by + ':' + v) + '"><input type="color" value="' + esc(ed?.color || fileColour(g.m)) + '" aria-label="Colour of ' + esc(v) + '"><span title="' + esc(v) + '">' + esc(v) + '</span><span class="mute">' + g.n + '</span><input type="range" min="0" max="100" value="' + Math.round((ed?.opacity ?? 1)*100) + '" title="Opacity: drag left to make them see-through (0 hides)" aria-label="Opacity"><button class="ic" data-mtrm title="Back to the file colour"' + (ed ? '' : ' disabled') + '>↺</button></div>'; }).join('')
      : '<p class="mute">' + (by === 'Material' ? 'No IFC materials in these models — try Types or Classes.' : 'Nothing to list.') + '</p>') +
    '<p class="mute" style="margin:4px 0">Saved for the ' + esc(projOf()) + ' project in the library, for everyone who opens it. Profiles above draw on top of these colours.</p></details>';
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
    if (t.id === 'mton') { matOn = t.checked; store.set('matOn', matOn); return scheduleLooks(); }
    if (row) return saveMatEdits();
    if (lkDraft && (t.dataset.d || t.closest('.lkrule2'))) { readDraft(); if (t.dataset.ck === 'op' || t.dataset.ck === 'f' || ['type', 'join', 'on'].includes(t.dataset.rk)) renderLooks(); }
  });
  $('p-look').addEventListener('input', e => {
    const t = e.target, row = t.closest('.mtrow');
    if (row) { if (!matOn) { matOn = true; store.set('matOn', true); const cb = $('mton'); if (cb) cb.checked = true; } const me = {...(matEdits() || {})}, [c, r] = [row.querySelector('input[type=color]').value, +row.querySelector('input[type=range]').value/100]; me[row.dataset.mk] = {color:c, opacity:r}; matLocal = {project:projOf(), by:me}; row.classList.add('ed'); return scheduleLooks(); }
    if (lkDraft && (t.dataset.rk === 'color' || t.dataset.rk === 'tr' || t.dataset.d === 'name')) { if (t.dataset.rk === 'tr') t.nextElementSibling.textContent = t.value + '%'; readDraft(); }
  });
  $('p-look').addEventListener('click', async e => {
    const t = e.target, lg = t.closest('[data-lg]'), mrow = t.closest('.mtrow'), rr = t.closest('.lkrule');
    if (lg && legend) { const r = legend.rows[+lg.dataset.lg]; if (r) { setSel(r.keys, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel(); } return; }
    if (t.dataset.mby) { matBy = t.dataset.mby; store.set('matBy', matBy); return renderLooks(); }
    if (mrow && t.closest('[data-mtrm]')) { const me = {...(matEdits() || {})}; delete me[mrow.dataset.mk]; matLocal = {project:projOf(), by:me}; saveMatEdits(); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lknew') { lkDraft = {id:uid('lk-'), name:'', project:projOf(), auto:false, colorBy:'', rest:'keep', rules:[normRule({color:PAL(0)})], saved:false}; lookSel = lkDraft.id; scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkedit') { const c = currentProfile(); if (c) { lkDraft = JSON.parse(JSON.stringify({rest:'keep', ...c, rules:(c.rules || []).map(normRule), saved:true})); } return renderLooks(); }
    if (t.id === 'lkcopy') { const c = currentProfile(); if (!c) return; const sets = c.colorBy === 'Set', rules = sets ? projSets().map((x, i) => normRule({type:'set', set:x.name, color:PAL(i)})) : (c.rules || []).map(normRule);
      lkDraft = {id:uid('lk-'), name:(c.name || 'Profile') + ' (copy)', project:projOf(), auto:false, colorBy:sets ? '' : (c.colorBy || ''), rest:c.rest || 'keep', rules:JSON.parse(JSON.stringify(rules)), saved:false}; lookSel = lkDraft.id; scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkreset') return setLook('');
    if (!lkDraft) return;
    const rr2 = t.closest('.lkrule2'), ri = rr2 ? +rr2.dataset.r : -1;
    if (t.id === 'lkradd' || t.id === 'lksadd') { readDraft(); lkDraft.rules.push(normRule(t.id === 'lksadd' ? {type:'set', color:PAL(lkDraft.rules.length)} : {color:PAL(lkDraft.rules.length)})); scheduleLooks(); return renderLooks(); }
    if (t.closest('[data-dcb]')) { readDraft(); lkDraft.colorBy = ''; scheduleLooks(); return renderLooks(); }
    if (rr2 && t.closest('[data-rsel]')) { const ks = ruleCounts[ri] || []; if (ks.length) { setSel(ks, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel(); } return; }
    if (rr2 && t.closest('[data-rrm]')) { readDraft(); lkDraft.rules.splice(ri, 1); scheduleLooks(); return renderLooks(); }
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
  $('p-look').addEventListener('dragstart', e => { const g = e.target.closest?.('.lkgrip'); if (!g) return; e.stopPropagation(); dragR = +g.closest('.lkrule2').dataset.r; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'lkrule'); });
  $('p-look').addEventListener('dragover', e => { const r = dragR >= 0 && e.target.closest?.('.lkrule2'); if (!r) return; e.preventDefault(); e.stopPropagation(); $('p-look').querySelectorAll('.lkrule2.drop').forEach(x => x !== r && x.classList.remove('drop')); r.classList.add('drop'); });
  $('p-look').addEventListener('drop', e => { const r = dragR >= 0 && e.target.closest?.('.lkrule2'); if (!r || !lkDraft) return; e.preventDefault(); e.stopPropagation(); readDraft(); const to = +r.dataset.r, [m] = lkDraft.rules.splice(dragR, 1); lkDraft.rules.splice(to, 0, m); dragR = -1; scheduleLooks(); renderLooks(); });
  $('p-look').addEventListener('dragend', () => { dragR = -1; $('p-look').querySelectorAll('.lkrule2.drop').forEach(x => x.classList.remove('drop')); });
}

function readDraft() {
  const p = $('p-look'), d = lkDraft; if (!d) return;
  p.querySelectorAll('[data-d]').forEach(el => { d[el.dataset.d] = el.type === 'checkbox' ? el.checked : el.value; });
  p.querySelectorAll('.lkrule2').forEach(row => { const r = d.rules[+row.dataset.r]; if (!r) return;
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

function currentProfile_1() { const _cur = currentProfile_0;
  return (lookSel?.startsWith('p:by:') && !(lkDraft && lkDraft.id === lookSel)) ? byProfile(lookSel) : _cur();
}

function profileOptions_1() { const _opts = profileOptions_0; const h = _opts(); return lookSel?.startsWith('p:by:') ? h.replace('<optgroup label="Smart presets">', '<option value="' + esc(lookSel) + '" selected>' + esc(byProfile(lookSel).name) + '</option><optgroup label="Smart presets">') : h; }

function renderLooks_1(keep) { const _looks = renderLooks_0;
    _looks(keep); const p = $('p-look'); if (p.hidden || !views.length || $('lkby')) return;
    const flds = [...ATTRS.filter(a => a !== 'GlobalId'), ...fieldList().filter(f => !ATTRS.includes(f))], cur = lookSel?.startsWith('p:by:') ? decodeURIComponent(lookSel.slice(5)) : '';
    const d = document.createElement('div'); d.className = 'lkby';
    d.innerHTML = '<h3>Quick colour by property</h3><div class="row">' + fieldSel('id="lkby" aria-label="Property to colour by"', cur, true) + '<button id="lkbygo">Colour</button></div><p class="mute">Each value gets its own colour, with a legend below. Click a legend row to select those items.</p>';
    p.insertBefore(d, p.firstChild);
  }

function wire_colours_profiles_2() {
  currentProfile = currentProfile_1;
  profileOptions = profileOptions_1;
  renderLooks = renderLooks_1;
}

function renderLooks_2(keep) { const f = renderLooks_1;
  f(keep); const p = $('p-look'); if (p.hidden || !views.length || $('lkov')) return;
  const n = ovCount(), d = document.createElement('div'); d.id = 'lkov'; d.className = 'lkov';
  d.innerHTML = '<h3>Selected items: colour and transparency</h3><div class="row"><input type="color" id="ovc" value="' + esc(ovCol) + '" aria-label="Override colour"><button id="ovcgo"' + (sel.size ? '' : ' disabled') + '>Colour ' + (sel.size || '') + ' selected</button></div>' +
    '<div class="row"><label class="chk" style="flex:1 1 150px;margin:0">Transparency <input type="range" id="ovt" min="0" max="90" step="5" value="' + ovTr + '" style="flex:1"> <span id="ovtv">' + ovTr + '%</span></label><button id="ovtgo"' + (sel.size ? '' : ' disabled') + '>Apply</button></div>' +
    '<div class="row"><button id="ovclr"' + (sel.size ? '' : ' disabled') + '>Clear selected</button><button id="ovall"' + (n ? '' : ' disabled') + '>Clear all (' + n + ')</button><button id="ovsel"' + (n ? '' : ' disabled') + '>Select overridden</button></div>' +
    '<p class="mute" style="margin:2px 0 6px">Paints over the profile and base colours. Saved with the project; the IFC files are not changed. Also on the right-click menu in the 3D view.</p>';
  const by = p.querySelector('.lkby'); if (by) by.after(d); else p.prepend(d);
}

function wire_colours_profiles_3() {
  renderLooks = renderLooks_2;
}

/* ---------- Colours panel: profile first, then the quick colour-by, the selected-items colours and the base colours ---------- */
function renderLooks_3(keep) { const f = renderLooks_2;
  f(keep); const p = $('p-look'); if (p.hidden || !views.length) return;
  const by = p.querySelector('.lkby'), ov = $('lkov'), lg = $('lklegend'), mt = p.querySelector('.mtdet'); if (!lg) return;
  const top = p.querySelector('.lked') || p.querySelector('.lknote');
  if (by && top && top.nextElementSibling !== by) top.after(by);
  if (by && by.nextElementSibling !== lg) by.after(lg);
  if (ov) { if (mt) { if (ov.nextElementSibling !== mt) mt.before(ov); } else if (p.lastElementChild !== ov) p.append(ov); }
}

function wire_colours_profiles_4() {
  renderLooks = renderLooks_3;
}

function renderLooks_4(...a) { const f = renderLooks_3;
  mySetsApply(); const r = f(...a); const p = $('p-look'); if (!p || p.hidden || !views.length) return r;
  const sum = p.querySelector('.mtdet > summary b'); if (sum) sum.textContent = 'Base colours (saved for this project until you reset them)';
  return r;
}

function wire_colours_profiles_5() {
  renderLooks = renderLooks_4;
}
