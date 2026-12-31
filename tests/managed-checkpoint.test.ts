import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { canonical, contains } from '../src/contract.ts'

const source = fileURLToPath(new URL('../', import.meta.url))
for (const [scenario, name] of [
  ['recovery','quality continuation fences duplicate attempts and reuses durable build evidence'],
  ['lineage','a repaired writer recovers using its retained planning run and original repair budget'],
  ['approve','another synthetic writer reaches managed review with real gates and one concurrent decision'],
  ['review','approval survives restart and refuses missing, failed or changed evidence'],
  ['reject','rejection preserves evidence and repair accounting without launching another writer'],
  ['refuse','recovery refuses absent trust, changed scope, interrupted gates and exhausted authority'],
  ['scheduler-queue','durable multi-project queue orders eligible work, binds approvals and fences dispatch'],
  ['scheduler-handoff','scheduler releases a successful recovered task before dispatching another project'],
  ['scheduler-budget','scheduler refuses exhausted task budgets and a replaced authentication allocation before launch'],
  ['scheduler-review','scheduler resumes one original writer and releases dependencies only after review'],
  ['scheduler-terminal','scheduler preserves failed and rejected outcomes and refuses dependent work'],
  ['scheduler-stop','competing scheduler processes are fenced and an operator stop drains the current task'],
  ['scheduler-interrupt','interrupted scheduler can restart without replaying an ambiguous gate'],
  ['early-writer-review','early writer exit review persists failure and releases ownership atomically after restart'],
  ['early-writer-integrity','early writer review refuses worker-only evidence and mismatched run, phase or process identities'],
  ['early-writer-effects','early writer review refuses model activity and changed worktree, protection, contract or Git evidence'],
  ['early-writer-approval','early writer review requires an explicit note and rejects stale or conflicting revisions'],
  ['static-quality','managed static application builds, passes real desktop and mobile interactions, and survives reopened review']
]) {
  test(name, t => {
    const temp = canonical(tmpdir())
    // Edge needs room for nested temporary profile files under the phase directory.
    const root = canonical(mkdtempSync(path.join(temp,'fc-')))
    t.after(() => {
      assert(contains(temp,root) && path.dirname(root) === temp && /^fc-[a-z0-9]{6}$/i.test(path.basename(root)))
      rmSync(root,{recursive:true,force:true,maxRetries:4})
    })
    cpSync(path.join(source,'src'),path.join(root,'src'),{recursive:true})
    mkdirSync(path.join(root,'tests','support'),{recursive:true})
    for (const file of ['no-codex.mjs','managed-checkpoint-scenario.ts']) {
      copyFileSync(path.join(source,'tests','support',file),path.join(root,'tests','support',file))
    }
    copyFileSync(path.join(source,'package.json'),path.join(root,'package.json'))
    copyFileSync(path.join(source,'.factory-tmp','native-test-quality-b403','source','factory.project.json'),
      path.join(root,'contract-template.json'))
    const child = spawnSync(process.execPath,
      ['--import','./tests/support/no-codex.mjs','tests/support/managed-checkpoint-scenario.ts',scenario],
      { cwd:root, timeout:65_000, encoding:'utf8', windowsHide:true })
    assert.equal(child.status,0,child.error?.message || child.stdout + child.stderr)
  })
}
