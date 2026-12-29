import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { PINNED_CLI, codexLaunch, supervise, verifyPinnedCli, windowsArgument } from '../src/execution-adapter.ts'
import { checkSchema } from '../src/schema.ts'

test('pure schema checks enforce strict output and value types', () => {
  const shape = { type: 'object', additionalProperties: false, required: ['status'],
    properties: { status: { type: 'string', enum: ['ok'] } } }
  assert.deepEqual(checkSchema({ status: 'ok' }, shape), [])
  assert.equal(checkSchema({ status: 1, extra: true }, shape).length, 2)
})

test('pure argument formatter rejects NUL and quotes native arguments', () => {
  assert.equal(windowsArgument('two words'), '"two words"')
  assert.throws(() => windowsArgument('na\0me'), { code: 'INVALID_ARGUMENT' })
})

test('no-Codex test guard rejects an attempted launcher invocation before spawning', () => {
  assert.throws(() => spawnSync(PINNED_CLI, ['--version']), /TEST_PROCESS_DENIED/)
  const denied = { code: 'ISOLATED_EXECUTION_UNSUPPORTED' }
  assert.throws(() => verifyPinnedCli(), denied)
  assert.throws(() => codexLaunch(), denied)
  return assert.rejects(supervise(), denied)
})
