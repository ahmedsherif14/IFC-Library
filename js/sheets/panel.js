'use strict';
/* sheets/panel.js: Sheets panel: list, sort, group, Info tab */

let renderSheets = renderSheets_0;

/* ---------- upload ---------- */
async function guessNumber(page, vp) {
  try {
    const tc = await page.getTextContent(); let best = null;
    for (const it of tc.items) {
      const t = (it.str || '').trim(); if (!/^[A-Z]{1,4}[-.]?\d{1,4}(\.\d{1,3})?[A-Z]?$/.test(t)) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]), size = Math.hypot(it.transform[2], it.transform[3]);
      const score = size * (x > vp.width*0.55 ? 2 : 1) * (y > vp.height*0.55 ? 2 : 1);
      if (!best || score > best.score) best = {t, score};
    }
    return best?.t || '';
  } catch { return ''; }
}

async function addSheets(f, target) {
  const msg = $('shmsg');
  try {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') throw new Error('That is not a PDF');
    if (f.size > 32*1024*1024) throw new Error('Over 32 MB — too large to store');
    if (!db || !assets) throw new Error('Saving needs edit access');
    msg.textContent = 'Reading ' + f.name + '…';
    const buf = new Uint8Array(await f.arrayBuffer()), lib = await pdfLib(), pdf = await lib.getDocument({data:buf.slice(), isEvalSupported:false, useSystemFonts:true}).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 200); i++) { const p = await pdf.getPage(i), vp = p.getViewport({scale:1}); pages.push({i, w:vp.width, h:vp.height, no: await guessNumber(p, vp)}); }
    msg.textContent = 'Uploading ' + f.name + '…';
    const a = await assets.upload(new Blob([buf], {type:'application/pdf'})); bufCache.set(a.id, buf); pdfDocs.set(a.id, Promise.resolve(pdf));
    const base = {assetId:a.id, fileName:f.name, rev:(f.name.match(/Rev\s*\d+/i) || [''])[0].replace(/\s+/, '') || null, sizeBytes:f.size, addedAt:nowISO()};
    if (target) {
      const vs = versionsOf(target), last = vs[vs.length-1], pg = pages.find(p => p.no && target.number && p.no.toLowerCase() === target.number.toLowerCase()) || pages.find(p => p.i === (pages.length > 1 ? +($('shpage')?.value || last?.page || 1) : 1)) || pages[0];
      await db.doc('sheets/' + target.id).update({versions:[...vs, {n:(last?.n || 0) + 1, ...base, page:pg.i, w:pg.w, h:pg.h}], updatedAt:nowISO()});
      delete sheetVerPick[target.id]; msg.textContent = ''; toast('Saved as V' + ((last?.n || 0) + 1) + ' of ' + sheetLabel(target) + (pages.length > 1 ? ' (page ' + pg.i + ')' : '') + ' — alignment kept'); return;
    }
    const project = $('shtarget').value || UNSORTED, stem = f.name.replace(/\.pdf$/i, '').replace(/[_ -]*Rev\s*\d+$/i, '');
    let made = 0, revs = 0;
    for (const pg of pages) {
      const same = pg.no && sheetDocs.find(s => (s.project || UNSORTED) === project && s.number && s.number.toLowerCase() === pg.no.toLowerCase());
      if (same) { const vs = versionsOf(same); await db.doc('sheets/' + same.id).update({versions:[...vs, {n:vs[vs.length-1].n + 1, ...base, page:pg.i, w:pg.w, h:pg.h}], updatedAt:nowISO()}); delete sheetVerPick[same.id]; revs++; }
      else { await db.doc('sheets/' + uid('s-')).set({name:pg.no || stem + (pages.length > 1 ? ' p' + pg.i : ''), number:pg.no || '', project, versions:[{n:1, ...base, page:pg.i, w:pg.w, h:pg.h}], align:null, crop:null, show:{opacity:0.85, mode:'red', top:true}, addedAt:base.addedAt, updatedAt:base.addedAt}); made++; }
    }
    msg.textContent = '';
    toast([made ? made + ' new sheet' + (made === 1 ? '' : 's') : '', revs ? revs + ' new revision' + (revs === 1 ? '' : 's') + ' (alignment kept)' : ''].filter(Boolean).join(', ') + ' in ' + project + (pdf.numPages > 200 ? ' — only the first 200 pages were added' : ''));
  } catch (err) { msg.textContent = 'Could not add the PDF: ' + err.message; }
}

/* ---------- Sheets tab ---------- */
function renderSheets_0() {
  const p = $('p-sheets'); if (!p || p.hidden) return;
  if (document.activeElement?.closest?.('#p-sheets .shctl input[type=text], #p-sheets .edit')) return;
  const names = projectNames(), cur = active?.doc.project, tgt = $('shtarget')?.value || store.get('shtarget', cur || '');
  const projs = [...new Set([...(cur ? [cur] : []), ...names, ...sheetDocs.map(s => s.project || UNSORTED)])];
  let h = '<div class="drop" id="shdrop">Drop a PDF sheet set here or <label class="f" for="shfile">choose a file</label> → <select id="shtarget" aria-label="Add sheets to project" style="width:auto;padding:2px 6px;font-size:13px">' + (projs.length ? projs : [UNSORTED]).map(n => '<option' + (n === tgt ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><input id="shfile" type="file" accept=".pdf,application/pdf" hidden><div id="shmsg"></div></div>';
  if (!sheetDocs.length) h += '<p class="mute">Add a PDF of your plans, sections or elevations. Each page becomes a sheet you can line up with the model by clicking two matching points, then show over the model like an overlay. A sheet with the same number added later becomes its next revision and keeps the alignment.</p>';
  if (sheetDocs.length && !views.length) h += '<p class="mute">Open a model to show aligned sheets over it.</p>';
  for (const pr of projs) {
    const ss = sheetDocs.filter(s => (s.project || UNSORTED) === pr); if (!ss.length) continue;
    h += '<h3>' + esc(pr) + (pr === cur ? ' <span class="mute">· open model</span>' : '') + '</h3>';
    for (const s of ss) {
      const v = sheetVer(s), vs = versionsOf(s), o = sheetObjs.get(s.id), on = sheetsOn.has(s.id), sh = sheetShow(s);
      const state = !s.align ? 'not aligned' : o?.loading && on ? 'drawing…' : o?.err && on ? 'could not draw' : s.align.kind === 'plan' ? 'plan' : 'section / elevation';
      h += '<div class="shrow' + (sheetOpen === s.id ? ' cur' : '') + '" data-sh="' + esc(s.id) + '"><input type="checkbox" data-sa="on"' + (on ? ' checked' : '') + (s.align ? '' : ' disabled') + ' aria-label="Show over the model" title="' + (s.align ? 'Show over the model' : 'Align it first') + '">' +
        '<button class="op" data-sa="open"><b>' + esc(sheetLabel(s)) + '<span class="ver">V' + (v?.n || 1) + '</span>' + (v && v !== tipOf(s) ? ' <span class="mute">(older)</span>' : '') + '</b><span>' + esc([s.number && s.number !== s.name ? s.number : '', state, v?.rev ? 'file ' + v.rev : '', vs.length > 1 ? vs.length + ' revisions' : ''].filter(Boolean).join(' · ')) + '</span></button>' +
        '<button data-sa="align" title="Line the sheet up with the model">' + (s.align ? 'Re-align' : 'Align') + '</button><button class="ic" data-sa="edit" title="Name, revisions, delete">⋯</button></div>';
      if (sheetOpen === s.id && s.align) {
        const k = Math.hypot(...s.align.c);
        /* tabs: Display (look), Layers, Position (where it sits in 3D), Measure; Go to and Open in 2D are icons on the row */
        h += '<div class="shctl" data-sh="' + esc(s.id) + '">' +
          '<div class="shsec" data-sht="disp"><b>Display</b><label>Opacity <input type="range" min="5" max="100" value="' + Math.round(sh.opacity*100) + '" data-sa="op"></label>' +
          '<div class="row"><select data-sa="mode2" aria-label="Line colours" style="flex:1 1 130px"><option value="red"' + (sh.mode === 'red' ? ' selected' : '') + '>One colour</option><option value="lines"' + (sh.mode === 'lines' ? ' selected' : '') + '>Original colours</option><option value="paper"' + (sh.mode === 'paper' ? ' selected' : '') + '>Paper</option></select>' +
          (sh.mode === 'red' ? '<input type="color" data-sa="col" value="' + esc(sh.color || '#e11d48') + '" title="Line colour" aria-label="Line colour">' : '') + '</div>' +
          '<div class="row"><label class="chk"><input type="checkbox" data-sa="top"' + (sh.top ? ' checked' : '') + '> Draw on top</label>' + (appear === 'blue' ? '<button data-sa="tintc" class="on" title="Back to the model\'s normal look">Stop comparing</button>' : '<button data-sa="tintc" title="Sheet in one colour, model as blue lines">Compare colours</button>') + '<button data-sa="crop" title="Show only part of the sheet">Crop…</button></div></div>' +
          '<div class="shsec" data-sht="lay"><b>Layers</b>' + layersHtml(s) + '</div>' +
          '<div class="shsec" data-sht="pos"><b>Position</b>' + (s.align.kind === 'plan' ? (shLinked(s) ? '<div class="row"><span class="mute" style="flex:1 1 120px">Height follows the section “' + esc(shLinked(s).name) + '”</span><button disabled>−</button><button disabled>＋</button><button disabled>Pick height</button></div>' : '<div class="row"><span class="mute" style="flex:1 1 120px">Sheet height ' + esc(fmtLen(s.align.O[1], true)) + '</span><button data-sa="dn" title="Lower">−</button><button data-sa="up" title="Raise">＋</button><button data-sa="hgt" title="Click the model to set the sheet height">Pick height</button></div>') : '') +
          '<label class="rbl">Moves with section ' + linkSel(s, 'data-sa="lnk"') + '</label>' +
          '<div class="row"><button data-sa="cut" title="Add a section plane at the sheet; the sheet moves with it">Section here</button></div>' +
          '<p class="mute" style="margin:2px 0">Scale ' + esc(scaleText(k)) + (s.align.err > 0.0005 ? ' · fit error ' + esc(fmtLen(s.align.err)) : '') + (s.align.ref ? ' · aligned on ' + esc(docs.find(d => d.id === s.align.ref)?.name || 'a model') : '') + (s.alignScale ? ' · fixed at ' + esc(s.alignScale) : '') + '</p></div>' +
          '<div class="shsec" data-sht="meas"><b>Measure</b><p class="mute" style="margin:2px 0">Measure on the sheet, or calibrate it if the scale is off (now ' + esc(scaleText(k)) + ').</p>' +
          '<div class="row"><button data-sa="meas">Measure</button><button data-sa="cal">Calibrate</button></div></div>' +
          '</div>';
      } else if (sheetOpen === s.id) h += '<div class="shctl" data-sh="' + esc(s.id) + '"><p class="mute shhint">Not aligned yet. Press the align button on the row, click two points on the sheet that you can also find in the model (grid intersections work best), then click the same two points in the model.</p>' +
          '<div class="shsec" data-sht="lay"><b>Layers</b>' + layersHtml(s) + '</div>' +
          '<div class="shsec" data-sht="meas"><b>Measure</b><div class="row"><button data-sa="meas">Measure</button><button data-sa="cal">Calibrate</button></div></div>' +
          '</div>';
      if (sheetEdit === s.id) {
        h += '<div class="edit" data-she="' + esc(s.id) + '"><label for="shn">Name</label><input id="shn" value="' + esc(s.name || '') + '"><label for="shno">Sheet number (new PDFs with this number become revisions)</label><input id="shno" value="' + esc(s.number || '') + '">' +
          '<label for="shp">Project</label><select id="shp">' + projs.map(n => '<option' + (n === (s.project || UNSORTED) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
          '<div class="row"><button data-sa="esave">Save</button><button data-sa="eclose">Close</button><button class="danger" data-sa="edel">Delete sheet</button></div><label>Revisions</label>' +
          vs.slice().reverse().map(x => '<div class="vrow" data-n="' + x.n + '"><b>V' + x.n + '</b><span>' + esc([fmtDate(x.addedAt), fmtSize(x.sizeBytes), x.rev ? 'file ' + x.rev : '', x.fileName, 'page ' + (x.page || 1)].filter(Boolean).join(' · ')) + '</span><button data-sa="vshow">' + (x === v ? 'Showing' : 'Show') + '</button></div>').join('') +
          '<div class="row" style="margin-top:6px"><label class="f" style="font-size:13px;color:var(--ink);text-decoration:underline;cursor:pointer" for="shvfile">Upload new revision…</label><input id="shvfile" type="file" accept=".pdf,application/pdf" hidden><label class="mute">Page <input id="shpage" type="number" min="1" value="' + (tipOf(s)?.page || 1) + '" style="width:70px;padding:3px 6px;font-size:14px"></label></div><span class="mute">The alignment and crop carry over to the new revision.</span></div>';
      }
    }
  }
  p.innerHTML = h;
  $('shfile').onchange = e => e.target.files[0] && addSheets(e.target.files[0]);
  $('shtarget').onchange = () => store.set('shtarget', $('shtarget').value);
  const vf = $('shvfile'); if (vf) vf.onchange = e => { const s = sheetDocs.find(x => x.id === sheetEdit); if (s && e.target.files[0]) addSheets(e.target.files[0], s); };
}

const sheetOf = t => { const el = t.closest?.('[data-sh],[data-she]'), id = el?.dataset.sh || el?.dataset.she; return id ? sheetDocs.find(s => s.id === id) : null; };

/* Sheets tab and saved views follow the open project, with a switch to see every project */
let _renderSheets0;

function wire_sheets_panel() {
  _renderSheets0 = renderSheets;
  renderSheets = renderSheets_1;
}

function renderSheets_1() {
  const p = $('p-sheets'); if (!p || p.hidden) return;
  if (document.activeElement?.closest?.('#p-sheets .shctl input[type=text], #p-sheets .edit')) return;
  /* sheets belong to a project: show only the open project's sheets (no "Show all projects") */
  const cp = curProj(), all = sheetDocs;
  if (cp) sheetDocs = all.filter(inProj(cp));
  try { _renderSheets0(); } finally { sheetDocs = all; }
}

function wire_sheets_panel_2() {
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-scope]'); if (!b) return;
    if (b.dataset.scope === 'sh') { shAll = !shAll; store.set('shAll', shAll); renderSheets(); }
    else { svAll = !svAll; store.set('svAll', svAll); renderView(); }
  });
}

function renderSheets_2() { const f = renderSheets_1; f(); renderRib(); }

function wire_sheets_panel_3() {
  renderSheets = renderSheets_2;
}

/* ---------- sheets library: search, sort, group (project, folder, discipline, status), folders, collapsible groups ---------- */
let shq, shOpt, shClosed;

function wire_sheets_panel_4() {
  shq = '';
  shOpt = {sort:'number', group:'project', ...store.get('shOpt', {})};
  shClosed = new Set(store.get('shClosed', []));
  renderSheets = renderSheets_3;
  $('p-sheets').addEventListener('input', e => { if (e.target.id === 'shq') { shq = e.target.value; renderSheets(); } });
  $('p-sheets').addEventListener('change', e => {
    if (e.target.id === 'shsort') { shOpt.sort = e.target.value; store.set('shOpt', shOpt); renderSheets(); }
    else if (e.target.id === 'shgroup') { shOpt.group = e.target.value; store.set('shOpt', shOpt); renderSheets(); }
  });
}

const DISC = {A:'Architectural', S:'Structural', M:'Mechanical', E:'Electrical', P:'Plumbing', FP:'Fire protection', F:'Fire protection', C:'Civil', L:'Landscape', I:'Interiors', ID:'Interior design', G:'General', T:'Telecom', Q:'Equipment', X:'Other'};

function discOf_0(s) { const m = String(s.number || s.name || '').trim().match(/^([A-Za-z]{1,3})(?=[\s._-]*\d)/); if (!m) return 'No discipline code'; const k = m[1].toUpperCase(); return k + ' · ' + (DISC[k] || DISC[k[0]] || 'Other'); }

const shGroupOf = s => shOpt.group === 'folder' ? (s.folder || '') : shOpt.group === 'disc' ? discOf(s) : shOpt.group === 'status' ? (sheetsOn.has(s.id) ? 'Shown over the model' : s.align ? 'Aligned' : 'Not aligned') : shOpt.group === 'none' ? '' : (s.project || UNSORTED);

const shText = s => [s.name, s.number, s.folder, s.project, ...(versionsOf(s).map(v => v.fileName))].filter(Boolean).join(' ').toLowerCase();

const shSort = (a, b) => shOpt.sort === 'name' ? String(sheetLabel(a)).localeCompare(String(sheetLabel(b)), undefined, {numeric:true}) : shOpt.sort === 'new' ? String(tipOf(b)?.addedAt || b.createdAt || '').localeCompare(String(tipOf(a)?.addedAt || a.createdAt || '')) : shOpt.sort === 'upd' ? String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) : String(a.number || a.name || '').localeCompare(String(b.number || b.name || ''), undefined, {numeric:true});

const shFolders = () => [...new Set(sheetDocs.map(s => s.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));

function renderSheets_3() { const f = renderSheets_2;
  const p = $('p-sheets'); if (!p || p.hidden) return;
  if (document.activeElement?.closest?.('#p-sheets .shctl input[type=text], #p-sheets .edit')) return;
  const qFocus = document.activeElement?.id === 'shq' ? document.activeElement.selectionStart : null;
  const orig = sheetDocs, cpj = curProj(), all = cpj ? sheetDocs.filter(inProj(cpj)) : sheetDocs, q = shq.trim().toLowerCase(), list = all.filter(s => !q || q.split(/\s+/).every(w => shText(s).includes(w))).sort(shSort);
  sheetDocs = list; try { f(); } finally { sheetDocs = orig; }
  /* regroup the rendered rows: each sheet's row with its open controls and edit form */
  const blocks = new Map(); let lastId = null;
  for (const el of [...p.children]) {
    if (el.matches('.shrow[data-sh]')) { lastId = el.dataset.sh; blocks.set(lastId, [el]); }
    else if (lastId && (el.dataset.sh === lastId || el.dataset.she === lastId)) blocks.get(lastId).push(el);
    else if (el.tagName === 'H3') { el.remove(); lastId = null; }
    else lastId = null;
  }
  const groups = new Map(), multiProj = new Set(list.map(s => s.project || UNSORTED)).size > 1;
  for (const s of list) { const b = blocks.get(s.id); if (!b) continue; let g = shGroupOf(s); if (multiProj && shOpt.group !== 'project' && shOpt.group !== 'none') g = (s.project || UNSORTED) + ' · ' + g; (groups.get(g) || groups.set(g, []).get(g)).push(b); }
  const cur = active?.doc.project, order = [...groups.keys()].sort((a, b) => !a !== !b ? (a ? -1 : 1) : shOpt.group === 'project' && (a === cur) !== (b === cur) ? (a === cur ? -1 : 1) : a.localeCompare(b, undefined, {numeric:true}));
  const host = document.createElement('div'); host.className = 'shlib';
  for (const g of order) {
    if (!g) { for (const b of groups.get(g)) host.append(...b); continue; }
    /* same structure and classes as a Measurements folder: header row (.mkfold > .mkft) and indented rows (.mkfin) */
    const open = !shClosed.has(g) || [...groups.get(g)].some(b => b[0].classList.contains('cur')), isF = shOpt.group === 'folder' && g !== 'No folder' && !multiProj;
    const d = document.createElement('div'); d.className = 'shgrp'; d.dataset.g = g; if (isF) d.dataset.shf = g;
    d.innerHTML = '<div class="mkfold' + (open ? '' : ' shut') + '"><button class="mkft" data-shg="fold" title="Fold or unfold"><span class="car">▾</span> ' + SVG(shOpt.group === 'folder' ? SHI.fold : SHI.tag) + ' <b>' + esc(g) + '</b>' + (shOpt.group === 'project' && g === cur ? ' <span class="mute">· open model</span>' : '') + ' <span class="mute">' + groups.get(g).length + '</span></button>' +
      (isF ? '<button class="ic mkb" data-shg="fmenu" title="Rename or delete this folder">' + SVG('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>') + '</button>' : '') + '</div>';
    if (open) { const fin = document.createElement('div'); fin.className = 'mkfin'; for (const b of groups.get(g)) fin.append(...b); d.append(fin); }
    host.append(d);
  }
  /* empty folders made with New folder (kept per project until a sheet goes in) */
  if (shOpt.group === 'folder' && !multiProj) for (const fd of shEmptyFolders().filter(x => !groups.has(x))) (host.querySelector(':scope > .shrow') || host.appendChild(document.createElement('i'))).insertAdjacentHTML('beforebegin', '<div class="shgrp" data-g="' + esc(fd) + '" data-shf="' + esc(fd) + '"><div class="mkfold mkempty"><div class="mkfhd"><span class="mute">' + SVG(SHI.fold) + ' ' + esc(fd) + ' · empty: drag sheets here</span><button class="ic mkb" data-shg="fmenu" title="Rename or delete this folder">' + SVG('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>') + '</button></div></div></div>');
  host.querySelectorAll(':scope > i:empty').forEach(x => x.remove());
  const drop = $('shdrop'); if (drop) drop.after(host); else p.append(host);
  const bar = document.createElement('div'); bar.className = 'shbar';
  const o = (v, l, c) => '<option value="' + v + '"' + (v === c ? ' selected' : '') + '>' + l + '</option>';
  bar.innerHTML = '<input id="shq" type="search" placeholder="Search sheets (name, number, folder, file)" aria-label="Search sheets" value="' + esc(shq) + '">' +
    '<label class="chk">Sort <select id="shsort">' + o('number', 'Number', shOpt.sort) + o('name', 'Name', shOpt.sort) + o('new', 'Newest revision', shOpt.sort) + o('upd', 'Recently changed', shOpt.sort) + '</select></label>' +
    '<label class="chk">Group <select id="shgroup">' + o('project', 'Project', shOpt.group) + o('folder', 'Folder', shOpt.group) + o('disc', 'Discipline (A, S, M, E…)', shOpt.group) + o('status', 'Status', shOpt.group) + o('none', 'No groups', shOpt.group) + '</select></label>' +
    (shOpt.group !== 'none' && order.length > 1 ? '<button class="ic" id="shfold">' + (order.every(g => shClosed.has(g)) ? 'Open all' : 'Close all') + '</button>' : '') +
    '<span class="mute">' + list.length + (q ? ' of ' + all.length : '') + ' sheet' + (list.length === 1 ? '' : 's') + '</span>';
  const top = p.querySelector('.scopebar') || drop; if (top) top.before(bar); else p.prepend(bar);
  if (q && !list.length) host.innerHTML = '<p class="mute">No sheets match “' + esc(shq) + '”.</p>';
  /* folder field in the edit form */
  const ed = p.querySelector('.edit[data-she]'); const es = ed && all.find(s => s.id === ed.dataset.she);
  if (es && !ed.querySelector('#shfoldin')) { const r = ed.querySelector('.row'); r?.insertAdjacentHTML('beforebegin', '<label for="shfoldin">Folder (type a new name to make one)</label><input id="shfoldin" list="shfoldl" value="' + esc(es.folder || '') + '" placeholder="e.g. Architectural / Level 2"><datalist id="shfoldl">' + shFolders().map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>'); }
  if (qFocus != null) { const i = $('shq'); i.focus(); try { i.setSelectionRange(qFocus, qFocus); } catch {} }
}

function wire_sheets_panel_5() {
  $('p-sheets').addEventListener('click', e => {
    if (e.target.id === 'shfold') { const gs = [...$('p-sheets').querySelectorAll('.shgrp')].map(d => d.dataset.g), close = !gs.every(g => shClosed.has(g)); gs.forEach(g => close ? shClosed.add(g) : shClosed.delete(g)); store.set('shClosed', [...shClosed].slice(-200)); return renderSheets(); }
    const b = e.target.closest('[data-sa="esave"]'); if (!b) return;
    const s = sheetDocs.find(x => x.id === b.closest('[data-she]')?.dataset.she), inp = $('shfoldin'); if (!s || !inp) return;
    const fo = inp.value.trim().replace(/\s+/g, ' ').slice(0, 80); if (fo !== (s.folder || '')) saveSheet(s, {folder:fo});
  }, true);
}

const SHI = {plan:'<path d="M4 4h16v16H4z"/><path d="M4 12h9v8M13 4v8"/>', sec:'<path d="M3 20h18M6 20V9l6-5 6 5v11"/><path d="M10 20v-6h4v6"/>', none:'<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h0"/>',
  align:'<path d="M3 3h9v9H3z" stroke-dasharray="2.5 2"/><circle cx="7.5" cy="7.5" r="1.6" fill="currentColor"/><circle cx="17" cy="17" r="4"/><path d="M17 11.5v2M17 20.5v2M11.5 17h2M20.5 17h2"/><path d="M9 9l5 5"/>',
  go:'<path d="M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3"/><circle cx="12" cy="12" r="3.5"/>', twod:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M6 9h3M6 12h3M6 15h2M15 9l3 3-3 3"/>',
  fold:'<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>', newf:'<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 10v6M9 13h6"/>', tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>', sort:'<path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3"/>', group:'<rect x="3" y="4" width="18" height="5" rx="1"/><rect x="3" y="11" width="18" height="4" rx="1"/><rect x="3" y="17" width="18" height="3" rx="1"/>'};

let shTab;

function wire_sheets_panel_6() {
  shTab = store.get('shTab', 'disp');
  renderSheets = renderSheets_4;
  document.addEventListener('click', e => {
    const b = e.target.closest('.shtabs [data-sht]'); if (!b) return; e.stopPropagation();
    shTab = b.dataset.sht; store.set('shTab', shTab); const c = b.closest('.shctl'); c.dataset.sht = shTab; c.querySelectorAll('.shtabs [data-sht]').forEach(x => x.classList.toggle('on', x === b));
  });
  addEventListener('pointerdown', e => { document.querySelectorAll('.shdd[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); }, true);
  renderSheets();
}

function renderSheets_4(...a) { const f = renderSheets_3;
  const r = f(...a); const p = $('p-sheets'); if (!p || p.hidden) return r;
  try {
    /* sort and group: icon buttons */
    for (const [id, ic, nm] of [['shsort', 'sort', 'Sort'], ['shgroup', 'group', 'Group']]) {
      const s = $(id), lab = s?.closest('label'); if (!lab || lab.closest('.shdd')) continue;
      /* a small menu of choices (tick on the current one); picking sets the hidden select so the existing change handler runs */
      const cur = s.value, act = id === 'shsort' ? cur !== 'number' : cur !== 'project';
      const d = document.createElement('details'); d.className = 'shdd' + (act ? ' act' : ''); d.innerHTML = '<summary title="' + nm + ': ' + esc(s.selectedOptions[0]?.textContent || '') + '" aria-label="' + nm + '">' + SVG(SHI[ic]) + '</summary><div class="shddm" role="menu"><b>' + nm + ' by</b>' +
        [...s.options].map(o => '<button type="button" role="menuitemradio" aria-checked="' + (o.value === cur) + '" data-shdd="' + esc(o.value) + '"' + (o.value === cur ? ' class="on"' : '') + '><i>' + (o.value === cur ? SVG('<path d="M5 12l5 5L20 7"/>') : '') + '</i>' + esc(o.textContent) + '</button>').join('') + '</div>';
      lab.replaceWith(d); s.hidden = true; d.append(s);
      d.querySelector('.shddm').addEventListener('click', e => { const b = e.target.closest('[data-shdd]'); if (!b) return; e.stopPropagation(); d.open = false; if (s.value !== b.dataset.shdd) { s.value = b.dataset.shdd; s.dispatchEvent(new Event('change', {bubbles:true})); } });
    }
    /* adding a PDF: one slim row */
    const drop = $('shdrop');
    if (drop && !drop.dataset.slim) {
      drop.dataset.slim = '1';
      for (const n of [...drop.childNodes]) if (n.nodeType === 3) n.remove();
      const l = drop.querySelector('label.f'); if (l) { l.textContent = '＋ Add PDF'; l.title = 'Each page becomes a sheet you can line up with the model (two matching points) and show over it. A sheet with the same number added later becomes its next revision. You can also drop a PDF here.'; }
      drop.querySelector('#shtarget')?.insertAdjacentHTML('beforebegin', '<span class="mute">to</span>');
    }
    p.querySelectorAll(':scope > p.mute').forEach(x => { if (/Add a PDF of your plans/.test(x.textContent)) x.remove(); });
    /* each sheet on one line */
    for (const row of p.querySelectorAll('.shrow[data-sh]')) {
      if (row.dataset.slim) continue; row.dataset.slim = '1';
      const s = sheetDocs.find(x => x.id === row.dataset.sh), kind = !s?.align ? 'none' : s.align.kind === 'plan' ? 'plan' : 'sec';
      const op = row.querySelector('.op'), det = op?.querySelector(':scope > span');
      if (op) {
        const b = op.querySelector(':scope > b'), ver = b?.querySelector('.ver');
        op.insertAdjacentHTML('beforeend', '<i class="shk shk-' + kind + '" title="' + (kind === 'plan' ? 'Plan' : kind === 'sec' ? 'Section / elevation' : 'Not aligned yet') + '">' + SVG(SHI[kind]) + '</i>');
        if (ver) op.append(ver); if (det) { op.title = det.textContent; det.remove(); }
      }
      const al = row.querySelector('[data-sa="align"]'); if (al) { al.classList.add('ic', 'shal', 'shrb'); al.title = s?.align ? 'Re-align: line it up with the model again' : 'Align: pick two points on the sheet, then the same two in the model'; al.innerHTML = SVG(SHI.align); al.classList.toggle('need', !s?.align);
        al.insertAdjacentHTML('afterend', '<button class="ic shrb" data-sa="go"' + (s?.align ? ' title="Go to sheet: face the sheet in 3D"' : ' disabled title="Go to sheet (align it first)"') + '>' + SVG(SHI.go) + '</button>' + '<button class="ic shrb" data-sa="twod" title="Open in 2D beside the 3D view">' + SVG(SHI.twod) + '</button>'); }
      row.querySelector('[data-sa="edit"]')?.classList.add('shrb');
    }
    /* an open sheet's options as tabs */
    for (const c of p.querySelectorAll('.shctl')) {
      if (c.querySelector('.shtabs')) continue; const secs = [...c.querySelectorAll(':scope > .shsec')]; if (secs.length < 2) continue;
      secs.forEach((s, i) => { if (!s.dataset.sht) s.dataset.sht = 'x' + i; s.querySelector(':scope > b')?.classList.add('shsech'); });
      const t = document.createElement('div'); t.className = 'seg2 shtabs'; t.innerHTML = secs.map(s => '<button data-sht="' + esc(s.dataset.sht) + '">' + esc(s.querySelector(':scope > b')?.textContent || 'More') + '</button>').join('');
      c.prepend(t); c.dataset.sht = secs.some(s => s.dataset.sht === shTab) ? shTab : secs[0].dataset.sht;
      t.querySelectorAll('[data-sht]').forEach(b => b.classList.toggle('on', b.dataset.sht === c.dataset.sht));
    }
  } catch (err) { console.error('sheets layout', err); }
  return r;
}

let SH_DISC_OPTS;

function wire_sheets_panel_7() {
  SH_DISC_OPTS = [['', 'Auto (from the sheet number)'], ...Object.entries(DISC).filter(([k], i, a) => a.findIndex(x => x[1] === DISC[k]) === i)];
  renderSheets = renderSheets_5;
  $('p-sheets').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.sa === 'edit') { /* ⋯ opens the sheet on its Info tab */
      e.stopPropagation(); const s = sheetOf(t); if (!s) return;
      shTab = 'info'; store.set('shTab', shTab);
      if (sheetOpen !== s.id) { t.closest('.shrow')?.querySelector('[data-sa="open"]')?.click(); } else renderSheets();
      return;
    }
    if (t.dataset.sa === 'esave') { const d = $('shdisc'); shDiscPending = d ? d.value : null; }
  }, true);
  wire_sheets_folders();
  try { renderSheets(); } catch {}
}

function discOf(s) { const f = discOf_0; const k = s?.disc; return k ? k + ' · ' + (DISC[k] || 'Other') : f(s); }

const shOpenProj = () => { try { return projOf() || active?.doc?.project || ''; } catch { return ''; } };

function renderSheets_5(...a) { const f = renderSheets_4;
  sheetEdit = sheetOpen || null; /* Info is part of the open sheet: closing the sheet closes Info too */
  const r = f(...a); const p = $('p-sheets'); if (!p || p.hidden) return r;
  try { shInfoLayout(p); } catch (e) { console.error('sheets info', e); }
  return r;
}

function shInfoLayout(p) {
  /* add: open project only, small icon */
  const tgt = $('shtarget'), cur = shOpenProj();
  if (tgt && cur) { if (![...tgt.options].some(o => o.value === cur)) tgt.insertAdjacentHTML('beforeend', '<option>' + esc(cur) + '</option>'); tgt.value = cur; }
  const drop = $('shdrop'); if (drop) drop.classList.add('shdrop-mini');
  const bar = p.querySelector('.shdd')?.parentElement;
  if (bar && !bar.querySelector('.shaddic')) {
    bar.querySelector('.shdd')?.insertAdjacentHTML('beforebegin', '<label class="ic shaddic" for="shfile" title="Add a PDF to ' + esc(cur || 'this project') + ' (or drop it on this tab)" aria-label="Add PDF">' + SVG(ICN.plus) + '</label>');
  }
  /* Info tab inside the open sheet */
  const ed = p.querySelector('.edit[data-she]'), ctl = ed && p.querySelector('.shctl[data-sh="' + CSS.escape(ed.dataset.she) + '"]');
  if (!ed || !ctl) return;
  const s = sheetDocs.find(x => x.id === ed.dataset.she); if (!s) return;
  const pl = ed.querySelector('label[for="shp"]'), ps = $('shp'); if (pl) pl.hidden = true; if (ps) ps.hidden = true;
  ed.querySelector('[data-sa="eclose"]')?.remove();
  const no = $('shno'); if (no && !$('shdisc')) no.insertAdjacentHTML('afterend', '<label for="shdisc">Discipline</label><select id="shdisc">' + SH_DISC_OPTS.map(([k, l]) => '<option value="' + k + '"' + ((s.disc || '') === k ? ' selected' : '') + '>' + esc(k ? k + ' · ' + l : l) + '</option>').join('') + '</select>');
  const sec = document.createElement('div'); sec.className = 'shsec shinfo'; sec.dataset.sht = 'info'; sec.innerHTML = '<b class="shsech">Info</b>';
  ed.classList.remove('edit'); ed.classList.add('shinfoin'); sec.append(ed);
  const foot = ctl.querySelector(':scope > .row:last-child'); foot ? foot.before(sec) : ctl.append(sec);
  let tabs = ctl.querySelector('.shtabs');
  if (!tabs) {
    const secs = [...ctl.querySelectorAll(':scope > .shsec')];
    secs.forEach(x => { if (!x.dataset.sht) { const t = (x.querySelector(':scope > b')?.textContent || '').trim().toLowerCase(); x.dataset.sht = t.startsWith('lay') ? 'lay' : t.startsWith('disp') ? 'disp' : t.startsWith('pos') ? 'pos' : 'meas'; } x.querySelector(':scope > b')?.classList.add('shsech'); });
    tabs = document.createElement('div'); tabs.className = 'seg2 shtabs';
    tabs.innerHTML = secs.filter(x => x !== sec).map(x => '<button data-sht="' + esc(x.dataset.sht) + '">' + esc(x.querySelector(':scope > b')?.textContent || 'More') + '</button>').join('');
    ctl.prepend(tabs);
  }
  if (!tabs.querySelector('[data-sht="info"]')) tabs.insertAdjacentHTML('beforeend', '<button data-sht="info">Info</button>');
  const want = [...ctl.querySelectorAll(':scope > .shsec')].some(x => x.dataset.sht === shTab) ? shTab : (ctl.dataset.sht || tabs.querySelector('[data-sht]')?.dataset.sht);
  ctl.dataset.sht = want; tabs.querySelectorAll('[data-sht]').forEach(b => b.classList.toggle('on', b.dataset.sht === want));
}

let shDiscPending = null;

/* ---------- sheet folders, like Measurements: New folder button, right-click menus, drag sheets onto a folder ---------- */
let shPop = null;

const shProjKey = () => shOpenProj() || UNSORTED;
const shEmptyFolders = () => (store.get('shFoldersE', {})[shProjKey()] || []).filter(fd => !sheetDocs.some(s => s.folder === fd && (s.project || UNSORTED) === shProjKey()));
const shSetEmpty = list => { const all = store.get('shFoldersE', {}); all[shProjKey()] = [...new Set(list)].slice(-100); store.set('shFoldersE', all); };
const shFoldersHere = () => [...new Set([...sheetDocs.filter(s => (s.project || UNSORTED) === shProjKey()).map(s => s.folder).filter(Boolean), ...shEmptyFolders()])].sort((a, b) => a.localeCompare(b, undefined, {numeric:true}));

function shPopClose() { if (shPop) shPop.hidden = true; }

function shPopAt(x, y, html) {
  if (!shPop) {
    shPop = document.createElement('div'); shPop.className = 'mkpop zpop shpop'; shPop.hidden = true; document.body.append(shPop);
    addEventListener('pointerdown', e => { if (!shPop.hidden && !shPop.contains(e.target)) shPopClose(); }, true);
    shPop.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') shPopClose(); });
  }
  shPop.innerHTML = html; shPop.hidden = false;
  const r = shPop.getBoundingClientRect(); shPop.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px'; shPop.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
  return shPop;
}

function shNewFolder(forS) {
  const p = $('p-sheets'); p.querySelector('.mknewf')?.remove();
  const box = document.createElement('div'); box.className = 'mknewf'; box.innerHTML = '<input placeholder="Folder name, then Enter" maxlength="60" aria-label="New folder name">';
  (p.querySelector('.shbar') || p.firstChild)?.after(box); const i = box.querySelector('input'); i.focus();
  let fin = false; const done = ok => { if (fin) return; fin = true; const v = i.value.trim().replace(/\s+/g, ' ').slice(0, 60); box.remove(); if (!ok || !v) return;
    shSetEmpty([...(store.get('shFoldersE', {})[shProjKey()] || []), v]); shClosed.delete(v); shOpt.group = 'folder'; store.set('shOpt', shOpt);
    if (forS) saveSheet(forS, {folder:v}); renderSheets(); toast('Folder “' + v + '” made' + (forS ? ' with ' + sheetLabel(forS) : '') + '. Drag sheets onto it.'); };
  i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
  i.addEventListener('blur', () => done(true));
}

function shRenameFolder(fd, to) {
  to = to.trim().replace(/\s+/g, ' ').slice(0, 60); if (!to || to === fd) return;
  for (const s of sheetDocs.filter(x => x.folder === fd && (x.project || UNSORTED) === shProjKey())) saveSheet(s, {folder:to});
  shSetEmpty((store.get('shFoldersE', {})[shProjKey()] || []).map(x => x === fd ? to : x)); renderSheets();
}

function shDeleteFolder(fd) {
  const ss = sheetDocs.filter(x => x.folder === fd && (x.project || UNSORTED) === shProjKey()); for (const s of ss) saveSheet(s, {folder:''});
  shSetEmpty((store.get('shFoldersE', {})[shProjKey()] || []).filter(x => x !== fd)); renderSheets(); toast('Folder “' + fd + '” removed' + (ss.length ? '; its ' + ss.length + ' sheet' + (ss.length === 1 ? '' : 's') + ' are loose again' : ''));
}

function shFolderMenu(fd, x, y) {
  const m = shPopAt(x, y, '<h4>' + SVG(SHI.fold) + ' ' + esc(fd) + '</h4><input data-shm="ren" value="' + esc(fd) + '" aria-label="Folder name" style="width:100%"><hr><button data-shm="del" class="danger">Delete folder (sheets stay)</button>');
  const i = m.querySelector('[data-shm="ren"]'); i.addEventListener('keydown', e => { if (e.key === 'Enter') { shPopClose(); shRenameFolder(fd, i.value); } });
  m.querySelector('[data-shm="del"]').onclick = () => { shPopClose(); shDeleteFolder(fd); };
}

function shSheetMenu(s, x, y) {
  const fs = shFoldersHere();
  const m = shPopAt(x, y, '<h4>' + esc(sheetLabel(s)) + '</h4><b class="mute" style="display:block;font-size:11.5px;margin:2px 8px">Move to folder</b>' +
    fs.map(fd => '<button data-shm="mv" data-f="' + esc(fd) + '">' + (s.folder === fd ? '✓ ' : '') + esc(fd) + '</button>').join('') +
    (s.folder ? '<button data-shm="mv" data-f="">Out of the folder</button>' : '') + '<button data-shm="newf">＋ New folder…</button>');
  m.addEventListener('click', e => { const b = e.target.closest('[data-shm]'); if (!b) return; shPopClose();
    if (b.dataset.shm === 'newf') return shNewFolder(s);
    if ((s.folder || '') !== b.dataset.f) { saveSheet(s, {folder:b.dataset.f}); shSetEmpty((store.get('shFoldersE', {})[shProjKey()] || [])); toast(b.dataset.f ? 'Moved to “' + b.dataset.f + '”' : 'Taken out of the folder'); }
  }, {once:true});
}

let shDragId = null;

function wire_sheets_folders() {
  const p = $('p-sheets');
  p.addEventListener('click', e => {
    const b = e.target.closest('[data-shg],#shnewf'); if (!b) return; e.stopPropagation();
    if (b.id === 'shnewf') return shNewFolder();
    const g = b.closest('.shgrp')?.dataset.g; if (g == null) return;
    if (b.dataset.shg === 'fold') { shClosed.has(g) ? shClosed.delete(g) : shClosed.add(g); store.set('shClosed', [...shClosed].slice(-200)); renderSheets(); }
    else if (b.dataset.shg === 'fmenu') { const r = b.getBoundingClientRect(); shFolderMenu(g, r.left, r.bottom + 4); }
  }, true);
  /* right-click: a sheet (move to folder), a folder (rename, delete) or empty space (new folder) */
  p.addEventListener('contextmenu', e => {
    if (e.target.closest('input,select,textarea,.shctl')) return; e.preventDefault();
    const row = e.target.closest('.shrow[data-sh]'), fd = e.target.closest('[data-shf]')?.dataset.shf;
    if (row) { const s = sheetDocs.find(x => x.id === row.dataset.sh); if (s) shSheetMenu(s, e.clientX, e.clientY); }
    else if (fd && e.target.closest('.mkfold')) shFolderMenu(fd, e.clientX, e.clientY);
    else { const m = shPopAt(e.clientX, e.clientY, '<button data-shm="newf">' + SVG(SHI.newf) + ' New folder</button>'); m.querySelector('[data-shm]').onclick = () => { shPopClose(); shNewFolder(); }; }
  });
  /* drag a sheet onto a folder; onto the loose part of the list takes it out */
  p.addEventListener('dragstart', e => { const row = e.target.closest?.('.shrow[data-sh]'); if (!row) return; shDragId = row.dataset.sh; e.dataTransfer.setData('text/x-sheet', shDragId); e.dataTransfer.effectAllowed = 'move'; row.classList.add('mkdragging'); });
  p.addEventListener('dragend', () => { shDragId = null; p.querySelectorAll('.mkdragging,.mkdrop').forEach(x => x.classList.remove('mkdragging', 'mkdrop')); });
  p.addEventListener('dragover', e => { if (!shDragId || shOpt.group !== 'folder') return; e.preventDefault(); p.querySelectorAll('.mkdrop').forEach(x => x.classList.remove('mkdrop')); (e.target.closest('[data-shf]') || p.querySelector('.shlib'))?.classList.add('mkdrop'); });
  p.addEventListener('drop', e => { if (!shDragId || shOpt.group !== 'folder') return; e.preventDefault(); const s = sheetDocs.find(x => x.id === shDragId), fd = e.target.closest('[data-shf]')?.dataset.shf || ''; shDragId = null; if (!s || (s.folder || '') === fd) return renderSheets();
    saveSheet(s, {folder:fd}); toast(fd ? 'Moved to “' + fd + '”' : 'Taken out of the folder'); });
  renderSheets = renderSheets_6;
}

function renderSheets_6(...a) { const f = renderSheets_5;
  const r = f(...a); const p = $('p-sheets'); if (!p || p.hidden) return r;
  try {
    const add = p.querySelector('.shaddic'); if (add && !$('shnewf')) add.insertAdjacentHTML('afterend', '<button class="ic shaddic" id="shnewf" title="New folder (or right-click the list)" aria-label="New folder">' + SVG(SHI.newf) + '</button>');
    p.querySelectorAll('.shrow[data-sh]').forEach(r => { r.draggable = shOpt.group === 'folder'; });
    const fo = $('shfold'); if (fo && !fo.dataset.ic) { const shut = fo.textContent.trim() === 'Open all'; fo.dataset.ic = 1; fo.classList.add('shaddic'); fo.title = shut ? 'Open all groups' : 'Close all groups'; fo.setAttribute('aria-label', fo.title); fo.innerHTML = SVG(shut ? '<path d="M8 9l4-4 4 4M8 15l4 4 4-4"/>' : '<path d="M8 4l4 4 4-4M8 20l4-4 4 4M5 12h14"/>'); }
  } catch (err) { console.error('sheet folders', err); }
  return r;
}
