import { artifactBytes, digest } from './execution-adapter.ts'
import type { Capture } from './execution-adapter.ts'
import type { QualityKind } from './quality-policy.ts'
import { compileQualityPage } from './quality-page.ts'

export function qualityEvidence(capture: Capture, trusted: boolean, directory: string, kind: QualityKind,
  viewports: {width: number; height: number}[]) {
  const base = { durationMs: capture.elapsedMs, receipt: capture.receipt, supervisorExit: capture.supervisorExit }
  if (!trusted || !capture.receipt || capture.overflow || capture.reason || capture.receipt.terminated) {
    return { ...base, status: 'UNCERTAIN', category: 'uncertain', reason: capture.reason ?? 'unverified-process' }
  }
  try {
    const record = JSON.parse(capture.stdout.toString('utf8'))
    if (record.status === 'BLOCKED' && capture.receipt.exitCode === 2) {
      return { ...base, status: 'BLOCKED', category: 'environment', reason: 'verifier-environment' }
    }
    if (capture.receipt.exitCode !== 0 || !['PASS', 'FAIL'].includes(record.status) ||
      (record.status === 'PASS') !== (record.reason === 'verified') ||
      !['verified', 'acceptance-values', 'data-schema', 'browser-assertion'].includes(record.reason)) throw new Error()
    let browser
    let build
    if (kind === 'build' && record.status === 'PASS') {
      const input = JSON.parse(artifactBytes(directory, 'gate-input.json').toString('utf8'))
      const bytes = artifactBytes(directory, 'faq.html')
      if (!bytes.equals(Buffer.from(compileQualityPage(input)))) throw new Error()
      build = { file: 'faq.html', sha256: digest(bytes) }
    }
    if (kind === 'browser' && record.reason !== 'data-schema') {
      if (typeof record.browser !== 'string' || !/^[a-zA-Z]+\/[0-9.]+$/.test(record.browser) ||
        !Number.isSafeInteger(record.consoleErrors) || record.consoleErrors < 0 ||
        record.checks.length !== viewports.length) throw new Error()
      const screenshots = viewports.map(({ width, height }, index) => {
        const check = record.checks[index]
        const file = `viewport-${index + 1}.png`
        const bytes = artifactBytes(directory, file)
        if (check.width !== width || check.height !== height || check.screenshot !== file ||
          bytes.length < 64 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
          bytes.toString('ascii', 12, 16) !== 'IHDR' || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height ||
          ['content', 'interaction', 'accessible', 'layout'].some(key => typeof check[key] !== 'boolean')) throw new Error()
        const { content, interaction, accessible, layout } = check
        return { file, sha256: digest(bytes), width, height, content, interaction, accessible, layout }
      })
      const pass = record.consoleErrors === 0 && screenshots.every(item =>
        item.content && item.interaction && item.accessible && item.layout)
      if (pass !== (record.status === 'PASS')) throw new Error()
      browser = { product: record.browser, consoleErrors: record.consoleErrors, screenshots }
    } else if (kind === 'browser' && record.status === 'PASS') throw new Error()
    return { ...base, status: record.status as 'PASS' | 'FAIL', category: record.status === 'FAIL' ? 'deterministic' : null,
      reason: record.reason as string, browser, build }
  } catch {
    return { ...base, status: 'UNCERTAIN', category: 'uncertain', reason: 'missing-or-invalid-gate-evidence' }
  }
}
