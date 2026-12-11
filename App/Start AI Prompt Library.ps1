param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$url = 'http://127.0.0.1:8765'

function Test-PromptLibrary {
    try {
        $response = Invoke-RestMethod -Uri "$url/api/library" -TimeoutSec 2
        return $response.format -eq 'ai-prompt-library'
    } catch {
        return $false
    }
}

if (-not (Test-PromptLibrary)) {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) {
        $packages = Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue
        $node = $packages | Sort-Object Version -Descending | ForEach-Object {
            $candidate = Join-Path $_.InstallLocation 'dependencies/node/bin/node.exe'
            if (Test-Path -LiteralPath $candidate) { $candidate }
        } | Select-Object -First 1
    }
    if (-not $node) { throw 'Install Node.js 22 or newer, then try again.' }

    $data = Join-Path $PSScriptRoot 'data'
    [void][IO.Directory]::CreateDirectory($data)
    $process = Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $data 'server.log') -RedirectStandardError (Join-Path $data 'server-error.log')
    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if (Test-PromptLibrary) { $ready = $true; break }
        if ($process.HasExited) { break }
        Start-Sleep -Milliseconds 150
    }
    if (-not $ready) { throw "The library did not start. See '$data\server-error.log'." }
}

if (-not $NoBrowser) { Start-Process $url }
