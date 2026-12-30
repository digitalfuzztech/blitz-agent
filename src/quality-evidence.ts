import { artifactBytes, digest } from './execution-adapter.ts'
import type { Capture } from './execution-adapter.ts'
import type { QualityKind } from './quality-policy.ts'
import { qualityBuild, staticSourceDiagnostics } from './static-application.ts'
import { readdirSync } from 'node:fs'
import path from 'node:path'

export function qualityEvidence(capture: Capture, trusted: boolean, directory: string, kind: QualityKind,
  viewports: {width: number; height: number}[], config?: any) {
  const base = { durationMs: capture.elapsedMs, receipt: capture.receipt, supervisorExit: capture.supervisorExit }
  if (!trusted || !capture.receipt || capture.overflow || capture.reason || capture.receipt.terminated) {
    return { ...base, status: 'UNCERTAIN', category: 'uncertain', reason: capture.reason ?? 'unverified-process' }
  }
  if (kind==='node') {
    try {
      const root=path.join(directory,'gate-output')
      const files=readdirSync(root).sort()
      if(files.length>16) throw Error('Too many gate artifacts.')
      const artifacts=files.map(file=>({file,sha256:digest(artifactBytes(root,file))}))
      const stdout=capture.stdout.toString('utf8')
      const testCount=config?.nodeTest ? Number(/^# tests ([0-9]+)\r?$/m.exec(stdout)?.[1]??0) : undefined
      const passed=capture.receipt.exitCode===0 && (!config?.nodeTest ||
        testCount!>0 && /^# fail 0\r?$/m.test(stdout) && /^# cancelled 0\r?$/m.test(stdout) &&
          Number(/^# pass ([0-9]+)\r?$/m.exec(stdout)?.[1]??0)>0)
      return {...base,status:passed?'PASS':'FAIL',category:passed?null:'deterministic',
        reason:passed?'verified':capture.receipt.exitCode===0?'missing-test-evidence':'reviewed-node-command-exit',artifacts,
        ...(testCount===undefined?{}:{testCount}),
        output:{stdoutBytes:capture.stdout.length,stderrBytes:capture.stderr.length,
          stdoutSha256:digest(capture.stdout),stderrSha256:digest(capture.stderr)}}
    } catch {
      return {...base,status:'UNCERTAIN',category:'uncertain',reason:'unsafe-gate-artifacts'}
    }
  }
  try {
    const record = JSON.parse(capture.stdout.toString('utf8'))
    if (record.status === 'BLOCKED' && capture.receipt.exitCode === 2) {
      const detail = config?.package_browser && ['browser-start','browser-endpoint','browser-command','browser-timeout',
        'browser-navigation','browser-render','browser-loopback-denied','browser-assets','browser-unavailable'].includes(record.detail)?
        record.detail:undefined
      return { ...base, status: 'BLOCKED', category: 'environment', reason: 'verifier-environment', ...(detail?{diagnostic:detail}:{}) }
    }
    if (capture.receipt.exitCode !== 0 || !['PASS', 'FAIL'].includes(record.status) ||
      (record.status === 'PASS') !== (record.reason === 'verified') ||
      !['verified', 'acceptance-values', 'data-schema', 'browser-assertion', 'static-source'].includes(record.reason)) throw new Error()
    const diagnostic = record.reason === 'static-source' && staticSourceDiagnostics.includes(record.diagnostic) ? record.diagnostic as string : undefined
    let browser
    let build
    if (kind === 'build' && record.status === 'PASS') {
      const input = JSON.parse(artifactBytes(directory, 'gate-input.json').toString('utf8'))
      const {file,html} = qualityBuild(config,input)
      const bytes = artifactBytes(directory, file)
      if (!bytes.equals(Buffer.from(html))) throw new Error()
      build = { file, sha256: digest(bytes) }
    }
    if (kind === 'browser' && !['data-schema','static-source'].includes(record.reason)) {
      if (typeof record.browser !== 'string' || !/^[a-zA-Z]+\/[0-9.]+$/.test(record.browser) ||
        !Number.isSafeInteger(record.consoleErrors) || record.consoleErrors < 0 ||
        record.checks.length !== viewports.length) throw new Error()
      const screenshots = viewports.map(({ width, height }, index) => {
        const check = record.checks[index]
        const file = `viewport-${index + 1}.png`
        const bytes = artifactBytes(config?.package_browser?path.join(directory,'gate-output'):directory, file)
        if (check.width !== width || check.height !== height || check.screenshot !== file ||
          bytes.length < 64 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
          bytes.toString('ascii', 12, 16) !== 'IHDR' || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height ||
          ['content', 'interaction', 'accessible', 'layout'].some(key => typeof check[key] !== 'boolean')) throw new Error()
        const { content, interaction, accessible, layout } = check
        let assertions: {op:string;target:string;passed:boolean}[] | undefined
        if (config?.version === 2 || config?.package_browser) {
          const expected = (config.package_browser??config).checks.filter(({op}: any)=>op !== 'tab' && op !== 'space')
          if (!Array.isArray(check.assertions) || check.assertions.length !== expected.length ||
            !check.assertions.every((entry: any, i: number)=>entry.op===expected[i].op && entry.target===expected[i].target &&
              typeof entry.passed==='boolean') || interaction !== check.assertions.every((entry: any)=>entry.passed)) throw new Error()
          assertions = check.assertions.map(({op,target,passed}: any)=>({op,target,passed}))
        }
        return { file, sha256: digest(bytes), width, height, content, interaction, accessible, layout, ...(assertions ? { assertions } : {}) }
      })
      const pass = record.consoleErrors === 0 && screenshots.every(item =>
        item.content && item.interaction && item.accessible && item.layout)
      if (pass !== (record.status === 'PASS')) throw new Error()
      browser = { product: record.browser, consoleErrors: record.consoleErrors, screenshots }
    } else if (kind === 'browser' && record.status === 'PASS') throw new Error()
    return { ...base, status: record.status as 'PASS' | 'FAIL', category: record.status === 'FAIL' ? 'deterministic' : null,
      reason: record.reason as string, ...(diagnostic ? { diagnostic } : {}), browser, build }
  } catch {
    return { ...base, status: 'UNCERTAIN', category: 'uncertain', reason: 'missing-or-invalid-gate-evidence' }
  }
}
