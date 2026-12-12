param([Parameter(Mandatory=$true)][string]$Archive,[string]$Target="$PSScriptRoot\cache")
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
[IO.Directory]::CreateDirectory($Target) | Out-Null
$count=0
try{
 foreach($entry in $zip.Entries){
  if($entry.Name -cnotmatch '^(scb\d{8}(\d\d)?\.log|scc\d{8}(\d\d)?\.html)(\.gz)?$'){continue}
  $dest=Join-Path $Target ($Matches[1]+'.gz')
  if([IO.File]::Exists($dest) -or $entry.Length -gt 50000000 -or $entry.Length -eq 0){continue}
  $source=$entry.Open()
  $part=$dest+'.import'
  $out=[IO.File]::Create($part)
  try{
   if($entry.Name.EndsWith('.gz')){
    $source.CopyTo($out)
   }else{
    $gzip=[IO.Compression.GZipStream]::new($out,[IO.Compression.CompressionMode]::Compress)
    try{$source.CopyTo($gzip)}finally{$gzip.Dispose()}
   }
  }finally{$source.Dispose();$out.Dispose()}
  $check=[IO.Compression.GZipStream]::new([IO.File]::OpenRead($part),[IO.Compression.CompressionMode]::Decompress)
  try{$check.CopyTo([IO.Stream]::Null)}finally{$check.Dispose()}
  [IO.File]::Move($part,$dest)
  $count++
 }
}finally{$zip.Dispose()}
Write-Output "Imported $count new log files. Run your player search again."
