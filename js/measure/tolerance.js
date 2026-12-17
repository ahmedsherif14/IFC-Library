'use strict';
/* measure/tolerance.js: IFC quantity beside a measured area or volume, and target ± tolerance on a measurement (green / red) */

/* the element's own IFC quantity (in SI), when the file has one: {ifc:{k:'area'|'vol', v}} or {} */
function mkIfcQ(key, k) {
  try { const q = r3ItemQty(key); if (!q || q.est?.[k] || !(q[k] > 0)) return {}; return {ifc:{k, v:+q[k].toFixed(9)}}; } catch { return {}; }
}

/* targets work on measurements whose value is a length */
const TOL_LEN = ['dist', 'perp', 'short', 'poly', 'rad', 'clr', 'chain', 'elev'];
const mkTolOn = m => m && m.tgt != null && TOL_LEN.includes(m.type);
const mkTolOk = m => Math.abs(measureValue(m) - m.tgt) <= (m.tol || 0) + 1e-9;
const mkTolCol = m => mkTolOn(m) ? (mkTolOk(m) ? '#16a34a' : '#dc2626') : null;

function mkTolHtml(m) {
  if (!TOL_LEN.includes(m.type)) return '';
  return '<h4>Target</h4><div class="mkpbtns"><label class="mkpl">Value<input data-mt="tgt" value="' + (m.tgt != null ? esc(fmtLen(m.tgt)) : '') + '" placeholder="e.g. 12\'-6&quot;" style="width:110px"></label>' +
    '<label class="mkpl">±<input data-mt="tol" value="' + (m.tol ? esc(fmtLen(m.tol)) : '') + '" placeholder="1/8&quot;" style="width:80px"></label></div>' +
    (mkTolOn(m) ? '<p class="mute" style="margin:2px 0">' + (mkTolOk(m) ? '✓ Within tolerance' : '✗ Off by ' + esc(fmtLen(measureValue(m) - m.tgt, true))) + '</p>' : '');
}

function wire_measure_tolerance() {
  /* the IFC quantity after the measured value */
  for (const k of ['farea', 'vol']) { const f = MXF[k]; MXF[k] = mk => f(mk) + (mk.ifc?.v ? '  (IFC ' + (mk.ifc.k === 'vol' ? fmtVol(mk.ifc.v) : fmtArea(mk.ifc.v)) + ')' : ''); }
  mkPop.addEventListener('keydown', e => { if (e.target.dataset?.mt && e.key === 'Enter') e.target.blur(); });
  mkPop.addEventListener('change', e => {
    const k = e.target.dataset?.mt; if (!k || !mkPopM) return; const m = mkPopM, t = e.target.value.trim();
    if (!t) { if (k === 'tgt') { delete m.tgt; delete m.tol; } else m.tol = 0; }
    else { const v = parseLen(t); if (!isFinite(v)) return toast('Could not read that; try 12\'-6" or 3.8 m'); if (k === 'tgt') m.tgt = +v.toFixed(6); else m.tol = +Math.abs(v).toFixed(6); }
    renderMarkups();
    if (mkTolOn(m)) toast(mkTolOk(m) ? 'Within tolerance' : 'Out of tolerance');
  });
}
