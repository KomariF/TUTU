param([switch]$Live)
Set-Location $PSScriptRoot
$fx="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319"
& "$fx/csc.exe" /nologo /target:exe /main:UpdateTest /platform:x64 /out:build/UpdateTest.exe /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll /reference:build/app/Microsoft.Web.WebView2.Core.dll /reference:build/app/Microsoft.Web.WebView2.WinForms.dll /reference:System.Net.Http.dll,System.Web.Extensions.dll Tutu.cs Updates.cs Watch.cs Play.cs GameLook.cs CaptionUpdate.cs Uninstall.cs UpdateTest.cs
if($LASTEXITCODE){throw 'Compilation failed'}
if($Live){& ./build/UpdateTest.exe --live}else{& ./build/UpdateTest.exe}
if($LASTEXITCODE){throw 'Update tests failed'}
