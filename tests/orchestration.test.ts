import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { developmentPlanSchema, validateDevelopmentPlan, workItemInstruction } from '../src/development-plan.ts'
import { checkSchema } from '../src/schema.ts'
import { delegationEvidence, stoppedReadOnlyPlan } from '../src/delegation-evidence.ts'

const limits = { skills: [], tools: ['codex'], gates: ['result'], repairs: 1, specialist: 'disabled' } as const
function plan() {
  return { version: 1, objective: 'Update delivery rule', context: [], deliverables: ['result'], constraints: [],
    risk: 'low', expertise: [], skills: [], tools: ['codex'], acceptance: ['gate passes'], gates: ['result'],
    escalation: 'Stop on uncertainty', items: [{ id: 'write', objective: 'Edit rule', evidence: 'result', dependencies: [] as string[] }],
    specialists: [] as any[], max_repairs: 0 }
}
test('simple work receives a bounded plan with no specialist', () => {
  assert.deepEqual(validateDevelopmentPlan(plan(), limits, 0).order, ['write'])
})
test('planner normalizes ASCII work-item IDs and dependencies while preserving the raw plan', () => {
  assert(workItemInstruction.includes('^[a-z][a-z0-9-]{0,47}$'))
  const value = plan()
  value.items[0].id = 'EV-1'
  value.items.push({ id:'EV-2',objective:'Verify',evidence:'result',dependencies:['eV-1'] })
  const copy = structuredClone(value)
  const result = validateDevelopmentPlan(value,limits,0)
  assert.deepEqual(result.order,['ev-1','ev-2'])
  assert.deepEqual(result.plan.items[1].dependencies,['ev-1'])
  assert.deepEqual(value,copy)
  assert.deepEqual(validateDevelopmentPlan(result.plan,limits,0),result)
})
test('planner rejects canonical collisions, duplicate references, self dependencies and cycles', () => {
  for (const [id, dependencies, firstDependencies] of [
    ['WRITE',[],[]], ['EV-2',['WRITE','write'],[]], ['EV-2',['eV-2'],[]],
    ['EV-2',['WRITE'],['ev-2']], ['EV-2',['missing'],[]]
  ] as const) {
    const value = plan()
    value.items[0].dependencies = [...firstDependencies]
    value.items.push({id,objective:'Verify',evidence:'result',dependencies:[...dependencies]})
    assert.throws(()=>validateDevelopmentPlan(value,limits,0),{code:'PLAN_DEPENDENCIES'})
  }
})
test('wire schema and runtime share identifier syntax and item bounds', () => {
  for (const id of ['2-start','../x','with_space','é','a'.repeat(49),'']) {
    const value = plan()
    value.items[0].id = id
    assert(checkSchema(value,developmentPlanSchema).length)
    assert.throws(()=>validateDevelopmentPlan(value,limits,0),{code:'DEVELOPMENT_PLAN'})
  }
  for (const count of [0,13]) {
    const value=plan()
    value.items=Array.from({length:count},(_,i)=>({...value.items[0],id:'item-'+i}))
    assert(checkSchema(value,developmentPlanSchema).length)
  }
})
test('retained EV planner artifact replays with its exact original hash and a normalized dependency order', () => {
  const file = new URL('../.factory-tmp/native-test-ev-01/controller/artifacts/aadd4d57-de28-4375-8593-b61061e82c22/90db9471-2ebb-4dd6-8299-6622837f73d8/final.json',import.meta.url)
  const bytes = readFileSync(file)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'da24442011bf95721fc0b3caaca13d0e1efccc17642d7c4edc5de9fd11c46b8f')
  const raw = JSON.parse(bytes.toString('utf8'))
  const replay = validateDevelopmentPlan(raw,{...limits,gates:['build','test','browser']},0)
  assert.deepEqual(replay.order,['ev-1','ev-2','ev-3','ev-4'])
  assert.deepEqual(replay.plan.items.map(item=>item.dependencies),[[],['ev-1'],['ev-2'],['ev-3']])
  assert.deepEqual(raw.items.map(item=>item.id),['EV-1','EV-2','EV-3','EV-4'])
  assert.deepEqual(readFileSync(file),bytes)
})
test('plans reject extra fields, authority expansion and dropped gates', () => {
  assert.throws(() => validateDevelopmentPlan({ ...plan(), shell: 'run everything' }, limits, 0), { code: 'DEVELOPMENT_PLAN' })
  assert.throws(() => validateDevelopmentPlan({ ...plan(), skills: ['unreviewed'] }, limits, 0), { code: 'PLAN_AUTHORITY' })
  assert.throws(() => validateDevelopmentPlan({ ...plan(), gates: [] }, limits, 0), { code: 'PLAN_AUTHORITY' })
  assert.throws(() => validateDevelopmentPlan({ ...plan(), max_repairs: 1 }, { ...limits, repairs: 0 }, 0), { code: 'PLAN_AUTHORITY' })
})
test('dependency validation orders prerequisites and rejects unknown references and cycles', () => {
  const value = plan()
  value.items[0].dependencies = ['review']
  assert.throws(() => validateDevelopmentPlan(value, limits, 0), { code: 'PLAN_DEPENDENCIES' })
  value.items.push({ id: 'review', objective: 'Review boundary', evidence: 'cases', dependencies: [] })
  assert.deepEqual(validateDevelopmentPlan(value, limits, 0).order, ['review', 'write'])
  value.items[1].dependencies.push('write')
  assert.throws(() => validateDevelopmentPlan(value, limits, 0), { code: 'PLAN_DEPENDENCIES' })
})
test('a specialist handoff is valid only with a completed native specialist under read-only policy', () => {
  const value = plan()
  value.specialists.push({ role: 'reviewer', reason: 'Independent edge cases', objective: 'Read cases', inputs: ['cases'],
    deliverable: 'Findings', permissions: 'read-only', completion: 'List boundary values', evidence: 'Boundary found' })
  assert.throws(() => validateDevelopmentPlan(value, limits, 1), { code: 'PLAN_DELEGATION' })
  const delegated = { ...limits, specialist: 'optional' } as const
  assert.throws(() => validateDevelopmentPlan(value, delegated, 0), { code: 'PLAN_DELEGATION' })
  assert.equal(validateDevelopmentPlan(value, delegated, 1).plan.specialists.length, 1)
  value.specialists[0].permissions = 'write'
  assert.throws(() => validateDevelopmentPlan(value, delegated, 1), { code: 'DEVELOPMENT_PLAN' })
})

const parent = '11111111-1111-1111-1111-111111111111'
const child = '22222222-2222-2222-2222-222222222222'
function event(kind: string, tool: string, receiver = child) {
  return { type: 'item.' + kind, item: { id: tool, tool, sender_thread_id: parent, receiver_thread_ids: [receiver],
    status: kind === 'started' ? 'in_progress' : 'completed',
    agents_states: { [receiver]: { status: 'completed', message: 'not retained' } } } }
}
test('pinned native spawn and wait evidence verifies only one specialist', () => {
  const evidence = delegationEvidence(1)
  assert(evidence.accept(event('started', 'spawn_agent'), parent))
  assert(evidence.accept(event('completed', 'spawn_agent'), parent))
  assert.equal(evidence.summary().completed, 0)
  assert(evidence.accept(event('started', 'wait'), parent))
  assert(evidence.accept(event('completed', 'wait'), parent))
  assert.deepEqual(evidence.summary(), { spawned: 1, completed: 1, pending: 0 })
  assert.equal(evidence.accept(event('started', 'spawn_agent'), parent), false)
  assert.equal(evidence.accept(event('started', 'send_message'), parent), false)
})
test('misattributed, incomplete and disabled native collaboration does not verify', () => {
  assert.equal(delegationEvidence(0).accept(event('started', 'spawn_agent'), parent), false)
  const evidence = delegationEvidence(1)
  assert.equal(evidence.accept(event('started', 'spawn_agent'), child), false)
  assert(evidence.accept(event('started', 'spawn_agent'), parent))
  assert.equal(evidence.summary().pending, 1)
  assert.equal(evidence.accept(event('completed', 'wait'), parent), false)
})

test('v2 no-target wait needs the exact child status, not just a completed call', () => {
  const evidence = delegationEvidence(1)
  assert(evidence.accept(event('started', 'spawn_agent'), parent))
  assert(evidence.accept(event('completed', 'spawn_agent'), parent))
  const start = event('started', 'wait')
  start.item.receiver_thread_ids = []
  start.item.agents_states = {}
  assert(evidence.accept(start, parent))
  const end = event('completed', 'wait')
  end.item.receiver_thread_ids = []
  assert(evidence.accept(end, parent))
  assert.equal(evidence.summary().completed, 1)
  const unknown = delegationEvidence(1)
  assert(unknown.accept(event('started', 'spawn_agent'), parent))
  assert(unknown.accept(event('completed', 'spawn_agent'), parent))
  assert(unknown.accept(start, parent))
  end.item.agents_states = {}
  assert.equal(unknown.accept(end, parent), false)
  assert.equal(unknown.summary().completed, 0)
})

test('reviewable stopped planning requires persisted trusted observations, not receipt files alone', () => {
  const phases = [
    ...['diagnostic-read', 'diagnostic-write'].map(phase => ({ id: phase, phase, result: {
      passed: true, unchanged: true, trusted: true, supervisorExit: 0,
      receipt: { activeProcesses: 0, exitCode: 0, terminated: false }
    } })),
    { id: 'plan-id', phase: 'plan', result: { outcome: 'unexpected-events', trusted: true, unchanged: true,
      supervisorExit: 0, exitCode: 0, signal: null, overflow: false, malformed: false, terminalCompleted: true,
      finalMatchesEvent: true, outputState: 'valid', identity: { executionId: 'plan-id' } } }
  ]
  assert.equal(stoppedReadOnlyPlan(phases, 'plan-id'), true)
  assert.equal(stoppedReadOnlyPlan(phases, 'wrong'), false)
  assert.equal(stoppedReadOnlyPlan([...phases, { ...phases[2], phase: 'write' }], 'plan-id'), false)
  for (const key of ['trusted','unchanged','terminalCompleted','finalMatchesEvent']) {
    const changed = structuredClone(phases)
    changed[2].result[key] = false
    assert.equal(stoppedReadOnlyPlan(changed, 'plan-id'), false)
  }
  assert.equal(stoppedReadOnlyPlan(phases.slice(1), 'plan-id'), false)
})
