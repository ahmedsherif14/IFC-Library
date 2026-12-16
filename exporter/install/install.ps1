# Installs IFC Library Export for every Revit and AutoCAD version on this computer (current user, no admin needed).
# Right-click > Run with PowerShell, or:  powershell -ExecutionPolicy Bypass -File install.ps1
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$done = @()

# Revit: %AppData%\Autodesk\Revit\Addins\<year>\IfcLibraryExport.addin + IfcLibraryExport\*.dll
Get-ChildItem (Join-Path $here 'Revit') -Directory -ErrorAction SilentlyContinue | ForEach-Object {
  $year = $_.Name
  $installed = (Test-Path "C:\Program Files\Autodesk\Revit $year") -or (Test-Path "$env:APPDATA\Autodesk\Revit\Addins\$year")
  if (-not $installed) { return }
  $addins = "$env:APPDATA\Autodesk\Revit\Addins\$year"
  New-Item -ItemType Directory -Force "$addins\IfcLibraryExport" | Out-Null
  Copy-Item "$($_.FullName)\IfcLibraryExport.addin" $addins -Force
  Copy-Item "$($_.FullName)\IfcLibraryExport\*" "$addins\IfcLibraryExport" -Force
  $done += "Revit $year"
}

# AutoCAD (all flavours): one autoloader bundle that holds every version.
$bundle = Join-Path $here 'IfcLibraryExport.bundle'
if (Test-Path $bundle) {
  $plugins = "$env:APPDATA\Autodesk\ApplicationPlugins"
  New-Item -ItemType Directory -Force $plugins | Out-Null
  $target = Join-Path $plugins 'IfcLibraryExport.bundle'
  if (Test-Path $target) { Remove-Item $target -Recurse -Force }
  Copy-Item $bundle $plugins -Recurse -Force
  $done += "AutoCAD (2023-2027, loads automatically)"
}

if ($done.Count -eq 0) { Write-Host "No Revit or AutoCAD found to install for." }
else { Write-Host ("Installed for: " + ($done -join ', ')); Write-Host "Restart Revit / AutoCAD. Revit: IFC Library tab > Standard Export. AutoCAD: type IFCLIBEXPORT." }
