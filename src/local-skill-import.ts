import path from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {assert,canonical} from './contract.ts'
import {artifactBytes,digest} from './execution-adapter.ts'
import {runLocalGit} from './local-onboarding.ts'

function pinnedCheckout(checkoutInput:string) {
  const checkout=canonical(path.resolve(checkoutInput))
  assert(canonical(runLocalGit(checkout,['rev-parse','--show-toplevel']).trim())===checkout,
    'SKILL_APPROVAL','Select a Git checkout root.')
  const remote=runLocalGit(checkout,['config','--local','--get','remote.origin.url']).trim()
  assert(/^https:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(remote),
    'SKILL_APPROVAL','Use an explicitly reviewed HTTPS GitHub origin without embedded credentials.')
  const revision=runLocalGit(checkout,['rev-parse','HEAD']).trim()
  assert(/^[a-f0-9]{40,64}$/.test(revision),'SKILL_APPROVAL','A pinned Git commit is required.')
  return {checkout,remote,revision}
}

export function discoverGitHubSkills(input:string) {
  const {checkout,remote,revision}=pinnedCheckout(input)
  const candidates=runLocalGit(checkout,['ls-tree','-r','--name-only',revision]).split(/\r?\n/)
    .filter(file=>/^(?:[a-z0-9_-]+\/)*SKILL\.md$/i.test(file))
  return {remote,revision,candidates}
}

export function inspectGitHubSkill(checkoutInput:string,relative:string) {
  assert(/^(?:[a-z0-9_-]+\/)*SKILL\.md$/i.test(relative),'SKILL_APPROVAL','Select one ordinary SKILL.md in the reviewed checkout.')
  const {checkout,remote,revision}=pinnedCheckout(checkoutInput)
  const dir=path.join(checkout,...relative.split('/').slice(0,-1))
  const bytes=artifactBytes(dir,'SKILL.md')
  assert(bytes.length <=4096 && digest(bytes)===digest(runLocalGit(checkout,['show',revision+':'+relative])),
    'SKILL_APPROVAL','The bounded Markdown file must match the selected commit.')
  return {remote,revision,relative,sha256:digest(bytes),instructions:bytes.toString('utf8')}
}

export function importGitHubSkill(input:string,relative:string,projectInput:string,id:string,approvedHash:string,
  approvedSource?:{remote:string;revision:string}) {
  assert(/^[a-z][a-z0-9-]{1,40}$/.test(id),'SKILL_APPROVAL','Choose a short lowercase skill ID.')
  const skill=inspectGitHubSkill(input,relative)
  assert(skill.sha256===approvedHash && (!approvedSource ||
    skill.remote===approvedSource.remote && skill.revision===approvedSource.revision),
  'SKILL_APPROVAL','The reviewed skill or checkout provenance changed.')
  const root=canonical(path.resolve(projectInput))
  const parent=path.join(root,'.agents','skills')
  for (const folder of [path.dirname(parent),parent]) {
    mkdirSync(folder,{recursive:true})
    assert(canonical(folder)===folder,'SKILL_APPROVAL','Project skill directory is redirected.')
  }
  const target=path.join(parent,id)
  mkdirSync(target)
  writeFileSync(path.join(target,'SKILL.md'),skill.instructions,{flag:'wx'})
  writeFileSync(path.join(target,'provenance.json'),JSON.stringify({
    origin:skill.remote,commit:skill.revision,path:skill.relative,sha256:skill.sha256
  },null,2)+'\n',{flag:'wx'})
  return {path:target,remote:skill.remote,revision:skill.revision,sha256:skill.sha256}
}
