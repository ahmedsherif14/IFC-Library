/* ---------- Naming standard per project (library/naming.js) ----------
   Each project can hold naming:{on, pattern} on its projects doc. Pattern = field names with separators
   (- _ .), e.g. "Project-Originator-Volume-Level-Type-Role-Number" (ISO 19650 style, the default).
   A field may add (n) or (n-m) for its length, # in it for digits only, and {A|B|C} for allowed codes:
   "Level(2)", "Number(4-6#)", "Role{A|S|M|E}". Known ISO fields get ISO lengths when none is given.
   Uploads are checked (warning only, never blocked); rows show a ⚠ pill; "Names that don't match" filters. */

const NM_DEFAULT = 'Project-Originator-Volume-Level-Type-Role-Number';
const NM_KNOWN = {project:[2,6], originator:[3,6], volume:[1,2], level:[2,2], type:[2,2], role:[1,2], number:[4,6,1], suitability:[2,2], revision:[3,3]};
let nmOnly = false;   // the library shows only models whose file names don't match

function nmProj(p) { return projDocs.find(x => x.name === p); }
function nmCfg(p) {
  if (!p || p === UNSORTED) return null;
  const n = nmProj(p)?.naming;
  if (n && n.on === false) return null;
  return {pattern: (n?.pattern || '').trim() || NM_DEFAULT};
}

function nmParse(pattern) {
  const parts = pattern.split(/([-_.])/), fields = [], seps = [];
  parts.forEach((s, i) => {
    if (i % 2) { seps.push(s); return; }
    const m = s.trim().match(/^([A-Za-z][A-Za-z0-9 ]*?)\s*(?:\((\d+)(?:\s*-\s*(\d+))?\s*(#)?\))?\s*(?:\{([^}]*)\})?$/);
    if (!m) { fields.push({name: s.trim() || '?', min: 1, max: 99}); return; }
    const k = NM_KNOWN[m[1].toLowerCase()];
    const min = m[2] ? +m[2] : k ? k[0] : 1, max = m[2] ? +(m[3] || m[2]) : k ? k[1] : 99;
    fields.push({name: m[1], min, max, digits: !!m[4] || (!m[2] && !!k?.[2]), codes: m[5] ? m[5].split(/[|,]/).map(x => x.trim()).filter(Boolean) : null});
  });
  return {fields, seps};
}

const nmBase = f => (f || '').replace(/\.(ifczip|ifcxml|ifc|zip)$/i, '').replace(/[_ -]*Rev\d+$/i, '');

/* → {ok, bad:[{f, v, why}]} for a file name against a pattern */
function nmCheck(fileName, pattern) {
  const {fields, seps} = nmParse(pattern), bad = [];
  let rest = nmBase(fileName);
  fields.forEach((f, i) => {
    let v;
    if (rest == null) v = null;
    else if (i < seps.length) { const j = rest.indexOf(seps[i]); if (j < 0) { v = rest; rest = null; } else { v = rest.slice(0, j); rest = rest.slice(j + 1); } }
    else { v = rest; rest = null; }
    let why = '';
    if (v == null || v === '') why = 'missing';
    else if (f.codes && !f.codes.some(c => c.toLowerCase() === v.toLowerCase())) why = 'should be one of ' + f.codes.join(', ');
    else if (/[^A-Za-z0-9]/.test(v)) why = i === fields.length - 1 && /[-_.]/.test(v) ? 'has extra parts' : 'should be letters and digits only';
    else if (f.digits && !/^\d+$/.test(v)) why = 'should be digits';
    else if (v.length < f.min || v.length > f.max) why = 'should be ' + (f.min === f.max ? f.min : f.min + '-' + f.max) + ' characters';
    if (why) bad.push({f: f.name, v: v || '', why});
  });
  return {ok: !bad.length, bad};
}

const nmSay = bad => bad.map(b => b.f + (b.v ? ' “' + b.v + '”' : '') + ' ' + b.why).join('; ');
function nmRes(d) { const c = nmCfg(d.project || UNSORTED); if (!c) return null; const v = tipOf(d); return v?.fileName ? nmCheck(v.fileName, c.pattern) : null; }
const nmShows = d => !nmOnly || nmRes(d)?.ok === false;
function nmPill(d) { const r = nmRes(d); return r && !r.ok ? '<span class="nmpill" title="' + esc('Name doesn\'t match the project standard: ' + nmSay(r.bad)) + '">⚠ name</span>' : ''; }

/* after an upload: a longer warning (the upload is kept) */
function nmWarn(fileName, project) {
  const c = nmCfg(project); if (!c) return;
  const r = nmCheck(fileName, c.pattern); if (r.ok) return;
  setTimeout(() => {
    document.querySelectorAll('.toast').forEach(x => x.remove());
    const t = document.createElement('div'); t.className = 'toast nmwarn';
    t.textContent = '⚠ ' + fileName + ' doesn\'t match the naming standard of ' + project + ': ' + nmSay(r.bad) + '. It was uploaded anyway.';
    document.body.appendChild(t); setTimeout(() => t.remove(), 8000);
  }, 50);
}

/* project info: the standard, on/off, and how many models match */
function nmForm(p) {
  if (!p || p === UNSORTED) return '';
  const n = nmProj(p)?.naming || {}, on = n.on !== false, pat = n.pattern || NM_DEFAULT;
  const ms = docs.filter(d => (d.project || UNSORTED) === p && tipOf(d)?.fileName), okN = ms.filter(d => nmCheck(tipOf(d).fileName, pat).ok).length;
  return '<label class="chk nmon"><input type="checkbox" id="nmon"' + (on ? ' checked' : '') + '> Check file names on upload</label>' +
    '<label for="nmpat">Naming standard</label><input id="nmpat" value="' + esc(pat) + '" placeholder="' + NM_DEFAULT + '">' +
    '<span class="mute nmhelp">Fields between - _ or . ISO 19650 lengths are used for Project, Originator, Volume, Level, Type, Role and Number. Add (2) or (2-6) for a length, # for digits, {A|S|M} for allowed codes, e.g. Role{A|S|M|E}. ' + (ms.length ? okN + ' of ' + ms.length + ' models match.' : '') + '</span>';
}

/* called by Save in project info, before a rename (it finds the project by its old name) */
async function nmSave(p) {
  if (!$('nmpat') || !p || p === UNSORTED) return;
  const naming = {on: $('nmon').checked, pattern: $('nmpat').value.trim() || NM_DEFAULT}, x = nmProj(p);
  const was = x?.naming || {};
  if ((was.on !== false) === naming.on && (was.pattern || NM_DEFAULT) === naming.pattern) return;
  if (x) await db.doc('projects/' + x.id).update({naming});
  else await db.doc('projects/' + uid('p-')).set({name: p, createdAt: nowISO(), naming});
  toast('Naming standard saved');
}

function nmFiltHtml(ms) {
  if (!libProj || !nmCfg(libProj)) return '';
  const n = ms.filter(d => nmRes(d)?.ok === false).length;
  if (!n && !nmOnly) return '';
  return '<button class="nmfilt' + (nmOnly ? ' on' : '') + '" data-nmonly aria-pressed="' + nmOnly + '" title="Show only models whose file names don\'t match the project\'s naming standard">⚠ Names that don\'t match <em>' + n + '</em></button>';
}

function wire_library_naming() {
  $('list').addEventListener('click', e => { if (e.target.closest('[data-nmonly]')) { nmOnly = !nmOnly; renderList(); } });
}
