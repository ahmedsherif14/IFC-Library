'use strict';
/* measure/ifc-qty.js: the element's own IFC quantity beside a measured Face area or Volume (one element) */

/* the element's IFC quantity (SI) when the file has one: {ifc:{k:'area'|'vol', v}} or {} */
function mkIfcQ(key, k) {
  try { const q = r3ItemQty(key); if (!q || q.est?.[k] || !(q[k] > 0)) return {}; return {ifc:{k, v:+q[k].toFixed(9)}}; } catch { return {}; }
}

function wire_measure_ifc_qty() {
  for (const k of ['farea', 'vol']) { const f = MXF[k]; MXF[k] = mk => f(mk) + (mk.ifc?.v ? '  (IFC ' + (mk.ifc.k === 'vol' ? fmtVol(mk.ifc.v) : fmtArea(mk.ifc.v)) + ')' : ''); }
}
