'use strict';
/* core/util.js: helpers: $, esc, formatting, ids, local store, toast */

let toast = toast_0;

/* ================= helpers ================= */
const $ = id => document.getElementById(id);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const fmtSize = b => !b ? '' : b > 1048576 ? (b/1048576).toFixed(1)+' MB' : Math.max(1,Math.round(b/1024))+' KB';

const fmtDate = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}); };

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2,6);

const store = { get(k,d){ try { const v = localStorage.getItem('ifclib.'+k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k,v){ try { localStorage.setItem('ifclib.'+k, JSON.stringify(v)); } catch {} } };

let reduced;

function wire_core_util() {
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function toast_0(t) { document.querySelectorAll('.toast').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2800); }

const use = n => Promise.resolve(window.claude?.use?.(n)).catch(() => null);

const UNSORTED = 'Unsorted';

const safeId = s => /^[A-Za-z0-9_-]+$/.test(s || '');

const nowISO = () => new Date().toISOString();

/* versions: legacy docs carry a single file at top level */
const versionsOf = d => d?.versions?.length ? d.versions : d?.assetId ? [{n:1, assetId:d.assetId, fileName:d.fileName, sizeBytes:d.sizeBytes, addedAt:d.addedAt, source:d.source}] : [];

const tipOf = d => { const v = versionsOf(d); return v[v.length-1]; };

const verOf = (d, n) => versionsOf(d).find(v => v.n === n) || tipOf(d);

const baseName = d => (versionsOf(d)[0]?.fileName || d.name || 'model').replace(/\.ifc$/i,'').replace(/[_ -]*Rev\d+$/i,'').replace(/[^\w.-]+/g,'_');

function wire_core_util_2() {
  $('sx-plane').onclick = () => { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); setMeasure(null); pickFace = true; cv.classList.add('picking'); toast('Click a face in the model: the section plane goes on it. Then drag its arrow to move it, or the ring to turn it'); };
}

function wire_core_util_3() {
  $('sx-horiz').onclick = () => { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); addSection('top', new THREE.Vector3(...SEC_KINDS.top.n).applyQuaternion(FQ).toArray()); toast('Horizontal section added — drag its arrows to move it'); };
}

function wire_core_util_4() {
  $('sx-plane').onclick = () => { if (!sceneBox || sceneBox.isEmpty()) return toast('Open a model first'); setMeasure(null); pickFace = true; cv.classList.add('picking'); };
}

function wire_core_util_5() {
  /* ---------- Ctrl shortcuts for Hide, Isolate and Unhide all (the single keys H, I and R still work) ---------- */
  { const mac = /Mac|iPhone|iPad/.test(navigator.platform || ''), C = mac ? '⌘' : 'Ctrl+';
    const KB = {hide: [C + 'H', 'Hide selected'], iso: [C + 'I', 'Isolate selected'], reset: [C + 'Shift+H', 'Unhide all: reset hidden, isolated and class filters']};
    for (const [id, [k, t]] of Object.entries(KB)) { const b = $(id); if (!b) continue; b.title = t + ' (' + k + ')'; b.insertAdjacentHTML('beforeend', '<i class="kb">' + k + '</i>'); }
    addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'h' && e.key.toLowerCase() !== 'i') return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable || !views.length) return;
      const k = e.key.toLowerCase(), id = k === 'h' ? (e.shiftKey ? 'reset' : 'hide') : e.shiftKey ? null : 'iso'; if (!id) return;
      e.preventDefault(); e.stopPropagation();
      if (id !== 'reset' && !sel.size) return toast('Select something first');
      $(id).click();
    }, true); }
}

function wire_core_util_6() {
  $('p-more').addEventListener('change', async e => {
    const t = e.target; if (t.id === 'r3idsscope') { R3.ids.scope = t.value; return; }
    if (t.id === 'r3idsf' && t.files?.[0]) { const fl = t.files[0];
      try { const doc = new DOMParser().parseFromString(await fl.text(), 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('not valid XML');
        const p = idsParseDoc(doc); if (!p.specs.length) throw new Error('no specifications found');
        await r3IdsSave({...r3IdsCur(), title:p.title || fl.name, file:fl.name, specs:p.specs}); R3.ids.res = null; toast(p.specs.length + ' rule(s) loaded'); r3Rerender('ids');
      } catch (err) { toast('Could not read that IDS file: ' + err.message); } t.value = ''; return; }
    const row = t.closest('[data-qi]'); if (row && t.dataset.q) { const c = r3IdsCur(), q = (c.quick || [])[+row.dataset.qi]; if (!q) return;
      if (t.dataset.q === 'pp') { const v = t.value.trim(), i = v.lastIndexOf('.'); q.pset = i > 0 ? v.slice(0, i) : ''; q.prop = i > 0 ? v.slice(i + 1) : v; } else q[t.dataset.q] = t.value.trim();
      await r3IdsSave(c); if (t.dataset.q === 'kind') r3Rerender('ids'); }
  });
}

function wire_core_util_7() {
  $('p-more').addEventListener('click', e => { const t = e.target.closest('[data-r3sh]'); if (!t) return; if (t.dataset.r3sh === 'sel') selectionLink(); else if (currentView) { const u = location.href.split('#')[0] + '#' + currentView.id; navigator.clipboard?.writeText(u).then(() => toast('Link copied'), () => toast(u)); } });
}

function wire_core_util_8() {
  $('p-more').addEventListener('click', e => { if (e.target.id !== 'r3cbgo') return; if (!R3.cobie.email) { toast('Add your email first (COBie needs a CreatedBy contact)'); $('r3cbe')?.focus(); return; }
    try { const r = r3Cobie(); saveFile(fnSafe(projOf() + '_COBie') + '_' + today() + '.xlsx', new Blob([r.bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').then(ok => ok && toast('COBie saved: ' + r.counts.Component + ' components, ' + r.counts.Type + ' types, ' + r.counts.Space + ' spaces')); }
    catch (err) { toast('Could not build COBie: ' + err.message); } });
}

function toast_1(t, ...a) { const f = toast_0; if (typeof t === 'string' && /^Showing only the folder /.test(t)) t = t.replace('Showing only the folder ', 'Isolated the folder '); return f(t, ...a); }

function wire_core_util_9() {
  toast = toast_1;
}

function wire_core_util_10() {
  gzBox.addEventListener('keydown', e => {
    if (gzTab() !== 'sc' || e.key !== 'Enter' || e.target.dataset.gz !== 'v' || !gz) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const ax = gzBox.querySelector('[data-gz="ax"]').value, v = +String(e.target.value).replace(/[×x\s]/g, '').replace(',', '.');
    if (!isFinite(v) || v <= 0) return toast('Type a factor above 0, e.g. 1.5 or 0.5');
    if (ax !== 'u') gzLast.ax = ax;
    trScale(ax === 'u' ? [v, v, v] : ['x', 'y', 'z'].map(a => a === ax ? v : 1)); e.target.value = '';
  }, true);
}
