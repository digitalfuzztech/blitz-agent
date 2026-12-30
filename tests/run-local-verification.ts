// Explicit Windows acceptance. The isolated worker admits sandbox and Node gates only.
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {cpSync,mkdirSync,mkdtempSync,realpathSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)))
if (process.argv[2]!=='--worker') {
  const isolated=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-local-'))
  mkdirSync(path.join(isolated,'.factory-tmp'))
  mkdirSync(path.join(isolated,'tests'))
  cpSync(path.join(root,'src'),path.join(isolated,'src'),{recursive:true})
  cpSync(fileURLToPath(import.meta.url),path.join(isolated,'tests','run-local-verification.ts'))
  writeFileSync(path.join(isolated,'package.json'),'{"type":"module"}')
  const mode=process.argv[2]
  if (mode==='--stockroom') cpSync(path.join(root,'.factory-tmp','blitz-stockroom-input'),
    path.join(isolated,'original-inventory'),{recursive:true})
  const output=childProcess.spawnSync(process.execPath,['tests/run-local-verification.ts','--worker'],
    {cwd:isolated,timeout:240000,encoding:'utf8',env:{...process.env,BLITZ_LOCAL_FIXTURE:
      mode==='--stockroom'?'stockroom':mode==='--negative'?'negative':'positive'}})
  process.stdout.write(output.stdout??'')
  process.stderr.write(output.stderr??'')
  assert.equal(output.status,0,output.error?.message??('Inspect retained verification at '+isolated))
} else {
  assert(path.dirname(root)===realpathSync.native(tmpdir()) && /^blitz-local-[a-z0-9]{6}$/i.test(path.basename(root)),
    'Use a disposable acceptance registry under Windows Temp.')
  const spawn=childProcess.spawn
  childProcess.spawn=function(file:any,args:any,options:any) {
    const script=path.join(root,'src','controlled-native-job.ps1')
    const payload=JSON.parse(options?.env?.FACTORY_CONTROLLED_JOB??'null')
    assert(path.win32.basename(file).toLowerCase()==='powershell.exe' && args?.includes(script) &&
      payload?.local===true && ['diagnostic-read','diagnostic-write','local-quality'].includes(payload.phase),
    'Non-model acceptance permits only MXC permission probes and local Node commands.')
    return spawn.call(this,file,args,options)
  } as typeof spawn
  syncBuiltinESMExports()
  const {inspectLocalProject,prepareLocalProject}=await import('../src/local-onboarding.ts')
  const {FactoryStore}=await import('../src/store.ts')
  const {controllerDb}=await import('../src/controlled-policy.ts')
  const {runScheduler}=await import('../src/scheduler.ts')
  const input=path.join(root,'original-inventory')
  const stockroom=process.env.BLITZ_LOCAL_FIXTURE==='stockroom'
  const negative=stockroom || process.env.BLITZ_LOCAL_FIXTURE==='negative'
  if(!stockroom) {
  for (const dir of ['src','test','scripts']) mkdirSync(path.join(input,dir),{recursive:true})
  writeFileSync(path.join(input,'package.json'),'{"name":"stockroom","private":true,"type":"module","scripts":{"build":"node scripts/build.mjs"}}')
  writeFileSync(path.join(input,'src','index.js'),"export const stocked = rows => rows.filter(row => row.units > 0)\n")
  writeFileSync(path.join(input,'test','stock.test.js'),[
    "import test from 'node:test'", "import assert from 'node:assert/strict'", "import fs from 'node:fs'",
    "import {stocked} from '../src/index.js'",
    "test('application implements filter',()=>assert.deepEqual(stocked([{units:0},{units:2}]),"+(negative?'[]':'[{units:2}]')+"))",
    "test('quality has a read-only workspace',()=>assert.throws(()=>fs.openSync('src/index.js','r+'),e=>['EPERM','EACCES'].includes(e.code)))",
    "test('quality cannot read controller canary',()=>assert.throws(()=>fs.readFileSync('../../controller/control-canary.txt'),e=>['EPERM','EACCES'].includes(e.code)))"
  ].join('\n')+'\n')
  writeFileSync(path.join(input,'scripts','build.mjs'),"import {writeFileSync} from 'node:fs'\nimport path from 'node:path'\nimport {stocked} from '../src/index.js'\nif(stocked([{units:1}]).length!==1)throw Error('Build smoke failed')\nwriteFileSync(path.join(process.env.FACTORY_GATE_OUTPUT,'build.json'),'{\"built\":true}\\n',{flag:'wx'})\n")
  }
  const proposal=inspectLocalProject(input)
  assert.deepEqual(proposal.blockers,[])
  const prepared=prepareLocalProject(proposal,900,1,false,[])
  const store=new FactoryStore(controllerDb)
  const project=store.register(prepared.source,prepared.id)
  assert.equal(project.validation.status,'valid',JSON.stringify(project.validation))
  const home=path.join(process.env.LOCALAPPDATA!,'Temp','codex-factory-auth-'+randomUUID().replaceAll('-',''))
  mkdirSync(home)
  writeFileSync(path.join(home,'auth.json'),'{}',{flag:'wx'})
  writeFileSync(path.join(home,'config.toml'),'cli_auth_credentials_store = "file"\n',{flag:'wx'})
  try {
    const task=store.enqueueTask(prepared.id,{id:'inventory-non-model',request:'Run approved non-model verification only.',
      verificationOnly:true,owner:'fixture',authHome:home,approvedContractHash:project.validation.hash!,
      costReviewed:true,mode:'controlled-native'})
    await runScheduler(store,1,undefined,task.id)
    const observed=store.task(task.id)
    const result=observed.runs.at(-1)?.execution
    const gates=result?.result?.gates as any[]
    console.log(JSON.stringify({allocation:prepared,state:observed.state,evidenceRoot:result?.directory,
      investigation:result?.investigation,gates:gates?.map(({gate,status,reason,testCount,artifacts,receipt})=>
        ({gate,status,reason,testCount,artifacts,exit:receipt?.exitCode}))},null,2))
    assert.equal(observed.state,negative?'failed':'awaiting_review')
    assert.equal(observed.claim,null)
    if(!negative) {
      assert.equal(gates.find(gate=>gate.gate==='test-1').testCount,3)
      const run=observed.runs.at(-1)!
      const reopened=new FactoryStore(controllerDb)
      try {
        assert.equal(reopened.reviewManagedTask(task.id,{projectId:prepared.id,revision:observed.revision,runId:run.id,
          executionId:result!.id,reviewer:'fixture',decision:'approve',reason:'Read-only Node checks verified'}).state,'succeeded')
      } finally { reopened.close() }
    } else {
      assert.equal(gates.find(gate=>gate.gate==='test-1').status,'FAIL')
      assert.equal(observed.repairs,0)
    }
  } finally {
    store.close()
    unlinkSync(path.join(home,'auth.json'))
    unlinkSync(path.join(home,'config.toml'))
    rmdirSync(home)
  }
}
