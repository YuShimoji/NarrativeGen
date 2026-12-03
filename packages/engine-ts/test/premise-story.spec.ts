import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import {
  applyChoice,
  applyExpressionLayerToPremise,
  checkModel,
  clearSessionCaches,
  explainAction,
  extractExpressionLayer,
  generateStory,
  getAvailableChoices,
  loadModel,
  regenerateWithExpression,
  resolveNarrativeDisplayText,
  resolveNarrativeDisplayTextTracked,
  startSession,
} from '../src/index.js'
import type { StoryPremise } from '../src/index.js'
import { comparePremiseReactions } from '../src/premise-story.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../../..')
const premisePath = path.join(repoRoot, 'models/premises/cheeseburger-weight.json')
const BURGER_SAMPLES = ['cheeseburger-weight', 'cheeseburger-weight-hearsay']
const SAMPLES = [
  ...BURGER_SAMPLES, 'print-shop-paper-guide', 'closing-bell-echo', 'alley-lantern-shadow', 'closing-time-key-box', 'brass-weight',
]

function readPremise(name = 'cheeseburger-weight'): StoryPremise {
  const file = name === 'cheeseburger-weight' ? premisePath : path.join(repoRoot, `models/premises/${name}.json`)
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as StoryPremise
}

// the generator walks every unfolding of the sample (about 44,000 states), and several tests build it more than once
describe('premise-story (SP-PREMISE-001)', { timeout: 30_000 }, () => {
  it('reads perception from the engine: who notices follows tolerance, not authoring', () => {
    const { derivation } = generateStory(readPremise())
    const byId = Object.fromEntries(derivation.perceptions.map((p) => [p.character, p]))
    expect(byId.detective_a).toMatchObject({ noticed: true, severity: 80, rangeMin: 0.095, rangeMax: 0.105 })
    expect(byId.witness_b).toMatchObject({ noticed: true, severity: 27 })
    expect(byId.drunk_person).toMatchObject({ noticed: false, actual: 0.12 })
  })

  it('is deterministic, with or without a seed', () => {
    expect(generateStory(readPremise())).toEqual(generateStory(readPremise()))
    expect(generateStory(readPremise(), { seed: 3 })).toEqual(generateStory(readPremise(), { seed: 3 }))
  })

  it('keeps both the reweighing and the unverified ration playable in the inquiry', () => {
    const { model, derivation } = generateStory(readPremise('brass-weight'))
    const endings = Object.values(derivation.scenes).flatMap((s) => s.ending ? [s.ending] : [])
    expect(new Set(endings)).toEqual(new Set(['verified', 'faded']))
    expect(model.variables).toMatchObject({ 表示形式: '聞き込み', 依頼名: '六目の分銅' })
  })

  it('gives every state probabilities that sum to one', () => {
    const { derivation } = generateStory(readPremise())
    for (const step of derivation.mainLine) {
      const total = step.options.reduce((sum, o) => sum + o.probability, 0)
      expect(total).toBeCloseTo(1, 2)
    }
    const endings = derivation.endings.reduce((sum, e) => sum + e.probability, 0)
    expect(endings).toBeCloseTo(1, 2)
  })

  it('picks the most probable unfolding that contains what the author asked for', () => {
    const { derivation } = generateStory(readPremise())
    const results = derivation.mainLine.map((s) => s.action.result)
    expect(results).toContain('shared')
    expect(results).toContain('disagreement')
    expect(derivation.intentShare).toBeGreaterThan(0)
    expect(derivation.intentShare).toBeLessThan(1)
    expect(derivation.ending).toBe('verified')
    expect(derivation.warnings).toEqual([])

    const seeded = generateStory(readPremise(), { seed: 3 }).derivation.mainLine.map((s) => s.action.result)
    expect(seeded).toContain('shared')
    expect(seeded).toContain('disagreement')
  })

  it.each(SAMPLES)('produces a model that passes the engine checks and has no dead ends: %s', (sample) => {
    const { model } = generateStory(readPremise(sample))
    clearSessionCaches()
    loadModel(structuredClone(model))
    const check = checkModel(model)
    expect(check.missingTargets).toEqual([])
    expect(check.unlinkedNodes).toEqual([])
    expect(check.stuck).toEqual([])
    expect(check.neverOpened).toEqual([])
    expect(check.impossibleEvents).toEqual([])
    expect(check.unresolvedRefs).toEqual([])
    expect(check.errors).toEqual([])
    expect(check.truncated).toBe(false)
    expect(check.endings.length).toBeGreaterThan(1)
  })

  it.each(SAMPLES)('replays in the runtime exactly as predicted, the engine re-deriving each gap: %s', (sample) => {
    const { model, derivation } = generateStory(readPremise(sample))
    clearSessionCaches()
    let session = startSession(model)
    for (const step of derivation.mainLine) {
      expect(session.nodeId).toBe(step.from)
      const choiceId = step.action.key.replace(/[:>]/g, '_')
      expect(getAvailableChoices(session, model).map((c) => c.id)).toContain(choiceId)
      session = applyChoice(session, model, choiceId)
      expect(session.nodeId).toBe(step.to)
      if (step.action.kind === 'look' || step.action.kind === 'relook') {
        // the runtime judges with the expectation the person holds at that moment
        const event = session.events[step.action.eventId!]
        expect(Boolean(event)).toBe(step.action.perception!.noticed)
        if (event) expect(event.properties?.severity.defaultValue).toBe(step.action.perception!.severity)
      }
      const shown = resolveNarrativeDisplayText(model.nodes[session.nodeId].text ?? '', model, session)
      expect(shown).not.toMatch(/[[\]{}]/)
    }
    expect(getAvailableChoices(session, model)).toEqual([])
    if (BURGER_SAMPLES.includes(sample)) {
      expect(session.events.notice_detective_a.properties?.severity.defaultValue).toBe(80)
      const last = model.nodes[session.nodeId].text ?? ''
      expect(resolveNarrativeDisplayText(last, model, session)).toContain('0.12')
    }
  })

  it('lets what a person heard change what they expect: the listener notices, the speaker is talked out of it', () => {
    const premise = readPremise('cheeseburger-weight-hearsay')
    const { model, derivation } = generateStory(premise)
    const beats = derivation.mainLine.map((s) => s.action.result ?? s.action.kind)
    expect(beats).toEqual(expect.arrayContaining(['disagreement', 'dissolved', 'ask', 'realized']))

    // 目撃者B noticed alone, then heard 酔った人 and looked again with the blended tolerance
    const dissolved = derivation.mainLine.find((s) => s.action.result === 'dissolved')!.action
    expect(dissolved.actor).toBe('witness_b')
    expect(dissolved.perception).toMatchObject({ heardFrom: ['drunk_person'], ownTolerance: 0.15, tolerance: 0.255, noticed: false })
    expect(explainAction(premise, dissolved).judgment).toContain('許容幅を 0.15→0.255 に改めた')

    // 酔った人 missed alone, and notices only after asking 探偵A
    const realized = derivation.mainLine.find((s) => s.action.result === 'realized')!.action
    expect(realized.actor).toBe('drunk_person')
    expect(realized.perception).toMatchObject({ ownTolerance: 0.5, noticed: true })
    expect(realized.perception!.heardFrom).toContain('detective_a')

    // the runtime reads the changed expectation as knowledge written into the model, not as a new rule
    expect(model.characters!.witness_b.knowledgeProfiles).toContainEqual({ domain: 'food_items+drunk_person', accuracy: 0.7, tolerance: 0.255 })
    expect(premise.characters.witness_b.knowledgeProfiles).toHaveLength(1)
  })

  it('gives two people who exchanged accounts the same expectation, whoever they are', () => {
    const { derivation } = generateStory(readPremise())
    const views = Object.values(derivation.scenes).flatMap((scene) => scene.options).filter((o) => o.kind === 'relook')
    const pick = (actor: string, from: string) => views.find((o) => o.actor === actor && o.perception!.heardFrom!.join() === from)!.perception!
    const a = pick('detective_a', 'witness_b')
    const b = pick('witness_b', 'detective_a')
    expect(a.tolerance).toBe(b.tolerance)
    expect(a.severity).toBe(b.severity)
    expect(a.severity).toBeLessThan(80)
    expect(b.severity).toBeGreaterThan(27)
  })

  it('opens actions by what has been seen and heard, not by who the person is', () => {
    const { derivation } = generateStory(readPremise())
    const actions = Object.values(derivation.scenes).flatMap((scene) => scene.options)
    const kindsOf = (actor: string) => new Set(actions.filter((o) => o.actor === actor).map((o) => o.kind))
    // 酔った人 misses when looking alone, and still reaches every kind of action in some unfolding
    expect(derivation.perceptions.find((p) => p.character === 'drunk_person')!.noticed).toBe(false)
    expect([...kindsOf('drunk_person')].sort()).toEqual(['ask', 'letGo', 'look', 'relook', 'tell', 'verify'])
    expect(kindsOf('detective_a').has('ask')).toBe(true)
  })

  it('compares both witnesses using their accuracy, independent of the order heard', () => {
    const premise = readPremise('cheeseburger-weight-hearsay')
    const witnesses = ['detective_a', 'drunk_person']
    const initial = comparePremiseReactions(premise, witnesses)
    expect(initial).toEqual(comparePremiseReactions(premise, [...witnesses].reverse()))
    expect(initial).toHaveLength(1)
    expect(initial[0]).toMatchObject({
      character: 'witness_b',
      before: { noticed: true },
      after: { heardFrom: witnesses, tolerance: expect.closeTo(0.157895, 5), noticed: true },
    })

    premise.characters.drunk_person.knowledgeProfiles[0].accuracy = 0.9
    const [adjusted] = comparePremiseReactions(premise, witnesses)
    expect(adjusted.before).toEqual(initial[0].before)
    expect(adjusted.after).toMatchObject({ heardFrom: witnesses, tolerance: 0.24, noticed: false })
  })

  it('lets a person with no expectation of their own pick one up by asking', () => {
    const premise = readPremise()
    premise.beliefs = premise.beliefs.filter((b) => b.character !== 'drunk_person')
    premise.intent = { include: ['asked'] }
    const { derivation } = generateStory(premise)
    expect(derivation.warnings.join(' ')).toContain('誰かの話を聞くまで')
    const looks = Object.values(derivation.scenes).flatMap((scene) => scene.options).filter((o) => o.actor === 'drunk_person' && o.kind === 'look')
    expect(looks.length).toBeGreaterThan(0)
    for (const look of looks) {
      expect(look.perception!.heardFrom!.length).toBeGreaterThan(0)
      expect(look.perception!.ownExpected).toBeUndefined()
    }
  })

  it('reports that nothing happens when no one can notice', () => {
    const premise = readPremise()
    premise.entities.someones_cheeseburger.properties!.weight.defaultValue = 0.1
    delete premise.intent
    const { derivation, model } = generateStory(premise)
    expect(derivation.ending).toBe('nothing')
    expect(derivation.endings).toEqual([{ ending: 'nothing', probability: 1 }])
    expect(derivation.mainLine.every((s) => s.action.result === 'missed')).toBe(true)
    clearSessionCaches()
    loadModel(structuredClone(model))
  })

  it('gives the key box two playable endings only when the count is outside the expected range', () => {
    const premise = readPremise('closing-time-key-box')
    const { model, derivation } = generateStory(premise)
    const start = startSession(model)
    const noticed = applyChoice(start, model, 'look_attendant')
    const choices = getAvailableChoices(noticed, model)
    expect(choices.map((choice) => choice.id)).toEqual(['verify_attendant', 'letGo_attendant'])
    const endings = choices.map((choice) => {
      const end = applyChoice(noticed, model, choice.id)
      return derivation.scenes[end.nodeId].ending
    })
    expect(endings).toEqual(['verified', 'faded'])

    premise.entities.key_box.properties!.key_count.defaultValue = 20
    const matching = generateStory(premise)
    const looked = applyChoice(startSession(matching.model), matching.model, 'look_attendant')
    expect(getAvailableChoices(looked, matching.model)).toEqual([])
    expect(matching.derivation.scenes[looked.nodeId].ending).toBe('nothing')
    expect(checkModel(matching.model).unresolvedRefs).toEqual([])
  })

  it('says so when the premise cannot give what the author asked for', () => {
    const premise = readPremise()
    premise.scene.present = ['detective_a']
    const { derivation } = generateStory(premise)
    expect(derivation.intentShare).toBe(0)
    expect(derivation.warnings.join(' ')).toContain('意図を満たす展開がこの前提にはありません')
    expect(derivation.mainLine.map((s) => s.action.kind)).toEqual(['look', 'verify'])
  })

  it('names the premises it could not use instead of guessing', () => {
    const premise = readPremise()
    premise.beliefs = premise.beliefs.filter((b) => b.character !== 'drunk_person')
    premise.scene.present.push('nobody')
    delete premise.intent
    const { derivation } = generateStory(premise)
    expect(derivation.perceptions.map((p) => p.character)).toEqual(['detective_a', 'witness_b'])
    expect(derivation.warnings).toHaveLength(2)
  })

  it('explains every scene of the model: what was possible, what stayed playable, and why', () => {
    const premise = readPremise()
    const { model, derivation } = generateStory(premise)
    expect(Object.keys(derivation.scenes).sort()).toEqual(Object.keys(model.nodes).sort())
    for (const [nodeId, scene] of Object.entries(derivation.scenes)) {
      const choiceIds = (model.nodes[nodeId].choices ?? []).map((c) => c.id).sort()
      expect(Object.values(scene.choices).sort()).toEqual(choiceIds)
      if (scene.options.length === 0) expect(scene.ending).toBeDefined()
      else expect(scene.options.reduce((sum, o) => sum + o.probability, 0)).toBeCloseTo(1, 3)
    }
    const start = derivation.scenes[model.startNode]
    expect(start.main).toBe(derivation.mainLine[0].action.key)
    const first = explainAction(premise, start.options[0])
    expect(first.label).toBe('探偵Aが見る → 違和感を覚える')
    expect(first.formula).toBe('知識の正確さ')
    expect(first.factors).toEqual(['探偵Aの知識の正確さ 0.9'])
  })

  it.each(SAMPLES)('keeps the committed generated story in step with its premise: %s', (sample) => {
    const committed = JSON.parse(fs.readFileSync(path.join(repoRoot, `models/generated/${sample}.json`), 'utf-8'))
    expect(generateStory(readPremise(sample)).model).toEqual(committed)
  })

  it('chains multi-stage premises with environment properties, lexicon slots, and [entity~] tracking', () => {
    const premise = readPremise('sandstone-expedition')
    const { model, derivation } = generateStory(premise)
    expect(model.startNode).toBe('bridge__start')
    expect(model.variables?.現在段階).toBe('bridge')
    expect(model.entities?.world_env?.properties?.humidity?.defaultValue).toBe(0.2)
    expect(model.flags?.dust_haze).toBe(true)
    expect(model.variables?.weather_note).toBe('乾いた砂風')
    const totalProb = derivation.endings.reduce((acc, e) => acc + e.probability, 0)
    expect(totalProb).toBeCloseTo(1, 2)
    expect(derivation.endings.find((e) => e.ending === 'faded')!.probability).toBeGreaterThan(0.0031)

    const check = checkModel(model)
    expect(check.stuck).toEqual([])
    expect(check.unresolvedRefs).toEqual([])
    expect(check.missingTargets).toEqual([])
    expect(check.errors).toEqual([])
    expect(derivation.ending).toBe('verified')

    let session = startSession(model)
    const usage: Record<string, number> = {}
    let descState = {}
    let lexUsage: Record<string, number> = {}
    const texts: string[] = []

    const pathChoices = ['bridge__look_surveyor_ren', 'bridge__verify_surveyor_ren', 'go_alcove', 'alcove__look_surveyor_ren']
    for (const cid of pathChoices) {
      session = applyChoice(session, model, cid)
      const raw = model.nodes[session.nodeId].text ?? ''
      const disp = resolveNarrativeDisplayTextTracked(raw, model, session, {
        templateUsage: usage,
        descriptionState: descState,
        lexiconUsage: lexUsage,
      })
      descState = disp.descriptionState
      lexUsage = disp.lexiconUsage
      texts.push(disp.text)
    }
    expect(session.variables.場所).toBe('砂岩の壁龕')
    expect(session.variables.現在段階).toBe('alcove')
    // Bridge start must not leak alcove conversation template
    expect(resolveNarrativeDisplayTextTracked(model.nodes[model.startNode].text ?? '', model, startSession(model), {}).text).not.toContain('記録係のメモ')
    // Conversation template dust_haze_note fires in alcove and expands {@air_feel} + [alcove_strata~]
    expect(texts[2]).toContain('乾いた砂風')
    expect(texts[2]).toContain('erosion: 18')
    expect(texts[3]).toContain('記録係のメモ')
  })

  it('supports modular stage archetypes (hazard, exchange, inquiry) and keeps default anomaly byte-identical', () => {
    const burgerModel = JSON.parse(fs.readFileSync(path.join(repoRoot, 'models/generated/cheeseburger-weight-hearsay.json'), 'utf-8'))
    expect(generateStory(readPremise('cheeseburger-weight-hearsay')).model).toEqual(burgerModel)

    const multi = readPremise('canyon-traverse-survey')
    const generated = generateStory(multi)
    expect(generated.model.flags).toMatchObject({
      hazard_cleared_wind_gorge: false,
      hazard_detoured_wind_gorge: false,
      deal_settled_relay_post: false,
      deal_declined_relay_post: false,
    })

    const check = checkModel(generated.model)
    expect(check.stuck).toEqual([])
    expect(check.missingTargets).toEqual([])
    expect(check.unresolvedRefs).toEqual([])
    expect(check.errors).toEqual([])

    const hazardAction = generated.derivation.mainLine.find((s) => s.from.startsWith('wind_gorge__'))!.action
    expect(hazardAction.archetype).toBe('hazard')
    expect(explainAction(multi, hazardAction).label).toContain('状況を読む')

    const inquiryPremise = structuredClone(readPremise('cheeseburger-weight'))
    inquiryPremise.scene.archetype = 'inquiry'
    const inquiryStory = generateStory(inquiryPremise)
    expect(inquiryStory.model.flags).toMatchObject({ [`inquiry_recorded_${inquiryPremise.scene.focus}`]: false })
    expect(inquiryStory.derivation.mainLine[0].action.archetype).toBe('inquiry')
    expect(explainAction(inquiryPremise, inquiryStory.derivation.mainLine[0].action).label).toContain('証言の手掛かりを見る')
  })

  it('separates skeleton regeneration from authored expression layer (A1)', () => {
    const basePremise = readPremise('canyon-traverse-survey')
    const initial = generateStory(basePremise)
    const editedModel = structuredClone(initial.model)
    editedModel.paraphraseLexicon = {
      ...(editedModel.paraphraseLexicon ?? {}),
      gorge_gust: ['手書き修正された突風描写'],
    }
    editedModel.conversationTemplates = [
      ...(editedModel.conversationTemplates ?? []),
      {
        id: 'author_added_tpl',
        trigger: { sessionConditions: [] },
        text: '追記表現: {@gorge_gust}',
        insertContext: 'append',
        priority: 80,
        maxUses: 1,
      },
    ]
    editedModel.entities!.gorge_windwall.description = '作者が整えた風の谷の説明文'

    const updatedPremise = structuredClone(basePremise)
    updatedPremise.entities.bridge_barometer.properties!.pressure_drop.defaultValue = 22
    const regenerated = regenerateWithExpression(updatedPremise, editedModel)

    expect(regenerated.model.entities!.bridge_barometer.properties!.pressure_drop.defaultValue).toBe(22)
    expect(regenerated.model.paraphraseLexicon!.gorge_gust).toEqual(['手書き修正された突風描写'])
    expect(regenerated.model.conversationTemplates!.some((t) => t.id === 'author_added_tpl')).toBe(true)
    expect(regenerated.model.entities!.gorge_windwall.description).toBe('作者が整えた風の谷の説明文')

    const extracted = extractExpressionLayer(editedModel, basePremise)
    const merged = applyExpressionLayerToPremise(updatedPremise, extracted)
    expect(merged.paraphraseLexicon!.gorge_gust).toEqual(['手書き修正された突風描写'])
  })
})

function makeNPeoplePremise(count: number): StoryPremise {
  const characters: StoryPremise['characters'] = {}
  const beliefs: StoryPremise['beliefs'] = []
  const present: string[] = []
  for (let i = 1; i <= count; i++) {
    const id = `p${i}`
    present.push(id)
    const acc = Number((0.9 - ((i - 1) % 4) * 0.15).toFixed(2))
    const tol = Number((0.05 + ((i - 1) % 4) * 0.12).toFixed(2))
    const exp = i % 2 === 1 ? 10 : 12
    characters[id] = { id, name: `人物${i}`, knowledgeProfiles: [{ domain: 'craft', accuracy: acc, tolerance: tol }] }
    beliefs.push({ character: id, entity: 'item', domain: 'craft', expectations: { weight: exp } })
  }
  return {
    title: `${count}人前提`,
    entities: {
      item: { id: 'item', name: '分銅', properties: { weight: { key: 'weight', type: 'number', defaultValue: 12 } } },
    },
    characters,
    beliefs,
    scene: { present, focus: 'item' },
    intent: { include: ['shared'] },
    wording: { propertyNames: { weight: '重さ' } },
  }
}

describe('Wave 3B: 4+ scaling and hearsay/lie/mishearing', { timeout: 30_000 }, () => {
  it.each([4, 6, 8])('S-2/S-3/S-5: scales to %d people under 1s deterministically and passes runtime checks', (count) => {
    const premise = makeNPeoplePremise(count)
    const t0 = performance.now()
    const run1 = generateStory(premise)
    const elapsedMs = performance.now() - t0
    const run2 = generateStory(premise)

    expect(elapsedMs).toBeLessThan(1000)
    expect(run1).toEqual(run2)
    expect(run1.derivation.searchMode).toBe('bounded')
    expect(run1.derivation.mainLine.length).toBeGreaterThan(0)

    clearSessionCaches()
    loadModel(structuredClone(run1.model))
    const check = checkModel(run1.model)
    expect(check.missingTargets).toEqual([])
    expect(check.stuck).toEqual([])
    expect(check.unresolvedRefs).toEqual([])
    expect(check.errors).toEqual([])

    let session = startSession(run1.model)
    for (const step of run1.derivation.mainLine) {
      expect(session.nodeId).toBe(step.from)
      const choiceId = step.action.key.replace(/[:>]/g, '_')
      expect(getAvailableChoices(session, run1.model).map((c) => c.id)).toContain(choiceId)
      session = applyChoice(session, run1.model, choiceId)
      expect(session.nodeId).toBe(step.to)
      if (step.action.kind === 'look' || step.action.kind === 'relook') {
        const event = session.events[step.action.eventId!]
        expect(Boolean(event)).toBe(step.action.perception!.noticed)
      }
    }
    expect(getAvailableChoices(session, run1.model)).toEqual([])
  })

  it('S-4: bounded mode approximates exact ending shares within 5% and hits intent', () => {
    const premise = readPremise('cheeseburger-weight-hearsay')
    const exact = generateStory(premise, { searchMode: 'exact' })
    const bounded = generateStory(premise, { searchMode: 'bounded', rollouts: 3000 })
    expect(bounded.derivation.searchMode).toBe('bounded')
    for (const e of exact.derivation.endings) {
      const approx = bounded.derivation.endings.find((x) => x.ending === e.ending)?.probability ?? 0
      expect(Math.abs(approx - e.probability)).toBeLessThanOrEqual(0.05)
    }
    const beats = bounded.derivation.mainLine.map((s) => s.action.result)
    expect(beats).toEqual(expect.arrayContaining(['realized', 'dissolved']))
  })

  it('C-2: hearsay relays hop-2 accounts with decay and prioritizes direct hearing', () => {
    const makeHearsay = (decay: number): StoryPremise => ({
      title: '又聞き',
      entities: { obj: { id: 'obj', name: '計測器', properties: { level: { key: 'level', type: 'number', defaultValue: 120 } } } },
      characters: {
        a: { id: 'a', name: 'A', knowledgeProfiles: [{ domain: 'd', accuracy: 0.9, tolerance: 0.05 }] },
        b: { id: 'b', name: 'B', knowledgeProfiles: [{ domain: 'd', accuracy: 0.5, tolerance: 0.08 }] },
        c: { id: 'c', name: 'C', knowledgeProfiles: [{ domain: 'd', accuracy: 0.9, tolerance: 0.05 }] },
      },
      beliefs: [
        { character: 'a', entity: 'obj', domain: 'd', expectations: { level: 100 } },
        { character: 'b', entity: 'obj', domain: 'd', expectations: { level: 115 } },
        { character: 'c', entity: 'obj', domain: 'd', expectations: { level: 118 } },
      ],
      scene: { present: ['a', 'b', 'c'], focus: 'obj' },
      intent: { include: ['relayed', 'realized'] },
      communication: { hearsay: { enabled: true, decay, maxHops: 2 } },
    })
    const lowDecay = generateStory(makeHearsay(0.1))
    const highDecay = generateStory(makeHearsay(0.9))
    expect(lowDecay.derivation.warnings).toEqual([])
    expect(lowDecay.derivation.mainLine.some((s) => s.action.relayed)).toBe(true)
    const relayedFacts = (d: typeof lowDecay.derivation) =>
      Object.values(d.scenes).flatMap((sc) => sc.options).filter((o) => (o.perception?.relayedFrom?.length ?? 0) > 0)
    const fLow = relayedFacts(lowDecay.derivation).find((o) => o.actor === 'b' && o.perception?.heardFrom?.includes('c'))
    const fHigh = relayedFacts(highDecay.derivation).find((o) => o.actor === 'b' && o.perception?.heardFrom?.includes('c'))
    expect(fLow).toBeDefined()
    expect(fHigh).toBeDefined()
    expect(fHigh!.perception!.expected).toBeGreaterThan(fLow!.perception!.expected)
  })

  it('C-3: lies support conceal/exaggerate/defaultMode and flip relook outcomes', () => {
    const concealPremise: StoryPremise = {
      title: '隠蔽の嘘',
      entities: { box: { id: 'box', name: '箱', properties: { weight: { key: 'weight', type: 'number', defaultValue: 100 } } } },
      characters: {
        a: { id: 'a', name: 'A', knowledgeProfiles: [{ domain: 'd', accuracy: 0.9, tolerance: 0.05 }] },
        b: { id: 'b', name: 'B', knowledgeProfiles: [{ domain: 'd', accuracy: 0.4, tolerance: 0.25 }] },
      },
      beliefs: [
        { character: 'a', entity: 'box', domain: 'd', expectations: { weight: 60 } },
        { character: 'b', entity: 'box', domain: 'd', expectations: { weight: 70 } },
      ],
      scene: { present: ['a', 'b'], focus: 'box' },
      intent: { include: ['lied', 'dissolved'] },
      communication: {
        lies: {
          enabled: true,
          rules: [{ character: 'a', mode: 'conceal', tendency: 0.8 }],
        },
      },
    }
    const conceal = generateStory(concealPremise)
    expect(conceal.derivation.mainLine.some((s) => s.action.kind === 'lie')).toBe(true)
    expect(conceal.derivation.mainLine.some((s) => s.action.result === 'dissolved')).toBe(true)
    const lieOption = conceal.derivation.mainLine.flatMap((s) => s.options).find((o) => o.kind === 'lie')
    expect(lieOption).toBeDefined()
    expect(explainAction(concealPremise, lieOption!).label).toContain('嘘をつく')

    const defaultModePremise: StoryPremise = {
      ...concealPremise,
      beliefs: [
        { character: 'a', entity: 'box', domain: 'd', expectations: { weight: 60 } },
        { character: 'b', entity: 'box', domain: 'd', expectations: { weight: 95 } },
      ],
      intent: { include: ['lied', 'realized'] },
      communication: {
        lies: { enabled: true, defaultMode: 'exaggerate', defaultTendency: 0.7 },
      },
    }
    const exag = generateStory(defaultModePremise)
    expect(exag.derivation.mainLine.some((s) => s.action.kind === 'lie' && s.action.lieMode === 'exaggerate')).toBe(true)
    expect(exag.derivation.mainLine.some((s) => s.action.result === 'realized')).toBe(true)
  })

  it('C-4: mishearing scales with 1-accuracy, never triggers at accuracy=1, and shifts perception', () => {
    const perfectListener: StoryPremise = {
      title: '聞き違いなし',
      entities: { p: { id: 'p', name: '瓶', properties: { mass: { key: 'mass', type: 'number', defaultValue: 100 } } } },
      characters: {
        a: { id: 'a', name: 'A', knowledgeProfiles: [{ domain: 'd', accuracy: 0.9, tolerance: 0.05 }] },
        b: { id: 'b', name: 'B', knowledgeProfiles: [{ domain: 'd', accuracy: 1.0, tolerance: 0.1 }] },
      },
      beliefs: [
        { character: 'a', entity: 'p', domain: 'd', expectations: { mass: 70 } },
        { character: 'b', entity: 'p', domain: 'd', expectations: { mass: 100 } },
      ],
      scene: { present: ['a', 'b'], focus: 'p' },
      communication: { mishearing: { enabled: true, rate: 0.8, shiftFactor: 0.5 } },
    }
    const noMishear = generateStory(perfectListener)
    const allOpts = Object.values(noMishear.derivation.scenes).flatMap((s) => s.options)
    expect(allOpts.some((o) => o.misheard)).toBe(false)

    const fallibleListener: StoryPremise = {
      ...perfectListener,
      characters: {
        ...perfectListener.characters,
        b: { id: 'b', name: 'B', knowledgeProfiles: [{ domain: 'd', accuracy: 0.2, tolerance: 0.1 }] },
      },
      beliefs: [
        { character: 'a', entity: 'p', domain: 'd', expectations: { mass: 90 } },
        { character: 'b', entity: 'p', domain: 'd', expectations: { mass: 100 } },
      ],
      intent: { include: ['misheard', 'realized'] },
    }
    const misheardRes = generateStory(fallibleListener)
    expect(misheardRes.derivation.mainLine.some((s) => s.action.misheard)).toBe(true)
    expect(misheardRes.derivation.mainLine.some((s) => (s.action.perception?.misheardFrom?.length ?? 0) > 0)).toBe(true)
    expect(misheardRes.derivation.mainLine.some((s) => s.action.result === 'realized')).toBe(true)
  })

  it('C-5: combined 4-person + hearsay + lies + mishearing generates valid, replayable model', () => {
    const combined: StoryPremise = {
      ...makeNPeoplePremise(4),
      intent: { include: ['lied', 'misheard'] },
      communication: {
        hearsay: { enabled: true, decay: 0.5, maxHops: 2 },
        lies: { enabled: true, defaultMode: 'conceal', defaultTendency: 0.4 },
        mishearing: { enabled: true, rate: 0.6, shiftFactor: 0.3 },
      },
    }
    const res = generateStory(combined)
    expect(res.derivation.searchMode).toBe('bounded')
    clearSessionCaches()
    loadModel(structuredClone(res.model))
    const check = checkModel(res.model)
    expect(check.missingTargets).toEqual([])
    expect(check.stuck).toEqual([])
    expect(check.unresolvedRefs).toEqual([])
    expect(check.errors).toEqual([])
  })

  it('C-6: committed harbor-bell-rumor sample generates cleanly, matches committed model, and replays to ending', () => {
    const premise = readPremise('harbor-bell-rumor')
    const generated = generateStory(premise)
    const committed = JSON.parse(fs.readFileSync(path.join(repoRoot, 'models/generated/harbor-bell-rumor.json'), 'utf-8'))
    expect(generated.derivation.searchMode).toBe('bounded')
    expect(generated.derivation.warnings).toEqual([])
    expect(generated.model).toEqual(committed)

    clearSessionCaches()
    loadModel(structuredClone(generated.model))
    const check = checkModel(generated.model)
    expect(check.missingTargets).toEqual([])
    expect(check.stuck).toEqual([])
    expect(check.unresolvedRefs).toEqual([])
    expect(check.errors).toEqual([])

    let session = startSession(generated.model)
    for (const step of generated.derivation.mainLine) {
      const choiceId = step.action.key.replace(/[:>]/g, '_')
      expect(getAvailableChoices(session, generated.model).map((c) => c.id)).toContain(choiceId)
      session = applyChoice(session, generated.model, choiceId)
    }
    expect(getAvailableChoices(session, generated.model)).toEqual([])
  })
})
