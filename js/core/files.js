'use strict';
/* core/files.js: small helpers: save file, CSV, copy text, scopes */

const strU8 = s => new TextEncoder().encode(s);

async function saveFile(filename, data, type) {
  if (!downloads) return toast('Downloads are not available in this view');
  try { await downloads.save({filename, data: data instanceof Blob ? data : new Blob([data], {type: type || 'application/octet-stream'})}); return true; }
  catch (err) { if (err?.code !== 'declined') toast('Could not save the file: ' + (err.message || err.code)); return false; }
}

const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

const toCsv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');

const fnSafe = s => String(s || 'export').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'export';

const today = () => new Date().toISOString().slice(0, 10);

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function copyText(txt, label) {
  try { await navigator.clipboard.writeText(txt); toast((label || 'Copied') + ' — paste it anywhere'); }
  catch { const o = $('morecopy'); if (o) { o.hidden = false; o.value = txt; o.focus(); o.select(); } toast('Select and copy the text shown'); }
}

const nextN = modelId => allCmts.filter(c => c.modelId === modelId).reduce((m, c) => Math.max(m, c.n || 0), 0) + 1;

const elRec = (L, id) => { const l = lineOf(L, id); return {id, guid:val(l.GlobalId), name:val(l.Name), cls:ifcClass(L, id)}; };

/* ---------- scopes: which items a tool works on ---------- */
function evalSet(st) {
  const out = [];
  if (st.kind === 'search') {
    const conds = (st.conds || []).filter(c => c.f && (c.op === 'exists' || c.op === 'missing' || String(c.v ?? '') !== '')); if (!conds.length) return out;
    for (const L of views.filter(v => v.role === 'view')) { const idx = buildIndex(L); for (const [id, e] of idx) { const ok = st.match === 'any' ? conds.some(c => test(e, c)) : conds.every(c => test(e, c)); if (ok) out.push(keyOf(L, id)); } }
  } else for (const [mid, gs] of Object.entries(st.items || {})) { const L = views.find(v => v.doc.id === mid && v.role === 'view'); if (!L) continue; const G = guidMap(L); for (const g of gs) { const h = G.get(g); if (h) out.push(h.key); } }
  return out;
}

function scopeOptions(cur, withModels = true) {
  const o = (v, l) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>';
  let h = o('sel', 'Selection (' + sel.size + ')') + o('vis', 'Everything visible') + (findRes?.length ? o('find', 'Last search results (' + findRes.length + ')') : '');
  if (withModels) h += views.filter(v => v.role === 'view').map(L => o('m:' + L.k, 'All of ' + labelOf(L))).join('');
  const ss = sets.filter(s => (s.project || UNSORTED) === projOf()); if (ss.length) h += '<optgroup label="Sets">' + ss.map(s => o('s:' + s.id, s.name)).join('') + '</optgroup>';
  return h;
}

function scopeKeys(sc) {
  let ks;
  if (sc === 'sel') ks = [...sel];
  else if (sc === 'vis') ks = visKeys();
  else if (sc === 'find') ks = (findRes || []).slice();
  else if (sc?.startsWith('m:')) { const L = views.find(v => v.k === +sc.slice(2)); ks = L ? [...L.meshes.values()].map(m => m.userData.key) : []; }
  else if (sc?.startsWith('s:')) { const st = sets.find(s => s.id === sc.slice(2)); ks = st ? evalSet(st) : []; }
  else ks = [];
  return ks.filter(k => meshByKey.get(k)?.userData.L.role === 'view');
}

const scopeName = sc => sc === 'sel' ? 'Selection' : sc === 'vis' ? 'Visible' : sc === 'find' ? 'Search results' : sc?.startsWith('m:') ? (views.find(v => v.k === +sc.slice(2))?.doc.name || 'Model') : sc?.startsWith('s:') ? (sets.find(s => s.id === sc.slice(2))?.name || 'Set') : 'Items';

const entryOf = k => { const {L, id} = parseKey(k); return L ? (buildIndex(L).get(id) || {props:{}}) : {props:{}}; };
