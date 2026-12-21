# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
# Run before development. Supply the full reviewed commit ID only to publish.
param([ValidatePattern('^[a-f0-9]{40}$')][string]$ReviewedHead)

$ErrorActionPreference = 'Stop'
$repository = 'JramJAM/AI-Prompt-Library'

function Invoke-ProjectGit {
    $output = & git @args
    if ($LASTEXITCODE -ne 0) { throw "git $($args[0]) failed. Check status before retrying." }
    $output
}

function Assert-ProjectOrigin {
    $urls = @("https://github.com/$repository.git", "https://github.com/$repository",
              "git@github.com:$repository.git", "ssh://git@github.com/$repository.git")
    foreach ($address in @(@(Invoke-ProjectGit remote get-url --all origin),
                           @(Invoke-ProjectGit remote get-url --push --all origin))) {
        if ($address.Count -ne 1 -or $address[0] -cnotin $urls) {
            throw 'Unexpected origin URL or multiple destinations. Check the clone before syncing.'
        }
    }
    $info = & gh api --hostname github.com "repos/$repository" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $info.id -ne 1492994681 -or $info.full_name -cne $repository -or
        $info.visibility -isnot [string] -or $info.visibility -cnotin 'public', 'private' -or
        ![object]::Equals($info.private, ($info.visibility -ceq 'private')) -or
        $info.default_branch -cne 'main' -or ![object]::Equals($info.archived, $false) -or
        ![object]::Equals($info.disabled, $false)) {
        throw 'Could not confirm the original GitHub repository with main as its default branch. Sync stopped.'
    }
}

Push-Location (Join-Path $PSScriptRoot '..')
try {
    Invoke-ProjectGit status --short --branch
    if ((Invoke-ProjectGit branch --show-current) -cne 'main' -or
        (Invoke-ProjectGit rev-parse --symbolic-full-name '@{upstream}') -cne 'refs/remotes/origin/main') {
        throw 'Automatic sync requires main tracking origin/main. Preserve the current checkout.'
    }
    foreach ($state in 'MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','sequencer') {
        if (Test-Path -LiteralPath (Invoke-ProjectGit rev-parse --git-path $state)) {
            throw 'A Git operation is in progress. Resolve it before syncing.'
        }
    }
    Assert-ProjectOrigin
    $previous = Invoke-ProjectGit rev-parse refs/remotes/origin/main
    Invoke-ProjectGit fetch --no-prune --no-tags origin refs/heads/main:refs/remotes/origin/main
    # A rewind could make the outgoing range larger than the range just reviewed.
    & git merge-base --is-ancestor $previous refs/remotes/origin/main
    if ($LASTEXITCODE) {
        throw "GitHub history changed unexpectedly since $previous. Preserve both histories and review before syncing."
    }
    $ahead, $behind = (Invoke-ProjectGit rev-list --left-right --count main...origin/main) -split '\s+'
    if ([int]$behind) {
        if ([int]$ahead) { throw 'Local and remote commits diverged. Preserve both histories and review.' }
        # Let Git reject overlapping work, including ignored files. Never stash or reset.
        Invoke-ProjectGit merge --ff-only --no-autostash --no-overwrite-ignore origin/main
        if ($ReviewedHead) { Write-Output 'Remote advanced. Revalidate the updated checkout.' }
    } elseif ([int]$ahead) {
        if (!$ReviewedHead) {
            Write-Output "$ahead local commit(s) pending. Review and validate before publishing."
            return
        }
        if ((Invoke-ProjectGit rev-parse HEAD) -ne $ReviewedHead) { throw 'HEAD changed since review.' }
        if (Invoke-ProjectGit ls-files --cached --ignored --exclude-standard) {
            throw 'Ignored files are tracked. Review the index and outgoing history.'
        }
        # Also catch local files added and removed again in an intermediate commit.
        $paths = @(Invoke-ProjectGit -c core.quotePath=false log -m --format= --name-only --no-renames --diff-filter=ACMT origin/main..main |
            Where-Object { $_ } | Sort-Object -Unique)
        if ($paths.Count) {
            $ignored = git check-ignore --no-index -- @paths
            if ($LASTEXITCODE -ne 1 -or $ignored) { throw 'Cannot rule out ignored files in outgoing history.' }
        }
        $emails = Invoke-ProjectGit log '--format=%ae%n%ce' origin/main..main
        if ($emails | Where-Object { $_ -notmatch '^[^@ ]+@users\.noreply\.github\.com$' }) {
            throw 'An outgoing commit has a non-GitHub-noreply address. Review its metadata before sharing.'
        }
        # Scan every outgoing object even in checkouts without a local pre-push hook.
        & (Join-Path $PSScriptRoot 'Check-LibraryPrivacy.ps1') -Head $ReviewedHead -Base (Invoke-ProjectGit rev-parse origin/main)
        Assert-ProjectOrigin
        $current = (Invoke-ProjectGit ls-remote --exit-code origin refs/heads/main) -split '\s+'
        if ($current[0] -ne (Invoke-ProjectGit rev-parse origin/main) -or
            (Invoke-ProjectGit rev-parse HEAD) -ne $ReviewedHead) {
            throw 'Local or GitHub main changed during review. Fetch and recheck both revisions.'
        }
        Invoke-ProjectGit push --no-follow-tags --recurse-submodules=no origin "${ReviewedHead}:refs/heads/main"
    }
    $remote = (Invoke-ProjectGit ls-remote --exit-code origin refs/heads/main) -split '\s+'
    if ($remote[0] -ne (Invoke-ProjectGit rev-parse main) -or $remote[0] -ne (Invoke-ProjectGit rev-parse origin/main)) {
        throw 'GitHub and local refs differ. Fetch and review again before continuing.'
    }
    Write-Output "Verified $repository main at $($remote[0])."
} finally {
    Pop-Location
}
