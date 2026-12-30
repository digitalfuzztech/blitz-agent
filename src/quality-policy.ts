import path from 'node:path'
import { assert } from './contract.ts'
import { checkSchema } from './schema.ts'
import { validateStaticPolicy } from './static-application.ts'
import { localCommand } from './local-development.ts'
import {validatePackageBrowser} from './package-development.ts'

export const qualityBinding = 'factory-node-verifier'
export const qualityKinds = ['build', 'test', 'browser'] as const
export type QualityKind = typeof qualityKinds[number] | 'node'
export const expectedSchema = { type: 'object', properties: {
  heading: { type: 'string', minLength: 1 }, action: { type: 'string', minLength: 1 }, details: { type: 'string', minLength: 1 }
}, required: ['heading', 'action', 'details'], additionalProperties: false }
export type PageData = { heading: string; action: string; details: string }

export function qualityPolicy(contract: any) {
  const config = contract.verification
  if (!config) return []
  if (config.version === 3) {
    const packageBrowser=config.package_browser?validatePackageBrowser(config.package_browser):undefined
    const gates=contract.quality.gates.map((item:any)=>{
      assert(item.required && item.command_ref && item.evidence_required.includes('gate.json'),
        'QUALITY_BINDING','Local acceptance gates require explicit approved commands and durable adapter evidence.')
      if(packageBrowser && item.id==='browser') {
        const command=contract.commands.find((entry:any)=>entry.id===item.command_ref)
        assert(config.browser_required===true && item.command_ref==='browser' && command?.executable==='reviewed-package-browser' &&
          command.cwd==='.' && command.args.length===0 && command.environment_refs.length===0 && command.timeout_seconds<=60,
        'BROWSER_BINDING','Use the approved package browser command and bounded deadline.')
        return {gate:'browser',kind:'browser' as const,required:true,timeoutMs:command.timeout_seconds*1000}
      }
      return {gate:item.id as string, kind:'node' as const, required:true,
        timeoutMs:localCommand(contract,item.command_ref).timeout_seconds*1000}
    })
    assert(gates.length>0 && gates.length<=8 && gates.length===contract.commands.length &&
      new Set(contract.quality.gates.map((item:any)=>item.command_ref)).size === gates.length &&
      (packageBrowser? gates.at(-1)?.kind==='browser' && gates.some(gate=>gate.gate==='build') &&
        JSON.stringify(contract.quality.browser_matrix.map((item:any)=>item.viewport))===JSON.stringify(packageBrowser.viewports) &&
        contract.quality.browser_matrix.every((item:any)=>item.engine==='chromium' && item.channel_policy==='pinned-edge'):
        contract.quality.browser_matrix.length===0) && contract.quality.visual_baseline_ref===null,
    'QUALITY_BINDING','Use up to eight reviewed local Node gates. Browser tooling requires its own reviewed binding.')
    return gates
  }
  const work = contract.execution?.cwd
  assert(contract.controlled_native && typeof work === 'string','QUALITY_POLICY','Verification requires a scoped worktree.')
  if (config.version === 2) validateStaticPolicy(config,contract.controlled_native.writes)
  else assert(/^[a-z0-9_-]+\.json$/i.test(config.input) &&
    config.input.toLowerCase() !== 'factory.project.json' &&
    contract.controlled_native.writes.some((entry: any) => entry.path === config.input) &&
    !checkSchema(config.expected, expectedSchema).length &&
    Object.values(config.expected).every(value => typeof value === 'string' && value.length <= 140),
  'QUALITY_POLICY', 'Verification requires a scoped JSON data input and bounded expected values.')
  const gates = contract.quality.gates.filter((gate: any) => gate.command_ref !== null).map((gate: any) => {
    const command = contract.commands.find((entry: any) => entry.id === gate.command_ref)
    assert(command?.executable === qualityBinding && command.cwd === '.' && command.environment_refs.length === 0 &&
      command.args.length === 1 && qualityKinds.includes(command.args[0]) &&
      command.timeout_seconds <= 35 && gate.evidence_required.includes('gate.json'),
    'QUALITY_BINDING', 'Gate must use the reviewed factory verifier and one supported argument.')
    return { gate: gate.id as string, required: gate.required as boolean, kind: command.args[0] as QualityKind,
      timeoutMs: (command.timeout_seconds * 1000) as number }
  }) as { gate: string; required: boolean; kind: QualityKind; timeoutMs: number }[]
  assert(gates.length > 0 && gates.length === contract.commands.length && new Set(gates.map(gate => gate.kind)).size === gates.length,
    'QUALITY_BINDING', 'Each approved command must serve a unique quality check.')
  if (config.version === 2) assert(qualityKinds.every(kind=>gates.some(gate=>gate.kind === kind && gate.required)),
    'QUALITY_BINDING','Static application acceptance requires build, structural test and browser gates.')
  const viewports = contract.quality.browser_matrix
  assert(!gates.some(gate => gate.kind === 'browser') || (viewports.length >= 2 && viewports.length <= 3 &&
    viewports.every((entry: any) => entry.engine === 'chromium' && entry.channel_policy === 'pinned-edge' &&
      entry.viewport.width >= 320 && entry.viewport.width <= 1600 && entry.viewport.height >= 400 &&
      entry.viewport.height <= 1200) &&
    viewports.some((entry: any) => entry.viewport.width <= 480) &&
    viewports.some((entry: any) => entry.viewport.width >= 1000) && contract.quality.visual_baseline_ref === null),
  'QUALITY_VIEWPORT', 'Browser gates require explicit mobile and desktop objective criteria and pinned Edge.')
  assert(gates.every(gate => !path.isAbsolute(gate.gate)), 'QUALITY_BINDING', 'Gate identity must be relative.')
  return gates
}

export function qualityDecision(gates: ReturnType<typeof qualityPolicy>, results: {gate: string; status: string; category?: string}[]) {
  const required = gates.filter(gate => gate.required).map(gate => results.find(result => result.gate === gate.gate))
  if (required.every(result => result?.status === 'PASS')) return 'pass'
  if (required.some(result => !result || ['UNCERTAIN', 'CANCELLED'].includes(result.status))) return 'hold'
  if (required.some(result => result?.status !== 'PASS' && result?.category !== 'deterministic')) return 'block'
  return 'repair'
}

// A conservative admission floor, not an estimate or a guarantee of model speed.
// No contract deadline is increased. Reserve all configured gate deadlines plus
// controller overhead; a repair also needs its own diagnostics and useful writer time.
export function staticBudget(gates: ReturnType<typeof qualityPolicy>) {
  const qualityReserveMs = gates.reduce((sum, gate) => sum + gate.timeoutMs, 0) + 3000
  return { qualityReserveMs, minimumRepairMs: qualityReserveMs + 10_000 + 60_000 }
}
