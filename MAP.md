# IFC Library: code map

Read this first. Each file holds one feature, so a change usually touches one or two files. All files run as ONE
module (js/loader.js joins them in the order of its PARTS list), so a function in one file can call any other.

Finding code: search the folder for the function or element id, e.g. `grep -rn "renderSheets\|'shlist'" js/sheets`.

How the files are built:
- Files hold declarations only: functions, and `let` / `const` variables (state that is set at load time is declared
  with `let` here and given its value in the file's `wire_*` function).
- `wire_<folder>_<file>()` functions hold the code that runs once at load (event listeners, building panels).
  `js/init.js` calls them all, in the order the app has always run them. Add new load-time code to the file's own
  wire function, or add a new `wire_*` function and call it from init.js.
- One definition per function: there are no numbered `name_N` versions. A few functions take an `early` flag
  for the calls made while the page loads (`setRib`, `sxUI`, `sideTabsUI`, `pStrip`, `pApply`, `ptApply`).

## analyse/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `analyse/clash.js` | 22 | clash detection: triangle tests, trades, clash list, show / comment a clash, Scan vs model test (`runScanClash`, single-item rows like missing) | worldTris, runClash (sends the triangles to clash-worker.js), saved tests (ckTests, ckSaveTest, ckPick), records (ckMerge, ckSet, ckLoadState, ckSaveState), groups (ckGroups, clashGroups), clashHtml, ckCsv; overview (ckLoadAll, ckMatrixHtml, ckWhereRows, ckTrendHtml, ckOverviewHtml, wire_analyse_clash_4); duplicates (kind dup, in the worker) and missing (runMissing, ckRoster: gone since the previous version, expected classes per level); scheduled runs (CKAUTO, ckDue, ckAutoCheck every 10 s, ckBadge on the Clashes button) |
| `analyse/clash-worker.js` | 11 | clash triangle tests in a Web Worker (module file, not in PARTS): BVH per item, hard / inside / clearance, progress batches, duplicates (dupPair, nearest); also importable on the page as a fallback | buildBvh, trisCross, ptTri, segSeg, triTriDist, pointInside, pairWalk, clashPair, runClashPairs |
| `analyse/cobie.js` | 11.5 | COBie export and the xlsx writer | makeXlsx, r3Cobie |
| `analyse/cost.js` | 7.1 | cost estimate from quantities and rates | r3CostSave, r3RateFor, r3CostCalc, costHtml |
| `analyse/explode.js` | 3.3 | exploded view | xplHtml, explode |
| `analyse/health.js` | 3.3 | model health report, health score (0-100) with per-version history shared in db `health/<project>`, printable QA report (health + IDS + clashes as HTML) | r3Health, R3HW, r3HScore, r3HHist, r3QaReport, healthHtml, wire_analyse_health |
| `analyse/ids.js` | 20.7 | model check against IDS rules: parse, run, colour, CSV; quick-rule builder with cardinality and ready rule sets (R3IDSSETS: COBie basics, LOD 300, sample EIR) | idsValue, idsValueOk, idsCard, idsFacet, idsParseDoc, idsNameOk, idsFacetHits, idsApplies, idsCheck, idsXml, r3DbSave, r3QuickToSpecs, r3IdsAcc, r3IdsRun, … |
| `analyse/point-clouds.js` | 81.5 | point clouds on the page: starts the reading worker (`pcRead`), three.js cells (`pcMake`, `pcShow`), level of detail, colours, deviation heatmap, save with the model (IndexedDB + thinned artifact file), align by picked point pairs (`pcSolve` Horn / level, `pcAlApply`, kept as models.pcAlign by cloud name, undoable), crop box and slice (`pcCropApply`, shader discard, `pcCropped` used by the snap engine), deviation worst areas and text report (`pcAreas`, `pcReport`), deviation per IFC element (`pcEls`: sortable list, colour elements via r3Over 'dev', row → comment with viewpoint `pcElComment`), hide points by LAS class or intensity (`pcFilterApply`, `phide` attribute; hidden points skip snaps and deviation), scan stations with E57 spherical panoramas (`pcStGo`, `pcPanoMake`), element deviation CSV and BCF of the worst (`pcElCsv`, `pcElBcf` → exportBcf), change map against a second scan (`pcScanCompare`), placement pinned to one model (`pcRef`: c.refK/refDoc, 'Placed with'; selecting another model no longer moves the cloud), Reset position back to the file (`c.home`), clash tool hook `pcScanClashEls` (Scan vs model test), panel in numbered collapsible steps (`pcSec`: Position, Display, Show part, Scan stations, Compare) (`pcHtml`) | pcRead, pcMake, pcShow, pcLod, pcRecolor, r3CloudLoad, pcSaveWithModel, pcPack, pcUnpack, pcOpenSaved, pcForget, pcAutoOpen, r3CloudDeviation, pcHtml, pcSolve, pcAlApply, pcAlKeep, pcSetNudge, pcCropBox, pcCropApply, pcStoreys, pcAreas, pcReport, pcEls, pcElHtml, pcElColour, pcElComment, pcFilterApply, pcFiltHtml, pcStGo, pcPanoMake, pcElCsv, pcElBcf, pcScanCompare |
| `analyse/pc-worker.js` | 27.0 | NOT in PARTS: module run as a Web Worker (or imported on the page as fallback). Reads E57 / LAS / LAZ (laz-perf in `analyse/vendor/`) / PTS / XYZ / PLY in slices (LAS/LAZ classification kept per point; E57 scan stations and spherical panorama blobs), cuts level-of-detail cells | readCloud, pcReadE57, pcReadLas, pcReadText, pcReadPly, xmlParse, pcPartition, pcReadLaz |
| `analyse/vendor/laz-perf.js`, `laz-perf.wasm` | 87 + 214 | third-party laz-perf 0.0.7 (Apache-2.0) made an ES module; NOT in PARTS, loaded by pc-worker.js for LAZ only. Do not edit | (default export createLazPerf) |
| `analyse/quantities.js` | 15.3 | quantities and takeoff of the selection (Takeoff card, units, CSV); takeoff pivot by type / level / zone / level › type (R3TOPIV, r3ToKey), open as table | qUnits, meshQty, qtoHtml, runQto, r3UnitSet, r3PropNum, r3PerLen, r3ItemQty, r3TakeoffCalc, r3TakeoffLine, r3TakeoffCsv, takeoffHtml |
| `analyse/schedule.js` | 29.0 | 4D sequence and schedule link (XER / XML import, play), task animations (appear, disappear, move in, fade; saved as `anim` in the schedule doc), Gantt strip (ahead / behind colours, click selects, Shift+click links), 5D cash flow from Cost rates | seqValues, seqHtml, seqStart, seqApply, seqGo, seqPlay, seqStop, r3Date, parseXer, parseSchedXml, r3SchSync, r3SchLink, r3SchRange, r3SchApply, r3SchFade, r3SchAnimSet, r3SchAnimClear, r3SchAnimHtml, r3GanttHtml, r3GanttClick, r3CashFlow, r3CashHtml, … |
| `analyse/shared.js` | 7.6 | shared state and colours for the round-3 analysis tools (r3 helpers, pass / fail colours) | r3Float, r3ChipUi, r3ClearColours |
| `analyse/site.js` | 25.4 | site photo overlay and location check | r3Jacobi, r3Inv3, r3RQ, dltSolve, r3MapConv, r3SiteLL, r3LocInfo, r3LocCompare, r3LocWorldMove, r3LocRun, r3LocBanner, r3OvRect, r3OvDraw, r3OvSolve, … |

## camera/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `camera/axes-from-lines.js` | 3.6 | working axes picked from two lines | edgeAt, lpDraw, lpStart, lpStop |
| `camera/cube.js` | 8.6 | view cube: right-click menu, your own home and front; stays top-right of the free 3D area (`--cubeoff`); edge and corner clicks (outer band of a face) turn to edge / corner views (`cubeHit`) | cubeMenuOpen, cubeFit |
| `camera/dims.js` | 3.4 | X / Y / Z lock and legs for dimensions | lockPt, setAxLock |
| `camera/frame.js` | 10.9 | working frame: turned X, Y, Z axes for views and sections | stopFramePick, framePickClick |
| `camera/project-axes.js` | 6.2 | global or project axes, project origin | setAxSys, fileToWorld, orgDraw, orgSet, axUI |
| `camera/projection.js` | 3.7 | perspective / orthographic camera | orthoDepth, castRay, orthoFrame, setOrtho, setProj, autoProj, toggleOrtho, orthoWheel |
| `camera/navmodes.js` | 8.9 | Home > Navigate holds every navigation tool: Select, Orbit, Pan, Look, Walk (moved from View; Space switches Walk ⇄ Fly), More ▾ (zoom, zoom window, look at, focus, lock pivot, set Front from a face); camera slots (Ctrl+1…9 saves, 1…9 goes back, per project, `camSlots.<project>`) and field of view (`fov`, More ▾); lens presets 24/35/50 mm and 2-point perspective (level camera + view offset applied just before each render, `twoPt`) | navSet, navSync, navLook, navZoom, navZoomWindow, pivSet, frontFromFace, camSlotSave, camSlotGo, fovSet, lensFov, twoPtSet, twoPtApply |
| `camera/xr.js` | 11 | QR code to a viewpoint or model (built-in encoder, opens APP_URL#id), Enter VR (WebXR, only when supported), phone look-around while walking (device orientation) | qrEncode, qrShow, qrHere, xrEnter, ornToggle |
| `camera/walk.js` | 14 | walk / fly mode (Enscape style): body collision with sliding, keyboard-picture guide over the view (H), Walk group in the toolbar while walking (eye height, speed, Walk; PgUp / PgDn storey jumps, double-click a floor to teleport, storey name tag; auto speed by model size (`walkOpt.auto`, ×1–4 walking, ×1–20 flying) on top of your speed; step height (`walkOpt.step`, 0.40 m); gamepad (left stick move, right stick look, triggers down / up, A walk ⇄ fly, B stop) | Fly switch, collision, guide, stop); keys ignored only in text boxes | walkBlocked, walkMove, walkEye, walkFly, walkGuide, walkRib, walkUnfocus, stopWalk, walkTick, startWalk, walkStoreys, walkStorey, walkLand, walkTeleport, walkScale, walkStep, walkGamepad |
| `camera/minimap.js` | 5 | while walking: plan of the storey you are on (depth render sliced at 1.2 m above the floor), your position and view cone; click open floor to go there; M or Map in the Walk group | wmapToggle, wmapShow, wmapRender, wmapTick, wmapClick |
| `camera/flythrough.js` | 4 | Home > More ▾: flythrough of the saved viewpoints (centripetal spline, eased legs, short hold on each, name tag), turntable, orbit sideways only (`orbitFlat`, read in `orbitBy`); any click, key or wheel stops a flythrough or turntable | tourViews, tourPlay, tourStop, spinToggle, orbitFlatSet |

## colours/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `colours/by-sets.js` | 1.7 | Colours > colour by saved sets | mySets, mySetsApply, mySetsSave |
| `colours/overrides.js` | 5.1 | per-item colour and transparency overrides | ovItems, ovKeyMap, setOverride, fieldSel, valCtl |
| `colours/palette.js` | 1.3 | colour picker pop-up | colPick, colDone |
| `colours/profiles.js` | 23.4 | material colours and smart appearance profiles, legend | matEdits, scheduleLooks, commentStatusMap, computeLooks, lookMat, fileColour, legendHtml, draftHtml, materialHtml, setLook, readDraft, saveMatEdits, onLooksLoaded |

## comments/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `comments/bcf.js` | 18 | BCF import / export; markup as BCF Lines + ifclib-markup.json, visibility exceptions from comment `vis` | hashGuid, imgToBytes, exportBcf, importBcf, bcfVis, bcfVisRead, skFrame, skToBcfLines, skFromBcfLines |
| `comments/comments.js` | 22.9 | comments: compose, thread, pins, images; numbers count per model; level and rooms on each comment (`comments.loc`, from model/rooms.js locOf), backfilled once rooms are known | subscribeComments, compose, cmtNextN, cmtLocFor, cmtLocText, cmtLocFill, threadOf, imgPickerHtml, addDraftImgs, uploadDraftImgs, clearDraft, lightbox, keysForComment, drawPins |
| `comments/dashboard.js` | 18.3 | Comments tab switch This model / All comments (`cmtModeApply`, `renderDash` into `p-cdash`, `moreOn` binds a listener to both hosts), comments dashboard (level and room filters), assignees, links, comment list CSV, properties CSV export | renderMore, dashCsv, dashFilter, dashListHtml, dashHtml, openComment, tryPendingCmt, openSelection, selectionLink, asgSelect, exportCsv |
| `comments/report.js` | 11.1 | issue report PDF; cmtShot = picture of a comment's saved view with its markup (report + BCF snapshot) ; report options (cover, one per page, group, person) | wrapText, makePdf, issueReport, rptOpt, rptCover, rptOptHtml, cmtShot, r3PdfLine, r3WrapCanvas, pdfLayout |
| `comments/markup-bar.js` | 9.5 | markups on viewpoints: draw bar over the 3D view (pen, arrow, cloud, text typed in place, colours), Save to viewpoint (`views.sketch`), Markup button on each viewpoint row, markup carried by comments (`comments.sketch`). `mkbBody` builds the controls the bar and Review > Sketch share; every button is `data-mkb`, run by `mkbAct` | skData, skShow, mkbAct, mkbBody, mkbCurView, mkbOpen, mkbClose, mkbOpenView, mkbSave, mkbRemove, mkbRender, mkbTxtAt, vpMkBtn |
| `comments/sketch.js` | 8 | sketch markups on the view (strokes, drawing canvas, Sketch panel in Review: the Markup bar's controls in the side panel) ; kinds pen/hl/line/arrow/rect/ellipse/cloud/text/leader, select tool moves or deletes one mark, undo history | skSnap, skUndo, skDelPick, skOutline, skHit, r3SkCam, r3SkBack, r3SkSameCam, r3SkPaint, r3SkDraw, r3SkSetTool, r3SkPng, sketchHtml |
| `comments/issues.js` | 9 | issue workflow: type (issue, RFI, clash, note), priority, due, trade; stamps and companies per project (`projects/<id>.stamps/.companies`); assignee person or company; one issue per clash group with status synced back to the clashes | issTypeOf, issTags, issFieldsHtml, issRead, issApplyStamp, issAsgOptions, issAsgVal, issSetupHtml, issClashHtml, issClashBatch, issClashSync |
| `comments/charts.js` | 6 | Charts in More > Comments: counts by status, type, priority, trade, assignee, level, room, age; click a bar to filter (dashFilter(skip)); clashes by status and level | chHtml, chBars, chClashHtml, chAgeBin |
| `comments/rules.js` | 6 | issue automations kept on projects/<id>.rules: on create or status change set assignee / priority / trade, add a note, flag for attention (`attn`); `ruleSt` = status the rules last saw | ruleRun, ruleMatch, ruleText, autoHtml |
| `comments/team.js` | 10 | "I am" name kept on the device (cmtMe), @mentions with suggestions (comment `mentions`, `byName`, thread `who`), Mine filter, unread badges (cmtSeen / cmtSeenBase on the device), Status colours switch (Colours preset p:cmt), what changed on a comment's items since its version (runCompare + guidMap) | cmtPeople, cmtMentions, cmtMentionHtml, cmtAtSuggest, cmtMine, cmtUnread, cmtSeen, cmtBadge, cmtTeamHtml, cmtStatusColours, cmtVerHtml, cmtVerChanges |

## compare/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `compare/compare.js` | 7.4 | version compare (colours, banner) and version timeline | guidMap, timelineHtml, r3TlGo |
| `compare/props.js` | 3.1 | property compare between versions | compareProps, propDiff, propDiffHtml, compareCsv |
| `compare/tab.js` | 15.8 | Compare tab and the one Compare tool window (Versions, Changes, Properties parts; `cmpOpen(on, part)`), copy for Claude | renderCmp, cmpOpen, cxUI, cxRows, renderCxList, renderCxDiff |

## core/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `core/boot.js` | 3.8 | boot: connects to the library storage and starts listening | r3Boot |
| `core/errors.js` | 6 | unexpected errors: toast with Copy details, `errLog` (Copy for Claude adds it); stored layout/settings versioning | errNote, errText, errToast, stateMigrate, stateResetAll |
| `core/api.js` | 12.5 | model data API `window.IFCLIB` (projects, models, versions, loaded models, elements by class/property, comments, issues, clash results, select; `IFCLIB.help()`) and the Review › Ask Claude button (artifact `sample` capability; Claude gets the same functions as tools; hidden when not granted) | wire_core_api, apiElements, apiSummary, apiComments, apiClashes, askRun, askOpen |
| `core/files.js` | 3.8 | small helpers: save file, CSV, copy text, scopes | saveFile, copyText, evalSet, scopeOptions, scopeKeys |
| `core/hooks.js` | 4.2 | hooks run after scene changes and when comments load | extrasAfterScene, extrasComments, applyViewExtras, viewExtras |
| `core/keys.js` | 5.2 | keyboard: arrow-key nudges, Esc back to Select, your own shortcuts | nudgeSel, navKey |
| `core/scene.js` | 8.9 | three.js scene, camera, renderer, fit / fly, view directions | flyTo, fitBox, drawCube, setView |
| `core/undo.js` | 7.3 | undo / redo: tracked snapshots (visibility, selection, sections, measurements, moves, colours) plus steps other tools add with pushUndo; Select previous (P) | undoSnap, undoCheck, pushUndo, undoRestore, undoRun, undo, redo, selPrev, undoUI |
| `core/util.js` | 7 | helpers: $, esc, formatting, ids, local store, toast |  |
| `core/visibility.js` | 18.5 | visibility, selection, paint, orbit and box select | refreshEdges, buildEdges, setAppear, setMode, pick, isRotateGesture, pivotFor, orbitBy, showPivot, hidePivot, boxSelect |

## display/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `display/ambient.js` | 7.8 | ambient occlusion shading and edges (screen-space outlines) | aoSupported, aoTargets, aoRadius, aoRun |
| `display/grids.js` | 18.7 | grids: read from IFC, draw, levels, grid window | lidsOf, ifcLenScale, axis2M, placeM, curvePts, readGrids, gridSources, bubble, gridLevels, gridsDirty, importGrids, removeImportedGrids, gridCamZ, gridPlan, … |
| `display/settings.js` | 20.3 | display settings: background, light, glass, Display window | s2l, ruleText, bgPair, applyLight, placeDsp, dspSet, setGlass, lgFit, lgBehind, dspHome, renderDsp |
| `display/speed.js` | 0.8 | lighter drawing while navigating |  |
| `display/sun.js` | 7 | sun shadows from date, time, latitude and IFC true north; ground plane | sunPos, applySun, buildGround, sunHtml |

## library/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `library/backup.js` | 6.9 | backup zip download, backup reminder (xpLast, 14 days), restore from a backup zip (adds only what is missing, after a confirm box) | xpProjects, xpIn, xpRun, xpRemindHtml, xrPlan, xrGo |
| `library/coordination.js` | 7.6 | coordination models | coLoaded, coCurModels, coHash, curCoord, coDefaultName, ensureCoord, svCoNote, coRow, coHeadHtml, migrateViews, coEditForm, coSaveForm, coApplyOptOut (coordination sets: models + left-out classes) |
| `library/list.js` | 25.6 | library: projects, models, versions, upload, rename, move | editForm, moveModel, createProject, download, projStats, projTotal, setLibProj, modelRow, projEdit, renameProject, route, libFiltHtml |
| `library/share.js` | 1.5 | share panel | shareHtml |
| `library/status.js` | 4 | model status WIP / Shared / Published / Archived, owner approval of Publish; viewers see Published by default (display filter) | mStatus, mStatusPill, mStatusForm, mStatusShows, setMStatus |
| `library/trash.js` | 4 | Trash for models and projects: deletedAt, Restore, Delete forever (record + files); boot.js calls trashSplit | trashSplit, trashModel, trashProject, restoreModel, purgeModel, trashHtml |
| `library/audit.js` | 4 | per-model event log (`audit/<modelId>`): upload, version, status, download, transmittal, trash/restore/purge; History block in model info | auditLog, auditHtml, auditEnsure |
| `library/transmittals.js` | 4 | numbered transmittals (TR-001) of models, versions and sheets to recipients, printable sheet, zip download, For me list, acknowledge | trHtml, trCreate, trSheetShow, trZip |
| `library/naming.js` | 4 | per-project file naming standard (projects.naming {on, pattern}, ISO 19650 default): warns on upload, ⚠ name pill, "Names that don't match" filter, form in project info | nmCheck, nmWarn, nmForm, nmSave, nmPill, nmFiltHtml |
| `library/manage.js` | 4 | version notes editable after upload + change counts from Compare (v.diff, hook in core/hooks.js), model sort/status filter, Recent list (store recentM, openDoc), bulk upload with confirmed matches (#bkbox) | vnRowExtra, vnFromCompare, msApply, msBarHtml, msRecentHtml, bkFiles, bkOpen, bkGo |
| `library/cards.js` | 4 | version thumbnails (versions[i].thumb, captured in openDoc), project info card (projects.info {description, location, tags, owner, cover}) and its form | thCapture, thSnap, thImg, piCard, piForm, piSave |
| `library/viewpoints.js` | 16 | Viewpoints tab: folders and rows on the same classes as the Measurements list (`mkfold`, `mkft`, `mkfin`, `mkrow`), ⋯ menus (`vpMenu`, `vpFolderMenu`), quick save, update | vpFolders, vpTarget, vpNextName, vpQuickSave, vpUpdate, vpSetFolders, vpNewFolder, vpRenameFolder, vpDeleteFolder, vpMove, countVis, vpUse, vpExtras, vpSaved, … |
| `library/views.js` | 19.7 | saved views (like NWF) | saveView, sameModelsAs, uploadIfc, addVersion, addFile, openSavePanel, viewEditClick, captureView |

## measure/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `measure/folders.js` | 4.8 | measurement folders, colours, drag into folders | mkNewFolder |
| `measure/list.js` | 27.2 | Measurements window: rows, names, isolate, sort, menus | mkState, smRun, areaFill, mkSorted, angleArc, mkSetName, mkSelect, mkMenu |
| `measure/markups.js` | 31.6 | measurements and markups: draw, label, units, precision, picking points | fracIn, fmtLen, deltas, spriteScale, clearGroup, captureCanvas, measureValue, addMarkup, setMeasure, measureClick, updatePreview |
| `measure/options.js` | 7.4 | measurement options: snap list, grid lock, XYZ legs | mkOptsTidy, mkOpts17, mkLegUI, gridsOnForMeasure, mkSnapFold |
| `measure/refface-volume.js` | 5.4 | reference face and volume tools | refMarker, volOf, volLive, volCard |
| `measure/snapping.js` | 12.3 | snapping to corners, real edges, centres, grid lines | gridSnapOn, gScreen, gridSnapPt, rayToGrid, edgeSnap, snapTagAt, realEdges, scrOf, edgeSnapReal, snapAt, snapGlyphAt |
| `measure/snap-engine.js` | 6 | THE snapping engine: snapAt(x, y) wraps modelSnapAt (model snaps) and adds section cut corners/edges and point-cloud points; SNAP = {at, show, hide, screen} for other tools (Move base/target point, Sheets, axes) | snapAt, SNAP, snapSection, snapCloud, secSegs |
| `measure/clearance.js` | 6 | Clearance tool: A and B from the selection, optional minimum, shortest gap as a green/red clr measurement; "Each in A" table via tableOpen | clrNearest, clrRun, clrEach, clrCol |
| `measure/chain-slope.js` | 5 | Aligned (chained dimensions projected on one line, segments + total) and Slope (2 points) and Face slope, arrow down the slope, units %/°/1:n tools | chainStations, chainBuild, slopeOf, slopeBuild, slopeFace, chainFinish |
| `measure/ifc-qty.js` | 1 | IFC quantity beside Face area / Volume of one element (mkIfcQ via r3ItemQty) | mkIfcQ |
| `measure/pick-tools.js` | 5 | Shortest picks whole elements (or uses 2 selected), face highlight for Face area / Face slope, point crosshair and elevation arrow symbols, polyline segment labels on/off | shortClick, shortDo, faceHighlight, mkPtSymbol |
| `measure/groups.js` | 2 | Measure tab tool groups (Distance, Angle & slope, Point, Area & volume): last-used tool in front, caret opens the rest | wire_measure_groups, MKGROUPS |
| `measure/tools.js` | 12 | measuring tools: shortest, point, elevation, polyline, area, radius, volume | polyArea, upLabel, triWorld, uniqPts, segSeg, shortestBetween, faceArea, cylFit, circle3, mxFinish |
| `measure/autosave.js` | 1 | measurements and folders kept per set of open models in db `measures` (2 s poll, restores on open unless a view is open) | mkAutoId, mkAutoOpen, mkAutoTick |

## model/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `model/batching.js` | 5.2 | batched rendering (few big meshes per model) | buildStatic, makeProxy, dropProxy, syncBatches |
| `model/ifc-settings.js` | 19.1 | IFC settings and clearer property display (Revit psets, value text); presets shared by all projects (db `ifcpresets`), warning for non-standard Pset_ names | revitPsetTxt, r3IfsSave, r3ValText, r3PsetRows, ifpSave, ifpPsetWarn, r3RowsOf, r3ClearProps, r3GuessType, ifcsetHtml, r3IfsJson |
| `model/in-view.js` | 7.4 | In view panel and model banner |  |
| `model/load.js` | 16 | web-ifc loading, open / switch version; starts the geometry worker, Cancel/Retry | cachePut, fetchAsset, geoWorker, geoBuild, geoBuildHere, geoKill, loadModel, buildModel, unloadModel, rebuildClasses, renderHeader, guarded |
| `model/geo-worker.js` | 6 | module file, not in PARTS: builds mesh buffers in a Web Worker (or on the page as fallback) | buildParts, merge |
| `model/model-cache.js` | 4 | NWC-style cache in this browser (IndexedDB): IFC bytes + built meshes per version file id, LRU above 1.5 GB; Settings › Backup has on/off and Clear | mcGet, mcPut, mcTrim, mcStats, mcClear, mcOn, mcSetOn |
| `model/properties.js` | 19.3 | Properties panel, property filter, IFC property sets; two items side by side (PC2), selection as a table | pc2Html, pc2Aoa, selTable, pset, propFilter, pctxShow, pctxMain, pcMatch, pcSaveSet, decStep, propText, propRows, attrRows, matRows, treeLabel |
| `model/rooms.js` | 9.5 | room (IfcSpace) and level of every element: containment, space boundaries, space volumes; worked out in idle time; `locOf(key)` for other tools; search fields Location.Room / Level / From room / To room | locSteps, locShapes, locInside, locBackground, locPatch, locOf, locAtPoint, locRows |
| `model/relations.js` | 4.9 | Relationships section in Properties: container, assembly parts, host and openings, systems/zones/groups; click selects | relIndex, relName, relKeys, relHtml, relGroupNames |
| `model/pset-names.js` | 18.4 | the standard buildingSMART Pset_ names (IFC2x3/4/4x3), for the IFC settings check | PSET_STD |
| `model/custom-props.js` | 4.5 | properties added in the app to selected items, per project in db `customprops` (by GlobalId); Properties group Custom, search/CSV field Custom.<name>, BCF description | cpDoc, cpOf, cpSet, cpPatch, cpChanged, cpRows, cpBcfText |
| `model/transform.js` | 15.6 | model transform (move / rotate saved on the model), length and angle input | parseNum, parseTerm, smartLen, parseAng, xfParts, xfFromParts, openXf, closeXf, setXf, ensureXfUi, xfUiChange, xfApplyNumbers, xfUiClick, xfClick, … |
| `model/tree.js` | 11.5 | classes and the model tree: search box (keeps parents of matches open), eye per row, right-click menu; group by storey › class, type, system, zone or any property (treeBy) ; Classes grouped per model with shown / all counts | clsSoon, treeBar, treeMode2, treeGroupRoot, treeReindex, treeName, renderClasses, treeNode, treeNodeF, treeBody, renderTree, treeTags, treeEyes, treeHide, treeCtxFill, treeTxt, revealSoon, openTreeNode, revealInTree |

## move/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `move/gizmo.js` | 22.4 | 3D move / rotate / scale handles | gzRefresh, gzSoon, gzScr, gzSegD, gzRay, gzAlong, gzAngle, gzRotate, gzBoxPlace, gzHit, scaleKeys |
| `move/moves.js` | 18.8 | temporary on-screen moves and their report | parseLen, moveSel, renderMovePanel, setMeshMatrix, plRot, itemAxes, moveSel2, afterMoves, moveText, resetMoves |
| `move/transform-panel.js` | 13.5 | Transform window: Move, Rotate, Scale tabs | trKeys, trRotate, trScale, trOpen, trSetTab, trUniLayout |

## search/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `search/find.js` | 16.1 | search (find items) and search sets | buildIndex, test, runFind, fieldList, valuesFor, findSimilar |
| `search/sets-panel.js` | 13 | Selection panel, and saved Sets shown under the search in the Search tab (`p-zsets`) | setKeys, projSets, setMembership, selItems, newSet, updSet, mergeItems, renderSetsPanel, sure, renderSelPanel |
| `search/select-more.js` | 9 | more ways to select: connected / hosted / host items from the IFC relations (relGraph per model, cached on L.selRel), same room (locOf), inside the section box or planes (Home > In box), hover highlight + name · class tooltip (right-click > Hover highlight turns it off) | relGraph, relPick, relCounts, selRel, roomsOfSel, selSameRoom, selInSections, hovAt, hovClear, hovSet |
| `search/smart.js` | 17.1 | smart search: plain-language parser and helpers | r3Words, r3Friendly, r3PsetTitle, r3FieldsEnding, r3FieldsLike, r3StoreyMatch, r3ToUnits, smartParse, smartTest, r3SmartCtx, r3SmartRun |

## sections/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `sections/cut.js` | 6 | section cut faces and hatch | cutAtSheet, cutSet, drawCuts |
| `sections/handles.js` | 25.2 | section handles, section box | secRange, secCenter, makeSec, boxGeom, boxBounds, fitSecBox, toScreen, handleAt, rayAt, lineParam, openAlign, secLinkMoved, secColors, secMat, … |
| `sections/panel.js` | 27.2 | Sections window, toolbar Section tab, rotation handle | sxPos, sxTurnAxis, sxApply, sxMoveBy, sxLook, sxSoloApply, sxSet, sxEditOn, secRotSet, sxTbSync |
| `sections/planes.js` | 11.8 | section planes: add, apply, gizmo | section, addSection |

## sheets/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `sheets/align.js` | 18.1 | align a PDF sheet to the model (split screen) | solveAlignN, algToSheet, algAlignObj, algSolve, algAdvance, algRender, algUpdate, algMsg, algSize, algFit, algHiRes, algFixUI, algSnapUI, algLoadGeom, … |
| `sheets/beside.js` | 17.2 | sheet beside the 3D view, linked clicks | sbLoad, sbDiff, sbFit, sbForm, sbSave, sbShowComment, sbSnapAt, sbOpen, sbShow, sbClick |
| `sheets/dialog.js` | 5.7 | sheet window (view / edit a sheet) | sdMode, sdHint, sdSize, sdFit, sdDraw, sdHiRes, openSheetDlg |
| `sheets/layers.js` | 13.3 | PDF layers | pdfLayers, sheetPaint, setShow, layersHtml, lyAct, lyOpen, lyRender, nextSecColor, thinRedo, thinSet, lyPickSet, lyPickAt, lyPut, lyPopShow, … |
| `sheets/on-section.js` | 1.9 | sheets that move with a section | linkM, sheetWorldL, linkSheet |
| `sheets/panel.js` | 28.9 | Sheets panel: list, sort, group, Info tab | guessNumber, addSheets, discOf, shInfoLayout |
| `sheets/pdf.js` | 8.7 | PDF rendering and sheet maths | pdfDoc, thinCtx, renderPdf, tint, parseScale, scaleText, solveAlign |
| `sheets/pdf-measure.js` | 10 | measuring on a PDF, calibration | pmReal, pmGeom, pmStart, pmStop, pmButtons, pmClick, pmBar, pmSetCal, pmDraw |
| `sheets/pick.js` | 3.3 | pick a point on a sheet | startSheetPick, stopSheetPick, sheetPickClick, sheetPickBanner, sheetPickPreview |
| `sheets/place.js` | 12.2 | sheets placed in 3D: build, save, go to | saveSheetsOn, dropSheetObj, placeSheet, buildSheetObj, sheets3D, sheetBoxWorld, goToSheet, saveSheetLater, saveSheet |
| `sheets/revcompare.js` | 8 | compare two revisions of a sheet in 2D: red old only, blue new only, grey both; Overlay or Swipe; nudge saved as `revOff`; Auto-align from long (grid) lines | openRevCompare, rcLoad, rcMask, rcCompose, rcFit, rcDraw, rcAuto |
| `sheets/snap.js` | 13.3 | snapping to sheet lines | sheetGeomFrom, sheetGeomIndex, sheetSnap, segX, nearestPt, segsAt, sheetGeom, setSnap, segNearest |
| `sheets/takeoff.js` | 9 | takeoff on a PDF in the 2D panel: Length (polyline), Area, Count kept as `sheets/<id>.takeoff`; list in the Measure tab; table export | toValue, toFinish, toBarHtml, toDraw, toListHtml, toTable, toMenu |
| `sheets/tags.js` | 4 | click a tag or label on a sheet in the 2D panel to select the elements it names (Tag, Mark, Reference, Number, room names) | sheetText, sheetTagIndex, sheetTagPick |
| `sheets/bulk.js` | 5 | pick several sheets (Ctrl/Shift+click, right-click › Pick) and set revision, move to folder, show, delete with undo | wire_sheets_bulk, shBulkUI, shBulkRev, shBulkFold, shBulkDel |
| `sheets/extras.js` | 6 | sheet index CSV (number, name, discipline, folder) on the project (`sheetIndex`) applied to sheets and new uploads; list thumbnails (kept on the device); 3D view with sheets as A3 PDF | shIndexImport, shIndexFor, shExtrasUI, shThumbRun, shViewPdf, shPdfBuild |

## tests/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `tests/checklist.js` | 15 | test checklist content; a dockable tool window (key `tests` in ui/tool-windows.js); fix categories, Copy for Claude, search box (filterbox key `tests`), New badge + New only (per-device seen signatures), group by status/round/category with folding and per-group progress, Retest filter, bulk results, keyboard (P/A/F, arrows), reopen counter t.reopen, copy per category, priority t.prio, reply links (commit/live version) | tShow, tStage, tRender, tBadge, tCatUI, tBrief, tCopy, tNew, tSig, tMatch, tKey, tGrpHead, tBulk, tResData, tKeys, tCopyByCat, tLinks, tFixedIn |
| `tests/issues.js` | 18 | your own issues in the test checklist; the picker records likely files, element HTML, category, 3D or panel screenshot (`ctx.shot`, panels via SVG foreignObject), priority, duplicate warning | tiTarget, tiSel, tiPath, tiDescribe, tiContext, tiCatHint, tiPickStart, tiPickStop, tiGo, tiStart, tiSave, tiFormRender, tiDupOf, tiDupShow, tiAddToDup, tiPanelShot |

## ui/

| File | KB | What it holds | Main functions |
|---|---|---|---|
| `ui/appearance.js` | 4.7 | Settings › Appearance › Theme (system, light, dark: sets `data-theme` on html, colours come from light-dark() tokens) and UI size (compact, normal, large: body.ui-compact / ui-large over the --ctl-* tokens); the Search settings box in the Settings header that filters sections and rows as you type | themeApply, themeRows, setFilter, setIndex |
| `ui/dock-drag.js` | 12.8 | one drag for tabs and windows, drop targets | dkHit, dkShowT, dkPinAt, dkDrop, dkMove, dkUp |
| `ui/dock-guides.js` | 13.6 | docking guides, right-edge dock with pins | zgRegion, zgShow, zDirApply, sgShow, rdBtn, rdApply |
| `ui/dock-menus.js` | 14.6 | dock menus, View > Panels, auto-hide side tabs, scrolling tabs | dkMenu, dkReset, dkMinOwns, dkMinRender, dkFlyTo, dkRailOvf |
| `ui/dock-tree.js` | 10.8 | docking as a layout tree: side, right, bottom; drag, split, menus | dkFix, dkWalk, dkEach, dkGroups, dkFind, dkGid, dkFirst, dkAddL, dkRemove, dkClean, dkParent, dkSplit, dkBuild, dkFlex, … |
| `ui/folders.js` | 1.6 | the one folder header for lists with folders (arrow, icon, name, count, the tool's buttons) | fdHead, fdBody |
| `ui/home.js` | 4.3 | Home toolbar tab |  |
| `ui/hover-help.js` | 0.8 | hover help pop-ups | tipParse |
| `ui/icons.js` | 7.8 | one icon style, tidy toolbar groups | uniToolBtns, uniTidyGroups, uniNode, uniDash |
| `ui/loading.js` | 3.5 | loading card: bar, All models bar, Cancel, error card with Retry | veil, veilIdle, ldError, ldButtons |
| `ui/menus.js` | 7.5 | right-click menu in the 3D view, Select same menu | ctxOpen, sameMenu |
| `ui/onscreen.js` | 2.7 | show / hide on-screen tools | uiApply, uiSet, pinsAlign |
| `ui/palette.js` | 5.1 | command search (Ctrl+K / Cmd+K): toolbar commands, panels, tool windows, Settings sections and ribbon tabs in one fuzzy list; Enter runs, Esc closes. `window.__ifcPalette()` lists entries for the smoke test | palOpen, palClose, palBuild, palScore |
| `ui/panels.js` | 31.3 | floating panels, side panel position, status bar | pSave, sfSet, spApply, spSet, ptShow, ptSet, fwOnScreen, fwFit |
| `ui/phone.js` | 2.3 | phone mode | touchDev |
| `ui/popmenu.js` | 2.6 | the one pop-up menu: every ⋯, right-click and drop-down menu is made with `popNew` and shown with `popAt` / `popUnder` / `popToggle`; click outside or Esc closes it, menus stack (palette over a ⋯ menu) | popNew, popAt, popUnder, popToggle, popClose |
| `ui/quick.js` | 4.0 | Quick Access group on every ribbon tab (right-click a toolbar button or ☆ in Ctrl+K; copies click the real button and follow its on/disabled state; stored `qa`) and Settings › Panels and layout › Ribbon tabs (hide tabs you don't use; stored `ribHide`) | qaToggle, qaRender, ribHideApply, ribRows |
| `ui/rail.js` | 2.3 | side tabs as a rail | railRender, railSet |
| `ui/settings.js` | 13.8 | Settings window | openSet, renderSet |
| `ui/tabs.js` | 10.5 | side tabs and resizers | setTreeMode, dragger |
| `ui/table.js` | 7 | one Table tool window for any rows (search results, measurements, takeoff, properties export): sort, filter, pick or add columns, click a row, CSV / Excel / Copy. Tools call `tableOpen({id, title, cols, rows, file, onRow, colFor, more})` or `tableAoa(id, title, [header, ...rows], file)` | tableOpen, tableAoa, tableClose, tblRows, tblAoaNow, tblColsMenu |
| `ui/filterbox.js` | 1 | one small search box for side lists (Viewpoints, Sets): `fqHtml(k, placeholder)`, `fqOn(k)`, `fqHit(k, ...texts)`, `fqWatch(k, render)`; folders with a match open, Esc empties it | fqHtml, fqOn, fqHit, fqWatch, fqSet |
| `ui/tool-windows.js` | 6.0 | tool windows (Measurements, Sections, Move, Axes, Compare, Transform, Colours, Analyse (named after its page: `twMoreTitle`), Sheet layers, Test checklist): open, close, size to content. New tool panels go in `TOOLW` so they move, pin and dock like the rest | twSync |
| `ui/tour.js` | 5.3 | first-run tour (5 steps, once per device, not in automated browsers) and the What's new card (newest checklist round's items, once per round; Settings › General and Ctrl+K show both again) | tourStart, wnShow |
| `ui/toolbar.js` | 14 | toolbar ribbon, tool groups (`TOOLG`: ribbon tab, group, Analyse-host pages), mode bar | barH, renderRib, endModes, keepBelowBar |
| `ui/workspace.js` | 7.2 | named workspaces (Settings › Panels and layout › Workspaces, and Ctrl+K: save/switch the whole panel and tool-window layout in place; stored as `workspaces`, checked by STATE_SHAPE), layout undo (watcher pushes one pushUndo step per docking/float/hide/move gesture; window sizes and active tabs ignored), the status bar's live part (selection, units, active tool, snap) and accessibility basics (icon buttons get aria-label from their title; Esc closes an open drop-down) | wsSave, wsApply, wsRow, stxTick, a11yLabel |
| `ui/zones.js` | 15.3 | tab strips and zones (older docking layer the tree builds on) | zList, zLabel, zRefresh, zReset, zMenu |

## tools/ (not loaded by the app)
| File | What |
|---|---|
| `tools/smoke.mjs` | headless smoke test of the whole app; run before every publish (see AGENTS.md) |
