param([switch]$Test)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$fx="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319"
$target='../dist/TuTu-Setup-1.6.0-x64.exe'
$extra=@()
if($Test){
 $target='build/Validate.exe'
 $extra=@('/main:InstallerTest','/target:exe','InstallerTest.cs')
}else{$extra=@('/target:winexe')}
$art=@()
if(Test-Path -LiteralPath ../public/moon.jpg){$art=@("/resource:../public/moon.jpg,Hero")}
& "$fx/csc.exe" /nologo /platform:x64 /optimize+ /win32icon:build/Tutu.ico /win32manifest:app.manifest "/out:$target" "/reference:$fx/WPF/PresentationFramework.dll" "/reference:$fx/WPF/PresentationCore.dll" "/reference:$fx/WPF/WindowsBase.dll" /reference:System.Xaml.dll /resource:Installer.xaml,UI @art /resource:build/TuTu-1.6.0-x64.msi,Package @extra Installer.cs
if($LASTEXITCODE){throw "Installer compilation failed"}
Get-Item $target | Format-Table Name,Length
