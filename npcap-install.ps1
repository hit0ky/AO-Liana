param(
  [Parameter(Mandatory = $true)][string]$SetupPath,
  [switch]$VerifyOnly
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
try {
  if (-not (Test-Path -LiteralPath $SetupPath -PathType Leaf)) {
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
  $process = Start-Process -FilePath $SetupPath -ArgumentList '/winpcap_mode=enforced' -Verb RunAs -PassThru -Wait
  $code = $process.ExitCode
  if ($code -eq 0) {
    Write-Result @{ ok = $true; status = 'installed'; exitCode = 0; message = '' }
    exit 0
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
