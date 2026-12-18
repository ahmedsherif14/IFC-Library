// Opens IFC files with web-ifc (the reader the IFC Library app uses) and checks what the app needs:
// elements with geometry, storeys, rooms, property sets, and the export stamp.
// Usage: node check-ifc.mjs <file.ifc> [expectGuidWithPset]   (run from a folder where web-ifc is installed)
import * as WebIFC from 'web-ifc';
import fs from 'fs';

const [file, psetGuid] = process.argv.slice(2);
const api = new WebIFC.IfcAPI();
await api.Init();
const id = api.OpenModel(new Uint8Array(fs.readFileSync(file)), { COORDINATE_TO_ORIGIN: true });
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const count = t => api.GetLineIDsWithType(id, t).size();

const head = fs.readFileSync(file, 'utf8').slice(0, 4000);
check(/IfcLibraryExport \[ILS-1;/.test(head), 'header has the IfcLibraryExport stamp');
check(count(WebIFC.IFCBUILDINGSTOREY) > 0, 'storeys: ' + count(WebIFC.IFCBUILDINGSTOREY));
console.log('     walls ' + count(WebIFC.IFCWALL) + ', doors ' + count(WebIFC.IFCDOOR) + ', spaces ' + count(WebIFC.IFCSPACE) + ', proxies ' + count(WebIFC.IFCBUILDINGELEMENTPROXY));

let meshes = 0, verts = 0;
api.StreamAllMeshes(id, m => {
  meshes++;
  for (let i = 0; i < m.geometries.size(); i++) {
    const g = api.GetGeometry(id, m.geometries.get(i).geometryExpressID);
    verts += g.GetVertexDataSize() / 6;
  }
});
check(meshes > 0 && verts > 0, `geometry: ${meshes} meshes, ${verts} vertices`);

if (psetGuid) {
  // find element by GlobalId, then its property sets
  let found = 0, hasPset = false;
  for (const t of [WebIFC.IFCBUILDINGELEMENTPROXY, WebIFC.IFCWALL, WebIFC.IFCSLAB, WebIFC.IFCMEMBER, WebIFC.IFCPLATE, WebIFC.IFCCOVERING, WebIFC.IFCDOOR]) {
    const ids = api.GetLineIDsWithType(id, t);
    for (let i = 0; i < ids.size(); i++) {
      const line = api.GetLine(id, ids.get(i));
      if (line.GlobalId?.value !== psetGuid) continue;
      found = ids.get(i);
      const psets = await api.properties.getPropertySets(id, found, true);
      const p = psets.find(s => s.Name?.value === 'IfcLibrary_Export');
      hasPset = !!p && p.HasProperties.some(x => x.Name.value === 'FromRoom' || x.Name.value === 'ToRoom');
    }
  }
  check(found > 0, 'element ' + psetGuid + ' found');
  check(hasPset, 'element has the IfcLibrary_Export property set with room values');
}
api.CloseModel(id);
console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL WEB-IFC CHECKS PASSED');
process.exit(fails ? 1 : 0);
