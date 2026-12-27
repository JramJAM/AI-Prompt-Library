# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$port = if ($env:PROMPT_LIBRARY_PORT) { $env:PROMPT_LIBRARY_PORT } else { '8765' }
if ($port -notmatch '^[0-9]{1,5}$' -or [int]$port -lt 1 -or [int]$port -gt 65535) {
    throw 'PROMPT_LIBRARY_PORT must be a number from 1 to 65535.'
}
$url = "http://127.0.0.1:$([int]$port)"
$data = if ($env:PROMPT_LIBRARY_DATA) {
    $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($env:PROMPT_LIBRARY_DATA)
} else {
    Join-Path $PSScriptRoot 'data'
}

# Verify this checkout and data folder without retrieving any library content.
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $identity = [string]::Join([char]10, @($PSScriptRoot, $data.TrimEnd('\','/'))).ToLowerInvariant()
    $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($identity))
    $instance = [BitConverter]::ToString($digest).Replace('-', '').ToLowerInvariant()
} finally { $sha.Dispose() }

function Test-PromptLibrary {
    $response = $null
    try {
        $request = [Net.HttpWebRequest]::Create("$url/api/status")
        $request.Proxy = $null
        $request.AllowAutoRedirect = $false
        $request.Timeout = 600
        $request.ReadWriteTimeout = 600
        $response = $request.GetResponse()
        if ($response.StatusCode -eq 200 -and $response.ContentLength -le 1024) {
            $reader = [IO.StreamReader]::new($response.GetResponseStream())
            try {
                $buffer = [char[]]::new(1024)
                $count = $reader.ReadBlock($buffer, 0, $buffer.Length)
                $info = ConvertFrom-Json -InputObject ([string]::new($buffer, 0, $count)) -ErrorAction SilentlyContinue
                if ($info.instance -ceq $instance) { return $true }
            } finally { $reader.Dispose() }
        }
    } catch [Net.WebException] {
        if ($_.Exception.Status -eq 'ConnectFailure' -or $_.Exception.Status -eq 'Timeout') { return $false }
        if ($_.Exception.Response) { $_.Exception.Response.Dispose() }
    } catch {
        # An unrelated service may answer this port with non-JSON content.
    } finally {
        if ($response) { $response.Dispose() }
    }
    throw 'Another app or library is using this port. Select Stop Server in the other library or close the other app, then try again.'
}

if (-not (Test-PromptLibrary)) {
    $node = (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    if (-not $node -and (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue)) {
        $packages = Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue
        $node = $packages | Sort-Object Version -Descending | ForEach-Object {
            $candidate = Join-Path $_.InstallLocation 'dependencies/node/bin/node.exe'
            if (Test-Path -LiteralPath $candidate) { $candidate }
        } | Select-Object -First 1
    }
    if (-not $node -or (& $node --version) -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 22) {
        throw 'Install Node.js 22 or newer, then try again.'
    }
    try { [void][IO.Directory]::CreateDirectory($data) }
    catch { throw 'Cannot create the data folder. Extract the application to a folder you can write to.' }

    $previousData = $env:PROMPT_LIBRARY_DATA
    $ready = $false
    $process = $null
    try {
        $env:PROMPT_LIBRARY_DATA = $data
        $process = Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
        for ($attempt = 0; $attempt -lt 20; $attempt++) {
            Start-Sleep -Milliseconds 150
            if (Test-PromptLibrary) { $ready = $true; break }
            if ($process.HasExited) { break }
        }
        if (-not $ready) {
            throw 'The library did not start. Check the application files, port and server-error.log in the data folder.'
        }
    } finally {
        $env:PROMPT_LIBRARY_DATA = $previousData
        if ($process) {
            if (-not $ready -and -not $process.HasExited) { Stop-Process -InputObject $process -ErrorAction SilentlyContinue }
            $process.Dispose()
        }
    }
}

if (-not $NoBrowser) { Start-Process $url }
