import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { checkSchema, contractSchema } from './schema.ts'

export class FactoryError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export function assert(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new FactoryError(code, message)
}

export function identifier(value: unknown): asserts value is string {
  assert(typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value),
    'INVALID_ID', 'Use 1–80 lowercase letters, numbers, underscores or hyphens for IDs.')
}

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

function pathKey(value: string) {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

export function contains(parent: string, child: string) {
  const relative = path.relative(pathKey(parent), pathKey(child))
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' &&
    !relative.startsWith('..' + path.sep))
}

export function overlaps(a: string, b: string) {
  return contains(a, b) || contains(b, a)
}

export function canonical(value: string, allowMissing = false): string {
  assert(path.isAbsolute(value) && !value.includes('\0') &&
    (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(value) &&
      !value.slice(2).includes(':') && !/[. ](?:[\\/]|$)/.test(value.replace(/(?:^|[\\/])\.{1,2}(?=[\\/]|$)/g, ''))),
  'UNSAFE_PATH', `Expected an absolute local path: ${value}`)
  const normalized = path.resolve(value)
  try {
    return realpathSync.native(normalized)
  } catch (error) {
    if (!allowMissing || !missing(error)) throw error
    try {
      lstatSync(normalized)
      throw new FactoryError('UNSAFE_PATH', `Dangling link: ${normalized}`)
    } catch (probe) {
      if (!missing(probe)) throw probe
    }
    const parent = path.dirname(normalized)
    if (parent === normalized) throw error
    const existing = canonical(parent, true)
    return path.join(existing, path.basename(normalized))
  }
}

export type ContractResult = {
  status: 'valid' | 'invalid' | 'incomplete'
  errors: string[]
  blockers: string[]
  contract?: any
  hash?: string
  roots?: string[]
}

export function loadContract(root: string): ContractResult {
  const errors: string[] = []
  const blockers: string[] = []
  let contract: any
  let hash: string | undefined
  const roots: string[] = []
  const result = (): ContractResult => ({
    status: errors.length ? 'invalid' : blockers.length ? 'incomplete' : 'valid',
    errors, blockers, contract, hash, roots
  })
  try {
    root = canonical(root)
    const file = path.join(root, 'factory.project.json')
    const actual = canonical(file)
    assert(contains(root, actual), 'UNSAFE_PATH', 'Contract resolves outside the project.')
    assert(statSync(actual).isFile(), 'INVALID_CONTRACT', 'Contract must be a regular file.')
    const bytes = readFileSync(actual)
    contract = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
    hash = createHash('sha256').update(bytes).digest('hex')
    errors.push(...checkSchema(contract, contractSchema))
  } catch (error) {
    if (missing(error)) blockers.push('Add factory.project.json to the project root.')
    else errors.push((error as Error).message)
    return result()
  }
  if (errors.length) return result()

  const inspect = (operation: () => void) => {
    try { operation() } catch (error) { errors.push((error as Error).message) }
  }
  function localRef(ref: string, required: boolean, kind: 'file' | 'directory' | 'either' = 'file') {
    inspect(() => {
      const relative = ref.split('#')[0]
      assert(relative && !path.isAbsolute(relative) && !/[\\:]|\0/.test(relative.replaceAll('\\', '/')) &&
        !relative.split(/[\\/]/).includes('..'), 'UNSAFE_PATH', `Unsafe project reference: ${ref}`)
      const target = canonical(path.resolve(root, relative.replaceAll('\\', '/')), true)
      assert(contains(root, target), 'UNSAFE_PATH', `Reference escapes the project: ${ref}`)
      try {
        const entry = statSync(target)
        assert(kind === 'either' || (kind === 'file' ? entry.isFile() : entry.isDirectory()),
          'INVALID_REFERENCE', `Incorrect type for project reference: ${ref}`)
      } catch (error) {
        if (!missing(error)) throw error
        if (required) blockers.push(`Missing project reference: ${ref}`)
      }
    })
  }
  inspect(() => {
    identifier(contract.project.id)
    const declared = canonical(contract.project.root, true)
    assert(contains(root, declared) && contains(declared, root), 'ROOT_MISMATCH',
      'project.root must resolve to the registered directory.')
  })
  for (const entries of [contract.capabilities, contract.tools, contract.expertise.skills,
    contract.commands, contract.quality.gates]) {
    const ids = new Set()
    for (const entry of entries) inspect(() => {
      identifier(entry.id)
      assert(!ids.has(entry.id), 'DUPLICATE_ID', `Duplicate contract ID within a group: ${entry.id}`)
      ids.add(entry.id)
    })
  }
  if (contract.stack.status === 'undecided') blockers.push('Resolve the technology stack.')
  if (contract.expertise.delegation.mode === 'disabled' && contract.expertise.delegation.max_concurrent_agents !== 1) {
    errors.push('Disabled delegation permits only the orchestrator.')
  }
  if (/danger.full.access|unrestricted|bypass.approval/i.test(contract.security.sandbox_requirement)) {
    errors.push('Declare a bounded sandbox requirement.')
  }
  const approvals = new Set(contract.security.approval_required_for.map((operation: string) => operation.trim().toLowerCase()))
  if (contract.security.allowed_operations.some((operation: string) => approvals.has(operation.trim().toLowerCase()))) {
    errors.push('An operation cannot be both directly allowed and explicitly approval-gated.')
  }
  if (!contract.instructions.project_files.length) blockers.push('Declare at least one project instruction file.')
  for (const ref of [...contract.instructions.project_files, ...contract.instructions.architecture_files]) {
    localRef(ref, true)
  }
  for (const capability of contract.capabilities) {
    if (capability.status === 'verified') {
      if (!capability.evidence_ref || !capability.verification_date) {
        errors.push(`Verified capability requires evidence and date: ${capability.id}`)
      } else {
        const date = capability.verification_date
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
            new Date(date).toISOString().slice(0, 10) !== date) errors.push(`Invalid verification date: ${date}`)
      }
    } else if (capability.required) blockers.push(`Verify capability: ${capability.id}`)
  }
  for (const skill of contract.expertise.skills) {
    if (skill.required && !contract.skill_catalogue?.some((item: any) => item.id === skill.id && item.status === 'approved')) {
      blockers.push(`Verify required skill through an approved catalogue: ${skill.id}`)
    }
  }
  const commands = new Map<string, any>(contract.commands.map((command: any) => [command.id, command]))
  for (const command of contract.commands) {
    localRef(command.cwd, true, 'directory')
    if (command.timeout_seconds > contract.limits.max_run_seconds) {
      errors.push(`Command timeout exceeds run budget: ${command.id}`)
    }
    if (/[\\/]/.test(command.executable)) localRef(command.executable, true)
    else if (!/^[a-z0-9_.-]+$/i.test(command.executable) || /^\.{1,2}$/.test(command.executable)) {
      errors.push(`Command executable must be a name or relative file: ${command.id}`)
    }
    if (command.args.some((arg: string) => arg.includes('\0'))) errors.push(`NUL in command args: ${command.id}`)
  }
  for (const gate of contract.quality.gates) {
    if ((gate.command_ref === null) === (gate.procedure_ref === null)) {
      errors.push(`Gate must declare exactly one command or procedure: ${gate.id}`)
    }
    if (gate.command_ref && !commands.has(gate.command_ref)) errors.push(`Unknown gate command: ${gate.command_ref}`)
    if (gate.procedure_ref) localRef(gate.procedure_ref, gate.required)
    if (gate.required && !gate.evidence_required.length) errors.push(`Required gate needs evidence: ${gate.id}`)
  }
  if (contract.quality.visual_baseline_ref) {
    localRef(contract.quality.visual_baseline_ref, true, 'either')
    if (!contract.quality.baseline_approver) blockers.push('Assign a visual baseline approver.')
  }
  for (const value of [...contract.security.read_roots, ...contract.security.write_roots,
    contract.reporting.state_root, contract.reporting.artifact_root,
    ...[contract.isolation.worktree_parent].filter(Boolean)]) inspect(() => {
      const resolved = canonical(value, true)
      assert(path.dirname(resolved) !== resolved, 'UNSAFE_PATH', `Volume root is too broad: ${value}`)
      roots.push(resolved)
    })
  inspect(() => {
    const state = canonical(contract.reporting.state_root, true)
    const artifacts = canonical(contract.reporting.artifact_root, true)
    assert(!overlaps(state, artifacts) && !overlaps(state, root) && !overlaps(artifacts, root),
      'UNSAFE_PATH', 'Project, state and artifact directories must be disjoint.')
    const writable = contract.security.write_roots.map((value: string) => canonical(value, true))
    for (const target of [state, artifacts]) assert(writable.some((dir: string) => contains(dir, target)),
      'INVALID_PERMISSION', 'State and artifact roots must be within declared write roots.')
    if (contract.isolation.mode === 'worktree' && !contract.isolation.worktree_parent) {
      blockers.push('Select an authorized worktree parent.')
    }
    if (contract.isolation.mode === 'worktree' && !contract.project.repository) blockers.push('Identify the Git repository.')
    if (contract.isolation.worktree_parent) {
      const parent = canonical(contract.isolation.worktree_parent, true)
      assert(![root, state, artifacts].some(other => overlaps(parent, other)) &&
        writable.some((dir: string) => contains(dir, parent)), 'UNSAFE_PATH',
      'Worktree parent must be isolated and covered by write permission.')
    }
    if (contract.isolation.mode === 'worktree') assert(!writable.some((dir: string) => overlaps(dir, root)),
      'INVALID_PERMISSION', 'Worktree policy must keep the source checkout read-only.')
  })
  const cost = contract.limits.cost
  if (!/^[A-Z]{3}$/.test(cost.currency)) errors.push('Use a three-letter uppercase cost currency.')
  if (cost.project_period_cap !== null && !cost.period) errors.push('Project cost cap requires a period.')
  if (cost.enforcement === 'hard' && cost.measurement !== 'measured') errors.push('Hard caps require measured usage.')
  if (cost.enforcement === 'hard') blockers.push('Verify hard cap enforcement before execution.')
  if (cost.measurement === 'unavailable' && cost.unavailable_action === 'block') blockers.push('Cost measurement is required.')
  return result()
}
