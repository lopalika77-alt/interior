[CmdletBinding()]
param(
    [switch]$UpdateDate
)

$projectRoot = Split-Path -Parent $PSScriptRoot
$agentsPath = Join-Path $projectRoot 'AGENTS.md'

Write-Output "Git status for project: $projectRoot"

$gitCommand = Get-Command git -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -eq $gitCommand) {
    Write-Warning 'Git was not found; repository status is unavailable.'
} else {
    $gitOutput = & $gitCommand.Source -C $projectRoot status --short --branch 2>&1
    $gitExitCode = $LASTEXITCODE

    if ($gitExitCode -eq 0) {
        if ($gitOutput) {
            $gitOutput | ForEach-Object { Write-Output $_ }
        } else {
            Write-Output 'Working tree is clean.'
        }
    } else {
        Write-Warning "Could not get Git status (exit code $gitExitCode): $($gitOutput -join ' ')"
    }
}

$global:LASTEXITCODE = 0

if ($UpdateDate) {
    if (-not (Test-Path -LiteralPath $agentsPath -PathType Leaf)) {
        throw "Instructions file was not found: $agentsPath"
    }

    $content = [System.IO.File]::ReadAllText($agentsPath, [System.Text.Encoding]::UTF8)
    $linePattern = '(?m)^(- [^\r\n]*\[context-agent-last-run\]:)[^\r\n]*'
    if ($content -notmatch $linePattern) {
        throw 'The context-agent last-run marker was not found in AGENTS.md.'
    }

    $timestamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz'
    $updatedContent = [regex]::Replace(
        $content,
        $linePattern,
        "`$1 $timestamp"
    )
    [System.IO.File]::WriteAllText(
        $agentsPath,
        $updatedContent,
        [System.Text.UTF8Encoding]::new($false)
    )

    Write-Output "Run time recorded in AGENTS.md: $timestamp"
}
