# Working on the IFC Library (for any coding agent)

This repo is the source of a **Claude artifact**: https://claude.ai/artifact/Dy1BUovAjm39Btuvgw1qLV
The live page is published from these files by Claude (claude.ai / Claude Code) with its artifacts connector.
Other tools (Antigravity, VS Code, …) can edit the code here; **publishing back to the link is done from Claude**:
push your changes, then ask Claude: "pull ahmedsherif14/ifc-library and publish it to the IFC Library artifact".

## Read first
- `README.md`: how the files are laid out, the order the parts run in, and the editing rules.

## Rules
- Plain browser JavaScript, no build step, no npm packages in the app. Parts in `js/` have no `import`/`export`;
  they are joined by `js/loader.js` and run as one module, so a name declared in one part is visible in the others.
- Later parts often wrap earlier functions (`{ const f = x; x = function (...) { … f(…) … }; }`). Search all of `js/` before changing a function.
- New work goes in a new part (e.g. `js/25-round15.js`) added to `PARTS` in `js/loader.js` before `22-boot.js`.
- Each part starts with `'use strict';` and a one-line description. Styles go at the end of `css/tools.css`.
- Check syntax before committing: `node --check js/<part>.js`, and the joined module:
  `for p in $(grep -oE "'[0-9]{2}-[^']+\.js'" js/loader.js | tr -d "'"); do cat js/$p; echo; done > /tmp/joined.mjs && node --check /tmp/joined.mjs`

## lib/ is not in this repo
The artifact also serves `lib/three.module.min.js`, `lib/OrbitControls.js`, `lib/fflate.js`, `lib/web-ifc-api.js`, `lib/web-ifc.wasm`.
They are third-party and unchanged; leave them out of commits. To run the page locally, add them from npm
(`three`, `fflate`, `web-ifc` ≈ 0.0.81), then serve the folder (`npx serve .`) and open it.
Locally the library storage (models, comments, views, tests) is not reachable: you can open local IFC files only.

## Data (lives in the artifact's database, not in this repo)
Collections: projects, models, comments, views, sets, looks, sheets, coords, checks, rates, ifcsettings, tests.
`tests` is the in-app test checklist (✓ Tests button): `{order, round, area, check, how, result: todo|pass|partly|fail, note, reply?, planned?}`.

## Open work (from the checklist, "Next: planned")
1. Dock any tab or window anywhere: split tab groups vertically/horizontally, dock on the right, pin windows (Measurements, Sections…); proper drop guides instead of the pink dashed line when dragging a tab.
2. Sections: tab and top bar in sync (options and selected plane); main controls on top with one expanding "Add section"; ACC-style settings (cut hatch/pattern, cut line colour, rotate about 3 axes); select one plane/box → only it active, "show all" option, move/rotate handles.
3. Navisworks-style move gizmo in 3D: drag arrows/rings, axis lock, typed values beside the gizmo.
4. Measurements: isolate, sort, rename/label, folders; tidy options (two Grids buttons); temporary reference face for perpendicular measuring; angle arcs in 3D and an icon per type; clearer volume tool; clearer working-axes window.
