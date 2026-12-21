param([string]$OutputPath = (Join-Path $PSScriptRoot 'atlas.ico'))
Add-Type -AssemblyName System.Drawing
$frames = [System.Collections.Generic.List[byte[]]]::new()
foreach ($size in @(16, 24, 32, 48, 64, 128, 256)) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.ScaleTransform($size / 100.0, $size / 100.0)
    $background = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(21, 14, 30))
    $g.FillEllipse($background, 2, 2, 96, 96)
    $background.Dispose()
    $outer = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(174, 132, 255), 3)
    $inner = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(198, 167, 255), 2)
    $hex = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new(50, 7), [System.Drawing.PointF]::new(88, 29),
        [System.Drawing.PointF]::new(88, 71), [System.Drawing.PointF]::new(50, 93),
        [System.Drawing.PointF]::new(12, 71), [System.Drawing.PointF]::new(12, 29))
    $g.DrawPolygon($outer, $hex)
    $g.DrawEllipse($inner, 19, 19, 62, 62)
    $diamond = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new(50, 25), [System.Drawing.PointF]::new(67, 50),
        [System.Drawing.PointF]::new(50, 75), [System.Drawing.PointF]::new(33, 50))
    $fill = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(105, 59, 173))
    $g.FillPolygon($fill, $diamond)
    $g.DrawPolygon($inner, $diamond)
    $g.DrawLine($inner, 50, 25, 50, 75)
    $fill.Dispose(); $outer.Dispose(); $inner.Dispose(); $g.Dispose()
    $stream = [System.IO.MemoryStream]::new()
    $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $frames.Add($stream.ToArray())
    $stream.Dispose(); $bitmap.Dispose()
}
$file = [System.IO.File]::Create($OutputPath)
$writer = [System.IO.BinaryWriter]::new($file)
try {
    $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$frames.Count)
    $offset = 6 + 16 * $frames.Count
    $sizes = @(16, 24, 32, 48, 64, 128, 256)
    for ($i = 0; $i -lt $frames.Count; $i++) {
        $dimension = if ($sizes[$i] -eq 256) { 0 } else { $sizes[$i] }
        $writer.Write([byte]$dimension); $writer.Write([byte]$dimension)
        $writer.Write([byte]0); $writer.Write([byte]0)
        $writer.Write([uint16]1); $writer.Write([uint16]32)
        $writer.Write([uint32]$frames[$i].Length); $writer.Write([uint32]$offset)
        $offset += $frames[$i].Length
    }
    foreach ($frame in $frames) { $writer.Write($frame) }
} finally { $writer.Dispose(); $file.Dispose() }
