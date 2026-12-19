$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$dest=Join-Path $PSScriptRoot ('build/play-'+[Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path "$dest/cache" | Out-Null
Copy-Item build/app/*.dll,build/app/node.exe,build/app/*.mjs $dest
Copy-Item build/app/public $dest -Recurse
# Keep the smoke test off the installed app's data and skip the 43-day archive synchronization.
$src=(Get-Content Tutu.cs -Raw).Replace('43741','43750').Replace('Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)','AppDomain.CurrentDomain.BaseDirectory')
$src | Set-Content "$dest/Tutu.cs"
Copy-Item Watch.cs $dest
Copy-Item GameLook.cs,CaptionUpdate.cs,Uninstall.cs,Updates.cs,PlayTest.cs $dest
$play=(Get-Content Play.cs -Raw).Replace('web.Navigate(replay??','if(Path.GetFileName(Folder)=="Fixture"){OpenFixture(web);return;} web.Navigate(replay??')
$play=$play.Replace('if(MessageBox.Show(this,"关闭可能','if(Path.GetFileName(Folder)!="Fixture" && MessageBox.Show(this,"关闭可能')
# Allow the isolated Miai form check while keeping local game data and sync offline.
if(!$play.Contains('send.click()')){throw 'Dispatch fixture not installed'}
$play=$play.Replace('send.click()', "send.dataset.testSent='1';send.disabled=true;send.textContent='Waiting for players'").Replace('if(offline){DispatchInfo','if(false){DispatchInfo').Replace('form.Show(this);','form.Opacity=0;form.ShowInTaskbar=false;form.Show(this);')
$play=$play.Replace('child.Show(owner);','child.Opacity=0;child.ShowInTaskbar=false;child.Show(owner);').Replace('ConfigureMiai(child,web);','ConfigureMiai(child,web); MockBranch(web);')
$play | Set-Content "$dest/Play.cs"
Set-Location $dest
New-Item -Type Directory 'TuTuTenhou/Data/cache' | Out-Null
[IO.File]::WriteAllText("$dest/TuTuTenhou/Data/cache/sync.lock","$PID")
& "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /platform:x64 /main:PlayTest /target:exe /out:PlayTest.exe /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.WinForms.dll,System.Net.Http.dll,System.Web.Extensions.dll Tutu.cs Updates.cs Watch.cs Play.cs GameLook.cs CaptionUpdate.cs Uninstall.cs PlayTest.cs
if($LASTEXITCODE){throw 'Compilation failed'}
Write-Output $dest
& ./PlayTest.exe --offline
if($LASTEXITCODE){throw 'Smoke test failed'}
