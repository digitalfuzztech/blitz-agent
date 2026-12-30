import {copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs'
import {constants} from 'node:fs'
import path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {assert, canonical} from './contract.ts'
import {artifactBytes,digest} from './execution-adapter.ts'
import type {Manifest} from './workspace-effects.ts'

export const reviewedPackage = 'reviewed-package'
export const packageRoot = (artifactRoot:string) => path.join(path.dirname(path.dirname(artifactRoot)),'package-tools')
export type BrowserChecks = {op:string;target:string;expected:unknown}[]
export type PackageBrowser = {output:'dist'|'build'|'out';route:string; checks:BrowserChecks; preflight_checks?:BrowserChecks;
  viewports:{width:number;height:number}[]}

function validBrowserChecks(checks: BrowserChecks) {
  return Array.isArray(checks) && checks.length>=3 && checks.length<=40 &&
    checks.every(step=>step && Object.keys(step).sort().join(',')==='expected,op,target' &&
      typeof step.target==='string' && /^(?:[#.]?[a-z][a-z0-9_-]*)$/i.test(step.target) &&
      (step.op==='text'?typeof step.expected==='string' && step.expected.length>0 && step.expected.length<=120:
        step.op==='visible'?typeof step.expected==='boolean':
        step.op==='count'?Number.isSafeInteger(step.expected) && Number(step.expected)>=0 && Number(step.expected)<=1000:
        ['click','tab','space','focus'].includes(step.op) && step.expected===null)) &&
    checks.some(step=>['click','space'].includes(step.op)) && checks.some(step=>['text','visible','count'].includes(step.op))
}

export function validatePackageBrowser (value:PackageBrowser) {
  assert(value && ['checks,output,route,viewports','checks,output,preflight_checks,route,viewports'].includes(Object.keys(value).sort().join(',')) &&
    ['dist','build','out'].includes(value.output) && /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(value.route) &&
    Array.isArray(value.viewports) && value.viewports.length===2 && value.viewports.every(view=>
      Object.keys(view).sort().join(',')==='height,width' && Number.isInteger(view.width) && view.width>=320 && view.width<=1600 &&
      Number.isInteger(view.height) && view.height>=400 && view.height<=1200) &&
    value.viewports.some(view=>view.width<=480) && value.viewports.some(view=>view.width>=1000) &&
    validBrowserChecks(value.checks) &&
    (!Object.hasOwn(value,'preflight_checks') || validBrowserChecks(value.preflight_checks!)),
  'BROWSER_BINDING','Provide two approved viewports, one static export route, and bounded browser interaction assertions.')
  return value
}

export function packageBrowserFor(browser: PackageBrowser, verificationOnly:boolean, work:Manifest, source?:Manifest): PackageBrowser {
  if(!verificationOnly || !browser.preflight_checks || !source) return browser
  // Worktrees intentionally have different directory identities and Git metadata.
  const applicationFiles=(snapshot:Manifest)=>Object.fromEntries(Object.entries(snapshot)
    .filter(([file])=>!file.endsWith('/') && file!=='.git' && !file.startsWith('.git/')))
  return isDeepStrictEqual(applicationFiles(work),applicationFiles(source)) ?
    {...browser, checks:browser.preflight_checks} : browser
}
const viteApi = 'vite/dist/node/index.js'
const locks = {npm:['package-lock.json','npm-shrinkwrap.json'], pnpm:['pnpm-lock.yaml'], yarn:['yarn.lock'], bun:['bun.lock','bun.lockb']}
const bins: Record<string,string> = {
  next:'next/dist/bin/next', vite:'vite/bin/vite.js', tsc:'typescript/bin/tsc', eslint:'eslint/bin/eslint.js',
  vitest:'vitest/vitest.mjs'
}
const forms: Record<string,RegExp> = {
  build:/^(?:vite build(?: --mode [a-z0-9_-]+)?|next build(?: --webpack)?|tsc(?: -b)?)$/,
  typecheck:/^tsc(?: --noEmit| -b)$/,
  lint:/^eslint(?: \.| src| app| src app| --max-warnings 0)?$/,
  test:/^vitest(?: run)?(?: --run)?$/
}

export function packageInvocation(kind:string, script:string) {
  if (!forms[kind]?.test(script)) return undefined
  const [program,...args]=script.split(' ')
  if (program==='vitest' && !args.length) args.push('run')
  return {entry:bins[program], args}
}

function regular(root:string, file:string) {
  const absolute=path.join(root,file)
  assert(canonical(absolute)===absolute && lstatSync(absolute).isFile() && statSync(absolute).nlink===1,
    'PACKAGE_BINDING','Package tool entry is missing, redirected or hardlinked.')
  return absolute
}

export function inspectPackages(root:string, metadata:any, listed:Set<string>) {
  const declared=Object.keys({...metadata.dependencies,...metadata.devDependencies,...metadata.optionalDependencies})
  const managers=Object.entries(locks).filter(([,files])=>files.some(file=>listed.has(file))).map(([manager])=>manager)
  const specified=typeof metadata.packageManager==='string'? /^([a-z]+)@/.exec(metadata.packageManager)?.[1]:undefined
  const manager=specified??(managers.length===1?managers[0]:null)
  const blockers:string[]=[]
  if (!manager || managers.length!==1 || managers[0]!==manager || metadata.workspaces)
    blockers.push('Use a single consistent package manager lockfile and a standalone package root.')
  let installed=false
  try {
    installed=canonical(path.join(root,'node_modules'))===path.join(root,'node_modules') &&
      lstatSync(path.join(root,'node_modules')).isDirectory()
  } catch { /* The onboarding review reports the missing installation. */ }
  const missingTools:string[]=[]
  const scripts=metadata.scripts??{}
  const viteTypeBuild=typeof scripts.build==='string'? /^tsc -b && (vite build(?: --mode [a-z0-9_-]+)?)$/.exec(scripts.build):null
  const declarations=[
    ['typecheck',viteTypeBuild?'tsc -b':scripts.typecheck??scripts['type-check']??
      (declared.includes('typescript')&&listed.has('tsconfig.json')?'tsc --noEmit':undefined),90],
    ['build',viteTypeBuild?.[1]??scripts.build,180],
    ['lint',scripts.lint,90],
    ['test',scripts.test,90]
  ] as const
  const commands:{id:string;args:string[];seconds:number;executable:string}[]=[]
  const entries:{path:string;sha256:string}[]=[]
  for (const [kind,script,seconds] of declarations) {
    if (script===undefined) continue
    const invocation=typeof script==='string'?packageInvocation(kind,script):undefined
    if (!invocation || scripts['pre'+kind] || scripts['post'+kind]) {
      blockers.push('Review '+kind+': its script or lifecycle hooks are outside the direct offline bindings.')
      continue
    }
    commands.push({id:kind,args:[invocation.entry,...invocation.args],seconds,executable:reviewedPackage})
    try {
      const hash=digest(readFileSync(regular(path.join(root,'node_modules'),invocation.entry)))
      if (!entries.some(item=>item.path===invocation.entry)) entries.push({path:invocation.entry,sha256:hash})
      if(invocation.entry===bins.vite && !entries.some(item=>item.path===viteApi))
        entries.push({path:viteApi,sha256:digest(readFileSync(regular(path.join(root,'node_modules'),viteApi)))})
    } catch {missingTools.push(invocation.entry)}
  }
  const browser=declared.some(name=>['react','next','vite','@tanstack/start','@tanstack/react-start','@playwright/test','cypress'].includes(name)) ||
    listed.has('index.html') || Object.keys(scripts).some(name=>/e2e|browser|playwright/i.test(name))
  const nativeNext=path.join(root,'node_modules','@next','swc-win32-'+process.arch+'-msvc','package.json')
  const warnings=process.platform==='win32' && declared.includes('next') && !existsSync(nativeNext)?
    ['No Windows SWC package was detected in the conventional Next.js location. Verify the existing local build before approval.']:[]
  return {manager,declared,scripts:Object.keys(scripts),installed,commands,entries,missingTools,blockers,browser,warnings}
}

// Keep dependency bytes outside both Git worktrees. A gate receives only a read grant.
export function copyPackages(from:string,to:string) {
  let count=0, bytes=0
  function copy(source:string,destination:string) {
    assert(canonical(source)===source && !lstatSync(source).isSymbolicLink(),'PACKAGE_BINDING',
      'The local dependency layout contains symlinks or junctions. Use an approved materialized installation.')
    mkdirSync(destination,{recursive:false})
    for (const item of readdirSync(source,{withFileTypes:true})) {
      if (/^(?:\.bin|\.git|\.npmrc|\.env(?:\..*)?|auth\.json|credentials\.json)$/i.test(item.name)) continue
      const input=path.join(source,item.name), output=path.join(destination,item.name)
      assert(++count<=100_000 && canonical(input)===input && !item.isSymbolicLink(),'PACKAGE_BINDING',
        'Dependency copy exceeded its bound or encountered a redirected path.')
      if (item.isDirectory()) copy(input,output)
      else {
        const info=lstatSync(input)
        bytes+=info.size
        assert(info.isFile() && bytes<=2*1024**3,'PACKAGE_BINDING','Dependency copy exceeds the 2 GiB review bound.')
        copyFileSync(input,output,constants.COPYFILE_EXCL)
      }
    }
  }
  copy(path.join(from,'node_modules'),to)
}

export function packageTool(contract:any, command:any, root:string) {
  const [entry,...args]=command.args
  const program=Object.keys(bins).find(key=>bins[key]===entry)
  const invocation=program && packageInvocation(command.id,[program,...args].join(' '))
  const binding=contract.verification.package_entries?.find((item:any)=>item.path===entry)
  assert(invocation && invocation.entry===entry && invocation.args.length===args.length &&
    invocation.args.every((value,index)=>value===args[index]) && binding &&
    /^[0-9a-f]{64}$/.test(binding.sha256) && digest(readFileSync(regular(root,entry)))===binding.sha256,
  'PACKAGE_BINDING','The reviewed package tool or invocation changed.')
  if (entry===bins.vite) {
    const api=contract.verification.package_entries.find((item:any)=>item.path===viteApi)
    assert(api && digest(readFileSync(regular(root,viteApi)))===api.sha256,'PACKAGE_BINDING','The reviewed Vite build API changed.')
    return {...binding,apiHash:api.sha256} as {path:string;sha256:string;apiHash:string}
  }
  return binding as {path:string;sha256:string;apiHash?:string}
}

export function stagePackage(work:string, stage:string, snapshot:Record<string,string>) {
  mkdirSync(stage)
  for (const [file,hash] of Object.entries(snapshot)) {
    if (file.endsWith('/') || file==='.git' || file==='protected.txt' || file==='factory.project.json' ||
        file==='schema.json' || file.startsWith('.agents/')) continue
    const filename=regular(work,file)
    const bytes=artifactBytes(path.dirname(filename),path.basename(filename))
    assert(digest(bytes)===hash,'WORKSPACE_EFFECTS','The package gate snapshot changed during staging.')
    const target=path.join(stage,file)
    mkdirSync(path.dirname(target),{recursive:true})
    writeFileSync(target,bytes,{flag:'wx'})
  }
}

export function packageBuildEvidence(stage:string) {
  const outputs:{file:string;sha256:string}[]=[]
  let bytes=0
  function record(file:string) {
    const filename=path.join(stage,file)
    const info=lstatSync(filename)
    assert(canonical(filename)===filename && !info.isSymbolicLink(),'PACKAGE_ARTIFACT','Build output is redirected.')
    if(info.isDirectory()) {
      for(const child of readdirSync(filename).sort()) record(file+'/'+child)
      return
    }
    bytes+=info.size
    assert(file.length<512 && outputs.length<1000 && bytes<=128*1024**2,
      'PACKAGE_ARTIFACT','Package build evidence exceeds its review bound.')
    outputs.push({file,sha256:digest(readFileSync(regular(stage,file)))})
  }
  for (const output of ['dist','build','out','.next/BUILD_ID']) {
    if(existsSync(path.join(stage,output))) record(output)
  }
  return outputs
}
