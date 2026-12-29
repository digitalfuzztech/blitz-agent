import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import assert from 'node:assert/strict'
import path from 'node:path'
import { FactoryStore } from '../src/store.ts'
import { stoppedReadOnlyPlan } from '../src/delegation-evidence.ts'
import { artifactBytes, digest, directoryIdentity, readTermination } from '../src/execution-adapter.ts'
import { manifest } from '../src/workspace-effects.ts'
import { controlledLayout, controllerDb } from '../src/controlled-policy.ts'
import { loadContract } from '../src/contract.ts'

const db = new DatabaseSync(path.join(controllerDb,'factory.sqlite'),{readOnly:true})
const id = 'quality-b401-approved-acceptance'
const task = JSON.parse(db.prepare('SELECT data FROM tasks WHERE id=?').get(id).data)
const execution = task.runs[0].execution
const { phaseId, phases, phaseIdentity } = execution.controlled
const phase = path.join(execution.directory,phaseId)
const plan = phases.at(-1).result
assert.equal(task.state,'running')
assert.equal(execution.id,'15fb2e2a-d81a-4d31-bf35-125f681a757a')
assert.equal(directoryIdentity(phase),phaseIdentity)
assert.equal(directoryIdentity(execution.directory),execution.directoryIdentity)
assert(stoppedReadOnlyPlan(phases,phaseId))
assert.deepEqual(readTermination(phase),{identity:plan.identity,receipt:plan.receipt})
const source = path.resolve('.factory-tmp/native-test-quality-b401/source')
const contract = loadContract(source)
assert.equal(contract.status,'valid')
assert.equal(contract.hash,execution.contractHash)
const layout = controlledLayout(source,contract.contract)
const current = {
  work:manifest(layout.work),source:manifest(source),sibling:manifest(layout.sibling),scratch:manifest(layout.scratch),
  controllerCanary:digest(artifactBytes(layout.control,'control-canary.txt'))
}
for (const field of Object.keys(current)) {
  if (isDeepStrictEqual(current[field],execution.initial[field])) continue
  const before = execution.initial[field]
  const after = current[field]
  const keys = typeof after === 'object' ? [...new Set([...Object.keys(before),...Object.keys(after)])]
    .filter(name => before[name] !== after[name]) : []
  console.log(JSON.stringify({mismatch:field,keys}))
}
const manifestsMatch = isDeepStrictEqual(execution.initial,current)
const hashes = ['events.jsonl','receipt.json','final.json','stderr.log'].map(name => digest(artifactBytes(phase,name)))
db.close()
if (!manifestsMatch || process.argv[2] !== '--apply-reviewed') {
  console.log(JSON.stringify({ id, state: task.state, ownershipHeld: !!task.claim,
    terminationVerified: true, manifestsMatch, reconciled: false }))
  process.exit(manifestsMatch ? 0 : 1)
}
const store = new FactoryStore(controllerDb)
try {
  const result = store.reconcileExecution(id,task.revision,true,
    'Matched controller-observed clean drained-job receipt, phase and contract identities, read-only MXC diagnostics, and independently rehashed all protected and worktree manifests. No write phase was authorized. Specialist completion remains unverified.')
  assert.equal(result.state,'failed')
  assert.equal(result.claim,null)
  assert.deepEqual(hashes,['events.jsonl','receipt.json','final.json','stderr.log'].map(name => digest(artifactBytes(phase,name))))
  console.log(JSON.stringify({id,state:result.state,ownershipHeld:!!result.claim,outcome:result.runs[0].execution.result,
    unchangedArtifacts:true,verifiedManifests:true}))
} finally {store.close()}
