import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { assess, digest, readTermination } from '../src/execution-adapter.ts'
import { supervise } from './support/mock-supervisor.ts'
import { schema, success, fixture } from './support/execution-fixtures.ts'

test('production PowerShell entry rejects even a supplied launch specification', t => {
  const f = fixture(t)
  const helper = fileURLToPath(new URL('../src/windows-job.ps1', import.meta.url))
  const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const marker = path.join(f.base, 'production-launched')
  const result = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-File', helper], {
    cwd: f.base, encoding: 'utf8', windowsHide: true,
    env: { SystemRoot: process.env.SystemRoot, FACTORY_JOB_SPEC: JSON.stringify({
      application: process.execPath, commandLine: 'unused', directory: f.base, marker
    }) }
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /ISOLATED_EXECUTION_UNSUPPORTED/)
  assert.throws(() => readFileSync(marker), { code: 'ENOENT' })
})

async function until<T>(read: () => T | null, timeout = 9000): Promise<T> {
  const deadline = Date.now() + timeout
  do {
    const value = read()
    if (value !== null) return value
    await pause(30)
  } while (Date.now() < deadline)
  throw new Error('Timed out waiting for a disposable process or receipt.')
}

test('Windows supervision preserves argv, stdin, stdout, stderr, identity and successful completion', async t => {
  const f = fixture(t)
  const samples = ['hello world', 'quote"here', 'backslash\\', '&|%^!', '']
  const launch = f.launch('success', samples)
  const prompt = 'prompt with spaces, "quotes" and &|%!\nsecond line'
  const capture = await supervise(launch, prompt, 10_000)
  assert(capture.receipt, capture.stderr.toString())
  assert.equal(capture.receipt.exitCode, 0)
  assert.deepEqual(JSON.parse(readFileSync(path.join(launch.directory, 'input.json'), 'utf8')), { input: prompt, args: samples })
  assert.match(capture.stderr.toString(), /separate stderr/)
  const result = assess(capture, launch.directory, schema)
  assert.equal(result.outcome, 'completed')
  assert.equal(result.sessionId, '11111111-2222-3333-4444-555555555555')
  assert.deepEqual(JSON.parse(readFileSync(path.join(launch.directory, 'final.json'), 'utf8')), success)
  assert(!readFileSync(path.join(launch.directory, 'events.jsonl'), 'utf8').includes('agent_message'))
})

test('JSONL, missing output, invalid schema result and unsuccessful exits stay distinct', async t => {
  const f = fixture(t)
  for (const [mode, expected] of Object.entries({
    malformed: 'malformed-jsonl', 'missing-output': 'missing-output', 'missing-event': 'missing-final-event',
    invalid: 'invalid-output', nonzero: 'process-failed'
  })) {
    const launch = f.launch(mode)
    const capture = await supervise(launch, '', 10_000)
    assert(capture.receipt, capture.stderr.toString())
    const result = assess(capture, launch.directory, schema)
    assert.equal(result.outcome, expected)
    if (mode === 'nonzero') assert.equal(result.exitCode, 7)
  }
})

for (const reason of ['timeout', 'cancelled']) test(`Windows ${reason} terminates the owned child tree`, async t => {
  const f = fixture(t)
  const launch = f.launch('linger')
  const abort = new AbortController()
  const capture = await supervise(launch, '', reason === 'timeout' ? 3500 : 10_000,
    abort.signal, identity => {
      if (reason === 'cancelled' && identity) {
        try { readFileSync(path.join(launch.directory, 'child.pid')); abort.abort() } catch {}
      }
    })
  assert(capture.receipt, capture.stderr.toString())
  assert.equal(capture.reason, reason)
  assert.equal(capture.receipt.terminated, true)
  const descendant = Number(readFileSync(path.join(launch.directory, 'child.pid'), 'utf8'))
  assert.throws(() => process.kill(descendant, 0), { code: 'ESRCH' })
  assert.equal(assess(capture, launch.directory, schema).effectsUncertain, true)
})

test('a linked final artifact cannot pass output verification', async t => {
  const f = fixture(t)
  const launch = f.launch('missing-output')
  const capture = await supervise(launch, '', 10_000)
  const elsewhere = path.join(f.base, 'elsewhere')
  mkdirSync(elsewhere)
  symlinkSync(elsewhere, path.join(launch.directory, 'final.json'), 'junction')
  assert.equal(assess(capture, launch.directory, schema).outcome, 'invalid-output')
})

for (const during of ['startup', 'active']) test(`abrupt controller loss during ${during} drains the Windows job`, async t => {
  const f = fixture(t)
  const launch = f.launch('linger')
  const module = new URL('./support/mock-supervisor.ts', import.meta.url).href
  const controller = spawn(process.execPath, ['--input-type=module', '-e',
    `import { supervise } from ${JSON.stringify(module)};
      await supervise(JSON.parse(process.argv[1]), '', 18000, undefined, undefined,
        {startupHoldMs: Number(process.argv[2])});`, JSON.stringify(launch), during === 'startup' ? '10000' : '0'],
  { windowsHide: true, stdio: 'ignore' })
  const exited = once(controller, 'exit')
  t.after(() => { if (controller.exitCode === null && controller.signalCode === null) controller.kill() })
  const identity = await until(() => readTermination(launch.directory).identity)
  const descendant = during === 'active' ? await until(() => {
    try { return Number(readFileSync(path.join(launch.directory, 'child.pid'), 'utf8')) } catch { return null }
  }) : null
  assert(controller.kill('SIGKILL'))
  await exited
  function gone(pid: number) {
    try { process.kill(pid, 0); return null }
    catch (error) {
      assert.equal((error as NodeJS.ErrnoException).code, 'ESRCH')
      return true
    }
  }
  await until(() => gone(identity.pid))
  if (descendant) await until(() => gone(descendant))
  // The outer Windows job may close the supervisor before it can publish. In that
  // case the inner kill-on-close job still drains and the factory must retain the claim.
  await pause(150)
  const { receipt } = readTermination(launch.directory)
  if (receipt) {
    assert.equal(receipt.reason, 'controller-lost')
    assert.equal(receipt.activeProcesses, 0)
    assert.equal(receipt.resumed, during === 'active')
  } else {
    const result = assess({ identity, receipt: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
      overflow: false, reason: null, signal: null, supervisorExit: null, elapsedMs: 0 }, launch.directory, schema)
    assert.equal(result.outcome, 'unreconciled')
  }
})

test('supervisor enforces its deadline while the controller event loop is blocked', async t => {
  const f = fixture(t)
  const launch = f.launch('linger')
  const pending = supervise(launch, '', 2800)
  // The child supervisor runs while neither the Node timeout nor heartbeat callback can run.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3900)
  const receipt = readTermination(launch.directory).receipt
  assert.equal(receipt?.reason, 'timeout')
  assert.equal(receipt?.activeProcesses, 0)
  const capture = await pending
  assert.equal(capture.receipt?.reason, 'timeout')
})

test('a surviving supervisor detects a terminated controller and publishes a drained-job receipt', async t => {
  const f = fixture(t)
  const controller = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { windowsHide: true, stdio: 'ignore' })
  const exited = once(controller, 'exit')
  t.after(() => { if (controller.exitCode === null && controller.signalCode === null) controller.kill() })
  const launch = f.launch('linger')
  const capture = await supervise(launch, '', 10_000, undefined, identity => {
    if (!identity || controller.exitCode !== null || controller.signalCode !== null || controller.killed) return
    try { readFileSync(path.join(launch.directory, 'child.pid')) } catch { return }
    controller.kill('SIGKILL')
  }, { controllerPid: controller.pid })
  await exited
  assert.equal(capture.receipt?.reason, 'controller-lost')
  assert.equal(capture.receipt?.activeProcesses, 0)
  const descendant = Number(readFileSync(path.join(launch.directory, 'child.pid'), 'utf8'))
  assert.throws(() => process.kill(descendant, 0), { code: 'ESRCH' })
})

test('supervisor fails safe on heartbeat loss with a live controller process', async t => {
  const f = fixture(t)
  const launch = f.launch('linger')
  const pending = supervise(launch, '', 9000, undefined, undefined, { heartbeatLeaseMs: 2300 })
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3200)
  const receipt = readTermination(launch.directory).receipt
  assert.equal(receipt?.reason, 'heartbeat-lost')
  assert.equal(receipt?.activeProcesses, 0)
  await pending
})

test('failed atomic job assignment does not start the program or produce a success receipt', async t => {
  const f = fixture(t)
  const launch = f.launch('success')
  const capture = await supervise(launch, '', 8000, undefined, undefined, { rejectJob: true })
  assert.notEqual(capture.supervisorExit, 0)
  assert.equal(capture.identity, null)
  assert.equal(capture.receipt, null)
  assert.throws(() => readFileSync(path.join(launch.directory, 'input.json')), { code: 'ENOENT' })
})

test('missing, malformed or incomplete receipts cannot be accepted as success', async t => {
  const f = fixture(t)
  const launch = f.launch('success')
  await supervise(launch, '', 8000)
  const receipt = path.join(launch.directory, 'receipt.json')
  const original = JSON.parse(readFileSync(receipt, 'utf8'))
  for (const value of ['{broken', JSON.stringify({ ...original, activeProcesses: 1 }),
    JSON.stringify({ ...original, version: undefined }), JSON.stringify({ ...original, executionId: 'other-run' })]) {
    writeFileSync(receipt, value)
    assert.equal(readTermination(launch.directory).receipt, null)
  }
  rmSync(receipt)
  assert.equal(readTermination(launch.directory).receipt, null)
})

test('the native supervisor rejects a launch artifact replaced after verification', async t => {
  const f = fixture(t)
  const launch = f.launch('success')
  const runtimeScript = path.join(f.base, 'launch-input.txt')
  writeFileSync(runtimeScript, 'original')
  const files = [{ path: runtimeScript, hash: digest(readFileSync(runtimeScript)) }]
  writeFileSync(runtimeScript, 'throw new Error("replacement must not run")')
  const capture = await supervise({ ...launch, files }, '', 8000)
  assert.equal(capture.identity, null)
  assert.equal(capture.receipt, null)
  assert.match(capture.stderr.toString(), /Launch file identity changed/)
})

test('artifact replacement is rejected and accepted hashes describe the validated bytes', async t => {
  const f = fixture(t)
  const launch = f.launch('success')
  const capture = await supervise(launch, '', 8000)
  const file = path.join(launch.directory, 'final.json')
  const original = readFileSync(file)
  const accepted = assess(capture, launch.directory, schema)
  writeFileSync(file, '{"status":"changed"}')
  assert.equal(accepted.finalHash, digest(original))
  assert.notEqual(accepted.finalHash, digest(readFileSync(file)))
  rmSync(path.join(launch.directory, 'events.jsonl'))
  rmSync(path.join(launch.directory, 'stderr.log'))
  const permissive = { ...schema, properties: { status: { type: 'string' } } }
  assert.equal(assess(capture, launch.directory, permissive).outcome, 'final-mismatch')
})

test('output overflow is bounded and termination does not resolve its effects', async t => {
  const launch = fixture(t).launch('flood')
  const capture = await supervise(launch, '', 8000)
  assert.equal(capture.receipt?.activeProcesses, 0)
  assert.equal(capture.stdout.length, 1024 * 1024)
  const result = assess(capture, launch.directory, schema)
  assert.equal(result.outcome, 'overflow')
  assert.equal(result.effectsUncertain, true)
})
