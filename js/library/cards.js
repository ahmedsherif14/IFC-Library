/* ---------- Thumbnails and project info cards (library/cards.js) ----------
   Thumbnails: after a library model opens (model/load.js openDoc), the 3D view is drawn once into a 160×100 JPEG that is
   saved on that version (versions[i].thumb, a data URL of a few KB) when the user can edit and it has none yet.
   Rows in the library show the thumbnail of the latest version that has one.
   Project info: projects/<id>.info = {description, location, tags:[...], owner, cover (data URL, 480×270 JPEG)},
   edited in the project's ⋯ form and shown as a card at the top of the project. */

const TH_W = 160, TH_H = 100;

function thSnap(w, h) {
  try {
    renderer.render(scene, camera);
    const src = renderer.domElement, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); let bg = getComputedStyle(src.parentElement || document.body).backgroundColor; if (!bg || /rgba\(.*,\s*0\)$|transparent/.test(bg)) bg = '#eef4f6'; g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const s = Math.max(w / src.width, h / src.height), dw = src.width * s, dh = src.height * s;
    g.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return c.toDataURL('image/jpeg', 0.72);
  } catch { return null; }
}

/* called from openDoc once the model is in view and framed */
async function thCapture(L) {
  if (!L?.doc?.id || R3.me?.edit === false || !db) return;
  const d = docs.find(x => x.id === L.doc.id); if (!d) return;
  const v = versionsOf(d).find(x => x.n === L.n); if (!v || v.thumb) return;
  await new Promise(r => setTimeout(r, 350));
  if (active !== L || !meshByKey.size) return;
  const thumb = thSnap(TH_W, TH_H); if (!thumb || thumb.length > 40000) return;
  const vs = versionsOf(d).map(x => x.n === L.n ? {...x, thumb} : x);
  db.doc('models/' + d.id).update({versions: vs}).catch(() => {});
}

function thOf(d) { const vs = versionsOf(d); for (let i = vs.length - 1; i >= 0; i--) if (vs[i].thumb) return vs[i].thumb; return ''; }
function thImg(d) { const t = thOf(d); return t ? '<img class="thm" src="' + esc(t) + '" alt="" loading="lazy">' : ''; }
const thVer = v => v.thumb ? '<img class="thv" src="' + esc(v.thumb) + '" alt="">' : '';

/* ===== project info ===== */
const piDoc = p => projDocs.find(x => x.name === p);
const piOf = p => piDoc(p)?.info || {};

function piCard(p) {
  const i = piOf(p), tags = i.tags || [];
  if (!i.cover && !i.description && !i.location && !i.owner && !tags.length) return '';
  return '<div class="picard">' + (i.cover ? '<img class="picover" src="' + esc(i.cover) + '" alt="">' : '') +
    '<div class="pibody">' + (i.description ? '<p>' + esc(i.description) + '</p>' : '') +
    '<div class="pimeta">' + [i.location ? '📍 ' + esc(i.location) : '', i.owner ? 'Owner: ' + esc(i.owner) : ''].filter(Boolean).join(' · ') + '</div>' +
    (tags.length ? '<div class="pitags">' + tags.map(t => '<span>' + esc(t) + '</span>').join('') + '</div>' : '') + '</div></div>';
}

let piCoverDraft, piFormFor = null;   // draft: undefined = unchanged, '' = removed, data URL = new
function piForm(p) {
  if (!p || p === UNSORTED) return '';
  if (piFormFor !== p) { piFormFor = p; piCoverDraft = undefined; }
  const i = piOf(p), cov = piCoverDraft === undefined ? i.cover || '' : piCoverDraft;
  return '<details class="piform"' + (i.description || i.location ? '' : ' open') + '><summary>Project info</summary>' +
    '<label for="pidesc">Description</label><textarea id="pidesc" rows="2">' + esc(i.description || '') + '</textarea>' +
    '<label for="piloc">Location</label><input id="piloc" value="' + esc(i.location || '') + '" placeholder="City, site or address">' +
    '<label for="piown">Owner</label><input id="piown" value="' + esc(i.owner || '') + '" placeholder="Client or responsible person">' +
    '<label for="pitags">Tags</label><input id="pitags" value="' + esc((i.tags || []).join(', ')) + '" placeholder="e.g. residential, phase 2">' +
    '<label>Cover image</label><div class="row picovrow">' + (cov ? '<img id="picovprev" src="' + esc(cov) + '" alt="">' : '<img id="picovprev" alt="" hidden>') +
    '<label class="f" for="picovfile">Choose…</label><input id="picovfile" type="file" accept="image/*" hidden>' + (R3.me?.edit !== false && active ? '<button data-picov3d title="Use the current 3D view">From 3D view</button>' : '') + '<button data-picovx title="Remove the cover">Remove</button></div></details>';
}

function piScale(img, w = 480, h = 270) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const s = Math.max(w / img.width, h / img.height); g.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
  return c.toDataURL('image/jpeg', 0.8);
}

/* called by Save in the project form, before a rename */
async function piSave(p) {
  if (!$('pidesc') || !p || p === UNSORTED) return;
  const old = piOf(p), info = {description: $('pidesc').value.trim(), location: $('piloc').value.trim(), owner: $('piown').value.trim(),
    tags: [...new Set($('pitags').value.split(',').map(t => t.trim()).filter(Boolean))], cover: piCoverDraft === undefined ? old.cover || '' : piCoverDraft};
  piFormFor = null;
  if (JSON.stringify(info) === JSON.stringify({description: old.description || '', location: old.location || '', owner: old.owner || '', tags: old.tags || [], cover: old.cover || ''})) return;
  piFormFor = null; const x = piDoc(p);
  if (x) await db.doc('projects/' + x.id).update({info}); else await db.doc('projects/' + uid('p-')).set({name: p, createdAt: nowISO(), info});
  toast('Project info saved');
}

function piPreview(url) { piCoverDraft = url; const im = $('picovprev'); if (im) { im.hidden = !url; if (url) im.src = url; else im.removeAttribute('src'); } }

function wire_library_cards() {
  $('list').addEventListener('change', e => {
    if (e.target.id !== 'picovfile') return; const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => { piPreview(piScale(im)); URL.revokeObjectURL(u); }; im.onerror = () => { toast('Could not read that image'); URL.revokeObjectURL(u); }; im.src = u;
  });
  $('list').addEventListener('click', e => {
    if (e.target.closest('[data-picovx]')) piPreview('');
    else if (e.target.closest('[data-picov3d]')) { const u = thSnap(480, 270); if (u) piPreview(u); }
  });
}
