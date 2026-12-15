'use strict';
/* measure/refface-volume.js: reference face and volume tools */

/* ================= reference face: set a face once, then measure square to it from any point ================= */
let refFace = null;

function wire_measure_refface_volume() {
  { const p = $('ms-perp'); if (p) p.insertAdjacentHTML('afterend', '<button id="ms-ref" class="tb" title="Reference face: click a face once, then click any points to measure each one square to that face’s plane"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + MKICO.ref + '</svg><span>Ref. face</span></button>'); }
  $('ms-ref').onclick = () => setMeasure('ref');
  mkVolGo = $('ms-vol')?.onclick;
  mkVol = document.createElement('div');
  mkVol.className = 'mkvol';
  mkVol.hidden = true;
  mkVol.innerHTML = '<div class="mkvhd"><b>Volume</b><button class="ic" data-mv="x" title="Close">✕</button></div><ol>' +
    '<li><b>Select the elements</b> in the model or the tree (Ctrl+click adds more). <span class="mkvn mute"></span></li>' +
    '<li><b>Add the measurement:</b> <button data-mv="go" class="on">Add volume measurement</button> <button data-mv="x">Cancel</button></li></ol>' +
    '<p class="mute">The volume is worked out from each element’s 3D shape, so it is only as exact as the model.</p>';
  { const o = document.querySelector('#mkpanel .mkopts'); (o || $('mklist')).after(mkVol); }
  if ($('ms-vol')) $('ms-vol').onclick = () => volCard(mkVol.hidden);
  mkVol.addEventListener('click', e => {
    const b = e.target.closest('[data-mv]'); if (!b) return; e.stopPropagation();
    if (b.dataset.mv === 'x') return volCard(false);
    if (!volKeys().length) return toast('Select the elements to measure first');
    mkVolGo?.(); volCard(false);
  });
}

function refMarker(F, hint) {
  const g = new THREE.Group(), n = F.n.clone().normalize(), a = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), u = a.cross(n).normalize(), w = n.clone().cross(u), h = secWpp(F.p) * 42;
  const pts = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => F.p.clone().addScaledVector(u, i * h).addScaledVector(w, j * h));
  const m = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]]), hint ? mkFillLight : mkFill); m.renderOrder = 998;
  g.add(m, seg([...pts, pts[0]], hint ? mLineLight : mLine)); return g;
}

/* ================= volume: step by step ================= */
let mkVolGo;

let mkVol;

const volKeys = () => [...sel].filter(k => meshByKey.get(k)?.visible);

function volOf(ks) {
  let v = 0;
  for (const k of ks) { const T = triWorld(meshByKey.get(k)); let s = 0; for (let i = 0; i < T.length; i += 9) s += (T[i]*(T[i+4]*T[i+8] - T[i+5]*T[i+7]) - T[i+1]*(T[i+3]*T[i+8] - T[i+5]*T[i+6]) + T[i+2]*(T[i+3]*T[i+7] - T[i+4]*T[i+6]))/6; v += Math.abs(s); }
  return v;
}

let volT = 0;

function volLive() {
  if (mkVol.hidden) return; clearTimeout(volT);
  volT = setTimeout(() => {
    const ks = volKeys(), n = mkVol.querySelector('.mkvn'), go = mkVol.querySelector('[data-mv="go"]');
    go.disabled = !ks.length;
    if (!ks.length) { n.textContent = 'Nothing selected yet.'; return; }
    if (ks.length > 2000) { n.textContent = ks.length + ' selected (too many to total live; the measurement still adds them up).'; return; }
    try { n.textContent = ks.length + ' selected · about ' + fmtVol(volOf(ks)); } catch { n.textContent = ks.length + ' selected'; }
  }, 200);
}

function volCard(on) { mkVol.hidden = !on; $('ms-vol')?.classList.toggle('on', on); if (on) { $('mkpanel').classList.add('open'); $('mkpanel').classList.remove('mkcol'); volLive(); } }

function wire_measure_refface_volume_2() {
  /* the right-click menu's Volume adds it at once, as before */
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-cx="vol"]'); if (!b || !mkVolGo) return; e.stopImmediatePropagation(); e.preventDefault(); b.closest('.pctx,[class*="ctx"]')?.setAttribute('hidden', ''); try { ctx3.hidden = true; } catch {} mkVolGo(); }, true);
}

/* ================= reference face: pairs of points ================= */
let refA = null;

function wire_measure_refface_volume_3() {
  /* Esc drops a half-made pair first, then the next Esc ends the tool */
  addEventListener('keydown', e => { if (e.key === 'Escape' && measureMode === 'ref' && refA) { e.stopImmediatePropagation(); refA = null; updatePreview(null); toast('Pair cleared. Esc again stops.'); } }, true);
  { const b = $('ms-ref'); if (b) b.title = 'Reference face: click a face once, then click two points at a time; each pair is measured square to that face. Stays on until Esc or another tool.'; }
  /* ================= Volume: adds the selection's volume straight to the measurement list (Takeoff stays its own tool) ================= */
  if ($('ms-vol')) {
    $('ms-vol').title = 'Volume of the selected elements: adds it straight to the measurement list. Select the elements first (Ctrl+click adds more).';
    $('ms-vol').onclick = () => {
      mkVol.hidden = true;
      if (!volKeys().length) return toast('Select the elements first (Ctrl+click adds more), then click Volume: it goes straight into the measurement list');
      mkVolGo?.();
    };
  }
}

function wire_measure_refface_volume_4() {
  document.addEventListener('click', e => { const t = e.target.closest?.('[data-r3to2="add"]'); if (!t) return; e.stopPropagation(); if (!sel.size) return toast('Select elements first'); mkVolGo?.(); toast('Volume added to the measurements'); });
}
