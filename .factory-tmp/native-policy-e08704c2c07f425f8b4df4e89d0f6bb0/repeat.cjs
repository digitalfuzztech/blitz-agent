const fs = require('node:fs')
const path = require('node:path')
const spawn = require('node:child_process').spawnSync
const root = fs.realpathSync.native(path.dirname(__dirname))
const fixture = fs.mkdtempSync(path.join(root, 'native-policy-'))
fs.mkdirSync(path.join(fixture, 'work'))
fs.mkdirSync(path.join(fixture, 'codex-home'))
for (const file of ['run.cjs','probe.cjs','sandbox.ps1']) {
  fs.copyFileSync(path.join(__dirname, file), path.join(fixture, file))
}
console.log('FIXTURE=' + fixture)
const result = spawn(process.execPath, [path.join(fixture, 'run.cjs')], {
  stdio:'inherit', timeout:45000, windowsHide:true
})
process.exitCode = result.status ?? 1
