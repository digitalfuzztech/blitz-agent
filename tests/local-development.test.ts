import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,mkdtempSync,realpathSync,unlinkSync,rmdirSync,rmSync,writeFileSync,readFileSync,readdirSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {directoryEffects,localCommand,usesLocalPlanning} from '../src/local-development.ts'
import {inspectLocalProject,runLocalGit} from '../src/local-onboarding.ts'
import {parseWriterFinal} from '../src/execution-adapter.ts'
import {discoverGitHubSkills,inspectGitHubSkill,importGitHubSkill} from '../src/local-skill-import.ts'
import {FactoryStore} from '../src/store.ts'
import {FactoryError} from '../src/contract.ts'
import {enqueueWithPackagePreflight} from '../src/operator-workflow.ts'
import {copyPackages,packageBrowserFor,packageInvocation,packageTool,stagePackage} from '../src/package-development.ts'
import {createNodeStarter,reactStarter,starterTarget} from '../src/project-starter.ts'
import {digest} from '../src/execution-adapter.ts'
import {reviewNpmLock} from '../src/package-provisioning.ts'
import {serveBrowserAssets} from '../src/package-browser-worker.ts'
import {request} from 'node:http'

test('project new accepts empty or missing directories and never overlays existing or redirected files',()=>{
  const base=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-starter-'))
  try {
    const existing=path.join(base,'existing')
    const missing=path.join(base,'nested','new-node')
    const dirty=path.join(base,'dirty')
    const alias=path.join(base,'alias')
    mkdirSync(existing)
    mkdirSync(dirty)
    writeFileSync(path.join(dirty,'.keep'),'user file')
    assert.throws(()=>createNodeStarter(dirty,[]),{code:'STARTER_TARGET'})
    assert.equal(readFileSync(path.join(dirty,'.keep'),'utf8'),'user file')
    assert.throws(()=>starterTarget(existing,[base]),{code:'STARTER_TARGET'})
    if(process.platform==='win32') {
      symlinkSync(existing,alias,'junction')
      assert.throws(()=>starterTarget(path.join(alias,'redirected'),[]),{code:'STARTER_TARGET'})
      assert.deepEqual(readdirSync(existing),[])
    }
    createNodeStarter(missing,[])
    assert.deepEqual(inspectLocalProject(missing).commands.map(gate=>gate.id),['syntax','test-1'])
    assert.throws(()=>createNodeStarter(missing,[]),{code:'STARTER_TARGET'})
  } finally {rmSync(base,{recursive:true,force:true})}
})

test('React starter pins public npm, builds typed source and separates reviewed preflight from delivery assertions',()=>{
  const base=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-react-new-'))
  try {
    const checks=[
      {op:'visible',target:'main',expected:true},
      {op:'click',target:'#open-stock',expected:null},
      {op:'text',target:'#stock',expected:'In stock'}]
    assert.throws(()=>reactStarter([{...checks[0],target:'body > main'},...checks.slice(1)]),{code:'BROWSER_BINDING'})
    assert.deepEqual(readdirSync(base),[])
    const starter=reactStarter(checks)
    const proposal=starter.create(base,[])
    assert.deepEqual(proposal.blockers,[])
    assert.ok(proposal.provisioning && proposal.provisioning.packages>0)
    assert.deepEqual(proposal.writeDirectories,['src'])
    assert.deepEqual(proposal.commands.map(gate=>gate.id),['typecheck','build','browser'])
    for(const name of ['blitz.browser.json','index.html','package-lock.json','AGENTS.md'])
      assert.ok(proposal.reviewed.some(entry=>entry.path===name))
    assert.deepEqual(proposal.skills.map(skill=>skill.path),['.agents/skills/responsive-interface/SKILL.md'])
    const config=proposal.packageBrowser!
    const original={'src/main.tsx':'starter','.git/index':'metadata','/':'original'}
    const work={'src/main.tsx':'starter','.git':'worktree','/':'workspace'}
    assert.deepEqual(config.checks,checks)
    assert.deepEqual(packageBrowserFor(config,false,work,original).checks,checks)
    assert.deepEqual(packageBrowserFor(config,true,work,original).checks,config.preflight_checks)
    assert.deepEqual(packageBrowserFor(config,true,{...work,'src/main.tsx':'updated'},original).checks,checks)
  } finally {rmSync(base,{recursive:true,force:true})}
})

test('local directory effects allow application adds, edits and deletions while protecting metadata',()=>{
  const result=directoryEffects({'src/':'dir','src/old.js':'gone','src/main.js':'before','test/test.js':'wanted'},
    {'src/':'dir','src/main.js':'after','src/new.js':'new','src/.env':'secret','src/package.json':'bad','test/test.js':'changed'},['src'])
  assert.deepEqual(result.violations.map(item=>item.path),['src/.env','src/package.json','test/test.js'])
  assert.deepEqual(result.changes.filter(item=>!result.violations.includes(item)),
    [{path:'src/main.js',operation:'modify'},{path:'src/new.js',operation:'add'},{path:'src/old.js',operation:'delete'}])
  assert.equal(directoryEffects({'src/':'dir'},{},['src']).violations.length,1)
})

test('local gates allow exact reviewed bindings and forbid shells, inline eval and unreviewed entries',()=>{
  const config={verification:{reviewed_files:[{path:'test/main.test.js'},{path:'scripts/build.mjs'}]},
    commands:[{id:'q',executable:'reviewed-node',cwd:'.',timeout_seconds:30,environment_refs:[],args:['--test','--test-reporter=tap','test/main.test.js']}]}
  assert.deepEqual(localCommand(config,'q').args,['--test','--test-reporter=tap','test/main.test.js'])
  for(const args of [['-e','process.exit(0)'],['--test','--test-reporter=tap','src/fake.test.js'],['--check','../private.js'],['scripts/unknown.js']]) {
    config.commands[0].args=args
    assert.throws(()=>localCommand(config,'q'),{code:'QUALITY_BINDING'})
  }
})

test('onboarding detects ordinary Node tooling without executing package scripts or including private files',()=>{
  const root=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-inspect-'))
  const written:string[]=[]
  try {
    for (const name of ['src','test']) mkdirSync(path.join(root,name))
    for (const [name,data] of Object.entries({'src/main.js':'export const value=1','test/value.test.js':'',
      'README.md':'Review instructions','.env':'private','package.json':'{"scripts":{"build":"node -e nope"}}'})) {
      const file=path.join(root,name)
      writeFileSync(file,data,{flag:'wx'})
      written.push(file)
    }
    const project=inspectLocalProject(root)
    assert(project.stack.includes('Node.js'))
    assert.deepEqual(project.writeDirectories,['src'])
    assert.deepEqual(project.commands.map(item=>item.args),[['--check','src/main.js'],['--test','--test-reporter=tap','test/value.test.js']])
    assert(project.skipped.includes('.env'))
    assert(project.blockers.some(item=>item.includes('Build requires')))
  } finally {
    for(const file of written) unlinkSync(file)
    rmdirSync(path.join(root,'src'));rmdirSync(path.join(root,'test'));rmdirSync(root)
  }
})

test('local final envelopes tolerate Markdown formatting without ignoring invalid or extra content',()=>{
  const surrounded='\n'+'```json\n{"status":"ok"}\n```\n'
  assert.deepEqual(parseWriterFinal(surrounded,true),{status:'ok'})
  assert.throws(()=>parseWriterFinal(surrounded))
  assert.throws(()=>parseWriterFinal(surrounded+'different result',true))
})

test('package onboarding proposes installed direct gates and reports browser review independently',()=>{
  const root=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-package-inspect-'))
  try {
    const put=(relative:string,text:string)=>{
      const file=path.join(root,relative)
      mkdirSync(path.dirname(file),{recursive:true})
      writeFileSync(file,text)
    }
    put('src/main.tsx','export const app = 1')
    put('package.json',JSON.stringify({packageManager:'npm@11',dependencies:{react:'19',vite:'7','@tanstack/react-router':'1'},
      devDependencies:{typescript:'5',eslint:'9',vitest:'3'},scripts:{build:'vite build',lint:'eslint .',test:'vitest'}}))
    put('package-lock.json','{}')
    put('tsconfig.json','{}')
    for (const file of ['vite/bin/vite.js','vite/dist/node/index.js','typescript/bin/tsc','eslint/bin/eslint.js','vitest/vitest.mjs']) put('node_modules/'+file,'')
    const proposal=inspectLocalProject(root)
    assert.deepEqual(proposal.blockers,[])
    assert.deepEqual(proposal.stack,['TypeScript','React','Vite','TanStack'])
    assert.equal(proposal.packageProject?.manager,'npm')
    assert.equal(proposal.packageProject?.browser,true)
    assert.deepEqual(proposal.commands.map(command=>command.id),['typecheck','build','lint','test'])
    assert.deepEqual(proposal.commands.at(-1)?.args,['vitest/vitest.mjs','run'])
    assert(!proposal.files.some(file=>file.path.startsWith('node_modules/')))
    put('pnpm-lock.yaml','{}')
    assert(inspectLocalProject(root).blockers.some(reason=>reason.includes('single consistent')))
  } finally { rmSync(root,{recursive:true}) }
})

test('package tool bindings reject replacement and argument regrouping, and the gate stages only verified bytes',()=>{
  const root=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-package-gate-'))
  try {
    const tool='vite/bin/vite.js', installed=path.join(root,'node_modules')
    mkdirSync(path.join(installed,'vite','bin'),{recursive:true})
    writeFileSync(path.join(installed,tool),'reviewed')
    const api='vite/dist/node/index.js'
    mkdirSync(path.join(installed,'vite','dist','node'),{recursive:true})
    writeFileSync(path.join(installed,api),'reviewed API')
    const copied=path.join(root,'copy')
    copyPackages(root,copied)
    const contract={verification:{package_entries:[{path:tool,sha256:digest('reviewed')},{path:api,sha256:digest('reviewed API')}]}}
    assert(packageTool(contract,{id:'build',args:[tool,'build','--mode','test']},copied))
    assert.throws(()=>packageTool(contract,{id:'build',args:[tool,'build --mode test']},copied),{code:'PACKAGE_BINDING'})
    assert.equal(packageInvocation('build','vite build && npm install'),undefined)
    assert.equal(packageInvocation('test','npx vitest'),undefined)
    writeFileSync(path.join(copied,tool),'replacement')
    assert.throws(()=>packageTool(contract,{id:'build',args:[tool,'build']},copied),{code:'PACKAGE_BINDING'})
    writeFileSync(path.join(root,'main.ts'),'safe')
    writeFileSync(path.join(root,'.git'),'private')
    const config={'main.ts':digest('safe'),'.git':digest('private')}
    stagePackage(root,path.join(root,'stage'),config)
    assert.equal(readFileSync(path.join(root,'stage','main.ts'),'utf8'),'safe')
    assert.throws(()=>readFileSync(path.join(root,'stage','.git')),{code:'ENOENT'})
    writeFileSync(path.join(root,'main.ts'),'changed')
    assert.throws(()=>stagePackage(root,path.join(root,'changed'),config),{code:'WORKSPACE_EFFECTS'})
  } finally { rmSync(root,{recursive:true}) }
})

test('Windows provisioning accepts a frozen integrity-pinned npm graph and refuses alternate sources',()=>{
  const payload=(value:unknown)=>Buffer.from(JSON.stringify(value))
  const root={name:'lock-fixture',dependencies:{example:'~1.0.0'}}
  const item={resolved:'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
    integrity:'sha512-'+Buffer.alloc(64).toString('base64')}
  const packages={'':root,'node_modules/example':item}
  const lock=()=>payload({lockfileVersion:3,packages})
  assert.equal(reviewNpmLock(payload(root),lock()).packages,1)
  for(const url of ['file:///x.tgz','https://example.test/x.tgz','https://token@registry.npmjs.org/x.tgz']) {
    assert.throws(()=>reviewNpmLock(payload(root),payload({lockfileVersion:3,
      packages:{...packages,'node_modules/example':{...item,resolved:url}}})),{code:'PACKAGE_LOCK'})
  }
  assert.throws(()=>reviewNpmLock(payload({...root,dependencies:{example:'2.0.0'}}),lock()),{code:'PACKAGE_LOCK'})
})

test('the browser loopback server serves only hash-approved static files and denies proxy destinations',async()=>{
  const root=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-browser-assets-'))
  const html='<p>approved static export</p>'
  try {
    writeFileSync(path.join(root,'index.html'),html)
    writeFileSync(path.join(root,'withheld.txt'),'not in the asset manifest')
    await assert.rejects(serveBrowserAssets(root,{'index.html':digest('different')}),{message:'browser-assets'})
    const site=await serveBrowserAssets(root,{'index.html':digest(html)})
    try {
      const loaded=await fetch(site.origin)
      assert.equal(await loaded.text(),html)
      assert.match(loaded.headers.get('content-security-policy')!,/worker-src 'none'/)
      assert.equal((await fetch(site.origin+'/withheld.txt')).status,404)
      const proxyStatus=await new Promise<number|undefined>((resolve,reject)=>{
        const conn=request(site.origin,{path:'http://example.invalid/index.html'},res=>{res.resume();resolve(res.statusCode)})
        conn.on('error',reject)
        conn.end()
      })
      assert.equal(proxyStatus,403)
      const tunnel=await new Promise<string|undefined>((resolve,reject)=>{
        const conn=request(site.origin,{method:'CONNECT',path:'example.invalid:443'})
        conn.on('connect',(_response,socket)=>{socket.destroy();reject(Error('Unexpected tunnel'))})
        conn.on('error',(error:NodeJS.ErrnoException)=>resolve(error.code))
        conn.end()
      })
      assert.equal(tunnel,'ECONNRESET')
    } finally {site.close()}
  } finally {rmSync(root,{recursive:true})}
})

test('GitHub skill import pins the Markdown and excludes bundled execution files',()=>{
  const temp=realpathSync.native(tmpdir())
  const root=mkdtempSync(path.join(temp,'blitz-skill-'))
  const checkout=path.join(root,'checkout'), project=path.join(root,'project')
  mkdirSync(checkout)
  mkdirSync(project)
  try {
    writeFileSync(path.join(checkout,'SKILL.md'),'# Stockroom review\n')
    writeFileSync(path.join(checkout,'runner.js'),'throw Error("must not be copied")')
    runLocalGit(checkout,['init'])
    runLocalGit(checkout,['config','--local','remote.origin.url','https://github.com/example/skills.git'])
    runLocalGit(checkout,['add','--all'])
    runLocalGit(checkout,['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','Fixture'])
    const reviewed=inspectGitHubSkill(checkout,'SKILL.md')
    assert.deepEqual(discoverGitHubSkills(checkout),{remote:reviewed.remote,revision:reviewed.revision,candidates:['SKILL.md']})
    assert.throws(()=>importGitHubSkill(checkout,'SKILL.md',project,'wrong-pin',reviewed.sha256,
      {...reviewed,revision:'0'.repeat(40)}),{code:'SKILL_APPROVAL'})
    const installed=importGitHubSkill(checkout,'SKILL.md',project,'stock-review',reviewed.sha256,reviewed)
    assert.equal(readFileSync(path.join(installed.path,'SKILL.md'),'utf8'),'# Stockroom review\n')
    assert.equal(JSON.parse(readFileSync(path.join(installed.path,'provenance.json'),'utf8')).commit,reviewed.revision)
    assert.throws(()=>readFileSync(path.join(installed.path,'runner.js')),{code:'ENOENT'})
    writeFileSync(path.join(checkout,'SKILL.md'),'Changed after review')
    assert.throws(()=>inspectGitHubSkill(checkout,'SKILL.md'),{code:'SKILL_APPROVAL'})
  } finally {
    assert(path.dirname(root)===temp && /^blitz-skill-[a-z0-9]{6}$/i.test(path.basename(root)) && realpathSync.native(root)===root)
    rmSync(root,{recursive:true,maxRetries:3})
  }
})

test('guided local planning stays inline until approved specialist or optional skill selection is useful',()=>{
  const contract={contract_revision:'trusted-local-v2',expertise:{delegation:{mode:'disabled'},skills:[] as {required:boolean}[]}}
  assert.equal(usesLocalPlanning(contract),false)
  contract.expertise.skills.push({required:true})
  assert.equal(usesLocalPlanning(contract),false)
  contract.expertise.skills.push({required:false})
  assert.equal(usesLocalPlanning(contract),true)
  contract.expertise.skills=[]
  contract.expertise.delegation.mode='conditional'
  assert.equal(usesLocalPlanning(contract),true)
  contract.contract_revision='trusted-local-v1'
  assert.equal(usesLocalPlanning(contract),false)
  assert.equal(usesLocalPlanning(contract,true),true)
})

test('status and delivery readers neither initialize nor mutate SQLite',()=>{
  const root=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-readonly-'))
  try {
    assert.throws(()=>new FactoryStore(root,Date.now,{readOnly:true}),{code:'STATE_NOT_INITIALIZED'})
    new FactoryStore(root).close()
    const file=path.join(root,'factory.sqlite')
    const before=digest(readFileSync(file))
    const reader=new FactoryStore(root,Date.now,{readOnly:true})
    try {
      assert.deepEqual(reader.listTasks(),[])
      assert.equal(reader.schedulerStatus().state,'idle')
      assert.throws(()=>reader.db.exec('CREATE TABLE forbidden (id INTEGER)'),/readonly/)
    } finally {reader.close()}
    assert.equal(digest(readFileSync(file)),before)
  } finally {rmSync(root,{recursive:true})}
})

test('one approved submission queues development only after a required package preflight passes',async()=>{
  for(const passed of [false,true]) {
    const calls:string[]=[]
    const result=await enqueueWithPackagePreflight(()=>{
      calls.push('enqueue')
      if(calls.length===1) throw new FactoryError('PACKAGE_PREFLIGHT','Missing verification')
    },async()=>{calls.push('verify');return {passed,result:'preflight-id'}})
    assert.deepEqual(calls,passed?['enqueue','verify','enqueue']:['enqueue','verify'])
    assert.deepEqual(result,{developmentQueued:passed,preflight:'preflight-id'})
  }
  await assert.rejects(enqueueWithPackagePreflight(()=>{
    throw new FactoryError('BROWSER_APPROVAL','Missing browser approval')
  },async()=>{throw Error('Approval errors cannot invoke verification')}),{code:'BROWSER_APPROVAL'})
})
