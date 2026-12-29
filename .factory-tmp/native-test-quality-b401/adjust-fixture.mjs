import {readFileSync,writeFileSync} from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {FactoryStore} from '../../src/store.ts'
import {controllerDb} from '../../src/controlled-policy.ts'
const root=path.resolve('.factory-tmp/native-test-quality-b401')
const src=path.join(root,'source')
const file=path.join(src,'factory.project.json')
const config=JSON.parse(readFileSync(file,'utf8'))
for(const c of config.commands)c.cwd='.'
writeFileSync(file,JSON.stringify(config))
const git=(cwd,...args)=>{
  const result=spawnSync(path.join(process.env.ProgramFiles,'Git/cmd/git.exe'),['-c','core.hooksPath=NUL','-c','commit.gpgsign=false','-c','user.name=Fixture','-c','user.email=fixture@example.invalid',...args],
    {cwd,encoding:'utf8',env:{...process.env,GIT_CONFIG_GLOBAL:'NUL',GIT_CONFIG_NOSYSTEM:'1'}})
  if(result.status!==0)throw Error(result.stderr)
  return result.stdout.trim()
}
git(src,'add','factory.project.json')
git(src,'commit','-m','Use logical worktree command scope')
git(path.join(root,'worktrees/faq'),'switch','--detach',git(src,'rev-parse','HEAD'))
const store=new FactoryStore(controllerDb)
try { console.log(store.register(src).validation.status) } finally {store.close()}
