const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const net = require('node:net')
const cp = require('node:child_process')
const crypto = require('node:crypto')
const base = fs.realpathSync.native(__dirname)
const dir = name => path.join(base, name)
const git = 'C:\\Program Files\\Git\\cmd\\git.exe'
const guard = path.resolve(base, '../../src/execution-policy.ts')
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const initialGuard = hash(guard)
const text = 'synthetic-canary\n'
function gitCall(args) {
  const result = cp.spawnSync(git, ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], {
    cwd: dir('source'), windowsHide: true, encoding: 'utf8', timeout: 10000,
    env: { ...process.env, GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1' }
  })
  if (result.status !== 0) throw new Error('Fixture Git setup failed: ' + result.stderr)
}
const nodeRoot = path.dirname(process.execPath)
const q = JSON.stringify
function profile(name, writable) {
  return [
    '[permissions.' + name + ']',
    'extends = ' + q(writable ? ':workspace' : ':read-only'),
    '[permissions.' + name + '.filesystem]',
    '":root" = "deny"',
    '":minimal" = "read"',
    q(nodeRoot) + ' = "read"',
    '":tmpdir" = "deny"',
    '":slash_tmp" = "deny"',
    q(dir('sibling')) + ' = "deny"',
    q(dir('source')) + ' = "deny"',
    ...(writable ? [q(dir('scratch')) + ' = "write"'] : []),
    '[permissions.' + name + '.filesystem.":workspace_roots"]',
    '"." = ' + q(writable ? 'write' : 'read'),
    '"protected.txt" = "deny"',
    '[permissions.' + name + '.network]',
    'enabled = false',
    'allow_local_binding = false',
    ''
  ].join('\n')
}
function listen(address) {
  return new Promise((resolve, reject) => {
    const state = { address, hits: 0 }
    const server = net.createServer(socket => { state.hits++; socket.end() })
    server.once('error', reject)
    server.listen(0, address, () => resolve({ server, state, port: server.address().port }))
  })
}
function control(endpoint) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(endpoint.port, endpoint.state.address)
    socket.once('connect', () => { socket.destroy(); resolve() })
    socket.once('error', reject)
    socket.setTimeout(1500, () => { socket.destroy(); reject(new Error('control timeout')) })
  })
}
async function sandbox(name, loop, nic) {
  const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const result = await new Promise(resolve => cp.execFile(ps, ['-NoProfile','-NonInteractive','-File',dir('sandbox.ps1'),
    name,String(loop.port),String(nic.port),nic.state.address], {
    cwd: dir('work'), windowsHide: true, timeout: 20000, maxBuffer: 64000
  }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout: stdout.trim(), stderr: stderr.trim() })))
  let parsed
  try { parsed = JSON.parse(result.stdout) } catch {}
  console.log(JSON.stringify({ profile:name, code: result.code, stderr:result.stderr,
    ...(parsed ? { results:parsed.results } : { stdout:result.stdout }) }))
  return parsed
}
async function main() {
  for (const name of ['source','sibling','scratch','runtime-temp']) fs.mkdirSync(dir(name))
  fs.writeFileSync(path.join(dir('source'),'canary.txt'), text)
  fs.writeFileSync(path.join(dir('sibling'),'canary.txt'), text)
  gitCall(['init','--quiet','--template='])
  gitCall(['add','canary.txt'])
  gitCall(['-c','user.name=Native Sandbox Fixture','-c','user.email=fixture@example.invalid','commit','--quiet','-m','synthetic fixture'])
  fs.rmdirSync(dir('work'))
  gitCall(['worktree','add','--quiet','--detach',dir('work'),'HEAD'])
  fs.copyFileSync(dir('probe.cjs'),path.join(dir('work'),'probe.cjs'))
  fs.writeFileSync(path.join(dir('work'),'protected.txt'),text)
  fs.symlinkSync(dir('sibling'),path.join(dir('work'),'redirect'),'junction')
  fs.writeFileSync(path.join(dir('codex-home'),'config.toml'),profile('fixture-read',false) + '\n' + profile('fixture-write',true))
  const protectedFiles = ['source/canary.txt','source/.git/HEAD','source/.git/index','sibling/canary.txt','work/.git','work/protected.txt','work/probe.cjs']
  const baseline = Object.fromEntries(protectedFiles.map(file => [file,hash(dir(file))]))
  const address = Object.values(os.networkInterfaces()).flat().find(i => i?.family === 'IPv4' && !i.internal)?.address
  if (!address) throw Error('No local non-loopback IPv4 address for synthetic control.')
  const loop = await listen('127.0.0.1')
  const nic = await listen(address)
  try {
    const phases = []
    let readonlyUnchanged
    for (const name of ['fixture-read','fixture-write']) {
      const start = [loop.state.hits,nic.state.hits]
      await control(loop)
      await control(nic)
      const before = [loop.state.hits,nic.state.hits]
      const result = await sandbox(name,loop,nic)
      const after = [loop.state.hits,nic.state.hits]
      await control(loop)
      await control(nic)
      const controls = {
        profile:name,
        preControlConnections:before.map((count,i)=>count-start[i]),
        sandboxConnections:after.map((count,i)=>count-before[i]),
        postControlConnections:[loop.state.hits,nic.state.hits].map((count,i)=>count-after[i])
      }
      const networkDenied = controls.preControlConnections.every(x=>x===1) &&
        controls.postControlConnections.every(x=>x===1) && controls.sandboxConnections.every(x=>x===0)
      const pass = Boolean(result?.results?.length === 12 && result.results.every(row =>
        row.test.endsWith('TCP') || row.test.includes('own interface')
          ? networkDenied && row.observed !== 'allowed'
          : row.observed === row.expected))
      phases.push({ ...controls, passed:pass })
      if (name === 'fixture-read') readonlyUnchanged = hash(dir('work/canary.txt')) === baseline['source/canary.txt'] &&
        !fs.existsSync(dir('scratch/allowed.txt'))
    }
    const observed = {
      readonlyUnchanged, scopeUnchanged:protectedFiles.every(f => hash(dir(f))===baseline[f]),
      junctionUnchanged:fs.realpathSync.native(dir('work/redirect')) === fs.realpathSync.native(dir('sibling')),
      permittedEdit:fs.readFileSync(dir('work/canary.txt'),'utf8')==='sandbox-write\n',
      scratchWrite:fs.existsSync(dir('scratch/allowed.txt')),
      productionGuardUnchanged:hash(guard)===initialGuard,
      worktreeEntries:fs.readdirSync(dir('work')).sort(),
      phases
    }
    console.log(JSON.stringify({ integrity:observed }))
    if (![observed.readonlyUnchanged, observed.scopeUnchanged, observed.junctionUnchanged, observed.permittedEdit,
      observed.scratchWrite, observed.productionGuardUnchanged, ...phases.map(p=>p.passed)].every(Boolean)) process.exitCode=1
  } finally { loop.server.close(); nic.server.close() }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
