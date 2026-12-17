'use strict';
/* comments/bcf.js: BCF import / export */

/* ---------- BCF 2.1 export / import ---------- */
const xmlEsc = s => String(s ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

function hashGuid(s) { // stable UUID-shaped id from a string
  const h = [0x811c9dc5, 0x01000193, 0x6b43a9b5, 0x2f8a6c1d].map((seed, k) => { let x = seed ^ (k * 0x9e3779b9); for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; x ^= x >>> 13; } return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-' + ((parseInt(h[16], 16) & 3) | 8).toString(16) + h.slice(17, 20) + '-' + h.slice(20, 32);
}

/* the 3D view is Y-up and shifted by the first model's coordination matrix (anchor); BCF uses the IFC file's own Z-up coordinates */
const ifcUp = v => new THREE.Vector3(v.x, -v.z, v.y), ifcDown = v => new THREE.Vector3(v.x, v.z, -v.y);

const W2I = p => ifcUp(anchor ? toIfc(p) : p), I2W = p => { const q = ifcDown(p); return anchor ? q.applyMatrix4(anchor) : q; };

const D2I = d => ifcUp(anchor ? dirToIfc(d) : d), I2Wd = d => { const q = ifcDown(d); return anchor ? q.transformDirection(anchor) : q.normalize(); };

const xyz = (tag, v) => '<' + tag + '><X>' + v.x.toFixed(6) + '</X><Y>' + v.y.toFixed(6) + '</Y><Z>' + v.z.toFixed(6) + '</Z></' + tag + '>';

const BCF_ST = s => s === 'closed' ? 'Closed' : s === 'review' ? 'Resolved' : 'Open';

async function imgToBytes(src, type = 'image/png', max = 1600, q = 0.85) {
  const r = await fetch(src); if (!r.ok) throw new Error('image ' + r.status); const bmp = await createImageBitmap(await r.blob());
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width*k)); c.height = Math.max(1, Math.round(bmp.height*k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  const b = await new Promise(res => c.toBlob(res, type, q)); return {bytes:new Uint8Array(await b.arrayBuffer()), w:c.width, h:c.height};
}

async function exportBcf(list) {
  if (!list.length) return toast('No comments in this list');
  const files = {'bcf.version':strU8('<?xml version="1.0" encoding="UTF-8"?>\n<Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>')}; let n = 0;
  const msg = $('bcfmsg'); if (msg) msg.textContent = 'Preparing ' + list.length + ' topics…';
  const cam0 = {p:camera.position.clone(), t:controls.target.clone()}, sel0 = [...sel]; let moved = false;
  try {
  for (const c of list) {
    const tg = hashGuid(c.id), vg = hashGuid(c.id + ':vp'), s = statusOf(c), th = threadOf(c), who = 'IFC Library';
    let snap = ''; const img = (c.images || []).find(i => safeId(i.assetId));
    if (img) { try { files[tg + '/snapshot.png'] = (await imgToBytes('/_blob/' + img.assetId)).bytes; snap = '<Snapshot>snapshot.png</Snapshot>'; } catch {} }
    if (!snap && active?.doc.id === c.modelId && c.camera?.pos) {   /* no picture attached: a snapshot of its saved view, with its markup */
      try { moved = true; const b = await cmtShot(c, 'image/png'); if (b) { const u = URL.createObjectURL(b); files[tg + '/snapshot.png'] = (await imgToBytes(u)).bytes; URL.revokeObjectURL(u); snap = '<Snapshot>snapshot.png</Snapshot>'; } } catch {}
    }
    let cam = '';
    if (c.camera?.pos) {
      const P = new THREE.Vector3(...c.camera.pos), T = new THREE.Vector3(...c.camera.target), dir = D2I(T.clone().sub(P).normalize()), up = D2I(new THREE.Vector3(0, 1, 0)), ip = W2I(P);
      const upv = up.clone().sub(dir.clone().multiplyScalar(up.dot(dir))).normalize();
      cam = c.camera.ortho ? '<OrthogonalCamera>' + xyz('CameraViewPoint', ip) + xyz('CameraDirection', dir) + xyz('CameraUpVector', upv) + '<ViewToWorldScale>' + (P.distanceTo(T) * 0.8).toFixed(4) + '</ViewToWorldScale></OrthogonalCamera>'
        : '<PerspectiveCamera>' + xyz('CameraViewPoint', ip) + xyz('CameraDirection', dir) + xyz('CameraUpVector', upv) + '<FieldOfView>' + (+camera.fov || 45).toFixed(1) + '</FieldOfView></PerspectiveCamera>';
    }
    files[tg + '/viewpoint.bcfv'] = strU8('<?xml version="1.0" encoding="UTF-8"?>\n<VisualizationInfo Guid="' + vg + '"><Components>' + ((c.elements || []).length ? '<Selection>' + c.elements.filter(e => e.guid).slice(0, 2000).map(e => '<Component IfcGuid="' + xmlEsc(e.guid) + '"/>').join('') + '</Selection>' : '') + '<Visibility DefaultVisibility="true"/></Components>' + cam + sxToBcf(c.sections, W2I, D2I) + '</VisualizationInfo>');
    const title = '#' + (c.n || '?') + ' ' + (c.text || '').split('\n')[0].slice(0, 120);
    files[tg + '/markup.bcf'] = strU8('<?xml version="1.0" encoding="UTF-8"?>\n<Markup><Header><File isExternal="true"><Filename>' + xmlEsc(c.fileName || c.modelName || '') + '</Filename><Date>' + xmlEsc(c.createdAt || nowISO()) + '</Date></File></Header>' +
      '<Topic Guid="' + tg + '" TopicType="' + ISS_BCF_TYPE[issTypeOf(c)] + '" TopicStatus="' + BCF_ST(s) + '"><Title>' + xmlEsc(title) + '</Title><Priority>' + issLabel(ISS_PRI, issPriOf(c)) + '</Priority>' + (c.n ? '<Index>' + (c.n|0) + '</Index>' : '') + '<Labels>' + xmlEsc(c.project || UNSORTED) + '</Labels>' + (c.loc?.level ? '<Labels>Level: ' + xmlEsc(c.loc.level) + '</Labels>' : '') + (c.loc?.rooms || []).map(r => '<Labels>Room: ' + xmlEsc(r) + '</Labels>').join('') + (c.trade ? '<Labels>' + xmlEsc(c.trade) + '</Labels>' : '') + '<CreationDate>' + xmlEsc(c.createdAt || nowISO()) + '</CreationDate><CreationAuthor>' + who + '</CreationAuthor>' +
      (c.editedAt ? '<ModifiedDate>' + xmlEsc(c.editedAt) + '</ModifiedDate>' : '') + (c.due ? '<DueDate>' + xmlEsc(c.due) + 'T00:00:00Z</DueDate>' : '') + (c.assignee ? '<AssignedTo>' + xmlEsc(c.assignee) + '</AssignedTo>' : '') + '<Description>' + xmlEsc((c.text || '') + '\n\nModel: ' + (c.modelName || '') + (c.version ? ' V' + c.version : '') + (cmtLocText(c) ? ' · ' + cmtLocText(c) : '')) + '</Description></Topic>' +
      th.map((m, k) => '<Comment Guid="' + hashGuid(c.id + ':m' + k) + '"><Date>' + xmlEsc(m.at || c.createdAt || nowISO()) + '</Date><Author>' + (m.by === 'claude' ? 'Claude' : 'Reviewer') + '</Author><Comment>' + xmlEsc(m.text) + '</Comment><Viewpoint Guid="' + vg + '"/></Comment>').join('') +
      '<Viewpoints Guid="' + vg + '"><Viewpoint>viewpoint.bcfv</Viewpoint>' + snap + '</Viewpoints></Markup>');
    n++;
  }
  } finally { if (moved) { setSel(sel0); flyTo(cam0.p, cam0.t, 0); } }
  const zip = window.fflate.zipSync(files, {level:6}), name = fnSafe((dash.project || 'Issues') + (dash.model ? '_' + (docs.find(d => d.id === dash.model)?.name || '') : '')) + '_' + today() + '.bcf';
  if (await saveFile(name, zip, 'application/octet-stream')) { toast(n + ' topics exported to BCF'); if (msg) msg.textContent = n + ' topics saved as ' + name; } else if (msg) msg.textContent = '';
}

const xq = (el, tag) => el?.getElementsByTagName(tag)[0] || null, xt = (el, tag) => (xq(el, tag)?.textContent || '').trim();

const xv = el => el ? new THREE.Vector3(+xt(el, 'X') || 0, +xt(el, 'Y') || 0, +xt(el, 'Z') || 0) : null;

async function importBcf(file) {
  const msg = $('bcfmsg'); if (!ensureDb()) return; if (!active?.doc.id) return toast('Open the library model these issues belong to first');
  let z; try { z = window.fflate.unzipSync(new Uint8Array(await file.arrayBuffer())); } catch (err) { return toast('Not a BCF file: ' + err.message); }
  const dec = new TextDecoder(), P = new DOMParser(), G = guidMap(active), topics = Object.keys(z).filter(p => /(^|\/)markup\.bcf$/i.test(p));
  if (!topics.length) return toast('No topics found in that BCF file');
  let made = 0, skipped = 0, found = 0, total = 0, n = cmtNextN(active.doc.id);
  for (const path of topics) {
    const dir = path.replace(/markup\.bcf$/i, ''), x = P.parseFromString(dec.decode(z[path]), 'application/xml'), tp = xq(x, 'Topic'); if (!tp) continue;
    const tg = tp.getAttribute('Guid') || dir; if (allCmts.some(c => c.bcf === tg)) { skipped++; continue; }
    const st = (tp.getAttribute('TopicStatus') || '').toLowerCase(), status = /closed/.test(st) ? 'closed' : /resolved|done|fixed/.test(st) ? 'review' : 'open';
    const vpEl = xq(x, 'Viewpoints'), vpFile = xt(vpEl, 'Viewpoint') || 'viewpoint.bcfv', snapFile = xt(vpEl, 'Snapshot');
    const vpx = z[dir + vpFile] ? P.parseFromString(dec.decode(z[dir + vpFile]), 'application/xml') : null;
    const guids = vpx ? [...vpx.getElementsByTagName('Selection')].flatMap(s => [...s.getElementsByTagName('Component')].map(c => c.getAttribute('IfcGuid'))).filter(Boolean) : [];
    const els = []; for (const g of guids.slice(0, 500)) { total++; const h = G.get(g); if (h) { found++; els.push(elRec(active, parseKey(h.key).id)); } }
    let camera0 = null; const pc = vpx && (xq(vpx, 'PerspectiveCamera') || xq(vpx, 'OrthogonalCamera'));
    if (pc) { const p = xv(xq(pc, 'CameraViewPoint')), d = xv(xq(pc, 'CameraDirection')); if (p && d && d.lengthSq() > 0) { const wp = I2W(p), wd = I2Wd(d.normalize()), dist = sceneBox ? Math.max(sceneBox.getSize(new THREE.Vector3()).length() * 0.25, 2) : 10; camera0 = {pos:wp.toArray(), target:wp.clone().addScaledVector(wd, dist).toArray(), ortho:pc.tagName === 'OrthogonalCamera'}; } }
    const images = []; if (snapFile && z[dir + snapFile] && assets) { try { const a = await assets.upload(new Blob([z[dir + snapFile]], {type:/\.jpe?g$/i.test(snapFile) ? 'image/jpeg' : 'image/png'})); images.push({assetId:a.id, name:snapFile}); } catch {} }
    const thread = [...x.getElementsByTagName('Comment')].filter(c => c.parentNode === x.documentElement || c.parentNode?.tagName === 'Comments').map(c => ({by:'you', text:(xt(c, 'Author') ? xt(c, 'Author') + ': ' : '') + (xq(c, 'Comment')?.textContent || '').trim(), at:xt(c, 'Date') || nowISO()})).filter(m => m.text.length > 2).slice(0, 50);
    /* our own exports put "#n " before the title and "Model: …" after the description: drop both so a re-import reads like the original */
    const ti = xt(tp, 'Title').replace(/^#\d+\s+/, ''), de = xt(tp, 'Description').replace(/\n\nModel: [^\n]*$/, '').trim();
    const lab = [...tp.getElementsByTagName('Labels')].map(e => e.textContent.trim()), lvl = lab.find(s => /^Level: /.test(s))?.slice(7) || '', rms = lab.filter(s => /^Room: /.test(s)).map(s => s.slice(6));
    const loc = lvl || rms.length ? {level:lvl, rooms:rms.slice(0, 8)} : cmtLocFor(active, els.map(e => e.id));
    const text = (de && de.startsWith(ti) ? de : ti + (de ? '\n' + de : '')).trim() || '(BCF topic)';
    try {
      await db.doc('comments/' + uid('c-')).set({modelId:active.doc.id, modelName:active.doc.name || '', project:active.doc.project || UNSORTED, version:active.n, fileName:active.ver?.fileName || '', n:n++, text, status, images, elements:els, elementCount:els.length,
        ...(camera0 ? {camera:camera0} : {}), ...(vpx && sxFromBcf(vpx, I2W, I2Wd).length ? {sections:sxFromBcf(vpx, I2W, I2Wd)} : {}), ...(thread.length ? {thread} : {}), ...(loc ? {loc} : {}), type:issTypeFromBcf(tp.getAttribute('TopicType') || ''), priority:issPriFromBcf(xt(tp, 'Priority')), ...(xt(tp, 'DueDate') ? {due:xt(tp, 'DueDate').slice(0, 10)} : {}), ...(lab.find(s => ISS_TRADES.includes(s)) ? {trade:lab.find(s => ISS_TRADES.includes(s))} : {}), ...(xt(tp, 'AssignedTo') ? {assignee:xt(tp, 'AssignedTo')} : {}), bcf:tg, bcfFile:file.name, createdAt:xt(tp, 'CreationDate') || nowISO(), importedAt:nowISO()});
      made++;
    } catch (err) { toast('Stopped: ' + err.message); break; }
    if (msg) msg.textContent = 'Imported ' + made + ' of ' + topics.length + '…';
  }
  const line = made + ' topics imported onto ' + labelOf(active) + (skipped ? ', ' + skipped + ' already here' : '') + (total ? ', ' + found + ' of ' + total + ' linked items found in this version' : '');
  if (msg) msg.textContent = line; toast(line);
}

function wire_comments_bcf() {
  cv.addEventListener('pointerdown', e => { if (!walk) return; e.stopImmediatePropagation(); e.preventDefault(); walk.look = {id:e.pointerId, x:e.clientX, y:e.clientY}; try { cv.setPointerCapture(e.pointerId); } catch {} }, {capture:true});
  addEventListener('pointermove', e => { if (!walk?.look || e.pointerId !== walk.look.id) return; e.stopImmediatePropagation(); const dx = e.clientX - walk.look.x, dy = e.clientY - walk.look.y; walk.look.x = e.clientX; walk.look.y = e.clientY;
    walk.yaw -= dx * 0.004; walk.pitch = Math.max(-1.45, Math.min(1.45, walk.pitch - dy * 0.004)); }, {capture:true});
  addEventListener('pointerup', e => { if (walk?.look && e.pointerId === walk.look.id) { walk.look = null; e.stopImmediatePropagation(); } }, {capture:true});
}

function wire_comments_bcf_2() {
  addEventListener('keyup', e => { if (walk) walk.keys.delete(e.key.toLowerCase()); }, {capture:true});
  addEventListener('blur', () => { if (walk) { walk.keys.clear(); walk.pad.clear(); } });
}

function wire_comments_bcf_3() {
  {
  $('p-look').addEventListener('click', e => { if (e.target.id === 'lkbygo') { const f = $('lkby').value.trim(); if (!f) return $('lkby').focus(); setLook(byId(f)); } });
  $('p-look').addEventListener('keydown', e => { if (e.target.id === 'lkby' && e.key === 'Enter') { const f = e.target.value.trim(); if (f) setLook(byId(f)); } });
  $('walk').onclick = () => walk ? stopWalk() : startWalk();
  $('walkhud').addEventListener('pointerdown', e => { const k = e.target.closest('[data-wk]')?.dataset.wk; if (k && walk) { e.preventDefault(); walk.pad.add(k); } });
  const padUp = e => { const k = e.target.closest?.('[data-wk]')?.dataset.wk; if (walk) { if (k) walk.pad.delete(k); else walk.pad.clear(); } };
  $('walkhud').addEventListener('pointerup', padUp);
  $('walkhud').addEventListener('pointerleave', () => walk?.pad.clear());
  $('walkhud').addEventListener('pointercancel', () => walk?.pad.clear());
  $('walkhud').addEventListener('change', e => { if (e.target.id === 'wgrav') walkOpt.grav = e.target.checked; if (e.target.id === 'wcoll') walkOpt.coll = e.target.checked; store.set('walk', walkOpt); });
  $('walkhud').addEventListener('click', e => { if (e.target.id === 'wstop') stopWalk(); });
  $('phbtn').onclick = () => document.body.classList.toggle('sheet-up');
  const ph = store.get('phoneSet', null);
  if (ph ?? touchDev()) setPhone(true, true);
  }
}
