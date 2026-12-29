# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
# Assemble a local test ZIP or a specific reviewed Git revision. Never publish.
[CmdletBinding(DefaultParameterSetName = 'Commit')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Commit')]
    [ValidatePattern('^[a-f0-9]{40}$')][string]$ReviewedHead,
    [Parameter(Mandatory, ParameterSetName = 'Preview')][switch]$WorkingTree,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [switch]$StageOnly,
    [string]$ElectronArchive
)

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$product = 'JAM Prompt Library'
$launcher = 'JAM Prompt Library.exe'
$stamp = [DateTime]::Now.ToString('yyyyMMdd', [Globalization.CultureInfo]::InvariantCulture)
$output = (Get-Item -LiteralPath $OutputDirectory).FullName
$destination = if ($StageOnly) { Join-Path $output $product } else { Join-Path $output "$product-$stamp.zip" }
if (Test-Path -LiteralPath $destination) { throw 'The package already exists. Choose an empty output folder.' }
if ($ElectronArchive) { $ElectronArchive = (Resolve-Path -LiteralPath $ElectronArchive).Path }

# Read only known runtime files and the pictures actually linked in the manual.
$files = @(
    'app/JAM Prompt Library Server.bat', 'README.md', 'LICENSE', 'app/ThirdParty.md', 'Start JAM Prompt Library.cmd', 'app/Start JAM Prompt Library.ps1',
    'app/server.mjs', 'app/http-server.mjs', 'app/server-control.mjs', 'app/assets.mjs', 'app/library.mjs', 'app/store.mjs', 'app/storage-worker.mjs',
    'app/desktop/package.json', 'app/desktop/main.mjs', 'app/desktop/appearance.cjs',
    'app/desktop/window-state.mjs', 'app/public/index.html', 'app/public/style.css',
    'app/public/icon.svg', 'app/public/app.js', 'app/public/appearance.js',
    'app/public/palette.js', 'app/public/assets/JAM Themes.json',
    'app/public/context-menu.js', 'app/public/drafts.js', 'app/public/icons.js', 'app/public/license.js',
    'app/public/requests.js', 'app/public/sidebar-window.js', 'app/public/text.js'
)
$build = @('app/desktop/Launcher.cs', 'app/tools/Restore-Desktop.ps1')
if ($WorkingTree) {
    Write-Warning 'Working tree preview for testing only. Rebuild the reviewed commit before publication.'
    $manual = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'README.md')
} else {
    if (!$ReviewedHead -or (git -C $root rev-parse HEAD) -cne $ReviewedHead) { throw 'Check out the reviewed commit first.' }
    git -C $root diff --quiet $ReviewedHead -- tools/Build-Portable.ps1
    if ($LASTEXITCODE) { throw 'Use the builder from the reviewed commit.' }
    $manual = (git -C $root show "$($ReviewedHead):README.md") -join [char]10
    if ($LASTEXITCODE) { throw 'Cannot read the reviewed manual.' }
}
$pictures = [regex]::Matches($manual, '!\[[^\]]*\]\(([^)]+)\)')
if (!$pictures.Count) { throw 'The user manual needs reviewed application screenshots.' }
foreach ($item in $pictures) {
    $path = $item.Groups[1].Value
    if ($path -cnotmatch '^docs/screenshots/[a-zA-Z0-9_-]+\.(png|jpg|webp)$') { throw 'Unexpected README image path.' }
    if ($path -cnotin $files) { $files += $path }
}

$stage = Join-Path $output ('.package-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
try {
    $source = Join-Path $stage 'src'
    # Read the desktop manifest and restore tool in place. All other
    # application sources come from src, never from the local runnable copy.
    $inputs = @{}
    foreach ($name in $files + $build) {
        $inputs[$name] = if ($name -eq 'Start JAM Prompt Library.cmd') {
            # Preserve the portable browser command inside app/.
            'JAM Prompt Library Server.cmd'
        } elseif ($name.StartsWith('app/tools/')) {
            $name.Substring(4)
        } elseif ($name -eq 'app/public/assets/JAM Themes.json') {
            'src/public/assets/JAM Themes.json.in'
        } elseif ($name.StartsWith('app/')) {
            'src/' + $name.Substring(4)
        } else { $name }
    }
    if ($WorkingTree) {
        foreach ($name in $files + $build) {
            $path = Join-Path $source $name
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path))
            [IO.File]::Copy((Join-Path $root $inputs[$name]), $path)
        }
    } else {
        $snapshot = Join-Path $stage 'source.zip'
        $paths = @($inputs.Values)
        git -C $root archive --format=zip "--output=$snapshot" $ReviewedHead -- @paths
        if ($LASTEXITCODE) { throw 'Could not extract reviewed files.' }
        [IO.Compression.ZipFile]::ExtractToDirectory($snapshot, $source)
        foreach ($name in $inputs.Keys) {
            if ($name -eq $inputs[$name]) { continue }
            $path = Join-Path $source $name
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path))
            [IO.File]::Move((Join-Path $source $inputs[$name]), $path)
        }
        $link = "https://github.com/JramJAM/Prompt-Library/archive/$ReviewedHead.zip"
        [IO.File]::AppendAllText((Join-Path $source 'README.md'), "`n[Download the corresponding source for this build]($link).`n")
    }
    & (Join-Path $source 'app/tools/Restore-Desktop.ps1') -ElectronArchive $ElectronArchive | Out-Host
    $files += 'app/desktop/icon.ico', $launcher
    $files += Get-ChildItem -File -Force -Recurse -LiteralPath (Join-Path $source 'app/desktop/runtime') |
        ForEach-Object { $_.FullName.Substring($source.Length + 1).Replace('\','/') }

    $manifest = @{}
    $package = Join-Path $stage 'portable.zip'
    $zip = [IO.Compression.ZipFile]::Open($package, 'Create')
    try {
        foreach ($name in $files) {
            $entry = if ($name -eq 'app/JAM Prompt Library Server.bat') {
                "$product/JAM Prompt Library Server.bat"
            } elseif ($name -eq $launcher -or $name.StartsWith('app/')) { "$product/$name" } else { "$product/app/$name" }
            $path = Join-Path $source $name
            $manifest.Add($entry, (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash)
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $path, $entry, 'Fastest')
        }
    } finally { $zip.Dispose() }
    $zip = [IO.Compression.ZipFile]::OpenRead($package)
    try {
        foreach ($entry in $zip.Entries) {
            $stream = $entry.Open()
            try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($manifest[$entry.FullName] -ne $hash) { throw 'Unexpected, duplicate or altered ZIP entry.' }
            $manifest.Remove($entry.FullName)
        }
        if ($manifest.Count) { throw 'Missing ZIP entries.' }
    } finally { $zip.Dispose() }
    if ($StageOnly) {
        $expanded = Join-Path $stage 'expanded'
        [IO.Compression.ZipFile]::ExtractToDirectory($package, $expanded)
        [IO.Directory]::Move((Join-Path $expanded $product), $destination)
        Write-Output $destination
    } else {
        [IO.File]::Move($package, $destination)
        Get-FileHash -LiteralPath $destination -Algorithm SHA256
    }
} finally {
    $target = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $target).TrimEnd('\') -eq $output.TrimEnd('\') -and
        (Split-Path -Leaf $target) -match '^\.package-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
    if (Test-Path -LiteralPath $stage) { throw 'Could not clean up the packaging folder.' }
}
