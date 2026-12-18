#!/usr/bin/env node
/* tools/smoke.mjs: headless smoke test of the whole app. Run it before every publish:

     node tools/smoke.mjs [--ifc path/to/model.ifc] [--keep]

   It serves this repo on a local port (lib/ comes from npm into tools/.lib the first time; lib/ is never in the repo),
   opens the app in headless Chromium with an IFC model opened from disk (no library storage needed), then clicks every
   ribbon tab, every side tab, every Settings section, each side panel position, Float / Hidden / Side for every panel
   and tool window, the folded rail with each fly-out, glass modes and phone mode, and checks that nothing is off screen
   in a small window. It fails (exit code 1) on any page error, console error or entry in the app's own error log.
   Needs Node 18+ and Playwright (`require('playwright')`). --keep leaves the browser state screenshots in /tmp/smoke-*.png. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), arg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const KEEP = args.includes('--keep');
const DEFAULT_IFC = ['/mnt/project-files/Moved chats/IFC file navigation interface-2e375df6/CHL_Copings_CO-4_CO-6_IFC4_Rev03.ifc', path.join(ROOT, 'tools/sample.ifc')];
const IFC = arg('--ifc') || DEFAULT_IFC.find(f => fs.existsSync(f)) || null;

/* ---------- lib/: three, OrbitControls, web-ifc, fflate from npm, cached in tools/.lib ---------- */
function ensureLib() {
  const dir = path.join(ROOT, 'tools/.lib'), want = ['three.module.min.js', 'three.core.js', 'OrbitControls.js', 'web-ifc-api.js', 'web-ifc.wasm', 'fflate.js'];
  if (want.every(f => fs.existsSync(path.join(dir, f)))) return dir;
  fs.mkdirSync(dir, {recursive: true});
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ifclib-'));
  for (const p of ['three', 'web-ifc@0.0.81', 'fflate']) execSync('npm pack -q ' + p, {cwd: tmp, stdio: 'ignore'});
  for (const f of fs.readdirSync(tmp).filter(f => f.endsWith('.tgz'))) { const d = path.join(tmp, f.replace(/\.tgz$/, '')); fs.mkdirSync(d); execSync('tar xzf "' + path.join(tmp, f) + '" -C "' + d + '"'); }
  const pk = n => path.join(tmp, fs.readdirSync(tmp).find(f => f.startsWith(n) && !f.endsWith('.tgz')), 'package');
  const cp = (a, b) => fs.copyFileSync(a, path.join(dir, b));
  cp(path.join(pk('three-'), 'build/three.module.js'), 'three.module.min.js');
  cp(path.join(pk('three-'), 'build/three.core.js'), 'three.core.js');
  cp(path.join(pk('three-'), 'examples/jsm/controls/OrbitControls.js'), 'OrbitControls.js');
  cp(path.join(pk('web-ifc-'), 'web-ifc-api.js'), 'web-ifc-api.js');
  cp(path.join(pk('web-ifc-'), 'web-ifc.wasm'), 'web-ifc.wasm');
  cp(path.join(pk('fflate-'), 'umd/index.js'), 'fflate.js');
  return dir;
}

/* ---------- a tiny static server: repo files, lib/ from the cache ---------- */
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png'};
function serve(libDir) {
  return new Promise(res => {
    const srv = http.createServer((q, r) => {
      let u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/') u = '/index.html';
      const f = u.startsWith('/lib/') ? path.join(libDir, u.slice(5)) : path.join(ROOT, u);
      if (!f.startsWith(ROOT) && !f.startsWith(libDir)) { r.writeHead(403); return r.end(); }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream'}); r.end(b); });
    });
    srv.listen(0, '127.0.0.1', () => res(srv));
  });
}

/* ---------- the run ---------- */
const {chromium} = require('playwright');
const libDir = ensureLib(), srv = await serve(libDir), url = 'http://127.0.0.1:' + srv.address().port + '/index.html';
const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport: {width: 1600, height: 900}});
const problems = [], log = [];
page.on('pageerror', e => problems.push('page error: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) problems.push('console error: ' + m.text().slice(0, 300)); });
const wait = ms => page.waitForTimeout(ms);
async function step(name, fn, arg) {
  const n = problems.length;
  try { const r = await page.evaluate(fn, arg); log.push((problems.length > n ? '✗ ' : '✓ ') + name + (r ? '  ' + (typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 160) : '')); }
  catch (e) { problems.push(name + ': ' + e.message.split('\n')[0]); log.push('✗ ' + name); }
  await wait(200);
}

await page.goto(url); await wait(3000);
if (IFC) { await page.setInputFiles('#file', IFC); await page.waitForFunction(() => /elements/.test(document.querySelector('.stb')?.textContent || ''), null, {timeout: 60000}).catch(() => problems.push('model did not open: ' + IFC)); await wait(800); log.push('✓ opened ' + path.basename(IFC)); }
else log.push('! no IFC given (--ifc), testing without a model');

await step('ribbon tabs', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const out = []; for (const b of document.querySelectorAll('.ribtabs button[data-rib-t]')) { b.click(); await w(80); out.push(b.dataset.ribT); } return out.length + ' tabs'; });
await step('side tabs', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); let n = 0; for (const b of document.querySelectorAll('.side button[data-dkt]')) { if (!b.offsetParent) continue; b.click(); await w(80); n++; } return n + ' tabs'; });
await step('open Settings', async () => { document.querySelector('.ribset')?.click(); await new Promise(r => setTimeout(r, 200)); return document.querySelector('.setdlg')?.hidden === false ? '' : 'NOT OPEN'; });
await step('Settings sections', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const bad = []; let n = 0; for (const b of document.querySelectorAll('.setnav button')) { b.click(); await w(120); n++; const p = document.querySelector('.setdlg .setpane'); if (p.scrollWidth > p.clientWidth + 2) bad.push(b.dataset.ssec + ' scrolls sideways'); } if (bad.length) throw new Error(bad.join(', ')); return n + ' sections'; });
await step('side panel positions', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-ssec="panels"]').click(); await w(150); for (const v of ['right', 'top', 'bottom', 'float', 'left']) { document.querySelector('[data-sset="sidepos"][data-v="' + v + '"]')?.click(); await w(250); const s = document.querySelector('.side').getBoundingClientRect(); if (s.width < 50 || s.height < 50) throw new Error(v + ': side panel collapsed'); } });
await step('Float / Hidden / Side for every panel and tool window', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const ks = [...new Set([...document.querySelectorAll('[data-sset^="pnl:"]')].map(b => b.dataset.sset))], off = [];
  for (const k of ks) { for (const v of ['float', 'hide', 'dock']) { document.querySelector('[data-sset="' + k + '"][data-v="' + v + '"]')?.click(); await w(100); }
    if (document.querySelector('[data-sset="' + k + '"].on')?.dataset.v !== 'dock') off.push(k); }
  if (off.length) throw new Error('did not come back to Side: ' + off.join(', ')); return ks.length + ' panels'; });
await step('rail on and off', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-ux="rail"][data-v="1"]')?.click(); await w(250); const a = document.body.classList.contains('rail'); document.querySelector('[data-ux="rail"][data-v="0"]')?.click(); await w(250); if (!a || document.body.classList.contains('rail')) throw new Error('rail did not switch'); });
await step('glass modes', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-ssec="look"]').click(); await w(150); for (const v of ['liquid', 'frost', 'off']) { document.querySelector('[data-ux="glass"][data-v="' + v + '"]')?.click(); await w(200); } });
await step('phone mode on and off', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-ssec="general"]').click(); await w(150); document.querySelector('[data-sset="phone"]').click(); await w(400); const a = document.body.classList.contains('phone'); document.querySelector('[data-sset="phone"]').click(); await w(400); if (!a || document.body.classList.contains('phone')) throw new Error('phone mode did not switch'); });
await step('Esc closes Settings', async () => { document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await new Promise(r => setTimeout(r, 200)); const d = document.querySelector('.setdlg'); if (!d.hidden) { document.querySelector('[data-setdone]')?.click(); throw new Error('Esc did not close Settings'); } });
await step('command search (Ctrl+K): open, run every panel, window, Settings and ribbon entry, Esc closes', async () => { const w = ms => new Promise(r => setTimeout(r, ms)), key = (k, o = {}) => (document.activeElement || document).dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true, ...o}));
  key('k', {ctrlKey: true}); await w(150); const d = document.getElementById('palette'); if (!d || d.hidden) throw new Error('Ctrl+K did not open it'); const inp = d.querySelector('input'); let n = 0;
  for (const what of ['Panel', 'Tool window', 'Settings', 'Toolbar tab']) { const labels = window.__ifcPalette().filter(i => i.where === what).map(i => i.l); for (const l of labels) { if (d.hidden) { key('k', {ctrlKey: true}); await w(80); } inp.value = l; inp.dispatchEvent(new Event('input')); await w(40); const top = d.querySelector('.palist li span')?.textContent; if (top !== l) throw new Error('"' + l + '" is not first (got "' + top + '")'); key('Enter'); await w(200); n++; if (!d.hidden) throw new Error(l + ': did not run'); document.querySelector('[data-setdone]')?.click(); } }
  key('k', {ctrlKey: true}); await w(80); key('Escape'); await w(80); if (!d.hidden) throw new Error('Esc did not close it'); return n + ' entries'; });
await step('model data API (window.IFCLIB)', async () => { const A = window.IFCLIB; if (!A) throw new Error('IFCLIB missing'); A.help();
  const s = A.summary(); if (!s.length || !s[0].elements) throw new Error('summary empty'); const cls = Object.keys(s[0].classes)[0]; const els = A.elements({class: cls}); if (!els.length) throw new Error('no ' + cls + ' elements');
  const e = A.element(els[0].key); if (!e || !e.Class) throw new Error('element() empty'); A.models(); A.projects(); A.loaded(); A.comments(); A.issues(); await A.clashes();
  if (A.select(els.slice(0, 2).map(x => x.key)) !== Math.min(2, els.length)) throw new Error('select failed'); A.select([]); JSON.stringify([s, els.slice(0, 5), e]); return els.length + ' ' + cls; });
await step('workspaces: save two layouts and switch back', async () => { const w = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s);
  q('.ribset')?.click(); await w(200); q('[data-ssec="panels"]').click(); await w(150);
  const save = async n => { q('#wsname').value = n; q('[data-ws="save"]').click(); await w(150); };
  const mode = () => q('[data-sset="pnl:library"].on')?.dataset.v;
  await save('smoke A'); const a = mode(); q('[data-sset="pnl:library"][data-v="' + (a === 'float' ? 'dock' : 'float') + '"]').click(); await w(300); const b = mode(); await save('smoke B');
  q('#wssel').value = 'smoke A'; q('[data-ws="use"]').click(); await w(400); if (mode() !== a) throw new Error('A did not come back: ' + mode());
  q('#wssel').value = 'smoke B'; q('[data-ws="use"]').click(); await w(400); if (mode() !== b) throw new Error('B did not come back: ' + mode());
  q('#wssel').value = 'smoke A'; q('[data-ws="use"]').click(); await w(300);
  for (const n of ['smoke A', 'smoke B']) { q('#wssel').value = n; const d = q('[data-ws="del"]'); d.click(); d.click(); await w(150); }
  q('[data-setdone]')?.click(); await w(150); return a + ' → ' + b + ' → ' + a; });
await step('status bar and icon-button labels', async () => { const t = document.querySelector('.stb .stx')?.textContent || ''; if (!/selected/i.test(t)) throw new Error('status bar: "' + t + '"');
  const bad = [...document.querySelectorAll('button')].filter(b => b.offsetParent && !/[\p{L}\p{N}]/u.test(b.textContent || '') && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby')).map(b => b.id || b.className || b.outerHTML.slice(0, 40));
  if (bad.length) throw new Error(bad.length + ' icon buttons without a name: ' + bad.slice(0, 6).join(', ')); return t; });
await step('Settings search, theme and UI size', async () => { const w = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s), vis = e => e && !e.hidden && e.offsetParent;
  q('.ribset')?.click(); await w(200); const box = q('#setq'); if (!box) throw new Error('no search box');
  const type = async t => { box.value = t; box.dispatchEvent(new Event('input')); await w(250); };
  await type('glass'); const navs = [...document.querySelectorAll('.setnav button[data-ssec]')].filter(vis).map(b => b.dataset.ssec);
  if (!navs.includes('look') || navs.length > 3) throw new Error('glass → sections ' + navs.join(','));
  const rows = [...document.querySelectorAll('.setpane .setrow')].filter(vis).map(r => r.querySelector('.setl')?.textContent); if (!rows.some(r => /glass/i.test(r)) || rows.length > 4) throw new Error('glass → rows ' + rows.join(' | '));
  await type('zzqqxx'); if (!q('.setqnone')) throw new Error('no "nothing matches" note'); await type('');
  if ([...document.querySelectorAll('.setnav button[data-ssec]')].some(b => b.hidden)) throw new Error('clearing did not bring sections back');
  q('[data-ssec="look"]').click(); await w(200); const out = [];
  for (const [k, v] of [['theme', 'light'], ['theme', 'dark'], ['uiSize', 'compact'], ['uiSize', 'large'], ['theme', 'system'], ['uiSize', 'normal']]) { q('[data-thm="' + k + '"][data-v="' + v + '"]').click(); await w(150); out.push(v + ':' + (document.documentElement.dataset.theme || '-') + '/' + (document.body.classList.contains('ui-compact') ? 'c' : document.body.classList.contains('ui-large') ? 'l' : 'n')); }
  q('[data-setdone]')?.click(); await w(150); return out.join(' '); });
await step('Quick Access, ribbon tabs, layout undo, tour', async () => { const w = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s), out = [];
  q('#m-orb').dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, clientX: 300, clientY: 80})); await w(150);
  const add = q('.qamenu:not([hidden]) [data-qam]'); if (!add) throw new Error('no Quick Access menu'); add.click(); await w(200);
  q('.ribtabs [data-rib-t="qa"]')?.click(); await w(150);   // Quick Access is its own ribbon tab
  const cp = q('.qagrp:not([hidden]) [data-qa="m-orb"]'); if (!cp) throw new Error('not in Quick Access'); cp.click(); await w(150); if (!q('#m-orb').classList.contains('on')) throw new Error('Quick Access copy did not run Orbit'); q('#m-sel').click(); out.push('qa');
  q('.ribset').click(); await w(200); q('[data-ssec="panels"]').click(); await w(150);
  const rb = q('[data-ribshow="view"]'); rb.checked = false; rb.dispatchEvent(new Event('change', {bubbles: true})); await w(150); if (!q('[data-rib-t="view"]').hidden) throw new Error('View tab not hidden');
  rb.checked = true; rb.dispatchEvent(new Event('change', {bubbles: true})); await w(150); if (q('[data-rib-t="view"]').hidden) throw new Error('View tab not back'); out.push('tabs');
  const mode = () => q('[data-sset="pnl:library"].on')?.dataset.v, a = mode(); await w(1700);
  q('[data-sset="pnl:library"][data-v="' + (a === 'float' ? 'dock' : 'float') + '"]').click(); await w(1800); const b = mode();
  q('[data-setdone]')?.click(); await w(200);
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true})); await w(600);
  q('.ribset').click(); await w(200); q('[data-ssec="panels"]').click(); await w(150); const c = mode(); q('[data-setdone]')?.click(); await w(150);
  if (c !== a) throw new Error('Ctrl+Z did not undo the layout: ' + a + ' → ' + b + ' → ' + c); out.push('undo ' + a + '→' + b + '→' + c);
  window.__ifcTour(); await w(200); let n = 0; while (!q('.tourcard').hidden && n < 8) { q('.tourcard [data-tour="next"]').click(); await w(120); n++; } if (!q('.tourcard').hidden) throw new Error('tour did not end'); out.push('tour ' + n);
  q('#m-orb').dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, clientX: 300, clientY: 80})); await w(150); q('.qamenu:not([hidden]) [data-qam]').click(); await w(150);
  return out.join(', '); });
await step('folded rail: every fly-out opens below the toolbar', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); window.__sideSize?.('min'); await w(300); const bar = document.getElementById('bar').getBoundingClientRect().bottom, bad = []; let n = 0;
  for (const b of document.querySelectorAll('.dkrail button[data-dkr]')) { b.click(); await w(120); n++; const f = document.getElementById('dkFly'); if (f.hidden) continue; if (f.getBoundingClientRect().top < bar - 1) bad.push(b.dataset.dkr + ' under toolbar'); if (!f.querySelector('.dkflbody').children.length) bad.push(b.dataset.dkr + ' empty'); }
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})); window.__sideSize?.('normal'); await w(300); if (bad.length) throw new Error(bad.join(', ')); return n + ' tabs'; });
await step('toolbar tool windows', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); for (const id of ['frbtn', 'mv']) { document.getElementById(id)?.click(); await w(500); document.getElementById(id)?.click(); await w(300); } });
await step('Project axes from the IFC file, then undo', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const b = document.getElementById('frbtn'); if (document.getElementById('frpanel').hidden) b.click(); await w(300); document.getElementById('axifc')?.click(); await w(300); const t = document.querySelector('#frpanel .axifc .mute')?.textContent || ''; const tag = document.getElementById('frtag')?.textContent || ''; document.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true})); await w(300); const tag2 = document.getElementById('frtag')?.textContent || ''; b.click(); await w(200); return t + ' | ' + tag + ' | after undo: ' + tag2; });
await step('Project axes: save, use and remove a named system; coordinates readout; north arrow', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const $ = id => document.getElementById(id), b = $('frbtn'); if ($('frpanel').hidden) b.click(); await w(300);
  if (!$('axsysname') || !$('axcoord')) throw new Error('panel rows missing'); const out = [];
  const cv = $('cv'), r = cv.getBoundingClientRect(); document.querySelector('.home')?.click(); await w(600); let hit = false; for (let j = 1; j < 24 && !hit; j++) for (let i = 1; i < 32 && !hit; i++) { cv.dispatchEvent(new PointerEvent('pointermove', {clientX: r.left + r.width * i / 32, clientY: r.top + r.height * j / 24, bubbles: true})); await w(20); hit = !/Hover/.test($('axcoord').textContent); } out.push($('axcoord').textContent);
  document.querySelector('[data-axm="angles"]')?.click(); await w(200); const z = $('frz'); if (z) { z.value = '20'; z.dispatchEvent(new Event('change', {bubbles: true})); await w(300); }
  out.push('north ' + ($('axnorth')?.hidden === false ? 'shown' : 'hidden'));
  $('axsysname').value = 'Smoke'; $('axsyssave').click(); await w(300); out.push([...$('axsyspick').options].map(o => o.value).filter(Boolean).join(','));
  $('frrst')?.click(); await w(200); const p = $('axsyspick'); p.value = 'Smoke'; p.dispatchEvent(new Event('change', {bubbles: true})); await w(300); out.push(document.getElementById('frtag')?.textContent || '');
  $('axsyspick').value = 'Smoke'; $('axsysdel')?.click(); await w(200); $('frrst')?.click(); await w(200); b.click(); await w(200); return out.join(' | '); });
await step('Project axes: ±90 and 15° chips, 3-point pick, import JSON, undo', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const $ = id => document.getElementById(id), b = $('frbtn'), tag = () => $('frtag')?.textContent || ''; if ($('frpanel').hidden) b.click(); await w(300); const out = [];
  document.querySelector('[data-axm="angles"]')?.click(); await w(200); document.querySelector('[data-axrot="90"]')?.click(); await w(200); document.querySelector('[data-axrot="90"]')?.click(); await w(200); out.push(tag()); document.querySelector('[data-axz="15"]')?.click(); await w(200); out.push(tag());
  const z = $('frz'); z.value = '29.7'; z.dispatchEvent(new Event('change', {bubbles: true})); await w(200); out.push(tag());
  document.querySelector('[data-axm="points"]')?.click(); await w(200); $('p3pick')?.click(); await w(100);
  const cv = $('cv'), r = cv.getBoundingClientRect(), hits = [];
  for (let j = 1; j < 24 && hits.length < 3; j++) for (let i = 1; i < 32 && hits.length < 3; i++) { const x = r.left + r.width * i / 32, y = r.top + r.height * j / 24; cv.dispatchEvent(new PointerEvent('pointermove', {clientX: x, clientY: y, bubbles: true})); }
  // click three spread points along the grid; a miss gives a toast and is retried with the next cell
  let n = 0; for (let j = 1; j < 24 && n < 3; j += 1) for (let i = 1; i < 32 && n < 3; i += 3) { const x = r.left + r.width * i / 32, y = r.top + r.height * j / 24; const before = document.querySelectorAll('canvas').length; cv.dispatchEvent(new PointerEvent('pointerdown', {clientX: x, clientY: y, button: 0, bubbles: true})); await w(30); const t = document.querySelector('.toast, #toast')?.textContent || ''; if (/along the X|XY plane|3 points|same|X line/.test(t)) n++; }
  await w(300); out.push('3pt: ' + tag());
  const json = JSON.stringify({type: 'ifc-library-project-axes', version: 1, frame: {rx: 0, ry: 0, rz: 45}, origin: [1, 2, 3], systems: [{name: 'Imported', frame: {rz: 10}}]}), inp = $('aximpf'), dt = new DataTransfer(); dt.items.add(new File([json], 'a.json', {type: 'application/json'})); inp.files = dt.files; inp.dispatchEvent(new Event('change', {bubbles: true})); await w(500); out.push('import: ' + tag() + ' systems ' + ([...($('axsyspick')?.options || [])].filter(o => o.value).length));
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true})); await w(300); out.push('undo: ' + tag());
  $('frrst')?.click(); await w(200); b.click(); await w(200); return out.join(' | '); });
await step('North arrow: shown in Global and Project, true north angle, hide and show', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const $ = id => document.getElementById(id), b = $('frbtn'), vis = () => $('axnorth')?.hidden === false ? 'shown' : 'hidden'; if ($('frpanel').hidden) b.click(); await w(300); const out = [];
  document.querySelector('[data-axseg="panel"] [data-axs="global"]')?.click(); await w(200); out.push('global ' + vis());
  document.querySelector('[data-axseg="panel"] [data-axs="project"]')?.click(); await w(200); out.push('project ' + vis());
  const nd = $('axnorthdeg'); nd.value = '30'; nd.dispatchEvent(new Event('change', {bubbles: true})); await w(200); out.push('north ' + $('axnorthdeg').value + ' ' + ($('axnorth').firstChild.style.transform || ''));
  const c = $('axnshow'); c.checked = false; c.dispatchEvent(new Event('change', {bubbles: true})); await w(200); out.push('off ' + vis()); c.checked = true; c.dispatchEvent(new Event('change', {bubbles: true})); await w(200); out.push('on ' + vis());
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true})); await w(300); out.push('undo ' + ($('axnorthdeg')?.value));
  b.click(); await w(200); if (/hidden/.test(out[0] + out[1]) || !/on shown/.test(out.join())) throw new Error(out.join(' | ')); return out.join(' | '); });
await step('H / I / R / Esc with nothing selected', async () => { for (const k of ['h', 'i', 'r', 'Escape']) document.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true})); });
await page.setViewportSize({width: 1024, height: 640}); await wait(500);
await step('small window: nothing off screen', async () => { const out = []; for (const e of document.querySelectorAll('.bar, .side, .stb, .fwin:not([hidden]), .cube')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1)) out.push((e.id || e.className).toString().slice(0, 20)); } if (out.length) throw new Error('off screen: ' + out.join(', ')); });
if (KEEP) await page.screenshot({path: '/tmp/smoke-small.png'});
await page.setViewportSize({width: 1600, height: 900}); await wait(300);
/* close a model while it is still being indexed in the background: nothing may keep reading its (closed) IFC */
if (IFC) {
  await page.setInputFiles('#file', IFC); await wait(1100);
  await step('close a model right after it opens', async () => { const w = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('.side button[data-dkt="models"]')?.click(); await w(200);
    const rows = [...document.querySelectorAll('#p-view .acc')]; if (!rows.length) throw new Error('no model in Models');
    rows[rows.length - 1].querySelector('button[data-act="exp"]')?.click(); await w(150);
    const rm = [...document.querySelectorAll('#p-view .acc [data-act="rm"]')].pop(); if (!rm) throw new Error('no remove button'); rm.click(); await w(2500);
    return document.querySelectorAll('#p-view .acc').length + ' model(s) left'; });
}
const appErrors = await page.evaluate(() => window.__ifcErrors?.() || '');
if (appErrors) problems.push('app error log:\n' + appErrors);
if (KEEP) await page.screenshot({path: '/tmp/smoke-end.png'});
/* touch devices start in phone mode while the page loads (not switched later): a fresh touch tablet must start cleanly */
{ const ctx = await browser.newContext({viewport: {width: 1200, height: 800}, hasTouch: true}), tp = await ctx.newPage(), n = problems.length;
  tp.on('pageerror', e => problems.push('touch start: page error: ' + e.message));
  tp.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) problems.push('touch start: console error: ' + m.text().slice(0, 300)); });
  await tp.goto(url); await tp.waitForTimeout(3000);
  if (IFC) { await tp.setInputFiles('#file', IFC); await tp.waitForFunction(() => /elements/.test(document.querySelector('.stb')?.textContent || ''), null, {timeout: 60000}).catch(() => problems.push('touch start: model did not open')); }
  const st = await tp.evaluate(() => ({phone: document.body.classList.contains('phone'), err: window.__ifcErrors?.() || ''}));
  if (KEEP) await tp.screenshot({path: '/tmp/smoke-touch.png'});
  if (st.err) problems.push('touch start: app error log:\n' + st.err);
  log.push((problems.length > n ? '✗ ' : '✓ ') + 'touch device from the start (1200 px, hasTouch)' + (st.phone ? '  phone mode on' : ''));
  await ctx.close(); }
await browser.close(); srv.close();

console.log(log.join('\n'));
if (problems.length) { console.log('\nFAILED, ' + problems.length + ' problem(s):\n- ' + [...new Set(problems)].join('\n- ')); process.exit(1); }
console.log('\nPASSED');
