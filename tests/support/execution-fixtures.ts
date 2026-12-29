import path from 'node:path'
import os from 'node:os'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { canonical } from '../../src/contract.ts'

export const schema = { type: 'object', required: ['status'], additionalProperties: false,
  properties: { status: { type: 'string', const: 'ok' } } }
export const success = { status: 'ok' }
export function fixture(t: any) {
  const base = canonical(mkdtempSync(path.join(os.tmpdir(), 'factory-engine-')))
  const cleanup: Array<() => void> = []
  t.after(() => {
    for (const callback of cleanup) callback()
    rmSync(base, { recursive: true, force: true })
  })
  function launch(mode: string, args: string[] = []) {
    const directory = path.join(base, mode)
    mkdirSync(directory)
    return { directory, output: directory, cwd: base, mode, args }
  }
  return { base, launch, cleanup }
}

