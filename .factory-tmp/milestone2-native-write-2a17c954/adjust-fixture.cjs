const fs = require('node:fs')
const path = require('node:path')
const cp = require('node:child_process')
const base = __dirname
const source = path.join(base, 'source')
const work = path.join(base, 'worktrees', 'work')
const control = path.join(base, 'controller')
const file = path.join(source, 'factory.project.json')
const contract = JSON.parse(fs.readFileSync(file, 'utf8'))
contract.security.write_roots[0] = path.dirname(work)
fs.writeFileSync(file, JSON.stringify(contract))
function git(cwd, ...args) {
  const result = cp.spawnSync(path.join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe'), [
    '-c','core.hooksPath=NUL','-c','commit.gpgsign=false','-c','user.name=Fixture',
    '-c','user.email=fixture@example.invalid', ...args
  ], {cwd, env: {...process.env, GIT_CONFIG_GLOBAL:'NUL', GIT_CONFIG_NOSYSTEM:'1'}, encoding: 'utf8', timeout: 10000})
  if (result.status !== 0) throw Error(result.error?.message || result.stdout + result.stderr)
  return result.stdout.trim()
}
git(source, 'add', 'factory.project.json')
git(source, 'commit', '-m', 'Allocate disposable worktree parent')
git(work, 'switch', '--detach', git(source, 'rev-parse', 'HEAD'))
fs.renameSync(path.join(control, 'diagnostic-passed.json'), path.join(control, 'initial-diagnostic-passed.json'))
