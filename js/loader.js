/* IFC Library loader.
   The app's code lives in the parts listed below (js/NN-*.js). They were one file, app.js, and they still run as ONE
   module: this loader fetches every part, joins them in this order and runs the result as a single inline module, so
   all parts share one scope exactly as before. Add a new part by adding its file name here, in the right place.
   See README.md for what each part holds. */
const PARTS = [
  '01-core.js',
  '02-model-load.js',
  '03-measure-search.js',
  '04-library-views.js',
  '05-comments.js',
  '06-sheets.js',
  '07-camera-frame-moves-colours.js',
  '08-review-tools.js',
  '09-bcf-report-walk-sbs.js',
  '10-toolbar-sections-align.js',
  '11-pdf-layers-ribbon.js',
  '12-coord-compare-panels.js',
  '13-transform-batching.js',
  '14-selection-sets-tabstrips.js',
  '15-measuring-overrides-menu.js',
  '16-display-grids.js',
  '17-pure-helpers.js',
  '18-clash-takeoff.js',
  '19-health-sketch-check-cost.js',
  '20-schedule-site-cobie-props.js',
  '21-undo-home-ui.js',
  '23-tests.js',
  '24-round14.js',
  '25-export.js',
  '22-boot.js',
];

const here = p => new URL(p, import.meta.url).href;
const say = t => { const c = document.getElementById('count'); if (c) c.textContent = t; };
const text = async p => { const r = await fetch(here(p)); if (!r.ok) throw new Error(p + ' (' + r.status + ')'); return r.text(); };

(async () => {
let libs, parts;
try {
  [libs, parts] = await Promise.all([
    Promise.all([import('three'), import('three/addons/OrbitControls.js'), import('../lib/web-ifc-api.js')]),
    Promise.all(PARTS.map(text)),
  ]);
} catch (e) { say('The app could not load (' + e.message + '). Reload the page to try again.'); console.error(e); return; }
const [THREE, { OrbitControls }, WebIFC] = libs;
Object.assign(window, { THREE, OrbitControls, WebIFC });

/* where each part starts in the joined code, so an error line can be traced back: __ifcWhere(line) → "NN-part.js:line" */
const starts = []; let line = 2;
for (let i = 0; i < PARTS.length; i++) { starts.push(line); line += parts[i].split('\n').length; }
window.__ifcWhere = n => { let i = starts.length - 1; while (i > 0 && starts[i] > n) i--; return PARTS[i] + ':' + (n - starts[i] + 1); };

/* run as one inline module. If the page's security policy refuses inline code, load the parts one by one instead. */
let fellBack = false;
const fallback = () => {
  if (fellBack || window.__ifcAppStarted) return; fellBack = true;
  console.warn('IFC Library: inline module refused, loading the parts one by one');
  for (const p of PARTS) { const s = document.createElement('script'); s.src = here(p); s.async = false; document.body.appendChild(s); }
};
const s = document.createElement('script');
s.type = 'module';
s.textContent = 'window.__ifcAppStarted = true;\n' + parts.join('\n') + '\n//# sourceURL=ifc-library-app.js';
document.addEventListener('securitypolicyviolation', e => { if (e.blockedURI === 'inline' && e.disposition !== 'report' && !window.__ifcAppStarted) fallback(); });
document.body.appendChild(s);
})();
