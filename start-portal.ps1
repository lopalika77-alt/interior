$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$url = 'http://localhost:3000/'
$healthUrl = 'http://127.0.0.1:3000/api/health'
$listener = Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue | Select-Object -First 1

if (-not $listener) {
    $node = Get-Command node -ErrorAction Stop | Select-Object -First 1
    Start-Process -FilePath $node.Source `
        -ArgumentList @('server/index.js') `
        -WorkingDirectory $projectRoot `
        -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $projectRoot 'server.log') `
        -RedirectStandardError (Join-Path $projectRoot 'server.err.log')

    $ready = $false
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $healthUrl -TimeoutSec 2
            if ($response.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }

    if (-not $ready) {
        throw 'The portal server did not respond on localhost:3000. Check node and port availability.'
    }
} else {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $healthUrl -TimeoutSec 3
    if ($response.StatusCode -ne 200) {
        throw 'Port 3000 is in use by another site. Free the port and run this file again.'
    }
}

Start-Process $url
Write-Host "Portal opened: $url"
