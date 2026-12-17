# Working on the IFC Library (for any coding agent)

This repo is the **single source of truth** for the Claude artifact https://claude.ai/artifact/Dy1BUovAjm39Btuvgw1qLV
(slug `68ff6d27-c59a-44de-8572-216a8802bc2a`). There is one app and one artifact: never publish a copy, never
publish from files that are not on `main`.

## The loop every session follows
1. `git pull` on `main` before you start and again just before you push.
2. Edit only the files your task owns (see `MAP.md` and `ISSUES.md` → "Categories and the files they own").
3. Syntax check (below) and the smoke test (below), commit, pull (rebase), push to `main`.
4. Publish to the artifact **only the files you changed** with `publish_files` in patch mode
   (`as` = repo path, `base_version` = live version from `get_artifact`). Never `mode: "replace"`, never send `lib/`.
   If the publish conflicts, another session published first: `git pull`, re-read the live version, retry.
5. Record the new live version in your commit message or a follow-up commit.

If the live artifact ever has files newer than `main` (check `list_files` sha256 against the repo), sync them into
the repo first and commit "Sync from live <version>" before doing anything else.

## Read first
- `MAP.md`: every file, what it holds and its main functions. Find code with `grep -rn` inside one folder.
- `README.md`: how the page loads.
- `ISSUES.md`: the checklist issues grouped by category, with the files each category owns.

## Rules
- Plain browser JavaScript, no build step, no npm packages. Files in `js/` have no `import`/`export`; `js/loader.js`
  joins them in its `PARTS` order and runs them as one module. `js/init.js` runs the `wire_*` load-time functions.
- Change a function in place. Never add a new `name_N` version that wraps the old one, and never add a
  `let name = name_0` plus `name = name_N` swap in a `wire_*` function. Every function has one definition, so a
  fix reaches every place that calls it.
- Styles: find a rule by class name in `css/` and edit it in place (tools.css has a heading per area).
- Check syntax before committing:
  `for p in $(sed -n "/const PARTS/,/];/p" js/loader.js | grep -oE "'[^']+\.js'" | tr -d "'"); do cat js/$p; echo; done > /tmp/joined.mjs && node --check /tmp/joined.mjs`

## Smoke test (run before every publish)
`node tools/smoke.mjs` (add `--ifc path/to/model.ifc` if the default sample is not there, `--keep` for screenshots in /tmp).
It serves the repo locally (lib/ comes from npm into `tools/.lib`, git-ignored), opens a model from disk, then clicks every
ribbon tab, side tab, Settings section, side-panel position, Float / Hidden / Side for every panel and tool window, the rail,
glass and phone mode, and checks a small window. It exits 1 on any page error, console error or app error log entry, and the
log names the file and line (`ui/panels.js:88`). If it fails on something your change did not touch, say so in your reply
instead of fixing another category's file. Needs Playwright (`NODE_PATH=$(npm root -g)` if it is installed globally).

## Errors and stored state
- `js/core/errors.js` catches errors nobody handled: a red toast with **Copy details**, and `errLog` (last 25, kept on the
  device). The checklist's **Copy for Claude** appends it, so a pasted brief already says what broke and where.
- Layout and settings kept in the browser are versioned (`STATE_VER`, `STATE_SHAPE` in errors.js). When you change the
  shape of a stored key, bump `STATE_VER`, add a step in `stateMigrate()` that converts the old value, and update its
  shape check; a value that fails its check is dropped and the app uses its default. Settings › Panels and layout ›
  Reset everything on this device clears all of it.

## Undo and redo (`js/core/undo.js`)
- Ctrl+Z / Ctrl+Y work on one list of steps. Visibility, class filters, selection, sections, measurements, on-screen moves and
  colour overrides are tracked for you: undo.js compares snapshots after clicks and keys, so a change to that state needs no code.
- Anything else a tool changes (its own objects, settings, a transform it keeps): right after the change, call
  `pushUndo(label, undoFn, redoFn)`. `label` is a few words for the toast and the button tooltip ("Move axis", "Rename sheet").
  `undoFn` puts the change back, `redoFn` makes it again; neither should call `pushUndo` (calls made while undoing are ignored).
  Tracked state changed at the same moment joins that step, so it is never undone twice.
- The history is kept when a model is opened or closed; a step only touches items of models that are open.
- P (or right-click › Select previous) steps back through earlier selections.

## lib/ is not in this repo
The artifact also serves `lib/three.module.min.js`, `lib/OrbitControls.js`, `lib/fflate.js`, `lib/web-ifc-api.js`,
`lib/web-ifc.wasm`. Third-party and unchanged: never edit, read or publish them.

## Data (lives in the artifact's database, not in this repo)
Collections: projects, models, comments, views, sets, looks, sheets, coords, checks, rates, ifcsettings, tests, schedules, clashtests, clashes, transmittals, audit, health (`health/<project>` = `{models:{<model id>:[{n, at, score}]}}`, read view, write interact)
(a new collection needs a db rule in the artifact declaration before it works live).
`tests` is the in-app checklist: `{order, round, area, cat, check, how, result: todo|pass|partly|fail, note, reply?,
stage?, ui?}`. `cat` is the fix category (see `ISSUES.md`). Issues the user reports with the picker carry `ui`
(selector, panel path, rect, label) and, from Round 32, `ctx` (tool, file, element id, screenshot asset): read those
first, they point at the exact element and file.

Clashes (`js/analyse/clash.js`, read its header comment for the full shape):
- `clashtests/<project>` = `{tests:[{id, name, a, b, kind (hard, clear, dup, miss), tol, gap, exp, ignore:{system, type, touching}, group:[...]}]}`; a / b are stable refs
  (`md:<model doc id or file name>`, `s:<set id>`, `vis`, `sel`, `find`).
- `clashes/<project>__<test id>` (`quick` without a saved test) = `{test, items:{<clash id>: rec}, runs:[{at, models, counts}]}`, rec =
  `{id, a:{model, guid, name, cls}, b:{…}, kind, d, level, system, st: new|active|reviewed|approved|resolved, pri: low|normal|high|critical,
  who, by, at, first, last, cmt}`. Clash ids are model + GlobalId pairs, so they survive new versions.
- To build issues from clash groups use `clashGroups()` → `[{key, label, ids, clashes:[rec]}]` for the current test, grouping and list filter,
  `clashComment(row)` for one found clash (row from `clashRes.rows`), and `ckSet(ids, {st|pri|who})` to update records.

## Where a tool goes (toolbar, side tabs, tool windows, menus)
Walk down this list for every new tool; the first rule that fits is its home. One home per tool: Quick Access, right-click and
Ctrl+K are the shortcuts, so never put a second copy of a button on another ribbon tab.
1. **Side tab** (`ZK` in `js/ui/zones.js`, `PANELS` in `js/ui/panels.js`): only lists you browse and come back to. Today: Library,
   Models, Viewpoints, Tree, Sheets, Search (with saved Sets under it), Comments (This model | All comments), plus Properties and
   Selection underneath. Keep it at 7 top tabs; a new list joins an existing tab before it gets its own.
2. **Ribbon button** for anything you do: an action, a mode, or opening a tool. A ribbon tab never switches the side panel by itself.
   Tabs follow the order of work: Home (edit, navigate, select, visibility), View (appearance, camera, axes, explode, panels, grids),
   Section, Measure (incl. PDF takeoff), Review (comment, markup, viewpoint, comments, clashes, share), Compare (incl. versions),
   Analyse (colours, quantities, cost, model check, health, 4D, schedule, site overlay), Model (key `items`: transform, export).
   Buttons that open an Analyse-host page are listed in `TOOLG` (`js/ui/toolbar.js`) with their tab and group.
3. **Tool window** (`TOOLW` in `js/ui/tool-windows.js`) for a tool that keeps its own state or results. It opens from its ribbon
   button, floats by default and can be docked anywhere. The Analyse pages share one window (`p-more`, rendered by `renderMore`)
   that takes the tool's name; their listeners bind with `moreOn()` when the page can also show in the Comments tab.
4. **Contextual group** (ribbon group with `data-rib="*"`, like Walk) for options that only matter while a mode is on.
5. **Menus**: ▾ next to a button = variants of that tool; ⋯ on a row = actions on that row; right-click = actions on what is under
   the cursor or selected. Nothing else goes in them.
6. **Settings** you set once go behind the ⚙ (`SETSEC` in `js/ui/settings.js`); a tool may keep a small Options ▾ for what you
   change while working.

## One look for similar things
- Lists with folders build each folder header with `fdHead({name, count, shut, attrs, fold, tools})` from `js/ui/folders.js`
  (fold arrow on the left, tinted folder icon, name, count pill, then the tool's own buttons) and the rows under it with `fdBody(rows)`
  (`.mkfin`). Rows are `.mkrow` with `.mkb` icon buttons; ⋯ opens a `popNew('mkpop')` menu. Only the look is shared: each tool keeps
  its own row fields and menu items. Empty folders show 0 and no note. Measurements, Viewpoints and Sheets use it.
- Every pop-up menu (⋯, right-click, drop-down) is made with `popNew(cls, {keep, onClose})` from `js/ui/popmenu.js` and shown with
  `popAt` / `popUnder` / `popToggle`. It gets the `.zpop` look (one item per line, `.pophd` title + note, `.danger` last); never write
  your own positioning, outside-click or Esc code for a menu.
- Inputs and drop-downs have one size on desktop, set by tokens in `css/base.css` (`--ctl-h`, `--ctl-fs`, `--ctl-pad`, `--ctl-r`).
  Never give an input or select its own font-size, padding or height (in CSS or inline style); for a dense place, set smaller tokens
  on its container, as `.bar`, `.gzbox` and `.stb` do.
- A list of rows someone may want to sort or take to Excel opens in the one Table window (`js/ui/table.js`): call
  `tableOpen({...})` or `tableAoa(id, title, [header, ...rows], file)` instead of writing another CSV-only export.
- A side list that needs a search box uses the shared filter box (`js/ui/filterbox.js`): put `fqHtml(k, 'Search …')` above the
  list, keep rows where `fqHit(k, ...texts)`, open folders that hold a match while `fqOn(k)`, and register the redraw with
  `fqWatch(k, render)` in the tool's wire function. Typing keeps the caret and Esc empties the box.
- Tool panels that open over the 3D view are tool windows (`TOOLW` in `js/ui/tool-windows.js`), never bare `.svpanel` popups,
  so every one moves, pins to the right edge, docks and floats the same way.

## Model data API (window.IFCLIB)
`js/core/api.js` exposes a read-only API for scripts, the console and Claude: `IFCLIB.help()` lists it
(projects, models, versions, loaded, summary, elements, element, comments, issues, clashes, selection, select, ask).
Return plain JSON only. When a tool adds data people would ask about, add a reader here and to `ASK_TOOLS`
so "Ask Claude" (Review ribbon, needs the artifact's `sample` capability) can use it too.
