import {createInterface} from 'node:readline/promises'
import {stdin,stdout} from 'node:process'
import {randomUUID} from 'node:crypto'
import path from 'node:path'
import {assert,canonical,contains,FactoryError,overlaps} from './contract.ts'
import {inspectLocalProject,prepareLocalProject} from './local-onboarding.ts'
import {queueReport,runScheduler} from './scheduler.ts'
import type {FactoryStore} from './store.ts'
import {summarizeTask,taskStatus} from './execute.ts'
import {inspectGitHubSkill,importGitHubSkill} from './local-skill-import.ts'
import {controllerDb,disposableRoot} from './controlled-policy.ts'
import {deliveryReport} from './delivery.ts'
import type {ProvisionMode} from './package-provisioning.ts'
import {createNodeStarter,reactStarter,starterTarget} from './project-starter.ts'
import {isolatedHome} from './execution-adapter.ts'
import type {BrowserChecks} from './package-development.ts'

type DevelopmentSelection={id:string;choice:string;options:Parameters<FactoryStore['enqueueTask']>[1];projectId:string}

function terminal() {
  assert(stdin.isTTY && stdout.isTTY,'OPERATOR_TERMINAL','Open the guided command in the PhpStorm terminal.')
  return createInterface({input:stdin,output:stdout})
}

export async function enqueueWithPackagePreflight<T>(enqueue:()=>void, verify:()=>Promise<{passed:boolean;result:T}>,
  verificationOnly=false, signal?:AbortSignal) {
  try {
    enqueue()
    return {developmentQueued:true}
  } catch(error) {
    if(verificationOnly || !(error instanceof FactoryError) || error.code!=='PACKAGE_PREFLIGHT') throw error
  }
  const {passed,result:preflight}=await verify()
  if(!passed || signal?.aborted) return {developmentQueued:false,preflight}
  enqueue()
  return {developmentQueued:true,preflight}
}

export async function onboard(store:FactoryStore, root:string, fresh=false) {
  const io=terminal()
  try {
    if(fresh) {
      const occupied=store.listProjects().map(project=>project.root)
      const folder=starterTarget(root,occupied)
      const answer=await io.question(`Create a dependency-free Node.js starter at ${folder}? Type create: `)
      assert(answer==='create','APPROVAL_REQUIRED','Starter creation was not approved.')
      createNodeStarter(folder,occupied)
    }
    const proposal=inspectLocalProject(root)
    stdout.write(JSON.stringify({origin:proposal.root,stack:proposal.stack,instructions:proposal.instructions,
      copy:proposal.files.map(file=>file.path),skipped:proposal.skipped,approvedWriteDirectories:proposal.writeDirectories,
      packageManager:proposal.packageProject?.manager, packageScripts:proposal.packageProject?.scripts,
      dependencies:proposal.packageProject?.declared, browserRequired:proposal.packageProject?.browser,
      packageWarnings:proposal.packageProject?.warnings, missingPackageTools:proposal.packageProject?.missingTools,
      lockedNpm:proposal.provisioning, provisioningBlocker:proposal.provisioningBlocker,
      reviewedCommands:proposal.commands,reviewedSkillCandidates:proposal.skills,blockers:proposal.blockers},null,2)+'\n')
    assert(!proposal.blockers.length,'LOCAL_SCOPE',proposal.blockers.join('\n'))
    const seconds=Number((await io.question('Overall active budget in minutes [15]: '))||'15')*60
    const repairs=Number((await io.question('Eligible automated repairs [1], or 0: '))||'1')
    const skillInput=proposal.skills.length ? (await io.question('Reviewed skill paths to include, comma separated [none]: ')).trim():''
    const skills=skillInput ? skillInput.split(',').map(file=>file.trim()) : []
    const specialist=(await io.question('Allow a separate read-only specialist phase if a task requests it? [no]: '))==='yes'
    let install:ProvisionMode|undefined
    if(proposal.provisioning) {
      const mode=await io.question('Dependencies: reuse existing [default], or type registry for locked npm ci from registry.npmjs.org with scripts disabled: ')
      assert(!mode || mode==='reuse' || mode==='registry','PACKAGE_APPROVAL','Select reuse or registry.')
      if(mode==='registry') install=mode
    }
    stdout.write(JSON.stringify({budgetSeconds:seconds,repairs,skills,specialist,network:'Native commands offline',
      ...(install?{provisioning:{registry:'https://registry.npmjs.org',...proposal.provisioning,scripts:false}}:{}),
      ...(proposal.packageBrowser?{browserBoundary:'Host Edge renders verified static assets under a Job Object outside MXC. The reviewed server and request policy are loopback-only. Use only with trusted application code.'}:{}),
      delivery:'Separate Git worktree with explicit final review'},null,2)+'\n')
    const approval=await io.question(proposal.packageBrowser?
      'Type approve-browser to approve onboarding and the reviewed host browser boundary, or approve to onboard with that gate held: ':
      'Approve the listed files, checks, skills and budgets? Type approve: ')
    const hostBrowser=!!proposal.packageBrowser && approval==='approve-browser'
    assert(approval==='approve'||hostBrowser,'APPROVAL_REQUIRED','Project onboarding was not approved.')
    const allocation=prepareLocalProject(proposal,seconds,repairs,specialist,skills,install,hostBrowser)
    const project=store.register(allocation.source,allocation.id)
    assert(project.validation.status==='valid','CONTRACT_NOT_READY','The generated project did not pass registration checks.')
    return {...allocation,contractHash:project.validation.hash}
  } finally {io.close()}
}

export async function newReactProject(store:FactoryStore, input:string, requirement?:string) {
  const occupied=()=>store.listProjects().map(project=>project.root)
  const target=starterTarget(input,occupied())
  const io=terminal()
  let allocation:ReturnType<typeof prepareLocalProject>
  let contractHash:string
  let selection:DevelopmentSelection|undefined
  try {
    const request=(requirement ?? await io.question('Complete development requirement: ')).trim()
    assert(request.length>0 && request.length<=6000,'INVALID_INPUT','Provide a development requirement up to 6000 characters.')
    const control=(await io.question('Final interaction control selector [Enter for starter smoke checks and human review]: ')).trim()
    let checks:BrowserChecks|undefined
    if(control) {
      const result=(await io.question('Final interaction result selector: ')).trim()
      const expected=(await io.question('Expected visible text after activating the control: ')).trim()
      checks=[{op:'visible',target:'main',expected:true},{op:'click',target:control,expected:null},
        {op:'text',target:result,expected}]
    }
    const starter=reactStarter(checks)
    const {reviewed,browser}=starter
    const seconds=Number((await io.question('Overall active budget in minutes [15]: '))||'15')*60
    const repairs=Number((await io.question('Eligible automated repairs [1], or 0: '))||'1')
    assert(Number.isSafeInteger(seconds) && seconds>=reviewed.commands.reduce((sum,gate)=>sum+gate.seconds,0)+120 &&
      seconds<=3600 && [0,1].includes(repairs),'EXECUTION_BUDGET',
    'Choose a budget that covers the listed gates and two minutes of execution, up to one hour, and zero or one repair.')
    const skills=(await io.question('Load the reviewed responsive-interface skill [yes]? Type no to skip: '))==='no' ?
      [] : reviewed.skills.map(skill=>skill.path)
    const choice=(await io.question('Choose run, enqueue, verify (no model), or onboard (no task): ')).trim()
    assert(['run','enqueue','verify','onboard'].includes(choice),'USAGE','Choose run, enqueue, verify or onboard.')
    const authHome=choice==='onboard'?undefined:isolatedHome(process.env.BLITZ_AUTH_HOME ||
      (await io.question('Dedicated temporary Codex home: ')).trim())
    assert(!authHome || process.env.LOCALAPPDATA && path.dirname(authHome)===canonical(path.join(process.env.LOCALAPPDATA,'Temp')) &&
      !overlaps(authHome,target),'AUTH_ISOLATION','Use the dedicated temporary home outside the project.')
    stdout.write(JSON.stringify({target,request,action:choice,stack:reviewed.stack,starterFiles:reviewed.files.map(file=>file.path),
      instructions:reviewed.instructions,writeDirectories:reviewed.writeDirectories,
      provisioning:{registry:'https://registry.npmjs.org',...reviewed.provisioning,scripts:false},
      gates:reviewed.commands,browser,acceptance:checks?'Approved interaction checks plus operator delivery review':
        'Generic browser smoke checks plus operator review of the requirement',
      hostBrowserBoundary:'Supervised Edge renders verified static build assets through the reviewed loopback server outside MXC.',
      skills:reviewed.skills.filter(skill=>skills.includes(skill.path)),delegation:'disabled for the starter',
      budgetSeconds:seconds,repairs,monetaryUsage:'unavailable',delivery:'Separate Git worktree; operator review required'},null,2)+'\n')
    assert((await io.question('Approve starter files, locked npm install, host browser and this action? Type approve: '))==='approve',
      'APPROVAL_REQUIRED','No starter creation, dependency install or dispatch was approved.')
    const proposal=starter.create(target,occupied())
    allocation=prepareLocalProject(proposal,seconds,repairs,false,skills,'registry',true,true)
    const project=store.register(allocation.source,allocation.id)
    assert(project.validation.status==='valid','CONTRACT_NOT_READY','The generated project did not pass registration checks.')
    contractHash=project.validation.hash!
    if(authHome) {
      const id='task-'+randomUUID()
      selection={id,choice:choice==='verify'?'run':choice,projectId:project.id,options:{
        id,request:choice==='verify'?'Run approved non-model verification only.':request,authHome,
        mode:'controlled-native',owner:'operator',approvedContractHash:contractHash,costReviewed:true,
        ...(choice==='verify'?{verificationOnly:true}:{})}}
    }
  } finally {io.close()}
  const project={...allocation,contractHash}
  stdout.write(`Registered ${project.id}. Managed worktree: ${project.work}\n`)
  return selection ? {project,...await dispatchApprovedDevelopment(store,selection,selection.options.verificationOnly===true)} : project
}

export async function develop(store:FactoryStore, projectInput?:string, requestInput?:string, verificationOnly=false) {
  const io=terminal()
  let selection:DevelopmentSelection
  try {
    const projectId=projectInput || (stdout.write(store.listProjects().map(p=>p.id+'\n').join('')),
      (await io.question('Registered project ID: ')).trim())
    const project=store.lookup(projectId)
    const contract=project.validation.contract
    assert(project.validation.status==='valid' && contract?.verification?.version===3,
      'LOCAL_SCOPE','Onboard an approved local project before using this entry point.')
    const request=(verificationOnly?'Run approved non-model verification only.':requestInput || await io.question('Development requirement: ')).trim()
    assert(request.length>0 && request.length<=6000,'INVALID_INPUT','Provide a development requirement up to 6000 characters.')
    const authHome=process.env.BLITZ_AUTH_HOME || (await io.question('Dedicated temporary Codex home: ')).trim()
    const requireSpecialist=!verificationOnly && contract.contract_revision!=='trusted-local-v2' &&
      !contract.verification.package_entries && contract.expertise.delegation.mode==='conditional' &&
      (await io.question('Request a separate read-only specialist phase for this task? [no]: '))==='yes'
    stdout.write(JSON.stringify({project:projectId,workspace:contract.execution.cwd,request,requireSpecialist,verificationOnly,
      delegation:contract.expertise.delegation.mode,
      writeDirectories:contract.verification.write_directories,commands:contract.commands,
      budgets:contract.limits,contractHash:project.validation.hash,monetaryUsage:'unavailable'},null,2)+'\n')
    const choice=await io.question('Type run to approve and dispatch, or enqueue to approve and queue: ')
    assert(choice==='run'||choice==='enqueue','APPROVAL_REQUIRED','Task scope and budget were not approved.')
    const options={id:'task-'+randomUUID(),request,authHome,mode:'controlled-native' as const,
      owner:'operator',approvedContractHash:project.validation.hash!,costReviewed:true,requireSpecialist,
      ...(verificationOnly?{verificationOnly:true}:{})}
    selection={id:options.id,choice,options,projectId}
  } finally {io.close()}
  return dispatchApprovedDevelopment(store,selection,verificationOnly)
}

async function dispatchApprovedDevelopment(store:FactoryStore,selection:DevelopmentSelection,verificationOnly:boolean) {
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  process.on('SIGINT',cancel)
  process.on('SIGTERM',cancel)
  try {
    const enqueue=()=>store.enqueueTask(selection.projectId,selection.options)
    const {preflight,developmentQueued}=await enqueueWithPackagePreflight(enqueue,async()=>{
      const id='preflight-'+randomUUID()
      store.enqueueTask(selection.projectId,{...selection.options,id,request:'Run approved non-model verification only.',
        verificationOnly:true,requireSpecialist:false})
      stdout.write(`Running non-model package preflight ${id}.\n`)
      const report=await runScheduler(store,1,controller.signal,id)
      const task=taskStatus(store.task(id))
      return {passed:report.actions.length===1 && ['succeeded','awaiting_review'].includes(task.state),
        result:{reason:report.reason,actions:report.actions,task}}
    },verificationOnly,controller.signal)
    if(!developmentQueued) {
      process.exitCode=1
      return {preflight,developmentQueued:false}
    }
    if(selection.choice==='enqueue') return {task:selection.id,preflight,...queueReport(store)}
    const result=await runScheduler(store,1,controller.signal,selection.id)
    if(!result.actions.length || result.actions.some(action=>action.error || !['succeeded','awaiting_review'].includes(action.state??''))) process.exitCode=1
    const task=store.task(selection.id)
    return {reason:result.reason,actions:result.actions,preflight,delivery:deliveryReport(store,task.id)}
  } finally {
    process.off('SIGINT',cancel)
    process.off('SIGTERM',cancel)
  }
}

export async function reviewLocalDelivery(store:FactoryStore,id:string) {
  const task=store.task(id)
  const run=task.runs.at(-1)
  assert(task.state==='awaiting_review' && run?.execution,'REVIEW_REQUIRED','Only a task awaiting review can be decided.')
  const io=terminal()
  try {
    stdout.write(JSON.stringify(deliveryReport(store,id),null,2)+'\n')
    const decision=await io.question('Type approve or reject after reviewing the delivery: ')
    assert(decision==='approve'||decision==='reject','REVIEW_REQUIRED','No review decision was recorded.')
    const reason=(await io.question('Review note: ')).trim()
    return taskStatus(store.reviewManagedTask(id,{projectId:task.projectId,runId:run.id,executionId:run.execution.id,
      revision:task.revision,decision,reason,reviewer:'operator'}))
  } finally {io.close()}
}

export async function reviewStoppedEffects(store:FactoryStore,id:string) {
  const task=store.task(id)
  assert(task.claim && store.now()-task.claim.heartbeat>=30000,'CLAIM_NOT_STALE','Review requires a stale execution claim.')
  const io=terminal()
  try {
    stdout.write(JSON.stringify(summarizeTask(task),null,2)+'\n')
    const reason=(await io.question('Document the filesystem and external effects you reviewed: ')).trim()
    assert(reason && (await io.question('Type reviewed to authorize guarded reconciliation as a failed execution: '))==='reviewed',
      'REVIEW_REQUIRED','The execution claim remains held.')
    return taskStatus(store.reconcileExecution(id,task.revision,true,reason))
  } finally {io.close()}
}

export async function reviewSkill(checkout:string, project:string) {
  const target=canonical(path.resolve(project))
  assert(!contains(path.resolve(disposableRoot),target) && !contains(path.resolve(controllerDb),target),
    'SKILL_APPROVAL','Stage the reviewed skill in the original project before onboarding a fresh managed copy.')
  const io=terminal()
  try {
    const relative=(await io.question('SKILL.md path in the GitHub checkout [SKILL.md]: ')).trim()||'SKILL.md'
    const candidate=inspectGitHubSkill(checkout,relative)
    stdout.write(JSON.stringify(candidate,null,2)+'\n')
    const id=(await io.question('Project skill ID: ')).trim()
    stdout.write('Import Markdown only into '+path.resolve(project)+'. Select it explicitly when onboarding.\n')
    assert((await io.question('Approve these exact bytes for the project? Type approve: '))==='approve',
      'SKILL_APPROVAL','No skill was installed.')
    return importGitHubSkill(checkout,relative,target,id,candidate.sha256,candidate)
  } finally {io.close()}
}

export async function resumeQualityGuided(store:FactoryStore,id:string,signal?:AbortSignal) {
  const task=store.task(id)
  const run=task.runs.at(-1)
  assert(task.state==='verifying' && task.claim && store.now()-task.claim.heartbeat>=30000 && run?.execution?.controlled?.writerCheckpoint,
    'QUALITY_CHECKPOINT','Only a stale verifying task with a recorded writer checkpoint can continue.')
  const io=terminal()
  try {
    stdout.write(JSON.stringify(deliveryReport(store,id),null,2)+'\n')
    assert((await io.question('Continue remaining deterministic quality gates? Type resume: '))==='resume',
      'APPROVAL_REQUIRED','The execution claim remains held.')
  } finally {io.close()}
  return store.resumeManagedQuality(id,{projectId:task.projectId,runId:run.id,
    executionId:run.execution.id,revision:task.revision},signal)
}
