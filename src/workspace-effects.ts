import { lstatSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { artifactBytes, digest, directoryIdentity } from './execution-adapter.ts'
import { assert, canonical } from './contract.ts'

export type Manifest = Record<string, string>
export type Change = { path: string; operation: 'add' | 'modify' | 'delete' }

export function manifest(root: string): Manifest {
  const entries: [string, string][] = []
  function walk(directory: string, prefix: string) {
    assert(prefix.split('/').length <= 16, 'WORKSPACE_CONTENTS', 'Snapshot exceeds maximum depth.')
    for (const name of readdirSync(directory).sort()) {
      assert(entries.length < 512 && /^[a-z0-9_.-]+$/i.test(name), 'WORKSPACE_CONTENTS',
        'Snapshot requires a bounded tree of ordinary Windows filenames.')
      const file = path.join(directory, name)
      const key = prefix + name
      const info = lstatSync(file)
      assert(!info.isSymbolicLink() && canonical(file) === file, 'WORKSPACE_CONTENTS', 'Snapshot contains a redirected path.')
      if (info.isDirectory()) {
        entries.push([key + '/', directoryIdentity(file)])
        walk(file, key + '/')
      } else {
        entries.push([key, digest(artifactBytes(directory, name))])
      }
    }
  }
  const identity = directoryIdentity(root)
  walk(root, '')
  assert(identity === directoryIdentity(root), 'WORKSPACE_CONTENTS', 'Snapshot root changed.')
  return Object.fromEntries([['/', identity], ...entries])
}

export function verifyEffects(before: Manifest, after: Manifest, allowed: readonly Change[]) {
  const changes: Change[] = []
  for (const name of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    if (before[name] === after[name]) continue
    const operation = !Object.hasOwn(before, name) ? 'add' : !Object.hasOwn(after, name) ? 'delete' : 'modify'
    changes.push({ path: name, operation })
  }
  return { changes, violations: changes.filter(change => !allowed.some(entry =>
    entry.path === change.path && entry.operation === change.operation)) }
}

export function exactBytesGate(actual: Buffer, expected: string) {
  return actual.equals(Buffer.from(expected, 'utf8'))
}

// Keep the persisted gate verdict a boolean even with a controlled policy.
export function writeVerificationPassed(checks: readonly { passed: boolean }[], policy: unknown, exactScope: boolean): boolean {
  return checks.every(check => check.passed === true) && (Boolean(policy) || exactScope)
}
