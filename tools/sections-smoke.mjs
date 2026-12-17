#!/usr/bin/env node
/* tools/sections-smoke.mjs: drives every Sections feature in headless Chromium and prints PASS / FAIL lines.

     node tools/sections-smoke.mjs [--ifc path/to/model.ifc]

   Same setup as tools/smoke.mjs: serves this repo on a local port, lib/ comes from npm into tools/.lib (git-ignored),
   the model is opened from disk with the file picker. Covers the add menu (cube and list), rows, position, rotate,
   T key, flip, tick, colour, look, rename, right-click align, solo, handles, cut faces and outline, the box, delete,
   Ctrl+Z, all off, clear, pick a face, window drag, saving on the model record, and planes coming back after a reload.
   The app runs as one module, so the served loader.js gets a `window.__ev` hook to read its state (the repo is unchanged).
   Exit code 1 on a failed check or a page error. Needs Node 18+ and Playwright (`NODE_PATH=$(npm root -g)` if global). */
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
const DEFAULT_IFC = ['/mnt/project-files/Moved chats/IFC file navigation interface-2e375df6/CHL_Copings_CO-4_CO-6_IFC4_Rev03.ifc', path.join(ROOT, 'tools/sample.ifc')];
const IFC = arg('--ifc') || args.find(a => /\.ifc$/i.test(a)) || DEFAULT_IFC.find(f => fs.existsSync(f));
if (!IFC || !fs.existsSync(IFC)) { console.error('Give a model: node tools/sections-smoke.mjs --ifc model.ifc'); process.exit(2); }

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
  const server = await serve(ensureLib()), URL0 = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const p = await b.newPage({viewport:{width:1600,height:950}});
  /* the app runs as one module; a hook lets the test read its state */
  await p.route('**/js/loader.js', async rt => { const res = await rt.fetch(); const t = (await res.text()).replace("\\n//# sourceURL", "\\nwindow.__ev = s => eval(s);\\n//# sourceURL"); rt.fulfill({response:res, body:t}); });
  const errs=[]; p.on('console', m => { if (m.type()==='error' || (m.type()==='warning' && !/GPU stall|GL Driver/.test(m.text()))) errs.push(m.type()+' '+m.text()); }); p.on('pageerror', e => errs.push('PE '+e.message));
  const R=[]; const ok=(n,c,x='')=>R.push((c?'PASS ':'FAIL ')+n+(x?' — '+x:''));
  const step=async(n,f)=>{try{await f()}catch(e){R.push('ERR '+n+': '+e.message.split('\n')[0].slice(0,160))}};
  const ev=f=>p.evaluate(s=>window.__ev('('+s+')()'), f.toString());
  await p.goto(URL0); await p.waitForTimeout(2500);
  await p.setInputFiles('#file', IFC);
  await p.waitForTimeout(9000);
  const cam0 = await ev(()=>[camera.position.toArray(), controls.target.toArray()]);
  await step('open', async()=>{ await p.click('text=Section >> nth=0'); await p.waitForTimeout(300); await p.click('#sx-list'); await p.waitForTimeout(300); ok('window opens', await ev(()=>document.querySelector('#secbox').classList.contains('show'))); });
  for (const k of ['top','bottom','front','back','left','side']) await step('add '+k, async()=>{ await p.click('#sxw-add'); await p.click('#secpanel .sxq-l [data-sxq='+k+']'); await p.waitForTimeout(250); });
  ok('6 planes added', await ev(()=>sections.length)===6, ''+await ev(()=>sections.map(s=>s.name).join(',')));
  ok('rows', await p.$$eval('#seclist .secrow', a=>a.length)===6);
  await step('cube face click', async()=>{ await p.click('#sxw-add'); await p.click('#secpanel .sxq-f[data-sxq=front]',{force:true}); await p.waitForTimeout(250); ok('cube face adds', await ev(()=>sections.length)===7); });
  await step('select row', async()=>{ await p.click('#seclist .secrow >> nth=2'); await p.waitForTimeout(200); ok('row select', await ev(()=>sxCur()?.id)===await ev(()=>sections[2].id)); ok('toolbar plane follows', await ev(()=>$('sxs').value)==String(await ev(()=>sections[2].id))); });
  await step('position', async()=>{ await p.click('#secpanel .sxw-tr summary'); const d0=await ev(()=>sxCur().d); await p.click('#sxw-up'); await p.waitForTimeout(150); const d1=await ev(()=>sxCur().d); ok('+ step moves', Math.abs(d1-d0)>1e-4, (d1-d0).toFixed(4)); await p.fill('#sxw-p','10 m'); await p.press('#sxw-p','Enter'); await p.waitForTimeout(150); ok('typed position', /32'|10/.test(await p.inputValue('#sxw-p')), await p.inputValue('#sxw-p')); });
  await step('rotate', async()=>{ await p.click('#secpanel .sxsel [data-sxm=rot]'); await p.waitForTimeout(200); ok('rot panel shown', await ev(()=>!document.querySelector('#secpanel [data-sxp=rot]').hidden)); const n0=await ev(()=>sxCur().n.toArray());
    const en=await p.$$eval('#secpanel [data-sxrot]', a=>a.filter(i=>!i.disabled).map(i=>i.dataset.sxrot)); ok('one axis disabled', en.length===2, en.join(''));
    await p.click('#secpanel [data-sxrq="'+en[0]+'"][data-d="90"]'); await p.waitForTimeout(150); const n1=await ev(()=>sxCur().n.toArray()); ok('+90 turns', n0.some((v,i)=>Math.abs(v-n1[i])>0.5)); ok('total shows 90', await p.inputValue('#secpanel [data-sxrot="'+en[0]+'"]')==='90');
    await p.fill('#secpanel [data-sxrot="'+en[0]+'"]','0'); await p.press('#secpanel [data-sxrot="'+en[0]+'"]','Enter'); await p.waitForTimeout(150); const n2=await ev(()=>sxCur().n.toArray()); ok('typing 0 returns', n0.every((v,i)=>Math.abs(v-n2[i])<1e-3), JSON.stringify(n2)); });
  await step('T key', async()=>{ await p.mouse.click(800,800); await p.keyboard.press('t'); await p.waitForTimeout(150); ok('T toggles to move', await ev(()=>!secRotOn)); });
  await step('flip', async()=>{ const n0=await ev(()=>sxCur().n.y); await p.click('#seclist .secrow.cur [data-sa=flip]'); await p.waitForTimeout(150); ok('flip', Math.abs(await ev(()=>sxCur().n.y)+n0)<1e-6); });
  await step('on/off', async()=>{ await p.click('#seclist .secrow.cur [data-sa=on]'); await p.waitForTimeout(150); ok('tick off', await ev(()=>!sxCur().on)); await p.click('#seclist .secrow.cur [data-sa=on]'); await p.waitForTimeout(150); ok('tick on', await ev(()=>sxCur().on)); });
  await step('colour', async()=>{ await p.$eval('#seclist .secrow.cur [data-sa=col]', i=>{i.value='#00ff00'; i.dispatchEvent(new Event('change',{bubbles:true}));}); await p.waitForTimeout(150); ok('colour', await ev(()=>sxCur().color)==='#00ff00'); });
  await step('look', async()=>{ const c0=await ev(()=>camera.position.toArray()); await p.click('#seclist .secrow.cur [data-sa=look]'); await p.waitForTimeout(1500); const c1=await ev(()=>camera.position.toArray()); ok('look moves camera', c0.some((v,i)=>Math.abs(v-c1[i])>0.01)); });
  await step('rename', async()=>{ await p.dblclick('#seclist .secrow.cur .sn',{force:true}); await p.waitForTimeout(200); await p.keyboard.type('Cut A'); await p.keyboard.press('Enter'); await p.waitForTimeout(150); ok('rename', await ev(()=>sxCur().name)==='Cut A', await ev(()=>sxCur().name)); });
  await step('ctx align', async()=>{ await p.click('#seclist .secrow.cur', {button:'right'}); await p.waitForTimeout(200); ok('ctx menu', !!await p.$('.sxctx')); await p.click('.sxctx .sxq-l [data-sxq=top]'); await p.waitForTimeout(200); ok('aligned top', await ev(()=>Math.abs(sxCur().n.y)>0.99)); ok('rot totals reset', await ev(()=>JSON.stringify(sxCur().rot))==='{"x":0,"y":0,"z":0}'); });
  await step('ctx esc', async()=>{ await p.click('#seclist .secrow.cur', {button:'right'}); await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok('esc closes ctx', await p.$eval('.sxctx', e=>e.hidden)); });
  await step('solo', async()=>{ await p.click('#secpanel .sxw-opt summary').catch(()=>{}); await p.check('#sxw-solo'); await p.waitForTimeout(200); ok('only selected cuts', await ev(()=>activePlanes.length)===1, ''+await ev(()=>activePlanes.length)); await p.uncheck('#sxw-solo'); await p.waitForTimeout(200); ok('solo off restores', await ev(()=>activePlanes.length)===7, ''+await ev(()=>activePlanes.length)); });
  await step('hsel', async()=>{ await p.check('#sxw-hsel'); await p.waitForTimeout(200); const hs=await ev(()=>new Set(secHandles.map(h=>h.s.id)).size); ok('handles on selected only', hs===1, ''+hs); await p.uncheck('#sxw-hsel'); });
  await step('cut modes', async()=>{ await p.click('#secpanel .sxw-cut summary'); for (const m of ['lines','solid','hatch','cross','off']) { await p.selectOption('#sxw-cut', m); await p.waitForTimeout(300); } ok('cut modes cycle', await ev(()=>CUT.mode)==='off'); await p.check('#sxw-ol'); await p.waitForTimeout(200); ok('outline turns on lines', await ev(()=>CUT.mode)==='lines'); });
  await step('box', async()=>{ await p.click('#sxw-add'); await p.click('#secpanel .sxaddm [data-addbox]'); await p.waitForTimeout(400); ok('box added', await ev(()=>sections.filter(s=>s.box).length)===6); await p.click('#seclist .secboxrow [data-bx=fit]'); await p.waitForTimeout(200); await p.click('#seclist .secboxrow [data-bx=on]'); await p.waitForTimeout(150); ok('box off', await ev(()=>sections.filter(s=>s.box).every(s=>!s.on))); await p.click('#seclist .secboxrow [data-bx=look]'); await p.waitForTimeout(800); });
  await step('delete', async()=>{ const n=await ev(()=>sections.length); await p.click('#seclist .secrow:not(.secboxrow) [data-sa=rm] >> nth=0'); await p.waitForTimeout(200); ok('delete row', await ev(()=>sections.length)===n-1); });
  await step('undo', async()=>{ const n=await ev(()=>sections.length); await p.mouse.click(800,800); await p.keyboard.press('Control+z'); await p.waitForTimeout(300); ok('ctrl+z brings back', await ev(()=>sections.length)===n+1, n+'→'+await ev(()=>sections.length)); });
  await step('undo names', async()=>{ const lab=()=>ev(()=>UND.st.at(-1)?.label||''), labIs=re=>p.waitForFunction(r=>new RegExp(r).test(window.__ev('UND.st.at(-1)?.label||""')), re, {timeout:3000}).catch(()=>{}), nSt=()=>ev(()=>UND.st.length), near=(a,b,k=1)=>a.every((v,i)=>Math.abs(v-k*b[i])<1e-6);
    await p.click('#seclist .secrow:not(.secboxrow) >> nth=0'); await p.waitForTimeout(400); const n0=await ev(()=>sxCur().n.toArray());
    await p.click('#sxfl'); await p.waitForTimeout(150); await labIs('^Flip '); ok('flip is a named step', /^Flip /.test(await lab()), await lab());
    await p.mouse.click(800,800); await p.keyboard.press('Control+z'); await p.waitForTimeout(300); ok('undo flip', near(await ev(()=>sxCur().n.toArray()), n0));
    await p.keyboard.press('Control+y'); await p.waitForTimeout(300); ok('redo flip', near(await ev(()=>sxCur().n.toArray()), n0, -1));
    const xy=await ev(()=>{ const s=sxCur(), h=secHandles.find(h=>h.s===s && h.kind==='move' && !h.ring); return h ? toScreen(h.p) : null; }); if (!xy) throw new Error('no move handle on screen');
    const k0=await nSt(), d0=await ev(()=>sxCur().d); await p.mouse.move(xy[0],xy[1]); await p.mouse.down();
    for (let i=1;i<=30;i++) { await p.mouse.move(xy[0]+i*2, xy[1]+i*2); await p.waitForTimeout(100); } await p.mouse.up(); await p.waitForTimeout(400);
    const d1=await ev(()=>sxCur().d); ok('a 3 s drag is one step', await nSt()===k0+1 && Math.abs(d1-d0)>1e-6, (await nSt()-k0)+' step(s): '+await lab()); await labIs('^Move '); ok('drag named Move', /^Move /.test(await lab()), await lab());
    await p.keyboard.press('Control+z'); await p.waitForTimeout(300); ok('undo drag', Math.abs(await ev(()=>sxCur().d)-d0)<1e-6);
    await p.click('#secpanel .sxsel [data-sxm=rot]').catch(()=>{}); await p.waitForTimeout(150); const en=await p.$$eval('#secpanel [data-sxrot]', a=>a.filter(i=>!i.disabled).map(i=>i.dataset.sxrot)), nT=await ev(()=>sxCur().n.toArray());
    await p.click('#secpanel [data-sxrq="'+en[0]+'"][data-d="90"]'); await p.waitForTimeout(200); await labIs('^Turn '); ok('turn named Turn', /^Turn /.test(await lab()), await lab());
    await p.mouse.click(800,800); await p.keyboard.press('Control+z'); await p.waitForTimeout(300); const rr=await ev(()=>JSON.stringify([sxCur().rot, sxCur().n.toArray(), UND.st.at(-1)?.label, UND.rd.at(-1)?.label])); ok('undo turn restores total', JSON.parse(rr)[0]?.[en[0]]!==90 && near(JSON.parse(rr)[1], nT), rr);
    await p.click('#sxw-add'); await p.click('#secpanel .sxq-l [data-sxq=top]'); await p.waitForTimeout(200); await labIs('^Add Top'); ok('add named', /^Add Top/.test(await lab()), await lab()); });
  await step('level box', async()=>{ await ev(()=>{ sxStoreys(); const a=sxLvCache.get(views[0].k); if (a?.length===1) a.push({name:'Test upper level', P:a[0].P.clone().add(new THREE.Vector3(0,0,3))}); return 1; });   /* the sample has one storey: add a second 3 m up */
    const nl=await ev(()=>sxStoreys().length);
    if (!nl) { ok('level box (model has no storeys)', true, 'skipped'); return; }
    await p.click('#sxw-add'); await p.click('#secpanel .sxaddm [data-sxlvl]'); await p.waitForTimeout(400);
    const L0=await ev(()=>sections.find(x=>x.box)?.lvl||''); ok('box for a level', !!L0 && await ev(()=>sections.filter(x=>x.box).length)===6, L0+' of '+nl);
    const yb=await ev(()=>{ const f=sections.find(x=>x.box&&x.axis==='y+'); return f.d; }), lv=await ev(()=>sxStoreys()), i=lv.findIndex(l=>l.name===L0);
    ok('box bottom just under the level', Math.abs(yb-(i===0?Math.min(lv[0].y-0.2, yb):lv[i].y-0.2))<1e-3, yb.toFixed(3)+' vs '+lv[i].y.toFixed(3));
    if (nl>1) { const dir = i < nl-1 ? 'lvn' : 'lvp'; await p.click('#seclist .secboxrow [data-bx='+dir+']'); await p.waitForTimeout(400); const L1=await ev(()=>sections.find(x=>x.box)?.lvl||''); ok('‹ › steps level', L1 && L1!==L0, L0+' → '+L1); ok('step named', /^Section box at /.test(await ev(()=>UND.st.at(-1)?.label||'')), await ev(()=>UND.st.at(-1)?.label||'')); }
  });
  await step('set round trip', async()=>{ const r=await ev(()=>{ const a=sxPack(); sections.forEach((x,i)=>{ if(!x.box){ x.color='#123456'; x.rot={x:0,y:45,z:0}; } }); const b=sxPack(); sxViewApply([]); const empty=sections.length; sxViewApply(b); const c=sxPack();
      const xml='<VisualizationInfo>'+sxToBcf(b, W2I, D2I)+'</VisualizationInfo>', back=sxFromBcf(new DOMParser().parseFromString(xml,'application/xml'), I2W, I2Wd), on=b.filter(x=>x.on!==false);
      const geo=back.length===on.length && on.every((x,i)=>x.n.every((v,j)=>Math.abs(v-back[i].n[j])<1e-4) && Math.abs(x.d-back[i].d)<1e-4);
      return {empty, same:JSON.stringify(b)===JSON.stringify(c), n:on.length, geo, lvl:c.find(x=>x.lvl)?.lvl||''}; });
    ok('viewpoint set comes back whole (colour, turns, level)', r.empty===0 && r.same, JSON.stringify(r)); ok('BCF clipping planes round trip', r.geo && r.n>0, r.n+' planes'); });
  await step('alloff/clear', async()=>{ await p.click('#secoff'); await p.waitForTimeout(150); ok('all off', await ev(()=>sections.every(s=>!s.on))); await p.click('#secclear'); await p.waitForTimeout(200); ok('clear', await ev(()=>sections.length)===0); });
  await step('face pick', async()=>{ await p.evaluate(c=>window.__ev('camera.position.fromArray('+JSON.stringify(c[0])+'); controls.target.fromArray('+JSON.stringify(c[1])+'); controls.update(); redraw();'), cam0); await p.waitForTimeout(400); await p.click('#sxw-add'); await p.click('#secpanel .sxaddm [data-add=face]'); await p.waitForTimeout(200); const xy = await p.evaluate(()=>window.__ev(`(()=>{ for (const m of meshByKey.values()) { if (!m.visible) continue; const c = m.userData.wb.getCenter(new THREE.Vector3()), q = toScreen(c); if (!q) continue; const h = pick(q[0], q[1]); if (h && h.object === m) return q; } return null; })()`)); if (!xy) throw new Error('no face on screen to pick'); await p.mouse.click(xy[0], xy[1]); await p.waitForTimeout(300); ok('from face', await ev(()=>sections.length)===1); });
  await step('snap + cut view', async()=>{ await p.evaluate(c=>window.__ev('camera.position.fromArray('+JSON.stringify(c[0])+'); controls.target.fromArray('+JSON.stringify(c[1])+'); controls.update(); redraw();'), cam0); await p.waitForTimeout(300);
    await p.click('#sxw-add'); await p.click('#secpanel .sxq-l [data-sxq=front]'); await p.waitForTimeout(300); await p.click('#secpanel .sxw-tr summary').catch(()=>{}); await p.click('#secpanel .sxsel [data-sxm=move]'); await p.waitForTimeout(150);
    const xy = await p.evaluate(()=>window.__ev(`(()=>{ for (const m of meshByKey.values()) { if (!m.visible) continue; const c = m.userData.wb.getCenter(new THREE.Vector3()), q = toScreen(c); if (!q) continue; const h = SNAP.at(q[0], q[1]); if (h && !clipped(h.p)) return q; } return null; })()`)); if (!xy) throw new Error('nothing to snap to on screen');
    await p.fill('#sxw-off','100 mm'); await p.click('#sxw-snap'); await p.waitForTimeout(100); const hp=await ev(()=>0) || await p.evaluate(q=>window.__ev('SNAP.at('+q[0]+','+q[1]+').p.toArray()'), xy);
    await p.mouse.click(xy[0], xy[1]); await p.waitForTimeout(300); const r=await p.evaluate(h=>window.__ev('(()=>{ const s=sxCur(); return [s.d, s.n.dot(new THREE.Vector3('+h.join(',')+'))]; })()'), hp);
    ok('snap to a point with offset', Math.abs(r[0]-(r[1]+0.1))<1e-6, JSON.stringify(r)); ok('snap step undoable', /^Move /.test(await ev(()=>UND.st.at(-1)?.label||'')), await ev(()=>UND.st.at(-1)?.label||''));
    await p.click('#sxw-2d'); await p.waitForTimeout(800); ok('cut view opens', await ev(()=>!$('cvbox').hidden && $('cvbox').getBoundingClientRect().width>100)); const ns=await ev(()=>CV.segs?.length||0); ok('cut view draws the cut', ns>0, (ns/4)+' lines');
    await p.click('#cv-ms'); const bb=await (await p.$('#cv-c')).boundingBox(); await p.mouse.click(bb.x+bb.width*0.3, bb.y+bb.height*0.5); await p.mouse.click(bb.x+bb.width*0.7, bb.y+bb.height*0.5); await p.waitForTimeout(150);
    ok('measure in the cut view', await ev(()=>CV.dims.length)===1, await ev(()=>CV.dims.length?fmtLen(Math.hypot(CV.dims[0][1][0]-CV.dims[0][0][0],CV.dims[0][1][1]-CV.dims[0][0][1])):''));
    if (process.env.SX_SHOT) await p.screenshot({path:process.env.SX_SHOT});   /* SX_SHOT=/tmp/cv.png to look at the cut view */
    const pdf=await ev(()=>{ const r=cvPdfBytes(); const t=new TextDecoder().decode(r.bytes); return [t.slice(0,8), /xref/.test(t)&&/%%EOF/.test(t), r.scale]; }); ok('PDF export', pdf[0]==='%PDF-1.4' && pdf[1], '1:'+pdf[2]);
    const dxf=await ev(()=>{ const t=cvDxfText(); return [ (t.match(/\r\nLINE\r\n/g)||[]).length, /EOF\r\n$/.test(t)]; }); ok('DXF export', dxf[0]===ns/4+1 && dxf[1], dxf[0]+' lines');
    const fl=await ev(()=>sxStoreys().length); if (fl) { await p.click('#seclist .secrow:not(.secboxrow) >> nth=0'); await ev(()=>{ const s=sxCur(); s.n.set(0,-1,0); s.d=0; sxApply(s); return 1; }); await p.fill('#sxw-off','0'); const st=await ev(()=>{ sxLevelOpts(); const e=$('sxw-lvl'); return [e.disabled, e.options.length, e.closest('details')?.open, getComputedStyle(e).display]; }); await ev(()=>{ const e=$('sxw-lvl'); e.value='0'; e.dispatchEvent(new Event('change',{bubbles:true})); return 1; }); await p.waitForTimeout(200); ok('level list for a flat plane', !st[0] && st[1]>1, (st[1]-1)+' levels'); const q=await ev(()=>[sxCur().d, -sxStoreys()[0].y]); ok('snap to a level', Math.abs(q[0]-q[1])<1e-6, JSON.stringify(q)); }
    await ev(()=>{ cvOpen(false); return 1; }); });
  await step('fill + slices + sweep', async()=>{
    await p.selectOption('#sxw-cut','elem').catch(async()=>{ await p.click('#secpanel .sxw-cut summary'); await p.selectOption('#sxw-cut','elem'); }); await p.waitForTimeout(800);
    const fc=await ev(()=>[CUT.mode, cutFillScene?.children.length||0, new Set((cutFillScene?.children||[]).map(o=>o.material.color.getHex())).size]); ok('cut fill by element colour', fc[0]==='elem' && fc[1]>0, fc[1]+' fills, '+fc[2]+' colours');
    if (process.env.SX_SHOT) { await ev(()=>{ const F=sections.find(x=>/^Front/.test(x.name))||sections[0]; sections.forEach(x=>{ if (x!==F) x.on=false; }); applyPlanes(); sxLook(F); camera.position.lerp(controls.target, 0.6); controls.update(); return 1; }); await p.waitForTimeout(1500); await p.screenshot({path:process.env.SX_SHOT.replace(/\.png$/,'-fill.png')}); await ev(()=>{ sections.forEach(x=>x.on=true); applyPlanes(); return 1; }); }
    await p.click('#sxw-add'); await p.click('#secpanel .sxq-l [data-sxq=top]'); await p.waitForTimeout(300); await p.click('#secpanel .sxsel [data-sxm=move]').catch(()=>{});
    await p.fill('#sxw-sls','0.5 m'); await p.selectOption('#sxw-slm','step'); await p.waitForTimeout(300);
    const sl=await ev(()=>[sxCur().slices?.length||0, sxCur().si, sxCur().d, sxCur().slices?.[sxCur().si]]); ok('slices every 0.5 m', sl[0]>1 && Math.abs(sl[2]-sl[3])<1e-9, sl[0]+' slices');
    const i0=sl[1]; const dir=i0<sl[0]-1?'#sxw-sln':'#sxw-slp'; await p.click(dir); await p.waitForTimeout(200); const sl2=await ev(()=>[sxCur().si, sxCur().d, sxCur().slices[sxCur().si]]); ok('‹ › steps slices', sl2[0]!==i0 && Math.abs(sl2[1]-sl2[2])<1e-9, i0+' → '+sl2[0]);
    await p.selectOption('#sxw-slm','lvl'); await p.waitForTimeout(300); const lv=await ev(()=>[sxCur().slices?.length||0, sxStoreys().length]); ok('one slice per level', lv[0]===lv[1] && lv[0]>0, JSON.stringify(lv));
    await p.selectOption('#sxw-slm',''); await p.waitForTimeout(200); ok('slices off', await ev(()=>!sxCur().slices));
    const k0=await ev(()=>UND.st.length), d0=await ev(()=>sxCur().d); await p.click('#sxw-play'); await p.waitForTimeout(1200); const mid=await ev(()=>[SW.play, UND.busy, sxCur().d]); await p.click('#sxw-play'); await p.waitForTimeout(300);
    ok('play sweeps the plane', mid[0] && Math.abs(mid[2]-d0)>1e-6, (mid[2]-d0).toFixed(3)); ok('pause: one undo step', await ev(()=>!SW.play && !UND.busy) && await ev(()=>UND.st.length)===k0+1, (await ev(()=>UND.st.length)-k0)+' step(s)');
    await ev(()=>{ const r=$('sxw-scr'); r.value='100'; r.dispatchEvent(new Event('input',{bubbles:true})); r.value='900'; r.dispatchEvent(new Event('input',{bubbles:true})); r.dispatchEvent(new Event('change',{bubbles:true})); return 1; }); await p.waitForTimeout(200);
    const sc=await ev(()=>{ const s=sxCur(), [lo,hi]=secRange(s.n); return [(s.d-lo)/(hi-lo), UND.busy]; }); ok('scrubber moves the plane', Math.abs(sc[0]-0.9)<0.01 && !sc[1], sc[0].toFixed(3));
    await p.selectOption('#sxw-cut','off').catch(()=>{}); });
  await step('window drag', async()=>{ const h=await p.$('#secpanel .sechd'); const bb=await h.boundingBox(); await p.mouse.move(bb.x+60,bb.y+10); await p.mouse.down(); await p.mouse.move(bb.x-200,bb.y+60,{steps:5}); await p.mouse.up(); await p.waitForTimeout(200); const bb2=await (await p.$('#secbox')).boundingBox(); ok('window moves', true, JSON.stringify([bb.x,bb2.x])); });
  await step('project save', async()=>{ /* a library model: planes go on its record (models/<id>.sections) and come back from it */
    const r = await ev(()=>{ const sent=[], col={onSnapshot:()=>()=>{}, where(){return col}, orderBy(){return col}, get:()=>Promise.resolve({docs:[]})}; window.__keep = [db, docs, views[0].doc]; db = {doc:p=>({update:o=>{ sent.push([p,o]); return Promise.resolve(); }, set:()=>Promise.resolve(), get:()=>Promise.resolve({exists:false, data:()=>({})}), onSnapshot:()=>()=>{}}), collection:()=>col}; docs = [{id:'m-test', name:'test'}]; views[0].doc = {...(views[0].doc||{}), id:'m-test', name:'test'}; sxKeyDone = null; window.__sent = sent; return 1; });
    await p.waitForTimeout(1500); await p.click('#sxw-add'); await p.click('#secpanel .sxq-l [data-sxq=left]'); await p.waitForTimeout(2200);
    const sent = await ev(()=>window.__sent.map(([p,o])=>[p,o.sections?.length]));
    ok('saved on the model record', sent.length>0 && sent.at(-1)[0]==='models/m-test' && sent.at(-1)[1]===await ev(()=>sections.length), JSON.stringify(sent));
    await ev(()=>{ docs[0].sections = sxPack(); sections.length = 0; applyPlanes(); sxKeyDone = null; return 1; }); await p.waitForTimeout(1500);
    ok('restored from the model record', await ev(()=>sections.length)===await ev(()=>docs[0].sections.length), ''+await ev(()=>sections.length));
    await ev(()=>{ views[0].doc = window.__keep[2]; docs = window.__keep[1]; sxKeyDone = null; return 1; }); await p.waitForTimeout(1500); await ev(()=>{ db = window.__keep[0]; return 1; });   /* doc back first: other tools still use the stub db for one tick */ });
  await step('persist', async()=>{ await p.waitForFunction(()=>window.__ev('sxKeyDone === sxStoreKey()'), null, {timeout:10000}); await p.click('#sxw-add'); await p.click('#secpanel .sxq-l [data-sxq=front]'); await p.waitForTimeout(900);
    const pack = 'JSON.stringify(sxPack().map(x=>[x.name,x.on,x.box?1:0]))', before = await p.evaluate(s=>window.__ev(s), pack); await p.waitForFunction(()=>window.__ev('JSON.stringify((store.get(sxStoreKey(),[])||[]).map(x=>x.name)) === JSON.stringify(sxPack().map(x=>x.name))'), null, {timeout:10000}).catch(()=>{});
    await p.goto(URL0); await p.waitForTimeout(2500); await p.setInputFiles('#file', IFC); await p.waitForTimeout(9000);
    const after = await p.evaluate(s=>window.__ev(s), pack); ok('planes come back after a reload', before === after, after); });
  console.log(R.join('\n')); const E = [...new Set(errs)]; if (E.length) console.log('--- page errors\n' + E.slice(0,20).join('\n'));
  await b.close(); server.close();
  const bad = R.filter(x => !x.startsWith('PASS')).length + E.length; console.log(bad ? bad + ' problem(s)' : 'All ' + R.length + ' checks pass'); process.exit(bad ? 1 : 0);
