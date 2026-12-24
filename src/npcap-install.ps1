param(
  [string]$SetupPath = '',
  [string]$DownloadUrl = '',
  [string]$DownloadPath = '',
  [switch]$VerifyOnly,
  [switch]$Uninstall,
  [int]$WaitSeconds = 45
)
$ErrorActionPreference = 'Stop'
function Write-Result {
  param([hashtable]$Data)
  $json = $Data | ConvertTo-Json -Compress -Depth 4
  [Console]::Out.WriteLine('AO-LIANA-NPCAP:' + $json)
}
function Get-NativeErrorCode {
  param($Exception)
  $current = $Exception
  while ($null -ne $current) {
    if ($current -is [System.ComponentModel.Win32Exception]) { return [int]$current.NativeErrorCode }
    $current = $current.InnerException
  }
  return 0
}
function Get-NpcapUninstaller {
  $keys = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NpcapInst',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\NpcapInst'
  )
  foreach ($key in $keys) {
    if (-not (Test-Path -LiteralPath $key)) { continue }
    $props = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
    if ($null -eq $props) { continue }
    $command = [string]$props.QuietUninstallString
    if (-not $command) { $command = [string]$props.UninstallString }
    if (-not $command) { continue }
    $path = $command.Trim()
    if ($path.StartsWith('"')) {
      $end = $path.IndexOf('"', 1)
      if ($end -gt 1) { $path = $path.Substring(1, $end - 1) }
    } else {
      $space = $path.IndexOf(' ')
      if ($space -gt 0) { $path = $path.Substring(0, $space) }
    }
    if ($path -and (Test-Path -LiteralPath $path -PathType Leaf)) { return $path }
  }
  $candidates = @()
  if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles 'Npcap\Uninstall.exe') }
  if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} 'Npcap\Uninstall.exe') }
  if ($env:SystemRoot) { $candidates += (Join-Path $env:SystemRoot 'System32\Npcap\Uninstall.exe') }
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { return $candidate }
  }
  return ''
}
function Test-NpcapInstalled {
  $keys = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NpcapInst',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\NpcapInst'
  )
  foreach ($key in $keys) {
    if (Test-Path -LiteralPath $key) { return $true }
  }
  $dirs = @()
  if ($env:ProgramFiles) { $dirs += (Join-Path $env:ProgramFiles 'Npcap') }
  if (${env:ProgramFiles(x86)}) { $dirs += (Join-Path ${env:ProgramFiles(x86)} 'Npcap') }
  foreach ($dir in $dirs) {
    if ($dir -and (Test-Path -LiteralPath (Join-Path $dir 'wpcap.dll') -PathType Leaf)) { return $true }
  }
  return $false
}
if ($Uninstall) {
  try {
    $uninstaller = Get-NpcapUninstaller
    if (-not $uninstaller) {
      if (-not (Test-NpcapInstalled)) {
        Write-Result @{ ok = $true; status = 'uninstalled'; exitCode = 0; rebootRequired = $false; message = '' }
        exit 0
      }
      Write-Result @{ ok = $false; status = 'uninstaller_missing'; exitCode = 0; message = 'Npcap uninstaller was not found' }
      exit 4
    }
    $process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Verb RunAs -PassThru -Wait
    $code = $process.ExitCode
    $deadline = (Get-Date).AddSeconds([Math]::Max(5, $WaitSeconds))
    while ((Get-Date) -lt $deadline) {
      if (-not (Test-NpcapInstalled)) {
        Write-Result @{ ok = $true; status = 'uninstalled'; exitCode = $code; rebootRequired = ($code -eq 3010); message = '' }
        exit 0
      }
      Start-Sleep -Milliseconds 500
    }
    if (-not (Test-NpcapInstalled)) {
      Write-Result @{ ok = $true; status = 'uninstalled'; exitCode = $code; rebootRequired = ($code -eq 3010); message = '' }
      exit 0
    }
    if ($code -eq 3010) {
      Write-Result @{ ok = $true; status = 'uninstalled'; exitCode = $code; rebootRequired = $true; message = 'Npcap will be removed after restart' }
      exit 0
    }
    Write-Result @{ ok = $false; status = 'not_removed'; exitCode = $code; message = ('Npcap is still installed after uninstall (exit code ' + $code + ')') }
    exit 4
  } catch {
    $exception = $_.Exception
    $native = Get-NativeErrorCode $exception
    $message = [string]$exception.Message
    if ($native -eq 1223 -or $message -match 'canceled by the user|cancelled by the user') {
      Write-Result @{ ok = $false; status = 'cancelled'; exitCode = $native; message = $message }
      exit 2
    }
    Write-Result @{ ok = $false; status = 'uninstall_failed'; exitCode = $native; message = $message }
    exit 1
  }
}
if ($DownloadUrl -and $DownloadPath) {
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $request = [Net.HttpWebRequest]::Create($DownloadUrl)
    $request.Method = 'GET'
    $request.UserAgent = 'AO-Liana'
    $request.Timeout = 20000
    $request.ReadWriteTimeout = 45000
    $request.AllowAutoRedirect = $true
    try {
      $proxy = [Net.WebRequest]::GetSystemWebProxy()
      if ($null -ne $proxy) {
        $proxy.Credentials = [Net.CredentialCache]::DefaultCredentials
        $request.Proxy = $proxy
      }
    } catch { }
    $response = $request.GetResponse()
    $part = $DownloadPath + '.part'
    try {
      $dir = Split-Path -Parent $DownloadPath
      if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
      if (Test-Path -LiteralPath $part) { Remove-Item -LiteralPath $part -Force }
      $inStream = $response.GetResponseStream()
      $outStream = [IO.File]::Open($part, [IO.FileMode]::Create, [IO.FileAccess]::Write)
      try { $inStream.CopyTo($outStream) } finally { $outStream.Close(); $inStream.Close() }
    } finally { $response.Close() }
    $size = (Get-Item -LiteralPath $part).Length
    if ($size -lt 100000) {
      Remove-Item -LiteralPath $part -Force -ErrorAction SilentlyContinue
      Write-Result @{ ok = $false; status = 'download_failed'; exitCode = 1; message = 'Installer download is too small' }
      exit 5
    }
    if (Test-Path -LiteralPath $DownloadPath) { Remove-Item -LiteralPath $DownloadPath -Force }
    Move-Item -LiteralPath $part -Destination $DownloadPath
    Write-Result @{ ok = $true; status = 'downloaded'; exitCode = 0; size = $size; message = '' }
    exit 0
  } catch {
    $exception = $_.Exception
    $message = [string]$exception.Message
    if ($null -ne $exception.InnerException) { $message = $message + ' ' + [string]$exception.InnerException.Message }
    Write-Result @{ ok = $false; status = 'download_failed'; exitCode = 1; message = $message }
    exit 5
  }
}
try {
  if (-not $SetupPath -or -not (Test-Path -LiteralPath $SetupPath -PathType Leaf)) {
    Write-Result @{ ok = $false; status = 'verify_failed'; exitCode = 0; message = 'Installer file is missing' }
    exit 3
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $SetupPath
  $subject = ''
  if ($null -ne $signature.SignerCertificate) { $subject = [string]$signature.SignerCertificate.Subject }
  if ($signature.Status -ne 'Valid' -or $subject -notmatch 'Nmap Software LLC') {
    Write-Result @{ ok = $false; status = 'verify_failed'; exitCode = 0; message = ('Signature: ' + [string]$signature.Status + '; ' + $subject) }
    exit 3
  }
  if ($VerifyOnly) {
    Write-Result @{ ok = $true; status = 'verified'; exitCode = 0; message = '' }
    exit 0
  }
  $process = Start-Process -FilePath $SetupPath -ArgumentList '/winpcap_mode=enforced /admin_only=disabled /loopback_support=disabled /dot11_support=disabled /force' -Verb RunAs -PassThru -Wait
  $code = $process.ExitCode
  if ($code -eq 0 -or $code -eq 3010) {
    $reboot = ($code -eq 3010)
    Write-Result @{ ok = $true; status = 'installed'; exitCode = $code; rebootRequired = $reboot; message = '' }
    exit 0
  }
  if ($code -eq 1) {
    Write-Result @{ ok = $false; status = 'cancelled'; exitCode = $code; message = 'Installer was cancelled by the user' }
    exit 2
  }
  if ($code -eq 1618) {
    Write-Result @{ ok = $false; status = 'install_failed'; exitCode = $code; message = 'Another installation is already running' }
    exit 4
  }
  if ($code -eq 1633) {
    Write-Result @{ ok = $false; status = 'install_failed'; exitCode = $code; message = 'Npcap does not support this Windows version' }
    exit 4
  }
  if ($code -eq 350) {
    Write-Result @{ ok = $false; status = 'install_failed'; exitCode = $code; message = 'Npcap installation requires a reboot; restart Windows and install again' }
    exit 4
  }
  Write-Result @{ ok = $false; status = 'install_failed'; exitCode = $code; message = ('Installer exited with code ' + $code) }
  exit 4
} catch {
  $exception = $_.Exception
  $native = Get-NativeErrorCode $exception
  $message = [string]$exception.Message
  if ($native -eq 1223 -or $message -match 'canceled by the user|cancelled by the user') {
    Write-Result @{ ok = $false; status = 'cancelled'; exitCode = $native; message = $message }
    exit 2
  }
  Write-Result @{ ok = $false; status = 'install_failed'; exitCode = $native; message = $message }
  exit 1
}
