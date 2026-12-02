export const customFocus = 'thing'
export const customProperty = 'value'

export const stageArchetypes = ['anomaly', 'hazard', 'exchange', 'inquiry']
const ARCHETYPE_LABEL = {
  anomaly: '違和感の検証',
  hazard: '危険の突破',
  exchange: '条件の交渉',
  inquiry: '証言の聞き込み',
}
export function archetypeLabel(archetype) {
  return ARCHETYPE_LABEL[archetype] ?? archetype
}

export const intentBeats = [
  'noticed', 'missed', 'heard', 'shared', 'disagreement', 'letGo',
  'verified', 'asked', 'realized', 'dissolved', 'confirmed', 'unmoved',
]
export const intentEndings = ['verified', 'faded', 'nothing']

export function makePremise({ title, thing, property, actual, people, include = [], ending, archetype }) {
  const premise = {
    title: title || `${thing}の${property}`,
    entities: { [customFocus]: {
      id: customFocus,
      name: thing,
      properties: { [customProperty]: { key: customProperty, type: 'number', defaultValue: actual } },
    } },
    characters: {},
    beliefs: [],
    scene: {
      ...(archetype && archetype !== 'anomaly' ? { archetype } : {}),
      focus: customFocus,
      present: [],
    },
    wording: { propertyNames: { [customProperty]: property } },
  }
  for (const { id, name, domain, accuracy, tolerance, expected } of people) {
    premise.characters[id] = { id, name, knowledgeProfiles: [{ domain, accuracy, tolerance }] }
    premise.beliefs.push({ character: id, entity: customFocus, domain, expectations: { [customProperty]: expected } })
    premise.scene.present.push(id)
  }
  if (include.length || ending) {
    premise.intent = { ...(include.length ? { include } : {}), ...(ending ? { ending } : {}) }
  }
  return premise
}

/** Build a multi-stage premise with optional world environment and paraphrase lexicon. */
export function makeMultiPremise({
  title,
  thing,
  property,
  actual,
  people,
  include = [],
  ending,
  environmentName,
  environmentKey,
  environmentValue,
  lexiconKey,
  lexiconVariants = [],
  firstArchetype = 'anomaly',
  nextArchetype = 'anomaly',
  nextStageId = 'stage_2',
  nextThing,
  nextProperty,
  nextActual,
  continueOn = 'verified',
}) {
  const premise = makePremise({ title, thing, property, actual, people, include, ending })
  const present = premise.scene.present
  if (environmentKey) {
    const num = Number(environmentValue)
    const isNum = environmentValue !== '' && environmentValue !== undefined && Number.isFinite(num)
    premise.environment = {
      ...(environmentName ? { region_name: environmentName } : {}),
      [environmentKey]: isNum ? num : String(environmentValue ?? ''),
    }
  } else if (environmentName) {
    premise.environment = { region_name: environmentName }
  }
  const cleanVariants = lexiconVariants.map((v) => String(v).trim()).filter(Boolean)
  if (lexiconKey && cleanVariants.length) {
    premise.paraphraseLexicon = { [lexiconKey]: cleanVariants }
  }
  const nextPropKey = nextProperty && nextProperty !== property ? 'next_value' : customProperty
  const secondThing = nextThing || `${thing}の次地点`
  const secondActual = Number.isFinite(nextActual) ? nextActual : actual
  premise.entities.next_thing = {
    id: 'next_thing',
    name: secondThing,
    properties: { [nextPropKey]: { key: nextPropKey, type: 'number', defaultValue: secondActual } },
    description: `${secondThing}の詳細な観測対象。`,
  }
  if (nextPropKey !== customProperty) {
    premise.wording.propertyNames[nextPropKey] = nextProperty
  }
  for (const person of people) {
    const nextExpected = Number.isFinite(person.nextExpected) ? person.nextExpected : person.expected
    premise.beliefs.push({
      character: person.id,
      entity: 'next_thing',
      domain: person.domain,
      expectations: { [nextPropKey]: nextExpected },
    })
  }
  premise.stages = [
    {
      id: 'stage_1',
      ...(firstArchetype && firstArchetype !== 'anomaly' ? { archetype: firstArchetype } : {}),
      focus: customFocus,
      present: [...present],
      continueOn: [continueOn],
    },
    {
      id: nextStageId || 'stage_2',
      ...(nextArchetype && nextArchetype !== 'anomaly' ? { archetype: nextArchetype } : {}),
      focus: 'next_thing',
      present: [...present],
    },
  ]
  return premise
}

function orderedJson(value) {
  return JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : item)
}

/** Load only premises that this form can represent completely. */
export function readPremiseFile(premise) {
  const isText = (value) => typeof value === 'string' && value.length > 0 && value === value.trim()
  const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  const invalid = () => new Error('この画面で保存した前提ファイルを選んでください。')
  const ids = premise?.scene?.present
  const entity = premise?.entities?.[customFocus]
  const { title } = premise ?? {}
  const thing = entity?.name
  const property = premise?.wording?.propertyNames?.[customProperty]
  const actual = entity?.properties?.[customProperty]?.defaultValue
  const include = premise?.intent?.include ?? []
  const ending = premise?.intent?.ending
  if (![title, thing, property].every(isText) || !Number.isFinite(actual)
    || !Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length
    || !Array.isArray(premise.beliefs) || !Array.isArray(include)
    || include.some((beat) => !intentBeats.includes(beat)) || new Set(include).size !== include.length
    || (ending !== undefined && !intentEndings.includes(ending))) throw invalid()

  const people = ids.map((id) => {
    if (typeof id !== 'string' || !/^person_[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id.slice(7)))) throw invalid()
    const character = premise.characters?.[id]
    const name = character?.name
    const { domain, accuracy, tolerance } = character?.knowledgeProfiles?.[0] ?? {}
    const expected = premise.beliefs.find(
      (belief) => belief?.character === id && belief?.entity === customFocus,
    )?.expectations?.[customProperty]
    if (![name, domain].every(isText) || ![accuracy, tolerance, expected].every(Number.isFinite)
      || accuracy < 0 || accuracy > 1 || tolerance < 0) throw invalid()
    return { id, name, domain, accuracy, tolerance, expected }
  })
  const fields = { title, thing, property, actual, people, include, ending }

  if (!('stages' in premise)) {
    if (orderedJson(premise) !== orderedJson(makePremise(fields))) throw invalid()
    return { ...fields, world: null }
  }

  if (!Array.isArray(premise.stages) || premise.stages.length !== 2) throw invalid()
  const [stage1, stage2] = premise.stages
  if (stage1?.id !== 'stage_1' || stage1?.focus !== customFocus || stage2?.focus !== 'next_thing' || !isText(stage2?.id)) {
    throw invalid()
  }
  const firstArchetype = stage1.archetype ?? 'anomaly'
  const nextArchetype = stage2.archetype ?? 'anomaly'
  if (!stageArchetypes.includes(firstArchetype) || !stageArchetypes.includes(nextArchetype)) throw invalid()
  const continueOn = Array.isArray(stage1.continueOn) && stage1.continueOn.length === 1 ? stage1.continueOn[0] : null
  if (continueOn !== 'verified' && continueOn !== 'faded') throw invalid()

  const nextEntity = premise.entities?.next_thing
  if (!nextEntity || !isText(nextEntity.name)) throw invalid()
  const nextPropKey = nextEntity.properties && 'next_value' in nextEntity.properties ? 'next_value' : customProperty
  const nextActual = nextEntity.properties?.[nextPropKey]?.defaultValue
  if (!Number.isFinite(nextActual)) throw invalid()
  const nextProperty = nextPropKey === 'next_value' ? premise.wording?.propertyNames?.next_value : ''
  if (nextPropKey === 'next_value' && (!isText(nextProperty) || nextProperty === property)) throw invalid()

  let environmentName = ''
  let environmentKey = ''
  let environmentValue = ''
  if ('environment' in premise) {
    if (!isPlainObject(premise.environment)) throw invalid()
    environmentName = typeof premise.environment.region_name === 'string' ? premise.environment.region_name : ''
    const otherEnvKeys = Object.keys(premise.environment).filter((k) => k !== 'region_name')
    if (otherEnvKeys.length > 1) throw invalid()
    environmentKey = otherEnvKeys[0] ?? ''
    environmentValue = environmentKey ? String(premise.environment[environmentKey] ?? '') : ''
  }

  let lexiconKey = ''
  let lexiconVariants = []
  if ('paraphraseLexicon' in premise) {
    if (!isPlainObject(premise.paraphraseLexicon)) throw invalid()
    const lexKeys = Object.keys(premise.paraphraseLexicon)
    if (lexKeys.length > 1) throw invalid()
    lexiconKey = lexKeys[0] ?? ''
    lexiconVariants = lexiconKey && Array.isArray(premise.paraphraseLexicon[lexiconKey])
      ? premise.paraphraseLexicon[lexiconKey].map(String)
      : []
  }

  const peopleWithWorld = people.map((person) => {
    const nextExpected = premise.beliefs.find(
      (belief) => belief?.character === person.id && belief?.entity === 'next_thing',
    )?.expectations?.[nextPropKey]
    if (!Number.isFinite(nextExpected)) throw invalid()
    return nextExpected !== person.expected ? { ...person, nextExpected } : person
  })

  const world = {
    environmentName,
    environmentKey,
    environmentValue,
    lexiconKey,
    lexiconVariants,
    firstArchetype,
    nextArchetype,
    nextStageId: stage2.id,
    nextThing: nextEntity.name,
    nextProperty,
    nextActual,
    continueOn,
  }
  if (orderedJson(premise) !== orderedJson(makeMultiPremise({ ...fields, people: peopleWithWorld, ...world }))) throw invalid()
  return { ...fields, people: peopleWithWorld, world }
}
