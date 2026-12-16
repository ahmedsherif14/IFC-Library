# Removes IFC Library Export from every Revit and AutoCAD version (current user).
Get-ChildItem "$env:APPDATA\Autodesk\Revit\Addins" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
  Remove-Item "$($_.FullName)\IfcLibraryExport.addin" -Force -ErrorAction SilentlyContinue
  Remove-Item "$($_.FullName)\IfcLibraryExport" -Recurse -Force -ErrorAction SilentlyContinue
}
Remove-Item "$env:APPDATA\Autodesk\ApplicationPlugins\IfcLibraryExport.bundle" -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "IFC Library Export removed. Restart Revit / AutoCAD."
