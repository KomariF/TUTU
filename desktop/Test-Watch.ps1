param([switch]$Rankings)
$test=if($Rankings){'RankTest'}else{'WatchTest'}
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$dest=Join-Path $PSScriptRoot ('build/watch-'+[Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path "$dest/cache" | Out-Null
Copy-Item build/app/*.dll,build/app/node.exe,build/app/*.mjs $dest
Copy-Item build/app/public $dest -Recurse
# Keep the smoke test off the installed app's data and skip the 43-day archive synchronization.
$src=(Get-Content Tutu.cs -Raw).Replace('43741','43748').Replace('Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)','AppDomain.CurrentDomain.BaseDirectory')
$src | Set-Content "$dest/Tutu.cs"
(Get-Content Watch.cs -Raw).Replace('spectator.Show();','spectator.Opacity=0; spectator.ShowInTaskbar=false; spectator.Show();') | Set-Content "$dest/Watch.cs"
Copy-Item GameLook.cs,CaptionUpdate.cs,Uninstall.cs,Updates.cs,Play.cs, "$test.cs" $dest
Set-Location $dest
New-Item -Type Directory 'TuTuTenhou/Data/cache' | Out-Null
[IO.File]::WriteAllText("$dest/TuTuTenhou/Data/cache/sync.lock","$PID")
& "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /platform:x64 "/main:$test" /target:exe /out:WatchTest.exe /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.WinForms.dll,System.Net.Http.dll,System.Web.Extensions.dll Tutu.cs Updates.cs Watch.cs Play.cs GameLook.cs CaptionUpdate.cs Uninstall.cs "$test.cs"
if($LASTEXITCODE){throw 'Compilation failed'}
Write-Output $dest
& ./WatchTest.exe
if($LASTEXITCODE){throw 'Smoke test failed'}
