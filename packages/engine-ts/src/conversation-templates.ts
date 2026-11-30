import type { Condition, EntityDef, Model, SessionState } from './types'
import { evalCondition } from './condition-effect-ops.js'
import type { DescriptionState } from './description-tracker.js'
import { expandTemplate, expandTemplateWithTracking, type LexiconUsageState } from './template.js'

/**
 * Conversation template for dynamic story insertion.
 * Matches against session events and produces expanded text.
 */
export interface ConversationTemplate {
  id: string
  trigger: TemplateTrigger
  text: string
  insertContext?: string
  priority?: number
  maxUses?: number
}

export interface TemplateTrigger {
  eventMatch?: EventMatchCondition
  sessionConditions?: Condition[]
}

export interface EventMatchCondition {
  propertyChecks: Array<{
    key: string
    op: '>=' | '<=' | '>' | '<' | '==' | '!='
    value: string | number | boolean
  }>
}

export interface ExpandedTemplate {
  templateId: string
  expandedText: string
  insertContext?: string
}

/** Independent usage tracking (not part of SessionState) */
export type TemplateUsageState = Record<string, number>

export function templateUseCount(state: TemplateUsageState, id: string): number {
  return Object.prototype.hasOwnProperty.call(state, id) ? state[id] : 0
}

/**
 * Check if an event entity matches a single property check.
 */
function checkProperty(
  entity: EntityDef,
  check: EventMatchCondition['propertyChecks'][0]
): boolean {
  const prop = entity.properties?.[check.key]
  const actual = prop?.defaultValue
  if (actual === undefined) return false

  const expected = check.value

  if (typeof actual === 'number' && typeof expected === 'number') {
    switch (check.op) {
      case '>=': return actual >= expected
      case '<=': return actual <= expected
      case '>': return actual > expected
      case '<': return actual < expected
      case '==': return actual === expected
      case '!=': return actual !== expected
    }
  }

  // String/boolean: only == and != supported
  const sa = String(actual)
  const se = String(expected)
  if (check.op === '==') return sa === se
  if (check.op === '!=') return sa !== se
  return false
}

/**
 * Check if any event in the session matches the trigger's event conditions.
 */
function matchesEventTrigger(
  trigger: TemplateTrigger,
  events: Record<string, EntityDef>
): boolean {
  if (!trigger.eventMatch) return true  // no event requirement
  const checks = trigger.eventMatch.propertyChecks
  if (checks.length === 0) return false

  return Object.values(events).some(entity =>
    checks.every(check => checkProperty(entity, check))
  )
}

/**
 * Check if all session conditions in the trigger are satisfied.
 */
function matchesSessionConditions(
  trigger: TemplateTrigger,
  session: SessionState,
  model: Model,
): boolean {
  if (!trigger.sessionConditions || trigger.sessionConditions.length === 0) return true
  return trigger.sessionConditions.every(cond =>
    evalCondition(cond, session.flags, session.resources, session.variables, session.time, session.inventory, session.events ?? {}, model, session)
  )
}

/**
 * Find all conversation templates that match the current session state.
 * Returns expanded texts sorted by priority (descending).
 */
export function findMatchingTemplates(
  templates: ConversationTemplate[],
  session: SessionState,
  model: Model,
  usageState?: TemplateUsageState,
  tracked?: { descriptionState?: DescriptionState; lexiconUsage?: LexiconUsageState; seed?: number },
): ExpandedTemplate[] {
  const events = session.events ?? {}

  const usage = usageState ?? {}
  const results: ExpandedTemplate[] = []

  // Sort by priority (higher first)
  const sorted = [...templates].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))

  for (const template of sorted) {
    // Check maxUses
    if (template.maxUses !== undefined) {
      const used = templateUseCount(usage, template.id)
      if (used >= template.maxUses) continue
    }

    // Check event match (skip if eventMatch required but no events)
    if (template.trigger.eventMatch && Object.keys(events).length === 0) continue
    if (!matchesEventTrigger(template.trigger, events)) continue

    // Check session conditions (flags, resources, variables, etc.)
    if (!matchesSessionConditions(template.trigger, session, model)) continue

    // Expand template text
    let expandedText: string
    if (tracked) {
      const res = expandTemplateWithTracking(
        template.text,
        model,
        session,
        tracked.descriptionState ?? {},
        tracked.seed ?? session.time ?? 0,
        tracked.lexiconUsage ?? {},
      )
      expandedText = res.text
      tracked.descriptionState = res.descriptionState
      tracked.lexiconUsage = res.lexiconUsage
    } else {
      expandedText = expandTemplate(template.text, model, session)
    }

    results.push({
      templateId: template.id,
      expandedText,
      insertContext: template.insertContext,
    })
  }

  return results
}

/**
 * Record template usage. Returns new state (immutable).
 */
export function recordTemplateUsage(
  state: TemplateUsageState,
  templateId: string
): TemplateUsageState {
  return { ...state, [templateId]: templateUseCount(state, templateId) + 1 }
}
