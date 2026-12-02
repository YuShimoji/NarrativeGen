import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateStory } from '@narrativegen/engine-ts/browser'
import * as edit from '../src/edit.js'
import { makeMultiPremise, makePremise, readPremiseFile } from '../src/premise-form.js'

const base = () => ({
  modelType: 'adventure-playthrough',
  startNode: 'a',
  flags: { lit: false },
  nodes: {
    a: { id: 'a', text: 'start', choices: [{ id: 'go', text: 'Go', target: 'b', conditions: [{ type: 'flag', key: 'lit', value: true }] }] },
    b: { id: 'b', text: 'end' },
  },
})

test('text, speaker and choice fields change only what was edited', () => {
  const m = base()
  edit.setNodeText(m, 'a', 'new text')
  edit.setNodeSpeaker(m, 'a', 'Mira')
  edit.setChoiceText(m, 'a', 'go', 'Walk')
  assert.equal(m.nodes.a.text, 'new text')
  assert.equal(m.nodes.a.speaker, 'Mira')
  assert.equal(m.nodes.a.choices[0].text, 'Walk')
  edit.setNodeSpeaker(m, 'a', '')
  assert.equal('speaker' in m.nodes.a, false)
  assert.deepEqual(Object.keys(m.nodes.a), ['id', 'text', 'choices'])
})

test('new scenes and choices get unused ids, targets must exist', () => {
  const m = base()
  const scene = edit.addNode(m)
  assert.equal(scene, 'scene_1')
  assert.deepEqual(m.nodes.scene_1, { id: 'scene_1', text: '', choices: [] })
  const c = edit.addChoice(m, 'b', { target: scene })
  assert.equal(c, 'choice_1')
  assert.equal(m.nodes.b.choices[0].target, 'scene_1')
  assert.throws(() => edit.setChoiceTarget(m, 'a', 'go', 'nowhere'))
  edit.removeChoice(m, 'b', c)
  assert.deepEqual(m.nodes.b.choices, [])
})

test('conditions and effects are added, replaced and removed; empty lists disappear', () => {
  const m = base()
  edit.setRule(m, 'a', 'go', 'conditions', 0, { type: 'flag', key: 'lit', value: false })
  assert.equal(m.nodes.a.choices[0].conditions[0].value, false)
  edit.removeRule(m, 'a', 'go', 'conditions', 0)
  assert.equal('conditions' in m.nodes.a.choices[0], false)
  edit.addRule(m, 'a', 'go', 'effects', edit.EFFECT_KINDS.setFlag.make('lit'))
  assert.deepEqual(m.nodes.a.choices[0].effects, [{ type: 'setFlag', key: 'lit', value: true }])
})

test('known keys collect what the model already uses', () => {
  const m = base()
  m.nodes.b.choices = [{ id: 'x', text: 'x', target: 'a', effects: [{ type: 'createEvent', id: 'event_door', name: 'Door' }] }]
  const keys = edit.knownKeys(m)
  assert.deepEqual(keys.flag, ['lit'])
  assert.deepEqual(keys.event, ['event_door'])
  assert.equal(edit.keyKind({ type: 'knowledgeRule' }), null)
})

const knowing = () => ({
  ...base(),
  entities: {
    thing: { id: 'thing', name: 'Thing', properties: { weight: { key: 'weight', type: 'number', defaultValue: 10 } } },
    child: { id: 'child', name: 'Child', parentEntity: 'thing', properties: { color: { key: 'color', type: 'string', defaultValue: 'red' } } },
  },
  characters: { mira: { id: 'mira', name: 'Mira', knowledgeProfiles: [{ domain: 'craft', accuracy: 0.8, tolerance: 0.1 }] } },
})

test('paths set, push and remove; a lone not and an empty choice list disappear', () => {
  const m = base()
  edit.setAt(m, ['nodes', 'a', 'choices', 0, 'conditions', 0, 'key'], 'dark')
  assert.equal(m.nodes.a.choices[0].conditions[0].key, 'dark')
  const i = edit.pushAt(m, ['nodes', 'a', 'choices', 0, 'conditions'], edit.newRule(m, 'conditions', 'not'))
  assert.equal(m.nodes.a.choices[0].conditions[i].type, 'not')
  edit.removeAt(m, ['nodes', 'a', 'choices', 0, 'conditions', i, 'condition'])
  assert.equal(m.nodes.a.choices[0].conditions.length, 1)
  edit.removeAt(m, ['nodes', 'a', 'choices', 0, 'conditions', 0])
  assert.equal('conditions' in m.nodes.a.choices[0], false)
})

test('knowledge rules and perception start from the model own characters and numeric properties', () => {
  const m = knowing()
  assert.deepEqual(edit.numericProperties(m, 'child'), ['weight'])
  const cond = edit.newRule(m, 'conditions', 'knowledgeRule')
  assert.equal(cond.rule, 'rule_1')
  assert.deepEqual(m.knowledgeRules.rule_1, { character: 'mira', entity: 'thing', domain: 'craft', expectations: { weight: 10 } })
  const fx = edit.newRule(m, 'effects', 'perceiveEntity')
  assert.equal(fx.eventId, 'event_mira_perceives_thing')
  const pi = edit.addPerceptionPolicy(m, 'b')
  assert.equal(m.perceptionPolicies[pi].trigger.node, 'b')
  assert.equal(edit.usesOf(m, 'character', 'mira'), 2)
  assert.equal(edit.usesOf(m, 'entity', 'thing'), 3) // rule, policy, and child's parentEntity
  assert.throws(() => edit.addEntityProperty(m, 'thing', 'weight'))
  edit.addEntityProperty(m, 'thing', 'age', 'number')
  assert.equal(m.entities.thing.properties.age.defaultValue, 0)
})

test('renaming a scene follows every reference; deleting removes what led to it', () => {
  const m = base()
  m.perceptionPolicies = [{ id: 'p', trigger: { node: 'b' }, character: 'c', entity: 'e', domain: 'd', expectations: {} }]
  edit.renameNode(m, 'b', 'finale')
  assert.deepEqual(Object.keys(m.nodes), ['a', 'finale'])
  assert.equal(m.nodes.a.choices[0].target, 'finale')
  assert.equal(m.perceptionPolicies[0].trigger.node, 'finale')
  assert.throws(() => edit.renameNode(m, 'a', 'finale'))
  const refs = edit.nodeReferences(m, 'finale')
  assert.equal(refs.choices.length, 1)
  edit.deleteNode(m, 'finale')
  assert.deepEqual(m.nodes.a.choices, [])
  assert.equal('perceptionPolicies' in m, false)
  assert.throws(() => edit.deleteNode(m, 'a'))
})

test('lexicon slots, conversation templates, snippets, and multi-stage premise builder work cleanly', () => {
  const m = base()
  m.entities = { stone: { id: 'stone', name: '砂岩', properties: { grade: { key: 'grade', type: 'number', defaultValue: 3 } } } }

  const key = edit.addLexiconSlot(m, 'air')
  assert.equal(key, 'air')
  edit.setLexiconSlotVariants(m, 'air', ['乾いた風', '砂混じりの突風'])
  edit.renameLexiconSlot(m, 'air', 'breeze')
  assert.deepEqual(m.paraphraseLexicon.breeze, ['乾いた風', '砂混じりの突風'])

  const ti = edit.addConversationTemplate(m, '{@breeze}')
  assert.equal(m.conversationTemplates[ti].text, '{@breeze}')

  const snippets = edit.textSnippets(m)
  assert.ok(snippets.entityProps.some((s) => s.text === '[stone~]'))
  assert.ok(snippets.lexicon.some((s) => s.text === '{@breeze}'))

  edit.removeLexiconSlot(m, 'breeze')
  assert.equal('paraphraseLexicon' in m, false)

  const single = makePremise({
    title: 'Single',
    thing: '石',
    property: '重さ',
    actual: 10,
    people: [{ id: 'person_1', name: 'A', domain: 'd', accuracy: 0.8, tolerance: 0.1, expected: 5 }],
  })
  assert.equal('stages' in single, false)

  const multi = makeMultiPremise({
    title: 'Multi',
    thing: '風速計',
    property: '風速',
    actual: 14,
    people: [{ id: 'person_1', name: 'レン', domain: 'geo', accuracy: 0.9, tolerance: 0.15, expected: 6 }],
    environmentName: '砂岩峡谷',
    environmentKey: 'humidity',
    environmentValue: '0.2',
    lexiconKey: 'air_feel',
    lexiconVariants: ['乾いた風', '突風'],
    firstArchetype: 'hazard',
    nextArchetype: 'exchange',
    nextThing: '砂岩層',
    nextProperty: '風化',
    nextActual: 18,
  })
  assert.equal(multi.stages.length, 2)
  assert.equal(multi.stages[0].archetype, 'hazard')
  assert.equal(multi.stages[1].archetype, 'exchange')
  assert.equal(multi.environment.humidity, 0.2)
  assert.deepEqual(multi.paraphraseLexicon.air_feel, ['乾いた風', '突風'])

  const rebuiltInitial = edit.rebuildSkeletonFromPremise(multi, { entities: multi.entities, paraphraseLexicon: multi.paraphraseLexicon })
  const authoredModel = structuredClone(rebuiltInitial.model)
  edit.setLexiconSlotVariants(authoredModel, 'air_feel', ['作者が書いた風の表現'])
  edit.addConversationTemplate(authoredModel, '追記: {@air_feel}')
  authoredModel.entities.thing.description = '再生成で残る説明'

  const nextPremise = structuredClone(multi)
  nextPremise.entities.thing.properties.value.defaultValue = 20
  const rebuilt = edit.rebuildSkeletonFromPremise(nextPremise, authoredModel, { stripLabels: true })
  assert.equal(rebuilt.model.entities.thing.properties.value.defaultValue, 20)
  assert.deepEqual(rebuilt.model.paraphraseLexicon.air_feel, ['作者が書いた風の表現'])
  assert.equal(rebuilt.model.conversationTemplates.length, 1)
  assert.equal(rebuilt.model.entities.thing.description, '再生成で残る説明')
})

test('readPremiseFile round-trips single-stage and multi-stage premises and rejects invalid shapes', () => {
  const singleInput = {
    title: 'Single',
    thing: '石',
    property: '重さ',
    actual: 10,
    people: [{ id: 'person_1', name: 'A', domain: 'd', accuracy: 0.8, tolerance: 0.1, expected: 5 }],
    include: ['noticed'],
    ending: 'verified',
  }
  const single = makePremise(singleInput)
  const parsedSingle = readPremiseFile(single)
  assert.equal(parsedSingle.world, null)
  assert.deepEqual(makePremise(parsedSingle), single)

  const multiInput = {
    title: 'Multi',
    thing: '風速計',
    property: '風速',
    actual: 14,
    people: [
      { id: 'person_1', name: 'レン', domain: 'geo', accuracy: 0.9, tolerance: 0.15, expected: 6 },
      { id: 'person_2', name: 'ミナ', domain: 'general', accuracy: 0.5, tolerance: 0.25, expected: 13 },
    ],
    include: ['heard'],
    ending: 'faded',
    environmentName: '砂岩峡谷',
    environmentKey: 'humidity',
    environmentValue: '0.2',
    lexiconKey: 'air_feel',
    lexiconVariants: ['乾いた風', '突風'],
    firstArchetype: 'hazard',
    nextArchetype: 'exchange',
    nextThing: '砂岩層',
    nextProperty: '風化',
    nextActual: 18,
    continueOn: 'faded',
  }
  const multi = makeMultiPremise(multiInput)
  const parsedMulti = readPremiseFile(multi)
  assert.ok(parsedMulti.world)
  assert.deepEqual(makeMultiPremise({ ...parsedMulti, ...parsedMulti.world }), multi)

  const minimalMulti = makeMultiPremise({
    title: 'MinimalMulti',
    thing: '橋',
    property: '幅',
    actual: 4,
    people: [{ id: 'person_1', name: '調査員', domain: 'field', accuracy: 0.7, tolerance: 0.1, expected: 3 }],
    nextThing: '対岸',
    nextProperty: '幅',
    nextActual: 5,
  })
  const parsedMinimal = readPremiseFile(minimalMulti)
  assert.deepEqual(makeMultiPremise({ ...parsedMinimal, ...parsedMinimal.world }), minimalMulti)

  const extraProp = structuredClone(multi)
  extraProp.unknown = true
  assert.throws(() => readPremiseFile(extraProp))

  const threeStages = structuredClone(multi)
  threeStages.stages.push({ id: 'stage_3', focus: 'next_thing', present: ['person_1'] })
  assert.throws(() => readPremiseFile(threeStages))

  const badArchetype = structuredClone(multi)
  badArchetype.stages[0].archetype = 'unknown'
  assert.throws(() => readPremiseFile(badArchetype))

  assert.throws(() => readPremiseFile({
    title: 'External',
    entities: { other: { id: 'other', name: 'X', properties: { weight: { key: 'weight', type: 'number', defaultValue: 1 } } } },
    characters: {},
    beliefs: [],
    scene: { focus: 'other', present: [] },
    wording: { propertyNames: { weight: '重さ' } },
  }))
})

test('timeWindow, modifyVariable, renameEntityProperty, and per-person nextExpected work cleanly', () => {
  const m = knowing()
  m.variables = { score: 10 }
  const tw = edit.newRule(m, 'conditions', 'timeWindow')
  assert.deepEqual(tw, { type: 'timeWindow', start: 0, end: 5 })
  const mv = edit.newRule(m, 'effects', 'modifyVariable')
  assert.deepEqual(mv, { type: 'modifyVariable', key: 'score', op: '+', value: 1 })
  assert.equal(edit.keyKind(mv), 'variable')

  // Add shadowing child and inherited child to verify renameEntityProperty scope
  m.entities.shadowChild = {
    id: 'shadowChild',
    name: 'Shadow',
    parentEntity: 'thing',
    properties: { weight: { key: 'weight', type: 'number', defaultValue: 99 } },
  }
  m.knowledgeRules = {
    r1: { character: 'mira', entity: 'thing', domain: 'craft', expectations: { weight: 10 } },
    r2: { character: 'mira', entity: 'child', domain: 'craft', expectations: { weight: 12 } },
    r3: { character: 'mira', entity: 'shadowChild', domain: 'craft', expectations: { weight: 99 } },
  }
  m.perceptionPolicies = [
    { id: 'p1', trigger: { node: 'a' }, character: 'mira', entity: 'child', domain: 'craft', expectations: { weight: 12 } },
  ]
  m.nodes.a.text = '重さ [thing.weight] / 子 [child.weight] / 影 [shadowChild.weight] / [thing.weight_extra]'
  m.nodes.a.choices[0].text = '見る [thing.weight]'
  m.nodes.a.choices[0].conditions.push({
    type: 'and',
    conditions: [
      { type: 'property', entity: 'thing', key: 'weight', op: '>=', value: 5 },
      { type: 'not', condition: { type: 'property', entity: 'child', key: 'weight', op: '==', value: 0 } },
      { type: 'property', entity: 'shadowChild', key: 'weight', op: '==', value: 99 },
    ],
  })
  m.nodes.a.choices[0].effects = [
    { type: 'perceiveEntity', character: 'mira', entity: 'thing', domain: 'craft', expectations: { weight: 10 } },
  ]
  m.conversationTemplates = [
    {
      id: 't1',
      trigger: { sessionConditions: [{ type: 'property', entity: 'child', key: 'weight', op: '>', value: 1 }] },
      text: 'tpl [child.weight]',
    },
  ]

  edit.renameEntityProperty(m, 'thing', 'weight', 'mass')
  assert.equal('mass' in m.entities.thing.properties, true)
  assert.equal('weight' in m.entities.thing.properties, false)
  assert.equal(m.entities.thing.properties.mass.key, 'mass')
  assert.equal(m.entities.shadowChild.properties.weight.defaultValue, 99)
  assert.equal(m.knowledgeRules.r1.expectations.mass, 10)
  assert.equal(m.knowledgeRules.r2.expectations.mass, 12)
  assert.equal(m.knowledgeRules.r3.expectations.weight, 99)
  assert.equal(m.perceptionPolicies[0].expectations.mass, 12)
  assert.equal(m.nodes.a.choices[0].effects[0].expectations.mass, 10)
  assert.equal(m.nodes.a.text, '重さ [thing.mass] / 子 [child.mass] / 影 [shadowChild.weight] / [thing.weight_extra]')
  assert.equal(m.nodes.a.choices[0].text, '見る [thing.mass]')
  assert.equal(m.nodes.a.choices[0].conditions[1].conditions[0].key, 'mass')
  assert.equal(m.nodes.a.choices[0].conditions[1].conditions[1].condition.key, 'mass')
  assert.equal(m.nodes.a.choices[0].conditions[1].conditions[2].key, 'weight')
  assert.equal(m.conversationTemplates[0].trigger.sessionConditions[0].key, 'mass')
  assert.equal(m.conversationTemplates[0].text, 'tpl [child.mass]')

  const staged = makeMultiPremise({
    title: 'StageExpect',
    thing: '橋',
    property: '長さ',
    actual: 10,
    people: [
      { id: 'person_1', name: 'A', domain: 'd', accuracy: 0.9, tolerance: 0.1, expected: 10, nextExpected: 50 },
      { id: 'person_2', name: 'B', domain: 'd', accuracy: 0.6, tolerance: 0.2, expected: 12 },
    ],
    nextThing: '谷',
    nextProperty: '深さ',
    nextActual: 80,
  })
  const parsedStaged = readPremiseFile(staged)
  assert.equal(parsedStaged.people[0].nextExpected, 50)
  assert.equal(parsedStaged.people[1].nextExpected, undefined)
  assert.deepEqual(makeMultiPremise({ ...parsedStaged, ...parsedStaged.world }), staged)
})

test('Wave 3B: communication round-trip and 4-person bounded story generation', () => {
  const comm = {
    hearsay: { enabled: true, decay: 0.4, maxHops: 2 },
    lies: { enabled: true, defaultMode: 'conceal', defaultTendency: 0.5 },
    mishearing: { enabled: true, rate: 0.4, shiftFactor: 0.2 },
  }
  const single = makePremise({
    title: 'CommSingle',
    thing: '壺',
    property: '重さ',
    actual: 120,
    people: [
      { id: 'person_1', name: 'P1', domain: 'craft', accuracy: 0.85, tolerance: 0.1, expected: 100 },
      { id: 'person_2', name: 'P2', domain: 'craft', accuracy: 0.7, tolerance: 0.15, expected: 100 },
    ],
    include: ['relayed', 'lied', 'misheard'],
    communication: comm,
  })
  const parsedSingle = readPremiseFile(single)
  assert.deepEqual(parsedSingle.communication, comm)
  assert.deepEqual(makePremise(parsedSingle), single)

  const multi = makeMultiPremise({
    title: 'CommMulti',
    thing: '壺',
    property: '重さ',
    actual: 120,
    people: [
      { id: 'person_1', name: 'P1', domain: 'craft', accuracy: 0.85, tolerance: 0.1, expected: 100 },
      { id: 'person_2', name: 'P2', domain: 'craft', accuracy: 0.7, tolerance: 0.15, expected: 100 },
    ],
    communication: comm,
    nextThing: '蓋',
    nextActual: 15,
  })
  const parsedMulti = readPremiseFile(multi)
  assert.deepEqual(parsedMulti.communication, comm)
  assert.deepEqual(makeMultiPremise({ ...parsedMulti, ...parsedMulti.world }), multi)

  const disabled = makePremise({
    title: 'NoComm',
    thing: '箱',
    property: '幅',
    actual: 30,
    people: [{ id: 'person_1', name: 'P1', domain: 'd', accuracy: 0.9, tolerance: 0.1, expected: 20 }],
    communication: { hearsay: { enabled: false }, lies: { enabled: false }, mishearing: { enabled: false } },
  })
  assert.equal('communication' in disabled, false)

  const fourPeople = makePremise({
    title: 'FourBounded',
    thing: '鐘',
    property: '重さ',
    actual: 200,
    people: [
      { id: 'person_1', name: 'P1', domain: 'd', accuracy: 0.9, tolerance: 0.05, expected: 100 },
      { id: 'person_2', name: 'P2', domain: 'd', accuracy: 0.8, tolerance: 0.1, expected: 100 },
      { id: 'person_3', name: 'P3', domain: 'd', accuracy: 0.7, tolerance: 0.15, expected: 100 },
      { id: 'person_4', name: 'P4', domain: 'd', accuracy: 0.6, tolerance: 0.2, expected: 100 },
    ],
    communication: comm,
  })
  const { derivation, model } = generateStory(fourPeople)
  assert.equal(derivation.searchMode, 'bounded')
  assert.ok(derivation.endings.length > 0)
  assert.ok(model.nodes[model.startNode])
})
