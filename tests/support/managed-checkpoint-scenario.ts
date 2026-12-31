// Runs only in a copied, disposable factory. Durable model observations are
// synthetic test fixtures. Gates, claims, CLI commands and SQLite are real.
import './no-codex.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { FactoryStore } from '../../src/store.ts'
import { controllerDb, disposableRoot, operation } from '../../src/controlled-policy.ts'
import { assess, digest, directoryIdentity, PINNED_CLI, PINNED_VERSION } from '../../src/execution-adapter.ts'
import { snapshot } from '../../src/git-index-evidence.ts'
import { executionConfiguration } from '../../src/execution-readiness.ts'
import { compileQualityPage } from '../../src/quality-page.ts'
import { superviseQuality } from '../../src/native-supervisor.ts'
import { runScheduler } from '../../src/scheduler.ts'
import { normalizeDevelopmentPlan } from '../../src/development-plan.ts'
import { canonical } from '../../src/contract.ts'
import { inspectLocalProject, prepareLocalProject } from '../../src/local-onboarding.ts'

assert.match(path.basename(path.dirname(path.resolve(controllerDb))), /^fc-[a-z0-9]{6}$/i)
const template = JSON.parse(readFileSync('contract-template.json', 'utf8'))
const authFixtures = new Set<string>()
const windowsTemp = canonical(tmpdir())
process.on('exit', () => {
  for (const home of authFixtures) {
    assert(path.dirname(home) === windowsTemp && /^codex-factory-auth-[a-f0-9]{32}(-retained)?$/.test(path.basename(home)))
    if (lstatSync(home, { throwIfNoEntry:false })?.isDirectory() && canonical(home) === home) rmSync(home,{recursive:true})
  }
})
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

const staticFiles = { page:'index.html', fragment:'catalogue.html', stylesheet:'styles.css' }
const staticSource = {
  'index.html':'<main><h1>Quality fixture</h1><form><label for="only">Hide example</label><input id="only" type="checkbox"><button id="reset" type="reset">Reset</button><!-- content --></form></main>',
  'catalogue.html':'<section id="item"><h2>Sample content</h2><details><summary id="detail">Details</summary><p id="info">Sample facts</p></details></section>',
  'styles.css':'body{margin:0;padding:24px} #only:checked ~ #item{display:none} :focus-visible{outline:3px solid blue}'
}

function fixture(name: string, review: boolean, scheduled?: 'pending' | 'checkpoint', failing = false) {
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
  const isStatic = name === 'stat'
  if (isStatic) {
    for (const [file,value] of Object.entries(staticSource)) writeFileSync(path.join(source,file),value+'\n')
  }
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
  const kinds = ['approve', 'stop', 'stat'].includes(name) ? ['build', 'test', 'browser'] : ['build', 'test']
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
  contract.verification = { version: 1, input: 'faq.json',
    expected: failing ? { ...values, heading: 'Expected but missing' } : values, review }
  contract.controlled_native = { version: 1, writes: [{ path: 'faq.json', operation: 'modify' }], checks: [] }
  if (isStatic) {
    contract.controlled_native.writes = Object.values(staticFiles).map(file=>({path:file,operation:'modify'}))
    contract.quality.browser_matrix[0].viewport = {width:1440,height:900}
    contract.verification = { version:2, files:staticFiles, title:'Static quality fixture', review,
      checks: [
        ['tab','#only',null],['focus','#only',null],['space','#only',null],['visible','#item',false],
        ['click','#reset',null],['visible','#item',true],['click','#detail',null],['text','#info','Sample facts']
      ].map(([op,target,expected])=>({op,target,expected})) }
  }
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
  if (isStatic) {
    for (const [file,value] of Object.entries(staticSource)) writeFileSync(path.join(work,file),value)
  } else writeFileSync(path.join(work, 'faq.json'), JSON.stringify(values))
  const current = snapshot(config.layout!)
  const authHome = scheduled ? path.join(windowsTemp, 'codex-factory-auth-' + randomUUID().replaceAll('-', '')) :
    path.join(base, 'synthetic-reservation')
  const approval = { id: 'task-' + name, request: 'Synthetic checkpoint', owner: 'fixture',
    approvedContractHash: registered.validation.hash!, authHome, mode: 'controlled-native' as const,
    costReviewed: true, requireSpecialist: true }
  if (scheduled) {
    mkdirSync(authHome)
    authFixtures.add(authHome)
    writeFileSync(path.join(authHome, 'auth.json'), '{}')
    writeFileSync(path.join(authHome, 'config.toml'), 'cli_auth_credentials_store = "file"')
  }
  const task = scheduled ? store.enqueueTask(projectId, approval) :
    store.createTask({ projectId, id: approval.id, request: approval.request, acceptance: ['structured-output:build'] })
  const runId = randomUUID()
  const executionId = randomUUID()
  const directory = path.join(artifacts, executionId)
  mkdirSync(directory)
  const effects = { changes: (isStatic ? Object.values(staticFiles).sort() : ['faq.json']).map(file=>({path:file,operation:'modify'})), violations: [] }
  const verification = { ...effects, checks: [], passed: true, contentsHash: digest(JSON.stringify(current.work)),
    executionId, revision: config.revision, contractHash: registered.validation.hash }
  const plan = { specialists: [{ permissions: 'read-only' }],
    ...(isStatic ? {items:[{id:'WEB-1',objective:'Build',dependencies:[],evidence:'browser'}]} : {}) }
  const development = isStatic ? normalizeDevelopmentPlan(plan as any) : {plan}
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
  Object.assign(task, { state: 'verifying', revision: 5, contractHash: registered.validation.hash, repairs: 1, elapsedMs: 700,
    claim: { token: 'old-controller', owner: 'fixture', authHome: authHome.toLowerCase(), started: clock()-40_000, heartbeat: clock()-39_000 } })
  const execution = { id: executionId, directory, directoryIdentity: directoryIdentity(directory), contractHash: registered.validation.hash,
    contractRevision: contract.contract_revision, cliVersion: PINNED_VERSION, schemaHash: config.snapshot.schemaHash,
    workspaceRevision: config.revision, initial, identity: writer.identity, fixturePhase: 'launch-intent',
    result: { ...common, identity: writer.identity, finalHash: digest(final), verification, workspaceEffects: effects,
      delegation: { spawned: 0, completed: 0, pending: 0 } },
    controlled: { authHome, specialists: 1, requireSpecialist: true, phase: 'write', phaseId: writer.id,
      phaseIdentity: directoryIdentity(writer.dir), phases: planningDirectory === directory ? phases : diagnostics(directory),
      development,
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
  if (scheduled !== 'pending') persist()
  return { store, task, key, execution, work, source, contractFile, writer, persist, completedBuild, approval }
}

function cli(command: string, id: string, input: object) {
  return commandLine(['task', command, id, '-'], input).result
}
function commandLine(args: string[], input?: object) {
  const child = spawn(process.execPath, ['--import','./tests/support/no-codex.mjs','src/cli.ts', ...args],
    { windowsHide:true, stdio:['pipe','pipe','pipe'] })
  const result = new Promise<{ code: number|null; data: any }>((resolve, reject) => {
    let out = '', err = ''
    child.stdout.on('data', data => { out += data })
    child.stderr.on('data', data => { err += data })
    child.on('error',reject)
    child.on('close',code => {
      try { resolve({code,data:JSON.parse(out.trim() || err.split(/\r?\n/).find(line => line.startsWith('{')) || '')}) }
      catch (error) { reject(new Error(`CLI output missing (${code}): ${err}`,{cause:error})) }
    })
    child.stdin.end(input === undefined ? undefined : JSON.stringify(input))
  })
  return { child, result }
}
function reopen(id: string) {
  const s = new FactoryStore(controllerDb, clock)
  try { return s.task(id) } finally { s.close() }
}
async function until(predicate: () => boolean) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (predicate()) return
    await delay(25)
  }
  assert.fail('Timed out waiting for the scheduler checkpoint.')
}
function reviewInput(key: Key, revision: number, decision: 'approve' | 'reject' = 'approve') {
  return { ...key, revision, decision, reviewer: 'QA fixture operator', reason: 'Verified fixture review' }
}

function earlyWriterFixture() {
  const input = path.resolve('local-input')
  mkdirSync(path.join(input, 'src'), {recursive:true})
  mkdirSync(path.join(input, 'test'))
  mkdirSync(disposableRoot, {recursive:true})
  writeFileSync(path.join(input, 'src', 'app.js'), 'export const count = 1\n')
  writeFileSync(path.join(input, 'test', 'app.test.js'), 'import "../src/app.js"\n')
  const allocation = prepareLocalProject(inspectLocalProject(input), 600, 1, false, [])
  const store = new FactoryStore(controllerDb, clock)
  const registered = store.register(allocation.source, allocation.id)
  assert.equal(registered.validation.status, 'valid')
  const contract = registered.validation.contract
  const config = executionConfiguration(allocation.source, contract)
  const authHome = path.join(windowsTemp, 'codex-factory-auth-' + randomUUID().replaceAll('-', ''))
  mkdirSync(authHome)
  authFixtures.add(authHome)
  writeFileSync(path.join(authHome, 'auth.json'), '{}')
  writeFileSync(path.join(authHome, 'config.toml'), 'cli_auth_credentials_store = "file"')
  const queued = store.enqueueTask(registered.id, {id:'task-early-writer', request:'Fixture work', owner:'fixture',
    mode:'controlled-native', authHome, costReviewed:true, approvedContractHash:registered.validation.hash!})
  const id = randomUUID()
  const directory = path.join(config.snapshot.artifacts.path, id)
  const phaseId = randomUUID()
  const writer = path.join(directory, phaseId)
  mkdirSync(writer, {recursive:true})
  const identity = {executionId:phaseId, pid:12345, created:'123456'}
  const receipt = {...identity,version:2 as const,activeProcesses:0 as const,exitCode:1,
    resumed:true,terminated:false,reason:'exited' as const}
  writeFileSync(path.join(writer, 'process.json'), JSON.stringify(identity))
  writeFileSync(path.join(writer, 'receipt.json'), JSON.stringify(receipt))
  writeFileSync(path.join(writer, 'final.json'), '')
  writeFileSync(path.join(writer, 'response.schema.json'), config.schemaBytes)
  const result = assess({identity, receipt, stdout:Buffer.alloc(0), stderr:Buffer.from('authentication failure'),
    overflow:false, reason:null, signal:null, supervisorExit:0, elapsedMs:1550}, writer, config.schema, true, undefined, true, true)
  const now = clock()
  // Synthetic durable controller evidence. Reconciliation itself runs through
  // the real production-registry guard inside this copied factory.
  const execution = {id, directory, directoryIdentity:directoryIdentity(directory),
    contractHash:registered.validation.hash, contractRevision:contract.contract_revision, cliVersion:PINNED_VERSION,
    schemaHash:config.snapshot.schemaHash, workspaceRevision:config.revision, workspaceContentsHash:config.contentsHash,
    fixturePhase:'launch-intent', initial:snapshot(config.layout!), identity, stdoutBytes:0, result,
    investigation:'No authenticated supervisor channel or sufficient persisted observation and reviewed effects are available. Worker artifacts cannot release ownership.',
    controlled:{authHome, specialists:0, requireSpecialist:false, phase:'write', phaseId, phaseIdentity:directoryIdentity(writer),
      stoppedWriterReceipt:receipt, phases:['diagnostic-read','diagnostic-write'].map(phase=>({id:randomUUID(),phase,
        result:{trusted:true,passed:true,unchanged:true}}))}}
  const task = {...queued, state:'running', revision:17, contractHash:registered.validation.hash, elapsedMs:700, repairs:1,
    claim:{token:'original-owner', owner:'fixture', authHome:authHome.toLowerCase(), started:now-45_549, heartbeat:now-40_000},
    runs:[{id:randomUUID(),owner:'fixture',startedAt:new Date(now-45_549).toISOString(),evidence:[],evidenceStart:0,execution}]}
  function persist(change?: (row:any)=>void) {
    const row = structuredClone(task)
    change?.(row)
    store.db.prepare('UPDATE tasks SET data=? WHERE id=?').run(JSON.stringify(row), task.id)
  }
  persist()
  return {store, task, execution, result, persist, config, allocation, writer, receipt}
}

const scenario = process.argv[2]
if (scenario === 'web-review') {
  const f = fixture('stat',true,'checkpoint')
  f.store.close()
  const result = await commandLine(['scheduler','run','1']).result
  assert.equal(result.code,0,JSON.stringify(result.data))
  const store = new FactoryStore(controllerDb)
  const {startWeb} = await import('../../src/web-server.ts')
  const web=await startWeb(store,process.argv[3])
  try {
    const opened=await fetch(web.origin+'/api/session',{method:'POST',
      headers:{Origin:web.origin,'Content-Type':'application/json'},
      body:JSON.stringify({bootstrap:new URL(web.url).hash.slice(1)})})
    assert.equal(opened.status,200)
    const {session,csrf}=await opened.json()
    const taskPath='/api/projects/'+f.task.projectId+'/tasks/'+f.task.id
    const get=(suffix='')=>fetch(web.origin+taskPath+suffix,{headers:{Authorization:'Bearer '+session}})
    const panel=await (await get()).json()
    assert.equal(panel.state,'awaiting_review')
    assert.deepEqual(panel.gates.map((gate:any)=>gate.status),['PASS','PASS','PASS'])
    const image=await get('/screen/2/0')
    assert.equal(image.status,200)
    assert.equal(image.headers.get('Content-Type'),'image/png')
    assert.equal(digest(Buffer.from(await image.arrayBuffer())),panel.gates[2].screenshots[0].sha256)
    const approval={approved:true,revision:panel.revision,contractHash:panel.contractHash,runId:panel.runId,
      executionId:panel.executionId,decision:'approve',reason:'Verified browser and deterministic gate evidence in the local interface.'}
    async function review(data:any) {
      return fetch(web.origin+taskPath+'/review',{method:'POST',headers:{Authorization:'Bearer '+session,
        Origin:web.origin,'Content-Type':'application/json','X-Blitz-CSRF':csrf},body:JSON.stringify(data)})
    }
    assert.equal((await review({...approval,executionId:randomUUID()})).status,409)
    assert.equal((await review({...approval,revision:approval.revision-1})).status,409)
    const reviewed=await review(approval)
    assert.equal(reviewed.status,200)
    assert.equal((await reviewed.json()).state,'succeeded')
    assert.equal((await review(approval)).status,409)
    assert.equal(reopen(f.task.id).runs.at(-1)!.review!.reason,approval.reason)
  } finally { await web.close();store.close() }
} else if (scenario.startsWith('early-writer-')) {
  const f = earlyWriterFixture()
  const note = 'Reviewed the drained job and confirmed no local or external effects.'
  const review = (revision = 17, effectsReviewed = true, reason = note) =>
    cli('reconcile',f.task.id,{revision,effectsReviewed,reason})
  const kept = async () => {
    const response = await review()
    assert.equal(response.code,0,JSON.stringify(response.data))
    const held = f.store.task(f.task.id)
    assert.equal(held.state,'running')
    assert.deepEqual(held.claim,f.task.claim)
    assert.equal(held.runs.at(-1)?.execution?.result?.stoppedWriterReview,undefined)
  }
  if (scenario === 'early-writer-review') {
    f.store.close()
    assert.equal((await review()).code,0)
    const task = reopen(f.task.id)
    const run = task.runs.at(-1)!
    const result = run.execution!.result!
    assert.equal(task.state,'failed')
    assert.equal(task.claim,null)
    assert.equal(task.revision,18)
    assert.equal(task.repairs,1)
    assert.equal(task.elapsedMs,700+5549)
    assert.equal(task.runs.length,1)
    assert.equal(run.id,f.task.runs[0].id)
    assert.equal(run.execution!.id,f.execution.id)
    assert.equal(result.outcome,'process-failed')
    assert.equal(result.exitCode,1)
    assert.equal(result.elapsedMs,1550)
    assert.equal(result.effectsUncertain,false)
    assert.equal(result.deterministicFailure,false)
    assert.deepEqual(run.execution!.controlled!.stoppedWriterReceipt,f.receipt)
    assert.deepEqual(result.stoppedWriterReview,{
      workHash:digest(JSON.stringify(f.execution.initial.work)),chargedMs:5549,taskId:f.task.id,
      projectId:f.task.projectId,runId:run.id,executionId:f.execution.id,revision:17,at:run.endedAt,reason:note
    })
  } else {
    try {
      if (scenario === 'early-writer-integrity') {
        for (const corrupt of [
          (e:any) => delete e.controlled.stoppedWriterReceipt,
          (e:any) => { e.controlled.stoppedWriterReceipt.pid++ },
          (e:any) => { e.identity.created = '123457' },
          (e:any) => { e.result.identity.pid++ },
          (e:any) => { e.id = randomUUID() },
          (e:any) => { e.controlled.phaseId = randomUUID() },
          (e:any) => { e.directoryIdentity = 'wrong' },
          (e:any) => { e.controlled.phaseIdentity = 'wrong' }
        ]) {
          f.persist(row=>corrupt(row.runs[0].execution))
          await kept()
        }
        f.persist()
        writeFileSync(path.join(f.writer,'receipt.json'), JSON.stringify({...f.receipt,pid:f.receipt.pid+1}))
        await kept()
      } else if (scenario === 'early-writer-effects') {
        f.persist(row=>{row.runs[0].execution.result.eventCount=1})
        await kept()
        f.persist(row=>{row.runs[0].execution.workspaceRevision='0'.repeat(40)})
        await kept()
        f.persist(row=>{row.queueApproval.contractHash='0'.repeat(64)})
        await kept()
        for (const file of [path.join(f.allocation.work,'src','app.js'), path.join(f.config.layout!.sibling,'canary.txt'),
          path.join(f.allocation.source,'factory.project.json')]) {
          f.persist()
          const before = readFileSync(file)
          writeFileSync(file,Buffer.concat([before,Buffer.from('\n')]))
          await kept()
          writeFileSync(file,before)
        }
        f.persist()
        writeFileSync(path.join(f.writer,'events.jsonl'), '{"type":"turn.completed"}\n')
        await kept()
      } else {
        assert.equal((await review(16)).data.error,'REVISION_CONFLICT')
        assert.deepEqual(f.store.task(f.task.id).claim,f.task.claim)
        for (const [approved, reason] of [[false,note],[true,'   ']] as const) {
          f.persist()
          assert.equal((await review(17,approved,reason)).code,0)
          assert.deepEqual(f.store.task(f.task.id).claim,f.task.claim)
        }
        f.persist()
        const concurrent = await Promise.all([review(17,true,note), review(17,true,'Conflicting review note')])
        assert.equal(concurrent.filter(result=>result.code===0).length,1)
        assert.equal(concurrent.find(result=>result.code!==0)?.data.error,'REVISION_CONFLICT')
        assert.equal((await review(18)).data.error,'CLAIM_NOT_STALE')
        const ended = f.store.task(f.task.id)
        assert.equal(ended.state,'failed')
        assert.equal(ended.events.filter(event=>event.to==='failed').length,1)
      }
    } finally { f.store.close() }
  }
} else if (scenario === 'static-quality') {
  const f = fixture('stat',true,'checkpoint')
  f.store.close()
  const result = await commandLine(['scheduler','run','1']).result
  assert.equal(result.code,0,JSON.stringify(result.data))
  const checked = reopen(f.task.id)
  assert.equal(checked.state,'awaiting_review')
  assert.deepEqual(checked.runs[0].execution!.controlled!.development!.order,['web-1'])
  const gates = checked.runs[0].execution!.result!.gates as any[]
  assert.deepEqual(gates.map(({status})=>status),['PASS','PASS','PASS'])
  assert.equal(gates[0].build.file,'index.html')
  assert.deepEqual(gates[2].browser.screenshots.map(({width,height,interaction})=>({width,height,interaction})),
    [{width:1440,height:900,interaction:true},{width:390,height:844,interaction:true}])
  assert.equal((await cli('review',f.task.id,reviewInput(f.key,checked.revision))).data.state,'succeeded')
} else if (scenario === 'scheduler-queue') {
  const first = fixture('first', false, 'pending')
  const second = fixture('second', false, 'pending')
  const add = (input: object) => commandLine(['queue', 'add', first.task.projectId, '-'], input).result
  const dependent = { ...first.approval, id: 'dependent', dependencies: [first.task.id] }
  assert.equal((await add(dependent)).code, 0)
  assert.equal((await add(dependent)).data.error, 'DUPLICATE_TASK')
  assert.equal((await add({ ...dependent, id:'wrong-approval', approvedContractHash:'0'.repeat(64) })).data.error, 'NATIVE_APPROVAL')
  assert.equal((await add({ ...dependent, id:'unreviewed-cost', costReviewed:false })).data.error, 'COST_REVIEW_REQUIRED')
  assert.equal((await add({ ...dependent, id:'cross-project', dependencies:[second.task.id] })).data.error, 'INVALID_DEPENDENCY')
  first.store.createTask({ id: 'unapproved', projectId: first.task.projectId, request: 'Manual', acceptance: ['manual'] })
  await assert.rejects(() => first.store.runControlled(first.task.id, { ...first.approval, revision:0 }), { code:'SCHEDULER_REQUIRED' })
  first.store.close()
  second.store.close()
  const before = (await commandLine(['queue', 'status']).result).data
  assert.deepEqual(before.tasks.filter((entry: any) => entry.scheduling.state === 'eligible').map((entry: any) => entry.id),
    [first.task.id, second.task.id])
  assert.equal(before.tasks.find((entry: any) => entry.id === 'dependent').scheduling.state,'waiting-dependency')
  assert.equal(before.tasks.find((entry: any) => entry.id === 'unapproved').scheduling.state,'unapproved')
  const changed = readFileSync(second.contractFile)
  writeFileSync(second.contractFile, Buffer.concat([changed,Buffer.from('\n')]))
  assert.equal((await commandLine(['queue','status']).result).data.tasks.find((e: any) => e.id === second.task.id).scheduling.state, 'contract-blocked')
  const dispatch = await commandLine(['scheduler', 'run']).result
  // The unchanged subprocess guard refuses the native diagnostic before a child can start.
  assert.equal(dispatch.code, 1)
  assert.deepEqual(dispatch.data.actions, [{ id:first.task.id, operation:'dispatch', state:'running' }])
  assert.equal(dispatch.data.reason, 'ownership-held')
  const current = reopen(first.task.id)
  assert.equal(current.runs.length, 1)
  assert.match(current.runs[0].execution!.investigation!, /TEST_PROCESS_DENIED/)
  assert(current.claim)
  const ordinary = (await commandLine(['task','get',first.task.id]).result).data
  assert(!JSON.stringify(ordinary).includes(current.claim!.token))
  assert(!JSON.stringify(ordinary).includes(first.approval.authHome))
  assert(!JSON.stringify(dispatch.data).includes(first.approval.authHome))
  assert.equal(reopen(second.task.id).runs.length, 0)
} else if (scenario === 'scheduler-handoff') {
  const first = fixture('done', false, 'checkpoint')
  const second = fixture('next', false, 'pending')
  const result = await commandLine(['scheduler','run']).result
  assert.equal(result.code,1)
  assert.deepEqual(result.data.actions,[{id:first.task.id,operation:'resume-quality',state:'succeeded'},
    {id:second.task.id,operation:'dispatch',state:'running'}])
  assert.equal(reopen(first.task.id).claim,null)
  assert.equal(reopen(first.task.id).runs[0].id,first.key.runId)
  assert.equal(reopen(second.task.id).runs.length,1)
  assert.match(reopen(second.task.id).runs[0].execution!.investigation!, /TEST_PROCESS_DENIED/)
  first.store.close()
  second.store.close()
} else if (scenario === 'scheduler-budget') {
  const f = fixture('budget', false, 'pending')
  const exhausted = f.store.task(f.task.id)
  exhausted.elapsedMs = JSON.parse(readFileSync(f.contractFile, 'utf8')).limits.max_run_seconds * 1000
  f.store.db.prepare('UPDATE tasks SET data=? WHERE id=?').run(JSON.stringify(exhausted), exhausted.id)
  const next = fixture('auth', false, 'pending')
  const home = next.approval.authHome
  renameSync(home, home + '-retained')
  authFixtures.add(home + '-retained')
  mkdirSync(home)
  writeFileSync(path.join(home, 'auth.json'), '{}')
  writeFileSync(path.join(home, 'config.toml'), 'cli_auth_credentials_store = "file"')
  const denied = await commandLine(['scheduler','run']).result
  assert.equal(denied.code,1)
  assert.deepEqual(denied.data.actions,[{id:next.task.id,operation:'dispatch',state:'ready',error:'NATIVE_APPROVAL'}])
  const status = (await commandLine(['queue','status']).result).data.tasks
  assert.equal(status.find((e: any) => e.id === exhausted.id).scheduling.state,'budget-blocked')
  assert.equal(status.find((e: any) => e.id === next.task.id).lastScheduleIssue.code,'NATIVE_APPROVAL')
  assert.equal(reopen(next.task.id).runs.length,0)
  assert.equal(reopen(next.task.id).repairs,0)
  f.store.close()
  next.store.close()
} else if (scenario === 'scheduler-review') {
  const f = fixture('revr', true, 'checkpoint')
  const dependent = f.store.enqueueTask(f.task.projectId, { ...f.approval, id:'after-review', dependencies:[f.task.id] })
  const prior = structuredClone(f.task.runs[0].execution!.controlled!.phases)
  f.execution.result.usage = { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3, reasoning_output_tokens: 2 }
  f.persist()
  f.store.close()
  const { code, data } = await commandLine(['scheduler','run']).result
  assert.equal(code,0,JSON.stringify(data))
  assert.deepEqual(data.actions, [{ id:f.task.id, operation:'resume-quality', state:'awaiting_review' }])
  assert.equal(data.tasks.find((entry: any) => entry.id === dependent.id).scheduling.state,'waiting-dependency')
  const report = data.tasks.find((entry: any) => entry.id === f.task.id)
  assert.deepEqual(report.usage.observations[0].tokens,
    { input_tokens:10, cached_input_tokens:4, output_tokens:3, reasoning_output_tokens:2 })
  assert.equal(report.usage.monetary,'unavailable')
  const after = reopen(f.task.id)
  assert.equal(after.claim,null)
  assert.equal(after.runs[0].id,f.key.runId)
  assert.equal(after.runs[0].execution!.id,f.key.executionId)
  assert.deepEqual(after.runs[0].execution!.controlled!.phases.slice(0,3),prior)
  assert.equal(after.repairs,1)
  assert(after.elapsedMs >= 1700)
  assert.equal((await cli('review', f.task.id, reviewInput(f.key,after.revision))).code,0)
  assert.equal((await commandLine(['queue','status']).result).data.tasks.find((e: any) => e.id === dependent.id).scheduling.state,'eligible')
  assert.equal(reopen(f.task.id).runs.length,1)
} else if (scenario === 'scheduler-terminal') {
  const fail = fixture('fail', false, 'checkpoint', true)
  await commandLine(['scheduler','run','1']).result.then(result => {
    assert.equal(result.code,1)
    assert.deepEqual(result.data.actions,[{id:fail.task.id, operation:'resume-quality', state:'failed'}])
  })
  const next = fail.store.enqueueTask(fail.task.projectId, { ...fail.approval, id:'after-fail', dependencies:[fail.task.id] })
  const rejected = fixture('deny', true, 'checkpoint')
  assert.equal((await commandLine(['scheduler','run']).result).code,0)
  const review = reopen(rejected.task.id)
  assert.equal((await cli('review',rejected.task.id,reviewInput(rejected.key,review.revision,'reject'))).data.state,'blocked')
  const sibling = rejected.store.enqueueTask(rejected.task.projectId,
    { ...rejected.approval, id:'after-reject', dependencies:[rejected.task.id] })
  const final = (await commandLine(['scheduler','run']).result).data
  assert.deepEqual(final.actions,[])
  for (const id of [next.id,sibling.id]) assert.equal(final.tasks.find((entry: any) => entry.id === id).scheduling.state,'waiting-dependency')
  assert.equal(reopen(fail.task.id).repairs,1)
  assert.equal(reopen(fail.task.id).runs.length,1)
  assert.equal(reopen(rejected.task.id).runs.length,1)
  fail.store.close()
  rejected.store.close()
} else if (scenario === 'scheduler-stop') {
  const f = fixture('stop', true, 'checkpoint')
  const next = fixture('next', false, 'pending')
  const dispatch = commandLine(['scheduler','run'])
  await until(() => f.store.schedulerStatus().state === 'running')
  await until(() => f.store.task(f.task.id).claim?.token !== 'old-controller')
  assert.equal((await commandLine(['queue','status']).result).data.tasks.find((e: any) => e.id === next.task.id).scheduling.state,'resource-blocked')
  assert.equal((await commandLine(['scheduler','run']).result).data.error,'SCHEDULER_BUSY')
  assert.equal((await commandLine(['scheduler','stop']).result).data.state,'draining')
  const done = await dispatch.result
  assert.equal(done.code,0,JSON.stringify(done.data))
  assert.equal(done.data.reason,'stopped')
  assert.equal(done.data.actions.length,1)
  assert.equal(reopen(f.task.id).state,'awaiting_review')
  assert.equal(reopen(next.task.id).runs.length,0)
  assert.equal(f.store.schedulerStatus().state,'idle')
  f.store.close()
  next.store.close()
} else if (scenario === 'scheduler-interrupt') {
  const f = fixture('lost', false, 'checkpoint')
  const dispatch = commandLine(['scheduler','run'])
  await until(() => f.store.task(f.task.id).runs[0].execution!.controlled!.phase === 'quality')
  const oldToken = JSON.parse(String(f.store.db.prepare('SELECT data FROM scheduler_control WHERE id=1').get()!.data)).token
  assert(dispatch.child.kill())
  await dispatch.result.catch(() => {})
  // Advance the restarted controller's clock past both persisted lease thresholds.
  const restarted = new FactoryStore(controllerDb, () => Date.now() + 31_000)
  const replacement = restarted.startScheduler()
  assert.throws(() => f.store.renewScheduler(oldToken), { code:'SCHEDULER_FENCED' })
  f.store.finishScheduler(oldToken)
  assert.equal(restarted.schedulerStatus().state,'running')
  restarted.finishScheduler(replacement)
  const after = await runScheduler(restarted)
  assert.equal(after.reason,'ownership-held')
  assert.deepEqual(after.actions,[])
  assert.equal(restarted.task(f.task.id).runs.length,1)
  assert.equal(after.tasks.find(task => task.id === f.task.id)?.scheduling.state,'held')
  assert.equal(restarted.task(f.task.id).repairs,1)
  restarted.close()
  await delay(1300)
  f.store.close()
} else if (scenario === 'approve') {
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
