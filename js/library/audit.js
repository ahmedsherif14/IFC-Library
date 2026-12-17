'use strict';
/* library/audit.js: audit trail per model (like a CDE's file history).
   db `audit/<model id>` = {events:[{t, at, by, n?, note?}]}, newest last, at most 300.
   t: upload | version | status | download | transmittal | trash | restore | purge. by: the name the person gave
   (Transmittals › "Your name"), else their library role. Writing needs interact access; a failed write is ignored. */
let auditMap = new Map(), auditSub = null;

function auditEnsure() {
  if (auditSub || !db) return;
  auditSub = db.collection('audit').onSnapshot(s => { auditMap = new Map(s.docs.map(x => [x.id, x.data()])); if (editing?.startsWith('m:')) renderList(); }, () => {});
}

const auditWho = () => store.get('trMe', '') || R3.me?.role || '';

async function auditLog(modelId, t, extra = {}) {
  if (!modelId || !db) return; auditEnsure();
  const ev = {t, at: nowISO(), by: auditWho(), ...extra}, cur = auditMap.get(modelId)?.events || [];
  auditMap.set(modelId, {events: [...cur, ev].slice(-300)});
  try { await db.doc('audit/' + modelId).set(auditMap.get(modelId)); } catch (e) { console.warn('audit', e); }
}

const AUDIT_T = {upload: 'Added to the library', version: 'New version', status: 'Status', download: 'Downloaded', transmittal: 'Sent in', trash: 'Moved to the Trash', restore: 'Restored', purge: 'Deleted forever', note: 'Note changed'};

/* History block in the model's ⋯ form */
function auditHtml(d) {
  auditEnsure();
  const evs = (auditMap.get(d.id)?.events || []).slice().reverse();
  const line = e => '<li><span>' + esc(AUDIT_T[e.t] || e.t) + (e.n ? ' V' + e.n : '') + (e.note ? ': ' + e.note : '') + '</span><span class="mute">' + esc([fmtDate(e.at), e.by].filter(Boolean).join(' · ')) + '</span></li>';
  return '<details class="audit"><summary>History <em>' + evs.length + '</em></summary>' + (evs.length ? '<ul>' + evs.slice(0, 60).map(line).join('') + '</ul>' + (evs.length > 60 ? '<p class="mute">Showing the latest 60.</p>' : '') : '<p class="mute">Nothing recorded yet. Uploads, status changes, downloads, transmittals and deletes are listed here from now on.</p>') + '</details>';
}
