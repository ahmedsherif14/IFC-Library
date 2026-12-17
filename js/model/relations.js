'use strict';
/* model/relations.js: how an element relates to others (container, assembly and parts, host and openings, systems
   and zones), read once per model when first needed. Used by Properties (Relationships, click to select) and the
   tree's System and Zone modes. */

/* L.rel = {cont, contents, par, kids, openHost, hostOpen, fillOf, elOpening, grp, members} (maps of expressIDs) */
function relIndex(L) {
  if (L.rel) return L.rel;
  const M = L.modelID, R = {cont:new Map(), contents:new Map(), par:new Map(), kids:new Map(), openHost:new Map(), hostOpen:new Map(), fillOf:new Map(), elOpening:new Map(), grp:new Map(), members:new Map()};
  const add = (m, k, v) => { if (k == null || v == null) return; (m.get(k) || m.set(k, []).get(k)).push(v); };
  const each = (t, f) => { for (const rid of locIds(M, t)) { let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } f(r); } };
  each(WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE, r => { const s = locRef(r.RelatingStructure); for (const o of [].concat(r.RelatedElements || [])) { R.cont.set(locRef(o), s); add(R.contents, s, locRef(o)); } });
  for (const t of [WebIFC.IFCRELAGGREGATES, WebIFC.IFCRELNESTS]) each(t, r => { const s = locRef(r.RelatingObject); for (const o of [].concat(r.RelatedObjects || [])) { if (!R.par.has(locRef(o))) R.par.set(locRef(o), s); add(R.kids, s, locRef(o)); } });
  each(WebIFC.IFCRELVOIDSELEMENT, r => { const h = locRef(r.RelatingBuildingElement), o = locRef(r.RelatedOpeningElement); R.openHost.set(o, h); add(R.hostOpen, h, o); });
  each(WebIFC.IFCRELFILLSELEMENT, r => { const o = locRef(r.RelatingOpeningElement), e = locRef(r.RelatedBuildingElement); R.fillOf.set(o, e); R.elOpening.set(e, o); });
  each(WebIFC.IFCRELASSIGNSTOGROUP, r => { const g = locRef(r.RelatingGroup); for (const o of [].concat(r.RelatedObjects || [])) { add(R.grp, locRef(o), g); add(R.members, g, locRef(o)); } });
  L.rel = R; return R;
}

const relName = (L, id) => { const l = lineOf(L, id) || {}, n = String(val(l.Name) || ''), ln = String(val(l.LongName) || ''); return n && ln && ln !== n ? n + ' ' + ln : n || ln || prettyClass(ifcClass(L, id)) + ' #' + id; };

/* the element keys under an entity: itself if drawn, else what it contains, groups or aggregates */
function relKeys(L, id) {
  const R = relIndex(L), out = new Set(), seen = new Set(), w = x => { if (seen.has(x) || seen.size > 200000) return; seen.add(x);
    if (L.meshes.has(x)) out.add(keyOf(L, x)); for (const m of [R.contents, R.kids, R.members]) for (const c of m.get(x) || []) w(c); };
  w(id); return [...out];
}

/* the Relationships block of Properties: each name is a link that selects it (or what it holds) */
function relHtml(L, id) {
  let R; try { R = relIndex(L); } catch { return ''; }
  const link = x => '<a href="#" data-rel="' + L.k + ':' + x + '" title="Select ' + esc(prettyClass(ifcClass(L, x))) + '">' + esc(relName(L, x)) + '</a>';
  const list = (xs, max = 12) => xs.slice(0, max).map(link).join(', ') + (xs.length > max ? ' and ' + (xs.length - max) + ' more' : '');
  const rows = [], up = R.cont.get(id) ?? null;
  if (up != null) rows.push(['Container', link(up)]);
  const p = R.par.get(id); if (p != null) rows.push([R.cont.has(p) || L.meshes.has(p) ? 'Part of' : 'Inside', link(p)]);
  const k = R.kids.get(id) || []; if (k.length) rows.push(['Parts (' + k.length + ')', list(k)]);
  const op = R.elOpening.get(id), host = op != null ? R.openHost.get(op) : R.openHost.get(id); if (host != null) rows.push(['Host', link(host)]);
  const ops = R.hostOpen.get(id) || []; if (ops.length) { const fills = ops.map(o => R.fillOf.get(o)).filter(x => x != null), bare = ops.length - fills.length;
    if (fills.length) rows.push(['Doors / windows in it (' + fills.length + ')', list(fills)]); if (bare) rows.push(['Empty openings', String(bare)]); }
  const gs = R.grp.get(id) || [], kind = g => /ZONE/i.test(ifcClass(L, g)) ? 'Zone' : /SYSTEM/i.test(ifcClass(L, g)) ? 'System' : 'Group';
  for (const t of ['System', 'Zone', 'Group']) { const xs = gs.filter(g => kind(g) === t); if (xs.length) rows.push([t + (xs.length > 1 ? 's' : ''), list(xs)]); }
  if (!rows.length) return '';
  return '<h3>Relationships</h3><table class="kv relkv">' + rows.map(([a, b]) => '<tr><td>' + esc(a) + '</td><td>' + b + '</td></tr>').join('') + '</table>';
}

function wire_model_relations() {
  $('p-props').addEventListener('click', e => {
    const a = e.target.closest('[data-rel]'); if (!a) return; e.preventDefault();
    const {L, id} = parseKey(a.dataset.rel); if (!L) return; const ks = relKeys(L, id);
    if (!ks.length) return toast('Nothing in the 3D view to select for ' + relName(L, id));
    setSel(ks, e.ctrlKey || e.metaKey ? 'add' : 'replace'); fitSel();
  });
}

/* the systems or zones an element belongs to, by name (tree modes) */
function relGroupNames(L, id, re) { const R = relIndex(L); return (R.grp.get(id) || []).filter(g => re.test(ifcClass(L, g))).map(g => relName(L, g)); }
