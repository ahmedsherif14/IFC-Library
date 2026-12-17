/* IFC Library loader.
   The app's code lives in feature folders under js/ (see MAP.md). Every file below is fetched, joined in this order
   and run as ONE module, so all files share one scope. Files hold declarations only; js/init.js (last) runs the
   load-time code in its original order. A new file: add it here, before init.js. */
const PARTS = [
  'analyse/clash.js',
  'analyse/cobie.js',
  'analyse/cost.js',
  'analyse/explode.js',
  'analyse/health.js',
  'analyse/ids.js',
  'analyse/point-clouds.js',
  'analyse/quantities.js',
  'analyse/schedule.js',
  'analyse/shared.js',
  'analyse/site.js',
  'camera/axes-from-lines.js',
  'camera/cube.js',
  'camera/dims.js',
  'camera/frame.js',
  'camera/project-axes.js',
  'camera/projection.js',
  'camera/walk.js',
  'camera/navmodes.js',
  'camera/xr.js', 'camera/minimap.js', 'camera/flythrough.js',
  'colours/by-sets.js',
  'colours/overrides.js',
  'colours/palette.js',
  'colours/profiles.js',
  'comments/bcf.js',
  'comments/comments.js',
  'comments/dashboard.js',
  'comments/report.js',
  'comments/sketch.js',
  'comments/markup-bar.js',
  'comments/issues.js',
  'comments/charts.js',
  'comments/rules.js',
  'comments/team.js',
  'compare/compare.js',
  'compare/props.js',
  'compare/tab.js',
  'core/boot.js',
  'core/files.js',
  'core/hooks.js',
  'core/keys.js',
  'core/scene.js',
  'core/undo.js',
  'core/errors.js',
  'core/api.js',
  'core/util.js',
  'core/visibility.js',
  'display/ambient.js',
  'display/grids.js',
  'display/settings.js',
  'display/speed.js',
  'display/sun.js',
  'library/backup.js',
  'library/coordination.js',
  'library/list.js',
  'library/share.js',
  'library/status.js',
  'library/trash.js',
  'library/audit.js',
  'library/transmittals.js',
  'library/naming.js',
  'library/manage.js',
  'library/cards.js',
  'library/viewpoints.js',
  'library/views.js',
  'measure/folders.js',
  'measure/list.js',
  'measure/markups.js',
  'measure/options.js',
  'measure/refface-volume.js',
  'measure/snapping.js',
  'measure/snap-engine.js',
  'measure/tools.js',
  'measure/autosave.js',
  'measure/clearance.js',
  'measure/chain-slope.js',
  'measure/ifc-qty.js',
  'measure/pick-tools.js',
  'measure/groups.js',
  'model/batching.js',
  'model/ifc-settings.js',
  'model/in-view.js',
  'model/load.js',
  'model/model-cache.js',
  'model/properties.js',
  'model/rooms.js',
  'model/relations.js',
  'model/pset-names.js',
  'model/custom-props.js',
  'model/transform.js',
  'model/tree.js',
  'move/gizmo.js',
  'move/moves.js',
  'move/transform-panel.js',
  'search/find.js',
  'search/sets-panel.js',
  'search/select-more.js',
  'search/smart.js',
  'sections/cut.js',
  'sections/cutview.js',
  'sections/handles.js',
  'sections/panel.js',
  'sections/planes.js',
  'sections/sweep.js',
  'sheets/align.js',
  'sheets/beside.js',
  'sheets/bulk.js',
  'sheets/dialog.js',
  'sheets/extras.js',
  'sheets/layers.js',
  'sheets/on-section.js',
  'sheets/panel.js',
  'sheets/pdf.js',
  'sheets/pdf-measure.js',
  'sheets/pick.js',
  'sheets/place.js',
  'sheets/revcompare.js',
  'sheets/snap.js',
  'sheets/tags.js',
  'sheets/takeoff.js',
  'tests/checklist.js',
  'tests/issues.js',
  'ui/appearance.js',
  'ui/dock-drag.js',
  'ui/dock-guides.js',
  'ui/dock-menus.js',
  'ui/dock-tree.js',
  'ui/folders.js',
  'ui/home.js',
  'ui/hover-help.js',
  'ui/icons.js',
  'ui/loading.js',
  'ui/menus.js',
  'ui/onscreen.js',
  'ui/palette.js',
  'ui/panels.js',
  'ui/phone.js',
  'ui/popmenu.js',
  'ui/quick.js',
  'ui/rail.js',
  'ui/settings.js',
  'ui/tabs.js',
  'ui/table.js',
  'ui/filterbox.js',
  'ui/tool-windows.js',
  'ui/tour.js',
  'ui/toolbar.js',
  'ui/workspace.js',
  'ui/zones.js',
  'init.js',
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
