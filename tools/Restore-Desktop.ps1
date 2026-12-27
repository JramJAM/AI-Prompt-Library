# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
# Restores the Windows x64 distribution from the official Electron release.
param([string]$ElectronArchive)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Hosts launching Windows PowerShell from another edition can pass an incompatible module path.
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility')
$version = '45.6.1'
$digest = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d'
$runtimeDigest = '0e391a06f64d6d70e4e464933a0c2526cd3ee608796c455aeff28dfd5bcf94a1'
$appDir = Split-Path -Parent $PSScriptRoot
if ((Split-Path -Leaf $appDir) -cne 'app') { throw 'Run tools\Build-Portable.ps1 to stage the desktop.' }
$desktop = Join-Path $appDir 'desktop'
$runtime = Join-Path $desktop 'runtime'
$launcher = Join-Path (Split-Path -Parent $appDir) 'JAM Prompt Library.exe'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw 'Install the .NET Framework 4.x x64 compiler to build the Windows launcher.' }

function Assert-ElectronRuntime([string]$Directory) {
    # Pin every extracted file, including the two license notices. Ignore timestamps.
    [string[]]$records = @(foreach ($file in Get-ChildItem -LiteralPath $Directory -File -Force -Recurse) {
        $name = $file.FullName.Substring($Directory.Length + 1).Replace('\','/')
        "$((Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash) $name"
    })
    [Array]::Sort($records, [StringComparer]::Ordinal)
    $stream = [IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes($records -join [char]10))
    try {
        if ((Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash -ne $runtimeDigest) {
            throw 'Incomplete or different Electron runtime. Close the app, move app\desktop\runtime aside and run setup again.'
        }
    } finally { $stream.Dispose() }
}

function New-LibraryIcon([string]$Path) {
    # Match public/icon.svg. An ICO stores fixed-size snapshots of the system colors.
    Add-Type -AssemblyName System.Drawing
    $sizes = 16, 32, 48, 256
    $writer = [IO.BinaryWriter]::new([IO.File]::Create($Path))
    try {
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]$sizes.Count)
        $offset = 6 + 16 * $sizes.Count
        foreach ($size in $sizes) {
            $bitmap = [Drawing.Bitmap]::new($size, $size)
            $graphics = [Drawing.Graphics]::FromImage($bitmap)
            $border = [Drawing.Drawing2D.GraphicsPath]::new()
            $pen = [Drawing.Pen]::new([Drawing.SystemColors]::HighlightText, 1.7)
            $image = [IO.MemoryStream]::new()
            try {
                $graphics.SmoothingMode = 'AntiAlias'
                $graphics.ScaleTransform($size / 24, $size / 24)
                $border.AddArc(0, 0, 12, 12, 180, 90)
                $border.AddArc(12, 0, 12, 12, 270, 90)
                $border.AddArc(12, 12, 12, 12, 0, 90)
                $border.AddArc(0, 12, 12, 12, 90, 90)
                $graphics.FillPath([Drawing.SystemBrushes]::Highlight, $border)
                $pen.LineJoin = $pen.StartCap = $pen.EndCap = 'Round'
                $graphics.DrawPolygon($pen, [Drawing.Point[]]@('12,4','20,8','12,12','4,8'))
                $graphics.DrawLines($pen, [Drawing.Point[]]@('4,12','12,16','20,12'))
                $graphics.DrawLines($pen, [Drawing.Point[]]@('4,16','12,20','20,16'))
                $bitmap.Save($image, [Drawing.Imaging.ImageFormat]::Png)
                $writer.Write([byte[]]@(($size % 256), ($size % 256), 0, 0))
                $writer.Write([uint16]1)
                $writer.Write([uint16]32)
                $writer.Write([int]$image.Length)
                $writer.Write([int]$offset)
                $position = $writer.BaseStream.Position
                $writer.BaseStream.Position = $offset
                $writer.Write($image.ToArray())
                $offset += $image.Length
                $writer.BaseStream.Position = $position
            } finally {
                $image.Dispose()
                $pen.Dispose()
                $border.Dispose()
                $graphics.Dispose()
                $bitmap.Dispose()
            }
        }
    } finally { $writer.Dispose() }
}

function Install-DesktopFile([string]$Source, [string]$Destination) {
    if ([IO.File]::Exists($Destination)) {
        [IO.File]::Replace($Source, $Destination, "$Source.previous")
    } else {
        [IO.File]::Move($Source, $Destination)
    }
}

$hasRuntime = Test-Path -LiteralPath $runtime
if ($hasRuntime) { Assert-ElectronRuntime $runtime }
$stage = Join-Path $desktop ('.restore-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
try {
    if (-not $hasRuntime) {
        $asset = "electron-v$version-win32-x64.zip"
        if ($ElectronArchive) {
            $archive = (Resolve-Path -LiteralPath $ElectronArchive).Path
        } else {
            $archive = Join-Path $stage $asset
            Write-Host "Downloading Electron $version for Windows x64..."
            Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/electron/electron/releases/download/v$version/$asset" -OutFile $archive -TimeoutSec 300
        }
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $digest) {
            throw 'Electron archive checksum mismatch.'
        }
        $unpacked = Join-Path $stage 'runtime'
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($archive, $unpacked)
        Assert-ElectronRuntime $unpacked
        [IO.Directory]::Move($unpacked, $runtime)
    }
    $icon = Join-Path $stage 'icon.ico'
    New-LibraryIcon $icon
    $built = Join-Path $stage 'JAM Prompt Library.exe'
    & $compiler /nologo /target:winexe "/out:$built" "/win32icon:$icon" /reference:System.Windows.Forms.dll (Join-Path $desktop 'Launcher.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Windows launcher build failed.' }
    Install-DesktopFile $icon (Join-Path $desktop 'icon.ico')
    Install-DesktopFile $built $launcher
    Write-Output "Windows desktop ready: $launcher"
} finally {
    $resolvedStage = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $resolvedStage) -eq (Resolve-Path -LiteralPath $desktop).Path -and
        (Split-Path -Leaf $resolvedStage) -match '^\.restore-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
    if (Test-Path -LiteralPath $stage) { throw 'Could not clean up the desktop setup folder.' }
}
