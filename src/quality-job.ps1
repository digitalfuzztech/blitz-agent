$ErrorActionPreference = 'Stop'
$spec = $env:FACTORY_QUALITY_JOB | ConvertFrom-Json
$env:FACTORY_QUALITY_JOB = $null
$directory = $spec.directory
$root = Join-Path (Split-Path $PSScriptRoot) '.factory-tmp'
$base = Split-Path (Split-Path (Split-Path (Split-Path $directory)))
$package = $spec.kind -ceq 'package-browser'
$family = if ($package) { '^native-local-[a-z0-9-]{4,40}$' } else { '^native-test-[a-z0-9-]{4,40}$' }
if ((Split-Path $base) -cne $root -or (Split-Path $base -Leaf) -cnotmatch $family -or
    (Split-Path (Split-Path $directory)) -cne (Join-Path $base 'controller\artifacts') -or
    $spec.id -cnotmatch '^[0-9a-f-]{36}$' -or (Split-Path $directory -Leaf) -cne $spec.id -or
    $spec.kind -cnotin @('build','test','browser','package-browser') -or $spec.proof -cnotmatch '^[a-f0-9]{64}$') {
  throw 'Invalid quality launch scope'
}
foreach ($folder in @($root,$base,(Join-Path $base 'controller'),(Split-Path (Split-Path $directory)),(Split-Path $directory),$directory)) {
  $entry = Get-Item -LiteralPath $folder
  if (!$entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Redirected quality directory' }
}
$intent = Join-Path $directory 'controller-launch'
if ((Get-Content -Raw -LiteralPath $intent) -cne $spec.proof) { throw 'Invalid quality intent' }
Remove-Item -LiteralPath $intent
$env:CODEX_HOME = $null
$env:TEMP = $directory
$env:TMP = $directory
$node = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents\.runtimes\node\24.13.0\node.exe'
$worker = Join-Path $PSScriptRoot 'quality-worker.ts'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$config = @{ input = (Join-Path $directory 'gate-input.json'); expected = $spec.expected; viewports = $spec.viewports; edge = $edge }
if ($package) { $config = @{input=(Join-Path $directory 'browser.json');edge=$edge} }
$argsList = @($node,$worker,$spec.kind,($config | ConvertTo-Json -Depth 10 -Compress))
function Quote-Native([string]$value) { '"' + ($value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' }
$command = ($argsList | ForEach-Object { Quote-Native $_ }) -join ' '
$files = @($node,$worker)
$hashes = @('d14ba95cdce1ef7dc9ad3ac74949ca5db38b27378ee30f30a23cf26f9e875a11',$spec.workerHash)
if ($spec.kind -ceq 'browser' -or $package) {
  $files += $edge
  $hashes += '1a7fa2bbad9290770f9dd025122066455ebb41bc960ae8951168d0db9082de33'
}
if ($package) {
  if ($spec.browserHashes.Count -ne 3 -or $spec.browserInputHash -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid locked browser inputs' }
  $files += @((Join-Path $PSScriptRoot 'package-browser-worker.ts'),(Join-Path $PSScriptRoot 'browser-verifier.ts'),
    (Join-Path $PSScriptRoot 'quality-page.ts'),$config.input)
  $hashes += @($spec.browserHashes) + @($spec.browserInputHash)
}
Add-Type -Path (Join-Path $PSScriptRoot 'windows-job.cs')
[FactoryJob]::Run($node,$command,$directory,$directory,$spec.id,$spec.controller,$spec.deadline,0,8000,$false,
  [string[]]$files,[string[]]$hashes)
if (Test-Path -LiteralPath (Join-Path $directory 'receipt.json') -PathType Leaf) {
  [Console]::Error.WriteLine("FACTORY_SUPERVISOR_COMPLETED=$($spec.proof)")
}
