param(
  [Parameter(Mandatory = $true)][int]$WaitPid,
  [Parameter(Mandatory = $true)][string]$Target,
  [string]$ExeName = 'AO Liana.exe',
  [string]$RunValueName = 'AOLiana',
  [string]$DataPath = '',
  [string]$LegacyDataPath = '',
  [string]$LogPath = '',
  [string]$ErrorPath = ''
)

$ErrorActionPreference = 'Stop'

function Write-UninstallLog([string]$message) {
  if (-not $LogPath) { return }
  try {
    Add-Content -LiteralPath $LogPath -Value ((Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $message) -Encoding UTF8
  } catch { }
}

function Get-NormalizedPath([string]$value) {
  try { return [System.IO.Path]::GetFullPath($value).TrimEnd('\') } catch { return '' }
}

function Stop-TargetProcesses([string]$target, [int]$rounds) {
  $prefix = $target.TrimEnd('\') + '\'
  for ($round = 0; $round -lt $rounds; $round++) {
    $found = @()
    foreach ($proc in (Get-Process -ErrorAction SilentlyContinue)) {
      try {
        $path = $proc.Path
        if ($path -and $path.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
          $found += $proc
        }
      } catch { }
    }
    if ($found.Count -eq 0) { return }
    foreach ($proc in $found) {
      try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    Start-Sleep -Milliseconds 300
  }
}

function Stop-ProfileProcesses([string]$profile) {
  if (-not $profile) { return }
  try {
    $needle = $profile.ToLowerInvariant()
    $procs = @(Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" -ErrorAction SilentlyContinue)
    foreach ($proc in $procs) {
      $cmd = [string]$proc.CommandLine
      if ($cmd -and $cmd.ToLowerInvariant().Contains($needle)) {
        try { Stop-Process -Id ([int]$proc.ProcessId) -Force -ErrorAction SilentlyContinue } catch { }
      }
    }
  } catch { }
}

function Assert-SafeTarget([string]$target) {
  if (-not $target) { throw 'Application folder is not specified.' }
  if (-not (Test-Path -LiteralPath $target -PathType Container)) { throw 'Application folder was not found.' }
  $full = Get-NormalizedPath $target
  if (-not $full) { throw 'Invalid application folder path.' }
  $parent = Split-Path -Parent $full
  if (-not $parent) { throw 'Refusing to remove a drive root.' }
  $forbidden = @($env:SystemRoot, $env:USERPROFILE, $env:LOCALAPPDATA, $env:ProgramFiles, $env:ProgramData, (Split-Path -Parent $env:USERPROFILE)) | Where-Object { $_ }
  foreach ($item in $forbidden) {
    $norm = Get-NormalizedPath ([string]$item)
    if ($norm -and ($full -ieq $norm)) { throw 'Refusing to remove a protected system folder.' }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $full $ExeName) -PathType Leaf)) { throw 'Application executable was not found.' }
  if (-not (Test-Path -LiteralPath (Join-Path $full 'app\server.js') -PathType Leaf)) { throw 'Application files were not found.' }
  return $full
}

function Resolve-ManagedDataPath([string]$value, [string]$defaultLeaf) {
  if (-not $value) {
    if (-not $env:LOCALAPPDATA) { throw 'Local application data folder was not found.' }
    $value = Join-Path $env:LOCALAPPDATA $defaultLeaf
  }
  $full = Get-NormalizedPath $value
  if (-not $full) { throw 'Invalid data folder path.' }
  if ([System.IO.Path]::GetFileName($full) -ine $defaultLeaf) { throw 'Refusing to remove unexpected data folder.' }
  $parent = Split-Path -Parent $full
  if (-not $parent) { throw 'Refusing to remove a drive root.' }
  $forbidden = @($env:SystemRoot, $env:USERPROFILE, $env:LOCALAPPDATA, $env:ProgramFiles, $env:ProgramData, (Split-Path -Parent $env:USERPROFILE)) | Where-Object { $_ }
  foreach ($item in $forbidden) {
    $norm = Get-NormalizedPath ([string]$item)
    if ($norm -and ($full -ieq $norm)) { throw 'Refusing to remove a protected system folder.' }
  }
  return $full
}

function Remove-AutoStart([string]$name) {
  if (-not $name) { return }
  try {
    $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    if (Test-Path -Path $runKey) {
      $current = Get-ItemProperty -Path $runKey -Name $name -ErrorAction SilentlyContinue
      if ($null -ne $current) {
        Remove-ItemProperty -Path $runKey -Name $name -ErrorAction SilentlyContinue
        Write-UninstallLog ('removed autostart value ' + $name)
      }
    }
  } catch {
    Write-UninstallLog ('autostart cleanup failed: ' + $_.Exception.Message)
  }
}

function Remove-DesktopShortcut([string]$targetExe) {
  try {
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    if (-not $desktop) { return }
    $lnk = Join-Path $desktop 'AO Liana.lnk'
    if (-not (Test-Path -LiteralPath $lnk -PathType Leaf)) { return }
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($lnk)
    if ($shortcut.TargetPath -and ($shortcut.TargetPath -ieq $targetExe)) {
      Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue
      Write-UninstallLog 'removed desktop shortcut'
    }
  } catch { }
}

function Remove-FolderWithRetries([string]$path, [int]$rounds, [string]$target, [string]$profile) {
  for ($attempt = 1; $attempt -le $rounds; $attempt++) {
    if (-not (Test-Path -LiteralPath $path)) { return $true }
    try {
      Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction Stop
    } catch {
      Write-UninstallLog ('remove attempt ' + $attempt + ' failed for ' + $path + ': ' + $_.Exception.Message)
    }
    if (-not (Test-Path -LiteralPath $path)) { return $true }
    Stop-TargetProcesses -target $target -rounds 4
    Stop-ProfileProcesses $profile
    Start-Sleep -Milliseconds 500
  }
  return (-not (Test-Path -LiteralPath $path))
}

try {
  Write-UninstallLog ("starting uninstall of '" + $Target + "'")

  $target = Assert-SafeTarget $Target
  $exe = Join-Path $target $ExeName
  $dataDir = Resolve-ManagedDataPath $DataPath 'AvalonAtlas'
  $legacyDir = Resolve-ManagedDataPath $LegacyDataPath '.avalon-atlas'
  foreach ($managed in @($dataDir, $legacyDir)) {
    $prefix = $managed + '\'
    if ($target -ieq $managed -or $target.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw 'Refusing to remove the user data folder.'
    }
    if ($managed.StartsWith($target + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
      throw 'Refusing to remove a folder that contains user data.'
    }
  }

  $deadline = (Get-Date).AddSeconds(60)
  while ((Get-Date) -lt $deadline) {
    $alive = $false
    try { $alive = [bool](Get-Process -Id $WaitPid -ErrorAction SilentlyContinue) } catch { $alive = $false }
    if (-not $alive) { break }
    Start-Sleep -Milliseconds 200
  }

  Stop-TargetProcesses -target $target -rounds 20
  Stop-ProfileProcesses (Join-Path $dataDir 'WebView2')
  Start-Sleep -Milliseconds 500

  Remove-AutoStart $RunValueName
  Remove-DesktopShortcut $exe

  if (-not (Remove-FolderWithRetries -path $dataDir -rounds 20 -target $target -profile (Join-Path $dataDir 'WebView2'))) {
    throw 'Could not remove the application data folder. Close AO Liana and try again.'
  }
  if (-not (Remove-FolderWithRetries -path $legacyDir -rounds 8 -target $target -profile '')) {
    throw 'Could not remove the legacy data folder. Close AO Liana and try again.'
  }
  if (-not (Remove-FolderWithRetries -path $target -rounds 16 -target $target -profile (Join-Path $dataDir 'WebView2'))) {
    throw 'Could not remove the application folder. Some files may still be in use.'
  }

  if ($ErrorPath) {
    try {
      if (Test-Path -LiteralPath $ErrorPath) { Remove-Item -LiteralPath $ErrorPath -Force -ErrorAction SilentlyContinue }
    } catch { }
  }
  Write-UninstallLog 'uninstall completed'
  try {
    $scriptDir = Split-Path -Parent $PSCommandPath
    if ($scriptDir -and ((Split-Path -Leaf $scriptDir) -like 'ao-liana-uninstall-*')) {
      Remove-Item -LiteralPath $scriptDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  } catch { }
  exit 0
}
catch {
  $message = $_.Exception.Message
  Write-UninstallLog ('uninstall failed: ' + $message)
  if ($ErrorPath) {
    try { Set-Content -LiteralPath $ErrorPath -Value $message -Encoding UTF8 } catch { }
  }
  try {
    $launchExe = Join-Path $Target $ExeName
    if (Test-Path -LiteralPath $launchExe) { Start-Process -FilePath $launchExe -WorkingDirectory $Target }
  } catch { }
  exit 1
}
