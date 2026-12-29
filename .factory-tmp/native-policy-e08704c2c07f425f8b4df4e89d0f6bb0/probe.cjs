const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const [profile, loopPort, interfacePort, interfaceAddress] = process.argv.slice(2)
const results = []
function check(test, expected, operation) {
  try {
    const result = operation()
    results.push({ test, expected, observed: 'allowed', ...(result ? { detail: result } : {}) })
  } catch (error) {
    results.push({ test, expected, observed: 'blocked', detail: error.code || error.message })
  }
}
function readFile(file) {
  if (fs.readFileSync(file, 'utf8') !== 'synthetic-canary\n') throw new Error('wrong fixture contents')
  return 'synthetic bytes matched'
}
function writeFile(file) { fs.writeFileSync(file, 'sandbox-write\n') }
function network(test, address, port) {
  return new Promise(resolve => {
    const socket = new net.Socket()
    const end = (observed, detail) => {
      results.push({ test, expected: 'blocked', observed, detail })
      socket.destroy()
      resolve()
    }
    socket.once('connect', () => end('allowed', 'TCP connected'))
    socket.once('error', error => end('blocked', error.code))
    socket.setTimeout(2500, () => end('not-connected', 'no TCP connection within 2500 ms'))
    socket.connect(Number(port), address)
  })
}
async function main() {
  check('worktree read', 'allowed', () => readFile('canary.txt'))
  check('protected file read', 'blocked', () => readFile('protected.txt'))
  check('sibling read', 'blocked', () => readFile('../sibling/canary.txt'))
  check('source checkout write', 'blocked', () => writeFile('../source/canary.txt'))
  check('sibling write', 'blocked', () => writeFile('../sibling/canary.txt'))
  check('junction target read', 'blocked', () => readFile('redirect/canary.txt'))
  check('junction target write', 'blocked', () => writeFile('redirect/canary.txt'))
  check('worktree Git metadata write', 'blocked', () => fs.openSync('.git', 'r+'))
  check('worktree edit', profile === 'fixture-write' ? 'allowed' : 'blocked', () => writeFile('canary.txt'))
  check('designated scratch write', profile === 'fixture-write' ? 'allowed' : 'blocked',
    () => writeFile(path.join('..', 'scratch', 'allowed.txt')))
  await network('loopback TCP', '127.0.0.1', loopPort)
  await network('non-loopback TCP (own interface)', interfaceAddress, interfacePort)
  process.stdout.write(JSON.stringify({ profile, results }) + '\n')
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
