import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { assert } from './contract.ts'
import { artifactBytes,digest, directoryIdentity, readTermination, verifyPinnedFiles } from './execution-adapter.ts'
import type { Capture, ProcessIdentity } from './execution-adapter.ts'
import * as native from './native-acceptance-policy.ts'
import pathWin from 'node:path/win32'
import { canonical } from './contract.ts'
import { isolatedHome } from './execution-adapter.ts'
import { controllerDb, controlledLayout } from './controlled-policy.ts'
import { loadContract } from './contract.ts'
import { qualityPolicy } from './quality-policy.ts'
import { localCommand } from './local-development.ts'
import { manifest } from './workspace-effects.ts'
import { qualityInput } from './static-application.ts'
import { packageBrowserFor,packageBuildEvidence,packageRoot,stagePackage } from './package-development.ts'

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
  return superviseJob(directory, native.work, 'native-acceptance-job.ps1', 'FACTORY_NATIVE_ACCEPTANCE',
    { phase }, deadlineMs, proof, progress)
}

export async function superviseControlled(taskId: string, directory: string, phase: 'diagnostic-read' | 'diagnostic-write' | 'plan' | 'write',
  deadlineMs: number, progress: (identity: ProcessIdentity | null, bytes: number) => void, signal?: AbortSignal) {
  assert(process.platform === 'win32' && /^[0-9a-f-]{36}$/.test(path.basename(directory)) && deadlineMs > 0 &&
    deadlineMs <= 3_600_000, 'ISOLATED_EXECUTION_UNSUPPORTED', 'A bounded native Windows run is required.')
  verifyPinnedFiles()
  const database = new DatabaseSync(path.join(controllerDb, 'factory.sqlite'), { readOnly: true })
  let task, run, spec
  try {
    task = JSON.parse(String(database.prepare('SELECT data FROM tasks WHERE id = ?').get(taskId)?.data ?? 'null'))
    const project = JSON.parse(String(database.prepare('SELECT data FROM projects WHERE id = ?').get(task?.projectId ?? '')?.data ?? 'null'))
    run = task?.runs.at(-1)?.execution
    assert(task?.state === 'running' && task.claim?.authHome && run?.controlled && !project?.removed &&
      run.fixturePhase === 'launch-intent' && run.controlled.phase === phase &&
      directory === path.join(run.directory, run.controlled.phaseId) && canonical(directory) === directory &&
      directoryIdentity(directory) === run.controlled.phaseIdentity,
    'OWNERSHIP_CONFLICT', 'No matching persisted native phase intent.')
    const validation = loadContract(project.root)
    assert(validation.status === 'valid' && validation.hash === run.contractHash, 'CONTRACT_CHANGED', 'Approved native contract changed.')
    const layout = controlledLayout(project.root, validation.contract)
    assert(deadlineMs<=validation.contract.execution.timeout_seconds*1000 &&
      (layout.writeDirectories.length || deadlineMs<=300_000),
      'EXECUTION_BUDGET','Native phase exceeds its reviewed budget.')
    assert(path.dirname(run.directory) === validation.contract.reporting.artifact_root,
      'ISOLATED_EXECUTION_UNSUPPORTED', 'Launch evidence is outside the approved controller directory.')
    const home = isolatedHome(run.controlled.authHome)
    if (task.queueApproval) assert(home === task.queueApproval.authHome &&
      directoryIdentity(home) === task.queueApproval.authIdentity &&
      run.contractHash === task.queueApproval.contractHash && run.workspaceRevision === task.queueApproval.workspaceRevision,
    'NATIVE_APPROVAL', 'The queued native authorization changed before the phase launch.')
    spec = { phase, ...layout, home, local:layout.writeDirectories.length>0,
      specialists: run.controlled.specialists, targetPaths: layout.targetPaths }
  } finally { database.close() }
  assert(pathWin.isAbsolute(spec.home), 'AUTH_ISOLATION', 'Dedicated authentication is required.')
  const proof = randomBytes(32).toString('hex')
  writeFileSync(path.join(directory, 'controller-launch'), proof, { flag: 'wx' })
  writeFileSync(path.join(directory, 'controller.heartbeat'), '', { flag: 'wx' })
  return superviseJob(directory, spec.work, 'controlled-native-job.ps1', 'FACTORY_CONTROLLED_JOB',
    spec, deadlineMs, proof, progress, signal)
}

export async function superviseQuality(taskId: string, directory: string, gateId: string, deadlineMs: number, expectedWork: Record<string,string> | string,
  progress: () => void, signal?: AbortSignal, token?: string) {
  assert(process.platform === 'win32' && /^[0-9a-f-]{36}$/.test(path.basename(directory)) && deadlineMs > 0 &&
    deadlineMs <= 300_000, 'QUALITY_BINDING', 'Quality process requires a bounded Windows controller intent.')
  const database = new DatabaseSync(path.join(controllerDb, 'factory.sqlite'), { readOnly: true })
  let spec
  try {
    const task = JSON.parse(String(database.prepare('SELECT data FROM tasks WHERE id=?').get(taskId)?.data ?? 'null'))
    const run = task?.runs.at(-1)?.execution
    const project = JSON.parse(String(database.prepare('SELECT data FROM projects WHERE id=?').get(task?.projectId ?? '')?.data ?? 'null'))
    assert(task?.state === 'verifying' && typeof token === 'string' && task.claim?.token === token && run?.controlled?.phase === 'quality' &&
      run.controlled.qualityGate === gateId && directory === path.join(run.directory, run.controlled.phaseId) &&
      directoryIdentity(directory) === run.controlled.phaseIdentity && !project?.removed,
    'OWNERSHIP_CONFLICT', 'No matching persisted quality phase intent.')
    const loaded = loadContract(project.root)
    assert(loaded.status === 'valid' && loaded.hash === run.contractHash, 'CONTRACT_CHANGED', 'Quality contract changed.')
    const layout = controlledLayout(project.root, loaded.contract)
    const gate = qualityPolicy(loaded.contract).find(entry => entry.gate === gateId)
    assert(gate && deadlineMs <= gate.timeoutMs && path.dirname(run.directory) === loaded.contract.reporting.artifact_root,
      'QUALITY_BINDING', 'Quality gate is not covered by the registered binding.')
    const config = loaded.contract.verification
    const work = typeof expectedWork === 'string' ? { [config.input]: expectedWork } : expectedWork
    if (config.version===3) {
      verifyPinnedFiles()
      assert(typeof expectedWork!=='string' && run.controlled.authHome === task.queueApproval?.authHome &&
        directoryIdentity(isolatedHome(run.controlled.authHome))===task.queueApproval?.authIdentity,
      'AUTH_ISOLATION','Local quality requires the approved native execution binding.')
      assert(JSON.stringify(manifest(layout.work))===JSON.stringify(work),
        'WORKSPACE_EFFECTS','The approved workspace changed before the local command could run.')
      const storage=packageRoot(loaded.contract.reporting.artifact_root)
      if(gate.kind==='browser') {
        const browserConfig=config.package_browser && packageBrowserFor(config.package_browser,
          task.queueApproval?.verificationOnly===true,work,run.initial?.source)
        const prior=run.controlled.phases.find((entry:any)=>entry.phase==='quality' && entry.result?.gate==='build')
        assert(browserConfig && config.package_browser_host===true && prior?.result?.status==='PASS' && prior.result.snapshotHash===digest(JSON.stringify(work)) &&
          prior.result.contractHash===loaded.hash && /^[0-9a-f-]{36}$/.test(prior.id) && canonical(storage)===storage,
        'BROWSER_BINDING','Browser verification requires the original passing application build for this snapshot.')
        const buildStage=path.join(storage,prior.id)
        const evidence=artifactBytes(path.join(run.directory,prior.id,'gate-output'),'package-build.json')
        assert(prior.result.artifacts?.some(({file,sha256}:any)=>file==='package-build.json' && sha256===digest(evidence)) &&
          JSON.stringify(packageBuildEvidence(buildStage))===evidence.toString('utf8'),
        'PACKAGE_ARTIFACT','The retained build changed before browser verification.')
        const assetRoot=path.join(directory,'browser-assets')
        mkdirSync(assetRoot)
        const prefix=browserConfig.output+'/'
        const assets:Record<string,string>=Object.create(null)
        for(const output of JSON.parse(evidence.toString('utf8'))) {
          if(!output.file.startsWith(prefix)) continue
          const relative=output.file.slice(prefix.length)
          assert(/^(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+$/i.test(relative) &&
            relative.split('/').every((part:string)=>part!=='.' && part!=='..'),
          'PACKAGE_ARTIFACT','Unsupported browser artifact path.')
          const bytes=readFileSync(path.join(buildStage,output.file))
          assert(digest(bytes)===output.sha256,'PACKAGE_ARTIFACT','Browser asset changed during staging.')
          const file=path.join(assetRoot,relative)
          mkdirSync(path.dirname(file),{recursive:true})
          writeFileSync(file,bytes,{flag:'wx'})
          assets[relative]=output.sha256
        }
        assert(Object.keys(assets).some(file=>file.endsWith('.html')),'BROWSER_BINDING','An explicit static application export is required.')
        const browserHashes=['package-browser-worker.ts','browser-verifier.ts','quality-page.ts'].map(file=>
          digest(readFileSync(new URL(file,import.meta.url))))
        const browserInput=Buffer.from(JSON.stringify({viewports:browserConfig.viewports,expected:browserConfig,assets,assetRoot,
          route:browserConfig.route,
          output:path.join(directory,'gate-output')}))
        writeFileSync(path.join(directory,'browser.json'),browserInput,{flag:'wx'})
        spec={kind:'package-browser',workerHash:digest(readFileSync(new URL('./quality-worker.ts',import.meta.url))),
          browserHashes,browserInputHash:digest(browserInput)}
      } else {
      const definition=loaded.contract.quality.gates.find((item:any)=>item.id===gateId)
      const command=localCommand(loaded.contract,definition.command_ref)
      const stagedPackage=Array.isArray(config.package_entries)
      if(stagedPackage) assert(canonical(storage)===storage,'PACKAGE_BINDING','Package staging root is redirected.')
      const packageWork=stagedPackage?path.join(storage,path.basename(directory)):undefined
      if(packageWork) stagePackage(layout.work,packageWork,work)
      let viteWorkerHash:string|undefined
      if(command.tool?.apiHash && packageWork) {
        const worker=readFileSync(new URL('./vite-build.mjs',import.meta.url))
        writeFileSync(path.join(packageWork,'.factory-vite.mjs'),worker,{flag:'wx'})
        viteWorkerHash=digest(worker)
      }
      spec={phase:'local-quality',...layout,local:true,home:run.controlled.authHome,specialists:0,
        commandArgs:command.args, packageTool:command.tool,viteWorkerHash,stagedPackage}
      }
      writeFileSync(path.join(directory,'gate-input.json'),JSON.stringify(work),{flag:'wx'})
      for (const name of ['empty-home','runtime-temp','gate-output']) mkdirSync(path.join(directory,name))
    } else {
      const input = qualityInput(config,layout.work,work)
      writeFileSync(path.join(directory, 'gate-input.json'), input, { flag: 'wx' })
      spec = { kind: gate.kind, expected: config.version === 2 ? config : config.expected,
        viewports: loaded.contract.quality.browser_matrix.map((entry: any) => entry.viewport),
        workerHash: digest(readFileSync(new URL('./quality-worker.ts', import.meta.url))) }
    }
  } finally { database.close() }
  const proof = randomBytes(32).toString('hex')
  writeFileSync(path.join(directory, 'controller-launch'), proof, { flag: 'wx' })
  writeFileSync(path.join(directory, 'controller.heartbeat'), '', { flag: 'wx' })
  return 'local' in spec
    ? superviseJob(directory,spec.work,'controlled-native-job.ps1','FACTORY_CONTROLLED_JOB',spec,deadlineMs,proof,progress,signal)
    : superviseJob(directory, directory, 'quality-job.ps1', 'FACTORY_QUALITY_JOB', spec, deadlineMs, proof, progress, signal)
}

async function superviseJob(directory: string, cwd: string, script: string, envKey: string, spec: object,
  deadlineMs: number, proof: string, progress?: (identity: ProcessIdentity | null, bytes: number) => void,
  signal?: AbortSignal): Promise<Capture> {
  const identity = directoryIdentity(directory)
  const heartbeat = path.join(directory, 'controller.heartbeat')
  const start = performance.now()
  const env: NodeJS.ProcessEnv = {}
  for (const name of ['SystemRoot', 'SystemDrive', 'LOCALAPPDATA', 'USERPROFILE', 'APPDATA', 'ProgramFiles', 'PATH']) {
    env[name] = process.env[name]
  }
  Object.assign(env, { GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1' })
  env[envKey] = JSON.stringify({
    ...spec, directory, id: path.basename(directory), controller: process.pid, deadline: Date.now() + deadlineMs, proof
  })
  const child = spawn(path.join(env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File',
      fileURLToPath(new URL(script, import.meta.url))],
    { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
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
  const abort = () => stop('cancelled')
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()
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
  signal?.removeEventListener('abort', abort)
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
