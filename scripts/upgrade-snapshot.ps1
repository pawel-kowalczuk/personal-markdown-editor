# Captures the state relevant for an in-place upgrade check (installation, user data,
# Windows registration) as JSON. Usage: upgrade-snapshot.ps1 -Out <file.json>
param([string]$Out)
$ErrorActionPreference = 'SilentlyContinue'
$name = 'Markdown editor by Paweł Kowalczuk'
$inst = Join-Path $env:LOCALAPPDATA $name
$data = Join-Path $env:LOCALAPPDATA 'pl.pawelkowalczuk.markdowneditor'
$cfg = Join-Path $env:APPDATA 'pl.pawelkowalczuk.markdowneditor'
function Hashes($dir, $exclude) {
  if (-not (Test-Path $dir)) { return @{} }
  $h = [ordered]@{}
  Get-ChildItem $dir -Recurse -File | Where-Object { -not ($exclude -and $_.FullName -like "*\$exclude\*") } | Sort-Object FullName | ForEach-Object {
    $h[$_.FullName.Substring($dir.Length + 1)] = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
  }
  return $h
}
$uninst = Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { "$($_.DisplayName)" -eq $name }
$state = [ordered]@{
  exeVersion = (Get-Item "$inst\markdown-editor.exe").VersionInfo.ProductVersion
  uninstallEntries = @($uninst).Count
  uninstallVersion = "$($uninst.DisplayVersion)"
  startMenu = Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\$name.lnk"
  desktop = Test-Path "$env:USERPROFILE\Desktop\$name.lnk"
  userData = Hashes $data 'EBWebView'
  windowState = Hashes $cfg $null
  mdDefault = (Get-ItemProperty 'HKCU:\Software\Classes\.md').'(default)'
  mdUserChoice = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.md\UserChoice').ProgId
  markdownUserChoice = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.markdown\UserChoice').ProgId
  mdOpenWith = ((Get-Item 'HKCU:\Software\Classes\.md\OpenWithProgids').Property | Sort-Object) -join ','
  markdownOpenWith = ((Get-Item 'HKCU:\Software\Classes\.markdown\OpenWithProgids').Property | Sort-Object) -join ','
  progIdCommand = (Get-ItemProperty 'HKCU:\Software\Classes\pl.pawelkowalczuk.markdowneditor.md\shell\open\command').'(default)'
  appFriendlyName = (Get-ItemProperty 'HKCU:\Software\Classes\Applications\markdown-editor.exe').FriendlyAppName
  appSupportedTypes = ((Get-Item 'HKCU:\Software\Classes\Applications\markdown-editor.exe\SupportedTypes').Property | Sort-Object) -join ','
}
$json = $state | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText($Out, $json, (New-Object Text.UTF8Encoding $false))
$json
