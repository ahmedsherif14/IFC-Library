'use strict';
/* core/keys.js: keyboard: arrow-key nudges, Esc back to Select, your own shortcuts */

/* ---------- arrow keys: move the view like Navisworks; with Move open, nudge the selected items ---------- */
let nudgeIn;

function wire_core_keys() {
  nudgeIn = store.get('nudge', '');
  addEventListener('keydown', e => {
    if (!/^(Arrow(Up|Down|Left|Right)|PageUp|PageDown)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || walk || !views.length) return;
    const ae = document.activeElement; if (ae && ae !== document.body && ae !== cv && !(stage.contains(ae) && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(ae.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (!$('mvpanel').hidden && sel.size) return nudgeSel(e.key, e.shiftKey);
    navKey(e.key, e.shiftKey);
  });
}

const nudgeLen = () => { const v = parseLen(nudgeIn); return isFinite(v) && v > 0 ? v : units === 'mm' || units === 'm' ? 0.05 : 0.0254; };

function nudgeSel(key, big) {
  const keys = [...sel].filter(k => meshByKey.get(k)?.userData.L.role === 'view'); if (!keys.length) return toast('Select items to move');
  const step = nudgeLen()*(big ? 10 : 1);
  if (key === 'PageUp' || key === 'PageDown') return moveSel2(0, 0, key === 'PageUp' ? step : -step, 0);
  const A = itemAxes(keys[0]), up = new THREE.Vector3(0, 1, 0), fwd = camera.getWorldDirection(new THREE.Vector3()); fwd.addScaledVector(up, -fwd.dot(up));
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 1, 0).applyQuaternion(camera.quaternion).addScaledVector(up, -new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).dot(up));
  fwd.normalize(); const right = fwd.clone().cross(up).normalize();
  const want = key === 'ArrowUp' ? fwd : key === 'ArrowDown' ? fwd.clone().negate() : key === 'ArrowRight' ? right : right.clone().negate();
  const dx = A.x.dot(want), dy = A.y.dot(want);
  if (Math.abs(dx) >= Math.abs(dy)) moveSel2(Math.sign(dx)*step, 0, 0, 0); else moveSel2(0, Math.sign(dy)*step, 0, 0);
}

function navKey(key, shift) {
  const tgt = controls.target, pos = camera.position, dist = Math.max(pos.distanceTo(tgt), 0.05), dir = tgt.clone().sub(pos).normalize(), up = new THREE.Vector3(0, 1, 0);
  const right = dir.clone().cross(up); if (right.lengthSq() < 1e-8) right.set(1, 0, 0).applyQuaternion(camera.quaternion); right.normalize();
  const sz = sceneBox && !sceneBox.isEmpty() ? sceneBox.getSize(new THREE.Vector3()).length() : 20, step = Math.max(Math.min(dist*0.06, sz*0.05), 0.05);
  const shiftBy = v => { pos.add(v); tgt.add(v); };
  tween = null;
  if (key === 'PageUp' || key === 'PageDown') shiftBy(up.clone().multiplyScalar(key === 'PageUp' ? step : -step));
  else if (shift && (key === 'ArrowLeft' || key === 'ArrowRight')) shiftBy(right.clone().multiplyScalar(key === 'ArrowRight' ? step : -step));
  else if (shift) shiftBy((ortho ? camera.up.clone().applyQuaternion(camera.quaternion).projectOnPlane(dir).normalize() : up.clone()).multiplyScalar(key === 'ArrowUp' ? step : -step));
  else if (key === 'ArrowUp' || key === 'ArrowDown') {
    const s = key === 'ArrowUp' ? 1 : -1;
    if (ortho) { const nd = Math.max(dist*(s > 0 ? 0.9 : 1/0.9), 0.05); pos.copy(tgt).addScaledVector(dir, -nd); }
    else { const f = dir.clone().addScaledVector(up, -dir.dot(up)); if (f.lengthSq() < 1e-6) f.copy(dir); f.normalize(); shiftBy(f.multiplyScalar(s*step)); }
  } else {
    const a = (key === 'ArrowLeft' ? 1 : -1)*Math.PI/60;
    if (ortho) shiftBy(right.clone().multiplyScalar(key === 'ArrowRight' ? step : -step));
    else { const v = tgt.clone().sub(pos).applyAxisAngle(up, a); tgt.copy(pos).add(v); }
  }
  camera.lookAt(tgt); controls.update(); redraw();
}

function wire_core_keys_2() {
  /* ================= Esc ends the current tool and goes back to Select ================= */
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    let did = false;
    if (!$('mvpanel').hidden) { $('mvpanel').hidden = true; did = true; }
    if (typeof orgPick !== 'undefined' && orgPick) { orgPick = false; did = true; }
    const ms = $('m-sel'); if (ms && !ms.classList.contains('on')) { ms.click(); did = true; }
    if (did) toast('Back to Select');
  });
  { const f = renderMovePanel; renderMovePanel = function (...a) { const r = f(...a); const l = $('mvpanel').querySelector('.mvcol'); if (l) for (const n of l.childNodes) if (n.nodeType === 3 && /moved/i.test(n.textContent)) n.textContent = n.textContent.replace(/moved items/i, 'transformed items').replace(/moved/i, 'transformed'); return r; }; }
}

/* your own shortcuts: any toolbar command, any key */
const cmdList = () => [...document.querySelectorAll('.bar .tb[id]')].map(b => { const tab = b.closest('[data-rib]')?.dataset.rib || '', lbl = (b.querySelector('span')?.textContent || b.title || b.id).trim(); return {id:b.id, l:lbl, tab}; }).filter((c, i, a) => c.l && a.findIndex(x => x.id === c.id) === i);

let keymap;

function wire_core_keys_3() {
  keymap = store.get('keymap', {});
}

const comboOf = e => { if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null; const k = e.key.length === 1 ? e.key.toUpperCase() : e.key; return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k; };
