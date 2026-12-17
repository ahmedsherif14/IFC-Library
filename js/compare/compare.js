'use strict';
/* compare/compare.js: version compare (colours, banner) and version timeline */

/* ================= compare ================= */
function guidMap(L) {
  if (L.guids) return L.guids; L.guids = new Map();
  for (const [id, m] of L.meshes) {
    const l = lineOf(L, id), b = m.userData.wb, r = x => Math.round(x*1000);
    L.guids.set(val(l.GlobalId), {key:m.userData.key, sig:[m.geometry.attributes.position.count, r(b.min.x), r(b.min.y), r(b.min.z), r(b.max.x), r(b.max.y), r(b.max.z), val(l.Name), val(l.ObjectType), val(l.Tag), m.userData.cls].join('|')});
  }
  return L.guids;
}

/* the shape-and-place part of a guidMap signature (vertex count and world box), without Name, ObjectType, Tag and class */
const geoSig = s => s ? s.split('|').slice(0, 7).join('|') : '';

/* change rules (kept on this device): position and size tolerance in mm, and properties that never count as a change */
const cmpTol = () => ({pos:0, size:0, ignore:'', ...store.get('cmp.tol', {})});

/* ignore list: comma separated names, * matches anything ("Volume*, Qto_*, Tag"); a name matches the whole field or the part after its last dot */
function cmpIgn(f) {
  const pats = cmpTol().ignore.split(',').map(x => x.trim()).filter(Boolean); if (!pats.length) return false;
  const short = String(f).slice(String(f).lastIndexOf('.') + 1);
  return pats.some(p => { const re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i'); return re.test(f) || re.test(short); });
}

/* same shape and place within the tolerance: same vertex count, corner moved at most pos mm, each size changed at most size mm */
function cmpGeoSame(sa, sb) {
  if (!sa || !sb) return false; const a = sa.split('|').map(Number), b = sb.split('|').map(Number), t = cmpTol();
  if (a[0] !== b[0]) return false;
  for (let i = 1; i <= 3; i++) { if (Math.abs(a[i] - b[i]) > +t.pos) return false; if (Math.abs((a[i + 3] - a[i]) - (b[i + 3] - b[i])) > +t.size) return false; }
  return true;
}

/* Name, ObjectType and Tag from the signature, unless the ignore list names them */
const cmpAttrSame = (sa, sb) => { const a = sa.split('|'), b = sb.split('|'); return [[7, 'Name'], [8, 'ObjectType'], [9, 'Tag']].every(([i, f]) => a[i] === b[i] || cmpIgn(f)); };

const cmpSame = (sa, sb) => cmpGeoSame(sa, sb) && cmpAttrSame(sa, sb);

/* the change rules changed: work the comparison out again on the two models already loaded */
function cmpRecalc() {
  if (!compare) return; const {head, base, showDel, fl} = compare;
  compare = cmpMatch(head, base); compare.showDel = showDel; if (fl) compare.fl = fl;
  afterSceneChange(false); renderBanner(); cmpLooks();
}

/* compare the active model with version baseN of baseDoc (default: another version of the same model; any library model works) */
const runCompare = (baseN, baseDoc) => guarded(async () => {
  if (!active) return; exitCompare(true);
  const head = active; baseDoc ||= head.doc;
  if (baseDoc.id === head.doc.id && baseN === head.n) return toast('Pick a different version');
  const base = await loadModel(baseDoc, baseN, 'base');
  veil('Comparing ' + (head.doc.name || '') + ' V' + head.n + ' with ' + (baseDoc.id === head.doc.id ? '' : (baseDoc.name || '') + ' ') + 'V' + baseN + '…', ''); await new Promise(r => setTimeout(r, 30));
  compare = cmpMatch(head, base);
  afterSceneChange(false); tab('view'); fitAll(); cmpLooks();
});

/* Colours has a 'Version change' rule that reads compare: repaint the colours when a comparison starts, changes or ends */
const cmpLooks = () => { try { if (typeof scheduleLooks === 'function') scheduleLooks(); } catch {} };

/* pairs every head item with its base item: by GlobalId first; then items whose GUID changed (a re-export, or two different
   models) by class + name + same shape and place, then by class + name when that name is the only one left on both sides, then by class + same shape and place (renamed too) */
function cmpMatch(head, base) {
  const H = guidMap(head), B = guidMap(base), pairs = new Map(), reid = new Set(), sig = new Map(), add = new Set(), mod = new Set(), del = new Set();
  for (const m of [...H.values(), ...B.values()]) sig.set(m.key, m.sig);
  for (const [g, h] of H) { const b = B.get(g); if (b) pairs.set(h.key, b.key); }
  const used = new Set(pairs.values()), restH = [...H.values()].filter(h => !pairs.has(h.key)), restB = [...B.values()].filter(b => !used.has(b.key));
  const cn = s => { const a = s.split('|'); return a[10] + '|' + a[7]; };
  for (const [key, named] of [[s => cn(s) + '|' + geoSig(s), false], [cn, true], [s => s.split('|')[10] + '|' + geoSig(s), false]]) {
    const idx = new Map(), cnt = new Map();
    for (const b of restB) if (!used.has(b.key)) { const k = key(b.sig); idx.set(k, idx.has(k) ? null : b); }
    for (const h of restH) if (!pairs.has(h.key)) { const k = key(h.sig); cnt.set(k, (cnt.get(k) || 0) + 1); }
    for (const h of restH) {
      if (pairs.has(h.key) || (named && !h.sig.split('|')[7])) continue; const k = key(h.sig), b = idx.get(k);
      if (b && !used.has(b.key) && cnt.get(k) === 1) { pairs.set(h.key, b.key); used.add(b.key); reid.add(h.key); }
    }
  }
  for (const h of H.values()) { const bk = pairs.get(h.key); if (!bk) add.add(h.key); else if (!cmpSame(sig.get(bk), h.sig)) mod.add(h.key); }
  for (const b of B.values()) if (!used.has(b.key)) del.add(b.key);
  return {head, base, add, mod, del, pairs, rev:new Map([...pairs].map(([h, b]) => [b, h])), reid, sig, showDel:true};
}

/* how a compared model is named in headers: "V2", or "Other model V2" when two different models are compared */
const cmpV = L => (compare && compare.head.doc.id !== compare.base.doc.id ? (L.doc.name || '') + ' ' : '') + 'V' + L.n;

/* while comparing, other models of the coordination model are hidden so only the compared model shows */
function timelineHtml() {
  const ls = r3VL().filter(L => L.doc.id); if (!ls.length) return '<h3>Version timeline</h3><p class="mute">Open a library model to step through its versions.</p>';
  const L = ls.find(x => x.doc.id === R3.tl.model) || (active && ls.includes(active) ? active : ls[0]); R3.tl.model = L.doc.id;
  const vs = versionsOf(L.doc), cur = L.n, v = vs.find(x => x.n === cur) || {}, c = R3.tl.counts[L.doc.id + ':' + cur];
  let h = '<h3>Version timeline</h3><div class="r3row"><select id="r3tlm">' + ls.map(x => '<option value="' + esc(x.doc.id) + '"' + (x === L ? ' selected' : '') + '>' + esc(x.doc.name || '') + '</option>').join('') + '</select></div>';
  if (vs.length < 2) return h + '<p class="mute">This model has one version. The timeline appears once a second version is added.</p>';
  h += '<div class="r3row"><button id="r3tlprev"' + (cur <= vs[0].n ? ' disabled' : '') + '>◀</button><input id="r3tls" type="range" min="0" max="' + (vs.length - 1) + '" step="1" value="' + Math.max(0, vs.findIndex(x => x.n === cur)) + '" style="flex:1"><button id="r3tlnext"' + (cur >= vs[vs.length - 1].n ? ' disabled' : '') + '>▶</button><button id="r3tlplay">' + (R3.tl.play ? 'Pause' : 'Play') + '</button></div>' +
    '<div class="r3pg">' + vs.map(x => '<button data-r3tlv="' + x.n + '"' + (x.n === cur ? ' class="on"' : '') + '>V' + x.n + '</button>').join('') + '</div>' +
    '<label class="chk"><input type="checkbox" id="r3tlcmp"' + (R3.tl.cmp ? ' checked' : '') + '> Show what changed since the version before (green added, orange changed, red removed)</label>' +
    '<table class="r3t"><tr><td>Version</td><td>V' + cur + (v.rev ? ' · ' + esc(v.rev) : '') + '</td></tr><tr><td>Added</td><td>' + esc(fmtDate(v.addedAt) || '—') + '</td></tr><tr><td>File</td><td>' + esc(v.fileName || '—') + (v.sizeBytes ? ' · ' + fmtSize(v.sizeBytes) : '') + '</td></tr>' +
    (v.note ? '<tr><td>Note</td><td>' + esc(v.note) + '</td></tr>' : '') + (v.source ? '<tr><td>Source</td><td>' + esc(v.source) + '</td></tr>' : '') +
    (c ? '<tr><td>Since V' + c.base + '</td><td>' + c.add + ' added, ' + c.mod + ' changed, ' + c.del + ' removed</td></tr>' : '') + '</table>';
  return h;
}

let r3TlBusy = false;

async function r3TlGo(n) {
  const L = r3VL().find(x => x.doc.id === R3.tl.model); if (!L || r3TlBusy) return; r3TlBusy = true;
  try {
    exitCompare(true);
    if (L.n !== n) await switchVersion(L, n);
    const N = r3VL().find(x => x.doc.id === R3.tl.model) || L; active = N;
    const vs = versionsOf(N.doc), i = vs.findIndex(x => x.n === N.n);
    if (R3.tl.cmp && i > 0) { await runCompare(vs[i - 1].n); if (compare) { R3.tl.counts[N.doc.id + ':' + N.n] = {base:vs[i - 1].n, add:compare.add.size, mod:compare.mod.size, del:compare.del.size}; r3Put('tlcounts', R3.tl.counts); } }
  } finally { r3TlBusy = false; }
  tab('more:timeline');
}

function wire_compare_compare_3() {
  $('p-more').addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'r3tlm') { R3.tl.model = t.value; renderMore(); }
    else if (t.id === 'r3tlcmp') { R3.tl.cmp = t.checked; if (!t.checked) { exitCompare(); renderMore(); } }
    else if (t.id === 'r3tls') { const L = r3VL().find(x => x.doc.id === R3.tl.model), v = L && versionsOf(L.doc)[+t.value]; if (v) r3TlGo(v.n); }
  });
  $('p-more').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const L = r3VL().find(x => x.doc.id === R3.tl.model); if (!L) return; const vs = versionsOf(L.doc), i = vs.findIndex(x => x.n === L.n);
    if (b.dataset.r3tlv) r3TlGo(+b.dataset.r3tlv);
    else if (b.id === 'r3tlprev' && i > 0) r3TlGo(vs[i - 1].n);
    else if (b.id === 'r3tlnext' && i < vs.length - 1) r3TlGo(vs[i + 1].n);
    else if (b.id === 'r3tlplay') {
      if (R3.tl.play) { clearInterval(R3.tl.play); R3.tl.play = null; renderMore(); return; }
      if (i >= vs.length - 1) r3TlGo(vs[0].n);
      R3.tl.play = setInterval(() => { if (r3TlBusy) return; const M = r3VL().find(x => x.doc.id === R3.tl.model); if (!M) { clearInterval(R3.tl.play); R3.tl.play = null; return; } const ws = versionsOf(M.doc), j = ws.findIndex(x => x.n === M.n); if (j >= ws.length - 1) { clearInterval(R3.tl.play); R3.tl.play = null; renderMore(); return; } r3TlGo(ws[j + 1].n); }, 2500);
      renderMore();
    }
  });
}

function renderBanner() {
  const b = $('cmpban'); b.hidden = !compare;
  if (compare) {
    b.innerHTML = '<b>' + esc(compare.head.doc.name || '') + ' V' + compare.head.n + ' vs ' + esc(cmpV(compare.base)) + '</b><span><i style="background:#22b45a"></i>' + compare.add.size + ' added</span><span><i style="background:#f59e0b"></i>' + compare.mod.size + ' changed</span><span><i style="background:#e11d48"></i>' + compare.del.size + ' removed</span><span><i style="background:#9aa7ad"></i>unchanged</span>' + (compare.reid.size ? '<span class="mute" title="Matched by class, name and shape because the GlobalId differs">' + compare.reid.size + ' matched with a new GUID</span>' : '') + '<button id="cmpx">Exit compare</button>';
    $('cmpx').onclick = () => exitCompare();
    const csv = document.createElement('button'); csv.id = 'cmpcsv'; csv.textContent = 'Changes CSV'; csv.onclick = compareCsv; b.insertBefore(csv, $('cmpx'));
    if (views.some(L => L.role === 'view' && L !== compare.head)) b.insertAdjacentHTML('beforeend', '<span class="mute">Other models hidden</span>');
  }
  cxUI();
}

function exitCompare(quiet) {
  if (compare) { const b = compare.base; compare = null; unloadModel(b); $('cmpban').hidden = true; if (!quiet) afterSceneChange(false); cmpLooks(); }
  cxUI();
}
