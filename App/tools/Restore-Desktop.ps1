# Restores the Windows x64 distribution from the official Electron release.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$version = '45.6.1'
$digest = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d'
$appDir = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $appDir 'desktop'
$runtime = Join-Path $desktop 'runtime'
$launcher = Join-Path (Split-Path -Parent $appDir) 'AI Prompt Library Offline.exe'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw 'Install the .NET Framework 4.x x64 compiler to build the Windows launcher.' }

$hasRuntime = Test-Path -LiteralPath $runtime
if ($hasRuntime -and (-not (Test-Path -LiteralPath "$runtime\electron.exe") -or
    -not (Test-Path -LiteralPath "$runtime\version") -or
    (Get-Content -Raw -LiteralPath "$runtime\version").Trim() -ne $version)) {
    throw "An incomplete or different Electron runtime exists at $runtime. Move it aside before restoring."
}

$stage = Join-Path $desktop ('.restore-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
try {
    if (-not $hasRuntime) {
        $asset = "electron-v$version-win32-x64.zip"
        $archive = Join-Path $stage $asset
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/electron/electron/releases/download/v$version/$asset" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $digest) {
            throw 'Electron archive checksum mismatch.'
        }
        $unpacked = Join-Path $stage 'runtime'
        Expand-Archive -LiteralPath $archive -DestinationPath $unpacked
        [IO.Directory]::Move($unpacked, $runtime)
    }
    $built = Join-Path $stage 'AI Prompt Library Offline.exe'
    & $compiler /nologo /target:winexe "/out:$built" /reference:System.Windows.Forms.dll (Join-Path $desktop 'Launcher.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Windows launcher build failed.' }
    if ([IO.File]::Exists($launcher)) {
        [IO.File]::Copy($built, $launcher, $true)
    } else {
        [IO.File]::Move($built, $launcher)
    }
    Write-Output "Windows desktop ready: $launcher"
} finally {
    $resolvedStage = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $resolvedStage) -eq (Resolve-Path -LiteralPath $desktop).Path -and
        (Split-Path -Leaf $resolvedStage) -match '^\.restore-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
}
