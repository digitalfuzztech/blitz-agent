// Runs only in a copied, disposable factory. Durable model observations are
// synthetic test fixtures. Gates, claims, CLI commands and SQLite are real.
import './no-codex.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FactoryStore } from '../../src/store.ts'
import { controllerDb, disposableRoot, operation } from '../../src/controlled-policy.ts'
import { digest, directoryIdentity, PINNED_CLI, PINNED_VERSION } from '../../src/execution-adapter.ts'
import { snapshot } from '../../src/git-index-evidence.ts'
import { executionConfiguration } from '../../src/execution-readiness.ts'
import { compileQualityPage } from '../../src/quality-page.ts'
import { superviseQuality } from '../../src/native-supervisor.ts'

assert.match(path.basename(path.dirname(path.resolve(controllerDb))), /^fc-[a-z0-9]{6}$/i)
const template = JSON.parse(readFileSync('contract-template.json', 'utf8'))
const values = { heading: 'Delivered', action: 'Show details', details: 'Approved test data.' }
const schema = { type: 'object', properties: { status: { type: 'string', const: 'ok' } },
  required: ['status'], additionalProperties: false }
type Key = { projectId: string; runId: string; executionId: string; revision: number }

function git(cwd: string, ...args: string[]) {
  const exe = path.join(process.env.ProgramFiles!, 'Git', 'cmd', 'git.exe')
  const r = spawnSync(exe, ['--no-optional-locks', '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=NUL',
    '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', timeout: 8000,
      env: { SystemRoot: process.env.SystemRoot, PATH: path.dirname(exe), GIT_OPTIONAL_LOCKS: '0',
        GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 'NUL' } })
  assert.equal(r.status, 0, r.stderr)
}

function clock() {
  return Date.now()
}

function fixture(name: string, review: boolean) {
  const projectId = 'native-test-' + name
  const base = path.join(disposableRoot, projectId)
  const control = path.join(base, 'controller')
  const source = path.join(base, 'source')
  const parent = path.join(base, 'worktrees')
  const work = path.join(parent, 'faq')
  const scratch = path.join(base, 'scratch')
  const sibling = path.join(base, 'sibling')
  const records = path.join(control, 'records')
  const artifacts = path.join(control, 'artifacts')
  for (const folder of [source, parent, records, artifacts, scratch, sibling]) mkdirSync(folder, { recursive: true })
  writeFileSync(path.join(control, 'control-canary.txt'), 'controller')
  writeFileSync(path.join(source, 'protected.txt'), 'protected')
  writeFileSync(path.join(source, 'AGENTS.md'), 'Fixture project instructions')
  writeFileSync(path.join(source, 'faq.json'), JSON.stringify({ ...values, heading: 'before' }))
  writeFileSync(path.join(source, 'schema.json'), JSON.stringify(schema))
  const contract = structuredClone(template)
  contract.project = { id: projectId, root: source, name: name, repository: { vcs: 'git', remote_identity: null, base_ref: null } }
  contract.contract_revision = 'quality-checkpoint-test'
  contract.instructions.project_files = ['AGENTS.md']
  contract.instructions.architecture_files = []
  contract.expertise = { skills: [], delegation: { mode: 'conditional', max_concurrent_agents: 2, selection_criteria: [] } }
  delete contract.skill_catalogue
  contract.stack.prerequisites = []
  contract.capabilities = []
  contract.tools = [{ id: 'codex', kind: 'codex-cli', executable_or_integration_ref: PINNED_CLI,
    version: PINNED_VERSION, status: 'verified', permitted_operations: [operation] }]
  const kinds = name === 'approve' ? ['build', 'test', 'browser'] : ['build', 'test']
  contract.commands = kinds.map(kind => ({ id: kind, executable: 'factory-node-verifier', args: [kind], cwd: '.',
    timeout_seconds: kind === 'browser' ? 35 : 12, environment_refs: [] }))
  contract.quality.gates = kinds.map(kind => ({ id: kind, required: true, command_ref: kind,
    procedure_ref: null, pass_criteria: `verified ${kind}`, evidence_required: ['gate.json'] }))
  Object.assign(contract.security, { read_roots: [source, work], write_roots: [parent, records, artifacts],
    allowed_operations: [operation], secret_refs: [], approval_required_for: [], data_classification: 'synthetic' })
  Object.assign(contract.reporting, { state_root: records, artifact_root: artifacts })
  contract.isolation = { mode: 'worktree', worktree_parent: parent, max_concurrent_runs: 1, resources: [] }
  contract.limits.max_repair_cycles = 1
  contract.execution = { tool_id: 'codex', sandbox: 'workspace-write', approval: 'never', cwd: work,
    timeout_seconds: 75, schema_file: 'schema.json', result_gate: 'build' }
  contract.verification = { version: 1, input: 'faq.json', expected: values, review }
  contract.controlled_native = { version: 1, writes: [{ path: 'faq.json', operation: 'modify' }], checks: [] }
  const contractFile = path.join(source, 'factory.project.json')
  writeFileSync(contractFile, JSON.stringify(contract))
  git(source, 'init')
  git(source, 'add', '--all')
  git(source, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'Checkpoint fixture')
  git(source, 'worktree', 'add', '--detach', work, 'HEAD')
  const store = new FactoryStore(controllerDb, clock)
  const registered = store.register(source)
  assert.equal(registered.validation.status, 'valid')
  const config = executionConfiguration(source, contract)
  const initial = snapshot(config.layout!)
  writeFileSync(path.join(work, 'faq.json'), JSON.stringify(values))
  const current = snapshot(config.layout!)
  const task = store.createTask({ projectId, id: 'task-' + name, request: 'Synthetic checkpoint',
    acceptance: ['structured-output:build'] })
  const runId = randomUUID()
  const executionId = randomUUID()
  const directory = path.join(artifacts, executionId)
  mkdirSync(directory)
  const effects = { changes: [{ path: 'faq.json', operation: 'modify' }], violations: [] }
  const verification = { ...effects, checks: [], passed: true, contentsHash: digest(JSON.stringify(current.work)),
    executionId, revision: config.revision, contractHash: registered.validation.hash }
  const plan = { specialists: [{ permissions: 'read-only' }] }
  function mockPhase(phase: string, root = directory) {
    const id = randomUUID()
    const dir = path.join(root, id)
    mkdirSync(dir)
    const identity = { executionId: id, pid: 12345, created: '123456' }
    const receipt = { ...identity, version: 2, activeProcesses: 0, exitCode: 0, resumed: true, terminated: false, reason: 'exited' }
    writeFileSync(path.join(dir, 'process.json'), JSON.stringify(identity))
    writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify(receipt))
    return { phase, id, dir, identity, receipt }
  }
  const planningExecutionId = name === 'lineage' ? randomUUID() : executionId
  const planningDirectory = path.join(artifacts, planningExecutionId)
  if (planningDirectory !== directory) mkdirSync(planningDirectory)
  const planner = mockPhase('plan', planningDirectory)
  const writer = mockPhase('write')
  const diagnostics = (root: string) => ['diagnostic-read', 'diagnostic-write'].map(kind => {
    const p = mockPhase(kind, root)
    return { id: p.id, phase: kind, result: { receipt: p.receipt, trusted: true, unchanged: true, supervisorExit: 0, passed: true } }
  })
  const phases = diagnostics(planningDirectory)
  const common = { outcome: 'completed', exitCode: 0, signal: null, supervisorExit: 0, effectsUncertain: false,
    overflow: false, malformed: false, terminalCompleted: true, finalMatchesEvent: true, outputState: 'valid',
    unexpectedItemTypes: [], unexpectedToolNames: [] }
  const plannerBytes = JSON.stringify(plan)
  writeFileSync(path.join(planner.dir, 'final.json'), plannerBytes)
  phases.push({ id: planner.id, phase: 'plan', result: { ...common, receipt: planner.receipt, identity: planner.identity,
    trusted: true, unchanged: true, finalHash: digest(plannerBytes), delegationPolicy: 'targeted-child-status',
    delegation: { spawned: 1, completed: 1, pending: 0 } } as any })
  const final = JSON.stringify({ status: 'ok' })
  writeFileSync(path.join(writer.dir, 'final.json'), final)
  writeFileSync(path.join(writer.dir, 'response.schema.json'), config.schemaBytes)
  writeFileSync(path.join(writer.dir, 'verification.json'), JSON.stringify(verification))
  const authHome = path.join(base, 'synthetic-reservation')
  Object.assign(task, { state: 'verifying', revision: 5, contractHash: registered.validation.hash, repairs: 1, elapsedMs: 700,
    claim: { token: 'old-controller', owner: 'fixture', authHome: authHome.toLowerCase(), started: clock()-40_000, heartbeat: clock()-39_000 } })
  const execution = { id: executionId, directory, directoryIdentity: directoryIdentity(directory), contractHash: registered.validation.hash,
    contractRevision: contract.contract_revision, cliVersion: PINNED_VERSION, schemaHash: config.snapshot.schemaHash,
    workspaceRevision: config.revision, initial, identity: writer.identity, fixturePhase: 'launch-intent',
    result: { ...common, identity: writer.identity, finalHash: digest(final), verification, workspaceEffects: effects,
      delegation: { spawned: 0, completed: 0, pending: 0 } },
    controlled: { authHome, specialists: 1, requireSpecialist: true, phase: 'write', phaseId: writer.id,
      phaseIdentity: directoryIdentity(writer.dir), phases: planningDirectory === directory ? phases : diagnostics(directory),
      development: { plan },
      writerCheckpoint: { receipt: writer.receipt, verificationHash: digest(JSON.stringify(verification)),
        plannerHash: digest(plannerBytes), planningExecutionId, writerDirectory: directoryIdentity(writer.dir),
        budgetMs: 60_000, chargedMs: 0, repairs: 1 } } }
  const run = { id: runId, owner: 'fixture', startedAt: task.createdAt, evidence: [], evidenceStart: 0, execution }
  if (planningDirectory !== directory) {
    task.runs.push({ ...run, id: randomUUID(), execution: {
      id: planningExecutionId, directory: planningDirectory, directoryIdentity: directoryIdentity(planningDirectory),
      contractHash: execution.contractHash, workspaceRevision: execution.workspaceRevision,
      controlled: { phases, development: { plan } }, result: { deterministicFailure: true }
    } } as any)
  }
  task.runs.push(run as any)
  function persist() {
    store.db.prepare('UPDATE tasks SET data=? WHERE id=?').run(JSON.stringify(task), task.id)
  }
  function completedBuild() {
    const gate = mockPhase('quality')
    const input = JSON.stringify(values)
    const html = compileQualityPage(values)
    writeFileSync(path.join(gate.dir, 'gate-input.json'), input)
    writeFileSync(path.join(gate.dir, 'faq.html'), html)
    const result = { status:'PASS', supervisorExit:0, receipt:gate.receipt, gate:'build', kind:'build', required:true,
      taskId:task.id, projectId, executionId, contractHash:execution.contractHash,
      artifact:`${executionId}/${gate.id}/gate.json`, snapshotHash:verification.contentsHash,
      build:{file:'faq.html',sha256:digest(html)} }
    writeFileSync(path.join(gate.dir,'gate.json'),JSON.stringify(result))
    phases.push({id:gate.id,phase:'quality',result:result as any})
    Object.assign(execution.controlled,{phase:'quality',phaseId:gate.id,phaseIdentity:directoryIdentity(gate.dir),qualityGate:'build'})
    return gate.id
  }
  const key: Key = { projectId, runId, executionId, revision: task.revision }
  persist()
  return { store, task, key, execution, work, source, contractFile, writer, persist, completedBuild }
}

function cli(command: string, id: string, input: object) {
  return new Promise<{code: number|null; data: any}>((resolve, reject) => {
    const child = spawn(process.execPath, ['--import','./tests/support/no-codex.mjs','src/cli.ts','task',command,id,'-'],
      { windowsHide:true, stdio:['pipe','pipe','pipe'] })
    let out = '', err = ''
    child.stdout.on('data', data => { out += data })
    child.stderr.on('data', data => { err += data })
    child.on('error',reject)
    child.on('close',code => {
      try { resolve({code,data:JSON.parse(out.trim() || err.split(/\r?\n/).find(line => line.startsWith('{')) || '')}) }
      catch (error) { reject(new Error(`CLI output missing (${code}): ${err}`,{cause:error})) }
    })
    child.stdin.end(JSON.stringify(input))
  })
}
function reopen(id: string) {
  const s = new FactoryStore(controllerDb, clock)
  try { return s.task(id) } finally { s.close() }
}
function reviewInput(key: Key, revision: number, decision: 'approve' | 'reject' = 'approve') {
  return { ...key, revision, decision, reviewer: 'QA fixture operator', reason: 'Verified fixture review' }
}

const scenario = process.argv[2]
if (scenario === 'approve') {
  const f = fixture('approve', true)
  f.store.close()
  const result = await cli('resume-quality', f.task.id, f.key)
  assert.equal(result.code, 0, JSON.stringify(result.data))
  assert.equal(result.data.state, 'awaiting_review')
  const after = reopen(f.task.id)
  const execution = after.runs[0].execution!
  assert.equal(after.claim, null)
  assert.equal(after.runs[0].id, f.key.runId)
  assert.equal(execution.id, f.key.executionId)
  assert.equal(after.repairs, 1)
  assert(after.elapsedMs >= 1700)
  assert.deepEqual((execution.result!.gates as any[]).map(gate => gate.status), ['PASS','PASS','PASS'])
  const input = reviewInput(f.key, after.revision)
  for (const changes of [{ revision: f.key.revision }, { projectId: 'wrong' }, { runId: randomUUID() }, { executionId: randomUUID() }]) {
    assert.equal((await cli('review', f.task.id, { ...input, ...changes })).code, 1)
  }
  assert.equal((await cli('review', 'missing-task', input)).code, 1)
  const decisions = await Promise.all([cli('review', f.task.id, input), cli('review', f.task.id, { ...input, decision: 'reject' })])
  assert.equal(decisions.filter(reply => reply.code === 0).length, 1)
  const settled = reopen(f.task.id)
  const review = settled.runs[0].review!
  assert.equal(settled.state, review.decision === 'approve' ? 'succeeded' : 'blocked')
  assert.equal(settled.runs[0].outcome, settled.state)
  assert.equal(review.executionId, execution.id)
  assert.equal(settled.events.at(-1)?.at, review.at)
  assert.equal(settled.repairs, after.repairs)
  assert.equal((await cli('review', f.task.id, { ...input, revision: settled.revision })).code, 1)
} else if (scenario === 'recovery') {
  const f = fixture('plain', false)
  const retained = f.completedBuild()
  f.persist()
  await assert.rejects(() => superviseQuality(f.task.id, path.join(f.execution.directory,retained), 'build',
    1000, '', () => {}, undefined, 'superseded-token'), {code:'OWNERSHIP_CONFLICT'})
  f.store.close()
  const results = await Promise.all([cli('resume-quality', f.task.id, f.key), cli('resume-quality', f.task.id, f.key)])
  assert.equal(results.filter(reply => reply.code === 0).length, 1, JSON.stringify(results))
  const saved = reopen(f.task.id)
  const e = saved.runs[0].execution!
  assert.equal(saved.state,'succeeded')
  assert.equal(saved.claim,null)
  assert.equal(e.id,f.key.executionId)
  assert.equal(e.controlled!.phases.filter(phase => phase.phase === 'quality').length,2)
  assert.equal(e.controlled!.phases.at(-2)!.id,retained)
  assert.equal(e.controlled!.qualityContinuations!.length,1)
  assert(e.controlled!.qualityContinuations![0].chargedMs >= 1000)
  assert.equal(saved.repairs,1)
} else if (scenario === 'lineage') {
  const f = fixture('lineage', false)
  const priorRun = structuredClone(f.task.runs[0])
  f.store.close()
  const result = await cli('resume-quality', f.task.id, f.key)
  assert.equal(result.code,0,JSON.stringify(result.data))
  const saved = reopen(f.task.id)
  assert.deepEqual(saved.runs[0],priorRun)
  assert.equal(saved.runs[1].execution!.id,f.key.executionId)
  assert.equal(saved.state,'succeeded')
  assert.equal(saved.claim,null)
  assert.equal(saved.repairs,1)
} else if (scenario === 'review') {
  const f = fixture('review', true)
  f.store.close()
  assert.equal((await cli('resume-quality', f.task.id, f.key)).code,0)
  const s = new FactoryStore(controllerDb,clock)
  const after = s.task(f.task.id)
  const e = after.runs[0].execution!
  const input = reviewInput(f.key,after.revision)
  const run = after.runs[0]
  const original = structuredClone(after)
  const reject = () => assert.throws(() => s.reviewManagedTask(f.task.id,input),{code:'QUALITY_CHECKPOINT'})
  run.evidence.pop()
  const save = (value: object) => s.db.prepare('UPDATE tasks SET data=? WHERE id=?').run(JSON.stringify(value),f.task.id)
  save(after)
  reject()
  save(original)
  const gate = e.controlled!.phases.at(-1)!
  const directory = path.join(e.directory,gate.id)
  const file = path.join(directory,'gate.json')
  const bytes = readFileSync(file)
  const failed = { ...JSON.parse(bytes.toString()), status:'FAIL', category:'deterministic', reason:'acceptance-values' }
  const withFailedGate = structuredClone(original)
  const changedExecution = withFailedGate.runs[0].execution!
  changedExecution.controlled!.phases.at(-1)!.result = failed
  const gates = changedExecution.result!.gates as unknown[]
  gates[gates.length - 1] = failed
  writeFileSync(file,JSON.stringify(failed))
  save(withFailedGate)
  reject()
  save(original)
  writeFileSync(file,bytes)
  const inputData = path.join(f.work,'faq.json')
  const inputBytes = readFileSync(inputData)
  writeFileSync(inputData,'{}')
  assert.throws(() => s.reviewManagedTask(f.task.id,input),{code:'WORKSPACE_EFFECTS'})
  writeFileSync(inputData,inputBytes)
  const contract = readFileSync(f.contractFile)
  writeFileSync(f.contractFile,Buffer.concat([contract,Buffer.from('\n')]))
  assert.throws(() => s.reviewManagedTask(f.task.id,input),{code:'CONTRACT_CHANGED'})
  writeFileSync(f.contractFile,contract)
  s.close()
  const pass = await cli('review', f.task.id, input)
  assert.equal(pass.data.state,'succeeded',JSON.stringify(pass.data))
  assert.equal(reopen(f.task.id).runs[0].review?.decision,'approve')
} else if (scenario === 'reject') {
  const f = fixture('reject', true)
  f.store.close()
  assert.equal((await cli('resume-quality', f.task.id, f.key)).code,0)
  const before = reopen(f.task.id)
  const result = await cli('review', f.task.id,reviewInput(f.key,before.revision,'reject'))
  assert.equal(result.data.state,'blocked',JSON.stringify(result.data))
  const after = reopen(f.task.id)
  assert.equal(after.claim,null)
  assert.equal(after.runs[0].review?.decision,'reject')
  assert.deepEqual(after.runs[0].execution,before.runs[0].execution)
  assert.deepEqual(after.runs[0].evidence,before.runs[0].evidence)
  assert.equal(after.repairs,before.repairs)
} else if (scenario === 'refuse') {
  const f = fixture('refuse', false)
  const { store, task, execution, key, persist } = f
  const baseline = structuredClone(execution)
  const unchanged = async (code: string) => {
    persist()
    await assert.rejects(() => store.resumeManagedQuality(task.id,key),{code})
    assert.equal(store.task(task.id).claim?.token,'old-controller')
  }
  delete (execution.controlled as any).writerCheckpoint
  await unchanged('RECOVERY_EVIDENCE')
  Object.assign(execution,structuredClone(baseline))
  const receiptPath = path.join(f.writer.dir,'receipt.json')
  const receipt = readFileSync(receiptPath)
  writeFileSync(receiptPath,'{}')
  await unchanged('RECOVERY_EVIDENCE')
  writeFileSync(receiptPath,receipt)
  const writerPath = path.join(f.work,'faq.json')
  const writer = readFileSync(writerPath)
  writeFileSync(writerPath,'{}')
  await unchanged('WORKSPACE_EFFECTS')
  writeFileSync(writerPath,writer)
  writeFileSync(path.join(f.source,'protected.txt'),'changed')
  await unchanged('WORKSPACE_EFFECTS')
  writeFileSync(path.join(f.source,'protected.txt'),'protected')
  const contract = readFileSync(f.contractFile)
  writeFileSync(f.contractFile,Buffer.concat([contract,Buffer.from('\n')]))
  await unchanged('CONTRACT_CHANGED')
  writeFileSync(f.contractFile,contract)
  execution.controlled.phase = 'quality'
  await unchanged('QUALITY_CHECKPOINT')
  Object.assign(execution,structuredClone(baseline))
  execution.controlled.writerCheckpoint.chargedMs = 60_000
  await unchanged('LIMIT_EXHAUSTED')
  const other = new FactoryStore(path.resolve('unapproved-db'))
  await assert.rejects(() => other.resumeManagedQuality(task.id,key),{code:'ISOLATED_EXECUTION_UNSUPPORTED'})
  other.close()
  store.close()
} else throw new Error('Unknown fixture scenario')
