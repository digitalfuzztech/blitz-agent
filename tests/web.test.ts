import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical } from '../src/contract.ts'

const source=fileURLToPath(new URL('../',import.meta.url))
const dist=path.join(source,'web','dist')
test('loopback API protects projects, conversations, approvals, SSE, attachments and restart state',t=>{
  const temp=canonical(tmpdir())
  const base=canonical(mkdtempSync(path.join(temp,'blitz-web-')))
  t.after(()=>{
    assert(path.dirname(base)===temp && /^blitz-web-[a-z0-9]{6}$/i.test(path.basename(base)) && canonical(base)===base)
    rmSync(base,{recursive:true,force:true,maxRetries:4})
  })
  const root=path.join(base,'factory')
  mkdirSync(path.join(root,'tests','support'),{recursive:true})
  cpSync(path.join(source,'src'),path.join(root,'src'),{recursive:true})
  copyFileSync(path.join(source,'package.json'),path.join(root,'package.json'))
  for(const file of ['no-codex.mjs','web-scenario.ts'])copyFileSync(path.join(source,'tests','support',file),path.join(root,'tests','support',file))
  const child=spawnSync(process.execPath,['--import','./tests/support/no-codex.mjs','tests/support/web-scenario.ts','api',dist],
    {cwd:root,encoding:'utf8',timeout:50000,windowsHide:true})
  assert.equal(child.status,0,child.error?.message??child.stderr+child.stdout)
})

test('graphical delivery review verifies real supervised gate evidence and persists one revision-bound decision',t=>{
  const temp=canonical(tmpdir())
  const root=canonical(mkdtempSync(path.join(temp,'fc-')))
  t.after(()=>{
    assert(path.dirname(root)===temp && /^fc-[a-z0-9]{6}$/i.test(path.basename(root)) && canonical(root)===root)
    rmSync(root,{recursive:true,force:true,maxRetries:4})
  })
  mkdirSync(path.join(root,'tests','support'),{recursive:true})
  cpSync(path.join(source,'src'),path.join(root,'src'),{recursive:true})
  copyFileSync(path.join(source,'package.json'),path.join(root,'package.json'))
  copyFileSync(path.join(source,'.factory-tmp','native-test-quality-b403','source','factory.project.json'),path.join(root,'contract-template.json'))
  for(const file of ['no-codex.mjs','managed-checkpoint-scenario.ts'])
    copyFileSync(path.join(source,'tests','support',file),path.join(root,'tests','support',file))
  const child=spawnSync(process.execPath,['--import','./tests/support/no-codex.mjs','tests/support/managed-checkpoint-scenario.ts','web-review',dist],
    {cwd:root,encoding:'utf8',timeout:65000,windowsHide:true})
  assert.equal(child.status,0,child.error?.message??child.stderr+child.stdout)
})
