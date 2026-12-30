import path from 'node:path'
import { artifactBytes, digest } from './execution-adapter.ts'
import { assert, canonical, identifier } from './contract.ts'

export function catalogue(contract: any) {
  const entries = contract.skill_catalogue ?? []
  const ids = new Set<string>()
  for (const item of entries) {
    identifier(item.id)
    assert(!ids.has(item.id) && /^[a-f0-9]{64}$/.test(item.sha256) &&
      contract.quality.gates.some((gate: any) => gate.id === item.gate),
    'SKILL_CATALOGUE', 'Skill identities, pinned hashes and gate references must be unambiguous.')
    ids.add(item.id)
  }
  return entries
}

export function loadReviewedSkills(contract: any, source: string, work: string, selected: readonly string[]) {
  const entries = catalogue(contract)
  return selected.map(id => {
    const item = entries.find((entry: any) => entry.id === id)
    const ref = contract.expertise.skills.find((entry: any) => entry.id === id)
    assert(item && ref && item.scope === 'project' && ref.scope === item.scope && ref.revision === item.revision &&
      ref.catalogue_ref === `factory:${id}` && item.status === 'approved' &&
      item.provenance === (contract.verification?.version===3?'reviewed-local-project':'reviewed-local-synthetic') &&
      item.compatibility === 'codex-0.180.0' && item.dependencies.length === 0 && item.permissions.length === 0 &&
      item.file === `.agents/skills/${id}/SKILL.md` &&
      contract.quality.gates.some((gate: any) => gate.id === item.gate && gate.required),
    'SKILL_APPROVAL', 'Skill selection requires a relevant approved local skill with no dependencies or added permissions.')
    function get(root: string) {
      const directory = path.dirname(path.join(root, item.file))
      assert(canonical(directory) === directory, 'SKILL_INTEGRITY', 'The skill directory was redirected.')
      const bytes = artifactBytes(directory, 'SKILL.md')
      assert(bytes.length <= 4096 && digest(bytes) === item.sha256, 'SKILL_INTEGRITY', 'Pinned skill content changed.')
      return bytes
    }
    const bytes = get(source)
    assert(bytes.equals(get(work)), 'SKILL_INTEGRITY', 'Worktree skill does not match the reviewed copy.')
    return { id, scope: item.scope, revision: item.revision, sha256: item.sha256, gate: item.gate,
      rationale: `Reviewed instructions relevant to required gate ${item.gate}`, instructions: bytes.toString('utf8') }
  })
}
