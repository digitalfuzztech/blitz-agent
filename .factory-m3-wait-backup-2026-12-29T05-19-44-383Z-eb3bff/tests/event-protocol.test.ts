import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { assess, type Capture } from '../src/execution-adapter.ts'
import { fixture, schema } from './support/execution-fixtures.ts'

const event = (type: string, item: Record<string, unknown>) => ({ type, item })
const started = (id = 'item_1') => event('item.started', { id, type: 'tool_call', tool: 'exec' })
const ended = (id = 'item_1') => event('item.completed', { id, type: 'tool_call', tool: 'exec' })
const command = (type = 'item.completed') => event(type, { id: 'item_2', type: 'command_execution',
  command: 'private shell argument', aggregated_output: 'private shell output', exit_code: 0, status: 'completed' })
const change = event('item.completed', { id: 'item_3', type: 'file_change', changes: [{ path: 'result.txt', kind: 'update' }], status: 'completed' })
const raw = (tool: string) => event('item.completed', { id: 'item_4', type: 'tool_call', tool, arguments: 'private arguments' })

function evaluate(t: any, items: object[], writable = true, override: Partial<Capture> = {}, planning?: { specialists: 0 | 1 }) {
  const { base } = fixture(t)
  writeFileSync(path.join(base, 'final.json'), '{"status":"ok"}')
  const records = [
    { type: 'thread.started', thread_id: '11111111-2222-3333-4444-555555555555' },
    { type: 'turn.started' },
    ...items,
    event('item.completed', { id: 'final', type: 'agent_message', text: '{"status":"ok"}' }),
    { type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } }
  ]
  const identity = { executionId: path.basename(base), pid: 12345, created: '123456' }
  const capture: Capture = {
    stdout: Buffer.from(records.map(record => JSON.stringify(record)).join('\n')),
    stderr: Buffer.alloc(0), overflow: false, reason: null, signal: null, supervisorExit: 0,
    elapsedMs: 10, identity, receipt: { ...identity, version: 2, activeProcesses: 0, exitCode: 0,
      terminated: false, resumed: true, reason: 'exited' }, ...override
  }
  const result = assess(capture, base, schema, writable, planning)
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
