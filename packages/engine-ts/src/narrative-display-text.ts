import type { Model, SessionState } from './types.js'
import {
  applyLegacySessionPlaceholders,
  expandTemplateCore,
  expandTemplateWithTracking,
  type LexiconUsageState,
} from './template.js'
import { findMatchingTemplates, type TemplateUsageState } from './conversation-templates.js'
import type { DescriptionState } from './description-tracker.js'

export { applyLegacySessionPlaceholders } from './template.js'

export interface ResolveNarrativeDisplayTextOptions {
  /**
   * false のとき ConversationTemplate の末尾連結を行わない（GUI プレビュー等）。
   * 既定は true（プレイ本線と同一）。
   */
  appendConversationTemplates?: boolean
  /** Display counts on this route before entering the scene. */
  templateUsage?: TemplateUsageState
  /** Lexicon usage counts on this route before entering the scene. */
  lexiconUsage?: LexiconUsageState
}

export interface ResolveNarrativeDisplayTextTrackedOptions extends ResolveNarrativeDisplayTextOptions {
  /** SP-TGEN 段階2: 描写追跡の入力状態（省略時は空） */
  descriptionState?: DescriptionState
  /** `[entity~]` 選択の決定論シード（既定 0） */
  descriptionSeed?: number
}

export interface ResolveNarrativeDisplayTextTrackedResult {
  text: string
  descriptionState: DescriptionState
  lexiconUsage: LexiconUsageState
}

/**
 * プレイヤー向けにノード本文を決定論的に合成する（SP-TGEN-001 段階0〜3、追跡なし）。
 *
 * 順序: 段階0（レガシー置換）→ `expandTemplateCore`（entities/events がある場合のみ）→ 会話テンプレート末尾連結（任意）。
 * `[entity~]` 描写追跡が必要な場合は `resolveNarrativeDisplayTextTracked` を使う。
 */
export function resolveNarrativeDisplayText(
  rawText: string,
  model: Model,
  session: SessionState,
  options?: ResolveNarrativeDisplayTextOptions
): string {
  if (typeof rawText !== 'string' || !session) return rawText

  let resolved = applyLegacySessionPlaceholders(rawText, session)

  if (model?.entities || session?.events || model?.paraphraseLexicon) {
    resolved = expandTemplateCore(resolved, model, session, options?.lexiconUsage ? { ...options.lexiconUsage } : undefined, session.time)
  }

  return appendMatchingText(resolved, model, session, options)
}

function appendMatchingText(
  text: string,
  model: Model,
  session: SessionState,
  options?: ResolveNarrativeDisplayTextOptions,
  tracked?: { descriptionState?: DescriptionState; lexiconUsage?: LexiconUsageState; seed?: number },
): string {
  if (options?.appendConversationTemplates === false || !model?.conversationTemplates?.length) return text
  const matches = findMatchingTemplates(model.conversationTemplates, session, model, options?.templateUsage, tracked)
  return [text, ...matches.map(m => m.expandedText)].filter(Boolean).join(' ')
}

/**
 * 段階0〜3に加え SP-TEXT の `[entity~]` 描写追跡（段階2）と `{@slot}` 言い換え辞書を含む合成。
 * 段階0→`[entity~]`→段階1+ は `expandTemplateWithTracking` 内で一括する。
 */
export function resolveNarrativeDisplayTextTracked(
  rawText: string,
  model: Model,
  session: SessionState,
  options?: ResolveNarrativeDisplayTextTrackedOptions
): ResolveNarrativeDisplayTextTrackedResult {
  const descIn = options?.descriptionState ?? {}
  const lexIn: LexiconUsageState = { ...(options?.lexiconUsage ?? {}) }
  if (typeof rawText !== 'string' || !session) {
    return { text: rawText, descriptionState: descIn, lexiconUsage: lexIn }
  }

  const seed = options?.descriptionSeed ?? 0

  let resolved: string
  let descriptionState: DescriptionState
  let lexiconUsage: LexiconUsageState

  if (model?.entities || session?.events || model?.paraphraseLexicon) {
    const tracked = expandTemplateWithTracking(rawText, model, session, descIn, seed, lexIn)
    resolved = tracked.text
    descriptionState = tracked.descriptionState
    lexiconUsage = tracked.lexiconUsage
  } else {
    resolved = applyLegacySessionPlaceholders(rawText, session)
    descriptionState = descIn
    lexiconUsage = lexIn
  }

  const trackedState = { descriptionState, lexiconUsage, seed }
  const text = appendMatchingText(resolved, model, session, options, trackedState)
  return {
    text,
    descriptionState: trackedState.descriptionState ?? descriptionState,
    lexiconUsage: trackedState.lexiconUsage ?? lexiconUsage,
  }
}
