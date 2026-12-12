$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$build="$PSScriptRoot/build"
$stage="$build/app"
$wix="$build/wix/tools"
$wv="$build/webview"
$csc="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
New-Item -ItemType Directory -Force "$stage/public","$PSScriptRoot/../dist" | Out-Null
Copy-Item ../public/* "$stage/public/"
Copy-Item ../server.mjs,../sync.mjs,"$wv/lib/net462/Microsoft.Web.WebView2.Core.dll","$wv/lib/net462/Microsoft.Web.WebView2.WinForms.dll","$wv/build/native/x64/WebView2Loader.dll" $stage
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
# Only seed public log and replay index files.
$stream=[IO.File]::Create("$stage/logs.zip")
$zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
try{
 Get-ChildItem ../cache -File | Where-Object Name -Match '^(list|old|(scb\d{8,10}\.log|scc\d{8,10}\.html)\.gz)$' | ForEach-Object {
  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$_.FullName,$_.Name,[IO.Compression.CompressionLevel]::NoCompression)
 }
}finally{$zip.Dispose();$stream.Dispose()}
# The app icon follows the same viewport as .brandIcon on the website.
Add-Type -AssemblyName System.Drawing
$encoded=[regex]::Match((Get-Content ../public/index.html -Raw),'data:image/jpeg;base64,([^"]+)').Groups[1].Value
$src=[IO.MemoryStream]::new([Convert]::FromBase64String($encoded))
$img=[Drawing.Image]::FromStream($src)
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
 $g.DrawImage($img,[Drawing.Rectangle]::new(0,0,$n,$n),[Drawing.Rectangle]::new(187,21,153,153),[Drawing.GraphicsUnit]::Pixel)
 $mem=[IO.MemoryStream]::new()
 $b.Save($mem,[Drawing.Imaging.ImageFormat]::Png)
 $ico.Write([byte]($n%256));$ico.Write([byte]($n%256));$ico.Write([int16]0);$ico.Write([int16]1);$ico.Write([int16]32)
 $ico.Write([int]$mem.Length);$ico.Write([int]$offset);$offset+=$mem.Length
 ,$mem.ToArray()
 $mem.Dispose();$path.Dispose();$g.Dispose();$b.Dispose()
}
foreach($frame in $frames){$ico.Write([byte[]]$frame)}
$ico.Dispose();$img.Dispose();$src.Dispose()
& $csc /nologo /target:winexe /platform:x64 /optimize+ /win32icon:build/Tutu.ico /win32manifest:app.manifest /out:build/app/Tutu.exe /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll /reference:build/app/Microsoft.Web.WebView2.Core.dll /reference:build/app/Microsoft.Web.WebView2.WinForms.dll Tutu.cs
if($LASTEXITCODE){throw 'C# compilation failed'}
if(Test-Path Setup.wxs){
 & "$wix/candle.exe" -nologo -arch x64 -out build/Setup.wixobj Setup.wxs
 if($LASTEXITCODE){throw 'WiX compiler failed'}
 & "$wix/light.exe" -nologo -ext WixUIExtension -cultures:zh-cn -sval -spdb -out build/TuTu-1.1.0-x64.msi build/Setup.wixobj
 if($LASTEXITCODE){throw 'WiX linker failed'}
}
& "$PSScriptRoot/Package.ps1"
