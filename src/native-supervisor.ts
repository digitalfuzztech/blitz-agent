import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { assert } from './contract.ts'
import { digest, directoryIdentity, readTermination, verifyPinnedFiles } from './execution-adapter.ts'
import type { Capture, ProcessIdentity } from './execution-adapter.ts'
import * as native from './native-acceptance-policy.ts'

const observed = new WeakMap<Capture, { directory: string; fingerprint: string }>()
const max = 1024 * 1024

function fingerprint(capture: Capture) {
  const { stdout, stderr, ...status } = capture
  return digest(JSON.stringify({ status, stdout: digest(stdout), stderr: digest(stderr) }))
}

export function trustedNativeCapture(capture: Capture, directory: string) {
  const observation = observed.get(capture)
  return observation?.directory === directory && observation.fingerprint === fingerprint(capture)
}

export async function superviseNative(directory: string, phase: 'diagnostic' | 'live', deadlineMs: number,
  progress?: (identity: ProcessIdentity | null, bytes: number) => void): Promise<Capture> {
  assert(process.platform === 'win32' && path.dirname(directory) === path.join(native.control, 'artifacts') &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(path.basename(directory)) &&
    deadlineMs > 0 && deadlineMs <= 120_000, 'ISOLATED_EXECUTION_UNSUPPORTED', 'Launch is restricted to the approved run directory and deadline.')
  verifyPinnedFiles()
  const identity = directoryIdentity(directory)
  const heartbeat = path.join(directory, 'controller.heartbeat')
  writeFileSync(heartbeat, '', { flag: 'wx' })
  const proof = randomBytes(32).toString('hex')
  if (phase === 'live') {
    const database = new DatabaseSync(path.join(native.control, 'db', 'factory.sqlite'), { readOnly: true })
    try {
      const row = database.prepare('SELECT data FROM tasks WHERE id = ?').get(native.taskId)
      const task = JSON.parse(String(row?.data ?? 'null'))
      const execution = task?.runs.at(-1)?.execution
      assert(task?.state === 'running' && task.claim?.authHome === native.authHome.toLowerCase() &&
        task.repairs === 0 && task.runs.length === 1 && execution?.directory === directory &&
        execution.directoryIdentity === identity && execution.initial && execution.fixturePhase === 'launch-intent',
      'OWNERSHIP_CONFLICT', 'A persisted, exclusive, authorized native launch intent is required.')
      writeFileSync(path.join(directory, 'controller-launch'), proof, { flag: 'wx' })
    } finally { database.close() }
  }
  const start = performance.now()
  const env: NodeJS.ProcessEnv = {}
  for (const name of ['SystemRoot', 'SystemDrive', 'LOCALAPPDATA', 'USERPROFILE', 'APPDATA', 'ProgramFiles', 'PATH']) {
    env[name] = process.env[name]
  }
  Object.assign(env, { GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1' })
  env.FACTORY_NATIVE_ACCEPTANCE = JSON.stringify({
    phase, id: path.basename(directory), controller: process.pid, deadline: Date.now() + deadlineMs, proof
  })
  const child = spawn(path.join(env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File',
      fileURLToPath(new URL('./native-acceptance-job.ps1', import.meta.url))],
    { cwd: native.work, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  child.stdin.end()
  const chunks = { out: [] as Buffer[], err: [] as Buffer[] }
  const sizes = { out: 0, err: 0 }
  let reason: Capture['reason'] = null
  let hardStop: NodeJS.Timeout | undefined
  function stop(cause: NonNullable<Capture['reason']>) {
    if (reason) return
    reason = cause
    try {
      if (directoryIdentity(directory) === identity) writeFileSync(path.join(directory, 'cancel'), '', { flag: 'wx' })
    } catch { /* The independent deadline and closed Job Object remain the fallback. */ }
    hardStop = setTimeout(() => child.kill(), 5000)
  }
  function collect(stream: 'out' | 'err', data: Buffer) {
    if (sizes[stream] < max) chunks[stream].push(data.subarray(0, max - sizes[stream]))
    sizes[stream] += data.length
    if (sizes[stream] > max) stop('overflow')
  }
  child.stdout.on('data', data => collect('out', data))
  child.stderr.on('data', data => collect('err', data))
  const timer = setTimeout(() => stop('timeout'), deadlineMs)
  const pulse = setInterval(() => {
    try {
      assert(directoryIdentity(directory) === identity, 'EXECUTION_PATH_CHANGED', 'Native evidence directory changed.')
      const now = new Date()
      utimesSync(heartbeat, now, now)
      progress?.(readTermination(directory).identity, sizes.out)
    } catch { stop('cancelled') }
  }, 500)
  const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.on('error', () => {})
    child.stdin.on('error', () => {})
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  clearTimeout(timer)
  clearTimeout(hardStop)
  clearInterval(pulse)
  const marker = `FACTORY_SUPERVISOR_COMPLETED=${proof}`
  const stderr = Buffer.concat(chunks.err).toString('utf8').split(/\r?\n/)
  const evidence = directoryIdentity(directory) === identity ? readTermination(directory) : { identity: null, receipt: null }
  const result: Capture = {
    ...evidence, stdout: Buffer.concat(chunks.out), stderr: Buffer.from(stderr.filter(line => line !== marker).join('\n')),
    overflow: sizes.out > max || sizes.err > max, reason, signal: exit.signal, supervisorExit: exit.code,
    elapsedMs: Math.round(performance.now() - start)
  }
  if (exit.code === 0 && !result.overflow && evidence.receipt && stderr.filter(line => line === marker).length === 1) {
    observed.set(result, { directory, fingerprint: fingerprint(result) })
  }
  return result
}
