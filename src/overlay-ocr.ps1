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
  // Copies a 32bpp bitmap into a tightly packed BGRA byte buffer (stride = width * 4).
  public static byte[] ToBgra(Bitmap source) {
    int w = source.Width, h = source.Height;
    var data = source.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    try {
      int stride = w * 4;
      byte[] bytes = new byte[stride * h];
      if (data.Stride == stride) {
        Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
      } else {
        byte[] row = new byte[data.Stride];
        for (int y = 0; y < h; y++) {
          Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, data.Stride);
          Buffer.BlockCopy(row, 0, bytes, y * stride, stride);
        }
      }
      return bytes;
    } finally {
      source.UnlockBits(data);
    }
  }
  // Thresholds a BGRA buffer into a new BGRA buffer (same layout as the old GDI Binarize).
  public static byte[] BinarizeBgra(byte[] source, int width, int height, int mode, int threshold) {
    byte[] result = new byte[source.Length];
    for (int y = 0; y < height; y++) {
      int row = y * width * 4;
      for (int x = 0; x < width; x++) {
        int i = row + x * 4;
        int lum = (source[i + 2] * 299 + source[i + 1] * 587 + source[i] * 114) / 1000;
        byte v = (byte)(mode == 0 ? (lum > threshold ? 0 : 255) : (lum < threshold ? 0 : 255));
        result[i] = v; result[i + 1] = v; result[i + 2] = v; result[i + 3] = 255;
      }
    }
    return result;
  }
  // Crops a rectangle out of a tightly packed BGRA buffer (no extra GDI bitmap round-trip).
  public static byte[] CropBgra(byte[] source, int sourceWidth, int x, int y, int width, int height) {
    int sourceStride = sourceWidth * 4;
    int rowBytes = width * 4;
    byte[] crop = new byte[rowBytes * height];
    for (int yy = 0; yy < height; yy++) {
      Buffer.BlockCopy(source, (y + yy) * sourceStride + x * 4, crop, yy * rowBytes, rowBytes);
    }
    return crop;
  }
  // Crops and thresholds in one pass: the crop never leaves C#, which keeps the ROI passes cheap.
  public static byte[] CropBinarizedBgra(byte[] source, int sourceWidth, int x, int y, int width, int height, int mode, int threshold) {
    int sourceStride = sourceWidth * 4;
    int rowBytes = width * 4;
    byte[] result = new byte[rowBytes * height];
    for (int yy = 0; yy < height; yy++) {
      int row = (y + yy) * sourceStride + x * 4;
      int outRow = yy * rowBytes;
      for (int xx = 0; xx < width; xx++) {
        int i = row + xx * 4;
        int o = outRow + xx * 4;
        int lum = (source[i + 2] * 299 + source[i + 1] * 587 + source[i] * 114) / 1000;
        byte v = (byte)(mode == 0 ? (lum > threshold ? 0 : 255) : (lum < threshold ? 0 : 255));
        result[o] = v; result[o + 1] = v; result[o + 2] = v; result[o + 3] = 255;
      }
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
# Secondary recognizer (ru-RU): only for Cyrillic tooltip headers/hints on the plain capture.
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
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
# OCR input is handed to WinRT as an in-memory Bgra8 SoftwareBitmap: no temp BMP files are written
# or read back, which removes ~35-60 ms of disk I/O per pass and keeps the pipeline memory-only.
function New-OcrBitmap {
  param([byte[]]$bytes, [int]$width, [int]$height)
  $buffer = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes)
  return [Windows.Graphics.Imaging.SoftwareBitmap]::CreateCopyFromBuffer($buffer, [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, $width, $height)
}
function Invoke-OcrPass {
  param(
    [Windows.Graphics.Imaging.SoftwareBitmap]$software,
    [string]$id,
    [int]$firstLine,
    [double]$scale,
    $ocrEngine,
    [switch]$cyrillicOnly
  )
  $result = Await ($ocrEngine.RecognizeAsync($software)) ([Windows.Media.Ocr.OcrResult])
  $li = $firstLine
  foreach ($ol in $result.Lines) {
    $words = @()
    $hasCyrillic = $false
    foreach ($word in $ol.Words) {
      $text = [string]$word.Text
      if ($text -match '[\u0400-\u04FF]') { $hasCyrillic = $true }
      $words += $word
    }
    if ($words.Count -eq 0) { continue }
    # The secondary recognizer is only needed for Cyrillic tooltip headers/hints; keep only its lines
    # that contain Cyrillic, but keep ALL words of such a line: dropping non-Cyrillic words cut the
    # digits and units out of the closing timer ("Закроется через 5 ч 24 м" lost "5" and "24").
    if ($cyrillicOnly -and -not $hasCyrillic) { continue }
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
# 2.5x with bilinear scaling keeps bold zone lines / tooltip headers readable while cutting the
# WinRT OCR cost roughly in half compared with the old 3x bicubic frame (WinRT OCR time grows
# steeply with the bitmap area). The host's targeted bin/ru ROI passes compensate for the softer
# plain reading, so accuracy does not depend on the primary pass alone.
$scale = 2.5
$lastBytes = $null
$lastWidth = 0
$lastHeight = 0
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
  $warmBytes = [OcrPrep]::ToBgra($warm)
  $warm.Dispose()
  $wsb = New-OcrBitmap $warmBytes 360 120
  try {
    Invoke-OcrPass $wsb 'warm' 0 1 $primary | Out-Null
    if ($secondary) { Invoke-OcrPass $wsb 'warm' 0 1 $secondary -cyrillicOnly | Out-Null }
  } finally { $wsb.Dispose() }
  $warmBin = [OcrPrep]::BinarizeBgra($warmBytes, 360, 120, 0, 190)
  $wsb = New-OcrBitmap $warmBin 360 120
  try { Invoke-OcrPass $wsb 'warm' 0 1 $primary | Out-Null } finally { $wsb.Dispose() }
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
      if ($null -eq $lastBytes) { $out.WriteLine("R $id ERR no_cache"); $out.Flush(); continue }
      $out.WriteLine("R $id OK $lastRx $lastRy")
      # The rect pass already returned plain en-US words on this cached capture, so the full pass only
      # adds binarized en-US readings for tooltips the plain pass could not resolve.
      # Threshold 210 keeps only the bright bold white zone line (the dark tooltip box, its grey header
      # and the closing timer drop out), so the en-US engine reads bold zone names like
      # "Fynitos-Aiugsum" that the plain 2.5x bilinear pass smears on some crop offsets. The older
      # 190/155 thresholds remain as a fallback when 210 reads nothing at all.
      $before = $li
      $bw = [OcrPrep]::BinarizeBgra($lastBytes, $lastWidth, $lastHeight, 0, 210)
      $sb = New-OcrBitmap $bw $lastWidth $lastHeight
      try { $li = Invoke-OcrPass $sb $id $li $scale $primary } finally { $sb.Dispose() }
      if ($li -eq $before) {
        $bw = [OcrPrep]::BinarizeBgra($lastBytes, $lastWidth, $lastHeight, 0, 190)
        $sb = New-OcrBitmap $bw $lastWidth $lastHeight
        try { $li = Invoke-OcrPass $sb $id $li $scale $primary } finally { $sb.Dispose() }
        $bw = [OcrPrep]::BinarizeBgra($lastBytes, $lastWidth, $lastHeight, 0, 155)
        $sb = New-OcrBitmap $bw $lastWidth $lastHeight
        try { $li = Invoke-OcrPass $sb $id $li $scale $primary } finally { $sb.Dispose() }
      }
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
  if ($parts.Length -eq 7 -and $parts[0] -eq 'bin') {
    $id = $parts[1]
    try {
      $li = [int]$parts[2]; $x = [int]$parts[3]; $y = [int]$parts[4]; $w = [int]$parts[5]; $h = [int]$parts[6]
    } catch { $out.WriteLine("R $id ERR bad_args"); $out.Flush(); continue }
    try {
      $done = $false
      if ($null -ne $lastBytes) {
        $capW = [int][Math]::Round($lastWidth / $scale, [MidpointRounding]::AwayFromZero)
        $capH = [int][Math]::Round($lastHeight / $scale, [MidpointRounding]::AwayFromZero)
        $x0 = [Math]::Max($x, $lastRx)
        $y0 = [Math]::Max($y, $lastRy)
        $x1 = [Math]::Min($x + $w, $lastRx + $capW)
        $y1 = [Math]::Min($y + $h, $lastRy + $capH)
        if (($x1 - $x0) -ge 8 -and ($y1 - $y0) -ge 8) {
          # Targeted bright-zone recovery: crop the cached scaled frame and keep only the bold white
          # zone line (threshold 210 mode 0), then read it with the primary en-US engine. The header
          # and timer stay in the other passes' words; this pass only adds a clean zone reading.
          $px = [int][Math]::Round(($x0 - $lastRx) * $scale, [MidpointRounding]::AwayFromZero)
          $py = [int][Math]::Round(($y0 - $lastRy) * $scale, [MidpointRounding]::AwayFromZero)
          $px1 = [Math]::Min($lastWidth, [int][Math]::Round(($x1 - $lastRx) * $scale, [MidpointRounding]::AwayFromZero))
          $py1 = [Math]::Min($lastHeight, [int][Math]::Round(($y1 - $lastRy) * $scale, [MidpointRounding]::AwayFromZero))
          $pw = $px1 - $px
          $ph = $py1 - $py
          if ($pw -ge 8 -and $ph -ge 8) {
            $bw = [OcrPrep]::CropBinarizedBgra($lastBytes, $lastWidth, $px, $py, $pw, $ph, 0, 210)
            $sb = New-OcrBitmap $bw $pw $ph
            try {
              $out.WriteLine("R $id OK $x0 $y0")
              $null = Invoke-OcrPass $sb $id $li $scale $primary
            } finally { $sb.Dispose() }
            $out.WriteLine("R $id END")
            $out.Flush()
            $done = $true
          }
        }
      }
      if (-not $done) {
        $out.WriteLine("R $id OK 0 0")
        $out.WriteLine("R $id END")
        $out.Flush()
      }
    } catch {
      $msg = ''
      try { $msg = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$_.Exception.Message)) } catch { }
      $out.WriteLine("R $id ERR $msg")
      $out.Flush()
    }
    continue
  }
  if ($parts.Length -eq 7 -and $parts[0] -eq 'ru') {
    $id = $parts[1]
    try {
      $li = [int]$parts[2]; $x = [int]$parts[3]; $y = [int]$parts[4]; $w = [int]$parts[5]; $h = [int]$parts[6]
    } catch { $out.WriteLine("R $id ERR bad_args"); $out.Flush(); continue }
    try {
      $done = $false
      if ($secondary -and $null -ne $lastBytes) {
        $capW = [int][Math]::Round($lastWidth / $scale, [MidpointRounding]::AwayFromZero)
        $capH = [int][Math]::Round($lastHeight / $scale, [MidpointRounding]::AwayFromZero)
        $x0 = [Math]::Max($x, $lastRx)
        $y0 = [Math]::Max($y, $lastRy)
        $x1 = [Math]::Min($x + $w, $lastRx + $capW)
        $y1 = [Math]::Min($y + $h, $lastRy + $capH)
        if (($x1 - $x0) -ge 8 -and ($y1 - $y0) -ge 8) {
          # Crop the already scaled BGRA buffer: same fresh frame as the rect pass, no new screenshot.
          $px = [int][Math]::Round(($x0 - $lastRx) * $scale, [MidpointRounding]::AwayFromZero)
          $py = [int][Math]::Round(($y0 - $lastRy) * $scale, [MidpointRounding]::AwayFromZero)
          $px1 = [Math]::Min($lastWidth, [int][Math]::Round(($x1 - $lastRx) * $scale, [MidpointRounding]::AwayFromZero))
          $py1 = [Math]::Min($lastHeight, [int][Math]::Round(($y1 - $lastRy) * $scale, [MidpointRounding]::AwayFromZero))
          $pw = $px1 - $px
          $ph = $py1 - $py
          if ($pw -ge 8 -and $ph -ge 8) {
            $crop = [OcrPrep]::CropBgra($lastBytes, $lastWidth, $px, $py, $pw, $ph)
            $sb = New-OcrBitmap $crop $pw $ph
            try {
              $out.WriteLine("R $id OK $x0 $y0")
              # Plain (non-binarized) crop: the dim grey tooltip header ("Путь Авалона в",
              # "Запрется через …") is erased by binarization at 190 and must stay readable for ru-RU.
              $null = Invoke-OcrPass $sb $id $li $scale $secondary -cyrillicOnly
            } finally { $sb.Dispose() }
            $out.WriteLine("R $id END")
            $out.Flush()
            $done = $true
          }
        }
      }
      if (-not $done) {
        $out.WriteLine("R $id OK 0 0")
        $out.WriteLine("R $id END")
        $out.Flush()
      }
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
    $lastBytes = $null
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
    $ow = [int][Math]::Round($rw * $scale, [MidpointRounding]::AwayFromZero)
    $oh = [int][Math]::Round($rh * $scale, [MidpointRounding]::AwayFromZero)
    $big = New-Object System.Drawing.Bitmap($ow, $oh, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g2 = [System.Drawing.Graphics]::FromImage($big)
    # Bilinear instead of bicubic: noticeably cheaper for the 2.5x upscale and it keeps the bold
    # white zone strokes crisp enough for WinRT OCR (bicubic softens them more at this size).
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear
    $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g2.DrawImage($bmp, 0, 0, $big.Width, $big.Height)
    $g2.Dispose()
    $bmp.Dispose()
    $bytes = [OcrPrep]::ToBgra($big)
    $lastBytes = $bytes
    $lastWidth = $big.Width
    $lastHeight = $big.Height
    $lastRx = $rx
    $lastRy = $ry
    $big.Dispose()
    $out.WriteLine("R $id OK $rx $ry")
    $li = 0
    $sb = New-OcrBitmap $bytes $lastWidth $lastHeight
    try {
      # The primary (en-US) pass runs on every rect capture. The secondary (ru-RU) pass is requested
      # separately with "ru <id> <firstLine> <x> <y> <w> <h>" on this same cached frame only when the
      # host could not resolve the tooltip from the primary reading, so English tooltips pay for one
      # OCR pass instead of two while Russian tooltips still get their Cyrillic header/timer.
      $li = Invoke-OcrPass $sb $id $li $scale $primary
    } finally { $sb.Dispose() }
    $out.WriteLine("R $id END")
    $out.Flush()
  } catch {
    $msg = ''
    try { $msg = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$_.Exception.Message)) } catch { }
    $out.WriteLine("R $id ERR $msg")
    $out.Flush()
  }
}
$lastBytes = $null
