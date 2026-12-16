# Builds the IFC Library exporters for every supported version and lays them out in dist/IfcLibraryExport,
# ready to zip and install with install.ps1. Needs the .NET 8 SDK (and .NET 10 for 2027).
#   pwsh ./build.ps1                       # all versions
#   pwsh ./build.ps1 -Revit 2026 -AutoCAD 2023,2026
param(
  [string[]]$Revit = @('2023', '2024', '2025', '2026', '2027'),
  [string[]]$AutoCAD = @('2023', '2024', '2025', '2026', '2027')
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dist = Join-Path $root 'dist/IfcLibraryExport'
if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
New-Item -ItemType Directory -Force $dist | Out-Null
$failed = @()

foreach ($v in $Revit) {
  Write-Host "== Revit $v"
  dotnet build (Join-Path $root 'revit') -c Release -p:RevitVersion=$v
  if ($LASTEXITCODE -ne 0) { $failed += "Revit $v"; continue }
  $out = Join-Path $root "revit/bin/Release/$v"
  $dst = Join-Path $dist "Revit/$v"
  New-Item -ItemType Directory -Force "$dst/IfcLibraryExport" | Out-Null
  Copy-Item "$out/IfcLibraryExport.addin" $dst
  Copy-Item "$out/IfcLibraryExport.*.dll" "$dst/IfcLibraryExport"
}

$bundle = Join-Path $dist 'IfcLibraryExport.bundle'
New-Item -ItemType Directory -Force $bundle | Out-Null
Copy-Item (Join-Path $root 'autocad/PackageContents.xml') $bundle
foreach ($v in $AutoCAD) {
  Write-Host "== AutoCAD $v"
  dotnet build (Join-Path $root 'autocad') -c Release -p:AcadVersion=$v
  if ($LASTEXITCODE -ne 0) { $failed += "AutoCAD $v"; continue }
  $out = Join-Path $root "autocad/bin/Release/$v"
  $dst = Join-Path $bundle "Contents/$v"
  New-Item -ItemType Directory -Force $dst | Out-Null
  Copy-Item "$out/IfcLibraryExport.*.dll" $dst
}

Copy-Item (Join-Path $root 'install/install.ps1') $dist
Copy-Item (Join-Path $root 'install/uninstall.ps1') $dist
Copy-Item (Join-Path $root 'install/README.txt') $dist
if ($failed.Count) { Write-Warning ("Not built: " + ($failed -join ', ')) ; exit 1 }
Write-Host "Done: $dist"
