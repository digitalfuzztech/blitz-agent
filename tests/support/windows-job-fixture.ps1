$ErrorActionPreference = 'Stop'
$spec = $env:FACTORY_JOB_SPEC | ConvertFrom-Json
$env:FACTORY_JOB_SPEC = $null
Add-Type -Path (Join-Path $PSScriptRoot '../../src/windows-job.cs')

$node = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents\.runtimes\node\24.13.0\node.exe'
$worker = Join-Path $PSScriptRoot 'mock-worker.mjs'
if ($spec.mode -notin @('success','malformed','missing-output','missing-event','invalid','nonzero','tool','linger','flood')) {
  throw 'Unsupported fixture mode'
}
function Quote-Native([string]$value) {
  '"' + ($value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
}
$arguments = @($node, $worker, $spec.output, $spec.mode) + @($spec.args)
$command = ($arguments | ForEach-Object { Quote-Native $_ }) -join ' '
$launchPaths = @($node, $worker) + @($spec.launchPaths)
$workerHash = (Get-FileHash -LiteralPath $worker -Algorithm SHA256).Hash.ToLowerInvariant()
if ($workerHash -notin @('ed82d7ab3fea9feb65e1dfe26e8ad05f9ec9a99be1c78850e64c71f99d5e146c', '4b7bcbca74338dc15aca5404a564b58cfb7be7c1987ae2ad45b1191492e520a6')) {
  throw 'Fixture worker identity changed'
}
$launchHashes = @('d14ba95cdce1ef7dc9ad3ac74949ca5db38b27378ee30f30a23cf26f9e875a11', $workerHash) + @($spec.launchHashes)
[FactoryJob]::Run($node, $command, $spec.cwd, $spec.directory,
  $spec.executionId, $spec.controller, $spec.deadline, $spec.startupHoldMs, $spec.heartbeatLeaseMs, $spec.rejectJob,
  [string[]]$launchPaths, [string[]]$launchHashes)
