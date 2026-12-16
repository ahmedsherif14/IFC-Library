'use strict';
/* model/rooms.js: the room (IfcSpace) and level of every element, worked out in idle time after a model loads */

/* L.loc = {sp: Map(spaceId → "101 Office"), of: Map(elementId → {level, rooms:[spaceId], from, to, by}), ready}
   1. spatial containment (element → space or storey, parts → their assembly) and space boundaries (doors, windows, walls)
   2. the space volumes as a fallback and for items that cross several rooms: points inside each element are tested
      against the space shapes; doors and windows also test a point on each side to get the rooms they join */
const LOC_EVERY = 120;

const locIds = (M, t) => { try { const v = ifc.GetLineIDsWithType(M, t), o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); return o; } catch { return []; } };

const locRef = r => r?.value ?? r?.expressID ?? null;

const locIsOpening = cls => /^IfcDoor|^IfcWindow/i.test(cls || '');

/* is p inside the closed triangle soup t (x0 y0 z0 x1 … per triangle)? count crossings of a slightly skewed ray */
function locInside(t, p) {
  const dx = 1, dy = 0.0123, dz = 0.0071; let n = 0;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i], ay = t[i+1], az = t[i+2], e1x = t[i+3] - ax, e1y = t[i+4] - ay, e1z = t[i+5] - az, e2x = t[i+6] - ax, e2y = t[i+7] - ay, e2z = t[i+8] - az;
    const px = dy*e2z - dz*e2y, py = dz*e2x - dx*e2z, pz = dx*e2y - dy*e2x, det = e1x*px + e1y*py + e1z*pz; if (Math.abs(det) < 1e-12) continue;
    const sx = p.x - ax, sy = p.y - ay, sz = p.z - az, u = (sx*px + sy*py + sz*pz) / det; if (u < 0 || u > 1) continue;
    const qx = sy*e1z - sz*e1y, qy = sz*e1x - sx*e1z, qz = sx*e1y - sy*e1x, v = (dx*qx + dy*qy + dz*qz) / det; if (v < 0 || u + v > 1) continue;
    if ((e2x*qx + e2y*qy + e2z*qz) / det > 0) n++;
  }
  return n % 2 === 1;
}

/* the space shapes, in the same coordinates as the element meshes (offset found from one element streamed on the page) */
function locShapes(L, spaceIds, out) {
  const M = L.modelID, m = new THREE.Matrix4(), v = new THREE.Vector3();
  const read = (ids, each) => ifc.StreamMeshes(M, ids, fm => {
    const tri = [], box = new THREE.Box3();
    for (let i = 0; i < fm.geometries.size(); i++) {
      const pg = fm.geometries.get(i), g = ifc.GetGeometry(M, pg.geometryExpressID), V = ifc.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), I = ifc.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
      m.fromArray(pg.flatTransformation);
      for (let q = 0; q < I.length; q++) { v.set(V[I[q]*6], V[I[q]*6+1], V[I[q]*6+2]).applyMatrix4(m); tri.push(v.x, v.y, v.z); box.expandByPoint(v); }
      g.delete();
    }
    if (tri.length) each(fm.expressID, tri, box);
  });
  if (spaceIds) { try { read(spaceIds, (id, tri, box) => out.set(id, {tri:new Float32Array(tri), box})); } catch (err) { console.warn('rooms: space shapes', err); } return out; }
  /* align (called once at the end, without ids): the element meshes may have been built elsewhere (a worker) with another origin; compare one element read here */
  const [id0, m0] = L.meshes.entries().next().value || [];
  if (id0 != null && m0.geometry.boundingBox && out.size) { let b1 = null; try { read([id0], (id, tri, box) => { b1 = box; }); } catch {}
    if (b1) { const d = m0.geometry.boundingBox.min.clone().sub(b1.min); if (d.length() > 1e-6) for (const s of out.values()) { s.box.translate(d); for (let i = 0; i < s.tri.length; i += 3) { s.tri[i] += d.x; s.tri[i+1] += d.y; s.tri[i+2] += d.z; } } } }
  return out;
}

function* locSteps(L) {
  const M = L.modelID, loc = {sp:new Map(), of:new Map(), ready:false}; let n = 0; const step = () => ++n % LOC_EVERY === 0;
  const spaces = locIds(M, WebIFC.IFCSPACE), storeys = new Map();
  for (const id of locIds(M, WebIFC.IFCBUILDINGSTOREY)) { const l = lineOf(L, id); storeys.set(id, String(val(l.Name) || val(l.LongName) || 'Level #' + id)); }
  for (const id of spaces) { const l = lineOf(L, id), a = String(val(l.Name) || '').trim(), b = String(val(l.LongName) || '').trim(); loc.sp.set(id, [a, b !== a ? b : ''].filter(Boolean).join(' ') || 'Space #' + id); }
  /* who holds what: containment, aggregation / nesting, references, boundaries, openings filled by doors */
  const cont = new Map(), par = new Map(), refs = new Map(), bnd = new Map(), fill = new Map();
  const add = (m, k, v) => { if (k == null || v == null) return; (m.get(k) || m.set(k, new Set()).get(k)).add(v); };
  for (const rid of locIds(M, WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const s = locRef(r.RelatingStructure); for (const o of [].concat(r.RelatedElements || [])) cont.set(locRef(o), s); }
  for (const t of [WebIFC.IFCRELAGGREGATES, WebIFC.IFCRELNESTS]) for (const rid of locIds(M, t)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const s = locRef(r.RelatingObject); for (const o of [].concat(r.RelatedObjects || [])) if (!par.has(locRef(o))) par.set(locRef(o), s); }
  if (WebIFC.IFCRELREFERENCEDINSPATIALSTRUCTURE) for (const rid of locIds(M, WebIFC.IFCRELREFERENCEDINSPATIALSTRUCTURE)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const s = locRef(r.RelatingStructure); if (loc.sp.has(s)) for (const o of [].concat(r.RelatedElements || [])) add(refs, locRef(o), s); }
  for (const rid of locIds(M, WebIFC.IFCRELFILLSELEMENT)) { let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } fill.set(locRef(r.RelatingOpeningElement), locRef(r.RelatedBuildingElement)); }
  for (const rid of locIds(M, WebIFC.IFCRELSPACEBOUNDARY)) { if (step()) yield; let r; try { r = ifc.GetLine(M, rid, false); } catch { continue; } const s = locRef(r.RelatingSpace), e = locRef(r.RelatedBuildingElement); if (loc.sp.has(s) && e != null) add(bnd, fill.get(e) ?? e, s); }
  const up = id => cont.get(id) ?? par.get(id);
  const levelOf = id => { for (let x = id, i = 0; x != null && i < 40; x = up(x), i++) if (storeys.has(x)) return storeys.get(x); return ''; };
  const roomOf = id => { for (let x = up(id), i = 0; x != null && i < 40; x = up(x), i++) { if (loc.sp.has(x)) return x; if (storeys.has(x)) return null; } return null; };
  /* the space shapes (spaces are not drawn, so they are read here) */
  const shapes = new Map();
  for (let i = 0; i < spaces.length; i += 20) { yield; locShapes(L, spaces.slice(i, i + 20), shapes); }
  if (shapes.size) locShapes(L, null, shapes);
  const inRooms = p => { const out = []; for (const [sid, s] of shapes) if (s.box.containsPoint(p) && locInside(s.tri, p)) out.push(sid); return out; };
  const P = new THREE.Vector3(), C = new THREE.Vector3(), S = new THREE.Vector3();
  for (const [id, mesh] of L.meshes) {
    if (step()) yield;
    const cls = mesh.userData.cls, o = {level:levelOf(id), rooms:[], from:null, to:null, by:''}, rs = new Set();
    const r0 = roomOf(id); if (r0 != null) { rs.add(r0); o.by = 'contained'; }
    for (const s of refs.get(id) || []) rs.add(s);
    const bs = [...(bnd.get(id) || [])];
    if (locIsOpening(cls)) {
      if (bs.length) { o.from = bs[0]; o.to = bs[1] ?? null; o.by = 'boundary'; }
      else if (shapes.size && mesh.geometry.boundingBox) { /* a point a little past each face of the thin side */
        const b = mesh.geometry.boundingBox; b.getCenter(C); b.getSize(S); const ax = S.x <= S.z ? 'x' : 'z', d = S[ax] / 2 + 0.3, y = Math.min(b.max.y, b.min.y + 1); /* the page is Y-up */
        P.copy(C); P.y = y; P[ax] -= d; const a = inRooms(P)[0] ?? null; P.copy(C); P.y = y; P[ax] += d; const c = inRooms(P)[0] ?? null;
        if (a != null || c != null) { o.from = a ?? c; o.to = a != null ? c : null; o.by = o.by || 'geometry'; }
      }
      for (const s of [o.from, o.to]) if (s != null) rs.add(s);
    } else if (shapes.size && mesh.geometry.boundingBox) { /* the centre and 8 points just inside the corners */
      const b = mesh.geometry.boundingBox; b.getCenter(C); b.getSize(S); let hit = false;
      for (const p of [[0, 0, 0], ...[-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [x, y, z])))]) {
        P.set(C.x + p[0] * S.x * 0.4, C.y + p[1] * S.y * 0.4, C.z + p[2] * S.z * 0.4);
        for (const s of inRooms(P)) { if (!rs.has(s)) hit = true; rs.add(s); }
      }
      if (hit && !o.by) o.by = 'geometry';
    }
    if (!rs.size && bs.length) { bs.forEach(s => rs.add(s)); o.by = 'boundary'; }
    o.rooms = [...rs];
    if (!o.level && o.rooms.length) o.level = levelOf(o.rooms[0]);
    if (o.level || o.rooms.length) loc.of.set(id, o);
  }
  loc.shapes = shapes; loc.spLevel = new Map(spaces.map(id => [id, levelOf(id)])); /* kept for locAtPoint */
  loc.ready = true; loc.spaces = spaces.length; L.loc = loc; L.locRun = null;
}

/* after a scene change, work through the models in slices while the page is idle */
let locOn = false;

function locBackground() {
  if (locOn) return; locOn = true;
  const later = f => window.requestIdleCallback ? requestIdleCallback(f, {timeout:300}) : setTimeout(f, 16);
  const next = () => {
    if (typeof busy !== 'undefined' && busy) return setTimeout(next, 500);
    const L = views.find(v => v.role === 'view' && !v.loc?.ready); if (!L) { locOn = false; return; }
    const run = L.locRun ||= locSteps(L);
    later(dl => {
      if (!views.includes(L)) { L.locRun = null; return next(); }
      const end = performance.now() + Math.max(4, Math.min(12, dl?.timeRemaining?.() ?? 12));
      try { while (!L.loc?.ready && performance.now() < end) if (run.next().done) break; }
      catch (err) { console.warn('rooms', err); L.loc = {sp:new Map(), of:new Map(), ready:true, failed:err.message}; L.locRun = null; }
      if (L.loc?.ready) locDone(L);
      next();
    });
  };
  next();
}

/* when a model's rooms are known: copy them into the search index (fields Location.Room, Location.Level…) and refresh Properties */
function locDone(L) {
  locPatch(L);
  cmtLocFill();   // comments: tag the ones on this model with level and room (comments/comments.js)
  if ([...sel].some(k => k.startsWith(L.k + ':')) && !$('p-props').hidden) renderProps();
}

function locPatch(L) {
  if (!L.loc?.ready || !L.idx || L.locPatched === L.idx) return; L.locPatched = L.idx;
  for (const [id, e] of L.idx) { const o = locOf(L, id); if (!o) continue;
    if (o.level) e.props['Location.Level'] = o.level; if (o.rooms.length) e.props['Location.Room'] = o.rooms.join(', ');
    if (o.from) e.props['Location.From room'] = o.from; if (o.to) e.props['Location.To room'] = o.to; }
}

/* Comments & review and others: locOf(key) or locOf(L, expressID) or locOf(expressID) (active model) →
   {level, rooms:[names], from, to, by} with room names like "101 Office"; null until worked out or when nothing is known */
function locOf(a, b) {
  let L = null, id = null;
  if (a && typeof a === 'object' && a.meshes) { L = a; id = +b; }
  else if (typeof a === 'string' && a.includes(':')) ({L, id} = parseKey(a));
  else { id = +a; L = (active && active.meshes.has(id) ? active : views.find(v => v.role === 'view' && v.meshes.has(id))) || null; }
  const o = L?.loc?.ready ? L.loc.of.get(id) : null; if (!o) return null;
  const nm = s => s == null ? null : L.loc.sp.get(s) || null;
  return {level:o.level || '', rooms:o.rooms.map(nm).filter(Boolean), from:nm(o.from), to:nm(o.to), by:o.by};
}

/* the room(s) and level at a point in the 3D view (scene coordinates), e.g. a comment pinned where there is no item:
   {level, rooms:[names]} from the first model whose space volumes hold the point, or null */
function locAtPoint(p) {
  const P = new THREE.Vector3(), inv = new THREE.Matrix4();
  for (const L of views) { if (L.role !== 'view' || !L.loc?.ready || !L.loc.shapes?.size) continue;
    P.copy(p).applyMatrix4(inv.copy(L.group.matrixWorld).invert()); const ids = [];
    for (const [sid, s] of L.loc.shapes) if (s.box.containsPoint(P) && locInside(s.tri, P)) ids.push(sid);
    if (ids.length) return {level:L.loc.spLevel.get(ids[0]) || '', rooms:ids.map(s => L.loc.sp.get(s)).filter(Boolean)}; }
  return null;
}

/* rows for Properties: [label, value, search field] */
function locRows(L, id) {
  if (L.idx) locPatch(L);
  const o = locOf(L, id); if (!o) return [];
  const rows = [];
  if (o.level) rows.push(['Level', o.level, 'Location.Level']);
  if (o.rooms.length && !(o.from || o.to)) rows.push([o.rooms.length > 1 ? 'Rooms' : 'Room', o.rooms.join(', '), 'Location.Room']);
  if (o.from || o.to) { rows.push(['From room', o.from || 'Outside', o.from ? 'Location.From room' : null]); rows.push(['To room', o.to || 'Outside', o.to ? 'Location.To room' : null]); }
  return rows;
}
