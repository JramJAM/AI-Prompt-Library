# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
# Exercise the Windows sync helper without touching Git or GitHub.
$ErrorActionPreference = 'Stop'
function git {
    $global:LASTEXITCODE = 0
    switch ($args[0]) {
        'status' { return }
        'branch' { return 'main' }
        'rev-parse' {
            if ($args[1] -eq '--symbolic-full-name') { return 'refs/remotes/origin/main' }
            if ($args[1] -eq '--git-path') { return (Join-Path $PSScriptRoot 'absent-state') }
            return ('a' * 40)
        }
        'remote' { return 'https://github.com/JramJAM/AI-Prompt-Library.git' }
        'fetch' { throw 'Reached simulated fetch' }
        default { throw "Unexpected Git call: $args" }
    }
}
function gh {
    $global:LASTEXITCODE = 0
    $metadata | ConvertTo-Json -Compress
}

$public = @{ visibility = 'public'; private = $false }
foreach ($change in @(
    @{},
    $public,
    @{ visibility = 'internal'; private = $false },
    @{ visibility = $null },
    @{ private = $null },
    @{ visibility = 'public' },
    @{ private = $false },
    @{ private = 'true' },
    @{ id = 1 },
    @{ full_name = 'example/other' },
    @{ default_branch = 'other' },
    @{ archived = $true },
    @{ disabled = $true }
)) {
    $metadata = @{
        id = 1492994681; full_name = 'JramJAM/AI-Prompt-Library'; default_branch = 'main'
        visibility = 'private'; private = $true; archived = $false; disabled = $false
    }
    foreach ($key in $change.Keys) { $metadata[$key] = $change[$key] }
    $expected = if ($change.Count -and $change -ne $public) { 'Could not confirm the original GitHub repository*' }
                else { 'Reached simulated fetch' }
    try {
        & (Join-Path $PSScriptRoot '../tools/Sync-Project.ps1')
        throw 'Unexpected normal return'
    } catch {
        if ($_.Exception.Message -notlike $expected) { throw }
    }
}
Write-Output 'Public and private origin checks passed.'
