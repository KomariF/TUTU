$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$dest=Join-Path $PSScriptRoot ('build/maintenance-'+[Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $dest | Out-Null
Copy-Item build/app/*.dll $dest
& "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /platform:x64 /main:MaintenanceTest /target:exe /win32manifest:app.manifest "/out:$dest/Maintenance.exe" /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,System.Net.Http.dll,System.Web.Extensions.dll /reference:build/app/Microsoft.Web.WebView2.Core.dll /reference:build/app/Microsoft.Web.WebView2.WinForms.dll Tutu.cs Updates.cs Watch.cs Play.cs GameLook.cs CaptionUpdate.cs Uninstall.cs Cleanup.cs MaintenanceTest.cs
if($LASTEXITCODE){throw 'Compilation failed'}
Set-Location $dest
Write-Output $dest
& ./Maintenance.exe --offline
if($LASTEXITCODE){throw 'Maintenance tests failed'}
