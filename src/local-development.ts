import path from 'node:path'
import {artifactBytes,digest} from './execution-adapter.ts'
import {assert,canonical} from './contract.ts'
import {verifyEffects} from './workspace-effects.ts'
import type {Manifest,Change} from './workspace-effects.ts'
import {packageRoot,packageTool,reviewedPackage} from './package-development.ts'

export const localOperation = 'trusted-local-development'
export const reviewedNode = 'reviewed-node'
export function usesLocalPlanning(contract:any, requireSpecialist?:boolean) {
  return Boolean(requireSpecialist || (contract.contract_revision==='trusted-local-v2' || contract.verification?.package_entries) &&
    (contract.expertise.delegation.mode==='conditional' || contract.expertise.skills.some((entry:any)=>!entry.required)))
}
const ordinary = /^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*$/i
const protectedPart = /^(?:node_modules|package(?:-lock)?\.json|npm-shrinkwrap\.json|(?:yarn|pnpm)[.-]lock(?:\.yaml)?|bun\.lockb?|factory\.project\.json|agents\.md|[^/]+\.config\.[^/]+|tsconfig[^/]*\.json)$/i
export function applicationPath(file:string) {
  return ordinary.test(file.replace(/\/$/,'')) && !file.split('/').some(part=>protectedPart.test(part))
}

export function directoryEffects(before:Manifest, after:Manifest, dirs:readonly string[]) {
  const allowed:Change[] = verifyEffects(before,after,[]).changes.filter(change =>
    applicationPath(change.path) && dirs.some(dir=>change.path.toLowerCase().startsWith(dir.toLowerCase()+'/')) &&
    !dirs.some(dir=>change.path.toLowerCase()===dir.toLowerCase()+'/'))
  return verifyEffects(before,after,allowed)
}

export function localInputs(contract:any, source:string, work:string) {
  const config=contract.verification
  const dirs=config.write_directories as string[]
  assert(dirs.length>0 && dirs.length<=12 && dirs.every(dir=>/^[a-z][a-z0-9_-]*$/i.test(dir) &&
    canonical(path.join(work,dir))===path.join(work,dir)) &&
    new Set(dirs.map(dir=>dir.toLowerCase())).size===dirs.length,
  'WRITE_SCOPE','Approve existing ordinary top-level application directories.')
  assert(!dirs.some(dir=>['test','tests','scripts','checks','docs','config','node_modules'].includes(dir.toLowerCase())),
    'WRITE_SCOPE','Keep verification, tooling and project instructions outside application directories.')
  const protectedFiles=[...contract.instructions.project_files,...contract.instructions.architecture_files,
    ...config.reviewed_files.map((entry:any)=>entry.path),...(contract.skill_catalogue??[]).map((entry:any)=>entry.file)]
  assert(protectedFiles.every(file=>!dirs.some(dir=>file.toLowerCase().startsWith(dir.toLowerCase()+'/'))),
    'WRITE_SCOPE','Approved write directories must exclude reviewed files, skills and instructions.')
  for (const {path:relative,sha256} of config.reviewed_files) {
    assert(ordinary.test(relative) && /^[a-f0-9]{64}$/.test(sha256) &&
      [source,work].every(root=>readReviewed(root,relative)===sha256),
    'QUALITY_BINDING','A reviewed command or acceptance file is missing, redirected or changed.')
  }
  return dirs
}

export function readReviewed(root:string,relative:string) {
  assert(ordinary.test(relative),'QUALITY_BINDING','Use a contained reviewed file path.')
  const filename=path.join(root,...relative.split('/'))
  assert(canonical(filename)===filename,'QUALITY_BINDING','A reviewed file is redirected.')
  return digest(artifactBytes(path.dirname(filename),path.basename(filename)))
}

export function localCommand(contract:any,ref:string) {
  const command=contract.commands.find((item:any)=>item.id===ref)
  const reviewed=contract.verification.reviewed_files.map((entry:any)=>entry.path)
  const args=command?.args as string[] | undefined
  const reviewedScript = args?.length===1 && reviewed.includes(args[0]) && /\.[cm]?js$/i.test(args[0])
  const nodeCheck = args?.length===2 && args[0]==='--check' && applicationPath(args[1]) && /\.[cm]?js$/i.test(args[1])
  const nodeTest = args?.length===3 && args[0]==='--test' && args[1]==='--test-reporter=tap' &&
    reviewed.includes(args[2]) && /\.[cm]?js$/i.test(args[2])
  const tool=command?.executable===reviewedPackage?
    packageTool(contract,command,path.join(packageRoot(contract.reporting.artifact_root),'node_modules')):undefined
  assert(command?.cwd==='.' && command.environment_refs.length===0 && command.timeout_seconds<=300 &&
    (tool || command.executable===reviewedNode && (reviewedScript||nodeCheck||nodeTest)),
  'QUALITY_BINDING','Use exact Node syntax checks, a reviewed Node test entry, or a pinned reviewed Node build entry.')
  return {...command,tool} as {args:string[];timeout_seconds:number;tool?:{path:string;sha256:string;apiHash?:string}}
}
