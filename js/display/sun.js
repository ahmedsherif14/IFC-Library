'use strict';
/* display/sun.js: sun shadows from date, time, latitude and true north; ground plane with a soft contact shadow */

/* ---------- where north is: the model's IFC true north (file XY), turned into world directions ---------- */
function sunNorthFile(L) {
  if (L._tn !== undefined) return L._tn;
  let tn = null;
  try { for (const id of lidsOf(L.modelID, WebIFC.IFCGEOMETRICREPRESENTATIONCONTEXT)) { const c = gl(L.modelID, id), t = c && gl(L.modelID, vv(c.TrueNorth)), r = [].concat(t?.DirectionRatios || []).map(x => +vv(x) || 0); if (r.length >= 2 && (r[0] || r[1])) { tn = [r[0], r[1]]; break; } } } catch {}
  return (L._tn = tn);
}

function sunLatOf(L) { try { const ll = typeof r3SiteLL === 'function' ? r3SiteLL(L) : null; if (ll && isFinite(ll.la)) return ll.la; } catch {} return null; }

/* sun position (degrees): altitude above the horizon and azimuth clockwise from north, from day of year, solar time and latitude */
function sunPos(date, hours, lat) {
  const d0 = new Date(date + 'T00:00:00'), n = isNaN(d0) ? 172 : Math.round((d0 - new Date(d0.getFullYear(), 0, 0))/864e5), r = Math.PI/180;
  const dec = 23.44*Math.sin(r*360/365*(284 + n))*r, H = 15*(hours - 12)*r, phi = lat*r;
  const alt = Math.asin(Math.sin(phi)*Math.sin(dec) + Math.cos(phi)*Math.cos(dec)*Math.cos(H));
  const az = Math.atan2(-Math.cos(dec)*Math.sin(H), Math.sin(dec)*Math.cos(phi) - Math.cos(dec)*Math.cos(H)*Math.sin(phi));
  return {alt:alt/r, az:((az/r) + 360) % 360};
}

const SUN0 = {pos:new THREE.Vector3(30, 50, 20)};

let sunSig = '', sunOn = false, sunInfo = '';

function sunWant() { return !!dsp.sun && views.length > 0 && sceneBox && !sceneBox.isEmpty() && perfLvl < 2; }

function sunMeshes(on) {
  scene.traverse(o => { if (!o.isMesh || o.userData.noShadow || gridG === o.parent || levG === o.parent) return; if (o.castShadow !== on || o.receiveShadow !== on) { o.castShadow = on; o.receiveShadow = on; } });
}

function sunMatsDirty() { scene.traverse(o => { const m = o.material; if (!m) return; for (const x of [].concat(m)) x.needsUpdate = true; }); }

function applySun() {
  const want = sunWant();
  if (!want) {
    sunInfo = dsp.sun && perfLvl >= 2 ? 'Off while auto performance is lowering quality' : '';
    if (sunOn) { sunOn = false; sun.castShadow = false; renderer.shadowMap.enabled = false; sunMeshes(false); sun.position.copy(SUN0.pos); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); sunMatsDirty(); }
    return redraw();
  }
  const L = active || views.find(v => v.role === 'view'), T = L.group.matrixWorld.clone().multiply(L.coord);
  const up = IFC2W(0, 0, 1).transformDirection(T).normalize(), tn = sunNorthFile(L) || [0, 1];
  const N = IFC2W(tn[0], tn[1], 0).transformDirection(T).normalize(), E = IFC2W(tn[1], -tn[0], 0).transformDirection(T).normalize();
  const lat = dsp.sunLat === '' || dsp.sunLat == null ? (sunLatOf(L) ?? 30) : +dsp.sunLat;
  const [hh, mm] = String(dsp.sunTime || '15:00').split(':').map(Number), p = sunPos(dsp.sunDate || '2026-06-21', (hh || 0) + (mm || 0)/60, lat);
  const alt = Math.max(p.alt, 3)*Math.PI/180, az = p.az*Math.PI/180;
  const dir = N.clone().multiplyScalar(Math.cos(alt)*Math.cos(az)).addScaledVector(E, Math.cos(alt)*Math.sin(az)).addScaledVector(up, Math.sin(alt)).normalize();
  const B = sceneBox.clone(); if (groundG.visible) B.expandByObject(groundG);
  const c = B.getCenter(new THREE.Vector3()), R = Math.max(B.getSize(new THREE.Vector3()).length()/2, 1);
  sun.position.copy(c).addScaledVector(dir, R*2); sun.target.position.copy(c); if (!sun.target.parent) scene.add(sun.target); sun.target.updateMatrixWorld();
  const sc = sun.shadow.camera; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = R*0.1; sc.far = R*4; sc.updateProjectionMatrix();
  sun.shadow.mapSize.set(dsp.sunQ === 'high' ? 4096 : 2048, dsp.sunQ === 'high' ? 4096 : 2048); sun.shadow.map?.dispose(); sun.shadow.map = null;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = R/1500;
  if (!sunOn) { sunOn = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; sun.castShadow = true; sunMatsDirty(); }
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; sunMeshes(true);
  sunInfo = p.alt < 0 ? 'The sun is below the horizon then: shown just above it' : 'Sun ' + Math.round(p.alt) + '\u00b0 high, from ' + Math.round(p.az) + '\u00b0 (latitude ' + (+lat).toFixed(1) + '\u00b0' + (sunNorthFile(L) ? ', true north from the file' : ', north = file Y') + ')';
  redraw();
}

/* ---------- ground plane: a large plane under the model that takes the sun's shadow; ambient shading darkens it where the model
   meets it (the contact shadow) ---------- */
const groundG = new THREE.Group();

function buildGround() {
  clearGroup(groundG); groundG.visible = !!dsp.ground && views.length > 0 && sceneBox && !sceneBox.isEmpty(); if (!groundG.visible) return redraw();
  const B = sceneBox, s = B.getSize(new THREE.Vector3()), c = B.getCenter(new THREE.Vector3()), y = B.min.y - Math.max(s.y*0.001, 0.005), big = Math.max(s.x, s.z)*4 + 20;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(big, big), new THREE.MeshStandardMaterial({color:new THREE.Color(dsp.groundCol || '#d9d4c7'), roughness:1, metalness:0}));
  g.rotation.x = -Math.PI/2; g.position.set(c.x, y, c.z); g.receiveShadow = true; g.userData.noShadow = true; g.raycast = () => {}; groundG.add(g);
  redraw();
}

function wire_display_sun() {
  for (const [k, v] of Object.entries({sun:false, sunDate:'2026-06-21', sunTime:'15:00', sunLat:'', sunQ:'normal', ground:false, groundCol:'#d9d4c7'})) if (dsp[k] === undefined) dsp[k] = v;
  scene.add(groundG);
  setInterval(() => {
    const sig = [dsp.sun, dsp.sunDate, dsp.sunTime, dsp.sunLat, dsp.sunQ, dsp.ground, dsp.groundCol, perfLvl >= 2, views.map(L => L.k + (L.visible ? 'v' : 'h')).join(','), sceneBox && !sceneBox.isEmpty() ? sceneBox.min.toArray().concat(sceneBox.max.toArray()).map(v => v.toFixed(2)).join(',') : ''].join('|');
    if (sig === sunSig) return; sunSig = sig;
    try { buildGround(); applySun(); } catch (err) { console.warn(err); }
    if (!dspPop.hidden) try { renderDsp(); } catch {}
  }, 700);
}

/* the Display window's Sun and ground group */
function sunHtml(o) {
  return '<div class="dsps"><b>Sun and ground</b><label class="chk"><input type="checkbox" data-dk="sun"' + (dsp.sun ? ' checked' : '') + '> Sun shadows</label>' +
    (dsp.sun ? '<label class="dspr"><span>Date</span><input type="date" data-dk="sunDate" value="' + esc(dsp.sunDate) + '"></label>' +
      '<label class="dspr"><span>Time</span><input type="time" data-dk="sunTime" value="' + esc(dsp.sunTime) + '"></label>' +
      '<label class="dspr"><span>Latitude</span><input type="number" step="0.1" min="-90" max="90" data-dk="sunLat" placeholder="From the file" value="' + esc(dsp.sunLat ?? '') + '"></label>' +
      '<label class="dspr"><span>Shadow quality</span><select data-dk="sunQ">' + o('normal', 'Normal', dsp.sunQ) + o('high', 'High', dsp.sunQ) + '</select></label>' +
      (sunInfo ? '<span class="mute">' + esc(sunInfo) + '.</span>' : '') : '') +
    '<div class="row"><label class="chk"><input type="checkbox" data-dk="ground"' + (dsp.ground ? ' checked' : '') + '> Ground plane</label>' + (dsp.ground ? '<input type="color" data-dk="groundCol" value="' + esc(dsp.groundCol) + '" title="Ground colour" aria-label="Ground colour">' : '') + '</div>' +
    '<span class="mute">North comes from the file\u2019s true north; time is solar time at the site. Ambient shading adds the soft contact shadow where the model meets the ground.</span></div>';
}
