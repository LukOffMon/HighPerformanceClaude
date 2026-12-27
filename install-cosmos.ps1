# Cosmos installer (Windows): the Cosmos skill plus its tools.
#   .\install-cosmos.ps1               everything
#   .\install-cosmos.ps1 video code    only those floors or tools
#   .\install-cosmos.ps1 -DryRun       print the plan, change nothing
param([switch]$DryRun, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Names)
$ErrorActionPreference = 'Stop'
$py = Get-Command python, py -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $py) { throw 'Python 3.9+ is required' }
foreach ($tool in 'git', 'claude', 'node', 'uv') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { Write-Warning "'$tool' not found; tools that need it will fail" }
}
if (-not $Names) { $Names = @('all') }
$cosmos = Join-Path $PSScriptRoot 'skills\cosmos'
$cli = @((Join-Path $cosmos 'scripts\cosmos.py'), 'install') + $Names
if ($DryRun) { $cli += '--dry-run' }
else {
    $base = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
    $dst = Join-Path $base 'skills\cosmos'
    New-Item -ItemType Directory -Force $dst | Out-Null
    Copy-Item (Join-Path $cosmos '*') $dst -Recurse -Force
    Write-Host "Cosmos skill: $dst"
}
& $py.Source @cli
exit $LASTEXITCODE
