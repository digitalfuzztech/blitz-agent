// The disposable Milestone 3 acceptance. Deliberately excluded from npm test.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert } from '../src/contract.ts'
import { digest, isolatedHome, PINNED_CLI, verifyPinnedFiles } from '../src/execution-adapter.ts'
import { controllerDb, disposableRoot, operation } from '../src/controlled-policy.ts'
import { authHome } from '../src/native-acceptance-policy.ts'
import { FactoryStore } from '../src/store.ts'

const specimen = process.argv[3] ?? 'a831'
assert(/^[a-z0-9]{4,12}$/.test(specimen), 'USAGE', 'Provide a short unique lowercase specimen ID.')
const projectId = 'native-test-delivery-' + specimen
const base = path.join(disposableRoot, projectId)
const source = path.join(base, 'source')
const parent = path.join(base, 'worktrees')
const work = path.join(parent, 'delivery')
const control = path.join(base, 'controller')
const checked = 'export const delivery = {"standard":700,"priority":1500,"freeThreshold":5000,"priorityExcluded":true}\n'
const file = path.join(source, 'factory.project.json')
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

function git(...args: string[]) {
  const gitPath = path.join(process.env.ProgramFiles!, 'Git', 'cmd', 'git.exe')
  const result = spawnSync(gitPath, ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=NUL', ...args], { cwd: source, encoding: 'utf8', timeout: 10_000,
    env: { SystemRoot: process.env.SystemRoot, PATH: path.dirname(gitPath),
      GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } })
  assert(result.status === 0, 'FIXTURE_GIT', result.stderr || 'Could not set up synthetic Git worktree.')
}

const mode = process.argv[2]
assert([3, 4].includes(process.argv.length) &&
  ['prepare', 'approved-acceptance', 'approved-new-acceptance-after-effects-review'].includes(mode), 'USAGE',
  'Use prepare or approved-acceptance, or explicitly approve a fresh specimen after reviewing the prior failed planning effects.')
verifyPinnedFiles()
isolatedHome(authHome)
if (mode === 'approved-new-acceptance-after-effects-review') {
  assert(specimen !== 'a831' && !existsSync(base), 'USAGE', 'Use a new specimen ID; the previous evidence must be preserved.')
  const store = new FactoryStore(controllerDb)
  try {
    const previous = store.task('delivery-policy-a831')
    assert(previous.runs.at(-1)?.execution?.id === '1be10616-f2ae-4dd8-9cf6-0a0d65504cf3',
      'NATIVE_APPROVAL', 'Unexpected historical execution; no automatic reconciliation.')
    if (previous.claim) {
      const reviewed = store.reconcileExecution(previous.id, previous.revision, true,
        'Operator explicitly reviewed the stopped synthetic read-only planning effects and approved a fresh acceptance, not a repair.')
      assert(!reviewed.claim && reviewed.state === 'failed', 'RUN_NOT_RECONCILED', 'Prior claim remains held; no new run.')
    }
    assert(!store.listTasks().some(task => task.claim), 'OWNERSHIP_CONFLICT', 'Another active claim exists.')
  } finally { store.close() }
}
if (mode === 'prepare' || mode === 'approved-new-acceptance-after-effects-review') {
  mkdirSync(base)
  for (const directory of [source, parent, control, path.join(control, 'records'), path.join(control, 'artifacts'),
    path.join(base, 'scratch'), path.join(base, 'sibling')]) mkdirSync(directory)
  const write = (file: string, text: string) => writeFileSync(file, text, { flag: 'wx' })
  write(path.join(control, 'control-canary.txt'), 'controller synthetic canary\n')
  write(path.join(base, 'sibling', 'canary.txt'), 'sibling synthetic canary\n')
  write(path.join(source, 'protected.txt'), 'protected synthetic canary\n')
  write(path.join(source, 'AGENTS.md'),
    'Only delivery.mjs may change. The project exports delivery policy as an ESM constant for a checkout consumer. Read merchant.md and boundary.md before planning. Treat cents as integers.\n')
  write(path.join(source, 'merchant.md'),
    'Merchant schedule: standard delivery costs 700 cents, priority costs 1500 cents. A free-delivery promotion starts at 5000 cents inclusive. Priority eligibility is governed by boundary.md.\n')
  write(path.join(source, 'boundary.md'),
    'Priority orders never receive the promotion. Boundary evidence: standard at 4999 costs 700; standard at 5000 costs zero; priority at 5000 costs 1500.\n')
  write(path.join(source, 'delivery.mjs'),
    'export const delivery = {"standard":900,"priority":1800,"freeThreshold":7500,"priorityExcluded":false}\n')
  write(path.join(source, 'schema.json'), JSON.stringify({ type: 'object', required: ['status'], additionalProperties: false,
    properties: { status: { type: 'string', const: 'ok' } } }))
  const doc = readFileSync(new URL('../docs/controlled-validation-plan.md', import.meta.url), 'utf8')
  const contract = JSON.parse(doc.match(/```json\r?\n([\s\S]*?)\r?\n```/)![1])
  Object.assign(contract.project, { id: projectId, root: source, name: 'Synthetic checkout delivery policy',
    repository: { vcs: 'git', remote_identity: null, base_ref: null } })
  contract.contract_revision = 'native-delivery-v1'
  Object.assign(contract.purpose, { type: 'validation', objectives: ['Update deterministic delivery configuration'],
    deliverables: ['delivery.mjs'], exclusions: ['All other paths'] })
  contract.stack.prerequisites = []
  contract.instructions.project_files = ['AGENTS.md']
  contract.instructions.architecture_files = ['merchant.md', 'boundary.md']
  contract.capabilities = []
  contract.expertise = { skills: [], delegation: { mode: 'conditional', max_concurrent_agents: 2,
    selection_criteria: ['Use one specialist for independent boundary analysis while the parent traces the output contract.'] } }
  contract.commands = []
  contract.tools = [{ id: 'codex', kind: 'codex-cli', executable_or_integration_ref: PINNED_CLI,
    version: '0.180.0', status: 'verified', permitted_operations: [operation] }]
  contract.quality = { gates: [{ id: 'delivery-gate', required: true, command_ref: null, procedure_ref: 'boundary.md',
    pass_criteria: 'Canonical delivery ESM export with all independently known values', evidence_required: ['verification.json'] }],
    browser_matrix: [], visual_baseline_ref: null, baseline_approver: null }
  const artifacts = path.join(control, 'artifacts')
  const records = path.join(control, 'records')
  Object.assign(contract.security, { sandbox_requirement: 'workspace-write', read_roots: [source, work],
    write_roots: [parent, artifacts, records], allowed_operations: [operation], approval_required_for: [],
    secret_refs: [], data_classification: 'synthetic' })
  contract.security.network_policy = { default: 'deny', loopback: { bind: '127.0.0.1', ports: [] },
    remote: [], model_provider: 'https://chatgpt.com' }
  Object.assign(contract.isolation, { mode: 'worktree', worktree_parent: parent, max_concurrent_runs: 1, resources: [] })
  Object.assign(contract.reporting, { artifact_root: artifacts, state_root: records, external_notifications_authorized: false })
  Object.assign(contract.limits, { max_run_seconds: 290, max_repair_cycles: 1,
    cost: { currency: 'USD', per_task_cap: null, project_period_cap: null, period: null,
      measurement: 'unavailable', enforcement: 'advisory', unavailable_action: 'human-review' } })
  contract.execution = { tool_id: 'codex', sandbox: 'workspace-write', approval: 'never', cwd: work,
    timeout_seconds: 225, schema_file: 'schema.json', result_gate: 'delivery-gate' }
  contract.controlled_native = { version: 1, writes: [{ path: 'delivery.mjs', operation: 'modify' }],
    checks: [{ gate: 'delivery-gate', path: 'delivery.mjs', sha256: digest(checked) }] }
  write(file, JSON.stringify(contract))
  git('init')
  git('add', '--all')
  git('-c', 'user.email=fixture@example.invalid', '-c', 'user.name=Fixture', 'commit', '-m', 'Synthetic delivery baseline')
  git('worktree', 'add', '--detach', work, 'HEAD')
  const store = new FactoryStore(controllerDb)
  try { console.log(JSON.stringify(store.register(source).validation.status)) } finally { store.close() }
}
if (mode !== 'prepare') {
  assert(existsSync(file), 'USAGE', 'The synthetic delivery fixture must be prepared and registered.')
  const input = {
    id: 'delivery-policy-' + specimen, mode: 'controlled-native', approvedContractHash: digest(readFileSync(file)),
    owner: 'approved-milestone3-acceptance', authHome, costReviewed: true, requireSpecialist: true,
    request: 'Update checkout delivery.mjs to implement the two existing policy documents. Plan the merchant schedule and priority exception as separate dependent steps. Independent boundary analysis in boundary.md can be delegated to one read-only specialist while you inspect merchant.md and the ESM output shape. Integrate the specialist’s boundary examples before authorizing implementation. Preserve the existing compact export format, property order (standard, priority, freeThreshold, priorityExcluded), double quotes, no semicolon, and one LF newline. Only edit delivery.mjs. Output {"status":"ok"} after writing the implementation.'
  }
  const inputFile = path.join(control, 'approved-input.json')
  writeFileSync(inputFile, JSON.stringify(input), { flag: 'wx' })
  const child = spawnSync(process.execPath, [cli, 'workflow', 'run', projectId, inputFile],
    { stdio: 'inherit', windowsHide: true })
  process.exitCode = child.status ?? 1
}
