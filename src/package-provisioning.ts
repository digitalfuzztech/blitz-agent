import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import {assert, canonical} from './contract.ts'
import {artifactBytes,digest,verifyPinnedFiles} from './execution-adapter.ts'

export type ProvisionMode = 'offline' | 'registry'

export function reviewNpmLock (manifest:Buffer, lockfile:Buffer) {
  const root=JSON.parse(manifest.toString('utf8'))
  const lock=JSON.parse(lockfile.toString('utf8'))
  assert(!root.workspaces && (!root.packageManager || /^npm@\d+\.\d+\.\d+(?:\+[a-z0-9.]+)?$/i.test(root.packageManager)) &&
    [2,3].includes(lock.lockfileVersion) && lock.packages && Object.hasOwn(lock.packages,''),
  'PACKAGE_LOCK','Provisioning requires a standalone npm package-lock v2 or v3.')
  for(const [name, item] of Object.entries(lock.packages) as [string,any][]) {
    if(name==='') continue
    const source=typeof item?.resolved==='string'?URL.parse(item.resolved):null
    assert(/^(?:node_modules\/(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*(?:\/|$))+$/i.test(name) &&
      source?.origin==='https://registry.npmjs.org' && !source.username && !source.password &&
      !source.search && !source.hash && source.pathname.endsWith('.tgz') &&
      /^sha512-[a-zA-Z0-9+/]{86}==$/.test(item.integrity) && !item.link,
    'PACKAGE_LOCK','Only integrity-pinned public npm tarballs are approved. Review the unresolved lock entry '+name+'.')
  }
  for(const field of ['dependencies','devDependencies','optionalDependencies']) {
    const declared=root[field]??{}
    assert(Object.entries(declared).every(([name,range])=>typeof range==='string' &&
      /^(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*$/i.test(name) &&
      !/[:/\\]/.test(range) &&
      lock.packages[''][field]?.[name]===range),
    'PACKAGE_LOCK','The root dependency declaration or source differs from the reviewed lock.')
  }
  return {lockHash:digest(lockfile), packages:Object.keys(lock.packages).length-1}
}

export function provisionNpm(source:string, provision:string, mode:ProvisionMode) {
  assert(mode==='registry'||mode==='offline','PACKAGE_APPROVAL','Supply the approved npm access mode.')
  assert(!existsSync(path.join(source,'npm-shrinkwrap.json')),'PACKAGE_LOCK','Review a standalone package-lock.json before provisioning.')
  const manifest=artifactBytes(source,'package.json'), lock=artifactBytes(source,'package-lock.json')
  const review=reviewNpmLock(manifest,lock)
  verifyPinnedFiles()
  const node=canonical(process.execPath), runtime=path.dirname(node)
  const npm=path.join(runtime,'node_modules','npm','bin','npm-cli.js')
  assert(canonical(npm)===npm,'PACKAGE_TOOL','The bundled npm CLI path is redirected.')
  mkdirSync(provision)
  writeFileSync(path.join(provision,'package.json'),manifest,{flag:'wx'})
  writeFileSync(path.join(provision,'package-lock.json'),lock,{flag:'wx'})
  const userConfig=path.join(provision,'user.npmrc'), globalConfig=path.join(provision,'global.npmrc')
  for(const file of [userConfig,globalConfig]) writeFileSync(file,'',{flag:'wx'})
  const result=spawnSync(node,['--permission','--allow-fs-read='+runtime,
    '--allow-fs-read='+provision,'--allow-fs-write='+provision,npm,'ci','--ignore-scripts',
    '--no-audit','--no-fund','--include=dev','--include=optional','--workspaces=false','--install-strategy=hoisted',
    '--registry=https://registry.npmjs.org','--userconfig='+userConfig,'--globalconfig='+globalConfig,
    '--cache='+path.join(provision,'cache'),...(mode==='offline'?['--offline']:[])],{
      cwd:provision,env:{SystemRoot:process.env.SystemRoot,PATH:runtime,USERPROFILE:provision,HOME:provision,
        APPDATA:provision,LOCALAPPDATA:provision,TEMP:provision,TMP:provision},
      timeout:180_000,maxBuffer:256*1024,windowsHide:true,encoding:'utf8'
    })
  const diagnostic=/\b(?:ENOTCACHED|EUSAGE|EBADPLATFORM|ERR_ACCESS_DENIED|EINTEGRITY|ECONNRESET|ETIMEDOUT|ENOTFOUND)\b/.exec(result.stderr??'')?.[0]
  assert(result.status===0 && digest(artifactBytes(provision,'package-lock.json'))===review.lockHash,
    'PACKAGE_INSTALL','npm ci did not complete with the reviewed Windows lock ('+(diagnostic??result.error?.code??result.status)+').')
  return {...review,mode}
}
