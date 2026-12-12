# IFC Library: how the files are laid out

The page used to be one `index.html` with all its styles plus one big `app.js` (about 900 KB). On 12 Dec 2026 it was split
into the files below with no change in behaviour, look, data or link. The last single-file version is version
1797035824-75e6 of this artifact, if it ever needs to be put back.

## What runs, in order

1. `index.html` holds the page's markup only. It links the five style sheets in `css/` where the `<style>` blocks used to be,
   then loads `lib/fflate.js` and `js/loader.js`.
2. `js/loader.js` loads three.js, OrbitControls and web-ifc, puts them on `window` (`THREE`, `OrbitControls`, `WebIFC`),
   fetches every part listed in its `PARTS` array, joins them in that order and runs the result as **one inline module**.
   So all parts still share one scope, exactly like the old `app.js`: a function or variable declared in one part can be
   used in any other, and function declarations are hoisted across parts.
3. If the page's security policy ever refuses inline code, the loader falls back to loading the parts one by one as
   classic scripts (in the same order, sharing the same global scope).

## Rules for editing

- Edit the part that holds the feature (table below). Later rounds often wrap or replace functions from earlier parts,
  so search all of `js/` for a name before changing it.
- Parts have no `import` or `export`. Libraries are globals: `THREE`, `OrbitControls`, `WebIFC`, `window.fflate`.
- A new part: add the file to `js/` and its name to `PARTS` in `js/loader.js`, in the place it should run. The boot part stays last.
- Don't call a function from a later part while the page is still loading (at the top level of an earlier part):
  it works in the normal one-module mode, but not in the fallback.
- Each part starts with `'use strict';` and a one-line description; keep both.
- Errors in the browser console point to `ifc-library-app.js:<line>`. Run `__ifcWhere(<line>)` in the console to get
  the part and its own line.
- Styles: `css/base.css` (colours, type, buttons), `css/side.css` (side panel, library, comments), `css/viewer.css`
  (3D view, toolbar, view cube, sections), `css/panels.css` and `css/tools.css` (later panels and tools). They load in that order.

## Parts

| File | What it holds |
|---|---|
| `js/01-core.js` | helpers, 3D scene, visibility / selection / paint, custom orbit, section planes |
| `js/02-model-load.js` | web-ifc loading, version compare, "In view" panel, properties, classes + tree |
| `js/03-measure-search.js` | measure + markups, search (find items) + sets |
| `js/04-library-views.js` | tabs + resizers, library (projects, models, versions), saved views |
| `js/05-comments.js` | comments |
| `js/06-sheets.js` | PDF sheets: upload, Sheets tab, alignment maths, sheet window |
| `js/07-camera-frame-moves-colours.js` | camera projection, working frame, X/Y/Z dimensions, temporary moves, colours + appearance profiles, scene hooks |
| `js/08-review-tools.js` | scopes, comments dashboard, assignees, CSV export, quantities, clash detection |
| `js/09-bcf-report-walk-sbs.js` | BCF, issue report PDF, property compare, walk, sequence, exploded view, phone mode, sheet beside 3D, wiring |
| `js/10-toolbar-sections-align.js` | round 2: toolbar strip, section handles + box, sheet line snapping, split-screen alignment, project folders, side tabs |
| `js/11-pdf-layers-ribbon.js` | round 3: PDF layers, sheet on a section, sections panel, PDF measuring, ribbon, Stop banner, phone auto |
| `js/12-coord-compare-panels.js` | round 4: coordination models, Compare tab window, floating panels, status bar, side panel position, Settings, properties filter, Ctrl shortcuts |
| `js/13-transform-batching.js` | model transform, batched rendering, names + properties decoding, library filter, side tab drag |
| `js/14-selection-sets-tabstrips.js` | round 10/11: handle size, sheet align lines, PDF layer pick, Selection and Sets panels, two tab strips, handle placement |
| `js/15-measuring-overrides-menu.js` | measuring tools, per-item colour overrides, move and rotate, right-click menu |
| `js/16-display-grids.js` | round 12: file colours, display settings, ambient shading, grids, Display popover, arrow keys, sheets library, Colours panel |
| `js/17-pure-helpers.js` | pure helpers (no DOM): friendly names, smart search parser, IDS, schedules, camera match, point clouds, xlsx, Arabic text |
| `js/18-clash-takeoff.js` | round 3 shared state, clashes red/green, quantity units, selection takeoff |
| `js/19-health-sketch-check-cost.js` | model health, version timeline, sketch markups, location check, smart search UI, model check (IDS), cost |
| `js/20-schedule-site-cobie-props.js` | schedule link, site photo + point clouds, share, COBie, Arabic PDF lines, clearer properties, IFC settings, live settings |
| `js/21-undo-home-ui.js` | round 13: undo / redo, Home tab, hover help, measurements window, sections window, grids, Display, glass, view cube, axes from lines, walk, rail, Compare tab |
| `js/23-tests.js` | test checklist: a floating window (Tests button in the side panel header) to tick features while testing; items and results in db `tests` |
| `js/24-round14.js` | round 14 (from the test checklist): loading bar, Ctrl+H toggle, richer Select same, measurements picked from the list or 3D, legs for the selected one, shaded areas, movable measurements window |
| `js/25-export.js` | backup download (⚙ Options in the side panel header): one zip with IFC models, PDF sheets, comment pictures and records as JSON |
| `js/22-boot.js` | boot: connects to the library storage and starts listening |
| `js/loader.js` | loads the libraries and runs the parts above as one module |
