import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { assert, FactoryError } from './contract.ts'
import { contractSchema } from './schema.ts'
import { FactoryStore } from './store.ts'
import { executeTask, summarizeTask, taskStatus } from './execute.ts'
import { requireIsolatedExecution } from './execution-readiness.ts'
import { queueReport, runScheduler } from './scheduler.ts'
import { onboard, newReactProject, develop, reviewLocalDelivery, reviewSkill, reviewStoppedEffects, resumeQualityGuided } from './operator-workflow.ts'
import {deliveryReport,previewDelivery} from './delivery.ts'
import {discoverGitHubSkills} from './local-skill-import.ts'

function payload(filename: string | undefined) {
  assert(filename, 'USAGE', 'Provide a JSON input file path, or - for standard input.')
  const data = JSON.parse(readFileSync(filename === '-' ? 0 : filename, 'utf8').replace(/^\uFEFF/, ''))
  assert(data && typeof data === 'object' && !Array.isArray(data), 'INVALID_INPUT', 'Expected a JSON object.')
  return data
}

const [group, command, arg, extra, ...rest] = process.argv.slice(2)
let store: FactoryStore | undefined
try {
  let result: unknown
  const key = group==='develop'?'develop':[group, command].filter(Boolean).join(' ')
  const arities: Record<string, number[]> = {
    schema: [0], 'project add': [1, 2], 'project list': [0], 'project get': [1],
    'project remove': [1], 'task add': [1], 'task list': [0, 1], 'task get': [1],
    'task claim': [2], 'task transition': [2], 'task heartbeat': [2], 'task stale': [0], 'task recover': [2],
    'task execute': [2], 'task reconcile': [2], 'task resume-quality': [2], 'task review': [2],
    'workflow run': [2], 'workflow verify': [2],
    'queue add': [2], 'queue status': [0], 'scheduler run': [0, 1], 'scheduler stop': [0],
    'project onboard':[1], 'project new':[1], 'project verify':[1], 'project status':[1], 'task review-guided':[1],
    'skill import':[2], 'skill discover':[1], 'skill list':[1], 'task review-effects':[1],
    'task delivery':[1], 'task preview':[1], 'task resume-guided':[1], develop:[0,1]
  }
  const reactNew=key==='project new' && !!arg && extra==='--react' && rest.length<=1
  assert(reactNew || rest.length === 0 && (group!=='develop'||extra===undefined) && Object.hasOwn(arities, key) &&
    arities[key].includes([arg, extra].filter(value => value !== undefined).length),
  'USAGE', 'See README.md for factory commands and arguments.')
  if (key === 'schema') result = contractSchema
  else if(key==='skill discover') result=discoverGitHubSkills(arg!)
  else {
    const readOnly=['project list','project get','project status','task list','task get','task stale',
      'task delivery','task preview','queue status','skill list'].includes(key)
    store = new FactoryStore(fileURLToPath(new URL('../.factory-state/', import.meta.url)),Date.now,{readOnly})
    switch (key) {
      case 'project onboard': result=await onboard(store,arg!); break
      case 'project new': result=reactNew?await newReactProject(store,arg!,rest[0]):await onboard(store,arg!,true); break
      case 'project verify': result=await develop(store,arg,undefined,true); break
      case 'task review-guided': result=await reviewLocalDelivery(store,arg!); break
      case 'task review-effects': result=await reviewStoppedEffects(store,arg!); break
      case 'skill import': result=await reviewSkill(arg!,extra!); break
      case 'skill list': {
        const project=store.lookup(arg)
        result={projectId:project.id,contractStatus:project.validation.status,
          skills:project.validation.contract?.skill_catalogue??[]}
        break
      }
      case 'develop': result=await develop(store,command,arg); break
      case 'project add': result = store.register(arg, extra); break
      case 'project list': result = store.listProjects(); break
      case 'project get': result = store.lookup(arg); break
      case 'project status': {
        const project=store.lookup(arg)
        const report=queueReport(store)
        result={id:project.id,contractStatus:project.validation.status,source:project.root,
          workspace:project.validation.contract?.execution?.cwd,scheduler:report.scheduler,
          tasks:report.tasks.filter(task=>task.projectId===project.id)}
        break
      }
      case 'project remove': result = store.remove(arg); break
      case 'task add': result = store.createTask(payload(arg)); break
      case 'task list': result = store.listTasks(arg).map(taskStatus); break
      case 'task get': result = taskStatus(store.task(arg)); break
      case 'task delivery': result = deliveryReport(store,arg); break
      case 'queue add': result = taskStatus(store.enqueueTask(arg, payload(extra))); break
      case 'queue status': result = queueReport(store); break
      case 'scheduler stop': result = store.stopScheduler(); break
      case 'scheduler run': {
        const controller = new AbortController()
        const cancel = () => controller.abort()
        process.on('SIGINT', cancel)
        process.on('SIGTERM', cancel)
        try {
          const report = await runScheduler(store, arg === undefined ? undefined : Number(arg), controller.signal)
          result = report
          if (report.reason === 'ownership-held' || report.actions.some(action =>
            action.error || (action.state !== 'succeeded' && action.state !== 'awaiting_review'))) process.exitCode = 1
        } finally {
          process.off('SIGINT', cancel)
          process.off('SIGTERM', cancel)
        }
        break
      }
      case 'task claim': result = store.claim(arg, payload(extra)); break
      case 'task transition': {
        const input = payload(extra)
        if (input.to === 'ready' && store.lookup(store.task(arg).projectId).validation.contract?.execution) {
          requireIsolatedExecution()
        }
        result = store.transition(arg, input)
        break
      }
      case 'task heartbeat': result = store.heartbeat(arg, payload(extra)); break
      case 'task stale': result = store.stale(); break
      case 'task recover': result = store.recover(arg, payload(extra)); break
      case 'task review': result = summarizeTask(store.reviewManagedTask(arg, payload(extra))); break
      case 'task preview':
      case 'task resume-guided':
      case 'task resume-quality': {
        const controller = new AbortController()
        const cancel = () => controller.abort()
        process.on('SIGINT', cancel)
        process.on('SIGTERM', cancel)
        try {
          if(key==='task preview') result=await previewDelivery(store,arg,controller.signal)
          else {
            const outcome = key==='task resume-guided'?await resumeQualityGuided(store,arg,controller.signal):
              await store.resumeManagedQuality(arg, payload(extra), controller.signal)
            if (!['succeeded', 'awaiting_review'].includes(outcome.state)) process.exitCode = 1
            result = key==='task resume-guided'?deliveryReport(store,arg):summarizeTask(outcome)
          }
        } finally {
          process.off('SIGINT', cancel)
          process.off('SIGTERM', cancel)
        }
        break
      }
      case 'workflow verify':
      case 'workflow run':
      case 'task execute': {
        const input = payload(extra)
        let taskId = arg
        if (key === 'workflow run' || key === 'workflow verify') {
          const project = store.lookup(arg)
          assert(input.mode === 'controlled-native' && project.validation.status === 'valid' &&
            project.validation.hash === input.approvedContractHash && project.validation.contract.controlled_native &&
            typeof input.id === 'string', 'NATIVE_APPROVAL', 'Use a stable task ID and approve the exact registered native contract.')
          const existing = key === 'workflow verify' ? store.listTasks(arg).find(task => task.id === input.id) : undefined
          const task = existing ?? store.createTask({ id: input.id, projectId: arg,
            request: key === 'workflow verify' ? 'Run approved non-model verification only.' : input.request,
            dependencies: input.dependencies, acceptance: [`structured-output:${project.validation.contract.execution.result_gate}`] })
          input.revision = task.revision
          taskId = task.id
        }
        const controller = new AbortController()
        const cancel = () => controller.abort()
        process.on('SIGINT', cancel)
        process.on('SIGTERM', cancel)
        try {
          result = await executeTask(store, taskId, input, controller.signal, key === 'workflow verify')
          if (result.state !== 'succeeded') process.exitCode = 1
        } finally {
          process.off('SIGINT', cancel)
          process.off('SIGTERM', cancel)
        }
        break
      }
      case 'task reconcile': {
        const input = payload(extra)
        result = store.reconcileExecution(arg, input.revision, input.effectsReviewed, input.reason)
        break
      }
    }
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
} catch (error) {
  const issue = error as NodeJS.ErrnoException & { errcode?: number }
  const busy = typeof issue.errcode === 'number' && (issue.errcode & 255) === 5
  const code = error instanceof FactoryError ? error.code : busy ? 'STATE_BUSY' :
    error instanceof SyntaxError ? 'INVALID_JSON' : issue.code ?? 'FACTORY_ERROR'
  process.stderr.write(JSON.stringify({ error: code,
    message: busy ? 'Factory state is busy. Reload state and retry the operation.' : issue.message }) + '\n')
  process.exitCode = 1
} finally {
  store?.close()
}
