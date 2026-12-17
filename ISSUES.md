# Checklist issues by category (15 Dec 2026)

Every item in the in-app checklist (db `tests`) now has a `cat` field with one of the categories below.
An issue that touches two tools (and is not general) has a copy in each category, with `dupOf` pointing at the original.
Each fix thread owns the files of its category: change other files only for a one-line hook, and say so in the commit.
Shared files (`js/init.js`, `js/loader.js`, `index.html`, `css/tools.css`): edit only your own lines, pull right before you push.

Live ids are the checklist doc ids (`tests/<id>`). "Open" = you marked it Fail or Partly and it is not fixed yet.

## Measurements
Files: `js/measure/*`, `js/camera/dims.js`, `js/analyse/quantities.js` (Takeoff / volume card)
Open:
- `p12` Clearer volume tool: fixed, to retest (live 1797339252-9ff7). Measure › Volume adds straight to the list.
- `ti-mxntrufncv4b` Dashed guidelines on all dimension types: fixed, to retest (live 1797350566-d1d6). Legs, perp helper, angle arc, radius circle.
- `ti-mxoqlmdqdmhq` No empty default folder: fixed, to retest (live 1797350566-d1d6). Empty folders not stored between sessions.
- `ti-mxoqmpn6w1sb` Folders in the same list as measurements: fixed, to retest (live 1797350566-d1d6).
- `ti-mxoqnfiu9z1f` Options show with no measurements: fixed, to retest (live 1797350566-d1d6).
- `ti-mxoqee8srmwl` Takeoff box on/off (Analyse, done here): fixed, to retest (live 1797350566-d1d6). Off by default; Measurements ⚙ › Takeoff; Off button.
- `t40-measure` Measure snaps to grids (to test; copy of `t40`).

## Sections
Files: `js/sections/*`, `js/sheets/on-section.js`
Open:
- `ti-mxnnw3i5j8yi` Rotation handles (fail): replace the line handle with rotate rings on all 3 axes like the Move tool; switch Move / Rotate from the section transform tab. **Fixed 15 Dec, live 1797339708-de96, to retest.**
- `ti-mxnnz4jt6ez7` Add section menu (partly): show the 6 sides as a cube, or ordered Top, Left/Right, Bottom… **Fixed 15 Dec, live 1797339708-de96, to retest.**
- `ti-mxoknr2h44kk` Section options are confusing (partly): split general settings from plane/box settings; one set of icon buttons (flip, on/off, delete); Turn and offset under a collapsed Transform group; fix the pink checkbox style. **Fixed 15 Dec, live 1797339708-de96, to retest.**
- `ti-mxokqrxtfm40` Right-click a plane (fail): re-align to a default direction or pick a face to align to. **Fixed 15 Dec, live 1797339708-de96, to retest.**

- Round 34 (16 Dec, live 1797417401-6301, to retest): `ti-mxnnw3i5j8yi` per-axis turns + Move/Rotate in the header + tick back; `ti-mxnnz4jt6ez7` cube with split faces; `ti-mxpz4rcvv7iy` cut lines outline (colour, weight), Lines only fill.
## Sheets (PDF)
Files: `js/sheets/*` (not `on-section.js`)
Open: none. Fixed, live 1797417256-f504, waiting for your retest:
- `ti-mxpz71v6ei0o` plan/section icon and version at the right beside the row tools.
- `ti-mxpzjduw4wvt` new Align icon; Go to sheet and Open in 2D are row icons.
- `ti-mxpzk8fdwnot` folders use the Measurements folder rows: New folder icon, right-click menus, drag onto a folder.
- `ti-mxpzn1y5mmsp` Compare colours toggles off (Stop comparing; also ends when the sheet is turned off).
Earlier round (live 1797339333-e8e2): `ti-mxnucsl5kgah`, `ti-mxnsq479szo8`, `ti-mxnrv9nlzmgb`, `ti-mxokx0k8ixai`, `ti-mxokzm54op2s`.
Round 37 audit (live 1797458470-f1af): lint clean; fixed the right-click sheet menu going dead after a click on its title, and folder rename now saves on blur. Retest list `sh-r37-1` … `sh-r37-11` in the app checklist.
Round 38 (PR 29, live 1797461836-0e49): empty folders → projects/<id>.sheetFolders, Compare session → projects/<id>.sheetCompare, local fallback. Retest `sh-r38-1` … `sh-r38-3`.

## Transform (move / rotate / scale)
Files: `js/move/*`, `js/model/transform.js` (and `nudgeSel` in `js/core/keys.js`)
Open: none. Round 33 (live 1797339372-1ab2), to retest:
- `ti-mxnu475f5tb3` Tabs show live totals per axis; typed values set the total; Reset all one click.
- `ti-mxnkjh1elfyf` Rotate per axis, synced with the 3D rings.
- `ti-mxnkl5pycj5p` Scale per axis, synced with 3D and recalculated when the axes change.

## Working axes
Files: `js/camera/frame.js`, `js/camera/axes-from-lines.js`, `js/camera/project-axes.js`
Open:
- `ti-mxnkbn2gp3t2` Make clear these are project axes, not global; one option with a method picker; small Revit-style illustration; origin separate (Round 33 fix, live 1797339268-7b2c, to retest).
- `ti-mxnkfnd8rtlm-axes` Window oversized; Done at the end: replace with Reset inside the tab (Round 33 fix, live 1797339268-7b2c, to retest; copy).
- `p13` Clearer working-axes window (to test).
- `ti-mxpy6dsfxojt` Project origin X, Y, Z boxes synced with Pick a point (Round 34 fix, live 1797417104-2843, to retest).
- Round 36 audit (live 1797458432-dbb0): retest items `r36-ax1`..`r36-ax7`.

## Colours
Files: `js/colours/*`
Open:
- `t45` Navisworks / Revizto style appearance profiler: built as one rule-row profiler (conditions with AND/OR or a saved set per row), live 1797339865-4e11, waiting for retest.

## Display & grids
Files: `js/display/*`
Open:
- `ti-mxnnez8dq0kv` Display settings still show Grids and Keys sections; the Display block feels isolated and odd when collapsed (fail). **Fixed 15 Dec, live 1797339238-112e, to retest.**
- `ti-mxnni30f2pa9-display` Display section inside Settings has a different background, no liquid glass (partly; copy). **Fixed 15 Dec, live 1797339238-112e, to retest.**
- `ti-mxpy7y55p2n7` Grid Options overlapping, `ti-mxpy8gvham1m` grid source picker, `ti-mxpx0cvy21l2` graphics performance options: **fixed 16 Dec, live 1797417201-8bfc, to retest.**
- Audit 16 Dec (live 1797458420-bb6b): Resolution change kept when made while moving; Radial/Horizon backgrounds set dark/light text. Retest list `aud-dsp-01..06`, `aud-grd-01..04`.

## General (tabs, docking, windows, settings, toolbar, formatting)
Files: `js/ui/*` (except `loading.js`, `menus.js`), `js/core/hooks.js`, `js/core/util.js`, `js/core/keys.js`, `css/base.css`, `css/side.css`, `css/panels.css`, `index.html`
Fixed in Round 33, live 1797339663-3996 (to retest):
- `ti-mxnkfnd8rtlm` Windows open at the size of their content (width and height), move up when the screen is short, refit when content loads late.
- `ti-mxnni30f2pa9` Window switches are gone from Settings (checked); the Display background part is the Display copy.
- `ti-mxnniuqonvcp` Custom shortcuts: search box filters commands by any word.
- `ti-mxnuavo7xmu1` Menus over pinned tabs: all pop-up menus checked on top; in-panel drop-downs lift their panel.
- `ti-mxnubl3zkhiq` Fly-out header follows the toolbar when the toolbar changes height.
Open:
- `u30` One icon style everywhere (to test).

## Analyse (clash, model check, quantities, cost, COBie, schedule, sequence, explode, health, site overlay)
Files: `js/analyse/*` except `point-clouds.js` (own thread) and the Takeoff card (Measurements)
Round 38 audit (16 Dec, PR "Analyse audit"), to retest once merged: `an38-1` … `an38-12` in the checklist.
- Quantities: IFC length/area/volume now converted from the model's units (a mm model showed lengths 1000× too big); Pieces per ft² now right.
- Clearance clashes: gap now includes edge to edge distance (faces touching along an edge reported 1 m instead of 0).
- Clash Stop: a stopped run no longer marks untested clashes as resolved or replaces the last full run.
- Model check (IDS): specification cardinality (required: at least one must exist; prohibited: none may exist); measure values compared in SI units as IDS requires.
- Schedule: MS Project tasks also link by ID / UID / WBS / outline number.
- Wave 2 (PR "Schedule saved with the project"): schedule, link property and manual links live in db `schedules/<project>` (needs the `schedules` rule added to the artifact declaration, read view / write admin); a schedule kept only on a device is copied up once the project's schedules have loaded. Checks `an38-13`, `an38-14`.
- Wave 3 (same PR): saved clash tests per project (db `clashtests`), clash records with status / priority / assignee / resolved by and date kept across runs and versions (db `clashes`), ignore rules (same system, same type, touching), grouping by two properties with hidden empty groups. Clash UI handlers moved from comments/dashboard.js into analyse/clash.js. Needs db rules for `clashtests` and `clashes`. Checks `an38-15` … `an38-19`.
- Clash in a Web Worker (`js/analyse/clash-worker.js`): runs off the page with a progress bar and Cancel; a box tree per item replaces sampling of dense items. Check `an38-20`.

## Comments
Files: `js/comments/*` (comments, BCF, dashboard, issue report, markup bar, sketch)
Issue workflow (wave 4, items `cm40-*`): comments carry `type`, `priority`, `due`, `trade`, `stamp`, `assigneeCo`; clash issues carry `clashIds`, `clashGroup`. BCF maps TopicType (Issue/Request/Clash/Comment), Priority, DueDate, trade as a Label.
Charts and automations (items `cm41-*`): charts.js (bars filter the dashboard list), rules.js (projects/<id>.rules; comments get `ruleSt`, `attn`; thread notes by:'rule').
Audit 16 Dec (to retest, items `cm-*` in the checklist): Sketch panel uses the Markup bar's controls; BCF cameras in IFC Z-up coordinates; BCF and report snapshots of the saved view with its markup; BCF 3.0 replies import; comment numbers per model; edit can replace or remove a comment's markup.
Rooms (PR after 33, items `cm39-*`): comments store `loc` {level, rooms} from model/rooms.js; shown on comments, dashboard filters, list CSV, report, BCF Labels ("Level: …", "Room: …", read back on import); sheet-only pins use locAtPoint; old comments backfilled when rooms are ready (hook in rooms.js locDone).

## Smaller categories (no open fixes, only items to test)
- Selection & search: `js/core/visibility.js`, `js/core/undo.js`, `js/search/*`, `js/ui/menus.js`
- Navigation (view cube, walk, arrow keys): `js/camera/cube.js`, `js/camera/walk.js`, `js/camera/navmodes.js` (also camera slots, field of view), `js/camera/minimap.js`, `js/camera/flythrough.js`, `js/camera/xr.js`, `js/camera/projection.js`. 15 Dec: t28 (collision, eye height, small guide), cube beside docked panels (ti-mxoqzv8wm6lg), more modes (ti-mxor6sxnmtqj) fixed, live 1797351067-4ddc. 16 Dec: one Navigate group on Home, Walk toolbar group, new guide, W A S D focus fix, live 1797417338-12b4, to retest
- Compare: `js/compare/*`
- Loading & library (loading card, backup): `js/ui/loading.js`, `js/model/load.js`, `js/model/geo-worker.js`, `js/model/model-cache.js`, `js/library/*`
- Checklist: `js/tests/*`, plus the `tests` entry in `js/ui/tool-windows.js`. Round 32 (live 1797339481-c6ce): dockable window, categories, Copy for Claude, picker records `ctx`. To test: `r32a`, `r32b`, `r32c`.
