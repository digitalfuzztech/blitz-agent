$ErrorActionPreference = 'Stop'
$spec = $env:FACTORY_JOB_SPEC | ConvertFrom-Json
$env:FACTORY_JOB_SPEC = $null
Add-Type -Path (Join-Path $PSScriptRoot '../../src/windows-job.cs')

$node = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents\.runtimes\node\24.13.0\node.exe'
$worker = Join-Path $PSScriptRoot 'mock-worker.mjs'
function Quote-Native([string]$value) {
  '"' + ($value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
}
if ($spec.mode -cin @('quality-build','quality-test','quality-browser','quality-replay-build','quality-replay-test','quality-replay-browser')) {
  $parent = Split-Path $spec.directory
  if ((Split-Path $parent -Leaf) -cnotmatch '^factory-engine-[a-zA-Z0-9]+$' -or
      $spec.directory -cne (Join-Path $parent $spec.mode) -or
      $spec.cwd -cne $spec.directory -or $spec.output -cne $spec.directory -or
      $spec.args.Count -ne 0 -or $spec.launchPaths.Count -ne 0) { throw 'Invalid quality fixture' }
  foreach ($target in @($parent,$spec.directory)) {
    if ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected quality fixture' }
  }
  $worker = Join-Path $PSScriptRoot '../../src/quality-worker.ts'
  $edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
  $config = @{
    input = (Join-Path $spec.directory 'gate-input.json')
    edge = $edge
    expected = @{heading='Delivery support';action='Show delivery details';
      details='Standard delivery arrives in three to five business days. Priority delivery arrives in one to two.'}
    viewports = @(@{width=1280;height=800},@{width=390;height=844})
  }
  $kind = $spec.mode.Substring(8)
  if ($spec.mode -clike 'quality-replay-*') {
    # Only test-mode input data, never an executable or arbitrary argument.
    $replayFile = Join-Path $spec.directory 'replay-config.json'
    $entry = Get-Item -LiteralPath $replayFile
    if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $entry.Length -gt 65536) { throw 'Invalid replay config' }
    $replay = Get-Content -Raw -LiteralPath $replayFile | ConvertFrom-Json
    if ($replay.expected.version -ne 2 -or $replay.expected.title -match '[<>&]' -or
        $replay.expected.checks.Count -gt 52 -or $replay.viewports.Count -lt 2 -or $replay.viewports.Count -gt 3) { throw 'Invalid static replay' }
    $config.expected = $replay.expected
    $config.viewports = $replay.viewports
    $kind = $spec.mode.Substring(15)
  }
  $arguments = @($node,$worker,$kind,($config | ConvertTo-Json -Depth 10 -Compress))
  $command = ($arguments | ForEach-Object { Quote-Native $_ }) -join ' '
  $files = @($node,$worker)
  $hashes = @('d14ba95cdce1ef7dc9ad3ac74949ca5db38b27378ee30f30a23cf26f9e875a11',
    (Get-FileHash -LiteralPath $worker -Algorithm SHA256).Hash.ToLowerInvariant())
  if ($kind -ceq 'browser') {
    $files += $edge
    $hashes += '1a7fa2bbad9290770f9dd025122066455ebb41bc960ae8951168d0db9082de33'
  }
  [FactoryJob]::Run($node,$command,$spec.cwd,$spec.directory,$spec.executionId,$spec.controller,
    $spec.deadline,0,8000,$false,[string[]]$files,[string[]]$hashes)
  exit 0
}
if ($spec.mode -notin @('success','malformed','missing-output','missing-event','invalid','nonzero','tool','linger','flood')) {
  throw 'Unsupported fixture mode'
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
