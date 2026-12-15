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
- `ti-mxntrufncv4b` Show dimension guidelines as dashed: fixed, to retest (live 1797339252-9ff7). Preview dashed too; legs keep axis colours.
- `t40-measure` Measure snaps to grids (to test; copy of `t40`).

## Sections
Files: `js/sections/*`, `js/sheets/on-section.js`
Open:
- `ti-mxnnw3i5j8yi` Rotation handles (fail): replace the line handle with rotate rings on all 3 axes like the Move tool; switch Move / Rotate from the section transform tab.
- `ti-mxnnz4jt6ez7` Add section menu (partly): show the 6 sides as a cube, or ordered Top, Left/Right, Bottom…
- `ti-mxoknr2h44kk` Section options are confusing (partly): split general settings from plane/box settings; one set of icon buttons (flip, on/off, delete); Turn and offset under a collapsed Transform group; fix the pink checkbox style.
- `ti-mxokqrxtfm40` Right-click a plane (fail): re-align to a default direction or pick a face to align to.

## Sheets (PDF)
Files: `js/sheets/*` (not `on-section.js`)
Open:
- `ti-mxnucsl5kgah` Several issues with the PDF tab (fail): full width, upload to open project only, small add icon, merge Info into the other tabs, discipline, no project field.
- `ti-mxnsq479szo8` PDF option locations confusing (fail).
- `ti-mxnrv9nlzmgb` Sort and Group icons look outdated (partly).
- `ti-mxokx0k8ixai` Remove "Show all projects" (fail).
- `ti-mxokzm54op2s` Clicking a sheet again leaves an Info tab open that will not collapse (fail).

## Transform (move / rotate / scale)
Files: `js/move/*`, `js/model/transform.js` (and `nudgeSel` in `js/core/keys.js`)
Open:
- `ti-mxnu475f5tb3` Transform numbers per axis; Reset all needs two clicks (fail).
- `ti-mxnkjh1elfyf` Rotate tab per axis; 3D transforms sync with the values in the tabs (partly).
- `ti-mxnkl5pycj5p` Scale: labels and values to edit like the other tools; values stay synced when the reference axes change (partly).

## Working axes
Files: `js/camera/frame.js`, `js/camera/axes-from-lines.js`, `js/camera/project-axes.js`
Open:
- `ti-mxnkbn2gp3t2` Make clear these are project axes, not global; one option with a method picker; small Revit-style illustration; origin separate (Round 33 fix, live 1797339268-7b2c, to retest).
- `ti-mxnkfnd8rtlm-axes` Window oversized; Done at the end: replace with Reset inside the tab (Round 33 fix, live 1797339268-7b2c, to retest; copy).
- `p13` Clearer working-axes window (to test).

## Colours
Files: `js/colours/*`
Open:
- `t45` Navisworks / Revizto style appearance profiler (fail): the user wants a discussion of the approach before any code.

## Display & grids
Files: `js/display/*`
Open:
- `ti-mxnnez8dq0kv` Display settings still show Grids and Keys sections; the Display block feels isolated and odd when collapsed (fail). **Fixed 15 Dec, live 1797339238-112e, to retest.**
- `ti-mxnni30f2pa9-display` Display section inside Settings has a different background, no liquid glass (partly; copy). **Fixed 15 Dec, live 1797339238-112e, to retest.**

## General (tabs, docking, windows, settings, toolbar, formatting)
Files: `js/ui/*` (except `loading.js`, `menus.js`), `js/core/hooks.js`, `js/core/util.js`, `js/core/keys.js`, `css/base.css`, `css/side.css`, `css/panels.css`, `index.html`
Open:
- `ti-mxnkfnd8rtlm` Windows open oversized; fit content for all windows (fail).
- `ti-mxnni30f2pa9` Remove leftover window switches from Appearance settings (partly).
- `ti-mxnniuqonvcp` Custom shortcuts: search commands, not only first letter (fail).
- `ti-mxnuavo7xmu1` Menus covered by a pinned tab (fail).
- `ti-mxnubl3zkhiq` Fly-out tab header overlaps the toolbar (fail).
- `u30` One icon style everywhere (to test).

## Smaller categories (no open fixes, only items to test)
- Selection & search: `js/core/visibility.js`, `js/core/undo.js`, `js/search/*`, `js/ui/menus.js`
- Navigation (view cube, walk, arrow keys): `js/camera/cube.js`, `js/camera/walk.js`, `js/camera/projection.js`
- Compare: `js/compare/*`
- Loading & library (loading card, backup): `js/ui/loading.js`, `js/model/load.js`, `js/library/*`
- Checklist: `js/tests/*`
