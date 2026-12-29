import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { assess, type Capture } from '../src/execution-adapter.ts'
import { fixture, schema } from './support/execution-fixtures.ts'
import { developmentPlanSchema, validateDevelopmentPlan } from '../src/development-plan.ts'

const event = (type: string, item: Record<string, unknown>) => ({ type, item })
const started = (id = 'item_1') => event('item.started', { id, type: 'tool_call', tool: 'exec' })
const ended = (id = 'item_1') => event('item.completed', { id, type: 'tool_call', tool: 'exec' })
const command = (type = 'item.completed') => event(type, { id: 'item_2', type: 'command_execution',
  command: 'private shell argument', aggregated_output: 'private shell output', exit_code: 0, status: 'completed' })
const change = event('item.completed', { id: 'item_3', type: 'file_change', changes: [{ path: 'result.txt', kind: 'update' }], status: 'completed' })
const raw = (tool: string) => event('item.completed', { id: 'item_4', type: 'tool_call', tool, arguments: 'private arguments' })

function evaluate(t: any, items: object[], writable = true, override: Partial<Capture> = {}, planning?: { specialists: 0 | 1; requireIdentifiedStatus?: boolean }, finalValue: unknown = { status: 'ok' }, responseSchema = schema, controlledCodeMode = false) {
  const { base } = fixture(t)
  const finalText = JSON.stringify(finalValue)
  writeFileSync(path.join(base, 'final.json'), finalText)
  const records = [
    { type: 'thread.started', thread_id: '11111111-2222-3333-4444-555555555555' },
    { type: 'turn.started' },
    ...items,
    event('item.completed', { id: 'final', type: 'agent_message', text: finalText }),
    { type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } }
  ]
  const identity = { executionId: path.basename(base), pid: 12345, created: '123456' }
  const capture: Capture = {
    stdout: Buffer.from(records.map(record => JSON.stringify(record)).join('\n')),
    stderr: Buffer.alloc(0), overflow: false, reason: null, signal: null, supervisorExit: 0,
    elapsedMs: 10, identity, receipt: { ...identity, version: 2, activeProcesses: 0, exitCode: 0,
      terminated: false, resumed: true, reason: 'exited' }, ...override
  }
  const result = assess(capture, base, responseSchema, writable, planning, controlledCodeMode)
  return {result, log: readFileSync(path.join(base, 'events.jsonl'), 'utf8'), stderrLog: readFileSync(path.join(base, 'stderr.log'), 'utf8')}
}

test('0.180.0 nine-event Code Mode transcript with nested command passes (synthetic, not historical replay)', t => {
  const { result, log } = evaluate(t, [
    event('item.completed', { id: 'thought', type: 'reasoning', text: 'private reasoning' }),
    started(), command('item.started'), command(), ended()
  ])
  assert.equal(result.eventCount, 9)
  assert.equal(result.outcome, 'completed')
  assert.equal(result.effectsUncertain, false)
  assert.equal(result.finalMatchesEvent, true)
  assert.match(log, /"itemType":"tool_call","toolName":"exec"/)
  assert.doesNotMatch(log, /private|aggregated_output|command":/)
})
test('typed file change inside a paired exec envelope is permitted', t => {
  assert.equal(evaluate(t, [started(), change, ended()]).result.outcome, 'completed')
})
test('safe named raw local tools and planning metadata are accepted for writes', t => {
  assert.equal(evaluate(t, [raw('apply_patch'), raw('shell_command'),
    event('item.completed', { id: 'todo', type: 'todo_list', items: [] })]).result.outcome, 'completed')
})
test('unknown, external and namespaced tools still retain uncertainty', t => {
  for (const item of [raw('mcp__unknown'), raw('external.apply_patch'), raw('tool_search'), raw('image_generation'),
    event('item.completed', { type: 'mcp_tool_call' }), event('item.completed', { type: 'web_search' }),
    event('item.completed', { type: 'collab_tool_call' }), event('item.completed', { type: 'function_call_output', name: 'unknown' })]) {
    const { result } = evaluate(t, [started(), command(), item, ended()])
    assert.equal(result.outcome, 'unexpected-events')
    assert.equal(result.effectsUncertain, true)
  }
})
test('unpaired, empty, duplicate and wrong-ID exec envelopes fail closed', t => {
  for (const items of [[started(), command()], [ended()], [started(), ended()], [started(), command(), ended('other')],
    [started(), command(), ended(), started(), command(), ended()], [started(), raw('shell_command'), ended()]]) {
    assert.equal(evaluate(t, items).result.outcome, 'unexpected-events')
  }
})
test('read-only event policy rejects local tool activity', t => {
  for (const items of [[started(), command(), ended()], [command()], [raw('apply_patch')]]) {
    assert.equal(evaluate(t, items, false).result.outcome, 'unexpected-events')
  }
})
test('missing receipt, overflow and unsuccessful supervisor remain failures', t => {
  assert.equal(evaluate(t, [started(), command(), ended()], true, { receipt: null }).result.outcome, 'unreconciled')
  assert.equal(evaluate(t, [started(), command(), ended()], true, { overflow: true }).result.outcome, 'overflow')
  assert.equal(evaluate(t, [started(), command(), ended()], true, { supervisorExit: 1 }).result.outcome, 'process-failed')
})

test('raw native collaboration records from the live planning shape cannot certify a specialist', t => {
  const { result, log } = evaluate(t, [raw('collaborationspawn_agent'), started(),
    command('item.started'), command(), ended(), raw('collaborationlist_agents')], false, {}, { specialists: 1 })
  assert.equal(result.outcome, 'unexpected-events')
  assert.equal(result.terminalCompleted, true)
  assert.equal(result.finalMatchesEvent, true)
  assert.equal(result.effectsUncertain, true)
  assert.deepEqual(result.delegation, { spawned: 0, completed: 0, pending: 0 })
  assert.doesNotMatch(log, /private|agent_message|aggregated_output/)
})

test('typed native collaboration pairs can certify one specialist without persisting payloads', t => {
  const parent = '11111111-2222-3333-4444-555555555555'
  const child = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const collaboration = (phase: 'started' | 'completed', tool: string) => event(`item.${phase}`, {
    type: 'collab_tool_call', id: tool, tool, sender_thread_id: parent, receiver_thread_ids: [child],
    status: phase === 'started' ? 'in_progress' : 'completed',
    prompt: 'private specialist brief',
    agents_states: { [child]: { status: 'completed', message: 'private specialist answer' } }
  })
  const records = [collaboration('started', 'spawn_agent'), collaboration('completed', 'spawn_agent'),
    collaboration('started', 'wait'), collaboration('completed', 'wait')]
  const { result, log } = evaluate(t, records, false, {}, { specialists: 1 })
  assert.equal(result.outcome, 'completed')
  assert.deepEqual(result.delegation, { spawned: 1, completed: 1, pending: 0 })
  assert.doesNotMatch(log, /private|agent_message|eeeeeeee/)
  assert.equal(evaluate(t, records, true).result.outcome, 'unexpected-events')
})

test('native spawn diagnostics preserve only an allowlisted category', t => {
  const result = evaluate(t, [raw('collaborationspawn_agent')], false, {
    stderr: Buffer.from('collab spawn failed: no rollout found for thread id SECRET-ID')
  }, { specialists: 1 })
  assert.equal(result.result.outcome, 'unexpected-events')
  assert.match(result.stderrLog, /native specialist parent thread\/rollout unavailable/)
  assert.doesNotMatch(result.stderrLog, /SECRET-ID/)
})

test('v2 completion activity is metadata and never substitutes for identified wait completion', t => {
  const parent = '11111111-2222-3333-4444-555555555555'
  const child = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const typed = (phase: string, tool: string, ids: string[], states: object) => event('item.' + phase, {
    type: 'collab_tool_call', id: tool, tool, sender_thread_id: parent, receiver_thread_ids: ids,
    status: phase === 'started' ? 'in_progress' : 'completed', agents_states: states
  })
  const prefix = [typed('started', 'spawn_agent', [child], {}), typed('completed', 'spawn_agent', [child], {}),
    event('item.completed', { id: 'activity', type: 'sub_agent_activity', kind: 'completed' })]
  assert.equal(evaluate(t, prefix, false, {}, { specialists: 1 }).result.outcome, 'unexpected-events')
  const suffix = [typed('started', 'wait', [], {}), typed('completed', 'wait', [], { [child]: { status: 'completed' } })]
  assert.equal(evaluate(t, [...prefix, ...suffix], false, {}, { specialists: 1 }).result.outcome, 'completed')
  assert.equal(evaluate(t, [...prefix, ...suffix], true).result.outcome, 'unexpected-events')
})

// User-provided retained 15-event sequence a832. Values omitted from the
// sanitized historical log are reconstructed from the pinned wire schema,
// not represented as a byte-for-byte replay of historical stdout.
function v2WaitTranscript() {
  const parent = '11111111-2222-3333-4444-555555555555'
  const child = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const collab = (phase: string, tool: string, receivers: string[], states: object = {}) =>
    event('item.' + phase, { type: 'collab_tool_call', id: tool, tool, sender_thread_id: parent,
      receiver_thread_ids: receivers, status: phase === 'started' ? 'in_progress' : 'completed',
      agents_states: states, prompt: 'private synthetic brief' })
  const activity = (phase: string, kind = 'completed', id = 'activity-1') =>
    event('item.' + phase, { id, type: 'sub_agent_activity', kind })
  return [
    event('item.completed', { id: 'thought', type: 'reasoning', text: 'private synthetic content' }),
    collab('started', 'spawn_agent', [child]), collab('completed', 'spawn_agent', [child]),
    started(), command('item.started'), command(), ended(),
    collab('started', 'wait', []), activity('started'), activity('completed'),
    collab('completed', 'wait', [])
  ]
}
test('a832 observed 15-event shape accepts one native V2 spawn, paired completion inside wait, and empty wait states', t => {
  const { result, log } = evaluate(t, v2WaitTranscript(), false, {}, { specialists: 1 })
  assert.equal(result.eventCount, 15)
  assert.equal(result.outcome, 'completed')
  assert.equal(result.effectsUncertain, false)
  assert.deepEqual(result.delegation, { spawned: 1, completed: 1, pending: 0 })
  assert.match(log, /"toolName":"wait","status":"completed","receiverCount":0,"agentStates":\[\]/)
  assert.match(log, /"itemType":"sub_agent_activity","kind":"completed"/)
  assert.doesNotMatch(log, /private|aaaaaaaa|agent_message|prompt/)
})
test('empty V2 wait cannot certify absent, unpaired, delayed, or mismatched completion activity', t => {
  const items = v2WaitTranscript()
  const alter = (i: number, changes: object) => items.map((record, j) =>
    j === i ? { ...record, item: { ...record.item, ...changes } } : record)
  const cases = [
    items.filter((_, i) => i !== 8 && i !== 9),
    items.filter((_, i) => i !== 8),
    items.filter((_, i) => i !== 9),
    alter(9, { id: 'different' }),
    alter(9, { kind: 'interrupted' }),
    [...items.slice(0, 7), items[8], items[9], items[7], items[10]],
    [...items.slice(0, 9), items[10], items[9]],
    [...items.slice(0, 10), items[9], items[10]]
  ]
  for (const variant of cases) {
    const { result } = evaluate(t, variant, false, {}, { specialists: 1 })
    assert.equal(result.outcome, 'unexpected-events')
    assert.equal(result.effectsUncertain, true)
  }
})
test('b401 pre-wait activity and an empty wait cannot certify native completion', t => {
  const trace = v2WaitTranscript()
  const items = [...trace.slice(0,7), trace[8], trace[9], trace[7], trace[10]]
  const {result} = evaluate(t, items, false, {}, {specialists:1})
  assert.deepEqual(result.delegation,{spawned:1,completed:0,pending:0})
  assert.deepEqual(result.unexpectedToolNames,['wait'])
  assert.equal(result.terminalCompleted,true)
  assert.equal(result.finalMatchesEvent,true)
  assert.equal(result.effectsUncertain,true)
})

const identified = { specialists: 1, requireIdentifiedStatus: true } as const
const childId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
function targetWait(event: ReturnType<typeof v2WaitTranscript>[number], status?: string) {
  return { ...event, item: { ...event.item, receiver_thread_ids: [childId],
    agents_states: status ? { [childId]: { status, message: 'private child answer' } } : {} } }
}
test('an explicit V1 child completion is independent of optional activity ordering', t => {
  const records = v2WaitTranscript()
  const start = targetWait(records[7])
  const end = targetWait(records[10], 'completed')
  for (const tail of [[start, end], [records[8], records[9], start, end], [start, records[8], records[9], end]]) {
    const { result, log } = evaluate(t, [...records.slice(0, 7), ...tail], false, {}, identified)
    assert.equal(result.outcome, 'completed')
    assert.deepEqual(result.delegation, {spawned:1, completed:1, pending:0})
    assert.doesNotMatch(log, /private child answer|aaaaaaaa/)
  }
})
test('historical a833 shape remains replayable but does not establish strict child identity', t => {
  // a833 retained the same collaboration sequence as this sanitized V2 shape.
  const records = v2WaitTranscript()
  assert.equal(evaluate(t, records, false, {}, {specialists:1}).result.outcome, 'completed')
  assert.equal(evaluate(t, records, false, {}, identified).result.outcome, 'unexpected-events')
  const b401 = [...records.slice(0, 7), records[8], records[9], records[7], records[10]]
  assert.equal(evaluate(t, b401, false, {}, identified).result.delegation.completed, 0)
})
test('strict wait rejects unscoped status, foreign targets, cancellation and duplicate completion', t => {
  const records = v2WaitTranscript()
  const start = targetWait(records[7])
  const end = targetWait(records[10], 'completed')
  const other = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff'
  for (const tail of [
    [records[7], { ...records[10], item: { ...records[10].item, agents_states: end.item.agents_states }}],
    [start, { ...end, item: { ...end.item, receiver_thread_ids: [other] }}],
    [start, targetWait(records[10], 'interrupted')],
    [start, targetWait(records[10], 'errored')],
    [start, targetWait(records[10], 'pending_init')],
    [start, end, end], [start], [start, end, records[1], records[2]],
    [{type:'thread.started',thread_id:other},start,end], [{type:'turn.started'},start,end]
  ]) assert.equal(evaluate(t, [...records.slice(0, 7), ...tail], false, {}, identified).result.outcome, 'unexpected-events')
  assert.equal(evaluate(t, [...records.slice(0, 7), start, end], false, {},
    { specialists:0, requireIdentifiedStatus:true }).result.outcome, 'unexpected-events')
})
test('V2 completion activity does not override explicit child failure, wrong receiver, or failed wait', t => {
  const child = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const items = v2WaitTranscript()
  for (const changes of [
    { status: 'failed' },
    { agents_states: { [child]: { status: 'errored', message: 'never persist' } } },
    { agents_states: { [child]: { status: 'running' } } },
    { agents_states: null },
    { receiver_thread_ids: ['bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee'] },
    { sender_thread_id: child }
  ]) {
    const variant = items.map((record, i) => i === 10 ? { ...record, item: { ...record.item, ...changes } } : record)
    assert.equal(evaluate(t, variant, false, {}, { specialists: 1 }).result.outcome, 'unexpected-events')
  }
})
test('V2 lifecycle remains forbidden for writers and disabled delegation; second spawn and unknown tools fail closed', t => {
  const items = v2WaitTranscript()
  assert.equal(evaluate(t, items, true).result.outcome, 'unexpected-events')
  assert.equal(evaluate(t, items, false, {}, { specialists: 0 }).result.outcome, 'unexpected-events')
  assert.equal(evaluate(t, [...items, items[1], items[2]], false, {}, { specialists: 1 }).result.outcome, 'unexpected-events')
  assert.equal(evaluate(t, [...items, raw('collaborationlist_agents')], false, {}, { specialists: 1 }).result.outcome, 'unexpected-events')
})

test('a832 supplied structured plan validates with proven V2 completion and orders the writer handoff', t => {
  const plan = {"version":1,"objective":"Update checkout delivery policy to match merchant.md and boundary.md.","context":["Read AGENTS.md, merchant.md, boundary.md and delivery.mjs.","Independent boundary review completed and integrated. Implementation is deferred to the later writer."],"deliverables":["Updated delivery.mjs","Output {\"status\":\"ok\"} after implementation."],"constraints":["Only delivery.mjs may change.","Use integer cents.","Preserve compact ESM export, property order standard, priority, freeThreshold, priorityExcluded, double quotes, no semicolon and exactly one trailing LF."],"risk":"low","expertise":["JavaScript ESM","Checkout delivery policy"],"skills":[],"tools":["codex"],"acceptance":["Standard costs 700 cents at 4999 and zero at 5000.","Priority costs 1500 cents at 5000 and never qualifies for free delivery.","Export values are 700, 1500, 5000 and true in the required order."],"gates":["delivery-gate"],"escalation":"Stop and report unresolved gate failures after one repair.","items":[{"id":"merchant-schedule","objective":"Set standard to 700, priority to 1500 and freeThreshold to 5000 inclusive.","dependencies":[],"evidence":"Merchant schedule specifies all three integer-cent values."},{"id":"priority-exception","objective":"Set priorityExcluded to true and verify boundary examples and export formatting.","dependencies":["merchant-schedule"],"evidence":"Independent review confirms standard becomes free at 5000 while priority remains 1500."}],"specialists":[{"role":"Boundary reviewer","reason":"Independently verify promotion eligibility.","objective":"Extract boundary rules and integer-cent examples.","inputs":["AGENTS.md","boundary.md"],"deliverable":"Verified promotion boundary examples.","permissions":"read-only","completion":"Completed and integrated before implementation.","evidence":"Standard 4999 → 700, standard 5000 → 0, priority 5000 → 1500. Priority is always excluded."}],"max_repairs":1}
  const { result } = evaluate(t, v2WaitTranscript(), false, {}, { specialists: 1 }, plan, developmentPlanSchema)
  assert.equal(result.outcome, 'completed')
  assert.equal(result.finalMatchesEvent, true)
  const validated = validateDevelopmentPlan(plan, {
    skills: [], tools: ['codex'], gates: ['delivery-gate'], repairs: 1, specialist: 'required'
  }, result.delegation.completed)
  assert.deepEqual(validated.order, ['merchant-schedule', 'priority-exception'])
})

// b402's sanitized 34-event sequence. IDs and private payloads are synthetic;
// the original persisted result is not rewritten or represented as raw replay.
function b402Shape() {
  const v = v2WaitTranscript()
  const wrap = (id: string, ...records: object[]) => [started(id), ...records, ended(id)]
  return [
    v[0], event('item.completed', {id:'thought2',type:'reasoning'}),
    ...wrap('exec0'), ...wrap('exec1'),
    ...wrap('exec2', {...v[1], item:{...v[1].item,receiver_thread_ids:[]}},
      {...v[2], item:{...v[2].item,agents_states:{[childId]:{status:'pending_init'}}}}),
    ...wrap('exec3',command('item.started'),command()),
    ...wrap('exec4',command('item.started'),command()),
    ...wrap('exec5',targetWait(v[7]),targetWait(v[10],'completed')),
    ...wrap('exec6',command('item.started'),command()),
    ...wrap('exec7',command('item.started'),command())
  ]
}
function controlled(t:any, items:object[], writable=false, planning:any=identified, override:Partial<Capture>={}) {
  return evaluate(t,items,writable,override,planning,{status:'ok'},schema,true).result
}
test('b402 reconstructed 34-event shape accepts projected Code Mode metadata only on controlled native policy', t=>{
  const items=b402Shape()
  assert.equal(evaluate(t,items,false,{},identified).result.outcome,'unexpected-events')
  const r=controlled(t,items)
  assert.equal(r.eventCount,34)
  assert.equal(r.outcome,'completed')
  assert.deepEqual(r.delegation,{spawned:1,completed:1,pending:0})
  assert.deepEqual(r.codeMode,{paired:8,withProjectedActivity:6,withoutProjectedActivity:2})
})
test('controlled metadata does not permit unknown tools or planning writes', t=>{
  for(const item of [raw('external.apply_patch'),raw('collaborationlist_agents'),raw('mcp__unknown'),
    event('item.completed',{type:'web_search'}),change,raw('apply_patch')])
    assert.equal(controlled(t,[...b402Shape(),item]).outcome,'unexpected-events')
})
test('controlled metadata still rejects missing, duplicated or mismatched envelope ends', t=>{
  for(const items of [[started()], [ended()], [started(),ended('wrong')], [started(),ended(),started(),ended()],
    [started(),started('nested'),ended('nested'),ended()]])
    assert.equal(controlled(t,[...b402Shape(),...items]).outcome,'unexpected-events')
})
test('controlled metadata does not replace same-child wait evidence or a terminal receipt', t=>{
  const items=b402Shape()
  const wrong=items.map((x:any)=>x.item?.tool==='wait'&&x.type==='item.completed'?
    {...x,item:{...x.item,agents_states:{}}}:x)
  assert.equal(controlled(t,wrong).outcome,'unexpected-events')
  assert.equal(controlled(t,items,false,identified,{receipt:null}).outcome,'unreconciled')
  assert.equal(controlled(t,items,false,identified,{overflow:true}).outcome,'overflow')
})
test('controlled writer accepts paired runtime metadata but not native collaboration or unknown tool names',t=>{
  const run=(items:object[])=>evaluate(t,items,true,{},undefined,{status:'ok'},schema,true).result
  assert.equal(run([started(),ended(),started('other'),command(),ended('other')]).outcome,'completed')
  assert.equal(run([started(),raw('mcp__unknown'),ended()]).outcome,'unexpected-events')
  assert.equal(run(b402Shape()).outcome,'unexpected-events')
})
