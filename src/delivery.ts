import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {artifactBytes,digest} from './execution-adapter.ts'
import {assert,canonical,contains} from './contract.ts'
import {durableQuality} from './managed-checkpoint.ts'
import {packageRoot,validatePackageBrowser} from './package-development.ts'
import {serveBrowserAssets} from './package-browser-worker.ts'
import {queueReport} from './scheduler.ts'
import type {FactoryStore} from './store.ts'

export function deliveryReport(store:FactoryStore,id:string) {
  const task=store.task(id)
  const project=store.lookup(task.projectId)
  const current=queueReport(store).tasks.find(entry=>entry.id===id)!
  const run=task.runs.at(-1)
  const execution=run?.execution
  const result=execution?.result
  const contract=project.validation.hash===execution?.contractHash?project.validation.contract:undefined
  const evidenceRoot=execution?.directory
  const gates=(Array.isArray(result?.gates)?result.gates:[]).map((gate:any)=>{
    const artifact=evidenceRoot && typeof gate.artifact==='string' &&
      path.resolve(path.dirname(evidenceRoot),gate.artifact)
    const directory=artifact && contains(evidenceRoot,artifact)?path.dirname(artifact):undefined
    const output=directory && path.join(directory,'gate-output')
    return {id:gate.gate,status:gate.status,reason:gate.reason,testCount:gate.testCount,artifact:directory?artifact:undefined,
      files:(gate.artifacts??[]).filter(({file}:any)=>/^[a-z0-9_.-]+$/i.test(file))
        .map(({file,sha256}:any)=>({path:output?path.join(output,file):undefined,sha256})),
      screenshots:(gate.browser?.screenshots??[]).filter(({file}:any)=>/^viewport-\d+\.png$/.test(file))
        .map(({file,sha256,width,height}:any)=>({path:directory?
          path.join(contract?.verification?.package_browser?output!:directory,file):undefined,sha256,width,height})),
      build:gate.build && directory?{path:path.join(directory,gate.build.file),sha256:gate.build.sha256}:undefined}
  })
  const workspace=contract?.execution?.cwd
  const preview=Boolean(contract?.verification?.package_browser_host && result?.effectsUncertain===false &&
    !task.claim && ['succeeded','awaiting_review'].includes(task.state) &&
    gates.some(gate=>gate.id==='browser' && gate.status==='PASS'))
  return {...current,request:task.request,workspace,
    projectInstructions:workspace?[...contract.instructions.project_files,...contract.instructions.architecture_files]
      .map(file=>path.join(workspace,file)):[],
    changedFiles:result?.workspaceEffects?.changes??[],evidenceRoot,gates,
    preview:preview?{command:`node src/cli.ts task preview ${id}`,kind:'verified-static-export'}:undefined,
    investigation:execution?.investigation,transitions:task.events}
}

export function retainedStaticExport(store:FactoryStore,id:string) {
  const task=store.task(id)
  const e=task.runs.at(-1)?.execution
  const {validation}=store.lookup(task.projectId)
  const contract=validation.contract
  assert(!task.claim && ['succeeded','awaiting_review'].includes(task.state) &&
    e?.result?.effectsUncertain===false && e.controlled && validation.status==='valid' &&
    e.contractHash===validation.hash && contract.verification?.package_browser_host===true &&
    e.directory===path.join(contract.reporting.artifact_root,e.id) && canonical(e.directory)===e.directory,
  'PREVIEW_EVIDENCE','Preview requires a completed, approved static export and its original registered contract.')
  const config=validatePackageBrowser(contract.verification.package_browser)
  const build=e.controlled.phases.find(phase=>phase.phase==='quality' && (phase.result as {gate?:string})?.gate==='build')
  assert(build && /^[0-9a-f-]{36}$/.test(build.id),'PREVIEW_EVIDENCE','The original build record is missing.')
  const buildEvidence=path.join(e.directory,build.id)
  const input=artifactBytes(buildEvidence,'gate-input.json')
  const work:Record<string,string>=JSON.parse(input.toString('utf8'))
  assert(digest(input)===e.result.qualitySnapshot,
    'PREVIEW_EVIDENCE','The original verified snapshot changed.')
  const gates=durableQuality(task,e,contract,{work},true)
  assert(gates.some(gate=>gate.gate==='browser' && gate.status==='PASS'),
    'PREVIEW_EVIDENCE','A passing browser gate is required for preview.')
  const buildFiles=JSON.parse(artifactBytes(path.join(buildEvidence,'gate-output'),'package-build.json').toString('utf8'))
  const prefix=config.output+'/'
  const assets=Object.fromEntries(buildFiles.filter(({file}:any)=>file.startsWith(prefix))
    .map(({file,sha256}:any)=>[file.slice(prefix.length),sha256]))
  assert(Object.keys(assets).some(file=>file.endsWith('.html')),'PREVIEW_EVIDENCE','The approved HTML export is missing.')
  return {root:path.join(packageRoot(contract.reporting.artifact_root),build.id,config.output),assets,route:config.route}
}

export async function previewDelivery(store:FactoryStore,id:string,signal:AbortSignal,lifetimeMs=120_000) {
  const {root,assets,route}=retainedStaticExport(store,id)
  const site=await serveBrowserAssets(root,assets)
  try {
    const url=site.origin+route
    process.stdout.write(`Preview ${url}\nThis local preview closes after ${lifetimeMs/1000} seconds or Ctrl+C.\n`)
    await delay(lifetimeMs,undefined,{signal}).catch(error=>{if(error.name!=='AbortError') throw error})
    return {id,url,closed:true}
  } finally {site.close()}
}
