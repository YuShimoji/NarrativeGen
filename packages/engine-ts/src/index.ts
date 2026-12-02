import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import Ajv from 'ajv'
import type { AnySchema } from 'ajv'

import type {
  Condition,
  FlagState,
  Model,
  ResourceState,
  SessionState,
  VariableState,
} from './types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFlagStateRecord(value: unknown): value is FlagState {
  if (!isRecord(value)) return false
  return Object.values(value).every((entry) => typeof entry === 'boolean')
}

function isResourceStateRecord(value: unknown): value is ResourceState {
  if (!isRecord(value)) return false
  return Object.values(value).every((entry) => typeof entry === 'number' && Number.isFinite(entry))
}

function isVariableStateRecord(value: unknown): value is VariableState {
  if (!isRecord(value)) return false
  return Object.values(value).every(
    (entry) => typeof entry === 'string' || typeof entry === 'number'
  )
}

function isSessionState(value: unknown): value is SessionState {
  if (!isRecord(value)) return false
  const nodeId = value.nodeId
  const time = value.time
  const flags = value.flags
  const resources = value.resources
  const variables = value.variables
  if (typeof nodeId !== 'string') return false
  if (typeof time !== 'number' || Number.isNaN(time)) return false
  if (!isFlagStateRecord(flags)) return false
  if (!isResourceStateRecord(resources)) return false
  if (!isVariableStateRecord(variables)) return false
  const inventory = value.inventory
  if (!Array.isArray(inventory) || !inventory.every((item: unknown) => typeof item === 'string')) return false
  return true
}

interface ValidationOptions {
  allowCircularReferences?: boolean
}

interface ValidationError extends Error {
  code: string
  details?: string
}

function visitCondition(
  condition: Condition,
  visitor: (condition: Condition) => void,
): void {
  visitor(condition)
  if (condition.type === 'and' || condition.type === 'or') {
    for (const child of condition.conditions) visitCondition(child, visitor)
  } else if (condition.type === 'not') {
    visitCondition(condition.condition, visitor)
  }
}

function detectCircularReferencesWithPaths(model: Model): string[] {
  const graph = new Map<string, Set<string>>()

  for (const [nodeId, node] of Object.entries(model.nodes)) {
    if (!graph.has(nodeId)) {
      graph.set(nodeId, new Set())
    }
    for (const choice of node.choices ?? []) {
      if (choice.target) {
        graph.get(nodeId)!.add(choice.target)
      }
      for (const effect of choice.effects ?? []) {
        if (effect.type === 'goto' && effect.target) {
          graph.get(nodeId)!.add(effect.target)
        }
      }
    }
  }

  const cycles: string[] = []
  const visited = new Set<string>()
  const recursionStack = new Set<string>()
  const path: string[] = []

  function dfs(node: string): void {
    if (recursionStack.has(node)) {
      const cycleStart = path.indexOf(node)
      const cycle = [...path.slice(cycleStart), node]
      cycles.push(cycle.join(' → '))
      return
    }

    if (visited.has(node)) {
      return
    }

    visited.add(node)
    recursionStack.add(node)
    path.push(node)

    const neighbors = graph.get(node) ?? new Set()
    for (const neighbor of neighbors) {
      dfs(neighbor)
    }

    path.pop()
    recursionStack.delete(node)
  }

  for (const node of Object.keys(model.nodes)) {
    if (!visited.has(node)) {
      dfs(node)
    }
  }

  return cycles
}

function assertModelIntegrity(model: Model, options: ValidationOptions = {}): void {
  const errors: string[] = []
  const seenNodeIds = new Set<string>()
  const hasOwn = (record: object | undefined, key: string): boolean => (
    Boolean(record) && Object.prototype.hasOwnProperty.call(record, key)
  )

  for (const [nodeKey, node] of Object.entries(model.nodes)) {
    if (seenNodeIds.has(node.id)) {
      errors.push(`DUPLICATE_ID: Duplicate node ID '${node.id}' found in nodes`)
    }
    seenNodeIds.add(node.id)

    if (node.id !== nodeKey) {
      errors.push(`DUPLICATE_ID: node key '${nodeKey}' must match node.id '${node.id}'`)
    }

    const seenChoiceIds = new Set<string>()
    for (const choice of node.choices ?? []) {
      if (seenChoiceIds.has(choice.id)) {
        errors.push(`DUPLICATE_ID: Duplicate choice ID '${choice.id}' in node '${nodeKey}'`)
      }
      seenChoiceIds.add(choice.id)
    }
  }

  if (!model.nodes[model.startNode]) {
    errors.push(`MISSING_REFERENCE: startNode '${model.startNode}' does not exist in nodes`)
  }

  for (const [ruleId, rule] of Object.entries(model.knowledgeRules ?? {})) {
    if (!hasOwn(model.characters, rule.character)) {
      errors.push(
        `MISSING_REFERENCE: knowledge rule '${ruleId}' references non-existent character '${rule.character}'`,
      )
    }
    if (!hasOwn(model.entities, rule.entity)) {
      errors.push(
        `MISSING_REFERENCE: knowledge rule '${ruleId}' references non-existent entity '${rule.entity}'`,
      )
    }
  }

  const validateKnowledgeRuleReference = (condition: Condition, location: string): void => {
    if (condition.type !== 'knowledgeRule') return
    if (!hasOwn(model.knowledgeRules, condition.rule)) {
      errors.push(
        `MISSING_REFERENCE: knowledgeRule condition ${location} references non-existent rule '${condition.rule}'`,
      )
    }
  }

  for (const [nodeKey, node] of Object.entries(model.nodes)) {
    for (const choice of node.choices ?? []) {
      if (!choice.target || choice.target === '') {
        errors.push(
          `MISSING_REFERENCE: choice '${choice.id}' in node '${nodeKey}' is missing target (node: ${nodeKey}, choice: ${choice.id})`,
        )
        continue
      }

      if (!model.nodes[choice.target]) {
        errors.push(
          `MISSING_REFERENCE: choice '${choice.id}' in node '${nodeKey}' targets non-existent node '${choice.target}' (node: ${nodeKey}, choice: ${choice.id})`,
        )
      }

      for (const condition of choice.conditions ?? []) {
        visitCondition(condition, (nested) => {
          validateKnowledgeRuleReference(
            nested,
            `in choice '${choice.id}' of node '${nodeKey}'`,
          )
        })
      }

      for (const effect of choice.effects ?? []) {
        if (effect.type === 'goto') {
          if (!model.nodes[effect.target]) {
            errors.push(
              `MISSING_REFERENCE: goto effect targeting non-existent node '${effect.target}' in choice '${choice.id}' of node '${nodeKey}'`,
            )
          }
        }
      }
    }
  }

  for (const template of model.conversationTemplates ?? []) {
    for (const condition of template.trigger.sessionConditions ?? []) {
      visitCondition(condition, (nested) => {
        validateKnowledgeRuleReference(
          nested,
          `in conversation template '${template.id}'`,
        )
      })
    }
  }

  if (options.allowCircularReferences === false) {
    const cycles = detectCircularReferencesWithPaths(model)
    for (const cycle of cycles) {
      errors.push(`CIRCULAR_REFERENCE: Circular reference detected: ${cycle}`)
    }
  }

  if (errors.length > 0) {
    const message = errors.join('\n')
    const error = new Error(message) as ValidationError
    error.code = errors[0].split(':')[0]
    throw error
  }
}

function loadSchema(): unknown {
  const schemaPath = path.resolve(
    __dirname,
    '../../..',
    'models',
    'schema',
    'playthrough.schema.json',
  )
  const json = fs.readFileSync(schemaPath, 'utf-8')
  return JSON.parse(json)
}

export function loadModel(modelData: unknown, options: ValidationOptions = {}): Model {
  const ajv = new Ajv({ allErrors: true })
  const schema = loadSchema() as AnySchema
  const validate = ajv.compile(schema)
  if (!validate(modelData)) {
    const err = ajv.errorsText(validate.errors ?? [], { separator: '\n' })
    throw new Error(`Model validation failed:\n${err}`)
  }
  const model = modelData as Model
  assertModelIntegrity(model, options)
  return model
}

// Re-export session operations (uses memoization cache internally)
export { startSession, getAvailableChoices, applyChoice, serialize, clearSessionCaches } from './session-ops.js'

export function deserialize(payload: string): SessionState {
  const parsed: unknown = JSON.parse(payload)
  if (!isSessionState(parsed)) {
    throw new Error('Invalid session payload')
  }
  const session = parsed
  // Backward compatibility: ensure events field exists
  if (!session.events) {
    session.events = {}
  }
  return session
}

export type { Choice, Condition, Effect, EntityDef, FlagState, Model, NodeDef, PerceptionPolicy, PropertyDef, ResourceState, SessionState, VariableState } from './types'

// Paraphrase system
export {
  chooseParaphrase,
  paraphraseJa,
  getParaphraseLexicon,
  setParaphraseLexicon,
  createUsageHistory,
  recordUsage,
  buildParaphraseContext,
  type ConditionalVariant,
  type ParaphraseEntry,
  type PropertyAwareLexicon,
  type ParaphraseLexicon,
  type UsageHistory,
  type ParaphraseContext,
} from './paraphrase.js'

// AI provider
export {
  createAIProvider,
  MockAIProvider,
  type AIProvider,
  type AIConfig,
  type StoryContext,
  type StoryContextPacket,
  type StoryPacketChoiceSummary,
  type StructuredContinuationChoiceProposal,
  type StructuredContinuationProposal,
  type ParaphraseOptions,
} from './ai-provider.js'
export {
  createDeterministicSpdtyarnBridgeAdapter,
  DeterministicSpdtyarnBridgeAdapter,
  type DeterministicSpdtyarnBridgeAdapterOptions,
} from './spdtyarn-bridge-adapter.js'
export {
  validateContinuationProposalAdoption,
  type ContinuationProposalValidationOptions,
  type ContinuationProposalValidationResult,
  type ContinuationProposalValidationStatus,
} from './continuation-proposal-validator.js'
export { resolveProperty, getEntityProperties, getInheritanceChain } from './entities.js'

// Inference engine
export { findPathToGoal, findReachableNodes } from './inference/backward-chaining.js'
export { buildDependencyGraph, getAffectedChoices } from './inference/forward-chaining.js'
export { getSupportedConditions, getSupportedEffects } from './inference/capabilities.js'
export { registry, registerBuiltins } from './inference/registry.js'
export type { Goal, PathStep } from './inference/backward-chaining.js'
export type { DependencyGraph, ForwardChainingResult } from './inference/forward-chaining.js'
export type { ConditionEvaluator, EffectApplicator, EvaluationContext, DependencyInfo } from './inference/types.js'
export {
  applyLegacySessionPlaceholders,
  expandTemplate,
  expandTemplateCore,
  expandTemplateWithTracking,
  selectLexiconVariant,
} from './template.js'
export type { ExpandWithTrackingResult, LexiconUsageState } from './template.js'
export { resolveNarrativeDisplayText, resolveNarrativeDisplayTextTracked } from './narrative-display-text.js'
export type {
  ResolveNarrativeDisplayTextOptions,
  ResolveNarrativeDisplayTextTrackedOptions,
  ResolveNarrativeDisplayTextTrackedResult,
} from './narrative-display-text.js'
export { detectAnomaly, detectAllAnomalies } from './anomaly-detector.js'
export type { KnowledgeProfile, AnomalyResult } from './anomaly-detector.js'
export { evaluateKnowledgeRule, findKnowledgeProfile, perceiveEntity } from './character-knowledge.js'
export type {
  CharacterDef,
  KnowledgeEvaluationFact,
  KnowledgeProfileMatch,
  KnowledgeRule,
  KnowledgeRuleMissingReason,
  PerceptionResult,
} from './character-knowledge.js'
export { applyPerceptionPolicies, createPerceptionEvent } from './perception-policy.js'
export type { PerceptionEventRequest } from './perception-policy.js'
export { createEventEntity, hasEvent, createEventFromAnomaly } from './event-entity.js'
export type { CreateEventEffect } from './event-entity.js'
export { markDescribed, isDescribed, getUndescribedKeys, getDescriptionCount, resetDescriptions } from './description-tracker.js'
export type { DescriptionRecord, DescriptionState } from './description-tracker.js'
export { findMatchingTemplates, recordTemplateUsage } from './conversation-templates.js'
export type { ConversationTemplate, TemplateTrigger, EventMatchCondition, ExpandedTemplate, TemplateUsageState } from './conversation-templates.js'
export { createSessionHistory, pushHistory, popHistory, canUndo, historyDepth, clearHistory, diffSessionState } from './session-history.js'
export type { SessionHistory } from './session-history.js'

export { traceText, traceCondition, traceChoices, traceChoiceOrigins, traceTemplates, traceScene, traceStart, traceStep, diffState, checkModel } from './trace.js'
export type { TextSegment, TextTrace, ConditionTrace, ChoiceTrace, TemplateTrace, PerceptionTrace, PerceptionOutcome, StateChange, SceneTrace, StepTrace, RouteEnding, StuckState, ModelCheck } from './trace.js'

// Premise-driven story construction (SP-PREMISE-001 prototype)
export {
  generateStory,
  describeDerivation,
  explainAction,
  endingLabel,
  beatLabel,
  extractExpressionLayer,
  applyExpressionLayerToPremise,
  regenerateWithExpression,
  DEFAULT_PATTERNS,
  ARCHETYPE_PATTERNS,
} from './premise-story.js'
export type {
  StoryPremise,
  PremiseStage,
  PremiseBelief,
  PremiseWording,
  PremiseCommunication,
  PremiseLieRule,
  PatternId,
  StageArchetype,
  EntityExpressionOverlay,
  StoryExpressionLayer,
  StoryAction,
  StoryActionKind,
  StoryStep,
  StoryEnding,
  StoryDerivation,
  PerceptionFact,
  EndingShare,
  WeightFactor,
  GenerateStoryOptions,
  GeneratedStory,
  SceneDerivation,
  ActionExplanation,
  StoryBeat,
  StoryIntent,
} from './premise-story.js'

export { buildScreenFrame, playScreenFrames, screenChoiceText, resolveScreenChoiceText, screenLayout, screenParagraphs, splitSpeaker, SCREEN_FRAME_FORMAT, SCREEN_FRAME_VERSION } from './screen-frame.js'
export type { ScreenFrame, ScreenFrameOptions, ScreenLayout, ScreenSpan, ScreenChoice, ScreenChoiceGroup, ScreenNote, ScreenHeader, ChoiceRole } from './screen-frame.js'
export { WRITINGPAGE_CONTRACT_VERSION, WritingPageContractError, parseContractVersion, validateWritingPageInput, modelFromWritingPage, modelToWritingPage, mergeWritingPageContractIntoModel } from './writingpage-contract.js'
export type { WritingPageChoice, WritingPageNode, WritingPageInput, WritingPageOutput, WritingPageWikiKind, WritingPageWikiEntry, WritingPageChapterMeta, WritingPageChapterGroup, WritingPageMergeResult } from './writingpage-contract.js'
