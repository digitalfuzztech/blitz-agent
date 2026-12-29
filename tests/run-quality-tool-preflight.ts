// Real non-model tool preflight. This fixture does not enter the managed registry.
import './support/no-codex.mjs'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { assert, canonical, contains } from '../src/contract.ts'
import { qualityEvidence } from '../src/quality-evidence.ts'
import { qualityKinds, qualityDecision } from '../src/quality-policy.ts'
import { disposableRoot } from '../src/controlled-policy.ts'
import { supervise } from './support/mock-supervisor.ts'
import { loadContract } from '../src/contract.ts'
import { loadReviewedSkills } from '../src/skill-catalogue.ts'

const data = { heading: 'Delivery support', action: 'Show delivery details',
  details: 'Standard delivery arrives in three to five business days. Priority delivery arrives in one to two.' }
const viewports = [{width:1280,height:800},{width:390,height:844}]
const root = canonical(mkdtempSync(path.join(tmpdir(), 'factory-engine-')))
const output = mkdtempSync(path.join(disposableRoot, 'quality-tool-preflight-'))
try {
  const project = path.join(disposableRoot, 'native-test-quality-b401')
  const source = path.join(project, 'source')
  const loaded = loadContract(source)
  assert(loaded.status === 'valid', 'SKILL_CATALOGUE', 'The synthetic skill catalogue must validate.')
  const [skill] = loadReviewedSkills(loaded.contract, source, path.join(project,'worktrees','faq'), ['disclosure-label'])
  assert(skill.instructions.includes(data.action), 'SKILL_INTEGRITY', 'Reviewed instruction did not include the required disclosure label.')
  const { instructions, ...skillEvidence } = skill
  const results = []
  for (const kind of qualityKinds) {
    const mode = 'quality-' + kind
    const directory = path.join(root,mode)
    mkdirSync(directory)
    writeFileSync(path.join(directory,'gate-input.json'),JSON.stringify(data),{flag:'wx'})
    const capture = await supervise({ cwd:directory, directory, output:directory, mode }, '', 35_000)
    const result = qualityEvidence(capture, capture.supervisorExit === 0 && capture.receipt !== null, directory,kind,viewports)
    assert(result.status === 'PASS', 'QUALITY_TOOL_PREFLIGHT', `${kind}: ${result.reason}`)
    const dest = path.join(output,kind)
    mkdirSync(dest)
    for (const name of ['gate-input.json','receipt.json', ...(kind === 'build' ? ['faq.html'] :
      kind === 'browser' ? ['viewport-1.png','viewport-2.png'] : [])]) copyFileSync(path.join(directory,name),path.join(dest,name))
    writeFileSync(path.join(dest,'gate.json'),JSON.stringify(result,null,2),{flag:'wx'})
    results.push({gate:kind,kind,...result})
  }
  assert(qualityDecision(qualityKinds.map(kind=>({gate:kind,kind,required:true,timeoutMs:35_000})),results)==='pass',
    'QUALITY_TOOL_PREFLIGHT', 'All independent checks must pass.')
  writeFileSync(path.join(output,'skill.json'),JSON.stringify({ ...skillEvidence,
    loading: 'verified-local-instruction-read', appliedByLiveWriter: false },null,2),{flag:'wx'})
  console.log(JSON.stringify({output,results,skill:skillEvidence},null,2))
} finally {
  assert(contains(canonical(tmpdir()),root) && /^factory-engine-[a-z0-9]+$/i.test(path.basename(root)),
    'FIXTURE_PATH', 'Temporary fixture path changed.')
  rmSync(root,{recursive:true,force:true})
}
