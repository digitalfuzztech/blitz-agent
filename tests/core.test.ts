import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { FactoryStore } from '../src/store.ts'
import { loadContract } from '../src/contract.ts'
import { checkSchema, contractSchema } from '../src/schema.ts'

const examples = [...readFileSync(new URL('../docs/controlled-validation-plan.md', import.meta.url), 'utf8')
  .matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map(match => JSON.parse(match[1]))

function fixture(t: any) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'factory-core-'))
  const state = path.join(base, 'store')
  let now = Date.now()
  const stores: FactoryStore[] = []
  function open() {
    const store = new FactoryStore(state, () => now)
    stores.push(store)
    return store
  }
  t.after(() => {
    for (const store of stores) {
      if (store.db.isOpen) store.close()
    }
    rmSync(base, { recursive: true })
  })
  function project(id: string, template = 0) {
    const root = path.join(base, id)
    mkdirSync(root)
    writeFileSync(path.join(root, 'AGENTS.md'), '# Fixture\n')
    const contract = structuredClone(examples[template])
    Object.assign(contract.project, { id, root })
    contract.instructions.architecture_files = []
    contract.capabilities = []
    contract.expertise.skills = []
    contract.quality = { gates: [{ id: 'build', required: true, command_ref: 'build', procedure_ref: null,
      pass_criteria: 'Exit 0', evidence_required: ['report'] }],
    browser_matrix: [], visual_baseline_ref: null, baseline_approver: null }
    const worktrees = path.join(base, 'worktrees', id)
    const stateRoot = path.join(base, 'records', id)
    const artifactRoot = path.join(base, 'artifacts', id)
    contract.isolation.worktree_parent = worktrees
    contract.security.read_roots = [root, worktrees]
    contract.security.write_roots = [worktrees, stateRoot, artifactRoot]
    contract.reporting.state_root = stateRoot
    contract.reporting.artifact_root = artifactRoot
    const write = () => writeFileSync(path.join(root, 'factory.project.json'), JSON.stringify(contract))
    write()
    return { root, contract, write }
  }
  return { base, state, open, project, advance: (ms: number) => { now += ms } }
}

function create(store: FactoryStore, id: string, dependencies: string[] = []) {
  return store.createTask({ id, projectId: 'alpha', request: id, acceptance: ['build'], dependencies })
}

function ready(store: FactoryStore, id: string) {
  const task = store.task(id)
  return store.transition(id, { revision: task.revision, to: 'ready', reason: 'checked', costReviewed: true })
}

test('schema accepts both planned stacks and rejects unknown fields, types and versions', () => {
  assert.equal(examples.length, 2)
  for (const example of examples) assert.deepEqual(checkSchema(example, contractSchema), [])
  const bad = structuredClone(examples[0])
  bad.security.extra = true
  bad.limits.max_repair_cycles = -1
  bad.project.name = []
  bad.schema_version = 2
  delete bad.stack
  assert.equal(checkSchema(bad, contractSchema).length, 5)
})

test('contract distinguishes valid, invalid and incomplete and rejects unsafe references and permissions', t => {
  const f = fixture(t)
  const p = f.project('alpha')
  assert.equal(loadContract(p.root).status, 'valid')
  p.contract.instructions.architecture_files = ['pending.md']
  p.write()
  assert.equal(loadContract(p.root).status, 'incomplete')
  p.contract.instructions.architecture_files = ['../outside.md']
  p.contract.quality.gates[0].command_ref = 'absent'
  p.contract.security.write_roots.push(p.root)
  p.contract.commands.push(p.contract.commands[0])
  p.write()
  const result = loadContract(p.root)
  assert.equal(result.status, 'invalid')
  for (const pattern of [/Unsafe project reference/, /Unknown gate command/, /read-only/, /Duplicate contract ID/]) {
    assert(result.errors.some(error => pattern.test(error)))
  }
})

test('registers independent projects, rejects duplicate paths and IDs, and preserves files on removal', t => {
  const f = fixture(t)
  const store = f.open()
  const alpha = f.project('alpha')
  const beta = f.project('beta', 1)
  store.register(alpha.root)
  store.register(beta.root)
  assert.equal(store.listProjects().length, 2)
  assert.equal(store.lookup('beta').validation.contract.purpose.type, '3d-webgl-animated-website')
  assert.throws(() => store.register(alpha.root), { code: 'ROOT_CONFLICT' })
  const duplicate = f.project('other')
  duplicate.contract.project.id = 'alpha'
  duplicate.write()
  assert.throws(() => store.register(duplicate.root), { code: 'DUPLICATE_PROJECT' })
  store.remove('beta')
  assert.equal(store.listProjects().length, 1)
  assert.equal(loadContract(beta.root).status, 'valid')
  assert.throws(() => store.lookup('beta'), { code: 'PROJECT_NOT_FOUND' })
  assert.equal(store.register(beta.root).id, 'beta')
})

test('rejects nesting, junction aliases and another project’s declared write roots', t => {
  const f = fixture(t)
  const store = f.open()
  const alpha = f.project('alpha')
  store.register(alpha.root)
  const nested = path.join(alpha.root, 'nested')
  mkdirSync(nested)
  assert.throws(() => store.register(nested), { code: 'ROOT_CONFLICT' })
  const alias = path.join(f.base, 'alias')
  symlinkSync(alpha.root, alias, process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(() => store.register(alias), { code: 'ROOT_CONFLICT' })
  const beta = f.project('beta')
  beta.contract.security.write_roots.push(alpha.contract.reporting.artifact_root)
  beta.write()
  assert.throws(() => store.register(beta.root), { code: 'ROOT_CONFLICT' })
})

test('validates dependency existence, readiness, identity and project ownership', t => {
  const f = fixture(t)
  const store = f.open()
  store.register(f.project('alpha').root)
  store.register(f.project('beta').root)
  assert.throws(() => create(store, 'self', ['self']), { code: 'INVALID_DEPENDENCY' })
  assert.throws(() => create(store, 'missing', ['none']), { code: 'TASK_NOT_FOUND' })
  create(store, 'first')
  assert.throws(() => create(store, 'first'), { code: 'DUPLICATE_TASK' })
  assert.throws(() => store.createTask({ projectId: 'beta', request: 'x', acceptance: ['x'],
    dependencies: ['first'] }), { code: 'INVALID_DEPENDENCY' })
  create(store, 'second', ['first'])
  assert.throws(() => ready(store, 'second'), { code: 'DEPENDENCY_NOT_READY' })
  assert.equal(store.task('second').revision, 0)
  assert.throws(() => store.remove('alpha'), { code: 'PROJECT_HAS_TASKS' })
})

test('guards transitions, rolls back partial evidence and reloads committed state after restart', t => {
  const f = fixture(t)
  let store = f.open()
  store.register(f.project('alpha').root)
  create(store, 'first')
  assert.throws(() => store.transition('first', { revision: 0, to: 'succeeded', reason: 'skip' }),
    { code: 'INVALID_TRANSITION' })
  ready(store, 'first')
  const running = store.claim('first', { revision: 1, owner: 'operator', costReviewed: true })
  const token = running.claim!.token
  const verifying = store.transition('first', { revision: 2, to: 'verifying', reason: 'built', token })
  const evidence = [{ gate: 'build', passed: true, artifact: 'build.json' }]
  assert.throws(() => store.transition('first', { revision: verifying.revision, to: 'succeeded', reason: 'review',
    token, evidence, executionStopped: true }), { code: 'REVIEW_REQUIRED' })
  store.close()
  store = f.open()
  assert.deepEqual(store.task('first'), verifying)
  const complete = store.transition('first', { revision: verifying.revision, to: 'succeeded', reason: 'accepted',
    token, evidence, executionStopped: true, reviewed: true })
  assert.equal(complete.state, 'succeeded')
  assert.equal(complete.runs[0].evidence.length, 1)
  store.close()
  store = f.open()
  assert.deepEqual(store.task('first'), complete)
  create(store, 'dependent', ['first'])
  assert.equal(ready(store, 'dependent').state, 'ready')
})

test('simultaneous claims from separate processes allow one project owner', async t => {
  const f = fixture(t)
  const store = f.open()
  store.register(f.project('alpha').root)
  for (const id of ['one', 'two']) { create(store, id); ready(store, id) }
  const module = new URL('../src/store.ts', import.meta.url).href
  const source = `import { FactoryStore } from ${JSON.stringify(module)}
    const store = new FactoryStore(process.argv[1])
    try { store.claim(process.argv[2], {revision:1,owner:process.argv[2],costReviewed:true})
      console.log('claimed') }
    catch (error) { console.log(error.code); process.exitCode = 1 }
    finally { store.close() }`
  function claim(id: string) {
    return new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', source, f.state, id],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
      let output = ''
      child.stdout.on('data', chunk => { output += chunk })
      child.on('error', reject)
      child.on('close', code => resolve({ code, output: output.trim() }))
    })
  }
  const results = await Promise.all([claim('one'), claim('two')])
  assert.deepEqual(results.map(result => result.code).sort(), [0, 1])
  assert.deepEqual(results.map(result => result.output).sort(), ['OWNERSHIP_CONFLICT', 'claimed'])
  assert.equal(store.listTasks().filter(task => task.claim).length, 1)
})

test('stale ownership survives restart and recovery requires reconciliation and fences the old owner', t => {
  const f = fixture(t)
  let store = f.open()
  const p = f.project('alpha')
  store.register(p.root)
  create(store, 'first')
  ready(store, 'first')
  const first = store.claim('first', { revision: 1, owner: 'one', costReviewed: true })
  assert.throws(() => store.claim('first', { revision: 1, owner: 'one' }), { code: 'REVISION_CONFLICT' })
  f.advance(31_000)
  store.close()
  store = f.open()
  assert.equal(store.stale()[0].id, 'first')
  assert.throws(() => store.heartbeat('first', { revision: 2, token: first.claim!.token }), { code: 'STALE_CLAIM' })
  assert.throws(() => store.recover('first', { revision: 2, executionStopped: false, reason: 'unknown' }),
    { code: 'RUN_NOT_RECONCILED' })
  assert.equal(store.task('first').claim!.token, first.claim!.token)
  const blocked = store.recover('first', { revision: 2, executionStopped: true, reason: 'confirmed stopped' })
  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.elapsedMs, 31_000)
  ready(store, 'first')
  const next = store.claim('first', { revision: 4, owner: 'two', costReviewed: true })
  assert.notEqual(next.runs[0].id, next.runs[1].id)
  assert.throws(() => store.heartbeat('first', { revision: 5, token: first.claim!.token }),
    { code: 'OWNERSHIP_CONFLICT' })
})

test('contract revisions fence claims and a missing contract can be registered as incomplete', t => {
  const f = fixture(t)
  const store = f.open()
  const empty = path.join(f.base, 'empty')
  mkdirSync(empty)
  assert.equal(store.register(empty, 'pending').validation.status, 'incomplete')
  store.remove('pending')
  assert.equal(store.register(empty).id, 'pending')
  const p = f.project('alpha')
  store.register(p.root)
  create(store, 'first')
  ready(store, 'first')
  p.contract.contract_revision = 'changed'
  p.write()
  assert.throws(() => store.claim('first', { revision: 1, owner: 'operator', costReviewed: true }),
    { code: 'CONTRACT_CHANGED' })
  assert.equal(store.task('first').state, 'ready')
})

test('an interrupted SQLite transaction leaves the previously committed task intact', t => {
  const f = fixture(t)
  const store = f.open()
  store.register(f.project('alpha').root)
  const task = create(store, 'survivor')
  store.close()
  const source = `import { DatabaseSync } from 'node:sqlite'
    const db = new DatabaseSync(process.argv[1])
    db.exec("BEGIN IMMEDIATE; DELETE FROM tasks")
    process.exit(42)`
  const crash = spawnSync(process.execPath, ['--input-type=module', '-e', source,
    path.join(f.state, 'factory.sqlite')], { windowsHide: true })
  assert.equal(crash.status, 42)
  assert.deepEqual(f.open().task('survivor'), task)
})

test('repair reservations preserve evidence history and consume a shared task budget', t => {
  const f = fixture(t)
  const store = f.open()
  const p = f.project('alpha')
  p.contract.limits.max_repair_cycles = 1
  p.write()
  store.register(p.root)
  create(store, 'first')
  ready(store, 'first')
  const claimed = store.claim('first', { revision: 1, owner: 'operator', costReviewed: true })
  const token = claimed.claim!.token
  store.transition('first', { revision: 2, to: 'verifying', token, reason: 'build finished' })
  store.transition('first', { revision: 3, to: 'repairing', token, reason: 'build failed',
    evidence: [{ gate: 'build', passed: false, artifact: 'failure.json' }] })
  const verifying = store.transition('first', { revision: 4, to: 'verifying', token, reason: 'repair finished' })
  assert.equal(verifying.runs[0].evidence.length, 1)
  assert.equal(verifying.repairs, 1)
  assert.throws(() => store.transition('first', { revision: 5, to: 'repairing', token, reason: 'still broken' }),
    { code: 'LIMIT_EXHAUSTED' })
})

test('CLI exports the schema and reports structured usage errors', () => {
  const script = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
  const exported = spawnSync(process.execPath, ['--no-warnings', script, 'schema'], { encoding: 'utf8' })
  assert.equal(exported.status, 0)
  assert.deepEqual(JSON.parse(exported.stdout), contractSchema)
  const invalid = spawnSync(process.execPath, ['--no-warnings', script, 'project', 'get'], { encoding: 'utf8' })
  assert.equal(invalid.status, 1)
  assert.equal(JSON.parse(invalid.stderr).error, 'USAGE')
})
