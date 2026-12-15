'use strict';
/* analyse/shared.js: shared state and colours for the round-3 analysis tools (r3 helpers, pass / fail colours) */

/* ================= round 3: smart search, model check, cost, schedule, site overlay, sharing, COBie, clearer properties,
   IFC export settings, location check, takeoff, sketches, model health, version timeline ================= */
const R3 = {};

function wire_analyse_shared() {
  { const st = document.createElement('style');
    st.textContent = '.r3box{position:absolute;z-index:6;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 6px 20px #0002;font-size:12.5px;padding:8px 10px}' +
    '#r3to{left:10px;bottom:10px;max-width:min(460px,calc(100% - 20px));max-height:40%;overflow:auto}#r3to .hd{display:flex;gap:6px;align-items:center;justify-content:space-between;font-weight:600;margin-bottom:4px}#r3to .ln{padding:2px 0;border-top:1px dashed var(--line)}#r3to .ln:first-of-type{border-top:0}#r3to .tot{font-weight:600;border-top:1px solid var(--line);margin-top:3px;padding-top:3px}' +
    '#r3chip{left:50%;top:10px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:4px 6px 4px 10px}#r3chip i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:3px;vertical-align:-1px}' +
    '#r3loc{left:50%;top:46px;transform:translateX(-50%);max-width:min(620px,calc(100% - 20px));border-color:#f59e0b;background:color-mix(in srgb,var(--panel) 88%,#f59e0b);display:grid;gap:6px}#r3loc b{color:#b45309}' +
    '#r3sk{position:absolute;inset:0;z-index:5;pointer-events:none;touch-action:none}#r3sk.draw{pointer-events:auto;cursor:crosshair}#r3sknote{left:10px;top:10px}' +
    '#r3ovl{position:absolute;inset:0;z-index:4;pointer-events:none;display:flex;align-items:center;justify-content:center;overflow:hidden}#r3ovl img{width:100%;height:100%;object-fit:contain}#r3ovl.pick{pointer-events:auto;cursor:crosshair}#r3ro{right:10px;bottom:10px;max-width:340px}#r3ovl svg{position:absolute;inset:0;width:100%;height:100%}' +
    '.r3chips{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}.r3chips span{background:color-mix(in srgb,var(--acc) 14%,transparent);border-radius:99px;padding:1px 8px;font-size:12px}.r3chips span.no{background:#e11d4818;text-decoration:line-through}' +
    '.r3b{font-size:11px;border-radius:99px;padding:0 6px;margin-left:4px;font-weight:600}.r3b.new{background:#e11d4822;color:#be123c}.r3b.open{background:#f59e0b22;color:#b45309}.r3b.ok{background:#16a34a22;color:#15803d}' +
    '.r3t{width:100%;border-collapse:collapse;font-size:12.5px}.r3t td,.r3t th{padding:3px 4px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.r3t th{font-weight:600}.r3t td.n,.r3t th.n{text-align:right;white-space:nowrap}.r3t input,.r3t select{width:100%;min-width:0}' +
    '.r3g{border:1px solid var(--line);border-radius:8px;margin:6px 0;padding:2px 8px}.r3g>summary{cursor:pointer;font-weight:600;padding:4px 0}' +
    '.r3pg{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0 2px}.r3pg button{font-size:12px;padding:2px 8px}.r3pg button.on{background:var(--acc);color:#fff}' +
    '.r3pr td:first-child{width:44%}.r3pr .ty{opacity:.6;font-size:11px;margin-left:4px}.r3pr .pin{background:none;border:0;padding:0 2px;cursor:pointer;opacity:.35}.r3pr .pin.on,.r3pr .pin:hover{opacity:1;color:#f59e0b}' +
    '.r3row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0}.r3row>input,.r3row>select{flex:1 1 120px;min-width:0}.r3warn{color:#b45309}.r3bad{color:#be123c}.r3good{color:#15803d}.r3mono{font-family:ui-monospace,monospace;font-size:12px}' +
    '.r3t2 th{font-weight:600;text-align:left}.r3t2 input,.r3t2 select{width:100%;min-width:0}.r3tag{font-size:10px;opacity:.65;border:1px solid var(--line);border-radius:4px;padding:0 3px;margin-left:3px}.r3pa{float:right;white-space:nowrap}.r3pa button{padding:0 3px;opacity:.35}.r3kv tr:hover .r3pa button,.r3pa .on{opacity:1}.r3pin.on{color:#f59e0b;opacity:1}';
    document.head.appendChild(st); }
}

const r3VL = () => views.filter(v => v.role === 'view');

const r3Proj = () => fnSafe(projOf());

const r3Get = (k, d) => store.get('r3.' + k, d), r3Put = (k, v) => store.set('r3.' + k, v);

const r3Num = v => { const n = num(v); return n == null ? null : n; };

const r3Fmt = (x, d = 2) => (+x).toLocaleString(undefined, {maximumFractionDigits:d});

const r3Stage = () => stage;

function r3Float(id, cls) { let e = $(id); if (!e) { e = document.createElement('div'); e.id = id; e.className = 'r3box ' + (cls || ''); e.hidden = true; r3Stage().appendChild(e); } return e; }

/* materials this round adds follow the section planes like the built-in ones */
const r3Mats = [];

const r3Mat = o => { const m = mat(o); r3Mats.push(m); return m; };

let matA, matB, matPass, matFail, matWip;

function wire_analyse_shared_2() {
  matA = r3Mat({color:0xe11d48, emissive:0x4a0010});
  matB = r3Mat({color:0x16a34a, emissive:0x053a18});
  matPass = r3Mat({color:0x22c55e, emissive:0x063a17});
  matFail = r3Mat({color:0xef4444, emissive:0x4a0b0b});
  matWip = r3Mat({color:0xf59e0b, emissive:0x3a2400});
}

/* per-element colour overrides (clash A/B, model check pass/fail) and "grey out the rest", applied after the normal paint */
const r3Over = new Map();

let r3Ghost = false, r3OverWhy = '';

function r3ClearColours_0(quiet) {
  const had = r3Over.size || r3Ghost; r3Over.clear(); r3Ghost = false;
  if (R3.isoMine) { isoSet = null; R3.isoMine = false; applyVis(); }
  r3OverWhy = ''; paint(); if (had && !quiet) toast('Colours cleared');
}

function r3ChipUi() {
  const c = r3Float('r3chip'), on = r3Over.size > 0 || r3Ghost || R3.isoMine; c.hidden = !on; if (!on) return;
  const sw = (c, t, ml) => '<i style="background:' + c + (ml ? ';margin-left:6px' : '') + '"></i>' + t + ' ', LG = {clash:[['#e11d48', 'A'], ['#16a34a', 'B']], ids:[['#22c55e', 'passes'], ['#ef4444', 'fails']], sched:[['#f59e0b', 'in progress'], ['#cbd5e1', 'not started']], dev:[['#22c55e', 'within'], ['#f59e0b', 'near'], ['#ef4444', 'outside']]}[r3OverWhy];
  const legend = LG ? '<span>' + LG.map((x, i) => sw(x[0], x[1], i)).join('') + '</span>' : '';
  const html = legend + '<span class="mute">' + ({clash:'Clash colours', ids:'Model check colours', sched:'Schedule colours', dev:'Deviation colours'}[r3OverWhy] || 'Highlight') + (r3Ghost ? ', rest greyed' : R3.isoMine ? ', isolated' : '') + '</span><button class="ic" data-r3clr>Clear</button>';
  if (c.innerHTML !== html) c.innerHTML = html;
}

function wire_analyse_shared_3() {
  document.addEventListener('click', e => { if (e.target.closest?.('[data-r3clr]')) r3ClearColours(); });
  for (const [k, l] of R3SECTIONS) if (!MORE.some(x => x[0] === k)) MORE.push([k, l]);
  /* ---------- clashes: A red, B green, grey out / isolate the rest, section box, groups, status across runs, settings per pair ---------- */
  R3.ck = r3Get('ckui', {mode:'ghost', box:false, group:'none'});
}

/* toolbar sections this round adds (panels open in the side panel like the other tools) */
const R3SECTIONS = [['share', 'Share', 'review'], ['timeline', 'Versions', 'review'], ['sketch', 'Sketch', 'review'], ['takeoff', 'Takeoff', 'analyse'], ['ids', 'Model check', 'analyse'], ['health', 'Model health', 'analyse'], ['cost', 'Cost', 'analyse'], ['sched', 'Schedule', 'analyse'], ['ovl', 'Site overlay', 'analyse'], ['ifcset', 'IFC settings', 'analyse']];

const r3Rerender = sec => { if (moreSec === sec && !$('p-more')?.hidden) renderMore(); };

function wire_analyse_shared_4() {
  R3.to = {on:r3Get('takeoff', true), closed:false, rows:null};
}

function r3ClearColours(q) { const f = r3ClearColours_0; if (r3OverWhy === 'sched') { r3SchStop(); R3.sch.on = false; } return f(q); }
