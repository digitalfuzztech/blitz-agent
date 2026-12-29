param(
    [ValidateSet('fixture-read','fixture-write')][string]$Profile,
    [int]$LoopPort,
    [int]$InterfacePort,
    [string]$InterfaceAddress
)
$ErrorActionPreference = 'Stop'
$env:CODEX_HOME = Join-Path $PSScriptRoot 'codex-home'
$env:TEMP = Join-Path $PSScriptRoot 'runtime-temp'
$env:TMP = $env:TEMP
foreach ($name in @('OPENAI_API_KEY','CODEX_API_KEY','CODEX_ACCESS_TOKEN')) {
    [Environment]::SetEnvironmentVariable($name,$null,'Process')
}
Set-Location -LiteralPath (Join-Path $PSScriptRoot 'work')
$cli = 'C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd'
$runtime = 'C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\.runtimes\node\24.13.0\node.exe'
& $cli --no-daemon --ask-for-approval never -c 'windows.sandbox="mxc"' sandbox --include-managed-config --permission-profile $Profile -- $runtime probe.cjs $Profile $LoopPort $InterfacePort $InterfaceAddress
exit $LASTEXITCODE
