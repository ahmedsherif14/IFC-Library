'use strict';
/* colours/by-sets.js: Colours > colour by saved sets */

const MYSETS = {id:'p:mysets', name:'My sets (each set its own colour)', rules:[], rest:'keep'};

function wire_colours_by_sets() {
  PRESETS.push(MYSETS);
}

const myKey = () => 'setCols.' + projOf();

function mySets() { return store.get(myKey(), {on:{}, rest:'keep'}); }

function mySetsApply() {
  const st = mySets(), sets = projSets();
  MYSETS.rules = sets.filter(s => st.on[s.id]).map(s => ({f:'Set', op:'=', v:s.name, color:st.on[s.id], opacity:1}));
  MYSETS.rest = st.rest || 'keep';
}

function mySetsSave(st) { store.set(myKey(), st); mySetsApply(); if (lookSel !== 'p:mysets') setLook('p:mysets'); else { scheduleLooks(); renderLooks(true); } }

function wire_colours_by_sets_2() {
  $('p-look').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.ms) { e.stopPropagation(); const st = mySets(), i = projSets().findIndex(s => s.id === t.dataset.ms); if (t.checked) st.on[t.dataset.ms] = st.on[t.dataset.ms] || MK_PAL[(i < 0 ? 0 : i) % MK_PAL.length]; else delete st.on[t.dataset.ms]; mySetsSave(st); }
    else if (t.dataset.msr != null) { e.stopPropagation(); const st = mySets(); st.rest = t.value; mySetsSave(st); }
  }, true);
  $('p-look').addEventListener('click', e => {
    const b = e.target.closest('[data-msc]'), off = e.target.closest('[data-msoff]');
    if (off) { e.stopPropagation(); setLook(''); return; }
    if (!b) return; e.stopPropagation(); const st = mySets(), id = b.dataset.msc;
    colPick(b, st.on[id], c => { if (!c) return; st.on[id] = c; mySetsSave(st); });
  }, true);
  $('p-look').addEventListener('toggle', e => { if (e.target.classList?.contains('mysets')) store.set('msOpen', e.target.open); }, true);
}
