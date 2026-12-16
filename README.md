# IFC Library: files

- `index.html`: the page's markup. Loads the style sheets in `css/`, then `lib/fflate.js` and `js/loader.js`.
- `js/loader.js`: loads three.js, OrbitControls and web-ifc (`lib/`), then fetches every file in its `PARTS` list,
  joins them in that order and runs them as one module (all files share one scope). If inline code is refused it
  loads them one by one as classic scripts instead. Errors point to `ifc-library-app.js:<line>`; run
  `__ifcWhere(<line>)` in the console to get the file and its own line.
- `js/<feature>/<file>.js`: the app, one feature per file. **Read `MAP.md` first**: it lists every file, what it holds
  and its main functions, and explains the `wire_*` load-time functions and layered functions (`name_0`, `name_1`, … `name`).
- `js/init.js`: runs the load-time code in order. Always last.
- `css/`: base.css (colours, type, buttons), side.css (side panel, library, comments), viewer.css (3D view, toolbar,
  view cube, sections), panels.css and tools.css (later panels and tools; tools.css has a comment heading per area).
  Order matters, so find a rule by searching for its class name and edit it in place.
- `lib/`: third-party libraries. Never edit, never read.

Rebuilt on 15 Dec 2026 from the 44 "round" parts into feature files, with no change in behaviour, look, data or link.
The last version in the old layout is 1797288998-e7d3, if it ever needs to be put back.

## Exporters
`exporter/` holds the IFC Library Export add-ins for Revit and AutoCAD (standard export settings, rooms, header stamp).
They are separate from the app and not published to the artifact. See `exporter/README.md`.
