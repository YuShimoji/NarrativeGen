/**
 * NarrativeGen <-> WritingPage (Zen Writer) hand-off, SP-WP-001 version 0.3.
 *
 * - 0.2 adds optional `speaker` and `choices` to 0.1 nodes.
 * - 0.3 adds optional `wiki` (Story Wiki <-> characters/entities/paraphraseLexicon),
 *   `chapters` (stage groups), `chapterMeta` per node, and non-destructive merge
 *   (`mergeWritingPageContractIntoModel`) while preserving 0.1/0.2 compatibility.
 */
import { splitSpeaker } from './screen-frame.js'
import type { StageArchetype } from './premise-story.js'
import type { Choice, Model } from './types.js'

export const WRITINGPAGE_CONTRACT_VERSION = 'wp-ng-0.3'
const SUPPORTED_MAJOR = 0

export type WritingPageWikiKind = 'character' | 'entity' | 'lexicon'

export interface WritingPageWikiEntry {
  wikiId: string
  title: string
  category: string
  aliases?: string[]
  content?: string
  tags?: string[]
  narrativeKind?: WritingPageWikiKind
  narrativeId?: string
}

export interface WritingPageChapterMeta {
  stageId?: string
  archetype?: StageArchetype
  place?: string
  order?: number
  level?: number
  summary?: string
}

export interface WritingPageChapterGroup {
  stageId: string
  title: string
  archetype?: StageArchetype
  place?: string
  nodeIds: string[]
  summary?: string
}

export interface WritingPageChoice {
  text: string
  /** nodeId of the scene this choice leads to. */
  target: string
}

export interface WritingPageNode {
  nodeId: string
  text: string
  speaker?: string
  choices?: WritingPageChoice[]
  updatedAt?: string
  chapterMeta?: WritingPageChapterMeta
}

/** WritingPage -> NarrativeGen */
export interface WritingPageInput {
  contractVersion: string
  sourceDocumentId: string
  nodes: WritingPageNode[]
  wiki?: WritingPageWikiEntry[]
  chapters?: WritingPageChapterGroup[]
}

/** NarrativeGen -> WritingPage */
export interface WritingPageOutput {
  contractVersion: string
  modelId: string
  nodes: WritingPageNode[]
  wiki?: WritingPageWikiEntry[]
  chapters?: WritingPageChapterGroup[]
}

export interface WritingPageMergeResult {
  model: Model
  warnings: string[]
  updatedNodes: string[]
  addedNodes: string[]
  updatedWikiIds: string[]
}

export class WritingPageContractError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WritingPageContractError'
  }
}

/** `wp-ng-0.3` → [0, 3]. Throws on anything else. */
export function parseContractVersion(version: unknown): [number, number] {
  const match = typeof version === 'string' ? /^wp-ng-(\d+)\.(\d+)$/.exec(version) : null
  if (!match) throw new WritingPageContractError(`contractVersion の形式が違います: ${String(version)}（期待 ${WRITINGPAGE_CONTRACT_VERSION}）`)
  const major = Number(match[1])
  if (major !== SUPPORTED_MAJOR) {
    throw new WritingPageContractError(`contractVersion ${String(version)} は互換がありません（期待 ${WRITINGPAGE_CONTRACT_VERSION}、major ${SUPPORTED_MAJOR}）`)
  }
  return [major, Number(match[2])]
}

function requireField(record: Record<string, unknown>, key: string, where: string, type: 'string' | 'array'): void {
  const value = record[key]
  const ok = type === 'array' ? Array.isArray(value) : typeof value === 'string'
  if (!ok) throw new WritingPageContractError(`${where} に必須フィールド ${key} がありません`)
}

function optionalStringArray(value: unknown, where: string): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new WritingPageContractError(`${where} は文字列の配列である必要があります`)
  }
  return value as string[]
}

function validateChapterMeta(raw: unknown, where: string): WritingPageChapterMeta | undefined {
  if (raw === undefined) return undefined
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WritingPageContractError(`${where}.chapterMeta がオブジェクトではありません`)
  }
  const meta = raw as Record<string, unknown>
  for (const key of ['stageId', 'archetype', 'place', 'summary'] as const) {
    if (meta[key] !== undefined && typeof meta[key] !== 'string') {
      throw new WritingPageContractError(`${where}.chapterMeta.${key} は文字列である必要があります`)
    }
  }
  for (const key of ['order', 'level'] as const) {
    if (meta[key] !== undefined && (typeof meta[key] !== 'number' || !Number.isFinite(meta[key]))) {
      throw new WritingPageContractError(`${where}.chapterMeta.${key} は有限の数値である必要があります`)
    }
  }
  return {
    ...(typeof meta.stageId === 'string' && meta.stageId ? { stageId: meta.stageId } : {}),
    ...(typeof meta.archetype === 'string' && meta.archetype ? { archetype: meta.archetype as StageArchetype } : {}),
    ...(typeof meta.place === 'string' && meta.place ? { place: meta.place } : {}),
    ...(typeof meta.order === 'number' ? { order: meta.order } : {}),
    ...(typeof meta.level === 'number' ? { level: meta.level } : {}),
    ...(typeof meta.summary === 'string' && meta.summary ? { summary: meta.summary } : {}),
  }
}

function validateWiki(wiki: unknown, where: string): WritingPageWikiEntry[] | undefined {
  if (wiki === undefined) return undefined
  if (!Array.isArray(wiki)) throw new WritingPageContractError(`${where}.wiki が配列ではありません`)
  const seen = new Set<string>()
  return wiki.map((raw, index) => {
    const at = `${where}.wiki[${index}]`
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new WritingPageContractError(`${at} がオブジェクトではありません`)
    }
    const item = raw as Record<string, unknown>
    requireField(item, 'wikiId', at, 'string')
    requireField(item, 'title', at, 'string')
    const wikiId = item.wikiId as string
    const title = (item.title as string).trim()
    if (!wikiId) throw new WritingPageContractError(`${at}.wikiId が空です`)
    if (!title) throw new WritingPageContractError(`${at}.title が空です`)
    if (seen.has(wikiId)) throw new WritingPageContractError(`wikiId ${wikiId} が重複しています`)
    seen.add(wikiId)
    const category = typeof item.category === 'string' && item.category ? item.category : 'term'
    const aliases = optionalStringArray(item.aliases, `${at}.aliases`)
    const tags = optionalStringArray(item.tags, `${at}.tags`)
    if (item.content !== undefined && typeof item.content !== 'string') {
      throw new WritingPageContractError(`${at}.content は文字列である必要があります`)
    }
    if (item.narrativeKind !== undefined && !['character', 'entity', 'lexicon'].includes(String(item.narrativeKind))) {
      throw new WritingPageContractError(`${at}.narrativeKind が不正です: ${String(item.narrativeKind)}`)
    }
    if (item.narrativeId !== undefined && typeof item.narrativeId !== 'string') {
      throw new WritingPageContractError(`${at}.narrativeId は文字列である必要があります`)
    }
    return {
      wikiId,
      title,
      category,
      ...(aliases?.length ? { aliases } : {}),
      ...(typeof item.content === 'string' && item.content ? { content: item.content } : {}),
      ...(tags?.length ? { tags } : {}),
      ...(item.narrativeKind ? { narrativeKind: item.narrativeKind as WritingPageWikiKind } : {}),
      ...(typeof item.narrativeId === 'string' && item.narrativeId ? { narrativeId: item.narrativeId } : {}),
    }
  })
}

function validateChapters(chapters: unknown, where: string): WritingPageChapterGroup[] | undefined {
  if (chapters === undefined) return undefined
  if (!Array.isArray(chapters)) throw new WritingPageContractError(`${where}.chapters が配列ではありません`)
  return chapters.map((raw, index) => {
    const at = `${where}.chapters[${index}]`
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new WritingPageContractError(`${at} がオブジェクトではありません`)
    }
    const item = raw as Record<string, unknown>
    requireField(item, 'stageId', at, 'string')
    requireField(item, 'title', at, 'string')
    requireField(item, 'nodeIds', at, 'array')
    const stageId = item.stageId as string
    if (!stageId) throw new WritingPageContractError(`${at}.stageId が空です`)
    const nodeIds = optionalStringArray(item.nodeIds, `${at}.nodeIds`) ?? []
    return {
      stageId,
      title: item.title as string,
      ...(typeof item.archetype === 'string' && item.archetype ? { archetype: item.archetype as StageArchetype } : {}),
      ...(typeof item.place === 'string' && item.place ? { place: item.place } : {}),
      nodeIds,
      ...(typeof item.summary === 'string' && item.summary ? { summary: item.summary } : {}),
    }
  })
}

function validateNodes(nodes: unknown[], where: string): WritingPageNode[] {
  const seen = new Set<string>()
  return nodes.map((raw, index) => {
    const at = `${where}.nodes[${index}]`
    if (!raw || typeof raw !== 'object') throw new WritingPageContractError(`${at} がオブジェクトではありません`)
    const node = raw as Record<string, unknown>
    requireField(node, 'nodeId', at, 'string')
    requireField(node, 'text', at, 'string')
    const nodeId = node.nodeId as string
    if (!nodeId) throw new WritingPageContractError(`${at}.nodeId が空です`)
    if (seen.has(nodeId)) throw new WritingPageContractError(`nodeId ${nodeId} が重複しています`)
    seen.add(nodeId)
    const choices = node.choices === undefined ? undefined : (node.choices as unknown[])
    if (choices !== undefined && !Array.isArray(choices)) throw new WritingPageContractError(`${at}.choices が配列ではありません`)
    choices?.forEach((c, i) => {
      if (!c || typeof c !== 'object') throw new WritingPageContractError(`${at}.choices[${i}] がオブジェクトではありません`)
      requireField(c as Record<string, unknown>, 'text', `${at}.choices[${i}]`, 'string')
      requireField(c as Record<string, unknown>, 'target', `${at}.choices[${i}]`, 'string')
    })
    const chapterMeta = validateChapterMeta(node.chapterMeta, at)
    return {
      nodeId,
      text: node.text as string,
      ...(typeof node.speaker === 'string' && node.speaker ? { speaker: node.speaker } : {}),
      ...(choices ? { choices: choices as WritingPageChoice[] } : {}),
      ...(chapterMeta ? { chapterMeta } : {}),
    }
  })
}

/** Validate a WritingPage input envelope (SP-WP-001 0.1–0.3 rules: major, required fields, duplicates). */
export function validateWritingPageInput(input: unknown): WritingPageInput {
  if (!input || typeof input !== 'object') throw new WritingPageContractError('入力がオブジェクトではありません')
  const record = input as Record<string, unknown>
  requireField(record, 'contractVersion', '入力', 'string')
  parseContractVersion(record.contractVersion)
  requireField(record, 'sourceDocumentId', '入力', 'string')
  requireField(record, 'nodes', '入力', 'array')
  const nodes = validateNodes(record.nodes as unknown[], '入力')
  if (!nodes.length) throw new WritingPageContractError('入力の nodes が空です')
  const ids = new Set(nodes.map((n) => n.nodeId))
  for (const node of nodes) {
    for (const choice of node.choices ?? []) {
      if (!ids.has(choice.target)) {
        throw new WritingPageContractError(`nodeId ${node.nodeId} の選択肢「${choice.text}」の行き先 ${choice.target} がありません`)
      }
    }
  }
  const wiki = validateWiki(record.wiki, '入力')
  const chapters = validateChapters(record.chapters, '入力')
  return {
    contractVersion: record.contractVersion as string,
    sourceDocumentId: record.sourceDocumentId as string,
    nodes,
    ...(wiki ? { wiki } : {}),
    ...(chapters ? { chapters } : {}),
  }
}

function resolveWikiKind(entry: WritingPageWikiEntry): WritingPageWikiKind {
  if (entry.narrativeKind) return entry.narrativeKind
  if (entry.category === 'character') return 'character'
  if (entry.category === 'term' || entry.tags?.includes('lexicon')) return 'lexicon'
  return 'entity'
}

function resolveNarrativeId(entry: WritingPageWikiEntry): string {
  const explicit = entry.narrativeId?.trim()
  if (explicit) return explicit
  return entry.wikiId.replace(/^(?:char|entity|lex):/, '')
}

function applyWikiEntriesToModel(model: Model, wiki: readonly WritingPageWikiEntry[] | undefined): string[] {
  if (!wiki?.length) return []
  const updatedWikiIds: string[] = []
  for (const entry of wiki) {
    const kind = resolveWikiKind(entry)
    const targetId = resolveNarrativeId(entry)
    if (kind === 'character') {
      model.characters ??= {}
      const existing = model.characters[targetId]
      const profiles = existing?.knowledgeProfiles?.length
        ? existing.knowledgeProfiles
        : [{ domain: 'general', accuracy: 0.7, tolerance: 0.2 }]
      model.characters[targetId] = {
        id: targetId,
        name: entry.title,
        knowledgeProfiles: profiles,
      }
      updatedWikiIds.push(entry.wikiId)
    } else if (kind === 'lexicon') {
      model.paraphraseLexicon ??= {}
      const existingEntries = model.paraphraseLexicon[targetId] ?? []
      const conditional = existingEntries.filter((item) => typeof item === 'object' && item !== null)
      const conditionalTexts = new Set(conditional.map((c) => c.text))
      const incomingTexts = [entry.title, ...(entry.aliases ?? [])]
        .map((s) => s.trim())
        .filter((s, idx, arr) => s && arr.indexOf(s) === idx && !conditionalTexts.has(s))
      model.paraphraseLexicon[targetId] = [...conditional, ...incomingTexts]
      updatedWikiIds.push(entry.wikiId)
    } else {
      model.entities ??= {}
      const existing = model.entities[targetId]
      const description = entry.content !== undefined ? entry.content : existing?.description
      model.entities[targetId] = {
        ...(existing ?? { id: targetId, name: entry.title }),
        id: targetId,
        name: entry.title,
        ...(description ? { description } : {}),
      }
      updatedWikiIds.push(entry.wikiId)
    }
  }
  return updatedWikiIds
}

function formatSpeakerWithMeta(speaker: string | undefined, meta: WritingPageChapterMeta | undefined): string | undefined {
  const cleanSpeaker = speaker?.trim() || undefined
  if (!cleanSpeaker) return undefined
  if (meta?.place && !cleanSpeaker.includes('｜')) {
    return `${meta.place}｜${cleanSpeaker}`
  }
  return cleanSpeaker
}

/** Build a playable model from a WritingPage input. The first node is the start. */
export function modelFromWritingPage(input: unknown): Model {
  const valid = validateWritingPageInput(input)
  const nodes: Model['nodes'] = {}
  for (const node of valid.nodes) {
    const speaker = formatSpeakerWithMeta(node.speaker, node.chapterMeta)
    nodes[node.nodeId] = {
      id: node.nodeId,
      text: node.text,
      ...(speaker ? { speaker } : {}),
      choices: (node.choices ?? []).map((choice, index) => ({ id: `c${index + 1}`, text: choice.text, target: choice.target })),
    }
  }
  const model: Model = {
    modelType: 'adventure-playthrough',
    startNode: valid.nodes[0].nodeId,
    nodes,
  }
  applyWikiEntriesToModel(model, valid.wiki)
  return model
}

/**
 * Non-destructively merge a WritingPage 0.2/0.3 contract into an existing NarrativeGen model.
 * Preserves existing `choices[].conditions`, `choices[].effects`, `entities[].properties`,
 * `characters[].knowledgeProfiles`, `knowledgeRules`, `perceptionPolicies`, and conditional lexicon entries.
 */
export function mergeWritingPageContractIntoModel(baseModel: Model, input: unknown): WritingPageMergeResult {
  const valid = validateWritingPageInput(input)
  const model = structuredClone(baseModel)
  const warnings: string[] = []
  const updatedNodes: string[] = []
  const addedNodes: string[] = []

  const updatedWikiIds = applyWikiEntriesToModel(model, valid.wiki)

  for (const wpNode of valid.nodes) {
    const speaker = formatSpeakerWithMeta(wpNode.speaker, wpNode.chapterMeta)
    const existing = model.nodes[wpNode.nodeId]
    if (!existing) {
      model.nodes[wpNode.nodeId] = {
        id: wpNode.nodeId,
        text: wpNode.text,
        ...(speaker ? { speaker } : {}),
        choices: (wpNode.choices ?? []).map((c, index) => ({ id: `c${index + 1}`, text: c.text, target: c.target })),
      }
      addedNodes.push(wpNode.nodeId)
      continue
    }

    existing.text = wpNode.text
    if (speaker) existing.speaker = speaker

    const oldChoices: Choice[] = existing.choices ?? []
    const usedOldIndices = new Set<number>()
    const usedChoiceIds = new Set<string>()
    const mergedChoices: Choice[] = []

    const nextUniqueChoiceId = (preferredIndex: number): string => {
      let n = preferredIndex + 1
      while (usedChoiceIds.has(`c${n}`)) n += 1
      const id = `c${n}`
      usedChoiceIds.add(id)
      return id
    }

    ;(wpNode.choices ?? []).forEach((incoming, index) => {
      let matchIdx = oldChoices.findIndex((oc, idx) => !usedOldIndices.has(idx) && oc.target === incoming.target)
      if (matchIdx === -1 && index < oldChoices.length && !usedOldIndices.has(index)) {
        matchIdx = index
      }
      if (matchIdx >= 0) {
        usedOldIndices.add(matchIdx)
        const prev = oldChoices[matchIdx]
        usedChoiceIds.add(prev.id)
        if ((prev.conditions?.length || prev.effects?.length) && prev.text !== incoming.text) {
          warnings.push(`${wpNode.nodeId}: 選択肢「${incoming.text}」は既存の条件・効果を保持しました`)
        }
        mergedChoices.push({
          ...prev,
          text: incoming.text,
          target: incoming.target,
        })
      } else {
        mergedChoices.push({
          id: nextUniqueChoiceId(index),
          text: incoming.text,
          target: incoming.target,
        })
      }
    })

    oldChoices.forEach((prev, idx) => {
      if (!usedOldIndices.has(idx) && (prev.conditions?.length || prev.effects?.length)) {
        warnings.push(`${wpNode.nodeId}: 条件・効果付きの選択肢「${prev.text}」はWritingPage原稿に含まれないため除外されました`)
      }
    })

    existing.choices = mergedChoices
    updatedNodes.push(wpNode.nodeId)
  }

  return { model, warnings, updatedNodes, addedNodes, updatedWikiIds }
}

/** NarrativeGen syntax that WritingPage shows as raw text. */
const ENGINE_SYNTAX = /\{\?!?[^:}]+:|\[[\w\p{L}]+(?:\.[^\]]+|~)?\]|\{[^?|}][^|}]*\}/u

function inferStageId(nodeId: string): string | undefined {
  const sep = nodeId.indexOf('__')
  return sep > 0 ? nodeId.slice(0, sep) : undefined
}

function buildWikiFromModel(model: Model): WritingPageWikiEntry[] {
  const wiki: WritingPageWikiEntry[] = []
  for (const [id, charDef] of Object.entries(model.characters ?? {})) {
    const domains = (charDef.knowledgeProfiles ?? []).map((p) => p.domain).filter(Boolean)
    wiki.push({
      wikiId: `char:${id}`,
      title: charDef.name || id,
      category: 'character',
      narrativeKind: 'character',
      narrativeId: id,
      ...(domains.length ? { content: `知識分野: ${domains.join('、')}` } : {}),
    })
  }
  for (const [id, entity] of Object.entries(model.entities ?? {})) {
    wiki.push({
      wikiId: `entity:${id}`,
      title: entity.name || id,
      category: 'item',
      narrativeKind: 'entity',
      narrativeId: id,
      ...(entity.description ? { content: entity.description } : {}),
    })
  }
  for (const [slotKey, entries] of Object.entries(model.paraphraseLexicon ?? {})) {
    const texts = (entries ?? [])
      .map((entry) => (typeof entry === 'string' ? entry : entry.text))
      .map((s) => s.trim())
      .filter((s, idx, arr) => s && arr.indexOf(s) === idx)
    const [title, ...aliases] = texts
    wiki.push({
      wikiId: `lex:${slotKey}`,
      title: title || slotKey,
      category: 'term',
      ...(aliases.length ? { aliases } : {}),
      tags: ['lexicon'],
      narrativeKind: 'lexicon',
      narrativeId: slotKey,
    })
  }
  return wiki
}

/** Export a model for WritingPage. Warnings list nodes whose text keeps engine syntax. */
export function modelToWritingPage(
  model: Model,
  modelId: string,
  options?: { contractVersion?: string },
): { output: WritingPageOutput; warnings: string[] } {
  const warnings: string[] = []
  const order = [model.startNode, ...Object.keys(model.nodes).filter((id) => id !== model.startNode)]
  const stageMap = new Map<string, { place?: string; nodeIds: string[] }>()

  const nodes: WritingPageNode[] = order.filter((id) => model.nodes[id]).map((id, index) => {
    const node = model.nodes[id]
    const text = node.text ?? ''
    if (ENGINE_SYNTAX.test(text)) warnings.push(`${id}: 本文にエンジンの記法があり、WritingPageでは記法のまま表示されます`)
    if (node.choices?.some((c) => c.conditions?.length || c.effects?.length)) {
      warnings.push(`${id}: 選択肢の条件・効果はWritingPageへ渡りません`)
    }
    const stageId = inferStageId(id)
    const { place } = splitSpeaker(node.speaker)
    if (stageId) {
      const group = stageMap.get(stageId) ?? { place: place || undefined, nodeIds: [] }
      if (!group.place && place) group.place = place
      group.nodeIds.push(id)
      stageMap.set(stageId, group)
    }
    const chapterMeta: WritingPageChapterMeta | undefined =
      stageId || place
        ? {
            ...(stageId ? { stageId } : {}),
            ...(place ? { place } : {}),
            order: index,
            level: 2,
          }
        : undefined
    return {
      nodeId: id,
      text,
      ...(node.speaker ? { speaker: node.speaker } : {}),
      choices: (node.choices ?? []).map((c) => ({ text: c.text, target: c.target })),
      ...(chapterMeta ? { chapterMeta } : {}),
    }
  })

  const wiki = buildWikiFromModel(model)
  const chapters: WritingPageChapterGroup[] = Array.from(stageMap.entries()).map(([stageId, group]) => ({
    stageId,
    title: stageId,
    ...(group.place ? { place: group.place } : {}),
    nodeIds: group.nodeIds,
  }))

  const contractVersion = options?.contractVersion ?? WRITINGPAGE_CONTRACT_VERSION
  return {
    output: {
      contractVersion,
      modelId,
      nodes,
      ...(wiki.length ? { wiki } : {}),
      ...(chapters.length ? { chapters } : {}),
    },
    warnings,
  }
}
