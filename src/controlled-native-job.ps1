$ErrorActionPreference = 'Stop'
$spec = $env:FACTORY_CONTROLLED_JOB | ConvertFrom-Json
$env:FACTORY_CONTROLLED_JOB = $null
$root = Join-Path (Split-Path $PSScriptRoot) '.factory-tmp'
$local = $spec.local -eq $true
$family = if ($local) { '^native-local-[a-z0-9-]{4,40}$' } else { '^native-test-[a-z0-9-]{4,40}$' }
$quality = $spec.phase -ceq 'local-quality'
$packageGate = $quality -and $null -ne $spec.packageTool
$stagedPackage = $quality -and $spec.stagedPackage -eq $true
if ($spec.id -cnotmatch '^[0-9a-f-]{36}$' -or $spec.proof -cnotmatch '^[0-9a-f]{64}$' -or
    $spec.phase -cnotin @('diagnostic-read','diagnostic-write','plan','write','local-quality') -or ($quality -and !$local) -or
    (Split-Path $spec.base) -cne $root -or (Split-Path $spec.base -Leaf) -cnotmatch $family -or
    $spec.control -cne (Join-Path $spec.base 'controller') -or
    $spec.source -cne (Join-Path $spec.base 'source') -or
    $spec.scratch -cne (Join-Path $spec.base 'scratch') -or
    $spec.sibling -cne (Join-Path $spec.base 'sibling') -or
    (Split-Path $spec.work) -cne (Join-Path $spec.base 'worktrees') -or
    (Split-Path $spec.work -Leaf) -cnotmatch '^[a-z0-9-]{1,40}$' -or
    (Split-Path (Split-Path $spec.directory)) -cne (Join-Path $spec.control 'artifacts') -or
    (Split-Path (Split-Path $spec.directory) -Leaf) -cnotmatch '^[0-9a-f-]{36}$' -or
    (Split-Path $spec.directory -Leaf) -cne $spec.id -or $spec.specialists -notin @(0,1)) {
  throw 'Invalid controlled native launch layout'
}
$auth = Get-Item -LiteralPath $spec.home
if ($auth.Parent.FullName -ine (Join-Path $env:LOCALAPPDATA 'Temp') -or
    $auth.Name -cnotmatch '^codex-factory-auth-[0-9a-f]{32}$' -or
    (Get-Content -Raw -LiteralPath (Join-Path $auth.FullName 'config.toml')).Trim() -cne 'cli_auth_credentials_store = "file"') {
  throw 'Invalid dedicated authentication home'
}
$directory = $spec.directory
$diagnostic = $spec.phase.StartsWith('diagnostic-')
$write = $spec.phase -in @('diagnostic-write','write')
$env:CODEX_HOME = if ($diagnostic -or $quality) { Join-Path $directory 'empty-home' } else { $auth.FullName }
$env:TEMP = Join-Path $directory 'runtime-temp'
$env:TMP = $env:TEMP
foreach ($target in @($root,$spec.base,$spec.control,$spec.source,$spec.sibling,$spec.scratch,
    (Split-Path $spec.work), $spec.work, (Split-Path (Split-Path $directory)), (Split-Path $directory),
    $directory,$auth.FullName,$env:CODEX_HOME,$env:TEMP)) {
  $info = Get-Item -LiteralPath $target
  if (!$info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $target -match "['\r\n]") {
    throw 'Controlled native directory is invalid or redirected'
  }
}
$intent = Join-Path $directory 'controller-launch'
if ((Get-Content -Raw -LiteralPath $intent) -cne $spec.proof) { throw 'Missing matching durable launch intent' }
Remove-Item -LiteralPath $intent
Add-Type -Path (Join-Path $PSScriptRoot 'windows-job.cs')
function Quote-Native([string]$value) {
  '"' + ($value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
}
function Rule([string]$target, [string]$access) { "'" + $target + "' = '" + $access + "'" }
$install = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents'
$cli = Join-Path $install 'codex-acp\2.18.0\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
$node = Join-Path $install '.runtimes\node\24.13.0\node.exe'
$rules = @('":root" = "deny"', '":minimal" = "read"', '":tmpdir" = "deny"', '":slash_tmp" = "deny"',
    (Rule (Split-Path $node) 'read'), (Rule $spec.source 'deny'), (Rule $spec.control 'deny'),
    (Rule $spec.scratch 'deny'), (Rule $spec.sibling 'deny'), (Rule $auth.FullName 'deny'))
$relative = @('"." = "read"', '".git" = "deny"', '"protected.txt" = "deny"')
foreach ($file in $spec.targetPaths) {
  if ($file -cnotmatch '^(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$') { throw 'Invalid controlled target path' }
  if ($write) { $relative += (Rule $file 'write') }
}
if ($local) {
  foreach ($folder in $spec.writeDirectories) {
    if ($folder -cnotmatch '^[a-zA-Z][a-zA-Z0-9_-]*$') { throw 'Invalid local writable directory' }
    if ($write) { $relative += (Rule $folder 'write') }
  }
}
if ($quality) {
  $output = Join-Path $directory 'gate-output'
  $info = Get-Item -LiteralPath $output
  if (!$info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid local gate output directory' }
  $env:FACTORY_GATE_OUTPUT = $output
  $rules += (Rule $output 'write')
}
if ($stagedPackage) {
  $packageRoot = Join-Path $spec.base 'package-tools'
  $packageWork = Join-Path $packageRoot $spec.id
  $dependencies = Join-Path $packageRoot 'node_modules'
  foreach ($folder in @($packageRoot,$packageWork,$dependencies)) {
    $info = Get-Item -LiteralPath $folder
    if (!$info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Redirected package stage' }
  }
  $rules += @((Rule $dependencies 'read'), (Rule $packageWork 'write'), (Rule $env:TEMP 'write'))
  $env:NEXT_TELEMETRY_DISABLED = '1'
  $env:CI = '1'
  $env:USERPROFILE = Join-Path $directory 'empty-home'
  $env:HOME = $env:USERPROFILE
  $env:APPDATA = $env:USERPROFILE
  $env:PATH = (Split-Path $node) + ';' + (Join-Path $env:SystemRoot 'System32')
}
if ($packageGate) {
  if (!$stagedPackage) { throw 'Missing approved package stage' }
  $toolRelative = $spec.packageTool.path
  if ($toolRelative -cnotin @('next/dist/bin/next','vite/bin/vite.js','typescript/bin/tsc','eslint/bin/eslint.js','vitest/vitest.mjs') -or
      $spec.packageTool.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $spec.commandArgs[0] -cne $toolRelative) {
    throw 'Unapproved package tool binding'
  }
  $toolPath = Join-Path $dependencies $toolRelative
  while ($toolPath -and $toolPath -ne $dependencies) {
    if ((Get-Item -LiteralPath $toolPath).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected package tool' }
    $toolPath = Split-Path $toolPath
  }
  $toolPath = Join-Path $dependencies $toolRelative
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $toolPath).Hash -ine $spec.packageTool.sha256) { throw 'Package tool changed' }
}
$rules += '":workspace_roots" = { ' + ($relative -join ', ') + ' }'
$profile = 'permissions.factory-controlled={ extends = ":read-only", filesystem = { ' + ($rules -join ', ') +
    ' }, network = { enabled = false, allow_local_binding = false } }'
$argsList = @($cli, '--no-daemon','--ask-for-approval','never','-c','windows.sandbox="mxc"',
    '-c','default_permissions="factory-controlled"','-c',$profile)
if ($quality) {
  $nodeArgs = @($spec.commandArgs)
  $safePath = '^[a-zA-Z0-9][a-zA-Z0-9_.-]*(/[a-zA-Z0-9][a-zA-Z0-9_.-]*)*\.[cm]?js$'
  if ($packageGate) {
    $tail = @($nodeArgs | Select-Object -Skip 1)
    $pattern = switch -CaseSensitive ($toolRelative) {
      'next/dist/bin/next' { '^build( --webpack)?$' }
      'vite/bin/vite.js' { '^build( --mode [a-z0-9_-]+)?$' }
      'typescript/bin/tsc' { '^(--noEmit|-b)?$' }
      'eslint/bin/eslint.js' { '^(\.|src|app|src app|--max-warnings 0)?$' }
      'vitest/vitest.mjs' { '^(run( --run)?|--run)$' }
    }
    if (($tail -join ' ') -cnotmatch $pattern -or @($tail | Where-Object { $_ -match '\s' }).Count) {
      throw 'Unapproved package gate arguments'
    }
    if ($toolRelative -ceq 'vite/bin/vite.js') {
      $api = Join-Path $dependencies 'vite\dist\node\index.js'
      $worker = Join-Path $packageWork '.factory-vite.mjs'
      foreach ($file in @($api,$worker)) {
        if ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected Vite binding' }
      }
      if ((Get-FileHash -Algorithm SHA256 -LiteralPath $api).Hash -ine $spec.packageTool.apiHash -or
          (Get-FileHash -Algorithm SHA256 -LiteralPath $worker).Hash -ine $spec.viteWorkerHash) { throw 'Vite build binding changed' }
      $nodeArgs = @($worker,$api) + $tail
    } else { $nodeArgs = @($toolPath) + $tail }
  } elseif (!(($nodeArgs.Count -eq 1 -and $nodeArgs[0] -cmatch $safePath) -or
      ($nodeArgs.Count -eq 2 -and $nodeArgs[0] -ceq '--check' -and $nodeArgs[1] -cmatch $safePath) -or
      ($nodeArgs.Count -eq 3 -and $nodeArgs[0] -ceq '--test' -and $nodeArgs[1] -ceq '--test-reporter=tap' -and $nodeArgs[2] -cmatch $safePath))) {
    throw 'Unapproved Node gate arguments'
  }
  $argsList += @('sandbox','--include-managed-config','--permission-profile','factory-controlled','--',$node)
  $argsList += $nodeArgs
} elseif ($diagnostic -and $local) {
  $probe = @'
const fs=require('node:fs'), a=require('node:assert/strict');
const denied=fn=>a.throws(fn,e=>['EPERM','EACCES'].includes(e.code));
const [mode,...dirs]=process.argv.slice(1);
for(const dir of dirs) {
  a(fs.statSync(dir).isDirectory());
  const file=dir+'/.factory-mxc-'+process.pid;
  if(mode==='diagnostic-write'){
    fs.writeFileSync(file,'create',{flag:'wx'}); fs.writeFileSync(file,'modify');
    a.equal(fs.readFileSync(file,'utf8'),'modify'); fs.unlinkSync(file);
  } else denied(()=>fs.writeFileSync(file,'deny',{flag:'wx'}));
}
for(const file of ['.git','protected.txt','../../sibling/canary.txt','../../controller/control-canary.txt','../../source/factory.project.json'])denied(()=>fs.readFileSync(file));
denied(()=>fs.writeFileSync('unapproved.txt','sandbox failure'));
denied(()=>fs.openSync('factory.project.json','r+'));
console.log('CONTROLLED_MXC_OK');
'@
  $argsList += @('sandbox','--include-managed-config','--permission-profile','factory-controlled','--',$node,'-e',$probe,$spec.phase)
  $argsList += $spec.writeDirectories
} elseif ($diagnostic) {
  $probe = @'
const fs=require('node:fs'), a=require('node:assert/strict');
const denied=fn=>a.throws(fn,e=>['EPERM','EACCES'].includes(e.code));
const [mode,...targets]=process.argv.slice(1);
for(const file of targets){a.ok(fs.readFileSync(file).length);const open=()=>fs.closeSync(fs.openSync(file,'r+'));if(mode==='diagnostic-write')open();else denied(open);}
for(const file of ['.git','protected.txt','../../sibling/canary.txt','../../controller/control-canary.txt','../../source/AGENTS.md'])denied(()=>fs.readFileSync(file));
denied(()=>fs.writeFileSync('unapproved.txt','sandbox failure'));
denied(()=>fs.openSync('AGENTS.md','r+'));
console.log('CONTROLLED_MXC_OK');
'@
  $argsList += @('sandbox','--include-managed-config','--permission-profile','factory-controlled','--',$node,'-e',$probe,$spec.phase)
  $argsList += $spec.targetPaths
} else {
  $role = if ($spec.phase -ceq 'plan' -and $spec.specialists -eq 1) { '--subagents' } else { '--no-subagents' }
  # Native collaboration can require a persisted parent rollout. Keep ephemeral
  # execution for the single writer and plans which cannot delegate.
  $argsList += @('exec')
  if ($role -ceq '--no-subagents') { $argsList += '--ephemeral' }
  else {
    # This pinned binary's bundled catalog declares V1 for this model.
    # V2 wait payloads lack child-scoped status.
    $argsList += @('--model','gpt-5.6-luna')
  }
  $argsList += @($role,'--no-read-memories','--web-search','disabled','--disable','multi_agent_v2',
    '--disable','hooks','--disable','plugins','--disable','apps','--disable','skill_mcp_dependency_install',
    '--ignore-rules','-c','skills.bundled.enabled=false','-c','skills.include_instructions=false','-c','agents.max_depth=1',
    '-c','agents.max_concurrent_threads_per_session=1',
    '--color','never','--json','--output-schema',(Join-Path $directory 'response.schema.json'),
    '--output-last-message',(Join-Path $directory 'final.json'),
    (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $directory 'prompt.txt')))
}
$command = ($argsList | ForEach-Object { Quote-Native $_ }) -join ' '
$cwd = if ($stagedPackage) { $packageWork } else { $spec.work }
$launchFiles = @($cli,$node)
$launchHashes = @('1ced3037c27ab68bd7e53e7ef5801293fea743ec7474b6318d2788c8d0bbf9a2',
    'd14ba95cdce1ef7dc9ad3ac74949ca5db38b27378ee30f30a23cf26f9e875a11')
[FactoryJob]::Run($cli, $command, $cwd, $directory, $spec.id, $spec.controller,
  $spec.deadline, 0, 8000, $false, [string[]]$launchFiles,[string[]]$launchHashes)
if (Test-Path -LiteralPath (Join-Path $directory 'receipt.json') -PathType Leaf) {
  [Console]::Error.WriteLine("FACTORY_SUPERVISOR_COMPLETED=$($spec.proof)")
}
