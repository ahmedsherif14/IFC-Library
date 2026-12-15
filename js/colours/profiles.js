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
  {id:'p:sets', name:'Colour by sets', colorBy:'Set', rest:'grey'}];

const projOf = () => active?.doc.project || UNSORTED;

const matDocId = p => 'mat-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);

const profiles = () => lookDocs.filter(d => d.kind === 'profile');

function currentProfile_0() { if (lkDraft && lkDraft.id === lookSel) return lkDraft; return PRESETS.find(p => p.id === lookSel) || profiles().find(p => p.id === lookSel) || null; }

function matEdits() { if (!matOn) return null; const p = projOf(); return matLocal?.project === p ? matLocal.by : (lookDocs.find(d => d.id === matDocId(p))?.by || null); }

const lookUses = f => { const p = currentProfile(); return !!p && (p.colorBy === f || (p.rules || []).some(r => r.f === f)); };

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
    const ok = (e, k, r) => { if (!r.f || !(r.op === 'exists' || r.op === 'missing' || String(r.v ?? '') !== '')) return false; if (r.f === 'Set') { const inS = n => !!smem?.by.get(String(n).toLowerCase())?.has(k), any = !!smem?.first.get(k); return r.op === 'exists' ? any : r.op === 'missing' ? !any : r.op === '≠' || r.op === 'not contains' ? !inS(r.v) : r.op === 'contains' ? [...(smem?.by || [])].some(([n, s]) => n.includes(String(r.v).toLowerCase()) && s.has(k)) : inS(r.v); } return SPECIAL.includes(r.f) ? test({props:{[r.f]:getV(e, k, r.f)}}, r) : test(e, r); };
    const items = [];
    for (const L of views) if (L.role === 'view') { const idx = buildIndex(L); for (const [id, m] of L.meshes) items.push([m.userData.key, idx.get(id) || {props:{}}, m]); }
    let pal = null; const ruleHits = new Map(), rules = (prof?.rules || []).filter(ru => ru.on !== false);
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
        let rw = -1; rules.forEach((ru, ri) => { if (ok(e, k, ru)) { r = {c:ru.color || '#ff2e7e', o:ru.opacity ?? 1}; hit = true; rw = ri; } });
        if (rw >= 0) (ruleHits.get(rw) || ruleHits.set(rw, []).get(rw)).push(k);
        if (!hit && prof.rest === 'grey') r = {c:'#b4bec3', o:0.25}; else if (!hit && prof.rest === 'hide') r = {o:0};
      }
      const ov = ovm.get(k); if (ov) r = {c:ov.c || r?.c || null, o:ov.o ?? r?.o ?? 1};
      if (r) { if (r.o <= 0.001) lookHide.add(k); else lookMap.set(k, r); }
    }
    if (ruleHits.size) { const rr = [...ruleHits].sort((a, b) => a[0] - b[0]).map(([ri, ks]) => ({v:ruleText(rules[ri]), c:rules[ri].color || '#ff2e7e', n:ks.length, keys:ks}));
      legend = legend ? {field:legend.field + ' + rules', rows:[...rr, ...legend.rows]} : {field:'Rules', rows:rr}; }
  }
  applyVis(); paint(); if (!$('p-look').hidden) renderLooks(true);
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
  return '<option value="">None (file colours)</option><optgroup label="Smart presets">' + PRESETS.map(p => '<option value="' + p.id + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</optgroup>' +
    Object.keys(by).sort().map(pr => '<optgroup label="' + esc(pr) + '">' + by[pr].map(p => '<option value="' + esc(p.id) + '"' + (p.id === lookSel ? ' selected' : '') + '>' + esc(p.name || 'Untitled') + (p.auto ? ' · auto' : '') + '</option>').join('') + '</optgroup>').join('');
}

function renderLooks_0(keepFocus) {
  const p = $('p-look'); if (p.hidden) return;
  if (keepFocus && p.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const lg = $('lklegend'); if (lg) lg.innerHTML = legendHtml(); return; }
  if (!views.length) { p.innerHTML = '<p class="mute">Open a model to colour it by profile or edit its material colours.</p>'; return; }
  const unindexed = views.filter(L => L.role === 'view' && !L.idx);
  if (unindexed.length) { p.innerHTML = '<p class="mute">Reading materials and properties…</p>'; setTimeout(() => { unindexed.forEach(buildIndex); renderLooks(); }, 20); return; }
  const cur = currentProfile(), custom = cur && !cur.id.startsWith('p:');
  let h = '<h3>Appearance profile</h3><div class="row"><select id="lksel" style="flex:1 1 180px">' + profileOptions() + '</select>' + (custom ? '<button id="lkedit">Edit</button>' : '') + '<button id="lknew">＋ New</button></div>' +
    '<p class="mute" style="margin:4px 0">Profiles only recolour this viewer; the IFC files are not changed. A profile marked auto opens with its project\'s models.</p><div id="lklegend">' + legendHtml() + '</div>';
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

function draftHtml() {
  const d = lkDraft, fields = [...fieldList(), ...SPECIAL], ops = ['=','≠','contains','not contains','starts with','>','<','≥','≤','exists','missing'];
  return '<div class="lked"><h3>' + (d.saved ? 'Edit profile' : 'New profile') + '</h3><datalist id="lksetn">' + projSets().map(s => '<option value="' + esc(s.name) + '">').join('') + '</datalist><datalist id="lkf">' + fields.map(f => '<option value="' + esc(f) + '">').join('') + '</datalist>' +
    '<input data-d="name" value="' + esc(d.name) + '" placeholder="Profile name, e.g. Fire ratings">' +
    '<label class="chk"><input type="checkbox" data-d="auto"' + (d.auto ? ' checked' : '') + '> Apply automatically when ' + esc(d.project) + ' models open</label>' +
    '<label>Colour every value of ' + fieldSel('data-d="colorBy"', d.colorBy || '', true) + '</label>' +
    '<div class="mute" style="margin-top:4px">Rules (later rules win; opacity 0 hides):</div>' +
    d.rules.map((r, i) => '<div class="lkrule" data-r="' + i + '">' + fieldSel('data-rk="f"', r.f) + '<select data-rk="op">' + ops.map(o => '<option' + (o === r.op ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>' + valCtl(r, i) + '<input type="color" data-rk="color" value="' + esc(r.color || '#ff2e7e') + '" aria-label="Colour"><input type="range" min="0" max="100" data-rk="opacity" value="' + Math.round((r.opacity ?? 1)*100) + '" title="Opacity" aria-label="Opacity"><button class="ic" data-rrm aria-label="Remove rule">✕</button></div>').join('') +
    '<div class="row"><button id="lkradd">＋ Rule</button><label class="mute" style="display:flex;gap:6px;align-items:center">Everything else <select data-d="rest" style="width:auto"><option value="keep"' + (d.rest === 'keep' ? ' selected' : '') + '>as is</option><option value="grey"' + (d.rest === 'grey' ? ' selected' : '') + '>faded grey</option><option value="hide"' + (d.rest === 'hide' ? ' selected' : '') + '>hidden</option></select></label></div>' +
    '<div class="row"><button id="lksave" class="on">Save profile</button>' + (d.saved ? '<button id="lkdel" class="danger">Delete</button>' : '') + '<button id="lkcancel">Cancel</button></div><span class="mute">Pick Set to colour by your saved sets. Comment status (open, review, closed, none) and Moved (yes, no) also work.</span></div>';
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
    if (lkDraft && (t.dataset.d || rr)) { readDraft(); if (t.dataset.rk === 'op' || t.dataset.rk === 'f' || t.dataset.d === 'colorBy') renderLooks(); }
  });
  $('p-look').addEventListener('input', e => {
    const t = e.target, row = t.closest('.mtrow');
    if (row) { if (!matOn) { matOn = true; store.set('matOn', true); const cb = $('mton'); if (cb) cb.checked = true; } const me = {...(matEdits() || {})}, [c, r] = [row.querySelector('input[type=color]').value, +row.querySelector('input[type=range]').value/100]; me[row.dataset.mk] = {color:c, opacity:r}; matLocal = {project:projOf(), by:me}; row.classList.add('ed'); return scheduleLooks(); }
    if (lkDraft && (t.dataset.rk === 'color' || t.dataset.rk === 'opacity' || t.dataset.d === 'name')) readDraft();
  });
  $('p-look').addEventListener('click', async e => {
    const t = e.target, lg = t.closest('[data-lg]'), mrow = t.closest('.mtrow'), rr = t.closest('.lkrule');
    if (lg && legend) { const r = legend.rows[+lg.dataset.lg]; if (r) { setSel(r.keys, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel(); } return; }
    if (t.dataset.mby) { matBy = t.dataset.mby; store.set('matBy', matBy); return renderLooks(); }
    if (mrow && t.closest('[data-mtrm]')) { const me = {...(matEdits() || {})}; delete me[mrow.dataset.mk]; matLocal = {project:projOf(), by:me}; saveMatEdits(); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lknew') { lkDraft = {id:uid('lk-'), name:'', project:projOf(), auto:false, colorBy:'', rest:'keep', rules:[{f:'', op:'=', v:'', color:'#ff2e7e', opacity:1}], saved:false}; lookSel = lkDraft.id; return renderLooks(); }
    if (t.id === 'lkedit') { const c = currentProfile(); if (c) { lkDraft = JSON.parse(JSON.stringify({rest:'keep', rules:[], ...c, saved:true})); } return renderLooks(); }
    if (!lkDraft) return;
    if (t.id === 'lkradd') { readDraft(); lkDraft.rules.push({f:'', op:'=', v:'', color:PAL(lkDraft.rules.length), opacity:1}); return renderLooks(); }
    if (rr && t.closest('[data-rrm]')) { readDraft(); lkDraft.rules.splice(+rr.dataset.r, 1); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lkcancel') { const was = lkDraft; lkDraft = null; if (!was.saved) lookSel = store.get('look.' + projOf(), ''); scheduleLooks(); return renderLooks(); }
    if (t.id === 'lksave') {
      readDraft(); if (!ensureDb()) return; const d = lkDraft;
      if (!d.name.trim()) { $('p-look').querySelector('[data-d=name]')?.focus(); return toast('Name the profile first'); }
      const data = {kind:'profile', name:d.name.trim(), project:d.project, auto:!!d.auto, colorBy:(d.colorBy || '').trim(), rest:d.rest || 'keep', rules:d.rules.filter(r => r.f).map(r => ({f:r.f, op:r.op, v:r.v ?? '', color:r.color, opacity:+r.opacity})), updatedAt:nowISO()};
      try { await db.doc('looks/' + d.id).set({...data, createdAt:d.createdAt || nowISO()}); lkDraft = null; setLook(d.id); toast('Profile saved'); } catch (err) { toast('Could not save: ' + err.message); }
    }
    if (t.id === 'lkdel') { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } try { await db.doc('looks/' + lkDraft.id).delete(); lkDraft = null; setLook(''); toast('Profile deleted'); } catch (err) { toast(err.message); } }
  });
}

function readDraft() {
  const p = $('p-look'), d = lkDraft; if (!d) return;
  p.querySelectorAll('[data-d]').forEach(el => { d[el.dataset.d] = el.type === 'checkbox' ? el.checked : el.value; });
  p.querySelectorAll('.lkrule').forEach(row => { const r = d.rules[+row.dataset.r]; if (!r) return; row.querySelectorAll('[data-rk]').forEach(el => { r[el.dataset.rk] = el.dataset.rk === 'opacity' ? +el.value/100 : el.value; }); });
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
    d.innerHTML = '<h3>Colour by any property</h3><div class="row">' + fieldSel('id="lkby" aria-label="Property to colour by"', cur, true) + '<button id="lkbygo">Colour</button></div><p class="mute">Each value gets its own colour, with a legend below. Click a legend row to select those items.</p>';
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
  if (by && by.nextElementSibling !== lg) lg.before(by);
  if (ov) { if (mt) { if (ov.nextElementSibling !== mt) mt.before(ov); } else if (p.lastElementChild !== ov) p.append(ov); }
}

function wire_colours_profiles_4() {
  renderLooks = renderLooks_3;
}

function renderLooks_4(...a) { const f = renderLooks_3;
  mySetsApply(); const r = f(...a); const p = $('p-look'); if (!p || p.hidden || !views.length || p.querySelector('.mysets')) return r;
  const sets = projSets(), st = mySets(), host = p.querySelector('#lklegend');
  const rows = sets.length ? sets.map((s, i) => { const c = st.on[s.id]; return '<div class="msrow"><label class="chk"><input type="checkbox" data-ms="' + esc(s.id) + '"' + (c ? ' checked' : '') + '> ' + esc(s.name) + '</label><button class="mscol" data-msc="' + esc(s.id) + '" style="--c:' + esc(c || MK_PAL[i % MK_PAL.length]) + '" title="Colour" aria-label="Colour of ' + esc(s.name) + '"></button></div>'; }).join('')
    : '<p class="mute">No sets in this project yet. Make one in the Sets panel (a search or a selection), then colour it here.</p>';
  const html = '<details class="mysets"' + (store.get('msOpen', true) ? ' open' : '') + '><summary><b>Colour by sets</b>' + (lookSel === 'p:mysets' ? ' <span class="mstag">on</span>' : '') + '</summary>' + rows +
    (sets.length ? '<div class="row"><label class="chk">Everything else <select data-msr><option value="keep"' + (st.rest !== 'grey' ? ' selected' : '') + '>as it is</option><option value="grey"' + (st.rest === 'grey' ? ' selected' : '') + '>grey</option></select></label>' + (lookSel === 'p:mysets' ? '<button data-msoff>Turn off</button>' : '') + '</div><p class="mute">Later sets in the list win where they overlap. Only this viewer changes.</p>' : '') + '</details>';
  (host || p.querySelector('.row')).insertAdjacentHTML('afterend', html);
  const sum = p.querySelector('.mtdet > summary b'); if (sum) sum.textContent = 'Base colours (saved for this project until you reset them)';
  return r;
}

function wire_colours_profiles_5() {
  renderLooks = renderLooks_4;
}
