import { assert } from './contract.ts'
import { checkSchema } from './schema.ts'

const text = { type: 'string', minLength: 1 }
const wireItemId = /^[A-Za-z][A-Za-z0-9-]{0,47}$/
const canonicalItemId = /^[a-z][a-z0-9-]{0,47}$/
const maxItems = 12
export const workItemInstruction = `Use 1–${maxItems} work-item IDs matching ${canonicalItemId.source}, such as item-1. IDs must be unique regardless of case. Dependencies must identify work items and be acyclic.`
const wireIdSchema = {type:'string',pattern:wireItemId.source}
const ids = { type: 'array', items: text }
const structure = (properties: Record<string, any>) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const specialist = structure({
  role: text, reason: text, objective: text, inputs: ids, deliverable: text,
  permissions: { type: 'string', enum: ['read-only'] }, completion: text, evidence: text
})
export const developmentPlanSchema = structure({
  version: { type: 'integer', enum: [1] }, objective: text, context: ids, deliverables: ids, constraints: ids,
  risk: { type: 'string', enum: ['low', 'medium', 'high'] }, expertise: ids, skills: ids, tools: ids,
  acceptance: ids, gates: ids, escalation: text,
  items: { type: 'array', minItems:1, maxItems, items: structure({
    id: wireIdSchema, objective: text, dependencies: {type:'array',items:wireIdSchema}, evidence: text
  }) },
  specialists: { type: 'array', items: specialist },
  max_repairs: { type: 'integer', minimum: 0, maximum: 1 }
})

export type PlanLimits = {
  skills: readonly string[]; tools: readonly string[]; gates: readonly string[]
  repairs: number; specialist: 'disabled' | 'optional' | 'required'
}
type Item = { id: string; objective: string; dependencies: string[]; evidence: string }
type DevelopmentPlan = {
  version: number; objective: string; context: string[]; deliverables: string[]; constraints: string[];
  risk: string; expertise: string[]; skills: string[]; tools: string[]; acceptance: string[]; gates: string[];
  escalation: string; items: Item[]; max_repairs: number;
  specialists: { role: string; reason: string; objective: string; inputs: string[]; deliverable: string;
    permissions: 'read-only'; completion: string; evidence: string }[]
}

export function validateDevelopmentPlan(value: unknown, limits: PlanLimits, completedSpecialists: number) {
  const errors = checkSchema(value, developmentPlanSchema)
  assert(!errors.length && JSON.stringify(value).length <= 16_384, 'DEVELOPMENT_PLAN', 'Structured plan has invalid fields or size.')
  const plan = value as DevelopmentPlan
  const subset = (actual: string[], allowed: readonly string[]) =>
    new Set(actual).size === actual.length && actual.every(id => allowed.includes(id))
  assert(subset(plan.skills, limits.skills) && subset(plan.tools, limits.tools) && subset(plan.gates, limits.gates) &&
    plan.gates.length === limits.gates.length && plan.max_repairs <= limits.repairs &&
    plan.deliverables.length > 0 && plan.acceptance.length > 0,
  'PLAN_AUTHORITY', 'Plan must preserve all required gates and use only authorized references and budgets.')
  assert(plan.risk !== 'high', 'PLAN_RISK', 'High-risk work requires a separate reviewed workflow.')
  assert(completedSpecialists === plan.specialists.length &&
    completedSpecialists <= (limits.specialist === 'disabled' ? 0 : 1) &&
    (limits.specialist !== 'required' || completedSpecialists === 1),
  'PLAN_DELEGATION', 'Specialist decisions must match completed native evidence and policy.')
  return normalizeDevelopmentPlan(plan)
}

export function normalizeDevelopmentPlan(original: DevelopmentPlan) {
  const patternSafe = original.items.length > 0 && original.items.length <= maxItems &&
    original.items.every(item => wireItemId.test(item.id) && item.dependencies.every(id=>wireItemId.test(id)))
  assert(patternSafe,'PLAN_DEPENDENCIES','Work-item IDs must be 1–48 ASCII characters starting with a letter.')
  const items = original.items.map(item => ({...item,id:item.id.toLowerCase(),
    dependencies:item.dependencies.map(id=>id.toLowerCase())}))
  const ids = new Set(items.map(item=>item.id))
  assert(ids.size === items.length,'PLAN_DEPENDENCIES','Work-item IDs collide after case normalization.')
  for (const item of items) {
    assert(new Set(item.dependencies).size === item.dependencies.length &&
      item.dependencies.every(id=>ids.has(id)) && !item.dependencies.includes(item.id),
      'PLAN_DEPENDENCIES', 'Work item dependencies must name a different item in the plan.')
  }
  const order: string[] = []
  const pending = new Map(items.map(item => [item.id, item]))
  while (pending.size) {
    const next = [...pending.values()].find(item => item.dependencies.every(id => order.includes(id)))
    assert(next, 'PLAN_DEPENDENCIES', 'Work item dependencies contain a cycle.')
    order.push(next.id)
    pending.delete(next.id)
  }
  return { plan:{...original,items}, order, normalization:'ascii-lowercase-v1' as const }
}
