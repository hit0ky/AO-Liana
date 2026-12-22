param(
  [Parameter(Mandatory = $true)][int]$WaitPid,
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Target,
  [string]$ExeName = 'AO Liana.exe',
  [string]$LogPath = '',
  [string]$ErrorPath = ''
)

$ErrorActionPreference = 'Stop'

function Write-UpdateLog([string]$message) {
  if (-not $LogPath) { return }
  try {
    Add-Content -LiteralPath $LogPath -Value ((Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $message) -Encoding UTF8
  } catch { }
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

try {
  Write-UpdateLog ("starting update from '" + $Source + "' to '" + $Target + "'")

  $deadline = (Get-Date).AddSeconds(60)
  while ((Get-Date) -lt $deadline) {
    $alive = $false
    try { $alive = [bool](Get-Process -Id $WaitPid -ErrorAction SilentlyContinue) } catch { $alive = $false }
    if (-not $alive) { break }
    Start-Sleep -Milliseconds 200
  }

  Stop-TargetProcesses -target $Target -rounds 20
  Start-Sleep -Milliseconds 400

  $stagedExe = Join-Path $Source $ExeName
  if (-not (Test-Path -LiteralPath $stagedExe)) { throw 'Staged application was not found.' }
  if (-not (Test-Path -LiteralPath $Target)) { New-Item -ItemType Directory -Force -Path $Target | Out-Null }

  $robocopy = Join-Path $env:SystemRoot 'System32\robocopy.exe'
  if (-not (Test-Path -LiteralPath $robocopy)) { $robocopy = 'robocopy.exe' }
  $copied = $false
  for ($attempt = 1; $attempt -le 6; $attempt++) {
    $output = & $robocopy $Source $Target /E /R:6 /W:400 /NP /NFL /NDL /NJH /NJS /NC /NS 2>&1
    $code = $LASTEXITCODE
    if ($code -lt 8) { $copied = $true; break }
    Write-UpdateLog ("robocopy attempt " + $attempt + " failed with code " + $code)
    Stop-TargetProcesses -target $Target -rounds 4
    Start-Sleep -Milliseconds 600
  }
  if (-not $copied) { throw 'Could not replace application files.' }

  $exe = Join-Path $Target $ExeName
  if (-not (Test-Path -LiteralPath $exe)) { throw 'Updated executable was not found in the target folder.' }
  if ($ErrorPath) {
    try { if (Test-Path -LiteralPath $ErrorPath) { Remove-Item -LiteralPath $ErrorPath -Force -ErrorAction SilentlyContinue } } catch { }
  }

  Start-Process -FilePath $exe -WorkingDirectory $Target
  Write-UpdateLog 'update installed; application restarted'

  try {
    $cleanup = Split-Path -Parent $Source
    if ($cleanup -and ((Split-Path -Leaf $cleanup) -ieq 'extract')) {
      $grand = Split-Path -Parent $cleanup
      if ($grand -and ($grand -like '*\updates\*')) { $cleanup = $grand }
    }
    if ($cleanup -and (Test-Path -LiteralPath $cleanup) -and ($cleanup -like '*\updates\*')) {
      Remove-Item -LiteralPath $cleanup -Recurse -Force -ErrorAction SilentlyContinue
    }
  } catch { }
  exit 0
}
catch {
  $message = $_.Exception.Message
  Write-UpdateLog ("update failed: " + $message)
  if ($ErrorPath) {
    try { Set-Content -LiteralPath $ErrorPath -Value $message -Encoding UTF8 } catch { }
  }
  try {
    $exe = Join-Path $Target $ExeName
    if (Test-Path -LiteralPath $exe) { Start-Process -FilePath $exe -WorkingDirectory $Target }
  } catch { }
  exit 1
}
