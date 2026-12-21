# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
# Build a separate FFmpeg source companion. No binary, working tree or publishing operations.
param([Parameter(Mandatory)][string]$OutputDirectory)

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$output = (Get-Item -LiteralPath $OutputDirectory).FullName
$stamp = [DateTime]::Now.ToString('yyyyMMdd', [Globalization.CultureInfo]::InvariantCulture)
$destination = Join-Path $output "JAM AI Prompt Library-$stamp-FFmpeg-source.zip"
if (Test-Path -LiteralPath $destination) { throw 'The source companion already exists. Choose an empty output folder.' }
if ($env:GIT_DIR -or $env:GIT_WORK_TREE -or $env:GIT_OBJECT_DIRECTORY -or $env:GIT_COMMON_DIR) {
    throw 'Use a normal PowerShell session without Git directory overrides.'
}

function Export-PinnedSource($Name, $Url, $Commit, $Tree, $Digest, [string[]]$Paths = @()) {
    $objects = Join-Path $stage $Name
    $archive = Join-Path $stage "$Name.tar"
    git init --bare --object-format=sha1 --quiet $objects
    if ($LASTEXITCODE) { throw 'Could not initialize temporary Git storage.' }
    Write-Host "Fetching $Name source..."
    git -C $objects -c http.lowSpeedLimit=1024 -c http.lowSpeedTime=45 fetch --quiet --depth=1 --no-tags --no-write-fetch-head $Url $Commit
    if ($LASTEXITCODE) { throw "Could not fetch $Name. Check the network and try again." }
    $actual = git -C $objects rev-parse "$Commit^{tree}"
    if ($LASTEXITCODE -or $actual -cne $Tree) { throw "Unexpected $Name source tree." }
    git -C $objects -c core.autocrlf=false -c tar.umask=0002 archive --format=tar "--output=$archive" $Commit -- @Paths
    if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $Digest) {
        throw "Unexpected $Name archive. Verify the Git version, attributes and source pins."
    }
}

$stage = Join-Path $output ('.package-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
try {
    # Chromium 156.0.8078.129 DEPS, plus Electron's v45.6.1 release commit.
    Export-PinnedSource 'ffmpeg' 'https://chromium.googlesource.com/chromium/third_party/ffmpeg.git' `
        '9db86ce5b5b454dfc96c435f9f0723012980c37f' '92494155280ad804b8f3da29425fb0b32b6c27e4' `
        '76616c10178fd61b669805fc1ef93221b6a85ca0c7b1d745ed051423ed09ffdc'
    Export-PinnedSource 'electron' 'https://github.com/electron/electron.git' `
        '5be310e6f2e0fe786f6496fb7cfbf113f99c8139' '22ef92c9453fe9b1964c19c27aae7a2d79f68394' `
        '95b7b61bf1d42662c03f2516d200d6309e54861065469705a3d3f6e16b9a921e' `
        @('LICENSE','DEPS','BUILD.gn','patches/ffmpeg','patches/config.json','build/args/release.gn',
          'build/args/all.gn','docs/development/build-instructions-gn.md','docs/development/build-instructions-windows.md')

    $readme = @'
# FFmpeg source for Electron 45.6.1 on Windows x64

JAM AI Prompt Library uses Electron's original ffmpeg.dll. No additional changes were made.

Extract the two tar files into separate directories. ffmpeg.tar contains Chromium's FFmpeg
revision 9db86ce5b5b454dfc96c435f9f0723012980c37f, including COPYING.LGPLv2.1 and BUILD.gn.
electron.tar contains the license, patch series and build references from Electron commit
5be310e6f2e0fe786f6496fb7cfbf113f99c8139. Apply the five patches in patches/ffmpeg/.patches
order to the FFmpeg tree. Use the release configuration in build/args/release.gn and all.gn.

To build within the full Electron source tree, follow the included Windows and GN instructions
for Electron v45.6.1 and Chromium 156.0.8078.129. Their normal dependency setup already applies
the patches, so skip manual patching in that workflow. The full build toolchain and Chromium
checkout are separate prerequisites.
'@
    [IO.File]::WriteAllText((Join-Path $stage 'README.md'), $readme.Replace("`r`n","`n"))
    $package = Join-Path $stage 'source.zip'
    $zip = [IO.Compression.ZipFile]::Open($package, 'Create')
    try {
        foreach ($name in 'README.md','ffmpeg.tar','electron.tar') {
            $entry = $zip.CreateEntry($name, 'Optimal')
            $entry.LastWriteTime = [DateTimeOffset]::new(2026, 12, 3, 0, 0, 0, [TimeSpan]::Zero)
            $inputFile = [IO.File]::OpenRead((Join-Path $stage $name))
            try {
                $stream = $entry.Open()
                try { $inputFile.CopyTo($stream) } finally { $stream.Dispose() }
            } finally { $inputFile.Dispose() }
        }
    } finally { $zip.Dispose() }
    [IO.File]::Move($package, $destination)
    Get-FileHash -LiteralPath $destination -Algorithm SHA256
} finally {
    $target = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $target).TrimEnd('\') -eq $output.TrimEnd('\') -and
        (Split-Path -Leaf $target) -match '^\.package-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
    if (Test-Path -LiteralPath $stage) { throw 'Could not clean up the source staging folder.' }
}
