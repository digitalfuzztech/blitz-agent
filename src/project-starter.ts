import { lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, canonical, overlaps } from './contract.ts'
import { controllerDb } from './controlled-policy.ts'
import { artifactBytes, digest } from './execution-adapter.ts'
import { inspectLocalProject } from './local-onboarding.ts'
import { validatePackageBrowser } from './package-development.ts'
import type { BrowserChecks } from './package-development.ts'

const template = fileURLToPath(new URL('../templates/react-vite',import.meta.url))
const nodeFiles = new Map([
  ['package.json','{"private":true,"type":"module"}\n'],
  ['src/index.js','export const ready = () => true\n'],
  ['test/smoke.test.js',"import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { ready } from '../src/index.js'\ntest('application loads', () => assert.equal(ready(), true))\n"]
])

function entry(file: string) {
  return lstatSync(file,{throwIfNoEntry:false})
}

export function starterTarget(input:string, occupied:readonly string[] = []) {
  const root=path.resolve(input)
  assert(canonical(root,true)===root && ![path.dirname(controllerDb),...occupied].some(dir=>overlaps(dir,root)),
    'STARTER_TARGET','Choose a canonical target outside the factory and other registered projects.')
  const current=entry(root)
  assert(!current || current.isDirectory() && !current.isSymbolicLink() && readdirSync(root).length===0,
    'STARTER_TARGET','The starter needs a missing or completely empty directory. Use project onboard for existing code.')
  for(let dir=path.dirname(root);;dir=path.dirname(dir)) {
    const stat=entry(dir)
    assert(!stat || stat.isDirectory() && !stat.isSymbolicLink() && !entry(path.join(dir,'.git')),
      'STARTER_TARGET','Choose a project directory outside existing Git working trees and redirected folders.')
    if(path.dirname(dir)===dir) break
  }
  return root
}

function materialize(root:string, files:ReadonlyMap<string,string|Buffer>, occupied:readonly string[]) {
  starterTarget(root,occupied)
  if(!entry(root)) mkdirSync(root,{recursive:true})
  for(const [name,bytes] of files) {
    const file=path.join(root,name)
    const parent=path.dirname(file)
    assert(canonical(file,true)===file,'STARTER_TARGET','The starter destination was redirected.')
    mkdirSync(parent,{recursive:true})
    assert(canonical(parent)===parent,'STARTER_TARGET','The starter destination was redirected.')
    writeFileSync(file,bytes,{flag:'wx'})
  }
}

export function createNodeStarter(root:string, occupied:readonly string[]) {
  materialize(root,nodeFiles,occupied)
}

export function reactStarter(checks?:BrowserChecks) {
  const reviewed=inspectLocalProject(template)
  assert(reviewed.packageBrowser && reviewed.provisioning && !reviewed.blockers.length,
    'STARTER_TEMPLATE','The packaged starter is missing its reviewed controls or dependency lock.')
  const browser=checks ? validatePackageBrowser({...reviewed.packageBrowser,
    preflight_checks:reviewed.packageBrowser.checks,checks}) : reviewed.packageBrowser
  const files=new Map<string,string|Buffer>()
  for(const item of reviewed.files) {
    const file=path.join(template,item.path)
    const bytes=artifactBytes(path.dirname(file),path.basename(file))
    assert(digest(bytes)===item.hash,'STARTER_TEMPLATE','A starter file changed during review.')
    files.set(item.path,item.path==='blitz.browser.json'?JSON.stringify(browser,null,2)+'\n':bytes)
  }
  return {reviewed,browser,create(root:string,occupied:readonly string[]) {
    materialize(root,files,occupied)
    return inspectLocalProject(root)
  }}
}
