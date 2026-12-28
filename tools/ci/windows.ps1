# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
$ErrorActionPreference = 'Stop'
$restore = Get-Content -Raw tools/Restore-Desktop.ps1
if ($restore -notmatch "(?m)^\`$version = '([0-9.]+)'") { throw 'Missing Electron version' }
$version = $Matches[1]
if ($restore -notmatch "(?m)^\`$digest = '([a-f0-9]{64})'") { throw 'Missing Electron digest' }
$digest = $Matches[1]
$archive = Join-Path $env:RUNNER_TEMP 'electron.zip'
$url = "https://github.com/electron/electron/releases/download/v$version/electron-v$version-win32-x64.zip"
Invoke-WebRequest $url -OutFile $archive -MaximumRetryCount 3
if ((Get-FileHash $archive).Hash -ne $digest) { throw 'Unexpected runtime' }
$tag = (Invoke-RestMethod 'https://api.github.com/repos/JramJAM/Prompt-Library/releases/latest').tag_name
if ($tag -cnotmatch '^[0-9]{8}$') { throw 'Unknown previous release' }
$base = git rev-parse --verify "refs/tags/$tag^{commit}"
if ($LASTEXITCODE -or $base -cnotmatch '^[0-9a-f]{40}$') { throw 'Missing baseline' }
git merge-base --is-ancestor $base HEAD
if ($LASTEXITCODE) { throw 'Previous release is outside the tested history' }
"BASELINE=$base" >> $env:GITHUB_ENV
"PROMPT_LIBRARY_ELECTRON_ARCHIVE=$archive" >> $env:GITHUB_ENV
