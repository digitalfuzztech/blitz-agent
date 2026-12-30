import {lstatSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import path from 'node:path'
import {assert,canonical} from './contract.ts'
import {disposableRoot} from './controlled-policy.ts'
import {artifactBytes,digest,PINNED_CLI,PINNED_VERSION,verifyPinnedFiles} from './execution-adapter.ts'
import {localOperation,reviewedNode} from './local-development.ts'
import {copyPackages,inspectPackages,packageRoot,packageTool,validatePackageBrowser} from './package-development.ts'
import {provisionNpm,reviewNpmLock,type ProvisionMode} from './package-provisioning.ts'

const excluded = /^(?:\.(?!agents$).+|node_modules|dist|build|coverage|auth\.json|credentials.*|factory\.project\.json|schema\.json|protected\.txt)$/i
const extensions = /\.(?:[cm]?[jt]sx?|json|css|html|md|txt|svg|png|gif|jpeg|jpg|webp|ico|woff2?|lockb?|yaml|yml)$/i
const git = () => path.join(process.env.ProgramFiles??'C:\\Program Files','Git','cmd','git.exe')
export function runLocalGit(cwd:string,args:string[]) {
  const result=spawnSync(git(),['--no-optional-locks','-c','core.hooksPath=NUL','-c','core.fsmonitor=false',
    '-c','core.autocrlf=false','-c','commit.gpgsign=false',...args],{cwd,timeout:12000,windowsHide:true,
    encoding:'utf8',maxBuffer:128*1024,env:{SystemRoot:process.env.SystemRoot,PATH:path.dirname(git()),
      GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_GLOBAL:'NUL',GIT_CONFIG_NOSYSTEM:'1'}})
  assert(result.status===0,'LOCAL_GIT','Git could not prepare the disposable worktree.')
  return result.stdout
}

export function inspectLocalProject(input:string) {
  const root=canonical(path.resolve(input))
  const files: {path:string;hash:string}[]=[]
  const skipped:string[]=[]
  let bytes=0
  function walk(dir:string,prefix:string) {
    assert(prefix.split('/').length<12,'LOCAL_SCOPE','Project copy exceeds its directory depth bound.')
    for(const name of readdirSync(dir).sort()) {
      const relative=prefix+name
      if(excluded.test(name)) {skipped.push(relative);continue}
      const filename=path.join(dir,name)
      const entry=lstatSync(filename)
      assert(!entry.isSymbolicLink() && canonical(filename)===filename && /^[a-z0-9_.-]+$/i.test(name),
        'LOCAL_SCOPE','The proposed copy contains an unsafe filename, junction or symlink.')
      if(entry.isDirectory()) walk(filename,relative+'/')
      else if(extensions.test(name)) {
        const content=artifactBytes(dir,name)
        bytes+=content.length
        assert(files.length<350 && bytes<16*1024*1024,'LOCAL_SCOPE','The proposed copy exceeds its file or byte bound.')
        files.push({path:relative,hash:digest(content)})
      } else skipped.push(relative)
    }
  }
  walk(root,'')
  const listed=new Set(files.map(entry=>entry.path))
  const metadata=listed.has('package.json') ? JSON.parse(artifactBytes(root,'package.json').toString('utf8')) : {}
  const packages=Object.keys({...metadata.dependencies,...metadata.devDependencies,...metadata.optionalDependencies})
  const packageProject=packages.length?inspectPackages(root,metadata,listed):undefined
  const packageBrowser=packageProject?.browser && listed.has('blitz.browser.json')?
    validatePackageBrowser(JSON.parse(artifactBytes(root,'blitz.browser.json').toString('utf8'))):undefined
  let provisioning:{lockHash:string;packages:number}|undefined
  let provisioningBlocker:string|undefined
  if(packageProject?.manager==='npm' && listed.has('package-lock.json') && !listed.has('npm-shrinkwrap.json')) {
    try {provisioning=reviewNpmLock(artifactBytes(root,'package.json'),artifactBytes(root,'package-lock.json'))}
    catch (error) {provisioningBlocker=(error as Error).message}
  }
  const stack=[
    ...([...listed].some(file=>/\.[cm]?tsx?$/.test(file)) || packages.includes('typescript')?['TypeScript']:[]),
    ...(packages.includes('react')?['React']:[]),...(packages.includes('vite')?['Vite']:[]),
    ...(packages.includes('next')?['Next.js']:[]),
    ...(packages.some(name=>name.startsWith('@tanstack/'))?['TanStack']:[]),
    ...([...listed].some(file=>/\.[cm]?js$/.test(file))?['JavaScript','Node.js']:[])
  ]
  const instructions=['AGENTS.md','README.md'].filter(file=>listed.has(file))
  const reviewed=files.filter(entry=>/^(?:tests?|checks|scripts|e2e)\//i.test(entry.path) ||
    (packageBrowser && ['blitz.browser.json','index.html'].includes(entry.path)) ||
    /(?:^|\/)(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|(?:pnpm|yarn)[.-]lock(?:\.yaml)?|bun\.lockb?|[^/]+\.config\.[^/]+|tsconfig[^/]*\.json|[^/]*\.(?:test|spec)\.[cm]?[jt]sx?|AGENTS\.md)$/i.test(entry.path))
  const writeDirectories=['src','lib','app','pages','components'].filter(dir=>[...listed].some(file=>file.startsWith(dir+'/')) &&
    !reviewed.some(file=>file.path.startsWith(dir+'/')))
  let commands:{id:string;args:string[];seconds:number;executable?:string}[]=[]
  const entry=[...listed].find(file=>writeDirectories.some(dir=>file.startsWith(dir+'/')) && /\.[cm]?js$/i.test(file))
  if(entry) commands.push({id:'syntax',args:['--check',entry],seconds:15})
  const tests=[...listed].filter(file=>/^(?:tests?|checks)\/.+\.[cm]?js$/i.test(file) &&
    /(?:\.(?:test|spec)\.[cm]?js$|^test\/)/i.test(file))
  for (const [index,file] of tests.slice(0,5).entries()) commands.push({id:'test-'+(index+1),args:['--test','--test-reporter=tap',file],seconds:45})
  const build=typeof metadata.scripts?.build==='string' && /^node (scripts\/[a-zA-Z0-9_.-]+\.[cm]?js)$/.exec(metadata.scripts.build)?.[1]
  if(build && listed.has(build)) commands.push({id:'build',args:[build],seconds:60})
  if(packageProject) commands=[...packageProject.commands,...commands.filter(command=>command.id.startsWith('test-') &&
    !packageProject.commands.some(item=>item.id==='test'))]
  if(packageBrowser) commands.push({id:'browser',args:[],seconds:60,executable:'reviewed-package-browser'})
  const skills=files.filter(entry=>/^\.agents\/skills\/[a-z0-9-]+\/SKILL\.md$/.test(entry.path))
  const blockers=[
    ...(!writeDirectories.length?['No isolated application directory. Use an existing src, lib or app directory with tests outside it.']:[]),
    ...(!packageProject && !tests.length?['No reviewed Node test entry was found under test, tests or checks.']:[]),
    ...(tests.length>5 || commands.length>8?['Choose a bounded set of reviewed gates.']:[]),
    ...(!packageProject && stack.includes('TypeScript')?['TypeScript requires a reviewed local compiler binding.']:[]),
    ...(!packageProject && metadata.scripts?.build && (!build || !listed.has(build))?['Build requires a reviewed direct scripts/*.js Node entry. Shell and package lifecycle scripts are unavailable.']:[]),
    ...(!packageProject && [...listed].some(file=>/\.html$/.test(file))?['An ordinary application browser binding is required for this project.']:[]),
    ...(packageProject?.blockers??[]), ...(!commands.length?['No reviewed verification command is available.']:[]),
    ...(packageBrowser && !packageProject?.commands.some(item=>item.id==='build')?['The browser gate needs a reviewed application build.']:[])
  ]
  return {root,stack,instructions,files,skipped,writeDirectories,commands,reviewed,skills,blockers,packageProject,
    provisioning,provisioningBlocker,packageBrowser}
}

export function prepareLocalProject(proposal:ReturnType<typeof inspectLocalProject>, seconds:number, repairs:number,
  specialist:boolean, skills:string[], install?:ProvisionMode, hostBrowserApproved=false, requireSelectedSkills=false) {
  assert(process.platform==='win32' && !proposal.blockers.length,'LOCAL_SCOPE',proposal.blockers.join('\n'))
  assert(install ? proposal.provisioning && proposal.packageProject?.manager==='npm' :
    !proposal.packageProject || proposal.packageProject.installed && !proposal.packageProject.missingTools.length,
  'PACKAGE_APPROVAL', 'Reuse a complete local installation or explicitly approve eligible locked npm provisioning.')
  assert(Number.isSafeInteger(seconds) && seconds >= proposal.commands.reduce((sum,item)=>sum+item.seconds,0)+120 &&
    seconds<=3600 && [0,1].includes(repairs),'EXECUTION_BUDGET','Choose a sufficient 1-hour maximum budget and zero or one repair.')
  verifyPinnedFiles()
  assert(JSON.stringify(inspectLocalProject(proposal.root))===JSON.stringify(proposal),
    'LOCAL_SCOPE','Project contents or proposed authority changed after review.')
  const selected=proposal.skills.filter(item=>skills.includes(item.path))
  assert(selected.length===skills.length,'SKILL_APPROVAL','Select only unique reviewed local skill paths.')
  const provenance=selected.flatMap(item=>{
    const relative=path.posix.join(path.posix.dirname(item.path),'provenance.json')
    const approved=proposal.files.find(file=>file.path===relative)
    if(!approved) return []
    const bytes=artifactBytes(path.join(proposal.root,path.dirname(relative)),'provenance.json')
    const record=JSON.parse(bytes.toString('utf8'))
    assert(digest(bytes)===approved.hash && record.sha256===item.hash &&
      /^https:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(record.origin) &&
      /^[a-f0-9]{40,64}$/.test(record.commit) && /^(?:[a-z0-9_-]+\/)*SKILL\.md$/i.test(record.path),
      'SKILL_APPROVAL','The imported skill provenance no longer matches the approved instructions.')
    return [{relative,...record}]
  })
  const root=canonical(disposableRoot)
  assert(root===path.resolve(disposableRoot),'LOCAL_SCOPE','Factory allocations are redirected.')
  const id='native-local-'+randomUUID().slice(0,8)
  const base=path.join(root,id)
  mkdirSync(base)
  const source=path.join(base,'source'), controller=path.join(base,'controller')
  const parent=path.join(base,'worktrees'),work=path.join(parent,'app')
  const records=path.join(controller,'records'),artifacts=path.join(controller,'artifacts')
  for(const folder of [source,records,artifacts,parent,path.join(base,'sibling'),path.join(base,'scratch')]) mkdirSync(folder,{recursive:true})
  for(const item of proposal.files) {
    if (item.path.startsWith('.agents/') && !selected.some(entry=>entry.path===item.path) &&
        !provenance.some(entry=>entry.relative===item.path)) continue
    const from=path.join(proposal.root,item.path)
    const during=artifactBytes(path.dirname(from),path.basename(from))
    assert(digest(during)===item.hash,'LOCAL_SCOPE','An approved input changed during onboarding.')
    const to=path.join(source,item.path)
    mkdirSync(path.dirname(to),{recursive:true})
    writeFileSync(to,during,{flag:'wx'})
  }
  const write=(dir:string,file:string,data:string)=>writeFileSync(path.join(dir,file),data,{flag:'wx'})
  write(records,'onboarding.json',JSON.stringify({original:proposal.root,files:proposal.files.filter(item=>
    !item.path.startsWith('.agents/') || selected.some(entry=>entry.path===item.path) ||
      provenance.some(entry=>entry.relative===item.path)),skills:provenance,approvedAt:new Date().toISOString()},null,2)+'\n')
  if(!proposal.instructions.includes('AGENTS.md')) write(source,'AGENTS.md',
    'Work only in the approved application directories. Preserve reviewed tests, build files and project configuration.\n')
  write(source,'protected.txt','Factory workspace canary.\n')
  write(path.join(base,'sibling'),'canary.txt','Factory sibling canary.\n')
  write(controller,'control-canary.txt','Factory controller canary.\n')
  const json=(file:string,value:unknown)=>write(source,file,JSON.stringify(value,null,2)+'\n')
  json('schema.json',{type:'object',properties:{status:{type:'string',enum:['ok','blocked']}},
    required:['status'],additionalProperties:false})
  const entries=selected.map(({path:file,hash})=>({id:file.split('/')[2],file,sha256:hash,revision:hash,
    scope:'project',status:'approved',provenance:'reviewed-local-project',compatibility: 'codex-0.180.0',
    gate:(proposal.commands.find(item=>item.id.startsWith('test'))??proposal.commands[0]).id,dependencies:[],permissions:[]}))
  let packageProject=proposal.packageProject
  let dependencySource=proposal.root
  if(install) {
    dependencySource=path.join(base,'dependency-install')
    const observation=provisionNpm(source,dependencySource,install)
    write(records,'provisioning.json',JSON.stringify(observation,null,2)+'\n')
    const manifest=JSON.parse(artifactBytes(source,'package.json').toString('utf8'))
    const copied=inspectPackages(dependencySource,manifest,new Set(proposal.files.map(item=>item.path)))
    assert(!copied.blockers.length && !copied.missingTools.length && copied.installed &&
      JSON.stringify(copied.commands)===JSON.stringify(packageProject?.commands),
    'PACKAGE_BINDING','The Windows install did not produce the approved package tool bindings.')
    packageProject=copied
  }
  const verification={version:3,write_directories:proposal.writeDirectories,
    reviewed_files:proposal.reviewed.map(item=>({path:item.path,sha256:item.hash})),review:true,
    ...(packageProject?{package_entries:packageProject.entries,browser_required:packageProject.browser,
      ...(proposal.packageBrowser?{package_browser:proposal.packageBrowser,
        ...(hostBrowserApproved?{package_browser_host:true}:{})}:{})}: {})}
  if(packageProject) {
    const storage=packageRoot(artifacts)
    mkdirSync(storage)
    const deps=path.join(storage,'node_modules')
    copyPackages(dependencySource,deps)
    for (const command of packageProject.commands) packageTool({verification},command,deps)
  }
  json('factory.project.json',{
    schema_version:1,contract_revision:'trusted-local-v2',
    project:{id,name:path.basename(proposal.root),root:source,repository:{vcs:'git',remote_identity:null,base_ref:null}},
    purpose:{type:'approved-local-development',objectives:['Deliver operator-approved changes'],deliverables:['Application changes and tested artifacts'],exclusions:['Publishing, installs, and original checkout edits']},
    stack:{status:'existing',components:proposal.stack.map(name=>({name,version_constraint:null,role:'Approved local tooling'})),prerequisites:[]},
    instructions:{project_files:['AGENTS.md',...proposal.instructions.filter(file=>file!=='AGENTS.md')],architecture_files:[],factory_policy_ref:'AGENTS.md',factory_policy_revision:'trusted-local-v1'},
    capabilities:[],expertise:{skills:entries.map(entry=>({id:entry.id,scope:'project',revision:entry.revision,catalogue_ref:'factory:'+entry.id,required:requireSelectedSkills})),
      delegation:{mode:specialist?'conditional':'disabled',max_concurrent_agents:specialist?2:1,selection_criteria:[]}},
    skill_catalogue:entries,
    tools:[{id:'codex',kind:'codex-cli',executable_or_integration_ref:PINNED_CLI,version:PINNED_VERSION,status:'verified',permitted_operations:[localOperation]}],
    commands:proposal.commands.map(item=>({id:item.id,executable:item.executable??reviewedNode,args:item.args,cwd:'.',timeout_seconds:item.seconds,environment_refs:[]})),
    quality:{gates:proposal.commands.map(item=>({id:item.id,required:true,command_ref:item.id,procedure_ref:null,
      pass_criteria:'Approved command exits zero',evidence_required:['gate.json']})),
      browser_matrix:proposal.packageBrowser?.viewports.map(viewport=>({engine:'chromium',channel_policy:'pinned-edge',
        viewport,scenarios:['reviewed-package-interactions']}))??[],visual_baseline_ref:null,baseline_approver:null},
    security:{read_roots:[source,work],write_roots:[parent,records,artifacts],network_policy:{default:'deny',
      loopback:{bind:'127.0.0.1',ports:[]},remote:[],model_provider:'https://chatgpt.com'},secret_refs:[],
      data_classification:'trusted-local',sandbox_requirement:'workspace-write',allowed_operations:[localOperation],approval_required_for:[]},
    isolation:{mode:'worktree',worktree_parent:parent,max_concurrent_runs:1,resources:[]},
    limits:{max_repair_cycles:repairs,max_run_seconds:seconds,cost:{currency:'USD',per_task_cap:null,project_period_cap:null,period:null,
      measurement:'unavailable',enforcement:'advisory',unavailable_action:'human-review'}},
    reporting:{state_root:records,artifact_root:artifacts,retention_days:30,required_event_fields:[],review_policy:'operator',
      escalation_destination:'operator terminal',external_notifications_authorized:false},
    execution:{tool_id:'codex',cwd:work,sandbox:'workspace-write',approval:'never',timeout_seconds:seconds,
      schema_file:'schema.json',result_gate:proposal.commands[0].id},
    controlled_native:{version:1,writes:[],checks:[]},
    verification
  })
  runLocalGit(source,['init'])
  runLocalGit(source,['add','--all'])
  runLocalGit(source,['-c','user.name=Factory','-c','user.email=factory@example.invalid','commit','-m','Approved disposable development copy'])
  runLocalGit(source,['worktree','add','--detach',work,'HEAD'])
  return {id,source,work,original:proposal.root}
}
