import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {manifest} from '../../src/workspace-effects.ts'
import {digest} from '../../src/execution-adapter.ts'
const db = new DatabaseSync('.factory-state/factory.sqlite', {readOnly:true})
const task = id => JSON.parse(db.prepare('SELECT data FROM tasks WHERE id=?').get(id).data)
const base = path.resolve('.factory-tmp/native-test-quality-b401')
try {
  for (const id of ['delivery-policy-a831','delivery-policy-a832','delivery-policy-a833','quality-b401-offline-fail',
    'quality-b401-budget-exhaustion','quality-b401-approved-acceptance']) {
    const data = task(id)
    const stages = data.runs.map(run => {
      const execution = run.execution
      const gates = execution.result?.gates?.map(gate => {
        const directory = path.dirname(path.join(base,'controller','artifacts',gate.artifact))
        const screenshots = gate.browser?.screenshots.map(shot => ({
          ...shot, path: path.join(directory,shot.file),
          verifiedHash: digest(readFileSync(path.join(directory,shot.file))) === shot.sha256
        }))
        return {gate:gate.gate,status:gate.status,durationMs:gate.durationMs,active:gate.receipt?.activeProcesses,
          browser:gate.browser?.product, screenshots}
      })
      return { id:execution.id, gates }
    })
    console.log(JSON.stringify({id,state:data.state,held:!!data.claim,repairs:data.repairs,stages}))
  }
  const initial = task('quality-b401-approved-acceptance').runs[0].execution.initial
  const check = {work:'worktrees/faq',source:'source',sibling:'sibling',scratch:'scratch'}
  console.log(JSON.stringify(Object.fromEntries(Object.entries(check).map(([key,name]) =>
    [key,isDeepStrictEqual(initial[key],manifest(path.join(base,name)))]))))
} finally { db.close() }
