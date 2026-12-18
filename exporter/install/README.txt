IFC Library Export
==================
One standard way to export models for the IFC Library app, from Revit and AutoCAD.

Install:   right-click install.ps1 > Run with PowerShell   (installs for every Revit / AutoCAD version found)
Remove:    run uninstall.ps1
Revit:     IFC Library tab > Standard Export
AutoCAD:   type IFCLIBEXPORT (works in plain AutoCAD and the Architecture / MEP / Civil 3D / Plant 3D toolsets)

Each export writes  <name>.ifc  and  <name>.export.json  (what was exported, the settings, anything skipped, warnings).
Upload the .ifc to the IFC Library as usual.
