$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$build="$PSScriptRoot/build"
$stage="$build/app"
$wix="$build/wix/tools"
$wv="$build/webview"
$csc="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
New-Item -ItemType Directory -Force "$stage/public","$PSScriptRoot/../dist" | Out-Null
Copy-Item ../public/* "$stage/public/"
Copy-Item ../server.mjs,../archive.mjs,../sync.mjs,../watch.mjs,../rankings.mjs,"$wv/lib/net462/Microsoft.Web.WebView2.Core.dll","$wv/lib/net462/Microsoft.Web.WebView2.WinForms.dll","$wv/build/native/x64/WebView2Loader.dll" $stage
Copy-Item "$wv/LICENSE.txt" "$stage/WebView2-LICENSE.txt"
Copy-Item "$wv/NOTICE.txt" "$stage/WebView2-NOTICE.txt"
$node=[IO.Compression.ZipFile]::OpenRead("$build/node.zip")
try {
 foreach($file in 'node.exe','LICENSE'){
  $name=if($file -eq 'LICENSE'){'Node-LICENSE.txt'}else{$file}
  [IO.Compression.ZipFileExtensions]::ExtractToFile($node.GetEntry("node-v24.22.3-win-x64/$file"),"$stage/$name",$true)
 }
}finally{$node.Dispose()}
if((Get-AuthenticodeSignature "$stage/node.exe").Status -ne 'Valid'){throw 'Invalid Node signature'}
Copy-Item ../LICENSE "$stage/LICENSE.txt"
# The app icon follows the same viewport as .brandIcon on the website.
Add-Type -AssemblyName System.Drawing
$img=[Drawing.Image]::FromFile((Resolve-Path ../public/moon.jpg).Path)
$ico=[IO.BinaryWriter]::new([IO.File]::Create("$build/Tutu.ico"))
$sizes=@(16,24,32,48,64,128,256)
$ico.Write([int16]0);$ico.Write([int16]1);$ico.Write([int16]$sizes.Count)
$offset=6+16*$sizes.Count
$frames=foreach($n in $sizes){
 $b=[Drawing.Bitmap]::new($n,$n)
 $g=[Drawing.Graphics]::FromImage($b)
 $g.InterpolationMode='HighQualityBicubic'
 $path=[Drawing.Drawing2D.GraphicsPath]::new()
 $path.AddEllipse(0,0,$n,$n);$g.SetClip($path)
 $g.DrawImage($img,[Drawing.Rectangle]::new(0,0,$n,$n),[Drawing.Rectangle]::new(539,143,522,522),[Drawing.GraphicsUnit]::Pixel)
 $mem=[IO.MemoryStream]::new()
 $b.Save($mem,[Drawing.Imaging.ImageFormat]::Png)
 $ico.Write([byte]($n%256));$ico.Write([byte]($n%256));$ico.Write([int16]0);$ico.Write([int16]1);$ico.Write([int16]32)
 $ico.Write([int]$mem.Length);$ico.Write([int]$offset);$offset+=$mem.Length
 ,$mem.ToArray()
 $mem.Dispose();$path.Dispose();$g.Dispose();$b.Dispose()
}
foreach($frame in $frames){$ico.Write([byte[]]$frame)}
$ico.Dispose();$img.Dispose()
& $csc /nologo /target:winexe /platform:x64 /optimize+ /win32icon:build/Tutu.ico /win32manifest:app.manifest /out:build/app/Tutu.exe /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll /reference:build/app/Microsoft.Web.WebView2.Core.dll /reference:build/app/Microsoft.Web.WebView2.WinForms.dll /reference:System.Net.Http.dll,System.Web.Extensions.dll Tutu.cs Updates.cs Watch.cs Play.cs GameLook.cs CaptionUpdate.cs Uninstall.cs
if($LASTEXITCODE){throw 'C# compilation failed'}
& $csc /nologo /target:winexe /platform:x64 /optimize+ /win32icon:build/Tutu.ico /win32manifest:app.manifest /define:UNINSTALL /out:build/app/Uninstall.exe Uninstall.cs
if($LASTEXITCODE){throw 'Uninstaller compilation failed'}
& $csc /nologo /target:winexe /platform:x64 /optimize+ /win32manifest:app.manifest /out:build/Cleanup.exe Cleanup.cs
if($LASTEXITCODE){throw 'Cleanup compilation failed'}
if(Test-Path Setup.wxs){
 & "$wix/candle.exe" -nologo -arch x64 -out build/Setup.wixobj Setup.wxs
 if($LASTEXITCODE){throw 'WiX compiler failed'}
 & "$wix/light.exe" -nologo -ext WixUIExtension -cultures:zh-cn -sval -spdb -out build/TuTu-1.7.0-x64.msi build/Setup.wixobj
 if($LASTEXITCODE){throw 'WiX linker failed'}
}
& "$PSScriptRoot/Package.ps1"
