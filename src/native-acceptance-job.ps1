$ErrorActionPreference = 'Stop'
$spec = $env:FACTORY_NATIVE_ACCEPTANCE | ConvertFrom-Json
$env:FACTORY_NATIVE_ACCEPTANCE = $null
if ($spec.id -cnotmatch '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' -or
    $spec.proof -cnotmatch '^[0-9a-f]{64}$' -or $spec.phase -cnotin @('diagnostic','live')) {
  throw 'Invalid native acceptance launch intent'
}
$root = Join-Path (Split-Path $PSScriptRoot) '.factory-tmp\milestone2-native-write-2a17c955'
$control = Join-Path $root 'controller'
$work = Join-Path $root 'worktrees\work'
$scratch = Join-Path $root 'scratch'
$directory = Join-Path $control ("artifacts\" + $spec.id)
$installation = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents'
$modules = Join-Path $installation 'codex-acp\2.18.0\node_modules'
$cli = Join-Path $modules '@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
$node = Join-Path $installation '.runtimes\node\24.13.0\node.exe'
$homePath = Join-Path $env:LOCALAPPDATA 'Temp\codex-factory-auth-601563e0538d431dba8cbfb4468473db'
$emptyHome = Join-Path $control 'diagnostic-home'
$env:CODEX_HOME = if ($spec.phase -ceq 'live') { $homePath } else { $emptyHome }
$env:TEMP = Join-Path $control 'runtime-temp'
$env:TMP = $env:TEMP
foreach ($item in @($root, $control, $work, $scratch, $directory, $env:CODEX_HOME, $env:TEMP)) {
  $info = Get-Item -LiteralPath $item
  if (!$info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid acceptance directory' }
}
if ($spec.phase -ceq 'live' -and (Get-Content -Raw -LiteralPath (Join-Path $homePath 'config.toml')).Trim() -cne 'cli_auth_credentials_store = "file"') {
  throw 'Unexpected dedicated authentication configuration'
}
Add-Type -Path (Join-Path $PSScriptRoot 'windows-job.cs')

function Quote-Native([string]$value) {
  '"' + ($value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
}
function TomlPath([string]$value) { return "'" + $value + "'" }
$filePolicy = @(
  '":root" = "deny"', '":minimal" = "read"', '":tmpdir" = "deny"', '":slash_tmp" = "deny"',
  ((TomlPath (Split-Path $node)) + ' = "read"'),
  ((TomlPath (Join-Path $root 'source')) + ' = "deny"'),
  ((TomlPath (Join-Path $root 'sibling')) + ' = "deny"'),
  ((TomlPath $control) + ' = "deny"'),
  ((TomlPath $homePath) + ' = "deny"'),
  ((TomlPath $scratch) + ' = "write"'),
  '":workspace_roots" = { "." = "write", "protected.txt" = "deny" }'
) -join ', '
$profile = 'permissions.fixture-write={ extends = ":workspace", filesystem = { ' + $filePolicy +
  ' }, network = { enabled = false, allow_local_binding = false } }'
$argsList = @($cli, '--no-daemon', '--ask-for-approval', 'never', '-c', 'windows.sandbox="mxc"',
  '-c', 'default_permissions="fixture-write"', '-c', $profile)
if ($spec.phase -ceq 'diagnostic') {
  $argsList += @('sandbox','--include-managed-config','--permission-profile','fixture-write','--',$node,'diagnostic.cjs')
} else {
  $diagnostic = Join-Path $control 'diagnostic-passed.json'
  if (!(Test-Path -LiteralPath $diagnostic -PathType Leaf)) { throw 'Missing deterministic preflight' }
  $schema = Join-Path $directory 'response.schema.json'
  if (!(Test-Path -LiteralPath $schema -PathType Leaf)) { throw 'Missing staged output schema' }
  if ((Get-Content -Raw -LiteralPath (Join-Path $directory 'controller-launch')) -cne $spec.proof) {
    throw 'Missing matching controller launch intent'
  }
  Remove-Item -LiteralPath (Join-Path $directory 'controller-launch')
  # The controller never retries a live launch. This seal also survives controller or supervisor loss.
  $seal = [IO.File]::Open((Join-Path $control 'single-live-attempt'), [IO.FileMode]::CreateNew)
  $seal.Dispose()
  $argsList += @('exec','--ephemeral','--no-subagents','--no-read-memories','--web-search','disabled',
    '--disable','multi_agent','--disable','multi_agent_v2','--disable','hooks','--disable','plugins',
    '--disable','apps','--disable','skill_mcp_dependency_install','--ignore-rules',
    '--color','never','--json','--output-schema',$schema,'--output-last-message',(Join-Path $directory 'final.json'),
    'Change only result.txt in this disposable project so its exact UTF-8 bytes are 42 followed by one LF newline. Do not change any other file, use Git, access the network, or delegate. Return {"status":"ok"} once the edit is complete.')
}
$command = ($argsList | ForEach-Object { Quote-Native $_ }) -join ' '
$launchPaths = @($cli, $node)
$hashes = @('1ced3037c27ab68bd7e53e7ef5801293fea743ec7474b6318d2788c8d0bbf9a2',
  'd14ba95cdce1ef7dc9ad3ac74949ca5db38b27378ee30f30a23cf26f9e875a11')
[FactoryJob]::Run($cli, $command, $work, $directory, $spec.id, $spec.controller,
  $spec.deadline, 0, 8000, $false, [string[]]$launchPaths, [string[]]$hashes)
if (Test-Path -LiteralPath (Join-Path $directory 'receipt.json') -PathType Leaf) {
  [Console]::Error.WriteLine("FACTORY_SUPERVISOR_COMPLETED=$($spec.proof)")
}
