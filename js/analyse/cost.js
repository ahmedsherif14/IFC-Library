'use strict';
/* analyse/cost.js: cost estimate from quantities and rates */

const R3BASIS = [['count', 'each'], ['length', 'per m'], ['area', 'per m²'], ['volume', 'per m³'], ['weight', 'per t']];

const r3CostCur = () => r3DbDoc('rates') || r3Get('rates.' + r3Proj(), null) || {currency:'EGP', rows:[]};

async function r3CostSave(c) {
  c = {...c, updatedAt:nowISO()}; R3.db.rates.set(r3Proj(), c); r3Put('rates.' + r3Proj(), c);
  clearTimeout(R3.cost.t); R3.cost.t = setTimeout(() => r3DbSave('rates', 'rates', c), 600);
}

function r3RateFor(rows, q) {
  const t = String(q.type || '').toLowerCase(), c = String(q.cls || '').toLowerCase();
  return rows.find(r => r.match && r.match !== '*' && (String(r.match).toLowerCase() === t || String(r.match).toLowerCase() === c)) ||
    rows.find(r => r.match && r.match !== '*' && r.match.length > 2 && t.includes(String(r.match).toLowerCase())) || rows.find(r => r.match === '*') || null;
}

function r3CostCalc() {
  const c = r3CostCur(), keys = R3.cost.scope === 'sel' ? [...sel] : r3VL().filter(L => L.visible).flatMap(L => [...L.meshes.values()].filter(m => m.visible).map(m => m.userData.key));
  const lines = new Map(); let total = 0, unpriced = 0, est = 0; const cap = 30000;
  for (const k of keys.slice(0, cap)) { const q = r3ItemQty(k); if (!q) continue; const r = r3RateFor(c.rows, q);
    if (!r || !(+r.rate)) { unpriced++; continue; }
    const amt = {count:1, length:q.len, area:q.area, volume:q.vol, weight:q.wt != null ? q.wt / 1000 : null}[r.basis || 'count'];
    if (amt == null) { unpriced++; continue; } if (q.est[{length:'len', area:'area', volume:'vol', weight:'wt'}[r.basis]]) est++;
    const key = (r.match || '*') + '|' + q.type; let g = lines.get(key); if (!g) lines.set(key, g = {type:q.type, rule:r, qty:0, n:0, cost:0, keys:[]});
    g.qty += amt; g.n++; g.cost += amt * +r.rate; g.keys.push(k); total += amt * +r.rate; }
  R3.cost.res = {lines:[...lines.values()].sort((a, b) => b.cost - a.cost), total, unpriced, est, n:Math.min(cap, keys.length), more:Math.max(0, keys.length - cap)};
}

function costHtml() {
  const c = r3CostCur(); r3CostCalc(); const R = R3.cost.res, cur = esc(c.currency || '');
  let h = '<h3>Cost estimate</h3><p class="mute" style="margin:0 0 6px">Rates match an element’s type name (or its class, or * for anything else). Quantities come from the model’s quantity sets; where it has none they are measured from the geometry.</p>' +
    '<div class="r3row"><label class="mute">Currency <input id="r3cur" value="' + cur + '" style="width:70px;flex:none"></label><select id="r3costscope" style="width:auto;flex:none"><option value="vis"' + (R3.cost.scope === 'vis' ? ' selected' : '') + '>Visible items</option><option value="sel"' + (R3.cost.scope === 'sel' ? ' selected' : '') + '>Selection</option></select></div>' +
    '<table class="kv r3t2"><tr><th>Type or class</th><th>Basis</th><th>Rate</th><th></th></tr>' + (c.rows || []).map((r, i) => '<tr data-ri="' + i + '"><td><input data-r="match" value="' + esc(r.match || '') + '" placeholder="Type name, IfcWall or *"></td><td><select data-r="basis">' + R3BASIS.map(([b, l]) => '<option value="' + b + '"' + ((r.basis || 'count') === b ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></td><td><input data-r="rate" type="number" step="any" value="' + esc(r.rate ?? '') + '" style="width:90px"></td><td><button class="ic" data-r3cost="rm" data-i="' + i + '">✕</button></td></tr>').join('') + '</table>' +
    '<div class="r3row"><button data-r3cost="add">＋ Rate</button><button data-r3cost="fill" title="Adds a row for every type in the visible items that has no rate yet">Add rows for model types</button></div>';
  h += '<h3>Total: ' + cur + ' ' + r3Fmt(R.total, 2) + '</h3><p class="mute" style="margin:0 0 4px">' + R.n + ' item(s)' + (R.more ? ' (first 30,000 only)' : '') + (R.unpriced ? ' · ' + R.unpriced + ' without a rate or quantity' : '') + (R.est ? ' · ' + R.est + ' measured from geometry' : '') + '</p>';
  if (R.lines.length) h += '<table class="kv r3t2"><tr><th>Type</th><th>Qty</th><th>Cost</th></tr>' + R.lines.slice(0, 60).map((g, i) => '<tr><td><a href="#" data-r3cost="sel" data-i="' + i + '">' + esc(g.type) + '</a></td><td>' + r3Fmt(g.qty, 2) + ' ' + esc((R3BASIS.find(b => b[0] === (g.rule.basis || 'count')) || [])[1]?.replace('per ', '') || '') + '</td><td>' + r3Fmt(g.cost, 2) + '</td></tr>').join('') + '</table>' + (R.lines.length > 60 ? '<p class="mute">First 60 lines shown; the CSV has all.</p>' : '');
  return h + '<div class="r3row"><button data-r3cost="csv"' + (R.lines.length ? '' : ' disabled') + '>Cost CSV</button></div>';
}

function wire_analyse_cost() {
  $('p-more').addEventListener('change', e => {
    const t = e.target; if (t.id === 'r3costscope') { R3.cost.scope = t.value; r3Rerender('cost'); return; }
    if (t.id === 'r3cur') { r3CostSave({...r3CostCur(), currency:t.value.trim()}); r3Rerender('cost'); return; }
    const tr = t.closest('[data-ri]'); if (tr && t.dataset.r) { const c = r3CostCur(), rows = (c.rows || []).map(r => ({...r})), r = rows[+tr.dataset.ri]; if (!r) return; r[t.dataset.r] = t.dataset.r === 'rate' ? (t.value === '' ? '' : +t.value) : t.value.trim(); r3CostSave({...c, rows}); r3Rerender('cost'); }
  });
  $('p-more').addEventListener('click', e => {
    const t = e.target.closest('[data-r3cost]'); if (!t) return; e.preventDefault(); const a = t.dataset.r3cost, c = r3CostCur();
    if (a === 'add') { r3CostSave({...c, rows:[...(c.rows || []), {match:'', basis:'count', rate:''}]}); r3Rerender('cost'); }
    else if (a === 'rm') { const rows = [...(c.rows || [])]; rows.splice(+t.dataset.i, 1); r3CostSave({...c, rows}); r3Rerender('cost'); }
    else if (a === 'fill') { const have = new Set((c.rows || []).map(r => String(r.match).toLowerCase())), add = [];
      for (const L of r3VL().filter(L => L.visible)) for (const m of L.meshes.values()) { if (!m.visible) continue; const e2 = entryOf(m.userData.key), ty = e2.Type || e2.ObjectType || e2.Class; if (ty && !have.has(ty.toLowerCase())) { have.add(ty.toLowerCase()); add.push({match:ty, basis:/beam|column|member|pipe|duct|rail/i.test(e2.Class) ? 'length' : /slab|roof|covering|wall|plate/i.test(e2.Class) ? 'area' : 'count', rate:''}); } if (add.length >= 300) break; }
      r3CostSave({...c, rows:[...(c.rows || []), ...add]}); toast(add.length + ' row(s) added; fill in the rates'); r3Rerender('cost'); }
    else if (a === 'sel') { const g = R3.cost.res?.lines[+t.dataset.i]; if (g) { setSel(g.keys); fitSel(); } }
    else if (a === 'csv') { const R = R3.cost.res; const rows = [['Type', 'Rate rule', 'Basis', 'Rate', 'Items', 'Quantity', 'Cost (' + (c.currency || '') + ')']];
      for (const g of R.lines) rows.push([g.type, g.rule.match, g.rule.basis || 'count', g.rule.rate, g.n, +g.qty.toFixed(4), +g.cost.toFixed(2)]); rows.push(['Total', '', '', '', '', '', +R.total.toFixed(2)]);
      const csv = '﻿' + rows.map(r => r.map(x => { const s = String(x ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
      saveFile(fnSafe(projOf() + '_cost') + '_' + today() + '.csv', new Blob([csv], {type:'text/csv'}), 'text/csv').then(ok => ok && toast('CSV saved')); }
  });
}
