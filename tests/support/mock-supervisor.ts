import { spawn } from 'node:child_process'
import { lstatSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, canonical, contains } from '../../src/contract.ts'
import { directoryIdentity, readTermination } from '../../src/execution-adapter.ts'
import type { Capture, ProcessIdentity } from '../../src/execution-adapter.ts'

const maxBytes = 1024 * 1024
const helper = fileURLToPath(new URL('./windows-job-fixture.ps1', import.meta.url))
export type FixtureLaunch = {
  cwd: string; directory: string; output: string; mode: string; args?: string[]
  files?: { path: string; hash: string }[]
}
function systemExecutable(name: string) {
  return path.join(process.env.SystemRoot ?? 'C:\Windows', 'System32', name)
}
function fixtureEnvironment(extra: NodeJS.ProcessEnv) {
  const env: NodeJS.ProcessEnv = {}
  for (const name of ['SystemRoot', 'LOCALAPPDATA', 'TEMP', 'TMP']) env[name] = process.env[name]
  return { ...env, ...extra }
}
export async function supervise(launch: FixtureLaunch, prompt: string, deadlineMs: number, signal?: AbortSignal,
  onProgress?: (identity: ProcessIdentity | null, bytes: number) => void,
  testControls: { startupHoldMs?: number; rejectJob?: boolean; controllerPid?: number; heartbeatLeaseMs?: number } = {}): Promise<Capture> {
  assert(process.platform === 'win32', 'UNSUPPORTED_HOST', 'The supervisor requires Windows Job Objects.')
  const temp = canonical(process.env.TEMP ?? '')
  for (const dir of [launch.cwd, launch.directory, launch.output]) {
    const resolved = canonical(dir)
    const first = path.relative(temp, resolved).split(path.sep)[0]
    assert(contains(temp, resolved) && /^factory-engine-[a-z0-9]+$/i.test(first),
      'FIXTURE_PATH', 'Mock processes may use only disposable test directories.')
  }
  const start = performance.now()
  const { files = [], ...spec } = launch
  const originalDirectory = directoryIdentity(launch.directory)
  const heartbeat = path.join(launch.directory, 'controller.heartbeat')
  writeFileSync(heartbeat, '', { flag: 'wx' })
  const child = spawn(systemExecutable('WindowsPowerShell\\v1.0\\powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', helper], {
      cwd: launch.cwd, env: fixtureEnvironment({ TEMP: launch.directory, TMP: launch.directory, FACTORY_JOB_SPEC: JSON.stringify({
        ...spec, executionId: path.basename(launch.directory), controller: testControls.controllerPid ?? process.pid,
        deadline: Date.now() + deadlineMs, startupHoldMs: testControls.startupHoldMs ?? 0,
        heartbeatLeaseMs: testControls.heartbeatLeaseMs ?? 15_000,
        rejectJob: testControls.rejectJob ?? false, launchPaths: files.map(file => file.path),
        launchHashes: files.map(file => file.hash)
      }) }),
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
    })
  let reason: Capture['reason'] = null
  let overflow = false
  let hardStop: NodeJS.Timeout | undefined
  const stop = (why: NonNullable<Capture['reason']>) => {
    if (reason) return
    reason = why
    try {
      if (directoryIdentity(launch.directory) === originalDirectory) {
        writeFileSync(path.join(launch.directory, 'cancel'), '', { flag: 'wx' })
      }
    } catch { /* deadline fallback */ }
    hardStop = setTimeout(() => child.kill(), 5000)
  }
  const abort = () => stop('cancelled')
  const timer = setTimeout(() => stop('timeout'), deadlineMs)
  const out: Buffer[] = []
  const err: Buffer[] = []
  let outputBytes = 0
  let errorBytes = 0
  child.stdout.on('data', (chunk: Buffer) => {
    if (outputBytes < maxBytes) out.push(chunk.subarray(0, maxBytes - outputBytes))
    outputBytes += chunk.length
    if (outputBytes > maxBytes) { overflow = true; stop('overflow') }
  })
  child.stderr.on('data', (chunk: Buffer) => {
    if (errorBytes < maxBytes) err.push(chunk.subarray(0, maxBytes - errorBytes))
    errorBytes += chunk.length
    if (errorBytes > maxBytes) { overflow = true; stop('overflow') }
  })
  let callbackError: unknown
  const progress = setInterval(() => {
    try {
      assert(directoryIdentity(launch.directory) === originalDirectory, 'EXECUTION_PATH_CHANGED',
        'Execution output directory changed during supervision.')
      const final = path.join(launch.directory, 'final.json')
      try {
        if (lstatSync(final).size > maxBytes) { overflow = true; stop('overflow') }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      const now = new Date()
      utimesSync(heartbeat, now, now)
      onProgress?.(readTermination(launch.directory).identity, outputBytes)
    }
    catch (error) { callbackError = error; stop('cancelled') }
  }, 500)
  child.stdin.on('error', () => { /* exit or receipt determines whether the input completed */ })
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.on('error', () => {})
    child.once('close', (code, exitSignal) => resolve({ code, signal: exitSignal }))
  })
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()
  child.stdin.end(prompt)
  const exit = await closed
  clearTimeout(timer)
  clearTimeout(hardStop)
  clearInterval(progress)
  signal?.removeEventListener('abort', abort)
  if (callbackError) throw callbackError
  return { stdout: Buffer.concat(out), stderr: Buffer.concat(err), overflow, reason,
    signal: exit.signal, supervisorExit: exit.code, elapsedMs: Math.round(performance.now() - start),
    ...readTermination(launch.directory) }
}

