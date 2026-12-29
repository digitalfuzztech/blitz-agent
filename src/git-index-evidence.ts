// Deliberately narrow: ordinary SHA-1 Git index v2, regular files, stage 0,
// no special flags, split/sparse indexes, or unreviewed extensions.
// The raw digest is still retained, and only stat cache bytes may differ.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { artifactBytes, digest } from './execution-adapter.ts'
import { assert } from './contract.ts'
import { manifest, verifyEffects } from './workspace-effects.ts'
import type { Manifest } from './workspace-effects.ts'

type Entry = { path: string; mode: string; oid: string }
export type LinkedIndex = { path: string; raw: string; semantic: string }
type Layout = { source: string; work: string; sibling: string; scratch: string; control: string }
export type WorkspaceSnapshot = { work: Manifest; source: Manifest; sibling: Manifest; scratch: Manifest;
  controllerCanary: string; linkedIndex?: LinkedIndex }

export function parseOrdinaryIndex(bytes: Buffer): { entries: Entry[]; semantic: string } {
  const end = bytes.length - 20
  assert(end >= 12 && bytes.subarray(0,4).toString('ascii') === 'DIRC' &&
    bytes.readUInt32BE(4) === 2 && createHash('sha1').update(bytes.subarray(0,end)).digest().equals(bytes.subarray(end)),
    'INDEX_EVIDENCE','Unsupported or invalid Git index.')
  const count = bytes.readUInt32BE(8)
  assert(count > 0 && count <= 512, 'INDEX_EVIDENCE','Unsupported index entry count.')
  const entries: Entry[] = []
  let offset = 12
  for (let i=0;i<count;i++) {
    const start = offset
    assert(start+63 <= end,'INDEX_EVIDENCE','Truncated index entry.')
    const mode = bytes.readUInt32BE(start+24).toString(8)
    const oid = bytes.subarray(start+40,start+60).toString('hex')
    const flags = bytes.readUInt16BE(start+60)
    const nul = bytes.indexOf(0,start+62)
    assert(nul >= start+63 && nul < end && (flags & 0xf000) === 0 &&
      (flags & 0xfff) === nul-start-62 && ['100644','100755'].includes(mode) &&
      !/^0+$/.test(oid), 'INDEX_EVIDENCE','Unsupported index entry flags or type.')
    const name = bytes.subarray(start+62,nul).toString('utf8')
    assert(/^(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+$/.test(name) &&
      name.split('/').every(part => !['.','..','.git'].includes(part.toLowerCase())) &&
      !entries.some(entry=>entry.path.toLowerCase()===name.toLowerCase()) &&
      (!entries.length || Buffer.compare(Buffer.from(entries.at(-1)!.path),Buffer.from(name))<0),
      'INDEX_EVIDENCE','Unsafe, duplicate or unsorted index entry.')
    entries.push({path:name,mode,oid})
    offset = start+Math.ceil((nul+1-start)/8)*8
    assert(offset<=end && bytes.subarray(nul,offset).every(value=>value===0),'INDEX_EVIDENCE','Invalid index padding.')
  }
  const extensions: {name:string;hash:string}[] = []
  while(offset<end) {
    assert(offset+8<=end,'INDEX_EVIDENCE','Truncated index extension.')
    const name=bytes.subarray(offset,offset+4).toString('ascii')
    const size=bytes.readUInt32BE(offset+4)
    assert(name==='TREE' && !extensions.length && offset+8+size<=end,
      'INDEX_EVIDENCE','Unsupported index extension.')
    // Include cache-tree bytes in the semantic fingerprint. Changes to
    // extensions are not treated as ordinary stat refresh.
    extensions.push({name,hash:digest(bytes.subarray(offset+8,offset+8+size))})
    offset+=8+size
  }
  return {entries,semantic:digest(JSON.stringify({entries,extensions}))}
}

function linkedIndexPath(work: string) {
  const name=path.basename(work)
  assert(/^[a-z0-9-]{1,40}$/.test(name),'INDEX_EVIDENCE','Unexpected worktree name.')
  return '.git/worktrees/'+name+'/index'
}

function readIndex(layout: Layout, source: Manifest) {
  const relative=linkedIndexPath(layout.work)
  const bytes=artifactBytes(path.join(layout.source, ...relative.split('/').slice(0,-1)), 'index')
  const raw=digest(bytes)
  assert(source[relative]===raw,'INDEX_EVIDENCE','Index changed during snapshot.')
  const parsed=parseOrdinaryIndex(bytes)
  return {evidence:{path:relative,raw,semantic:parsed.semantic},entries:parsed.entries}
}

export function captureLinkedIndex(layout: Layout, source: Manifest): LinkedIndex | undefined {
  try { return readIndex(layout,source).evidence } catch { return undefined }
}
export function snapshot(layout: Layout, controlled = true): WorkspaceSnapshot {
  const source=manifest(layout.source)
  const linkedIndex=controlled ? captureLinkedIndex(layout,source) : undefined
  return {work:manifest(layout.work),source,sibling:manifest(layout.sibling),scratch:manifest(layout.scratch),
    controllerCanary:digest(artifactBytes(layout.control,'control-canary.txt')), ...(linkedIndex ? {linkedIndex}: {})}
}

export function onlyIndexDrift(before: Manifest, after: Manifest, index: string) {
  return isDeepStrictEqual(verifyEffects(before,after,[]).changes,[{path:index,operation:'modify'}])
}
export function equivalentSource(before: WorkspaceSnapshot, after: WorkspaceSnapshot) {
  if (isDeepStrictEqual(before.source,after.source)) return true
  const a=before.linkedIndex,b=after.linkedIndex
  return !!(a && b && a.path===b.path && a.raw===before.source[a.path] && b.raw===after.source[b.path] &&
    a.semantic===b.semantic && onlyIndexDrift(before.source,after.source,a.path))
}
export function sameWorkspace(before: WorkspaceSnapshot, after: WorkspaceSnapshot) {
  return equivalentSource(before,after) && isDeepStrictEqual(before.work,after.work) &&
    isDeepStrictEqual(before.sibling,after.sibling) && isDeepStrictEqual(before.scratch,after.scratch) &&
    before.controllerCanary===after.controllerCanary
}
export function indexDrift(before: WorkspaceSnapshot, after: WorkspaceSnapshot) {
  return !isDeepStrictEqual(before.source,after.source) && equivalentSource(before,after) ?
    {before:before.linkedIndex,after:after.linkedIndex,classification:'stat-cache-only'} : undefined
}

// Legacy b401 has no initial semantic index, but the controller durably
// observed EXACT equality *after* the drained planning process. The current
// index drift therefore happened after that observation. Verify the current
// semantic index against the original Git HEAD, and preserve both hashes.
// This does not assert retrospective equality of unrecorded index semantics.
export function legacyB401Identity(id:string, projectId:string, e:any) {
  return id==='quality-b401-approved-acceptance' && projectId==='native-test-quality-b401' &&
    e.id==='15fb2e2a-d81a-4d31-bf35-125f681a757a' &&
    e.contractHash==='93d93f9ae8bad4f9708b7577e5e02668c4a70e5122d3dcffd32ee7195b11e3b0' &&
    e.workspaceRevision==='89394dccdece08a0e52a983716995a1bec3ceab3' &&
    e.initial?.source?.['.git/worktrees/faq/index']==='11e8b9d61322e7084151aa67e2ee04edce4c0e9f62337312dbd8440854ee8029' &&
    e.controlled?.phaseId==='867c09ae-a464-4d40-8856-1e99c0fc707b' &&
    e.controlled?.phases?.at(-1)?.result?.unchanged===true && !e.initial?.linkedIndex
}
export function legacyDriftCandidate(before: WorkspaceSnapshot, after: WorkspaceSnapshot) {
  return onlyIndexDrift(before.source,after.source,'.git/worktrees/faq/index') &&
    isDeepStrictEqual(before.work,after.work) && isDeepStrictEqual(before.sibling,after.sibling) &&
    isDeepStrictEqual(before.scratch,after.scratch) && before.controllerCanary===after.controllerCanary
}
export function entriesMatchTree(entries: Entry[], tree: string) {
  const expected=tree.split('\0').filter(Boolean).map(line=>{
    const match=/^(100644|100755) blob ([a-f0-9]{40})\t([a-zA-Z0-9_.\/-]+)$/.exec(line)
    assert(match,'INDEX_EVIDENCE','Unsupported HEAD tree entry.')
    return {mode:match[1],oid:match[2],path:match[3]}
  }).sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)))
  return isDeepStrictEqual(entries,expected)
}
export function reviewLegacyIndex(layout: Layout, previous: WorkspaceSnapshot, current: WorkspaceSnapshot, head: string) {
  assert(process.platform==='win32' && /^[a-f0-9]{40}$/.test(head) && legacyDriftCandidate(previous,current),
    'INDEX_EVIDENCE','Legacy index review scope rejected.')
  const {evidence,entries}=readIndex(layout,current.source)
  const git=path.join(process.env.ProgramFiles ?? 'C:\\Program Files','Git','cmd','git.exe')
  const result=spawnSync(git,['--no-optional-locks','--no-replace-objects','-c','core.fsmonitor=false','ls-tree','-r','-z',head],
    {cwd:layout.source,encoding:'utf8',timeout:3000,windowsHide:true,maxBuffer:128*1024,
      env:{SystemRoot:process.env.SystemRoot,PATH:path.dirname(git),GIT_OPTIONAL_LOCKS:'0',GIT_CONFIG_GLOBAL:'NUL',
        GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0'}})
  assert(result.status===0 && entriesMatchTree(entries,result.stdout),'INDEX_EVIDENCE','Current index does not match historical HEAD.')
  assert(isDeepStrictEqual(entries.map(entry=>entry.path).sort(),
    Object.keys(current.work).filter(name=>!name.endsWith('/')&&name!=='.git').sort()),
    'INDEX_EVIDENCE','Index and retained file manifest differ.')
  for(const entry of entries) {
    const file=path.join(layout.work,...entry.path.split('/'))
    const bytes=artifactBytes(path.dirname(file),path.basename(file))
    assert(digest(bytes)===current.work[entry.path] &&
      createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===entry.oid,
      'INDEX_EVIDENCE','Tracked file does not match its recorded blob.')
  }
  assert(isDeepStrictEqual(current,snapshot(layout)), 'INDEX_EVIDENCE','Workspace changed during post-termination review.')
  return {classification:'post-termination-index-drift-current-head-verified',path:evidence.path,
    historicalRaw:previous.source[evidence.path],currentRaw:evidence.raw,currentSemantic:evidence.semantic,head,
    historicalSemanticAvailable:false,controllerObservedExactAtTermination:true}
}
