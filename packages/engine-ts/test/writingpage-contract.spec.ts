import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  loadModel,
  mergeWritingPageContractIntoModel,
  modelFromWritingPage,
  modelToWritingPage,
  playScreenFrames,
  WritingPageContractError,
} from '../src/index'

const samples = join(__dirname, '../../../docs/samples/writingpage')
const sample = (name: string) => JSON.parse(readFileSync(join(samples, name), 'utf8'))

describe('SP-WP-001 0.2 / 0.3 WritingPage hand-off', () => {
  it('builds a playable model whose screen frames keep speaker, paragraphs, ruby and choices', () => {
    const model = loadModel(modelFromWritingPage(sample('wp-ng-0.2-branching.json')))
    expect(model.startNode).toBe('受付')
    const frames = playScreenFrames(model, ['c1', 'c1'])
    expect(frames[0].layout).toBe('standard')
    expect(frames[0].speaker).toBe('受付係')
    expect(frames[0].paragraphs.map((p) => p.map((s) => s.text).join(''))).toEqual(['ここは試験用の受付です。', '用件を選んでください。'])
    expect(frames[0].choiceGroups[0].choices.map((c) => c.text)).toEqual(['書類を出す', '帰る'])
    expect(frames[1].paragraphs[0][0].text).toBe('|書類《しょるい》を受け取りました。')
    expect(frames[1].choiceText).toBe('書類を出す')
    expect(frames[2].ending).toBe(true)
    expect(frames[2].speaker).toBe('')
  })

  it('accepts a 0.1 envelope and ignores unknown fields', () => {
    const model = loadModel(modelFromWritingPage(sample('wp-ng-0.1-text-only.json')))
    expect(playScreenFrames(model, [])[0].ending).toBe(true)
  })

  it.each([
    ['wp-ng-error-major.json', /wp-ng-1\.0 は互換がありません（期待 wp-ng-0\.3/],
    ['wp-ng-error-duplicate.json', /nodeId a が重複しています/],
    ['wp-ng-error-duplicate-wiki.json', /wikiId char:dup が重複しています/],
    ['wp-ng-error-missing-text.json', /必須フィールド text がありません/],
  ])('stops on %s', (file, message) => {
    expect(() => modelFromWritingPage(sample(file))).toThrow(WritingPageContractError)
    expect(() => modelFromWritingPage(sample(file))).toThrow(message)
  })

  it('rejects a choice whose target is not a node', () => {
    const input = sample('wp-ng-0.2-branching.json')
    input.nodes[0].choices[0].target = 'どこにもない'
    expect(() => modelFromWritingPage(input)).toThrow(/行き先 どこにもない がありません/)
  })

  it('exports a model and reads it back to the same screens', () => {
    const model = loadModel(modelFromWritingPage(sample('wp-ng-0.2-branching.json')))
    const { output, warnings } = modelToWritingPage(model, 'sample')
    expect(warnings).toEqual([])
    const again = loadModel(modelFromWritingPage({ ...output, sourceDocumentId: output.modelId }))
    expect(playScreenFrames(again, ['c2'])).toEqual(playScreenFrames(model, ['c2']))
  })

  it('warns when engine syntax would show as raw text in WritingPage', () => {
    const model = loadModel(JSON.parse(readFileSync(join(__dirname, '../../../models/examples/ebb-stair.json'), 'utf8')))
    const { warnings } = modelToWritingPage(model, 'ebb-stair')
    expect(warnings.some((w) => w.startsWith('lock: 本文にエンジンの記法'))).toBe(true)
  })

  it('imports wp-ng-0.3 Story Wiki and chapterMeta cleanly within playthrough schema', () => {
    const model = loadModel(modelFromWritingPage(sample('wp-ng-0.3-wiki-chapters.json')))
    expect(model.characters?.pilot_ren?.name).toBe('操縦手レン')
    expect(model.characters?.pilot_ren?.knowledgeProfiles?.length).toBeGreaterThan(0)
    expect(model.entities?.bridge_barometer?.description).toBe('峡谷の風圧変化を測る計器')
    expect(model.paraphraseLexicon?.gorge_gust).toEqual(['乾いた突風', '砂混じりの突風', '谷底の横風'])
    expect(model.nodes.bridge_scan__start.speaker).toBe('飛空艇・艦橋｜操縦手レン')

    const { output } = modelToWritingPage(model, 'canyon-wiki')
    expect(output.contractVersion).toBe('wp-ng-0.3')
    expect(output.wiki?.some((w) => w.wikiId === 'char:pilot_ren')).toBe(true)
    expect(output.wiki?.some((w) => w.wikiId === 'lex:gorge_gust' && w.aliases?.includes('砂混じりの突風'))).toBe(true)
    expect(output.chapters?.map((c) => c.stageId)).toEqual(['bridge_scan', 'wind_gorge'])
    expect(output.nodes[0].chapterMeta?.place).toBe('飛空艇・艦橋')
  })

  it('non-destructively merges wp-ng-0.3 edits while preserving conditions, effects, properties and profiles', () => {
    const canyon = JSON.parse(readFileSync(join(__dirname, '../../../models/generated/canyon-traverse-survey.json'), 'utf8'))
    const { output } = modelToWritingPage(canyon, 'canyon-traverse-survey')
    const edited = structuredClone(output)
    edited.nodes[0].text = '【WritingPage改訂】艦橋の計器が静かに揺れている。'
    const lexEntry = edited.wiki?.find((w) => w.narrativeId === 'gorge_gust')
    if (lexEntry) {
      lexEntry.title = 'WritingPage語彙A'
      lexEntry.aliases = ['WritingPage語彙B']
    }
    const entityEntry = edited.wiki?.find((w) => w.narrativeId === 'bridge_barometer')
    if (entityEntry) {
      entityEntry.content = '改訂された気圧計の説明'
    }

    const merged = mergeWritingPageContractIntoModel(canyon, {
      contractVersion: edited.contractVersion,
      sourceDocumentId: 'wp-doc-1',
      nodes: edited.nodes,
      wiki: edited.wiki,
      chapters: edited.chapters,
    })

    const validated = loadModel(merged.model)
    expect(merged.updatedNodes.length).toBe(edited.nodes.length)
    expect(validated.nodes[validated.startNode].text).toBe('【WritingPage改訂】艦橋の計器が静かに揺れている。')
    // Formal parameters must survive intact
    expect(validated.entities?.bridge_barometer?.properties?.pressure_drop?.defaultValue).toBe(
      canyon.entities.bridge_barometer.properties.pressure_drop.defaultValue,
    )
    expect(validated.entities?.bridge_barometer?.description).toBe('改訂された気圧計の説明')
    expect(validated.characters?.pilot_ren?.knowledgeProfiles).toEqual(canyon.characters.pilot_ren.knowledgeProfiles)
    expect(validated.knowledgeRules).toEqual(canyon.knowledgeRules)
    expect(validated.perceptionPolicies).toEqual(canyon.perceptionPolicies)
    // Conditional lexicon entries survive alongside updated plain entries
    const condVariants = (validated.paraphraseLexicon?.gorge_gust ?? []).filter((x) => typeof x === 'object')
    expect(condVariants.length).toBe(
      (canyon.paraphraseLexicon?.gorge_gust ?? []).filter((x: unknown) => typeof x === 'object').length,
    )
    expect(validated.paraphraseLexicon?.gorge_gust).toContain('WritingPage語彙A')
  })
})
