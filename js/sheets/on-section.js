'use strict';
/* sheets/on-section.js: sheets that move with a section */

/* ---------- a sheet that moves with a section plane ---------- */
const shLink = new Map();

 // sheet id → {sec, n0, d0, piv, B}
const linkable = s => sections.filter(x => !x.box && (s.align?.kind === 'plan' ? Math.abs(x.n.y) > 0.9 : Math.abs(x.n.y) < 0.9));

function linkM(s) {
  const L = shLink.get(s.id); if (!L) return null;
  if (!sections.includes(L.sec)) { shLink.delete(s.id); return null; }
  let n = L.sec.n.clone().normalize(), d = L.sec.d; if (n.dot(L.n0) < 0) { n.negate(); d = -d; }
  const q = new THREE.Quaternion().setFromUnitVectors(L.n0, n), o = 0, mv = n.clone().multiplyScalar(d + o - n.dot(L.piv)).add(L.piv);
  return new THREE.Matrix4().makeTranslation(mv.x, mv.y, mv.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-L.piv.x, -L.piv.y, -L.piv.z)).multiply(L.B);
}

function sheetWorldL(s, lift = 0) { const W = sheetWorld(s.align, lift), T = s.align && linkM(s); return T ? T.multiply(W) : W; }

function linkSheet(s, sec, quiet) {
  if (!s?.align) return;
  if (!sec) { shLink.delete(s.id); if (!quiet) toast(sheetLabel(s) + ' is back where it was aligned'); }
  else {
    const B = linkM(s) || new THREE.Matrix4(), r = sheetRect(s), piv = new THREE.Vector3((r[0]+r[2])/2, -(r[1]+r[3])/2, 0).applyMatrix4(B.clone().multiply(sheetWorld(s.align)));
    shLink.set(s.id, {sec, n0:sec.n.clone().normalize(), d0:sec.d, piv, B});
    if (!quiet) toast(sheetLabel(s) + ' now moves with “' + sec.name + '”');
  }
  secLinkMoved(); renderSheets(); renderSections();
}

const linkSel = (s, attr) => '<select ' + attr + ' aria-label="Sheet moves with"><option value="">Nothing (stays where aligned)</option>' + linkable(s).map(x => '<option value="' + x.id + '"' + (shLink.get(s.id)?.sec === x ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>';
