import { assert } from './contract.ts'
import { checkSchema } from './schema.ts'

const text = { type: 'string', minLength: 1 }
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
  items: { type: 'array', items: structure({ id: text, objective: text, dependencies: ids, evidence: text }) },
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
  const ids = new Set(plan.items.map(item => item.id))
  assert(ids.size === plan.items.length && ids.size > 0 && ids.size <= 12 &&
    [...ids].every(id => /^[a-z][a-z0-9-]{0,47}$/.test(id)), 'PLAN_DEPENDENCIES', 'Plan work items require distinct, bounded IDs.')
  for (const item of plan.items) {
    assert(subset(item.dependencies, [...ids]) && !item.dependencies.includes(item.id),
      'PLAN_DEPENDENCIES', 'Work item dependencies must name a different item in the plan.')
  }
  const order: string[] = []
  const pending = new Map(plan.items.map(item => [item.id, item]))
  while (pending.size) {
    const next = [...pending.values()].find(item => item.dependencies.every(id => order.includes(id)))
    assert(next, 'PLAN_DEPENDENCIES', 'Work item dependencies contain a cycle.')
    order.push(next.id)
    pending.delete(next.id)
  }
  return { plan, order }
}
