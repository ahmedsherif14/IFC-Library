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

/* the old separate 'Colour by sets' box is merged into the profiler (Set rows); kept as a no-op for init order */
function wire_colours_by_sets_2() {}
