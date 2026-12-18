# Install an isolated copy with unique component, registry, shortcut and data names.
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$tag='TutuQA'+[guid]::NewGuid().ToString('N')
$base=(New-Item -ItemType Directory -Path "build/$tag").FullName
$wix="$PSScriptRoot/build/wix/tools"
$msi="$base\QA.msi"
$source=(Get-Content Setup.wxs -Raw -Encoding utf8).Replace('TuTuTenhou',$tag).Replace('兔兔',$tag)
$source=[regex]::Replace($source,'(?i)[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',{[guid]::NewGuid().ToString()})
$cleanup=(Get-Content Cleanup.cs -Raw -Encoding utf8).Replace('TuTuTenhou',$tag)
if($cleanup.Contains('TuTuTenhou') -or !$cleanup.Contains($tag)){throw 'Isolation failed'}
Set-Content "$base\Cleanup.cs" $cleanup -Encoding utf8
& "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /platform:x64 /target:winexe "/out:$base\Cleanup.exe" "$base\Cleanup.cs"
if($LASTEXITCODE){throw 'Cleanup build failed'}
$source=$source.Replace('build/Cleanup.exe',"$base\Cleanup.exe")
$source=$source.Replace('CompressionLevel="high"','CompressionLevel="none"')
Set-Content "$base\QA.wxs" $source -Encoding utf8
& "$wix/candle.exe" -nologo -arch x64 -out "$base\QA.wixobj" "$base\QA.wxs"
if($LASTEXITCODE){throw 'candle failed'}
& "$wix/light.exe" -nologo -ext WixUIExtension -cultures:zh-cn -sval -spdb -out $msi "$base\QA.wixobj"
if($LASTEXITCODE){throw 'light failed'}
function Invoke-FixtureMsi([string]$arguments,[string]$log){
 $proc=Start-Process -FilePath "$env:SystemRoot\System32\msiexec.exe" -ArgumentList "$arguments /qn /norestart /l*v ""$base\$log.log""" -WindowStyle Hidden -Wait -PassThru
 if($proc.ExitCode){throw "MSI $log returned $($proc.ExitCode) in $base"}
}
Write-Output $base
$key="HKCU:\Software\$tag"
$data=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "$tag\Data"
$record="$data\replays.sqlite"
New-Item -ItemType Directory -Path $data | Out-Null
Set-Content -LiteralPath $record -Value 'QA only'
foreach($choice in 'KEEP','PURGE'){
 $target=Join-Path $base "自选 目录 $choice\TuTuTenhou"
 Invoke-FixtureMsi "/i ""$msi"" INSTALLFOLDER=""$target""" "install-$choice"
 $installed=Get-ItemProperty -LiteralPath $key
 if($choice -eq 'KEEP'){
  $next="$base\Refresh.msi"
  & "$wix/light.exe" -nologo -ext WixUIExtension -cultures:zh-cn -sval -spdb -out $next "$base\QA.wixobj"
  if($LASTEXITCODE){throw 'refresh link failed'}
  $before=$installed.ProductCode
  Invoke-FixtureMsi "/i ""$next"" INSTALLFOLDER=""$target""" "refresh"
  $installed=Get-ItemProperty -LiteralPath $key
  if($before -eq $installed.ProductCode -or !(Test-Path -LiteralPath $record)){throw 'Refresh failed'}
  Write-Output 'PASS same version refresh'
 }
 if($installed.InstallDir.TrimEnd('\') -ne $target -or $installed.ProductCode -notmatch '^\{[0-9A-F-]{36}\}$'){throw 'Unexpected installation'}
 $files=@(Get-ChildItem -File -Recurse -LiteralPath $target)
 foreach($binary in 'Tutu.exe','Uninstall.exe'){
  if((Get-FileHash -LiteralPath "$target\$binary").Hash -ne (Get-FileHash -LiteralPath "build\app\$binary").Hash){throw "Binary mismatch $binary"}
 }
 if($files.Count -lt 28){throw 'Missing payload'}
 $menu=[Environment]::GetFolderPath('Programs')
 $desktop=[Environment]::GetFolderPath('DesktopDirectory')
 $links=@("$menu\卸载$tag.lnk","$menu\$tag · 天凤对局与复盘.lnk","$desktop\$tag.lnk")
 foreach($link in $links){if(!(Test-Path -LiteralPath $link)){throw "Missing shortcut $link"}}
 $other="$target\public\user.txt"
 if($choice -eq 'PURGE'){Set-Content -LiteralPath $other -Value 'untouched'}
 $arg="/x $($installed.ProductCode) TUTUCHOICE=$choice"
 if($choice -eq 'PURGE'){$arg+=" INSTALLFOLDER=""$target"""}
 Invoke-FixtureMsi $arg "remove-$choice"
 foreach($link in $links){if(Test-Path -LiteralPath $link){throw "Orphan shortcut $link"}}
 $left=@($files | Where-Object {Test-Path -LiteralPath $_.FullName})
 Write-Output "$choice installed=$($files.Count) remaining=$($left.Count)"
 if($left.Count -or (Test-Path -LiteralPath $key) -or (Test-Path -LiteralPath "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$tag")){throw 'Files or registry left behind'}
 if($choice -eq 'KEEP'){
  if((Test-Path -LiteralPath $target) -or !(Test-Path -LiteralPath $record)){throw 'Empty folder left or data lost'}
 }elseif((Get-Content -LiteralPath $other) -ne 'untouched' -or (Test-Path -LiteralPath $data)){throw 'Purge failed'}
 Write-Output "PASS $choice"
}
