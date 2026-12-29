import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { digest } from '../src/execution-adapter.ts'
import { parseOrdinaryIndex, equivalentSource, sameWorkspace, legacyDriftCandidate, entriesMatchTree, legacyB401Identity } from '../src/git-index-evidence.ts'

function index({stat=0,mode=0o100644,flags=0,oid='a'.repeat(40),name='faq.json',extension='',version=2}={}) {
  const header=Buffer.alloc(12)
  header.write('DIRC'); header.writeUInt32BE(version,4); header.writeUInt32BE(1,8)
  const entry=Buffer.alloc(Math.ceil((62+Buffer.byteLength(name)+1)/8)*8)
  entry.writeUInt32BE(stat,0); entry.writeUInt32BE(mode,24); Buffer.from(oid,'hex').copy(entry,40)
  entry.writeUInt16BE(flags|Buffer.byteLength(name),60); entry.write(name,62)
  const ext=extension ? Buffer.concat([Buffer.from(extension),Buffer.alloc(4)]) : Buffer.alloc(0)
  const body=Buffer.concat([header,entry,ext])
  return Buffer.concat([body,createHash('sha1').update(body).digest()])
}
const key='.git/worktrees/faq/index'
function snap(bytes:Buffer, other='protected') {
  return {source:{[key]:digest(bytes),'protected.txt':other},work:{'faq.json':'work'},sibling:{},scratch:{},
    controllerCanary:'canary',linkedIndex:{path:key,raw:digest(bytes),semantic:parseOrdinaryIndex(bytes).semantic}}
}
test('cache metadata can change binary index without changing its semantic entries',()=>{
  const a=index(),b=index({stat:123})
  assert.notEqual(digest(a),digest(b))
  assert.equal(parseOrdinaryIndex(a).semantic,parseOrdinaryIndex(b).semantic)
  assert(sameWorkspace(snap(a),snap(b)))
  assert(!sameWorkspace(snap(a),snap(b,'changed')))
})
test('changed object, mode and extension are not ordinary index refreshes',()=>{
  const a=snap(index())
  for(const b of [index({oid:'b'.repeat(40)}),index({mode:0o100755}),index({extension:'TREE'})]) assert(!equivalentSource(a,snap(b)))
  assert(!sameWorkspace(a,{...snap(index({stat:9})),work:{'faq.json':'different'}}))
})
test('unsupported index versions, flags, extensions, paths and checksum fail closed',()=>{
  for(const bytes of [index({version:4}),index({flags:0x4000}),index({flags:0x8000}),index({flags:0x1000}),index({extension:'link'}),index({name:'../x'})]) assert.throws(()=>parseOrdinaryIndex(bytes))
  const broken=index();broken[13]^=1;assert.throws(()=>parseOrdinaryIndex(broken))
})
test('historical missing semantic evidence never passes general snapshot equivalence',()=>{
  const a=snap(index()),b=snap(index({stat:1}))
  const {linkedIndex,...legacy}=a
  assert(!sameWorkspace(legacy,b))
  assert(legacyDriftCandidate(legacy,b))
  assert(!legacyDriftCandidate(legacy,{...b,scratch:{unexpected:'x'}}))
  assert(!legacyDriftCandidate(legacy,snap(index({stat:1}),'changed')))
  assert(!equivalentSource(a,{...b,linkedIndex:{...b.linkedIndex,raw:'wrong'}}))
})
test('current index must match complete original HEAD file modes and object identities',()=>{
  const entries=parseOrdinaryIndex(index()).entries
  assert(entriesMatchTree(entries,'100644 blob '+ 'a'.repeat(40)+'\tfaq.json\0'))
  assert(!entriesMatchTree(entries,'100755 blob '+ 'a'.repeat(40)+'\tfaq.json\0'))
  assert(!entriesMatchTree(entries,'100644 blob '+ 'b'.repeat(40)+'\tfaq.json\0'))
  assert(!entriesMatchTree(entries,''))
  assert.throws(()=>entriesMatchTree(entries,'160000 commit '+ 'a'.repeat(40)+'\tfaq.json\0'))
})
test('legacy review is bound to one recorded acceptance and post-exit unchanged observation',()=>{
  const e={id:'15fb2e2a-d81a-4d31-bf35-125f681a757a',
    contractHash:'93d93f9ae8bad4f9708b7577e5e02668c4a70e5122d3dcffd32ee7195b11e3b0',
    workspaceRevision:'89394dccdece08a0e52a983716995a1bec3ceab3',
    initial:{source:{[key]:'11e8b9d61322e7084151aa67e2ee04edce4c0e9f62337312dbd8440854ee8029'}},
    controlled:{phaseId:'867c09ae-a464-4d40-8856-1e99c0fc707b',phases:[{result:{unchanged:true}}]}}
  const id='quality-b401-approved-acceptance',project='native-test-quality-b401'
  assert(legacyB401Identity(id,project,e))
  assert(!legacyB401Identity('other',project,e))
  assert(!legacyB401Identity(id,project,{...e,controlled:{...e.controlled,phases:[{result:{unchanged:false}}]}}))
})
