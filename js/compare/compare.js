'use strict';
/* compare/compare.js: version compare (colours, banner) and version timeline */

let exitCompare = exitCompare_0;

let renderBanner = renderBanner_0;

/* ================= compare ================= */
function guidMap(L) {
  if (L.guids) return L.guids; L.guids = new Map();
  for (const [id, m] of L.meshes) {
    const l = lineOf(L, id), b = m.userData.wb, r = x => Math.round(x*1000);
    L.guids.set(val(l.GlobalId), {key:m.userData.key, sig:[m.geometry.attributes.position.count, r(b.min.x), r(b.min.y), r(b.min.z), r(b.max.x), r(b.max.y), r(b.max.z), val(l.Name), val(l.ObjectType), val(l.Tag), m.userData.cls].join('|')});
  }
  return L.guids;
}

const runCompare = baseN => guarded(async () => {
  if (!active) return; exitCompare(true);
  if (baseN === active.n) return toast('Pick a different version');
  const head = active, base = await loadModel(head.doc, baseN, 'base');
  veil('Comparing V' + head.n + ' with V' + baseN + '…', ''); await new Promise(r => setTimeout(r, 30));
  const H = guidMap(head), B = guidMap(base), add = new Set(), mod = new Set(), del = new Set();
  for (const [g, h] of H) { const b = B.get(g); if (!b) add.add(h.key); else if (b.sig !== h.sig) mod.add(h.key); }
  for (const [g, b] of B) if (!H.has(g)) del.add(b.key);
  compare = {head, base, add, mod, del, showDel:true};
  afterSceneChange(false); tab('view'); fitAll();
});

function exitCompare_0(quiet) {
  if (!compare) return; const b = compare.base; compare = null; unloadModel(b);
  $('cmpban').hidden = true; if (!quiet) afterSceneChange(false);
}

function renderBanner_0() {
  const b = $('cmpban'); if (!compare) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = '<b>' + esc(compare.head.doc.name || '') + ' V' + compare.head.n + ' vs V' + compare.base.n + '</b><span><i style="background:#22b45a"></i>' + compare.add.size + ' added</span><span><i style="background:#f59e0b"></i>' + compare.mod.size + ' changed</span><span><i style="background:#e11d48"></i>' + compare.del.size + ' removed</span><span><i style="background:#9aa7ad"></i>unchanged</span><button id="cmpx">Exit compare</button>';
  $('cmpx').onclick = () => exitCompare();
}

function renderBanner_1() { const _ban = renderBanner_0; _ban(); if (compare && !$('cmpban').hidden && !$('cmpcsv')) { const b = document.createElement('button'); b.id = 'cmpcsv'; b.textContent = 'Changes CSV'; b.onclick = compareCsv; $('cmpban').insertBefore(b, $('cmpx')); } }

function wire_compare_compare() {
  renderBanner = renderBanner_1;
}

/* while comparing, other models of the coordination model are hidden so only the compared model shows */
function renderBanner_2() { const f = renderBanner_1; f(); if (compare && views.some(L => L.role === 'view' && L !== compare.head)) $('cmpban').insertAdjacentHTML('beforeend', '<span class="mute">Other models hidden</span>'); }

function wire_compare_compare_2() {
  renderBanner = renderBanner_2;
}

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

function renderBanner_3(...a) { const f = renderBanner_2; const r = f(...a); cxUI(); return r; }

function wire_compare_compare_4() {
  renderBanner = renderBanner_3;
  exitCompare = exitCompare_1;
}

function exitCompare_1(...a) { const f = exitCompare_0; const r = f(...a); cxUI(); return r; }
