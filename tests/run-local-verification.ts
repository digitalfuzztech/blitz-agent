// Explicit Windows acceptance. The isolated worker admits sandbox and Node gates only.
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)))
if (process.argv[2]==='--npm-offline') {
  const {provisionNpm}=await import('../src/package-provisioning.ts')
  const allocation=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-npm-'))
  const input=path.join(allocation,'input')
  mkdirSync(input)
  writeFileSync(path.join(input,'package.json'),JSON.stringify({
    name:'offline-provisioning-check',version:'1.0.0',private:true,
    scripts:{preinstall:'node -e "process.exit(43)"'}
  }))
  writeFileSync(path.join(input,'package-lock.json'),JSON.stringify({lockfileVersion:3,
    packages:{'':{name:'offline-provisioning-check',version:'1.0.0'}}}))
  console.log(JSON.stringify(provisionNpm(input,path.join(allocation,'output'),'offline')))
} else if (process.argv[2]!=='--worker') {
  const isolated=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-local-'))
  mkdirSync(path.join(isolated,'.factory-tmp'))
  mkdirSync(path.join(isolated,'tests'))
  cpSync(path.join(root,'src'),path.join(isolated,'src'),{recursive:true})
  cpSync(fileURLToPath(import.meta.url),path.join(isolated,'tests','run-local-verification.ts'))
  writeFileSync(path.join(isolated,'package.json'),'{"type":"module"}')
  const mode=process.argv[2]
  if (mode==='--stockroom') cpSync(path.join(root,'.factory-tmp','blitz-stockroom-input'),
    path.join(isolated,'original-inventory'),{recursive:true})
  if (mode==='--compiler' || mode==='--vite') {
    const fixture=path.join(isolated,'package-project')
    mkdirSync(path.join(fixture,'src'),{recursive:true})
    const vite=mode==='--vite'
    const dependencies=vite?['vite','rollup','@rollup/rollup-win32-x64-msvc','esbuild','@esbuild/win32-x64',
      'postcss','picocolors','source-map-js','nanoid','react','react-dom','scheduler','typescript']:['typescript']
    for (const name of dependencies) cpSync(path.resolve(process.argv[3],'node_modules',name),
      path.join(fixture,'node_modules',name),{recursive:true})
    const lintSource=vite && process.argv[4]?path.resolve(process.argv[4],'node_modules'):undefined
    if(lintSource) {
      const copied=new Set<string>()
      function copyLint(name:string) {
        if(copied.has(name)) return
        assert(/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(name) && copied.size<250)
        copied.add(name)
        const from=path.join(lintSource!,name)
        const info=JSON.parse(readFileSync(path.join(from,'package.json'),'utf8'))
        const destination=path.join(fixture,'node_modules',name)
        if(!existsSync(destination)) cpSync(from,destination,{recursive:true})
        for(const child of Object.keys(info.dependencies??{})) {
          if(!existsSync(path.join(from,'node_modules',child))) copyLint(child)
        }
      }
      copyLint('eslint')
      writeFileSync(path.join(fixture,'eslint.config.mjs'),
        "export default [{files:['src/**/*.jsx'], languageOptions:{parserOptions:{ecmaFeatures:{jsx:true}}}, rules:{'no-debugger':'error'}}]\n")
    }
    writeFileSync(path.join(fixture,'package.json'),JSON.stringify({name:'package-project',
      type:'module',scripts:{build:vite?'vite build':'tsc -b',...(lintSource?{lint:'eslint src'}:{})},
      devDependencies:vite?{vite:'*',react:'*','react-dom':'*',typescript:'*',...(lintSource?{eslint:'*'}:{})}:{typescript:'5'}}))
    writeFileSync(path.join(fixture,'package-lock.json'),'{"name":"package-project","lockfileVersion":3}')
    if(vite) {
      mkdirSync(path.join(fixture,'test'))
      writeFileSync(path.join(fixture,'index.html'),'<html lang="en"><meta name="viewport" content="width=device-width"><main id="root"></main><script type="module" src="/src/main.jsx"></script></html>')
      writeFileSync(path.join(fixture,'vite.config.mjs'),'export default { css: { postcss: { plugins: [] } } }\n')
      writeFileSync(path.join(fixture,'tsconfig.json'),'{"compilerOptions":{"strict":true},"include":["src/inventory.ts"]}')
      writeFileSync(path.join(fixture,'src/inventory.ts'),'export const countStock = (units: number[]) => units.filter(value=>value>0).length\n')
      writeFileSync(path.join(fixture,'test/inventory.test.js'),"import test from 'node:test'; import assert from 'node:assert/strict'; import {countStock} from '../src/inventory.ts'; test('inventory excludes empty stock',()=>assert.equal(countStock([2,0,1]),2));")
      writeFileSync(path.join(fixture,'src/main.jsx'),"import React, { useState } from 'react'; import { createRoot } from 'react-dom/client'; import { countStock } from './inventory.ts'; function App(){ const [shown, show]=useState(false); return <><h1>Package preflight</h1><button id=\"show\" onClick={()=>show(true)}>Show inventory</button>{shown && <p id=\"count\">{countStock([2,0,1])} stocked products</p>}</> }; createRoot(document.getElementById('root')).render(<App/>);")
      writeFileSync(path.join(fixture,'blitz.browser.json'),JSON.stringify({output:'dist',route:'/',
        viewports:[{width:1440,height:900},{width:390,height:844}],checks:[
          {op:'text',target:'h1',expected:'Package preflight'},{op:'click',target:'#show',expected:null},
          {op:'text',target:'#count',expected:'2 stocked products'}
        ]}))
    } else {
      writeFileSync(path.join(fixture,'tsconfig.json'),'{"compilerOptions":{"strict":true,"outDir":"dist"},"include":["src"]}')
      writeFileSync(path.join(fixture,'src/index.ts'),'export const inventory: number = 7\n')
    }
  }
  const output=childProcess.spawnSync(process.execPath,['tests/run-local-verification.ts','--worker'],
    {cwd:isolated,timeout:720000,encoding:'utf8',env:{...process.env,BLITZ_LOCAL_FIXTURE:
      mode==='--stockroom'?'stockroom':mode==='--negative'?'negative':['--package','--compiler','--vite'].includes(mode??'')?'package':'positive',
      BLITZ_SYNTHETIC_WEB:mode==='--vite'?'1':undefined,
      BLITZ_PACKAGE_FIXTURE:mode==='--package'?path.resolve(process.argv[3]):
        ['--compiler','--vite'].includes(mode??'')?path.join(isolated,'package-project'):undefined}})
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
    const quality=JSON.parse(options?.env?.FACTORY_QUALITY_JOB??'null')
    const hostBrowser=process.env.BLITZ_LOCAL_FIXTURE==='package' && args?.includes(path.join(root,'src','quality-job.ps1')) &&
      quality?.kind==='package-browser' && quality.directory.startsWith(path.join(root,'.factory-tmp')+path.sep)
    assert(path.win32.basename(file).toLowerCase()==='powershell.exe' && (hostBrowser ||
      args?.includes(script) && payload?.local===true && ['diagnostic-read','diagnostic-write','local-quality'].includes(payload.phase)),
    'Non-model acceptance permits only MXC probes, reviewed quality commands and the fixture browser gate.')
    const child=spawn.call(this,file,args,options)
    if(process.env.BLITZ_LOCAL_FIXTURE==='package' && (payload?.packageTool||hostBrowser)) {
      const found=new Set<string>()
      child.stderr?.on('data',(bytes:Buffer)=>{
        const terms=bytes.toString('utf8').match(/EPERM|EACCES|ENOENT|MODULE_NOT_FOUND|ERR_[A-Z_]+|TS\d{4}|Google Fonts|Unknown argument|Access is denied|Failed to fetch|unable to verify|Failed to load|permission denied|No files matching|esbuild\.exe|spawnSync/gi)??[]
        for(const term of terms) found.add(term)
        for (const call of bytes.toString('utf8').matchAll(/\b(?:syscall: ?'|operation not permitted, )([a-z_]+)\b/gi))
          found.add('syscall='+call[1])
        for (const location of bytes.toString('utf8').matchAll(/\bpath: '([^'\r\n]+)'/g)) {
          const native=location[1].replaceAll('\\\\','\\')
          const leaf=path.basename(native)
          const relative=path.relative(root,native)
          if(leaf==='package.json' && !relative.startsWith('..') && !path.isAbsolute(relative)) found.add('fixture-file='+relative)
          const category=/^[a-z0-9_.-]{1,80}$/i.test(leaf)&&!/(?:secret|credential|auth|token|\.env)/i.test(leaf)?leaf:
            location[1].match(/node_modules|package-tools|controller|Windows|AppData/i)?.[0]??'other'
          found.add('path-scope='+category)
        }
      })
      child.on('close',()=>{
        if(found.size) process.stderr.write((payload?.packageTool?.path??'browser')+': '+[...found].join(', ')+'\n')
      })
      if(hostBrowser) child.stdout?.on('data',(bytes:Buffer)=>{
        const code=/"detail":"(browser-[a-z-]+)"/.exec(bytes.toString('utf8'))?.[1]
        if(code) process.stderr.write('browser: '+code+'\n')
      })
      if(hostBrowser && process.env.BLITZ_SYNTHETIC_WEB==='1')
        child.stderr?.on('data',(bytes:Buffer)=>process.stderr.write(bytes.toString('utf8').replace(/FACTORY_SUPERVISOR_COMPLETED=[a-f0-9]+/g,'')))
    }
    return child
  } as typeof spawn
  syncBuiltinESMExports()
  const {inspectLocalProject,prepareLocalProject}=await import('../src/local-onboarding.ts')
  const {FactoryStore}=await import('../src/store.ts')
  const {controllerDb}=await import('../src/controlled-policy.ts')
  const {runScheduler}=await import('../src/scheduler.ts')
  const packageFixture=process.env.BLITZ_LOCAL_FIXTURE==='package'
  const input=packageFixture?process.env.BLITZ_PACKAGE_FIXTURE!:path.join(root,'original-inventory')
  const stockroom=process.env.BLITZ_LOCAL_FIXTURE==='stockroom'
  const negative=stockroom || process.env.BLITZ_LOCAL_FIXTURE==='negative'
  if(!stockroom && !packageFixture) {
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
  const prepared=prepareLocalProject(proposal,900,1,false,[],undefined,!!proposal.packageBrowser)
  const store=new FactoryStore(controllerDb)
  const project=store.register(prepared.source,prepared.id)
  assert.equal(project.validation.status,'valid',JSON.stringify(project.validation))
  const home=path.join(process.env.LOCALAPPDATA!,'Temp','codex-factory-auth-'+randomUUID().replaceAll('-',''))
  mkdirSync(home)
  writeFileSync(path.join(home,'auth.json'),'{}',{flag:'wx'})
  writeFileSync(path.join(home,'config.toml'),'cli_auth_credentials_store = "file"\n',{flag:'wx'})
  try {
    if(packageFixture) {
      assert.throws(()=>store.enqueueTask(prepared.id,{id:'must-not-dispatch-before-preflight',
        request:'This admission probe must be refused.',owner:'fixture',authHome:home,
        approvedContractHash:project.validation.hash!,costReviewed:true,mode:'controlled-native'}),
      {code:proposal.packageProject?.browser&&!proposal.packageBrowser?'BROWSER_BINDING':'PACKAGE_PREFLIGHT'})
      assert(!store.listTasks(prepared.id).some(task=>task.id==='must-not-dispatch-before-preflight'))
    }
    const task=store.enqueueTask(prepared.id,{id:'inventory-non-model',request:'Run approved non-model verification only.',
      verificationOnly:true,owner:'fixture',authHome:home,approvedContractHash:project.validation.hash!,
      costReviewed:true,mode:'controlled-native'})
    await runScheduler(store,1,undefined,task.id)
    const observed=store.task(task.id)
    const result=observed.runs.at(-1)?.execution
    const gates=result?.result?.gates as any[]
    console.log(JSON.stringify({allocation:prepared,state:observed.state,evidenceRoot:result?.directory,
      investigation:result?.investigation,gates:gates?.map(({gate,status,reason,testCount,artifacts,receipt,browser})=>
        ({gate,status,reason,testCount,artifacts,browser,exit:receipt?.exitCode,activeProcesses:receipt?.activeProcesses}))},null,2))
    if(packageFixture) {
      assert.deepEqual(gates?.map(gate=>gate.gate),proposal.commands.map(command=>command.id))
      assert(!observed.claim,'The disposable package task retains ownership for investigation.')
      assert(gates.every(gate=>gate.status==='PASS'),'A required package preflight failed.')
      assert.equal(observed.state,proposal.packageProject?.browser && !proposal.packageBrowser?'blocked':'awaiting_review')
      const reopened=new FactoryStore(controllerDb)
      try {
        assert.equal(reopened.task(task.id).state,observed.state)
        if(observed.state==='awaiting_review') {
          const run=observed.runs.at(-1)!
          assert.equal(reopened.reviewManagedTask(task.id,{projectId:prepared.id,revision:observed.revision,runId:run.id,
            executionId:result!.id,reviewer:'fixture',decision:'approve',reason:'Offline compiler and build evidence verified'}).state,'succeeded')
        }
      } finally { reopened.close() }
    } else {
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
    }
  } finally {
    store.close()
    unlinkSync(path.join(home,'auth.json'))
    unlinkSync(path.join(home,'config.toml'))
    rmdirSync(home)
  }
}
