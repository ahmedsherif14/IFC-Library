'use strict';
/* comments/comments.js: comments: compose, thread, pins, images */

/* ================= comments ================= */
let comments, unsubC, subFor, cFilter, anchors;

function wire_comments_comments() {
  comments = [];
  unsubC = null;
  subFor = null;
  cFilter = store.get('cfilter2', 'active');
  anchors = [];
  $('p-cmts').addEventListener('input', e => { const k = e.target.dataset.draft; if (k) drafts[k] = e.target.value; });
  $('p-cmts').addEventListener('paste', e => { const k = e.target.dataset?.draft; if (!k) return; const fs = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); addDraftImgs(k, fs); } });
  $('p-cmts').addEventListener('change', e => {
    if (e.target.id === 'cfil') { cFilter = e.target.value; store.set('cfilter2', cFilter); renderComments(); }
    if (e.target.dataset.ipick) addDraftImgs(e.target.dataset.ipick, e.target.files);
  });
  $('p-cmts').addEventListener('click', async e => {
    const t = e.target.closest('button,[data-big],a') || e.target, c = comments.find(x => x.id === (t.dataset.go || t.dataset.c || t.dataset.del || t.dataset.edit || t.dataset.reply || t.dataset.esave || t.dataset.rsend || t.dataset.ecancel || t.dataset.rcancel));
    if (t.dataset.big) return lightbox(t.dataset.big);
    if (t.dataset.irm) { const [k, i] = t.dataset.irm.split(':'); const p = draftImgs[k]?.splice(+i, 1)[0]; if (p?.blob) URL.revokeObjectURL(p.url); return renderComments(); }
    if (t.dataset.isnap) { const k = t.dataset.isnap, b = await captureCanvas('image/jpeg', 0.92); if (b) addDraftImgs(k, [new File([b], 'view-snapshot.jpg', {type:'image/jpeg'})]); return; }
    if (t.dataset.edit && c) { cEdit = c.id; cReply = null; return renderComments(); }
    if (t.dataset.reply && c) { cReply = c.id; cEdit = null; renderComments(); $('rp-' + c.id)?.focus(); return; }
    if (t.dataset.ecancel) { clearDraft('e' + t.dataset.ecancel); cEdit = null; return renderComments(); }
    if (t.dataset.rcancel) { clearDraft('r' + t.dataset.rcancel); cReply = null; return renderComments(); }
    if (t.dataset.esave && c && ensureDb()) {
      const k = 'e' + c.id, text = (drafts[k] ?? c.text).trim(); t.disabled = true;
      try {
        const images = await uploadDraftImgs(k), upd = {text, images, ...issRead('ie' + c.id + '-'), editedAt:nowISO(), mentions:[...new Set([...cmtMentions(text, c.project), ...threadOf(c).flatMap(m => cmtMentions(m.text, c.project))])]};
        if ($('edsel-' + c.id)?.checked) { const cL = cmtModel(c) || active; const ids = [...sel].map(parseKey).filter(x => x.L === cL).map(x => x.id); upd.elements = ids.slice(0, 500).map(id => { const l = lineOf(cL, id); return {id, guid:val(l.GlobalId), name:val(l.Name), cls:ifcClass(cL, id)}; }); upd.elementCount = ids.length; upd.version = cL.n; const lo = cmtLocFor(cL, ids); if (lo) upd.loc = lo; }
        if ($('edmk-' + c.id)?.checked) { upd.markups = markupData(); upd.camera = {pos:camera.position.toArray(), target:controls.target.toArray(), ortho}; }
        if ($('edsk-' + c.id)?.checked) upd.sketch = skData(); else if ($('edskx-' + c.id)?.checked) upd.sketch = null;
        const removed = (c.images || []).filter(i => !images.some(x => x.assetId === i.assetId));
        await db.doc('comments/' + c.id).update(upd);
        if (assets) for (const i of removed) await assets.delete(i.assetId).catch(() => {});
        cmtSeen(c.id); clearDraft(k); cEdit = null; toast('Comment #' + c.n + ' updated'); renderComments();
      } catch (err) { t.disabled = false; toast('Could not save: ' + err.message); }
      return;
    }
    if (t.dataset.rsend && c && ensureDb()) {
      const k = 'r' + c.id, text = (drafts[k] || '').trim(); if (!text && !(draftImgs[k] || []).length) return $('rp-' + c.id)?.focus();
      t.disabled = true;
      try {
        const images = await uploadDraftImgs(k), msg = {by:'you', text, at:nowISO(), ...(cmtMeName ? {who:cmtMeName} : {}), ...(images.length ? {images} : {})}, ment = [...new Set([...(c.mentions || []), ...cmtMentions(text, c.project)])];
        const upd = {thread:[...(c.thread || []), msg], ...(ment.length ? {mentions:ment} : {})}; if (t.dataset.reopen) { upd.status = 'open'; upd.reopenedAt = nowISO(); }
        await db.doc('comments/' + c.id).update(upd);
        cmtSeen(c.id); clearDraft(k); cReply = null; toast(t.dataset.reopen ? 'Sent — comment reopened for Claude' : 'Reply added'); renderComments();
      } catch (err) { t.disabled = false; toast('Could not send: ' + err.message); }
      return;
    }
    if (t.id === 'ccopy') {
      const open = comments.filter(c => statusOf(c) === 'open');
      const multi = new Set(open.map(c => c.modelId)).size > 1;
      const txt = 'IFC Library review — ' + (multi ? 'models: ' + [...new Set(open.map(c => '"' + (c.modelName || '') + '" (library id: ' + c.modelId + ')'))].join(', ') : '"' + active.doc.name + '" V' + active.n + ' (project: ' + (active.doc.project || UNSORTED) + ', library id: ' + active.doc.id + ')') + '\nPlease apply these open comments, save the result as a new version of ' + (multi ? 'each model' : 'this model') + ', and mark each comment as resolved (pending my review):\n' +
        open.map(c => { const th = threadOf(c); return '\n#' + c.n + (multi ? ' on "' + (c.modelName || '') + '"' : '') + ': ' + c.text + (c.sketch?.strokes?.length ? '\n   (has a markup drawing on its saved view)' : '') + (cmtLocText(c) ? '\n   Location: ' + cmtLocText(c) : '') + '\n   ' + issText(c) + (c.assignee ? ', assigned to ' + c.assignee : '') + ((c.images || []).length ? '\n   (' + c.images.length + ' image(s) attached in the library)' : '') + (th.length ? '\n   Thread: ' + th.map(m => (m.by === 'claude' ? 'Claude' : 'Me') + ': ' + m.text).join(' | ') : '') + '\n   Elements: ' + (c.elements || []).slice(0, 40).map(x => (x.name || x.cls) + ' [' + x.cls + '] GUID ' + x.guid).join('; ') + ((c.elementCount || 0) > 40 ? ' … (' + c.elementCount + ' total in the library)' : ''); }).join('\n');
      try { await navigator.clipboard.writeText(txt); toast('Copied — paste it into any chat'); } catch { const o = $('cout'); o.hidden = false; o.value = txt; o.select(); toast('Select and copy the text below'); }
    } else if (t.dataset.go && c) showComment(c);
    else if (t.dataset.ver) { const vL = (c && cmtModel(c)) || active; if (vL) switchVersion(vL, +t.dataset.ver); }
    else if (t.dataset.to && c && ensureDb()) { try { await db.doc('comments/' + c.id).update(t.dataset.to === 'closed' ? {status:'closed', closedAt:nowISO()} : {status:'open', reopenedAt:nowISO()}); } catch (err) { toast(err.message); } }
    else if (t.dataset.del && c && ensureDb()) { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Click again'; return; } try { await db.doc('comments/' + c.id).delete(); if (assets) for (const i of [...(c.images || []), ...(c.thread || []).flatMap(m => m.images || [])]) await assets.delete(i.assetId).catch(() => {}); } catch (err) { toast(err.message); } }
  });
  $('lbx').onclick = () => $('lb').close();
  $('lb').addEventListener('click', e => { if (e.target === $('lb')) $('lb').close(); });
  $('pins').addEventListener('click', e => { const a = anchors[+e.target.dataset.i]; if (a) showComment(a.c); });
}

const statusOf = c => c.status === 'done' ? 'closed' : c.status === 'resolved' ? 'review' : (c.status || 'open');

const ST = {open:'Open', review:'Resolved by Claude — needs your review', closed:'Closed'};

function subscribeComments() {
  const ids = [...new Set(views.filter(v => v.role === 'view' && v.doc.id).map(v => v.doc.id))].sort(), id = ids.join(',') || null; if (id === subFor) return renderComments();
  subFor = id; unsubC?.(); unsubC = null; comments = []; renderComments(); computeAnchors();
  if (!db || !id) return;
  const per = new Map(), order = new Map(ids.map((x, i) => [x, i])), uns = [];
  const merge = () => { comments = [...per.values()].flat().sort((a,b) => (order.get(a.modelId) ?? 0) - (order.get(b.modelId) ?? 0) || (a.n||0) - (b.n||0)); renderComments(); computeAnchors(); cmtLocFill(); issClashSync(); ruleRun(); };
  for (const mid of ids) uns.push(db.collection('comments').where('modelId', '==', mid).onSnapshot(s => { per.set(mid, s.docs.map(x => ({id:x.id, ...x.data()}))); merge(); },
    err => { $('p-cmts').innerHTML = '<p class="mute">Could not load comments: ' + esc(err.message) + '</p>'; }));
  unsubC = () => uns.forEach(u => u?.());
}

let pendingImgs = [];

function compose() {
  if (!sel.size) return toast('Select elements first');
  /* the comment goes on the active model, or, when none of its items are selected, on the library model with the most selected items */
  const per = new Map(); for (const k of sel) { const M = parseKey(k).L; if (M?.doc?.id) per.set(M, (per.get(M) || 0) + 1); }
  const L = per.has(active) ? active : [...per].sort((x, y) => y[1] - x[1])[0]?.[0];
  if (!L) return toast('Comments need a model saved in the library');
  const keys = [...sel].filter(k => parseKey(k).L === L), dropped = sel.size - keys.length;
  if (dropped) toast(dropped + ' selected elements belong to other models and are left out');
  const skN = R3.sk.strokes.length && !R3.sk.hiddenByMove ? R3.sk.strokes.length : 0;
  composing = true; pendingImgs = [];
  const ids = keys.map(k => parseKey(k).id);
  $('p-props').innerHTML = '<h3>New comment on ' + ids.length + (ids.length === 1 ? ' element' : ' elements') + ' · ' + esc(labelOf(L)) + '</h3><p class="mute">' + esc(ids.slice(0,6).map(id => nameOf(L, id)).join(', ') + (ids.length > 6 ? '…' : '')) + '</p>' +
    '<textarea id="ctext" rows="4" placeholder="What should change? Paste screenshots straight in here."></textarea><div class="thumbs thumbs-drop" id="cimgs"></div>' +
    '<div class="row"><label class="f" for="cimgf" style="text-decoration:underline;cursor:pointer;font-size:14px">Add images</label><input id="cimgf" type="file" accept="image/*" multiple hidden><button id="csnap">Snapshot view</button></div>' +
    (skN ? '<label class="cls"><input type="checkbox" id="csk" checked><span>Include the markup drawn on the view (' + skN + ' mark' + (skN === 1 ? '' : 's') + ')</span></label>' : '') +
    '<div data-iproj="' + esc(L.doc.project || UNSORTED) + '">' + issFieldsHtml('ci', null, L.doc.project) + '</div>' +
    '<div class="row" style="margin-top:6px"><span class="mute">Assign to</span><select id="casg" style="width:auto">' + issAsgOptions('', L.doc.project) + '</select></div>' +
    '<div class="row" style="margin-top:8px"><button id="csave" class="on">Save comment</button><button id="cno">Cancel</button></div>';
  $('ctext').focus();
  const drawImgs = () => { $('cimgs').innerHTML = pendingImgs.map((p,i) => '<div class="t"><img src="' + p.url + '" alt="Attachment ' + (i+1) + '" data-big="' + i + '"><button data-rm="' + i + '" aria-label="Remove image">✕</button></div>').join(''); };
  const addImgs = files => { for (const f of files) if (/^image\//.test(f.type) && f.size < 32*1024*1024 && pendingImgs.length < 12) pendingImgs.push({blob:f, url:URL.createObjectURL(f), name:f.name || 'image.png'}); drawImgs(); };
  $('cimgf').onchange = e => addImgs(e.target.files);
  $('ctext').addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); addImgs(fs); } });
  $('cimgs').parentElement.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  $('cimgs').parentElement.addEventListener('drop', e => { const fs = [...(e.dataTransfer?.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); e.stopPropagation(); addImgs(fs); } });
  $('cimgs').onclick = e => { const r = e.target.dataset.rm, b = e.target.dataset.big; if (r != null) { URL.revokeObjectURL(pendingImgs[r].url); pendingImgs.splice(+r, 1); drawImgs(); } else if (b != null) lightbox(pendingImgs[b].url); };
  $('csnap').onclick = async () => { const b = await captureCanvas('image/jpeg', 0.92); if (b) addImgs([new File([b], 'view-snapshot.jpg', {type:'image/jpeg'})]); };
  $('cno').onclick = () => { composing = false; pendingImgs.forEach(p => URL.revokeObjectURL(p.url)); renderProps(); };
  $('csave').onclick = async () => {
    const text = $('ctext').value.trim(); if (!text && !pendingImgs.length) return $('ctext').focus(); if (!ensureDb()) return;
    if (pendingImgs.length && !assets) return toast('Images need edit access');
    $('csave').disabled = true;
    try {
      const images = [];
      for (const p of pendingImgs) { const a = await assets.upload(p.blob); images.push({assetId:a.id, name:p.name}); }
      const els = ids.slice(0, 500).map(id => { const l = lineOf(L, id); return {id, guid:val(l.GlobalId), name:val(l.Name), cls:ifcClass(L, id)}; });
      const n = cmtNextN(L.doc.id), nid = uid('c-'), ment = cmtMentions(text, L.doc.project);
      await db.doc('comments/' + nid).set({modelId:L.doc.id, modelName:L.doc.name || '', project:L.doc.project || UNSORTED, version:L.n, fileName:L.ver.fileName || '', n, text, status:'open', images, elements:els, elementCount:ids.length,
        camera:{pos:camera.position.toArray(), target:controls.target.toArray(), ortho}, markups:markupData(), ...(sections.length ? {sections:sxPack()} : {}), ...(cmtLocFor(L, ids) ? {loc:cmtLocFor(L, ids)} : {}), ...cmtVisFor(L), ...($('csk')?.checked ? {sketch:skData()} : {}), ...($('casg')?.value ? issAsgVal($('casg').value) : {}), ...issRead('ci'), ...(cmtMeName ? {byName:cmtMeName} : {}), ...(ment.length ? {mentions:ment} : {}), createdAt:nowISO()}); cmtSeen(nid);
      composing = false; pendingImgs.forEach(p => URL.revokeObjectURL(p.url)); pendingImgs = []; renderProps(); tab('cmts'); toast('Comment #' + n + ' saved');
    } catch (err) { $('csave').disabled = false; toast('Could not save: ' + err.message); }
  };
}

/* comment threads: thread:[{by:'you'|'claude', text, at, images?}] — legacy `reply` shows as Claude's first message */
let cEdit = null, cReply = null;

const drafts = {}, draftImgs = {};

function threadOf(c) {
  const th = [...(c.thread || [])];
  if (c.reply && !th.some(m => m.by === 'claude' && m.text === c.reply)) th.unshift({by:'claude', text:c.reply, at:c.resolvedAt, v:c.resolvedIn});
  return th.sort((a,b) => String(a.at || '').localeCompare(String(b.at || '')));
}

const thumbHtml = (imgs, rm) => imgs.length ? '<div class="thumbs">' + imgs.map((i, k) => '<div class="t"><img src="' + (i.url || '/_blob/' + i.assetId) + '" alt="' + esc(i.name || 'Image') + '" data-big="' + (i.url || '/_blob/' + i.assetId) + '" loading="lazy">' + (rm ? '<button data-irm="' + rm + ':' + k + '" aria-label="Remove image">✕</button>' : '') + '</div>').join('') + '</div>' : '';

function imgPickerHtml(key) { return thumbHtml(draftImgs[key] || [], key) + '<div class="row"><label class="f" style="text-decoration:underline;cursor:pointer;font-size:13px" for="ip-' + key + '">Add images</label><input id="ip-' + key + '" data-ipick="' + key + '" type="file" accept="image/*" multiple hidden><button data-isnap="' + key + '" style="min-height:28px;font-size:12px;padding:2px 8px">Snapshot view</button><span class="mute" style="font-size:12px">or paste</span></div>'; }

function addDraftImgs(key, files) { const a = draftImgs[key] ||= []; for (const f of files) if (/^image\//.test(f.type) && f.size < 32*1024*1024 && a.length < 12) a.push({blob:f, url:URL.createObjectURL(f), name:f.name || 'image.png'}); renderComments(); }

async function uploadDraftImgs(key) { const out = []; for (const p of draftImgs[key] || []) { if (p.assetId) { out.push({assetId:p.assetId, name:p.name}); continue; } if (!assets) throw new Error('Images need edit access'); const a = await assets.upload(p.blob); out.push({assetId:a.id, name:p.name}); } return out; }

function clearDraft(key) { (draftImgs[key] || []).forEach(p => p.blob && URL.revokeObjectURL(p.url)); delete draftImgs[key]; delete drafts[key]; }

function lightbox(src) { $('lbimg').src = src; $('lb').showModal(); }

/* level and rooms of a comment's items (model/rooms.js locOf): the most common level, the rooms they touch (up to 8);
   null while the rooms are still being worked out */
function cmtLocFor(L, ids) {
  if (!L?.loc?.ready || typeof locOf !== 'function') return null;
  const lv = new Map(), rooms = new Set();
  for (const id of ids.slice(0, 2000)) { const o = locOf(L, id); if (!o) continue; if (o.level) lv.set(o.level, (lv.get(o.level) || 0) + 1); for (const r of o.rooms) rooms.add(r); }
  return {level:[...lv].sort((a, b) => b[1] - a[1])[0]?.[0] || '', rooms:[...rooms].slice(0, 8)};
}

const cmtLocText = c => c?.loc ? [c.loc.level, ...(c.loc.rooms || []).slice(0, 3)].filter(Boolean).join(' · ') + ((c.loc.rooms || []).length > 3 ? ' +' + (c.loc.rooms.length - 3) : '') : '';

/* a sheet pin's point in the model (as its pin is placed), tried a little above the sheet's plane too; null when outside every room */
function cmtLocSheet(c) {
  const sh = sheetDocs.find(x => x.id === c.sheet?.id); if (!sh?.align || typeof locAtPoint !== 'function' || !anchor) return null;
  const p = new THREE.Vector3(c.sheet.x, -c.sheet.y, 0).applyMatrix4(sheetWorld(sh.align, 0.05));
  for (const dy of [0, 0.5, 1.2, -0.5]) { const r = locAtPoint(p.clone().add(new THREE.Vector3(0, dy, 0))); if (r) return {level:r.level, rooms:r.rooms.slice(0, 8)}; }
  return null;
}

/* older comments: once a model's rooms are known, store level and rooms on its comments that have none (once per session) */
const cmtLocTried = new Set();

async function cmtLocFill() {
  if (!db || !allCmts?.length) return;
  for (const c of allCmts) {
    if (c.loc || cmtLocTried.has(c.id)) continue;
    const L = cmtModel(c); if (!L?.loc?.ready) continue;
    let lo = null;
    if ((c.elements || []).length) {
      const G = guidMap(L), ids = c.elements.map(x => G.get(x.guid)?.key).filter(Boolean).map(k => parseKey(k).id); if (ids.length) lo = cmtLocFor(L, ids);
    } else if (c.sheet) lo = cmtLocSheet(c);   /* a pin on a PDF sheet: the room its point falls in */
    else continue;
    cmtLocTried.add(c.id); if (!lo) continue;
    try { await db.doc('comments/' + c.id).update({loc:lo}); } catch (err) { console.warn('comment location', err.message); return; }
  }
}

/* the next comment number on one model (numbers count per model, also when several models are open) */
const cmtNextN = mid => Math.max(nextN(mid), comments.filter(c => c.modelId === mid).reduce((m, c) => Math.max(m, c.n || 0), 0) + 1);

const cmtModel = c => views.find(v => v.role === 'view' && v.doc.id === c.modelId) || null;

const cmtMulti = () => new Set(views.filter(v => v.role === 'view' && v.doc.id).map(v => v.doc.id)).size > 1;

function keysForComment(c) {
  const L = cmtModel(c); if (!L) return []; const G = guidMap(L);
  return (c.elements || []).map(x => G.get(x.guid)?.key).filter(Boolean);
}

const pv = new THREE.Vector3();

function drawPins() {
  if (!anchors.length) return; const w = cv.clientWidth, h = cv.clientHeight, els = $('pins').children;
  anchors.forEach((a,i) => { const el = els[i]; if (!el) return; pv.copy(a.p).project(camera); const off = pv.z > 1 || clipped(a.p); el.style.display = off ? 'none' : ''; if (!off) { el.style.left = ((pv.x+1)/2*w).toFixed(1) + 'px'; el.style.top = ((1-pv.y)/2*h).toFixed(1) + 'px'; } });
}

/* recolour when comments change, if the profile depends on them */
function renderComments() {
  const act = comments.filter(c => statusOf(c) !== 'closed'), rv = comments.filter(c => statusOf(c) === 'review');
  $('cmtn').textContent = act.length ? ' ' + act.length : ''; cmtBadge();
  const p = $('p-cmts');
  if (!active?.doc.id) p.innerHTML = '<p class="mute">Open a library model to review it with comments.</p>';
  else {
    const focusId = document.activeElement?.id, caret = document.activeElement?.selectionStart;
    const f = {active:c => statusOf(c) !== 'closed', open:c => statusOf(c) === 'open', review:c => statusOf(c) === 'review', closed:c => statusOf(c) === 'closed', mine:cmtMine, all:() => true}[cFilter] || (() => true);
    const list = comments.filter(f), opt = (v,l) => '<option value="' + v + '"' + (cFilter === v ? ' selected' : '') + '>' + l + '</option>';
    p.innerHTML = '<p class="mute" style="margin:0 0 6px">' + esc(cmtMulti() ? (curCoord()?.name || 'All models in the view') : labelOf(active)) + (rv.length ? ' · <b style="color:var(--ink)">' + rv.length + ' awaiting your review</b>' : '') + '</p>' +
      '<div class="row"><select id="cfil" aria-label="Filter comments" style="flex:1 1 120px">' + opt('active','Open + to review') + opt('open','Open') + opt('review','To review') + opt('closed','Closed') + opt('mine', 'Mine' + (cmtMeName ? ' (' + esc(cmtMeName) + ')' : ': pick your name')) + opt('all','All') + '</select><button id="ccopy"' + (comments.some(c => statusOf(c) === 'open') ? '' : ' disabled') + '>Copy for Claude</button></div>' + cmtTeamHtml() +
      (list.length ? list.map(c => {
        const s = statusOf(c), id = esc(c.id), imgs = (c.images || []).filter(i => safeId(i.assetId)), th = threadOf(c);
        let h = '<div class="cm ' + s + '" id="cm-' + id + '"><div class="hd"><span class="no">' + (c.n||'?') + '</span>' + cmtNewTag(c) + '<span>' + (cmtMulti() ? '<b>' + esc(c.modelName || '') + '</b> · ' : '') + esc(fmtDate(c.createdAt)) + (c.version ? ' · on V' + c.version : '') + ' · ' + (c.elementCount || c.elements?.length || 0) + ' el.' + ((c.markups || []).length ? ' · ' + c.markups.length + ' meas.' : '') + (c.sketch?.strokes?.length ? ' · markup' : '') + (c.editedAt ? ' · edited' : '') + (c.assignee ? ' · → ' + esc(c.assignee) : '') + (c.sheet ? ' · on sheet ' + esc(c.sheet.number || c.sheet.name || '') : '') + '</span><span class="st ' + s + '" style="margin-left:auto">' + (s === 'review' ? 'To review' : ST[s]) + '</span></div>' + (c.attn ? '<div class="cmattn" style="margin:3px 0 0 26px"><span class="isst late">Needs attention</span> <span class="mute" style="font-size:12px">' + esc(c.attn.why || '') + '</span> <button class="ic" data-attnok="' + id + '" title="Clear the flag">Done</button></div>' : '') + (cmtLocText(c) || issTags(c) ? '<div class="mute cmloc" style="font-size:12px;margin:3px 0 0 26px;display:flex;flex-wrap:wrap;gap:4px;align-items:center">' + (issTags(c) ? '<span class="isstags" style="margin:0">' + issTags(c) + '</span>' : '') + (cmtLocText(c) ? '<span title="Level and rooms of its items">' + esc(cmtLocText(c)) + '</span>' : '') + '</div>' : '');
        if (cEdit === c.id) {
          const k = 'e' + c.id; if (!draftImgs[k]) draftImgs[k] = imgs.map(i => ({assetId:i.assetId, name:i.name}));
          const selN = [...sel].filter(x => parseKey(x).L === (cmtModel(c) || active)).length;
          h += '<textarea id="ed-' + id + '" data-draft="' + k + '" rows="4">' + esc(drafts[k] ?? c.text) + '</textarea>' + imgPickerHtml(k) +
            issFieldsHtml('ie' + id + '-', c, c.project) +
            '<label class="cls"><input type="checkbox" id="edsel-' + id + '"' + (selN ? '' : ' disabled') + '><span>Replace elements with current selection' + (selN ? ' (' + selN + ')' : ' — select elements first') + '</span></label>' +
            '<label class="cls"><input type="checkbox" id="edmk-' + id + '"><span>Replace measurements and camera with the current ones (' + markups.length + ' meas.)</span></label>' +
            (R3.sk.strokes.length && !R3.sk.hiddenByMove ? '<label class="cls"><input type="checkbox" id="edsk-' + id + '"><span>Replace the markup with the one drawn on the view (' + R3.sk.strokes.length + ' mark' + (R3.sk.strokes.length === 1 ? '' : 's') + ')</span></label>' : '') +
            (c.sketch?.strokes?.length ? '<label class="cls"><input type="checkbox" id="edskx-' + id + '"><span>Remove the markup from this comment</span></label>' : '') +
            '<div class="row"><button class="on" data-esave="' + id + '">Save changes</button><button data-ecancel="' + id + '">Cancel</button></div>';
        } else {
          h += '<p>' + cmtMentionHtml(c.text, c.mentions) + '</p>' + thumbHtml(imgs) + cmtVerHtml(c);
        }
        if (th.length) h += '<div class="thread">' + th.map(m => '<div class="msg ' + (m.by === 'claude' ? 'cl' : 'me') + '"><div class="who">' + (m.by === 'claude' ? 'Claude' + (m.v ? ' · V' + m.v : '') : m.by === 'rule' ? 'Automation' : esc(m.who || 'You')) + (m.at ? ' · ' + esc(fmtDate(m.at)) : '') + '</div><div>' + cmtMentionHtml(m.text, c.mentions) + '</div>' + thumbHtml((m.images || []).filter(i => safeId(i.assetId))) + '</div>').join('') + '</div>';
        if (cReply === c.id) {
          const k = 'r' + c.id;
          h += '<textarea id="rp-' + id + '" data-draft="' + k + '" rows="3" placeholder="' + (s === 'review' ? 'What still needs to change? Sending reopens it for Claude.' : 'Add a note for Claude') + '">' + esc(drafts[k] || '') + '</textarea>' + imgPickerHtml(k) +
            '<div class="row">' + (s === 'review' ? '<button class="on" data-rsend="' + id + '" data-reopen="1">Send &amp; reopen</button><button data-rsend="' + id + '">Add note only</button>' : '<button class="on" data-rsend="' + id + '">Send</button>') + '<button data-rcancel="' + id + '">Cancel</button></div>';
        }
        if (cEdit !== c.id) h += '<div class="row"><button data-go="' + id + '">Show</button>' +
          (s === 'open' ? '<button data-edit="' + id + '">Edit</button><button data-reply="' + id + '">Reply</button><button data-to="closed" data-c="' + id + '">Close</button>'
            : s === 'review' ? '<button class="on" data-to="closed" data-c="' + id + '">Accept &amp; close</button><button data-reply="' + id + '">Reply</button>' + (c.resolvedIn && c.resolvedIn !== active.n ? '<button data-ver="' + c.resolvedIn + '" data-c="' + id + '">View V' + c.resolvedIn + '</button>' : '') + '<button data-to="open" data-c="' + id + '">Reopen</button>'
            : '<button data-to="open" data-c="' + id + '">Reopen</button>') +
          asgSelect(c) + '<button data-clink="' + id + '" title="Copy a link that opens this comment">Link</button><button class="danger" data-del="' + id + '">Delete</button></div>';
        return h + '</div>'; }).join('')
        : '<p class="mute">' + (comments.length ? 'Nothing in this filter.' : 'No comments yet. Select elements and press Comment (C).') + '</p>') +
      '<textarea id="cout" rows="6" hidden readonly aria-label="Text for Claude"></textarea>';
    if (focusId && $(focusId)) { const el = $(focusId); el.focus(); try { if (caret != null) el.setSelectionRange(caret, caret); } catch {} }
  }
  if (lookUses('Comment status')) scheduleLooks();
  tryPendingCmt();
  if (!$('p-more').hidden && moreSec === 'dash') renderMore();
}

function computeAnchors() {
  anchors = [];
  for (const c of comments) {
    const s = statusOf(c); if (s === 'closed') continue;
    const b = new THREE.Box3(); for (const k of keysForComment(c)) { const m = meshByKey.get(k); if (m?.visible) b.union(m.userData.wb); }
    if (!b.isEmpty()) anchors.push({c, s, p:new THREE.Vector3((b.min.x+b.max.x)/2, b.max.y, (b.min.z+b.max.z)/2)});
  }
  $('pins').innerHTML = anchors.map((a,i) => '<button class="pin' + (a.s === 'review' ? ' rv' : '') + '" data-i="' + i + '" title="' + esc((a.s === 'review' ? '[To review] ' : '') + (a.c.text || '').slice(0,120)) + '">' + (a.c.n||'?') + '</button>').join('');
  if (!active || !anchor) return; const have = new Set(anchors.map(a => a.c.id)); let add = 0;
  for (const c of comments) { if (have.has(c.id) || !c.sheet || statusOf(c) === 'closed') continue; const s = sheetDocs.find(x => x.id === c.sheet.id); if (!s?.align) continue;
    anchors.push({c, s:statusOf(c), p:new THREE.Vector3(c.sheet.x, -c.sheet.y, 0).applyMatrix4(sheetWorld(s.align, 0.05))}); add++; }
  if (add) $('pins').innerHTML = anchors.map((a,i) => '<button class="pin' + (a.s === 'review' ? ' rv' : '') + '" data-i="' + i + '" title="' + esc((a.s === 'review' ? '[To review] ' : '') + (a.c.text || '').slice(0,120)) + '">' + (a.c.n||'?') + '</button>').join('');
}

/* a comment that carries a markup shows it on the view once the camera is there */
function showComment(c) {
  if (c.sheet) sbShowComment(c);
  if (!(c.elements || []).length && c.sheet && !c.camera?.pos) { tab('cmts'); $('cm-' + c.id)?.scrollIntoView({block:'nearest'}); }
  else {
    if (c.markups?.length) { setMarkups(c.markups); toast('Showing the measurements saved with comment #' + c.n); }
    if (Array.isArray(c.sections) && c.sections.length) sxViewApply(c.sections);   /* the section set saved with it (or read from BCF) */
    cmtVisShow(c); setSel(keysForComment(c));
    if (c.camera?.pos && c.camera.ortho != null) { if (projMode === 'auto') setOrtho(c.camera.ortho); else setProj(c.camera.ortho ? 'ortho' : 'persp', true); }
    if (c.camera?.pos) flyTo(new THREE.Vector3(...c.camera.pos), new THREE.Vector3(...c.camera.target)); else fitSel();
    tab('cmts'); $('cm-' + c.id)?.scrollIntoView({block:'nearest'});
  }
  if (cmtUnread(c)) { cmtSeen(c.id); renderComments(); }
  if (!skShow(c.sketch, 'comment #' + (c.n || '?')) && /^comment #/.test(R3.sk.fromView || '')) { R3.sk.strokes = []; R3.sk.fromView = null; R3.sk.hiddenByMove = false; r3SkDraw(); r3Rerender('sketch'); }
}


/* what was hidden or isolated in the comment's model when it was written (GlobalIds), so the view opens the same way and BCF gets its visibility exceptions */
function cmtVisFor(L) {
  const g = set => { const out = []; for (const k of set) { const {L:M, id} = parseKey(k); if (M !== L) continue; const x = val(lineOf(L, id).GlobalId); if (x) out.push(x); if (out.length >= 3000) break; } return out; };
  const h = g(hidden), iso = isoSet ? g(isoSet) : null;
  return h.length || iso ? {vis:{hidden:h, iso}} : {};
}

function cmtVisShow(c) {
  const L = cmtModel(c); if (!L || (!c.vis && !cmtVisShow.on)) return;
  for (const k of [...hidden]) if (parseKey(k).L === L) hidden.delete(k);
  if (isoSet && [...isoSet].some(k => parseKey(k).L === L)) isoSet = null;
  cmtVisShow.on = !!c.vis;
  if (c.vis) { const G = guidMap(L), keys = gs => (gs || []).map(x => G.get(x)?.key).filter(Boolean);
    for (const k of keys(c.vis.hidden)) hidden.add(k); if (c.vis.iso) isoSet = new Set(keys(c.vis.iso)); }
  applyVis();
}
