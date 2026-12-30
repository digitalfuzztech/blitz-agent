import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,mkdtempSync,realpathSync,unlinkSync,rmdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {directoryEffects,localCommand} from '../src/local-development.ts'
import {inspectLocalProject,runLocalGit} from '../src/local-onboarding.ts'
import {parseWriterFinal} from '../src/execution-adapter.ts'
import {inspectGitHubSkill,importGitHubSkill} from '../src/local-skill-import.ts'

test('local directory effects allow application adds, edits and deletions while protecting metadata',()=>{
  const result=directoryEffects({'src/':'dir','src/old.js':'gone','src/main.js':'before','test/test.js':'wanted'},
    {'src/':'dir','src/main.js':'after','src/new.js':'new','src/.env':'secret','src/package.json':'bad','test/test.js':'changed'},['src'])
  assert.deepEqual(result.violations.map(item=>item.path),['src/.env','src/package.json','test/test.js'])
  assert.deepEqual(result.changes.filter(item=>!result.violations.includes(item)),
    [{path:'src/main.js',operation:'modify'},{path:'src/new.js',operation:'add'},{path:'src/old.js',operation:'delete'}])
  assert.equal(directoryEffects({'src/':'dir'},{},['src']).violations.length,1)
})

test('local gates allow exact reviewed bindings and forbid shells, inline eval and unreviewed entries',()=>{
  const config={verification:{reviewed_files:[{path:'test/main.test.js'},{path:'scripts/build.mjs'}]},
    commands:[{id:'q',executable:'reviewed-node',cwd:'.',timeout_seconds:30,environment_refs:[],args:['--test','--test-reporter=tap','test/main.test.js']}]}
  assert.deepEqual(localCommand(config,'q').args,['--test','--test-reporter=tap','test/main.test.js'])
  for(const args of [['-e','process.exit(0)'],['--test','--test-reporter=tap','src/fake.test.js'],['--check','../private.js'],['scripts/unknown.js']]) {
    config.commands[0].args=args
    assert.throws(()=>localCommand(config,'q'),{code:'QUALITY_BINDING'})
  }
})

test('onboarding detects ordinary Node tooling without executing package scripts or including private files',()=>{
  const root=mkdtempSync(path.join(realpathSync.native(tmpdir()),'blitz-inspect-'))
  const written:string[]=[]
  try {
    for (const name of ['src','test']) mkdirSync(path.join(root,name))
    for (const [name,data] of Object.entries({'src/main.js':'export const value=1','test/value.test.js':'',
      'README.md':'Review instructions','.env':'private','package.json':'{"scripts":{"build":"node -e nope"}}'})) {
      const file=path.join(root,name)
      writeFileSync(file,data,{flag:'wx'})
      written.push(file)
    }
    const project=inspectLocalProject(root)
    assert(project.stack.includes('Node.js'))
    assert.deepEqual(project.writeDirectories,['src'])
    assert.deepEqual(project.commands.map(item=>item.args),[['--check','src/main.js'],['--test','--test-reporter=tap','test/value.test.js']])
    assert(project.skipped.includes('.env'))
    assert(project.blockers.some(item=>item.includes('Build requires')))
  } finally {
    for(const file of written) unlinkSync(file)
    rmdirSync(path.join(root,'src'));rmdirSync(path.join(root,'test'));rmdirSync(root)
  }
})

test('local final envelopes tolerate Markdown formatting without ignoring invalid or extra content',()=>{
  const surrounded='\n'+'```json\n{"status":"ok"}\n```\n'
  assert.deepEqual(parseWriterFinal(surrounded,true),{status:'ok'})
  assert.throws(()=>parseWriterFinal(surrounded))
  assert.throws(()=>parseWriterFinal(surrounded+'different result',true))
})

test('GitHub skill import pins the Markdown and excludes bundled execution files',()=>{
  const temp=realpathSync.native(tmpdir())
  const root=mkdtempSync(path.join(temp,'blitz-skill-'))
  const checkout=path.join(root,'checkout'), project=path.join(root,'project')
  mkdirSync(checkout)
  mkdirSync(project)
  try {
    writeFileSync(path.join(checkout,'SKILL.md'),'# Stockroom review\n')
    writeFileSync(path.join(checkout,'runner.js'),'throw Error("must not be copied")')
    runLocalGit(checkout,['init'])
    runLocalGit(checkout,['config','--local','remote.origin.url','https://github.com/example/skills.git'])
    runLocalGit(checkout,['add','--all'])
    runLocalGit(checkout,['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','Fixture'])
    const reviewed=inspectGitHubSkill(checkout,'SKILL.md')
    const installed=importGitHubSkill(checkout,'SKILL.md',project,'stock-review',reviewed.sha256)
    assert.equal(readFileSync(path.join(installed.path,'SKILL.md'),'utf8'),'# Stockroom review\n')
    assert.equal(JSON.parse(readFileSync(path.join(installed.path,'provenance.json'),'utf8')).commit,reviewed.revision)
    assert.throws(()=>readFileSync(path.join(installed.path,'runner.js')),{code:'ENOENT'})
    writeFileSync(path.join(checkout,'SKILL.md'),'Changed after review')
    assert.throws(()=>inspectGitHubSkill(checkout,'SKILL.md'),{code:'SKILL_APPROVAL'})
  } finally {
    assert(path.dirname(root)===temp && /^blitz-skill-[a-z0-9]{6}$/i.test(path.basename(root)) && realpathSync.native(root)===root)
    rmSync(root,{recursive:true,maxRetries:3})
  }
})
