'use strict';
/* model/in-view.js: In view panel and model banner */

let renderView = renderView_0;

/* ================= "In view" panel ================= */
function renderView_0() {
  renderBanner();
  const p = $('p-view'), vs = views.filter(v => v.role === 'view');
  let h = savedViewsHtml();
  if (!vs.length) { p.innerHTML = h + '<h3>Models</h3><p class="mute">Open a model or a coordination model from the Library, then add other models here.</p>'; return; }
  h += '<h3>Models <button class="ic" id="collall" title="Collapse all" style="float:right;font-size:12px">Collapse all</button></h3>' + vs.map(L => { const open = L.k === expandedK, vers = versionsOf(L.doc), tipN = vers[vers.length-1]?.n;
    return '<div class="acc' + (open ? ' open' : '') + '" data-k="' + L.k + '"><div class="ahd"><button class="ic" data-act="exp" aria-label="Show options" aria-expanded="' + open + '">' + (open ? '▾' : '▸') + '</button><span class="n" data-act="exp">' + esc(L.doc.name || '') + '<span class="ver">V' + L.n + '</span>' + (L.n !== tipN ? ' <span class="mute">(not latest)</span>' : '') + '' + (L.ghost ? ' <span class="mute">· grey</span>' : '') + '</span>' +
      '<button class="ic eye' + (L.visible ? '' : ' off') + '" data-act="vis" title="' + (L.visible ? 'Hide model' : 'Show model') + '">' + (L.visible ? EYE : EYEOFF) + '</button></div>' +
      (open ? '<div class="abody"><select data-act="ver" aria-label="Version">' + vers.slice().reverse().map(v => '<option value="' + v.n + '"' + (v.n === L.n ? ' selected' : '') + '>V' + v.n + (v.n === tipN ? ' (latest)' : '') + (v.rev ? ' · ' + esc(v.rev) : '') + '</option>').join('') + '</select>' +
        '<button data-act="ghost"' + (L.ghost ? ' class="on"' : '') + '>Grey</button>' + '' + '<button data-act="fit">Fit</button><button data-act="xf" title="Move / rotate this model (saved, like Navisworks Units and Transform)"' + (L.doc.transform?.m ? ' class="on"' : '') + '>Transform</button><button data-act="rm" class="danger">Remove</button></div>' : '') + '</div>'; }).join('');
  const prj = active?.doc.project || vs[0]?.doc.project || UNSORTED, avail = docs.filter(d => (d.project || UNSORTED) === prj && !vs.some(v => v.doc.id === d.id) && tipOf(d));
  h += '<div class="addwrap"><button id="addbtn"' + (addOpen ? ' class="on"' : '') + ' title="Add another model from ' + esc(prj) + '">＋ Add model to view</button>' + (addOpen ? '<div class="addpop" role="dialog" aria-label="Models you can add"><div class="aphd"><b>' + esc(prj) + '</b><button class="ic" id="addx" title="Close">✕</button></div>' +
    (avail.length ? avail.map(d => { const t = tipOf(d); return '<button class="aprow" data-addm="' + esc(d.id) + '"><b>' + esc(d.name || '') + '</b><span>V' + (t?.n || 1) + (t?.rev ? ' · ' + esc(t.rev) : '') + '</span></button>'; }).join('') : '<p class="mute" style="margin:4px 0">Every model in this project is already in the view.</p>') + '</div>' : '') + '</div>';
  p.innerHTML = h;
}

/* Models (#p-view) and Viewpoints (#p-vp) are separate panes that share these handlers */
const pvOn = (t, f, o) => { $('p-view').addEventListener(t, f, o); $('p-vp').addEventListener(t, f, o); };

function wire_model_in_view() {
  pvOn('click', e => {
    const t = e.target.closest('button,[data-act],input,select,a') || e.target, row = t.closest('.acc'), L = row && views.find(v => v.k === +row.dataset.k), a = t.dataset?.act;
    if (L && a === 'exp') { expandedK = expandedK === L.k ? null : L.k; renderView(); }
    else if (L && a === 'vis') { L.visible = !L.visible; applyVis(); renderView(); }
    else if (L && a === 'ghost') { L.ghost = !L.ghost; paint(); renderView(); }
    else if (L && a === 'active') { active = L; afterSceneChange(false); }
    else if (L && a === 'fit') fitBox(boxOf([...L.meshes.values()].map(m => m.userData.key)));
    else if (L && a === 'xf') openXf(L);
    else if (L && a === 'rm') { if (compare && (compare.head === L)) exitCompare(true); unloadModel(L); afterSceneChange(false); }
    else if (t.id === 'collall') { expandedK = null; renderView(); }
    else if (t.id === 'svsave') openSavePanel();
    else if (t.closest('[data-vopen]')) { const id = t.closest('[data-v]').dataset.v; if (location.hash.slice(1) === id) route(true); else location.hash = id; }
    else if (t.closest('[data-vedit]')) { const id = t.closest('[data-v]').dataset.v; editing = editing === 'v:' + id ? null : 'v:' + id; renderView(); }
    else if (t.closest('[data-forv]')) viewEditClick(e, t);
    else if (t.id === 'addbtn') { addOpen = !addOpen; renderView(); }
    else if (t.id === 'addx') { addOpen = false; renderView(); }
    else if (t.closest('[data-addm]')) { const d = docs.find(x => x.id === t.closest('[data-addm]').dataset.addm); if (d) addToView(d); }
    else if (t.id === 'cmpgo') runCompare(+$('cmpsel').value);
    else if (t.id === 'cmpx2') exitCompare();
    else if (t.dataset.cs && compare) { setSel([...compare[t.dataset.cs]]); fitSel(); }
  });
  pvOn('change', e => {
    if (e.target.id === 'showdel' && compare) { compare.showDel = e.target.checked; applyVis(); }
    if (e.target.dataset.act === 'ver') { const L = views.find(v => v.k === +e.target.closest('.acc').dataset.k); if (L) switchVersion(L, +e.target.value); }
  });
}

const EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

const EYEOFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/></svg>';

function renderView_1() { const rv = renderView_0;
    const keep = savedViewsHtml; savedViewsHtml = () => ''; try { rv(); } finally { savedViewsHtml = keep; }
    const vp = $('p-vp'), fid = document.activeElement?.closest?.('#p-vp') ? document.activeElement.id : null, st = vp.scrollTop;
    vp.innerHTML = savedViewsHtml().replace('<h3>Saved views ', '<h3>Viewpoints ').replace('＋ Save current view', '＋ Save viewpoint'); vp.scrollTop = st;
    if (fid && $(fid)) $(fid).focus();
  }

function wire_model_in_view_2() {
  renderView = renderView_1;
}

function renderView_2() { const rv = renderView_1; rv(); sideTabsUI(); }

function wire_model_in_view_3() {
  renderView = renderView_2;
}

function renderView_3() { const rv = renderView_2;
  rv();
  if (!document.activeElement?.closest?.('#p-view .coordhd')) { const p = $('p-view'); p.querySelector('.coordhd')?.remove(); const h = coHeadHtml(); if (h) p.insertAdjacentHTML('afterbegin', h); }
}

function wire_model_in_view_4() {
  renderView = renderView_3;
}

function wire_model_in_view_5() {
  pvOn('keydown', e => { if (e.target.id !== 'coname') return; if (e.key === 'Enter') $('p-view').querySelector('[data-cact="ok"]')?.click(); if (e.key === 'Escape') { coForm = null; renderView(); } });
}

function renderView_4() { const rv = renderView_3; rv(); renderCmp(); }

function wire_model_in_view_6() {
  renderView = renderView_4;
}

function wire_model_in_view_7() {
  pvOn('keydown', e => {
    if (e.target.id !== 'vfname') return;
    if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.querySelector('[data-vfok]')?.click(); }
    if (e.key === 'Escape') { vpFolderEd = null; renderView(); }
  });
}

function renderView_5(...a) { const f = renderView_4; const r = f(...a); zApply(); return r; }

function wire_model_in_view_8() {
  renderView = renderView_5;
}
