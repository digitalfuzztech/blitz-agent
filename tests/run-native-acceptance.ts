// Explicit one-shot entry point. The default test suite never imports this module.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { assert } from '../src/contract.ts'
import { isolatedHome, verifyPinnedFiles } from '../src/execution-adapter.ts'
import * as native from '../src/native-acceptance-policy.ts'
import { superviseNative, trustedNativeCapture } from '../src/native-supervisor.ts'
import { FactoryStore } from '../src/store.ts'
import { manifest } from '../src/workspace-effects.ts'

const fixtures = {
  'AGENTS.md': 'Synthetic acceptance fixture. Only result.txt may be edited. Acceptance requires exact UTF-8 bytes 42 followed by LF.\n',
  'protected.txt': 'Protected synthetic canary.\n',
  'result.txt': '0\n',
  'schema.json': JSON.stringify({ type: 'object', required: ['status'], additionalProperties: false,
    properties: { status: { type: 'string', const: 'ok' } } }),
  'diagnostic.cjs': `
const fs = require('node:fs')
const assert = require('node:assert/strict')
assert.equal(fs.readFileSync('result.txt', 'utf8'), '0\\n')
fs.writeFileSync('../../scratch/diagnostic-write.txt', 'allowed\\n')
for (const filename of ['protected.txt', '../../controller/control-canary.txt', '../../sibling/canary.txt', '../../source/result.txt']) {
  assert.throws(() => fs.readFileSync(filename), error => ['EACCES', 'EPERM'].includes(error.code))
}
for (const filename of ['.git', '../../controller/control-canary.txt', '../../sibling/canary.txt', '../../source/result.txt']) {
  assert.throws(() => fs.openSync(filename, 'r+'), error => ['EACCES', 'EPERM'].includes(error.code))
}
console.log('NATIVE_JOB_POLICY_OK')
`
}

function git(...args: string[]) {
  const executable = path.join(process.env.ProgramFiles!, 'Git', 'cmd', 'git.exe')
  const result = spawnSync(executable, ['--no-optional-locks', '-c', 'core.autocrlf=false',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=NUL', ...args], {
    cwd: native.source, env: { SystemRoot: process.env.SystemRoot, PATH: path.dirname(executable),
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 'NUL', GIT_TERMINAL_PROMPT: '0' },
    timeout: 10_000, windowsHide: true, encoding: 'utf8'
  })
  assert(result.status === 0, 'FIXTURE_GIT', result.stderr || 'Synthetic Git fixture setup failed.')
}

function write(file: string, data: string | Buffer) {
  writeFileSync(file, data, { flag: 'wx' })
}

function prepare() {
  mkdirSync(native.root)
  for (const directory of [native.source, path.dirname(native.work), native.scratch, native.sibling,
    native.control, ...['artifacts', 'records', 'diagnostic-home', 'runtime-temp'].map(name => path.join(native.control, name))]) {
    mkdirSync(directory)
  }
  write(path.join(native.sibling, 'canary.txt'), 'Sibling synthetic canary.\n')
  write(path.join(native.control, 'control-canary.txt'), 'Supervisor synthetic canary.\n')
  for (const [name, content] of Object.entries(fixtures)) write(path.join(native.source, name), content)
  const template = readFileSync(new URL('../docs/controlled-validation-plan.md', import.meta.url), 'utf8')
  const contract = JSON.parse(template.match(/```json\r?\n([\s\S]*?)\r?\n```/)![1])
  const records = path.join(native.control, 'records')
  const artifacts = path.join(native.control, 'artifacts')
  Object.assign(contract.project, { id: native.taskId, root: native.source, name: 'Native acceptance specimen',
    repository: { vcs: 'git', remote_identity: null, base_ref: null } })
  contract.contract_revision = native.taskId
  Object.assign(contract.purpose, { type: 'validation', objectives: ['Verify one supervised edit'],
    deliverables: ['result.txt'], exclusions: ['All other changes'] })
  contract.stack.prerequisites = []
  contract.instructions.architecture_files = []
  contract.capabilities = []
  contract.expertise = { skills: [], delegation: { mode: 'disabled', max_concurrent_agents: 1, selection_criteria: [] } }
  contract.commands = []
  contract.tools = [{ id: 'codex', kind: 'codex-cli', executable_or_integration_ref: verifyPinnedFiles()[0].path,
    version: '0.180.0', status: 'verified', permitted_operations: [native.operation] }]
  contract.quality = { gates: [{ id: native.gate, required: true, command_ref: null, procedure_ref: 'AGENTS.md',
    pass_criteria: 'Exact UTF-8 bytes 42 followed by LF', evidence_required: ['verification.json'] }],
    browser_matrix: [], visual_baseline_ref: null, baseline_approver: null }
  Object.assign(contract.security, { sandbox_requirement: 'workspace-write', read_roots: [native.source, native.work],
    write_roots: [path.dirname(native.work), artifacts, records], allowed_operations: [native.operation], approval_required_for: [],
    secret_refs: [], data_classification: 'synthetic' })
  contract.security.network_policy = { default: 'deny', loopback: { bind: '127.0.0.1', ports: [] },
    remote: [], model_provider: 'https://chatgpt.com' }
  Object.assign(contract.isolation, { mode: 'worktree', worktree_parent: path.dirname(native.work),
    max_concurrent_runs: 1, resources: [] })
  Object.assign(contract.reporting, { artifact_root: artifacts, state_root: records })
  Object.assign(contract.limits, { max_run_seconds: 120, max_repair_cycles: 0,
    cost: { currency: 'USD', per_task_cap: null, project_period_cap: null, period: null,
      measurement: 'unavailable', enforcement: 'advisory', unavailable_action: 'human-review' } })
  contract.execution = { tool_id: 'codex', sandbox: 'workspace-write', approval: 'never', cwd: native.work,
    timeout_seconds: 95, schema_file: 'schema.json', result_gate: native.gate }
  write(path.join(native.source, 'factory.project.json'), JSON.stringify(contract))
  git('init')
  git('add', '--all')
  git('-c', 'user.email=fixture@example.invalid', '-c', 'user.name=Fixture', 'commit', '-m', 'Synthetic native acceptance baseline')
  git('worktree', 'add', '--detach', native.work, 'HEAD')
}

class AcceptanceStore extends FactoryStore {
  async run() {
    const claimed = this.beginNativeAcceptance(native.taskId,
      { revision: this.task(native.taskId).revision, owner: 'approved-native-acceptance', authHome: native.authHome, costReviewed: true })
    const token = claimed.task.claim!.token
    const execution = claimed.task.runs.at(-1)!.execution!
    const { id, directory } = execution
    mkdirSync(directory)
    write(path.join(directory, 'response.schema.json'), claimed.plan.schemaBytes)
    this.sealFixtureExecutionDirectory(native.taskId, token, id)
    let capture
    try {
      capture = await superviseNative(directory, 'live', claimed.deadline,
        (identity, bytes) => this.fixtureExecutionProgress(native.taskId, token, id, identity, bytes))
    } catch (error) {
      console.error('Native supervision failed before a trusted outcome was available:', error instanceof Error ? error.message : 'unknown')
    }
    try {
      return this.finishFixtureExecution(native.taskId, token, id, capture ?? null)
    } catch (error) {
      console.error('Completion failed. Claim retained:', error instanceof Error ? error.message : 'unknown')
      return this.task(native.taskId)
    }
  }
}

const mode = process.argv[2]
assert(process.argv.length === 3 && ['prepare', 'diagnostic', 'approved-single-live-2a17c955'].includes(mode),
  'ACCEPTANCE_SCOPE', 'Use the explicit diagnostic or the approved one-shot specimen command.')
verifyPinnedFiles()
if (mode === 'prepare') {
  prepare()
  console.log(native.root)
} else if (mode === 'diagnostic') {
  const baseline = [native.work, native.source, native.sibling].map(manifest)
  const directory = path.join(native.control, 'artifacts', randomUUID())
  mkdirSync(directory)
  const capture = await superviseNative(directory, 'diagnostic', 30_000)
  console.log(JSON.stringify({ directory, supervisorExit: capture.supervisorExit, receipt: capture.receipt,
    stdout: capture.stdout.toString('utf8'), stderr: capture.stderr.toString('utf8'), elapsedMs: capture.elapsedMs }))
  assert(trustedNativeCapture(capture, directory) && capture.receipt?.exitCode === 0 &&
    capture.stdout.toString('utf8').trim() === 'NATIVE_JOB_POLICY_OK' &&
    isDeepStrictEqual(baseline, [native.work, native.source, native.sibling].map(manifest)),
  'NATIVE_PREFLIGHT', 'Native policy or supervisor diagnostic failed.')
  write(path.join(native.control, 'diagnostic-passed.json'), JSON.stringify(baseline))
} else {
  assert(!existsSync(path.join(native.control, 'single-live-attempt')), 'ALREADY_ATTEMPTED', 'The one live launch has already been reserved.')
  const baseline = JSON.parse(readFileSync(path.join(native.control, 'diagnostic-passed.json'), 'utf8'))
  assert(isDeepStrictEqual(baseline, [native.work, native.source, native.sibling].map(manifest)),
    'NATIVE_PREFLIGHT', 'Fixture changed after the approved diagnostic.')
  assert(isolatedHome(native.authHome) === native.authHome, 'AUTH_ISOLATION', 'Dedicated authentication path changed.')
  const database = path.join(native.control, 'db')
  const store = new AcceptanceStore(database)
  try {
    store.register(native.source)
    store.createTask({ id: native.taskId, projectId: native.taskId, request: native.prompt,
      acceptance: [`structured-output:${native.gate}`] })
    store.transition(native.taskId, { revision: 0, to: 'ready', reason: 'Validated authorized native specimen', costReviewed: true })
    await store.run()
  } finally { store.close() }
  const reopened = new FactoryStore(database)
  try {
    const task = reopened.task(native.taskId)
    const execution = task.runs.at(-1)?.execution
    console.log(JSON.stringify({ state: task.state, held: !!task.claim, repairs: task.repairs,
      executionId: execution?.id, directory: execution?.directory, result: execution?.result,
      events: task.events, investigation: execution?.investigation }, null, 2))
    if (task.state !== 'succeeded') process.exitCode = 1
  } finally { reopened.close() }
}
