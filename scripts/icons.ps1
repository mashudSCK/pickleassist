Add-Type -AssemblyName System.Drawing

function Fill-RoundedRectangle($graphics, $brush, $x, $y, $width, $height, $radius) {
    $diameter = 2 * $radius
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc(($x + $width - $diameter), $y, $diameter, $diameter, 270, 90)
    $path.AddArc(($x + $width - $diameter), ($y + $height - $diameter), $diameter, $diameter, 0, 90)
    $path.AddArc($x, ($y + $height - $diameter), $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    $graphics.FillPath($brush, $path)
    $path.Dispose()
}

$path = Join-Path (Split-Path $PSScriptRoot) 'assets/icons'
$variants = @{ 'icon-192.png' = 192; 'icon-512.png' = 512; 'maskable-512.png' = 512 }
$green = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#b9ed69'))
$dark = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#18211b'))
foreach ($variant in $variants.GetEnumerator()) {
    $size = $variant.Value
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = 'AntiAlias'
    $graphics.Clear($dark.Color)
    $scale = $size / 100
    $graphics.ScaleTransform($scale, $scale)
    if ($variant.Key -like 'maskable*') {
        $graphics.TranslateTransform(10, 10)
        $graphics.ScaleTransform(0.8, 0.8)
    }
    $transform = $graphics.Save()
    $graphics.TranslateTransform(46, 50)
    $graphics.RotateTransform(35)
    $graphics.TranslateTransform(-46, -50)
    Fill-RoundedRectangle $graphics $green 41 55 10 25 4
    Fill-RoundedRectangle $graphics $green 30 22 32 39 11
    Fill-RoundedRectangle $graphics $dark 37 44 18 2 1
    $graphics.Restore($transform)
    $graphics.FillEllipse($green, 59, 53, 22, 22)
    foreach ($point in @(@(67, 61), @(73, 63), @(69, 68))) {
        $graphics.FillEllipse($dark, ($point[0] - 1.4), ($point[1] - 1.4), 2.8, 2.8)
    }
    $bitmap.Save((Join-Path $path $variant.Key), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
}
$green.Dispose()
$dark.Dispose()
