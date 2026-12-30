# Run at the repository root. Inspect Git objects locally, never pass saved text to Git.
[CmdletBinding(DefaultParameterSetName='Sync')]
param(
    [Parameter(Mandatory, ParameterSetName='Sync')][string]$Head,
    [Parameter(ParameterSetName='Sync')][string]$Base,
    [Parameter(Mandatory, ParameterSetName='Hook')][switch]$PrePush
)

$ErrorActionPreference = 'Stop'
$previousEncoding = [Console]::OutputEncoding
$blocked = 'Privacy check failed. No push. Check the local library and outgoing history.'

function Get-ProjectObjects {
    $result = & git --no-replace-objects -c core.quotePath=false @args 2>$null
    if ($LASTEXITCODE) { throw 'Git inspection failed.' }
    $result
}

function ConvertTo-ComparableText([string]$Text) {
    # Windows PowerShell rejects Unicode noncharacters in Normalize(). These
    # can occur in binary blobs and in text. Preserve each one exactly, and
    # normalize the text on both sides. Never exempt a file or skip a blob.
    $parts = [regex]::Split($Text, '([\uFDD0-\uFDEF\uFFFE\uFFFF]|[\uD83F\uD87F\uD8BF\uD8FF\uD93F\uD97F\uD9BF\uD9FF\uDA3F\uDA7F\uDABF\uDAFF\uDB3F\uDB7F\uDBBF\uDBFF][\uDFFE\uDFFF])')
    for ($i = 0; $i -lt $parts.Length; $i += 2) {
        $parts[$i] = $parts[$i].Normalize()
    }
    (($parts -join '') -replace '\\r\\n|\\[rnt]|\s+', ' ' -replace ' +', ' ').Trim()
}

try {
    [Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]::new($false)
    $updates = if ($PrePush) {
        while ($null -ne ($line = [Console]::ReadLine())) {
            $fields = $line.Split(' ')
            if ($fields.Count -ne 4) { throw 'Invalid push information.' }
            @{ Head = $fields[1]; Base = $fields[3] }
        }
    } else { @{ Head = $Head; Base = $Base } }

    # Each ref has its own base. A new ref needs its entire history checked.
    $objects = foreach ($update in $updates) {
        if ($update.Head -notmatch '^[a-f0-9]{40}$' -or ($update.Base -and $update.Base -notmatch '^[a-f0-9]{40}$')) {
            throw 'Invalid revision.'
        }
        if ($update.Head -match '^0+$') { continue }
        $range = $update.Head
        if ($update.Base -and $update.Base -notmatch '^0+$') { $range = $update.Base + '..' + $range }
        # A new path can reuse an old blob. Check every changed path separately.
        $paths = @(Get-ProjectObjects log --root -m --no-renames --format= --name-only --diff-filter=ACMT $range -- |
            Where-Object { $_ } | Sort-Object -Unique)
        if ($paths.Count) {
            # Windows PowerShell adds CR to paths piped to check-ignore --stdin.
            $ignored = git check-ignore --no-index -- @paths 2>$null
            $ignoreStatus = $LASTEXITCODE
            $blocked = 'Push blocked. An outgoing commit contains an ignored file or its path could not be checked.'
            if (($paths -match '^"') -or ($ignoreStatus -ne 1 -and !$ignored) -or ($ignored -and $ignoreStatus -ne 0)) {
                throw 'Cannot check paths.'
            }
            # A new tag scans all history with today's ignore rules. Verify the
            # retired public catalog at its two original commits. Any subsequent
            # write, including re-adding identical bytes, must still fail.
            $catalog = @{
                'App/public/modern-color-schemes.json' = '0ac96f42f4375b9e472e9e57d8f78aa3f40b78fb'
                'src/public/modern-color-schemes.json' = '9d4f44cd441e78336f81dd4db4e0857aff9a4def'
            }
            foreach ($path in $ignored) {
                if ($catalog.Keys -cnotcontains $path) { throw 'Ignored file.' }
                $writes = @(Get-ProjectObjects log --full-history --root -m --no-renames --format=%H --diff-filter=ACMT $range '--' $path)
                if ($writes.Count -ne 1 -or $writes[0] -ne $catalog[$path]) { throw 'Unrecognized catalog revision.' }
                $blob = Get-ProjectObjects rev-parse ($writes[0] + ':' + $path)
                if ($blob -ne '58e2f24991ef2fe04b4378e2145b2fc97f6d1c53') { throw 'Unrecognized catalog.' }
            }
            $blocked = 'Privacy check failed. No push. Check the local library and outgoing history.'
        }
        Get-ProjectObjects rev-list --objects --no-object-names $range --
    }
    if (!$objects) { return }

    # Only the prompt and template columns of the six reviewed, original seed rows
    # are exempt. Using the immutable blob prevents pending edits exempting themselves.
    $examples = [Collections.Generic.HashSet[string]]::new()
    $seed = Get-ProjectObjects cat-file blob 0b312e965ead1fd54669d1ca18ef1d4a9a2e334d
    foreach ($row in $seed -match "^\s*\['") {
        $columns = [regex]::Matches($row, "'([^']*)'")
        foreach ($index in 4,5) {
            [void]$examples.Add((ConvertTo-ComparableText $columns[$index].Groups[1].Value))
        }
    }

    # Include old versions, Trash, templates and story steps. Keep comparisons in memory.
    $bodies = [Collections.Generic.HashSet[string]]::new()
    $directories = @('App\data', 'dist\windows\JAM AI Prompt Library\App\data',
        'dist\windows\JAM Prompt Library\app\data',
        (Join-Path $env:LOCALAPPDATA 'JAM AI Prompt Library\Development'),
        (Join-Path $env:LOCALAPPDATA 'JAM AI Prompt Library\Recovery-c794753\App\data'),
        $env:PROMPT_LIBRARY_DATA) | Where-Object { $_ } | Sort-Object -Unique
    foreach ($directory in $directories) {
        $path = Join-Path $directory 'library.json'
        if (!(Test-Path -LiteralPath $path)) { continue }
        $library = Get-Content -LiteralPath $path -Encoding UTF8 -Raw | ConvertFrom-Json
        if ($library.format -ne 'ai-prompt-library' -or $library.schemaVersion -ne 1) { throw 'Unknown library.' }
        foreach ($entry in @($library.prompts.prompt) + @($library.prompts.template) + @($library.stories.steps)) {
            $body = ConvertTo-ComparableText $entry.text
            if ($body -and !$examples.Contains($body)) { [void]$bodies.Add($body) }
        }
    }

    $ids = @($objects | Sort-Object -Unique)
    $metadata = @($ids | git --no-replace-objects cat-file --batch-check 2>$null)
    if ($LASTEXITCODE -or $metadata.Count -ne $ids.Count) { throw 'Missing objects.' }
    foreach ($item in $metadata) {
        if ($item -notmatch '^([0-9a-f]{40}) (commit|blob|tree|tag) (\d+)$') { throw 'Unknown object.' }
        $id = $Matches[1]
        $text = (Get-ProjectObjects cat-file -p $id) -join "`n"
        if (($text -replace '\x00','') -match '"format"\s*:\s*"ai-prompt-library"') {
            $blocked = 'Push blocked. An outgoing object contains a prompt library or export.'
            throw 'Library content.'
        }
        $normalized = ConvertTo-ComparableText ($text -replace '\\(["''])', '$1')
        foreach ($body in $bodies) {
            if ($normalized.IndexOf($body, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
            # Short common words must occupy an entire line or a quoted value.
            if ($body.Length -ge 16 -or ($text -split '\r?\n').Trim() -contains $body -or
                $normalized -match ('["'']' + [regex]::Escape($body) + '["'']')) {
                $blocked = 'Push blocked. An outgoing object matches saved prompt, template or story text.'
                throw 'Private text.'
            }
        }
    }
} catch {
    # Parsing and Git errors may themselves contain private text or filenames.
    throw $blocked
} finally {
    [Console]::OutputEncoding = $previousEncoding
}
