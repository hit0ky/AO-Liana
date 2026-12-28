$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class OcrNative {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class OcrPrep {
  public static Bitmap Binarize(Bitmap source, int mode, int threshold) {
    int w = source.Width, h = source.Height;
    var result = new Bitmap(w, h, PixelFormat.Format24bppRgb);
    var rect = new Rectangle(0, 0, w, h);
    var src = source.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var dst = result.LockBits(rect, ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
    try {
      byte[] srcRow = new byte[src.Stride];
      byte[] dstRow = new byte[dst.Stride];
      for (int y = 0; y < h; y++) {
        Marshal.Copy(IntPtr.Add(src.Scan0, y * src.Stride), srcRow, 0, src.Stride);
        for (int x = 0; x < w; x++) {
          int i = x * 4;
          int lum = (srcRow[i + 2] * 299 + srcRow[i + 1] * 587 + srcRow[i] * 114) / 1000;
          int v = mode == 0 ? (lum > threshold ? 0 : 255) : (lum < threshold ? 0 : 255);
          int j = x * 3;
          dstRow[j] = (byte)v; dstRow[j + 1] = (byte)v; dstRow[j + 2] = (byte)v;
        }
        Marshal.Copy(dstRow, 0, IntPtr.Add(dst.Scan0, y * dst.Stride), dst.Stride);
      }
    } finally {
      source.UnlockBits(src);
      result.UnlockBits(dst);
    }
    return result;
  }
}
'@
[OcrNative]::SetProcessDPIAware() | Out-Null
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($op, [Type]$type) {
  $task = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  $task.Result
}
# Primary recognizer: en-US reads Latin zone names cleanly. Earlier versions picked CurrentUICulture
# first (ru-RU on Russian Windows), which turned "Southgrove Escarp" into "Swthgrwe Escorp".
$primary = $null
try { $primary = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language('en-US'))) } catch { }
if (-not $primary) { try { $primary = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() } catch { } }
if (-not $primary) {
  try {
    $ui = [System.Globalization.CultureInfo]::CurrentUICulture.Name
    if ($ui) { $primary = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language($ui))) }
  } catch { }
}
if (-not $primary) {
  try {
    $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
    if ($langs.Count -gt 0) { $primary = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langs[0]) }
  } catch { }
}
$primaryTag = ''
if ($primary) { try { $primaryTag = [string]$primary.RecognizerLanguage.LanguageTag } catch { } }
# Secondary recognizer (ru-RU): only for Cyrillic tooltip headers/hints in the full pass.
$secondary = $null
$secondaryTag = ''
try {
  $ru = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language('ru-RU')))
  if ($ru) {
    $ruTag = ''
    try { $ruTag = [string]$ru.RecognizerLanguage.LanguageTag } catch { }
    if ($ruTag -and ($ruTag -ne $primaryTag)) { $secondary = $ru; $secondaryTag = $ruTag }
  }
} catch { }
$out = [Console]::Out
if (-not $primary) { $out.WriteLine('FATAL no_ocr_engine'); $out.Flush(); exit 1 }
$out.WriteLine('ENGINE primary=' + $primaryTag + ' secondary=' + $secondaryTag)
$tmpDir = [System.IO.Path]::GetTempPath()
$tmpPlain = Join-Path $tmpDir ('ao-liana-ocr-' + $PID + '.bmp')
$tmpBin = Join-Path $tmpDir ('ao-liana-ocr-' + $PID + '-b.bmp')
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
function Invoke-OcrPass {
  param(
    [System.Drawing.Bitmap]$bitmap,
    [string]$path,
    [string]$id,
    [int]$firstLine,
    [int]$scale,
    $ocrEngine,
    [switch]$cyrillicOnly
  )
  $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $software = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($ocrEngine.RecognizeAsync($software)) ([Windows.Media.Ocr.OcrResult])
  } finally {
    $stream.Dispose()
  }
  $li = $firstLine
  foreach ($ol in $result.Lines) {
    $words = @()
    foreach ($word in $ol.Words) {
      $text = [string]$word.Text
      # The secondary recognizer is only needed for Cyrillic tooltip headers/hints; drop its Latin
      # readings so they never duplicate or corrupt the en-US zone name.
      if ($cyrillicOnly -and -not ($text -match '[\u0400-\u04FF]')) { continue }
      $words += $word
    }
    if ($words.Count -eq 0) { continue }
    foreach ($word in $words) {
      $text = [string]$word.Text
      $r = $word.BoundingRect
      $wx = [int]([double]$r.X / [double]$scale)
      $wy = [int]([double]$r.Y / [double]$scale)
      $ww = [Math]::Max(1, [int]([double]$r.Width / [double]$scale))
      $wh = [Math]::Max(1, [int]([double]$r.Height / [double]$scale))
      $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text))
      $out.WriteLine(("W $id $li " + $wx + ' ' + $wy + ' ' + $ww + ' ' + $wh + ' ' + $b64))
    }
    $li++
  }
  return $li
}
$scale = 3
$lastBig = $null
$lastRx = 0
$lastRy = 0
try {
  $warm = New-Object System.Drawing.Bitmap(360, 120, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $wg = [System.Drawing.Graphics]::FromImage($warm)
  $wg.Clear([System.Drawing.Color]::White)
  $wfont = New-Object System.Drawing.Font('Arial', 18)
  $wg.DrawString('Avalon Portal Travel 12:34', $wfont, [System.Drawing.Brushes]::Black, 12, 30)
  $wfont.Dispose()
  $wg.Dispose()
  Invoke-OcrPass $warm $tmpPlain 'warm' 0 1 $primary | Out-Null
  $warmBin = [OcrPrep]::Binarize($warm, 0, 190)
  try {
    Invoke-OcrPass $warmBin $tmpBin 'warm' 0 1 $primary | Out-Null
    if ($secondary) { Invoke-OcrPass $warmBin $tmpBin 'warm' 0 1 $secondary | Out-Null }
  } finally { $warmBin.Dispose() }
  $warm.Dispose()
} catch { }
$out.WriteLine('READY')
$out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq 'quit') { break }
  $parts = $line.Split(' ')
  if ($parts.Length -eq 3 -and $parts[0] -eq 'full') {
    $id = $parts[1]
    try { $li = [int]$parts[2] } catch { $out.WriteLine("R $id ERR bad_args"); $out.Flush(); continue }
    try {
      if ($null -eq $lastBig) { $out.WriteLine("R $id ERR no_cache"); $out.Flush(); continue }
      $out.WriteLine("R $id OK $lastRx $lastRy")
      $bw = [OcrPrep]::Binarize($lastBig, 0, 190)
      try {
        $li = Invoke-OcrPass $bw $tmpBin $id $li $scale $primary
        if ($secondary) { $li = Invoke-OcrPass $bw $tmpBin $id $li $scale $secondary -cyrillicOnly }
      } finally { $bw.Dispose() }
      $bw = [OcrPrep]::Binarize($lastBig, 0, 155)
      try { $li = Invoke-OcrPass $bw $tmpBin $id $li $scale $primary } finally { $bw.Dispose() }
      $out.WriteLine("R $id END")
      $out.Flush()
    } catch {
      $msg = ''
      try { $msg = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$_.Exception.Message)) } catch { }
      $out.WriteLine("R $id ERR $msg")
      $out.Flush()
    }
    continue
  }
  if ($parts.Length -ne 6 -or $parts[0] -ne 'rect') { continue }
  $id = $parts[1]
  try {
    $x = [int]$parts[2]; $y = [int]$parts[3]; $w = [int]$parts[4]; $h = [int]$parts[5]
  } catch { $out.WriteLine("R $id ERR bad_args"); $out.Flush(); continue }
  try {
    if ($null -ne $lastBig) { try { $lastBig.Dispose() } catch { }; $lastBig = $null }
    $rx = [Math]::Max($bounds.Left, [Math]::Min($bounds.Right - 1, $x))
    $ry = [Math]::Max($bounds.Top, [Math]::Min($bounds.Bottom - 1, $y))
    $rw = [Math]::Min($w, $bounds.Right - $rx)
    $rh = [Math]::Min($h, $bounds.Bottom - $ry)
    if ($rw -lt 8 -or $rh -lt 8) {
      $out.WriteLine("R $id OK $rx $ry")
      $out.WriteLine("R $id END")
      $out.Flush()
      continue
    }
    $bmp = New-Object System.Drawing.Bitmap($rw, $rh, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($rx, $ry, 0, 0, (New-Object System.Drawing.Size($rw, $rh)))
    $g.Dispose()
    $big = New-Object System.Drawing.Bitmap(($rw * $scale), ($rh * $scale), [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g2 = [System.Drawing.Graphics]::FromImage($big)
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g2.DrawImage($bmp, 0, 0, $big.Width, $big.Height)
    $g2.Dispose()
    $bmp.Dispose()
    $lastBig = $big
    $lastRx = $rx
    $lastRy = $ry
    $out.WriteLine("R $id OK $rx $ry")
    $li = 0
    $li = Invoke-OcrPass $big $tmpPlain $id $li $scale $primary
    $out.WriteLine("R $id END")
    $out.Flush()
  } catch {
    $msg = ''
    try { $msg = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$_.Exception.Message)) } catch { }
    $out.WriteLine("R $id ERR $msg")
    $out.Flush()
  }
}
if ($null -ne $lastBig) { try { $lastBig.Dispose() } catch { } }
try { Remove-Item -LiteralPath $tmpPlain -ErrorAction SilentlyContinue } catch { }
try { Remove-Item -LiteralPath $tmpBin -ErrorAction SilentlyContinue } catch { }
