// Read-only closeout of the recorded a833 acceptance. No launch or mutation API.
import { DatabaseSync } from 'node:sqlite'
import { lstatSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { canonical } from '../src/contract.ts'
import { artifactBytes, digest, directoryIdentity, readTermination } from '../src/execution-adapter.ts'
import { controllerDb, disposableRoot, controlledLayout } from '../src/controlled-policy.ts'
import { manifest, verifyEffects } from '../src/workspace-effects.ts'
import { validateDevelopmentPlan } from '../src/development-plan.ts'

assert.equal(process.platform, 'win32', 'Original Windows acceptance host required')
const dbDir = path.resolve(controllerDb)
assert.equal(canonical(dbDir), dbDir)
const dbFile = path.join(dbDir, 'factory.sqlite')
for (const suffix of ['', '-journal', '-wal', '-shm']) {
  const filename = dbFile + suffix
  if (suffix && !existsSync(filename)) continue
  assert(!suffix, 'Close other factory controllers before auditing; SQLite sidecar exists')
  const info = lstatSync(filename)
  assert(info.isFile() && !info.isSymbolicLink() && info.nlink === 1, 'Unsafe database path')
  assert.equal(canonical(filename), filename)
}
const before = digest(readFileSync(dbFile))
const db = new DatabaseSync(dbFile, { readOnly: true })
let report: unknown
try {
  db.exec('PRAGMA query_only = ON')
  assert.equal(Object.values(db.prepare('PRAGMA quick_check').get()!)[0], 'ok')
  const task = (id: string): any => {
    const row = db.prepare('SELECT data FROM tasks WHERE id = ?').get(id)
    assert(row, 'Missing historical task: ' + id)
    return JSON.parse(String(row.data))
  }
  // Prior failed attempts remain failed, not relabelled as successful.
  const history = [
    ['delivery-policy-a831', '1be10616-f2ae-4dd8-9cf6-0a0d65504cf3'],
    ['delivery-policy-a832', 'a81ac5f1-0c1c-485d-896a-8ae62f1fbd43']
  ].map(([id, executionId]) => {
    const t = task(id)
    const e = t.runs.at(-1)?.execution
    assert.equal(t.state, 'failed', id + ': historical state')
    assert.equal(t.claim, null)
    assert.equal(e?.id, executionId)
    assert.equal(e.result.outcome, 'planning-failed-reviewed')
    assert.equal(e.result.effectsReviewed, true)
    assert.equal(e.controlled.phase, 'plan')
    return { id, executionId, state: t.state, effectsReviewed: true }
  })
  const t = task('delivery-policy-a833')
  assert.equal(t.projectId, 'native-test-delivery-a833')
  assert.equal(t.state, 'succeeded')
  assert.equal(t.claim, null)
  assert.equal(t.repairs, 0)
  assert.equal(t.runs.length, 1)
  assert.deepEqual(t.events.map((x: any) => x.to), ['queued','ready','running','verifying','succeeded'])
  const run = t.runs[0], e = run.execution, r = e.result, c = e.controlled, v = r.verification
  assert.equal(run.id, '036e2972-ff5a-4a9e-963b-fc6c58e643d7')
  assert.equal(e.id, 'ad6ecbc7-0e60-4447-ab6f-45db21abbe18')
  const source = path.join(disposableRoot, t.projectId, 'source')
  const contractBytes = artifactBytes(source, 'factory.project.json')
  const contract = JSON.parse(contractBytes.toString('utf8'))
  assert.equal(digest(contractBytes), e.contractHash)
  assert.equal(e.contractHash, '45145c57f654a217202b219be9643727d2e405c7bc40030d93a84cbbecbe888a')
  const layout = controlledLayout(source, contract)
  const dir = path.join(layout.control, 'artifacts', e.id)
  assert.equal(e.directory, dir)
  assert.equal(directoryIdentity(dir), e.directoryIdentity)
  assert.deepEqual(c.phases.map((p: any) => [p.phase, p.id]), [
    ['diagnostic-read','b824a1ca-9218-4d18-8c60-c4a9f287c2fb'],
    ['diagnostic-write','69085884-b232-485f-bc9a-5256a5aabb10'],
    ['plan','ed516225-49af-426b-95f0-1e7130f938bd']
  ])
  function receiptFor(id: string) {
    const evidence = readTermination(path.join(dir, id))
    assert(evidence.receipt, 'Missing matching receipt: ' + id)
    assert.equal(evidence.receipt.exitCode, 0)
    assert.equal(evidence.receipt.reason, 'exited')
    return evidence
  }
  for (const p of c.phases) {
    assert.equal(p.result.trusted, true)
    assert.equal(p.result.unchanged, true)
    assert.equal(p.result.supervisorExit, 0)
    assert.deepEqual(receiptFor(p.id).receipt, p.result.receipt)
    if (p.phase !== 'plan') assert.equal(p.result.passed, true)
  }
  function checkTerminal(id: string, result: any, count: number) {
    const p = path.join(dir, id)
    assert.equal(result.outcome, 'completed')
    assert.equal(result.exitCode, 0)
    assert.equal(result.supervisorExit, 0)
    assert.equal(result.terminalCompleted, true)
    assert.equal(result.finalMatchesEvent, true)
    assert.equal(result.effectsUncertain, false)
    assert.equal(result.malformed, false)
    assert.equal(result.overflow, false)
    assert.equal(result.outputState, 'valid')
    assert.deepEqual(result.unexpectedItemTypes, [])
    assert.deepEqual(result.unexpectedToolNames, [])
    assert.deepEqual(receiptFor(id).identity, result.identity)
    const events = artifactBytes(p,'events.jsonl').toString('utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s))
    assert.equal(events.length, count)
    assert.equal(result.eventCount, count)
    assert.equal(events.at(-1).type, 'turn.completed')
    const final = artifactBytes(p,'final.json')
    assert.equal(digest(final), result.finalHash)
    return JSON.parse(final.toString('utf8'))
  }
  const planner = c.phases[2]
  const plan = checkTerminal(planner.id, planner.result, 15)
  assert.deepEqual(planner.result.delegation, {spawned:1,completed:1,pending:0})
  assert.deepEqual(validateDevelopmentPlan(plan, {skills:[],tools:['codex'],gates:['delivery-gate'],repairs:1,specialist:'required'},1), c.development)
  assert.deepEqual(c.development.order, ['merchant-schedule','priority-exception','verify'])
  const writer = '9dfdf9f2-158b-4afa-9a86-c430928ea10b'
  assert.equal(c.phaseId, writer)
  assert.equal(directoryIdentity(path.join(dir,writer)), c.phaseIdentity)
  assert.deepEqual(checkTerminal(writer,r,21), {status:'ok'})
  assert.deepEqual(r.delegation, {spawned:0,completed:0,pending:0})
  const current = manifest(layout.work)
  const effects = verifyEffects(e.initial.work,current,contract.controlled_native.writes)
  assert.deepEqual(effects, {changes:[{path:'delivery.mjs',operation:'modify'}],violations:[]})
  assert.deepEqual(r.workspaceEffects,effects)
  for (const key of ['source','sibling','scratch'] as const) assert.deepEqual(manifest(layout[key]),e.initial[key])
  assert.equal(digest(artifactBytes(layout.control,'control-canary.txt')),e.initial.controllerCanary)
  assert.equal(digest(artifactBytes(layout.work,'delivery.mjs')), '2a3cf3caa29b77992234efd3f835e846da769c17959b6d0de47c331e66f71fe2')
  assert.deepEqual(JSON.parse(artifactBytes(path.join(dir,writer),'verification.json').toString('utf8')),v)
  assert.deepEqual(v.checks,[{gate:'delivery-gate',passed:true}])
  // Preserve the historical object-valued verdict; it is not rewritten.
  if (v.passed !== true) assert.deepEqual(v.passed, contract.controlled_native, 'Unexpected historical verdict')
  assert.equal(v.contentsHash,digest(JSON.stringify(current)))
  assert.equal(v.executionId,e.id)
  assert.equal(v.contractHash,e.contractHash)
  assert.equal(v.revision,e.workspaceRevision)
  assert.deepEqual(run.evidence,[{gate:'delivery-gate',passed:true,artifact:e.id+'/'+writer+'/verification.json'}])
  const active = db.prepare("SELECT count(*) AS n FROM tasks WHERE json_type(data,'$.claim') = 'object'").get()!
  assert.equal(active.n,0,'Unexpected active claim in controlled registry')
  report = { status:'PASS', acceptance:t.id, executionId:e.id, state:t.state, ownershipHeld:false, repairs:0,
    history, nativeDiagnostics:2, planningEvents:15, specialist:planner.result.delegation, writerEvents:21,
    writerDelegation:r.delegation, gate:'delivery-gate', passed:true, changedFiles:['delivery.mjs'],
    historicalVerdictType:typeof v.passed, databaseModified:false, modelRequests:0 }
} finally { db.close() }
assert.equal(digest(readFileSync(dbFile)),before,'Database changed during read-only audit')
console.log(JSON.stringify(report,null,2))
