'use strict';
/* library/status.js: model status labels with an approval step (like ACC Docs review/approval).
   WIP → Shared → Published → Archived. Models from before statuses existed count as Published.
   Publishing needs the library owner: an editor's Publish becomes a request the owner approves or rejects.
   People with view-only access see Published models by default (a display filter: the library storage can't hide
   records per person, so it is not a security boundary). */
const STATUSES = [['wip', 'WIP', 'Work in progress: only for the person or team modelling it'], ['shared', 'Shared', 'Shared with the team for coordination'], ['published', 'Published', 'Approved for use: the version viewers see'], ['archived', 'Archived', 'Kept for the record, no longer current']];

const mStatus = d => STATUSES.some(s => s[0] === d?.status) ? d.status : 'published';

const mStatusLabel = s => (STATUSES.find(x => x[0] === s) || STATUSES[2])[1];

let stAll = false;   // a viewer chose to see models that are not published

/* shown in the Library lists */
const mStatusShows = d => R3.me?.edit !== false || stAll || mStatus(d) === 'published';

function mStatusPill(d) { const s = mStatus(d); return '<span class="stpill st-' + s + '" title="' + esc((STATUSES.find(x => x[0] === s) || [])[2] || '') + '">' + mStatusLabel(s) + (d.publishReq ? ' · awaiting approval' : '') + '</span>'; }

/* the Status block in a model's ⋯ form */
function mStatusForm(d) {
  const s = mStatus(d), me = R3.me || {}, can = me.edit !== false;
  let h = '<label>Status</label><div class="strow" role="group" aria-label="Status">' + STATUSES.map(([k, l, tip]) => '<button data-stset="' + k + '"' + (k === s ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + (can ? '' : ' disabled') + ' title="' + esc(tip) + '">' + l + '</button>').join('') + '</div>';
  if (d.publishReq) h += '<div class="row stappr"><span class="mute">Publishing was requested ' + esc(fmtDate(d.publishReq.at)) + '.</span>' + (me.owner ? '<button class="on" data-stok>Approve</button><button data-stno>Reject</button>' : '<span class="mute">The library owner approves it.</span>') + '</div>';
  const log = (d.statusLog || []).slice(-4).reverse();
  if (log.length) h += '<p class="mute stlog">' + log.map(x => esc(mStatusLabel(x.s) + (x.note ? ' (' + x.note + ')' : '') + ' · ' + fmtDate(x.at))).join('<br>') + '</p>';
  return h;
}

async function setMStatus(d, s, note) {
  const log = [...(d.statusLog || []), {s, at: nowISO(), by: R3.me?.role || '', ...(note ? {note} : {})}].slice(-20);
  await db.doc('models/' + d.id).update({status: s, publishReq: null, statusLog: log, updatedAt: nowISO()});
  auditLog(d.id, 'status', {note: mStatusLabel(s) + (note ? ' (' + note + ')' : '')});
}

function wire_library_status() {
  $('list').addEventListener('click', async e => {
    const b = e.target.closest('[data-stset],[data-stok],[data-stno],[data-stall]'); if (!b) return;
    e.stopImmediatePropagation();
    if (b.dataset.stall != null) { stAll = !stAll; return renderList(); }
    const d = docs.find(x => x.id === b.closest('.edit')?.dataset.for); if (!d || !ensureDb()) return;
    try {
      if (b.dataset.stset) {
        const s = b.dataset.stset; if (s === mStatus(d) && !d.publishReq) return;
        if (s === 'published' && !R3.me?.owner && R3.me?.known) {
          await db.doc('models/' + d.id).update({publishReq: {at: nowISO(), by: R3.me?.role || ''}, statusLog: [...(d.statusLog || []), {s: 'published', at: nowISO(), note: 'requested'}].slice(-20)});
          auditLog(d.id, 'status', {note: 'Publishing requested'});
          return toast('Publishing requested: the library owner approves it');
        }
        await setMStatus(d, s); toast(d.name + ': ' + mStatusLabel(s));
      }
      else if (b.dataset.stok != null) { await setMStatus(d, 'published', 'approved'); toast('Approved: ' + d.name + ' is Published'); }
      else if (b.dataset.stno != null) { await db.doc('models/' + d.id).update({publishReq: null, statusLog: [...(d.statusLog || []), {s: mStatus(d), at: nowISO(), note: 'publishing rejected'}].slice(-20)}); auditLog(d.id, 'status', {note: 'Publishing rejected'}); toast('Publishing request rejected'); }
    } catch (err) { toast('Could not change the status: ' + err.message); }
  }, true);
}
