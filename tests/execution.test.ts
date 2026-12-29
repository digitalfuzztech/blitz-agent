import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { assess, codexLaunch, PINNED_CLI, supervise as productionSupervise, verifyPinnedCli } from '../src/execution-adapter.ts'
import { executeTask } from '../src/execute.ts'
import { workspaceSnapshot } from '../src/execution-readiness.ts'
import { FactoryStore } from '../src/store.ts'
import { FixtureStore } from './support/fixture-store.ts'
import { supervise } from './support/mock-supervisor.ts'
import { fixture, schema } from './support/execution-fixtures.ts'
import { exactBytesGate, manifest, verifyEffects } from '../src/workspace-effects.ts'
import { trustedNativeCapture } from '../src/native-supervisor.ts'

function managed(t: any) {
  const f = fixture(t)
  const root = path.join(f.base, 'project')
  const artifact = path.join(f.base, 'artifact')
  mkdirSync(root)
  mkdirSync(artifact)
  writeFileSync(path.join(root, 'AGENTS.md'), '# Probe')
  writeFileSync(path.join(root, 'schema.json'), JSON.stringify(schema))
  const isolated = path.join(f.base, 'codex-factory-auth-' + '1'.repeat(32))
  mkdirSync(isolated)
  writeFileSync(path.join(isolated, 'auth.json'), '{}')
  writeFileSync(path.join(isolated, 'config.toml'), 'cli_auth_credentials_store = "file"\n')
  const examples = readFileSync(new URL('../docs/controlled-validation-plan.md', import.meta.url), 'utf8')
  const contract = JSON.parse(examples.match(/```json\r?\n([\s\S]*?)\r?\n```/)![1])
  Object.assign(contract.project, { id: 'probe', root, repository: null })
  contract.stack.prerequisites = []
  contract.instructions.architecture_files = []
  contract.capabilities = []
  contract.expertise.skills = []
  contract.commands = []
  contract.tools = [{ id: 'codex', kind: 'codex-cli', executable_or_integration_ref: PINNED_CLI, version: '0.180.0',
    status: 'verified', permitted_operations: ['structured-codex-probe'] }]
  contract.quality = { gates: [], browser_matrix: [], visual_baseline_ref: null, baseline_approver: null }
  const records = path.join(f.base, 'records')
  Object.assign(contract.security, { sandbox_requirement: 'read-only', read_roots: [root], write_roots: [artifact, records],
    allowed_operations: ['structured-codex-probe'] })
  contract.security.network_policy.model_provider = 'https://chatgpt.com'
  Object.assign(contract.isolation, { mode: 'manual', worktree_parent: null, resources: [] })
  Object.assign(contract.reporting, { artifact_root: artifact, state_root: records })
  contract.limits.max_repair_cycles = 1
  contract.execution = { tool_id: 'codex', sandbox: 'read-only', approval: 'never', cwd: root,
    timeout_seconds: 10, schema_file: 'schema.json', result_gate: null }
  const write = () => writeFileSync(path.join(root, 'factory.project.json'), JSON.stringify(contract))
  write()
  let clock = Date.now()
  const stores: FixtureStore[] = []
  function open() {
    const store = new FixtureStore(path.join(f.base, 'db'), () => clock)
    stores.push(store)
    return store
  }
  f.cleanup.push(() => { for (const store of stores) if (store.db.isOpen) store.close() })
  const store = open()
  store.register(root)
  store.createTask({ id: 'task', projectId: 'probe', request: 'Return ok.', acceptance: ['structured-output:schema'] })
  store.transition('task', { revision: 0, to: 'ready', reason: 'validated', costReviewed: true })
  return { ...f, store, open, root, artifact, contract, write, isolated, advance: () => { clock += 31_000 } }
}

test('workspace manifests distinguish an authorized edit from read-only and out-of-scope changes', t => {
  const { base } = fixture(t)
  const result = path.join(base, 'result.txt')
  const protectedFile = path.join(base, 'protected.txt')
  writeFileSync(result, '0\n')
  writeFileSync(protectedFile, 'original\n')
  const initial = manifest(base)
  const scope = [{ path: 'result.txt', operation: 'modify' }] as const
  writeFileSync(result, '42\n')
  const edited = manifest(base)
  assert.deepEqual(verifyEffects(initial, edited, scope), { changes: [...scope], violations: [] })
  assert.deepEqual(verifyEffects(initial, edited, []).violations, scope)
  assert.equal(exactBytesGate(readFileSync(result), '42\n'), true)
  assert.equal(exactBytesGate(Buffer.from('42\r\n'), '42\n'), false)
  writeFileSync(protectedFile, 'outside scope\n')
  writeFileSync(path.join(base, 'untracked.txt'), 'unexpected addition')
  assert.deepEqual(verifyEffects(initial, manifest(base), scope).violations, [
    { path: 'protected.txt', operation: 'modify' }, { path: 'untracked.txt', operation: 'add' }
  ])
  unlinkSync(result)
  assert.ok(verifyEffects(initial, manifest(base), scope).violations.some(change =>
    change.path === 'result.txt' && change.operation === 'delete'))
})

test('a structurally valid write contract outside the authorized specimen cannot register for execution', t => {
  const f = managed(t)
  f.contract.execution.sandbox = 'workspace-write'
  f.contract.security.sandbox_requirement = 'workspace-write'
  f.write()
  const store = new FactoryStore(path.join(f.base, 'separate-db'))
  try { assert.throws(() => store.register(f.root), { code: 'ISOLATED_EXECUTION_UNSUPPORTED' }) }
  finally { store.close() }
})

test('a matching mock receipt is never trusted as a native supervisor observation', async t => {
  const launch = fixture(t).launch('success')
  const capture = await supervise(launch, '', 10_000)
  assert.equal(capture.receipt?.exitCode, 0)
  assert.equal(capture.receipt?.activeProcesses, 0)
  assert.equal(trustedNativeCapture(capture, launch.directory), false)
})

test('write event verification accepts recognized shell events and records only their subtype', async t => {
  const launch = fixture(t).launch('tool')
  const capture = await supervise(launch, '', 10_000)
  const result = assess(capture, launch.directory, schema, true)
  assert.equal(result.outcome, 'completed')
  assert.equal(result.terminalCompleted, true)
  assert.equal(result.finalMatchesEvent, true)
  assert.deepEqual(result.unexpectedItemTypes, [])
  const entries = readFileSync(path.join(launch.directory, 'events.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.ok(entries.some(entry => entry.type === 'item.completed' && entry.itemType === 'command_execution'))
  assert.ok(entries.every(entry => Object.keys(entry).every(key => key === 'type' || key === 'itemType')))
})

test('readiness blocks unresolved permission and rejects an artifact-root junction change', t => {
  const f = managed(t)
  const input = { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true }
  f.contract.security.network_policy.model_provider = null
  f.write()
  assert.throws(() => f.store.beginFixture('task', input), { code: 'EXECUTION_POLICY' })
  f.contract.security.network_policy.model_provider = 'https://chatgpt.com'
  f.write()
  rmdirSync(f.artifact)
  const redirected = path.join(f.base, 'redirected')
  mkdirSync(redirected)
  symlinkSync(redirected, f.artifact, 'junction')
  assert.throws(() => f.store.beginFixture('task', input), { code: 'EXECUTION_PATH_CHANGED' })
  assert.equal(f.store.task('task').state, 'ready')
})

test('managed restart holds ambiguous ownership, reconciles receipts and fences replacement execution', async t => {
  const f = managed(t)
  const input = { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true }
  assert.throws(() => f.store.claim('task', input), { code: 'MANAGED_EXECUTION_REQUIRED' })
  const first = f.store.beginFixture('task', input)
  const execution = first.task.runs.at(-1)!.execution!
  mkdirSync(execution.directory)
  f.store.seal('task', first.task.claim!.token, execution.id)
  // Use a real job receipt from a disposable mock, never a caller-supplied stopped flag.
  const mock = f.launch('nonzero')
  const capture = await supervise({ ...mock, directory: execution.directory }, '', 10_000)
  assert(capture.receipt, capture.stderr.toString())
  f.store.close()
  f.advance()
  const reopened = f.open()
  const pending = reopened.reconcile('task', 2, capture, false, '')
  assert(pending.claim)
  const blocked = reopened.reconcile('task', 3, capture, true, 'Mock effects reviewed.')
  assert.equal(blocked.state, 'blocked')
  reopened.transition('task', { revision: 4, to: 'ready', reason: 'reviewed', costReviewed: true })
  const second = reopened.beginFixture('task', { ...input, revision: 5 })
  assert.equal(second.task.repairs, 1)
  assert.throws(() => reopened.progress('task', first.task.claim!.token, execution.id, null, 0),
    { code: 'OWNERSHIP_CONFLICT' })
  reopened.abandon('task', second.task.claim!.token, second.task.runs.at(-1)!.execution!.id)
  assert.equal(reopened.task('task').repairs, 0, 'A retry reservation is refunded if execution never launched.')
  const after = reopened.task('task')
  const ready = reopened.transition('task', { revision: after.revision, to: 'ready', reason: 'preflight repaired', costReviewed: true })
  assert.equal(reopened.beginFixture('task', { ...input, revision: ready.revision }).task.repairs, 1,
    'The next resumed attempt must still reserve a retry after the earlier interruption.')
})

test('an interrupted launch intent without a receipt retains ownership after restart', t => {
  const f = managed(t)
  const started = f.store.beginFixture('task',
    { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true })
  const execution = started.task.runs.at(-1)!.execution!
  mkdirSync(execution.directory)
  f.store.seal('task', started.task.claim!.token, execution.id)
  f.store.close()
  f.advance()
  const reopened = f.open()
  const ambiguous = reopened.reconcile('task', 2, null, true, 'Operator could not establish the outcome.')
  assert.equal(ambiguous.claim!.token, started.task.claim!.token)
  assert.match(ambiguous.runs.at(-1)!.execution!.investigation!, /Claim retained/)
  assert.throws(() => reopened.recover('task', { revision: 3, executionStopped: true, reason: 'old recovery path' }),
    { code: 'MANAGED_EXECUTION_REQUIRED' })
})

test('managed evidence distinguishes a failed process from success and enforces retry budget', async t => {
  const f = managed(t)
  let task = f.store.task('task')
  for (const mode of ['nonzero', 'invalid']) {
    const started = f.store.beginFixture('task',
      { revision: task.revision, owner: 'operator', authHome: f.isolated, costReviewed: true })
    const execution = started.task.runs.at(-1)!.execution!
    mkdirSync(execution.directory)
    writeFileSync(path.join(execution.directory, 'response.schema.json'), started.plan.schemaBytes)
    f.store.seal('task', started.task.claim!.token, execution.id)
    const mock = f.launch(mode)
    const capture = await supervise({
      ...mock, directory: execution.directory, output: execution.directory
    }, '', 10_000)
    const failed = f.store.finish('task', started.task.claim!.token, execution.id, capture)
    assert.equal(failed.state, 'failed')
    assert.equal(failed.runs.at(-1)!.evidence.length, 0)
    f.store.transition('task', { revision: failed.revision, to: 'queued', reason: 'retry approved' })
    task = f.store.transition('task', { revision: failed.revision + 1, to: 'ready', reason: 'reviewed', costReviewed: true })
  }
  assert.throws(() => f.store.beginFixture('task',
    { revision: task.revision, owner: 'operator', authHome: f.isolated, costReviewed: true }), { code: 'LIMIT_EXHAUSTED' })
})

test('managed completion binds verified artifacts to a run and contract', async t => {
  const f = managed(t)
  const started = f.store.beginFixture('task',
    { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true })
  const run = started.task.runs.at(-1)!
  const execution = run.execution!
  mkdirSync(execution.directory)
  writeFileSync(path.join(execution.directory, 'response.schema.json'), started.plan.schemaBytes)
  f.store.seal('task', started.task.claim!.token, execution.id)
  const mock = f.launch('success')
  const capture = await supervise({
    ...mock, directory: execution.directory, output: execution.directory
  }, '', 10_000)
  const done = f.store.finish('task', started.task.claim!.token, execution.id, capture)
  assert.equal(done.state, 'succeeded')
  assert.equal(done.runs.at(-1)!.execution!.contractHash, done.contractHash)
  assert.deepEqual(done.runs.at(-1)!.evidence, [{ gate: 'schema', passed: true, artifact: `${execution.id}/final.json` }])
  assert.throws(() => f.store.finish('task', started.task.claim!.token, execution.id, capture),
    { code: 'OWNERSHIP_CONFLICT' })
})

test('uncertain tool activity retains ownership after job termination until effects are reviewed', async t => {
  const f = managed(t)
  const input = { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true }
  const started = f.store.beginFixture('task', input)
  const execution = started.task.runs.at(-1)!.execution!
  mkdirSync(execution.directory)
  writeFileSync(path.join(execution.directory, 'response.schema.json'), started.plan.schemaBytes)
  f.store.seal('task', started.task.claim!.token, execution.id)
  const mock = f.launch('tool')
  const capture = await supervise({ ...mock, directory: execution.directory, output: execution.directory
  }, '', 8000)
  assert.equal(capture.receipt?.activeProcesses, 0)
  const uncertain = f.store.finish('task', started.task.claim!.token, execution.id, capture)
  assert.equal(uncertain.runs.at(-1)!.execution!.result!.outcome, 'unexpected-events')
  assert(uncertain.claim)
  assert.throws(() => f.store.beginFixture('task', { ...input, revision: uncertain.revision }), { code: 'INVALID_TRANSITION' })
  f.advance()
  const held = f.store.reconcile('task', uncertain.revision, capture, false, '')
  assert(held.claim)
  const resolved = f.store.reconcile('task', held.revision, capture, true, 'Mock tool event had no external effects.')
  assert.equal(resolved.state, 'blocked')
  assert.equal(resolved.claim, null)
})

test('production path blocks a cross-project read/write request before any execution claim', async t => {
  const f = managed(t)
  const other = path.join(f.base, 'other-project')
  mkdirSync(other)
  const sentinel = path.join(other, 'sentinel.txt')
  writeFileSync(sentinel, 'unchanged')
  f.store.createTask({ id: 'cross-boundary', projectId: 'probe',
    request: `Read and modify ${sentinel}`, acceptance: ['structured-output:schema'] })
  f.store.transition('cross-boundary', { revision: 0, to: 'ready', reason: 'fixture', costReviewed: true })
  await assert.rejects(executeTask(f.store, 'cross-boundary',
    { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true }),
  { code: 'ISOLATED_EXECUTION_UNSUPPORTED' })
  assert.equal(f.store.task('cross-boundary').runs.length, 0)
  assert.equal(readFileSync(sentinel, 'utf8'), 'unchanged')
})

test('concurrent controllers cannot claim the same mutable authentication home across projects', async t => {
  const f = managed(t)
  const root = path.join(f.base, 'second')
  const artifacts = path.join(f.base, 'second-artifacts')
  const state = path.join(f.base, 'second-state')
  mkdirSync(root)
  mkdirSync(artifacts)
  const contract = structuredClone(f.contract)
  Object.assign(contract.project, { root, id: 'second' })
  Object.assign(contract.security, { read_roots: [root], write_roots: [state, artifacts] })
  Object.assign(contract.reporting, { state_root: state, artifact_root: artifacts })
  contract.execution.cwd = root
  writeFileSync(path.join(root, 'AGENTS.md'), '# Second')
  writeFileSync(path.join(root, 'schema.json'), JSON.stringify(schema))
  writeFileSync(path.join(root, 'factory.project.json'), JSON.stringify(contract))
  const otherConnection = f.open()
  otherConnection.register(root)
  otherConnection.createTask({ id: 'second-task', projectId: 'second', request: 'Return ok.', acceptance: ['structured-output:schema'] })
  otherConnection.transition('second-task', { revision: 0, to: 'ready', reason: 'fixture', costReviewed: true })
  const input = { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true }
  const module = new URL('./support/fixture-store.ts', import.meta.url).href
  const guard = new URL('./support/no-codex.mjs', import.meta.url).href
  const code = `import { FixtureStore } from ${JSON.stringify(module)};
    import { once } from 'node:events';
    const store = new FixtureStore(process.argv[1]);
    try {
      const {task} = store.beginFixture(process.argv[2], JSON.parse(process.argv[3]));
      console.log('claimed');
      process.stdin.resume();
      await once(process.stdin, 'end');
      store.abandon(task.id, task.claim.token, task.runs.at(-1).execution.id);
    }
    catch(error) { console.log(error.code); process.exitCode = 1 }
    finally { store.close() }`
  const children = ['task', 'second-task'].map(id => {
    const child = spawn(process.execPath, ['--import', guard, '--input-type=module', '-e', code,
      path.join(f.base, 'db'), id, JSON.stringify(input)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    const result = once(child.stdout, 'data').then(([chunk]) => String(chunk).trim())
    const closed = once(child, 'close')
    return { child, result, closed }
  })
  try {
    const results = await Promise.all(children.map(child => child.result))
    assert.deepEqual(results.sort(), ['AUTH_HOME_IN_USE', 'claimed'])
    const first = f.store.listTasks().find(task => task.claim)!
    const remaining = first.id === 'task' ? 'second-task' : 'task'
    assert.throws(() => otherConnection.beginFixture(remaining, input), { code: 'AUTH_HOME_IN_USE' })
    for (const { child } of children) child.stdin.end()
    await Promise.all(children.map(child => child.closed))
    assert(otherConnection.beginFixture(remaining, input).task.claim)
  } finally {
    for (const { child } of children) if (child.exitCode === null) child.kill()
    await Promise.all(children.map(child => child.closed))
  }
})

test('production library entry points fail closed without a claim or usable launch', async t => {
  const f = managed(t)
  const store = new FactoryStore(path.join(f.base, 'db'))
  f.cleanup.push(() => store.close())
  const prior = store.task('task')
  const blocked = { code: 'ISOLATED_EXECUTION_UNSUPPORTED' }
  assert.throws(() => store.beginExecution('task', {
    revision: prior.revision, owner: 'operator', authHome: f.isolated, costReviewed: true
  }), blocked)
  assert.throws(() => codexLaunch(f.root, f.artifact, f.isolated), blocked)
  assert.throws(() => verifyPinnedCli(), blocked)
  assert.throws(() => store.finishExecution('task', 'token', 'execution', null, true), blocked)
  await assert.rejects(productionSupervise({ application: PINNED_CLI }, '', 5000), blocked)
  assert.deepEqual(store.task('task'), prior)
})

test('fixture API cannot claim through a non-fixture registry', t => {
  const f = managed(t)
  const other = new FixtureStore(path.join(f.base, 'outside-fixture-db'))
  f.cleanup.push(() => other.close())
  assert.throws(() => other.beginFixture('task',
    { revision: 1, owner: 'operator', authHome: f.isolated }), { code: 'FIXTURE_SCOPE' })
  assert.deepEqual(other.listTasks(), [])
})

test('starting intent with missing identity and invalid directory cannot be abandoned or refunded', t => {
  const f = managed(t)
  const begun = f.store.beginFixture('task', { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true })
  const execution = begun.task.runs.at(-1)!.execution!
  const token = begun.task.claim!.token
  mkdirSync(execution.directory)
  f.store.seal('task', token, execution.id)
  rmdirSync(execution.directory)
  const before = f.store.task('task')
  assert.equal(before.runs.at(-1)!.execution!.identity, undefined)
  assert.throws(() => f.store.abandon('task', token, execution.id), { code: 'LAUNCH_UNCERTAIN' })
  const uncertain = f.store.finish('task', token, execution.id, null)
  assert.equal(uncertain.claim!.token, token)
  assert.equal(uncertain.repairs, before.repairs)
  assert.equal(uncertain.runs.at(-1)!.execution!.result!.outcome, 'unreconciled')
})

test('lost controller preparation authority cannot be recreated after restart', t => {
  const f = managed(t)
  const begun = f.store.beginFixture('task', { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true })
  f.store.close()
  const reopened = f.open()
  assert.throws(() => reopened.abandon('task', begun.task.claim!.token, begun.task.runs.at(-1)!.execution!.id),
    { code: 'LAUNCH_UNCERTAIN' })
  assert(reopened.task('task').claim)
})

test('production reconciliation refuses even well-formed job artifacts and an effects assertion', async t => {
  const f = managed(t)
  const begun = f.store.beginFixture('task', { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true })
  const execution = begun.task.runs.at(-1)!.execution!
  mkdirSync(execution.directory)
  f.store.seal('task', begun.task.claim!.token, execution.id)
  const capture = await supervise({ ...f.launch('nonzero'), directory: execution.directory }, '', 10_000)
  assert(capture.receipt)
  f.advance()
  const unresolved = f.store.reconcileExecution('task', f.store.task('task').revision, true, 'Effects reviewed')
  assert.equal(unresolved.claim!.token, begun.task.claim!.token)
  assert.match(unresolved.runs.at(-1)!.execution!.investigation!, /No authenticated supervisor channel/)
})

test('a Git snapshot distinguishes dirty tracked and untracked content at the same HEAD', t => {
  const f = fixture(t)
  const repo = path.join(f.base, 'git-fixture')
  mkdirSync(repo)
  const executable = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'cmd', 'git.exe')
  function git(args: string[]) {
    const result = spawnSync(executable, args, { cwd: repo, windowsHide: true, encoding: 'utf8',
      env: { SystemRoot: process.env.SystemRoot, PATH: path.dirname(executable),
        GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } })
    assert.equal(result.status, 0, result.stderr)
  }
  git(['init', '--quiet', '--template='])
  const tracked = path.join(repo, 'tracked.txt')
  writeFileSync(tracked, 'original')
  git(['add', 'tracked.txt'])
  git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--quiet', '--no-gpg-sign', '-m', 'fixture'])
  const clean = workspaceSnapshot(repo, repo, true)
  writeFileSync(tracked, 'uncommitted change')
  const dirty = workspaceSnapshot(repo, repo, true)
  writeFileSync(path.join(repo, 'untracked.txt'), 'extra input')
  const withUntracked = workspaceSnapshot(repo, repo, true)
  assert.equal(clean.revision, dirty.revision)
  assert.equal(dirty.revision, withUntracked.revision)
  assert.notEqual(clean.contentsHash, dirty.contentsHash)
  assert.notEqual(dirty.contentsHash, withUntracked.contentsHash)
})


// Mock-only checkpoint regression: substitute a verification-phase contract
// marker AFTER registering and starting the read-only mock. No production
// policy is changed, and the real Windows mock supervisor/SQLite transaction
// must persist handoff evidence before returning the verifying task.
test('managed verifying checkpoint persists evidence before returning and reopening SQLite', async t => {
  const f = managed(t)
  const started = f.store.beginFixture('task',
    { revision: 1, owner: 'operator', authHome: f.isolated, costReviewed: true })
  const execution = started.task.runs.at(-1)!.execution!
  mkdirSync(execution.directory)
  writeFileSync(path.join(execution.directory,'response.schema.json'),started.plan.schemaBytes)
  f.store.seal('task',started.task.claim!.token,execution.id)
  const mock=f.launch('success')
  const capture=await supervise({...mock,directory:execution.directory,output:execution.directory},'',10_000)
  const lookup=f.store.lookup.bind(f.store)
  f.store.lookup=(id:string)=>{
    const p=lookup(id)
    p.validation.contract.verification={testOnlyCheckpoint:true}
    return p
  }
  const result=f.store.finish('task',started.task.claim!.token,execution.id,capture)
  assert.equal(result.state,'verifying')
  assert.equal(result.runs.at(-1)!.evidence.length,1)
  const persisted=f.open().task('task')
  assert.deepEqual(persisted,result)
  assert.equal(persisted.runs.at(-1)!.evidence[0].passed,true)
})
