import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { run } from '../src/stockroom.js'

const rows = [{ name: 'Bolt', units: 4 }, { name: 'Nut', units: 0 }, { name: 'Washer', units: 3 }]
test('list preserves its existing in-stock rows', () => assert.deepEqual(run('list', rows), [rows[0], rows[2]]))
test('summary reports stocked products and inventory units', () => {
  assert.deepEqual(run('summary', rows), { productsInStock: 2, totalUnits: 7 })
  assert.deepEqual(run('summary', []), { productsInStock: 0, totalUnits: 0 })
})
test('the CLI emits summary JSON to stdout', () => {
  const script = fileURLToPath(new URL('../src/stockroom.js', import.meta.url))
  const result = spawnSync(process.execPath, [script, 'summary'], { input: JSON.stringify(rows), encoding: 'utf8', timeout: 3000 })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), { productsInStock: 2, totalUnits: 7 })
})
