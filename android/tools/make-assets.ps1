# Generates all launcher icons + Play Store listing graphics for Emberhold.
# Usage: powershell -File tools\make-assets.ps1   (run from android\ directory)
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot          # android\
$resDir = Join-Path $root 'app\src\main\res'
$storeDir = Join-Path (Split-Path -Parent $root) 'play-store'
New-Item -ItemType Directory -Force $storeDir | Out-Null

function Draw-Flame($g, [float]$cx, [float]$baseY, [float]$h, [float]$w, [float]$tension, [System.Drawing.Color]$color) {
    # Unit flame outline (origin bottom-center, tip at y=-1). Cardinal spline -> organic flame.
    $unit = @(
        @( 0.00,  0.00), @(-0.44, -0.18), @(-0.50, -0.45), @(-0.24, -0.62),
        @(-0.34, -0.85), @( 0.02, -1.00), @( 0.30, -0.78), @( 0.24, -0.58),
        @( 0.50, -0.40), @( 0.42, -0.15)
    )
    $pts = foreach ($p in $unit) {
        New-Object System.Drawing.PointF(($cx + $p[0] * $w), ($baseY + $p[1] * $h))
    }
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddClosedCurve($pts, $tension)
    $brush = New-Object System.Drawing.SolidBrush($color)
    $g.FillPath($brush, $path)
    $brush.Dispose(); $path.Dispose()
}

function Draw-Snow($g, [int]$size, [int]$count, [int]$seed) {
    $rand = New-Object System.Random($seed)
    for ($i = 0; $i -lt $count; $i++) {
        $x = $rand.Next(0, $size); $y = $rand.Next(0, $size)
        $d = 1 + $rand.NextDouble() * ($size / 90.0)
        $a = 40 + $rand.Next(120)
        $b = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($a, 220, 238, 255))
        $g.FillEllipse($b, [float]$x, [float]$y, [float]$d, [float]$d)
        $b.Dispose()
    }
}

function New-FlameBitmap([int]$size, [bool]$withBg) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)
    $s = $size / 512.0

    if ($withBg) {
        $rect = New-Object System.Drawing.Rectangle(0, 0, ($size - 1), ($size - 1))
        $bgPath = New-Object System.Drawing.Drawing2D.GraphicsPath
        $r = 96.0 * $s; $d = $r * 2
        $bgPath.AddArc(0, 0, $d, $d, 180, 90)
        $bgPath.AddArc(($size - 1 - $d), 0, $d, $d, 270, 90)
        $bgPath.AddArc(($size - 1 - $d), ($size - 1 - $d), $d, $d, 0, 90)
        $bgPath.AddArc(0, ($size - 1 - $d), $d, $d, 90, 90)
        $bgPath.CloseFigure()
        $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
            $rect,
            [System.Drawing.Color]::FromArgb(29, 52, 84),
            [System.Drawing.Color]::FromArgb(11, 22, 38),
            [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
        $g.FillPath($brush, $bgPath)
        $g.SetClip($bgPath)
        Draw-Snow $g $size 42 7
        $g.ResetClip()
        $brush.Dispose(); $bgPath.Dispose()
    }

    # warm glow behind flame
    $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $glowPath.AddEllipse((116 * $s), (150 * $s), (280 * $s), (300 * $s))
    $pg = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
    $pg.CenterColor = [System.Drawing.Color]::FromArgb(110, 255, 154, 60)
    $pg.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 154, 60))
    $g.FillPath($pg, $glowPath)
    $pg.Dispose(); $glowPath.Dispose()

    $cx = 256 * $s; $baseY = 424 * $s; $h = 350 * $s; $w = 220 * $s
    Draw-Flame $g $cx $baseY $h $w 0.85 ([System.Drawing.Color]::FromArgb(255, 154, 60))   # outer
    Draw-Flame $g $cx ($baseY - 4 * $s) ($h * 0.62) ($w * 0.62) 0.85 ([System.Drawing.Color]::FromArgb(255, 192, 106)) # mid
    Draw-Flame $g $cx ($baseY - 8 * $s) ($h * 0.36) ($w * 0.36) 0.85 ([System.Drawing.Color]::FromArgb(255, 243, 214)) # core

    $g.Dispose()
    return $bmp
}
# ---- launcher icons (legacy fallback PNGs) ----
$legacy = @{ mdpi = 48; hdpi = 72; xhdpi = 96; xxhdpi = 144; xxxhdpi = 192 }
foreach ($dpi in $legacy.Keys) {
    $dir = Join-Path $resDir "mipmap-$dpi"
    New-Item -ItemType Directory -Force $dir | Out-Null
    $bmp = New-FlameBitmap $legacy[$dpi] $true
    $bmp.Save((Join-Path $dir 'ic_launcher.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

# ---- adaptive foregrounds (flame only, scaled to fit 66% safe zone) ----
$fg = @{ mdpi = 108; hdpi = 162; xhdpi = 216; xxhdpi = 324; xxxhdpi = 432 }
foreach ($dpi in $fg.Keys) {
    $size = $fg[$dpi]
    $dir = Join-Path $resDir "mipmap-$dpi"
    New-Item -ItemType Directory -Force $dir | Out-Null
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)
    $s = $size / 432.0
    $cx = 216 * $s; $baseY = 348 * $s; $h = 236 * $s; $w = 148 * $s
    $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $glowPath.AddEllipse((96 * $s), (120 * $s), (240 * $s), (260 * $s))
    $pg = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
    $pg.CenterColor = [System.Drawing.Color]::FromArgb(90, 255, 154, 60)
    $pg.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 154, 60))
    $g.FillPath($pg, $glowPath); $pg.Dispose(); $glowPath.Dispose()
    Draw-Flame $g $cx $baseY $h $w 0.85 ([System.Drawing.Color]::FromArgb(255, 154, 60))
    Draw-Flame $g $cx ($baseY - 3 * $s) ($h * 0.62) ($w * 0.62) 0.85 ([System.Drawing.Color]::FromArgb(255, 192, 106))
    Draw-Flame $g $cx ($baseY - 6 * $s) ($h * 0.36) ($w * 0.36) 0.85 ([System.Drawing.Color]::FromArgb(255, 243, 214))
    $g.Dispose()
    $bmp.Save((Join-Path $dir 'ic_launcher_foreground.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

# ---- Play Store: 512x512 app icon ----
$icon = New-FlameBitmap 512 $true
$icon.Save((Join-Path $storeDir 'icon-512.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$icon.Dispose()

# ---- Play Store: 1024x500 feature graphic ----
$W = 1024; $H = 500
$bmp = New-Object System.Drawing.Bitmap($W, $H)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
$rect = New-Object System.Drawing.Rectangle(0, 0, $W, $H)
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(22, 38, 63),
    [System.Drawing.Color]::FromArgb(8, 15, 28),
    [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
$g.FillRectangle($brush, $rect); $brush.Dispose()
Draw-Snow $g $H 60 3
$g.TranslateTransform(($W - $H), 0); Draw-Snow $g $H 60 11; $g.ResetTransform()
$glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$glowPath.AddEllipse(60, 90, 320, 340)
$pg = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
$pg.CenterColor = [System.Drawing.Color]::FromArgb(120, 255, 154, 60)
$pg.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 154, 60))
$g.FillPath($pg, $glowPath); $pg.Dispose(); $glowPath.Dispose()
Draw-Flame $g 220 430 380 240 0.85 ([System.Drawing.Color]::FromArgb(255, 154, 60))
Draw-Flame $g 220 426 236 149 0.85 ([System.Drawing.Color]::FromArgb(255, 192, 106))
Draw-Flame $g 220 422 137 86 0.85 ([System.Drawing.Color]::FromArgb(255, 243, 214))
$fTitle = New-Object System.Drawing.Font('Segoe UI', 80, [System.Drawing.FontStyle]::Bold)
$fTag = New-Object System.Drawing.Font('Segoe UI', 34, [System.Drawing.FontStyle]::Regular)
$white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(232, 241, 255))
$frost = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(159, 216, 255))
$g.DrawString('EMBERHOLD', $fTitle, $white, 420, 170)
$g.DrawString('Survive the White', $fTag, $frost, 426, 300)
$fTitle.Dispose(); $fTag.Dispose(); $white.Dispose(); $frost.Dispose(); $g.Dispose()
$bmp.Save((Join-Path $storeDir 'feature-graphic-1024x500.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

Write-Host "Assets generated OK -> $resDir and $storeDir"

