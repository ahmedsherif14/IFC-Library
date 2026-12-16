# IFC Library Export (Revit and AutoCAD)

One standard way to get models into the IFC Library app, like Navisworks' NWC exporter: a button with four
choices, and every other setting locked, so every export carries the geometry and data the app needs.
Plan and options: [Standard Revit and AutoCAD exporter: options](https://claude.ai/artifact/3PTxT312P8Ccgp4MeTHoy8).

| Folder | What it is |
|---|---|
| `core/` | Shared, no CAD dependency (netstandard2.0, loads in every version): IFC4 writer, header stamp, property-set patcher, export report |
| `revit/` | Revit add-in: runs Revit's own IFC exporter with the locked setup, then adds room data, the stamp and the report |
| `autocad/` | AutoCAD add-in (plain AutoCAD and all toolsets): reads 3D objects and writes IFC4 through `core/` |
| `install/` | `install.ps1` / `uninstall.ps1` for users |
| `tests/` | Core checks (`CoreTests`) and `check-ifc.mjs`, which opens the output with web-ifc, the app's IFC reader |

## The standard (settings id `ILS-1`)

Every export, from either program:
- IFC4 Reference View, triangulated 3D geometry with colours and materials. Reference View is the IFC version made for
  viewing and coordination (what the app does); IFC2x3 is older and only needed if a client asks for it.
- Stable GlobalIds: the same element gets the same id every export (Compare, comments, BCF rely on it).
- Levels as storeys; rooms as `IfcSpace` with 3D volume, number (Name) and name (LongName).
- All properties: Revit parameters and IFC common property sets (Revit), layer / block / attributes / dynamic block
  values (AutoCAD); base quantities.
- `IfcLibrary_Export` property set for what IFC has no slot for: door/window `FromRoom` / `ToRoom`, family instance
  `Room` (Revit); source handle, layer and level (AutoCAD).
- A stamp in the header, `FILE_DESCRIPTION(( ..., 'IfcLibraryExport [ILS-1;1.0.0;Revit 2026]'))`, so the app can tell a
  standard export from any other IFC.
- A report next to the IFC, `<name>.export.json`: settings, element counts per class, what was skipped and why, warnings
  (no rooms, no levels, survey point at 0,0, room volumes off).

Change a locked setting = bump `Standard.SettingsId` in `core/Standard.cs`.

### Revit (2023 to 2027)
Ribbon tab **IFC Library > Standard Export**. Choices: active 3D view or whole model; phase (whole model only);
linked models skipped or each as its own IFC; folder and file name. The locked options are in
`RevitStandardExporter.LockedOptions` (option names of Autodesk's open-source exporter, revit-ifc). If Revit's room
volumes are off, it offers to turn them on, because rooms only export as 3D volumes then.

### AutoCAD (2023 to 2027, plain AutoCAD and toolsets)
Command **IFCLIBEXPORT**. Choices: everything in model space or the selection; levels (`Name = elevation` lines);
drawing units (read from INSUNITS); folder and file name. Rules, always the same:
- Each 3D object is one element; a block reference is one element. 2D objects and hidden layers are skipped (counted in the report).
- Class: an `IFC_CLASS` block attribute, else the toolset object type (AEC_WALL ...), else keywords in the layer / block
  name (`A-WALL` → IfcWall, `M-DUCT` → IfcDuctSegment, ...; see `autocad/ClassMap.cs`), else IfcBuildingElementProxy.
- Rooms: 3D solids on a layer with ROOM or SPACE in its name. Number and name come from text, or a tag block with
  NUMBER / NAME attributes, on a room layer inside the room.
- Level: the highest level at or below the object's bottom.

## Build

Needs the .NET 8 SDK (and .NET 10 for 2027). On Windows: `pwsh ./build.ps1` builds every version into
`dist/IfcLibraryExport` (with the install scripts). One version: `dotnet build revit -c Release -p:RevitVersion=2026`
or `dotnet build autocad -c Release -p:AcadVersion=2023`. The GitHub workflow `Exporter` does the same on every push
and attaches the package to the run.

## Test

```
dotnet run --project tests/CoreTests -c Release -- out path/to/a-revit-export.ifc
cd <folder with web-ifc installed> && node check-ifc.mjs out/sample.ifc
```
The add-ins themselves need Revit / AutoCAD to run: test on a real model, then check the `.export.json` and open the
IFC in the app.
