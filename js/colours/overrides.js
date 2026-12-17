'use strict';
/* colours/overrides.js: per-item colour and transparency overrides */

/* ================= per-item colour and transparency overrides (saved for the project) ================= */
const ovDocId = p => 'ovr-' + String(p).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80);

let ovLocal = null, ovSaveT = 0;

function ovItems() { const p = projOf(); return ovLocal?.project === p ? ovLocal.items : (lookDocs.find(d => d.id === ovDocId(p))?.items || {}); }

let fadeKeys = null;

function ovKeyMap() {
  const out = new Map(), it = ovItems(); if (fadeKeys) for (const k of fadeKeys) out.set(k, {c:'#b4bec3', o:0.15}); if (!Object.keys(it).length) return out;
  for (const L of views) if (L.role === 'view') { const m = it[L.doc.id]; if (!m) continue; const G = guidMap(L); for (const [g, v] of Object.entries(m)) { const h = G.get(g); if (h) out.set(h.key, v); } }
  return out;
}

function setOverride(keys, patch) {
  const items = JSON.parse(JSON.stringify(ovItems())); let n = 0;
  for (const k of keys) { const {L, id} = parseKey(k); if (!L?.doc?.id || L.role !== 'view') continue; const g = val(lineOf(L, id).GlobalId); if (!g) continue; n++;
    const m = items[L.doc.id] ||= {};
    if (!patch) delete m[g]; else { const x = {...(m[g] || {}), ...patch}; if (x.o == null || x.o >= 0.999) delete x.o; if (!x.c) delete x.c; if (Object.keys(x).length) m[g] = x; else delete m[g]; }
    if (!Object.keys(m).length) delete items[L.doc.id]; }
  if (!n) return toast('Select items in a library model first');
  const p = projOf(); ovLocal = {project:p, items}; scheduleLooks();
  clearTimeout(ovSaveT); ovSaveT = setTimeout(() => { if (ensureDb()) db.doc('looks/' + ovDocId(p)).set({kind:'overrides', project:p, items, updatedAt:nowISO()}).catch(err => toast('Could not save: ' + err.message)); }, 400);
  if (!$('p-look').hidden) renderLooks();
}

const ovCount = () => Object.values(ovItems()).reduce((s, m) => s + Object.keys(m).length, 0);

let ovCol, ovTr;

function wire_colours_overrides() {
  ovCol = store.get('ovCol', '#f59e0b');
  ovTr = store.get('ovTr', 50);
}

function fieldSel(attr, cur, none) {
  const props = fieldList().filter(f => !ATTRS.includes(f)), sp = ['Set', 'Comment status', 'Clash status', 'Version change', 'Moved'], o = f => '<option value="' + esc(f) + '"' + (f === cur ? ' selected' : '') + '>' + esc(f) + '</option>';
  return '<select ' + attr + ' style="flex:1 1 140px;min-width:0;max-width:100%"><option value="">' + (none ? '— none —' : '— pick a property —') + '</option>' +
    '<optgroup label="Sets and review">' + sp.map(o).join('') + '</optgroup><optgroup label="Attributes">' + ATTRS.map(o).join('') + '</optgroup>' +
    (props.length ? '<optgroup label="Property sets">' + props.map(o).join('') + '</optgroup>' : '') + (cur && ![...sp, ...ATTRS, ...props].includes(cur) ? o(cur) : '') + '</select>';
}

function valCtl(r, i) {
  const dis = r.op === 'exists' || r.op === 'missing', free = ['contains', 'not contains', 'starts with', '>', '<', '≥', '≤'].includes(r.op);
  const vals = r.f === 'Set' ? projSets().map(s => s.name) : r.f === 'Comment status' ? ['open', 'review', 'closed', 'none'] : r.f === 'Moved' ? ['yes', 'no'] : r.f === 'Clash status' ? ['open', 'closed', 'none'] : r.f === 'Version change' ? ['added', 'changed', 'removed', 'unchanged', 'none'] : r.f ? valuesFor(r.f) : [];
  const o = v => '<option value="' + esc(v) + '"' + (String(v) === String(r.v ?? '') ? ' selected' : '') + '>' + esc(v) + '</option>';
  if (vals.length && vals.length <= 300 && !free) return '<select data-rk="v"' + (dis ? ' disabled' : '') + ' style="min-width:0"><option value="">— value —</option>' + vals.map(o).join('') + (r.v && !vals.includes(String(r.v)) ? o(r.v) : '') + '</select>';
  if (r.f === 'Set' && !vals.length) return '<span class="mute" style="font-size:12px">No sets yet — make one in the Sets tab</span><input type="hidden" data-rk="v" value="">';
  return '<input data-rk="v" list="lkv' + i + '" value="' + esc(r.v ?? '') + '" placeholder="Value"' + (dis ? ' disabled' : '') + '><datalist id="lkv' + i + '">' + vals.slice(0, 300).map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>';
}

function wire_colours_overrides_2() {
  document.addEventListener('input', e => { if (e.target.id === 'ovt') { ovTr = +e.target.value; store.set('ovTr', ovTr); const v = $('ovtv'); if (v) v.textContent = ovTr + '%'; } if (e.target.id === 'ovc') { ovCol = e.target.value; store.set('ovCol', ovCol); } });
  document.addEventListener('click', e => {
    const id = e.target.id;
    if (id === 'ovcgo') setOverride([...sel], {c:ovCol});
    else if (id === 'ovtgo') setOverride([...sel], {o:1 - ovTr/100});
    else if (id === 'ovclr') setOverride([...sel], null);
    else if (id === 'ovall') { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Sure?'; return; } const keys = [...ovKeyMap().keys()]; if (keys.length) setOverride(keys, null); else { const p = projOf(); ovLocal = {project:p, items:{}}; scheduleLooks(); ensureDb() && db.doc('looks/' + ovDocId(p)).set({kind:'overrides', project:p, items:{}, updatedAt:nowISO()}); renderLooks(); } }
    else if (id === 'ovsel') { const ks = [...ovKeyMap().keys()]; setSel(ks); if (ks.length) fitSel(); }
  });
  document.addEventListener('toggle', e => { if (e.target.classList?.contains('mtdet')) store.set('mtOpen', e.target.open); }, true);
}
