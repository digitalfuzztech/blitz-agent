import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { assert, canonical, contains } from './contract.ts'
import { digest, PINNED_CLI, PINNED_VERSION } from './execution-adapter.ts'
import { operation as writeOperation, requireNativeSpecimen } from './native-acceptance-policy.ts'
import { operation as controlledOperation, controlledLayout } from './controlled-policy.ts'
import { localOperation } from './local-development.ts'

function directory(value: string) {
  const resolved = canonical(value)
  const stat = statSync(resolved, { bigint: true })
  assert(stat.isDirectory(), 'EXECUTION_PATH', `Expected an existing directory: ${value}`)
  return { path: resolved, identity: `${stat.dev}:${stat.ino}` }
}

function outputSchema(value: any, depth = 0): void {
  assert(value && typeof value === 'object' && !Array.isArray(value) && depth < 20,
    'OUTPUT_SCHEMA', 'Use a bounded JSON Schema object.')
  const keys = ['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const',
    'anyOf', 'minimum', 'maximum', 'minLength', 'description', 'title', '$schema']
  assert(Object.keys(value).every(key => keys.includes(key)), 'OUTPUT_SCHEMA', 'Unsupported output-schema keyword.')
  if (value.anyOf !== undefined) {
    assert(Array.isArray(value.anyOf) && value.anyOf.length && (Object.keys(value).every(key =>
      ['anyOf', 'description', 'title'].includes(key))), 'OUTPUT_SCHEMA', 'anyOf must be a standalone alternative.')
    for (const child of value.anyOf) outputSchema(child, depth + 1)
    return
  }
  assert(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'].includes(value.type),
    'OUTPUT_SCHEMA', 'Each output-schema node must declare a supported type.')
  assert(value.const === undefined || value.const === null || ['string', 'boolean', 'number'].includes(typeof value.const),
    'OUTPUT_SCHEMA', 'Only scalar const values are supported.')
  assert(value.enum === undefined || Array.isArray(value.enum) && value.enum.length &&
    value.enum.every((member: unknown) => member === null || ['string', 'boolean', 'number'].includes(typeof member)),
  'OUTPUT_SCHEMA', 'Only scalar enum values are supported.')
  for (const key of ['minimum', 'maximum', 'minLength']) if (value[key] !== undefined) {
    assert(typeof value[key] === 'number' && Number.isFinite(value[key]) &&
      (key === 'minLength' ? value.type === 'string' && Number.isSafeInteger(value[key]) && value[key] >= 0 :
        ['number', 'integer'].includes(value.type)), 'OUTPUT_SCHEMA', `Invalid ${key} constraint.`)
  }
  if (value.type !== 'object') assert(['properties', 'required', 'additionalProperties'].every(key => value[key] === undefined),
    'OUTPUT_SCHEMA', 'Object constraints require an object.')
  if (value.type !== 'array') assert(value.items === undefined, 'OUTPUT_SCHEMA', 'Items require an array.')
  if (value.type === 'object') {
    assert(value.properties && typeof value.properties === 'object' && !Array.isArray(value.properties) &&
      Array.isArray(value.required) && value.additionalProperties === false &&
      value.required.length === Object.keys(value.properties).length &&
      new Set(value.required).size === value.required.length &&
      value.required.every((key: unknown) => typeof key === 'string' && Object.hasOwn(value.properties, key)),
    'OUTPUT_SCHEMA', 'Use strict object schemas with all properties required.')
    for (const child of Object.values(value.properties)) outputSchema(child, depth + 1)
  }
  if (value.type === 'array') outputSchema(value.items, depth + 1)
}

export function executionConfiguration(root: string, contract: any) {
  const config = contract.execution
  assert(config, 'EXECUTION_NOT_CONFIGURED', 'Add an explicit project execution configuration.')
  const writableExecution = config.sandbox === 'workspace-write'
  const layout = contract.controlled_native && writableExecution ? controlledLayout(root, contract) : null
  if (writableExecution && !layout) requireNativeSpecimen(root, contract)
  const operation = layout ? (layout.writeDirectories.length ? localOperation : controlledOperation) : writableExecution ? writeOperation : 'structured-codex-probe'
  const binding = contract.tools.find((tool: any) => tool.id === config.tool_id)
  assert(binding?.kind === 'codex-cli' && binding.status === 'verified' && binding.version === PINNED_VERSION &&
    binding.executable_or_integration_ref === PINNED_CLI && binding.permitted_operations.includes(operation),
  'EXECUTION_BINDING', 'Bind the verified pinned version of Codex to the structured probe operation.')
  assert(contract.security.sandbox_requirement === config.sandbox &&
    config.approval === 'never' && contract.security.allowed_operations.includes(operation) &&
    !contract.security.approval_required_for.includes(operation),
  'EXECUTION_POLICY', 'Execution must match the explicit bounded sandbox and never-approve policy.')
  assert(contract.security.network_policy.model_provider === 'https://chatgpt.com' &&
    contract.security.network_policy.remote.length === 0 && contract.security.secret_refs.length === 0,
  'EXECUTION_POLICY', 'The probe requires the standard ChatGPT provider and no project secrets or remote integrations.')
  assert(contract.stack.prerequisites.length === 0, 'EXECUTION_PREREQUISITES',
    'This adapter only supports self-contained probes. Declared project prerequisites need a verified runner.')
  assert(config.timeout_seconds <= contract.limits.max_run_seconds &&
    (operation===localOperation || config.timeout_seconds<=300), 'EXECUTION_BUDGET', 'Execution timeout exceeds this adapter budget.')
  const source = directory(root)
  const cwd = directory(config.cwd)
  const artifacts = directory(contract.reporting.artifact_root)
  const state = canonical(contract.reporting.state_root, true)
  const worktree = contract.isolation.worktree_parent ? canonical(contract.isolation.worktree_parent, true) : null
  assert(contract.isolation.mode === 'manual' ? cwd.path === source.path :
    contract.isolation.mode === 'worktree' && worktree && cwd.path !== worktree && contains(worktree, cwd.path),
  'EXECUTION_PATH', 'Use the project directory for a manual probe or a registered worktree beneath its approved parent.')
  assert(!existsSync(path.join(source.path, '.codex')) && !existsSync(path.join(cwd.path, '.codex')),
    'EXECUTION_POLICY', 'The isolated probe cannot load project-local Codex configuration.')
  const workspace = workspaceSnapshot(source.path, cwd.path, contract.isolation.mode === 'worktree' ||
    contract.project.repository?.vcs === 'git')
  const ceilings = [artifacts.path, state, ...(worktree ? [worktree] : [])]
  const writable = contract.security.write_roots.map((entry: string) => canonical(entry, true))
  assert(writable.every((entry: string) => ceilings.some(ceiling => contains(ceiling, entry))) &&
    writable.some((entry: string) => contains(entry, artifacts.path)) &&
    contract.security.read_roots.some((entry: string) => contains(canonical(entry, true), cwd.path)),
  'EXECUTION_PATH', 'The execution and writable roots must stay within their declared project allocations.')
  const required = contract.quality.gates.filter((gate: any) => gate.required)
  assert(layout ? required.some((gate: any) => gate.id === config.result_gate &&
    (gate.command_ref === null || contract.verification)) :
    config.result_gate === null ? required.length === 0 :
    required.length === 1 && required[0].id === config.result_gate && required[0].command_ref === null,
  'EXECUTION_GATES', 'Only an explicitly bound structured-output procedure is supported by the probe adapter.')
  assert(typeof config.schema_file === 'string' && /^[a-z0-9][a-z0-9_.-]*\.json$/i.test(config.schema_file),
    'OUTPUT_SCHEMA', 'Specify a JSON schema filename at the project root.')
  const file = path.join(source.path, config.schema_file)
  const info = lstatSync(file)
  assert(info.isFile() && info.nlink === 1 && info.size <= 64 * 1024 && contains(source.path, canonical(file)),
    'OUTPUT_SCHEMA', 'Output schema must be a small regular project file.')
  const schemaBytes = readFileSync(file)
  const schema = JSON.parse(schemaBytes.toString('utf8'))
  outputSchema(schema)
  assert(schema.type === 'object', 'OUTPUT_SCHEMA', 'Structured output root must be an object.')
  const snapshot = { source, cwd, artifacts, state, worktree, writable,
    readable: contract.security.read_roots.map((entry: string) => canonical(entry, true)),
    schemaHash: digest(schemaBytes) }
  return { config, snapshot, schema, schemaBytes, ...workspace, policy: operation, layout }
}

export { requireIsolatedExecution } from './execution-policy.ts'

export function workspaceSnapshot(source: string, cwd: string, needed: boolean) {
  if (!needed && !existsSync(path.join(cwd, '.git'))) {
    const files: string[] = []
    function walk(relative: string) {
      for (const entry of readdirSync(path.join(cwd, relative), { withFileTypes: true })) {
        const child = path.join(relative, entry.name)
        assert(files.length < 512 && child.split(path.sep).length < 32,
          'WORKSPACE_CONTENTS', 'Probe workspace exceeds snapshot limits.')
        if (entry.isDirectory()) walk(child)
        else files.push(child)
      }
    }
    walk('')
    return { revision: null, contentsHash: hashWorkspace(cwd, files) }
  }
  const git = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'cmd', 'git.exe')
  assert(existsSync(git), 'GIT_VERIFICATION', 'The known Windows Git installation is required to verify this worktree.')
  const env = { SystemRoot: process.env.SystemRoot, PATH: path.dirname(git),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 'NUL', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }
  function query(dir: string, args: string[], trim = true) {
    const result = spawnSync(git, ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
      cwd: dir, env, timeout: 3000, windowsHide: true, encoding: 'utf8', maxBuffer: 128 * 1024
    })
    assert(result.status === 0, 'GIT_VERIFICATION', 'Unable to identify the registered Git worktree.')
    return trim ? result.stdout.trim() : result.stdout
  }
  assert(canonical(query(cwd, ['rev-parse', '--show-toplevel'])) === cwd, 'GIT_VERIFICATION',
    'Execution directory must be a Git worktree root.')
  if (source !== cwd) assert(
    canonical(query(source, ['rev-parse', '--path-format=absolute', '--git-common-dir'])) ===
    canonical(query(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'])),
  'GIT_VERIFICATION', 'The worktree does not belong to the registered project.')
  const head = query(cwd, ['rev-parse', '--verify', 'HEAD'])
  assert(/^[0-9a-f]{40,64}$/.test(head), 'GIT_VERIFICATION', 'Invalid Git HEAD identity.')
  const files = query(cwd, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], false).split('\0').filter(Boolean)
  return { revision: head, contentsHash: hashWorkspace(cwd, files) }
}

function hashWorkspace(cwd: string, files: string[]) {
  assert(files.length <= 512, 'WORKSPACE_CONTENTS', 'Probe workspace exceeds the 512-file snapshot limit.')
  let size = 0
  const entries = [...new Set(files)].sort().map(relative => {
    assert(!path.isAbsolute(relative) && !/[:\0]/.test(relative) && !relative.split(/[\\/]/).includes('..'),
      'WORKSPACE_CONTENTS', 'Unsafe worktree path.')
    const file = path.join(cwd, relative)
    let info
    try { info = lstatSync(file) } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [relative, null]
      throw error
    }
    assert(info.isFile() && info.nlink === 1 && contains(cwd, canonical(file)), 'WORKSPACE_CONTENTS',
      `Worktree snapshot requires ordinary contained files: ${relative}`)
    size += info.size
    assert(size <= 32 * 1024 * 1024, 'WORKSPACE_CONTENTS', 'Probe workspace exceeds the 32 MiB snapshot limit.')
    return [relative, digest(readFileSync(file))]
  })
  return digest(JSON.stringify(entries))
}
