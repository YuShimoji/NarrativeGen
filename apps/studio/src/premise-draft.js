import { beatLabel, endingLabel, explainAction, generateStory } from '@narrativegen/engine-ts/browser'
import sample from '../../../models/premises/cheeseburger-weight-hearsay.json'
import { esc, num } from './format.js'
import { archetypeLabel, customFocus, customProperty, intentBeats, intentEndings, makeMultiPremise, makePremise, readPremiseFile, stageArchetypes } from './premise-form.js'
import { downloadJson, openTrialTab } from './studio-files.js'

const form = document.getElementById('draft-form')
const status = document.getElementById('draft-status')
const output = document.getElementById('draft-output')
const personFields = document.getElementById('draft-person-fields')
const addPerson = document.getElementById('draft-add-person')
const newPremise = document.getElementById('draft-new')
const submit = document.getElementById('draft-submit')
const propertyField = document.getElementById('draft-property-field')
const titleField = document.getElementById('draft-title-field')
const title = form.elements.namedItem('story-title')
const intentField = document.getElementById('draft-intent')
const worldField = document.getElementById('draft-world')
const commField = document.getElementById('draft-comm')
const enableWorld = document.getElementById('draft-enable-world')
const intentEnding = document.getElementById('draft-intent-ending')
const savePremise = document.getElementById('draft-save-premise')
const openStory = document.getElementById('draft-open-story')
const premiseFile = document.getElementById('draft-premise-file')
const thingName = form.elements.namedItem('thing-name')
const propertyName = form.elements.namedItem('property-name')
const actualValue = form.elements.namedItem('actual')
const percent = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 2 })

const sampleResult = { premise: sample, story: generateStory(structuredClone(sample)), label: '見本' }
let firstTrial
let nextPerson = 0
let trialWorker
let latestTrial

document.getElementById('draft-beats').innerHTML = intentBeats.map((beat) =>
  `<label><input type="checkbox" name="intent-beat" value="${beat}" />${esc(beatLabel(beat))}</label>`).join('')
intentEnding.innerHTML = '<option value="">指定しない</option>' + intentEndings.map((ending) =>
  `<option value="${ending}">${esc(endingLabel(ending))}</option>`).join('')
const archetypeOptions = stageArchetypes.map((a) => `<option value="${a}">${esc(archetypeLabel(a))}</option>`).join('')
for (const selName of ['stage1-archetype', 'stage2-archetype']) {
  const sel = form.elements.namedItem(selName)
  if (sel) sel.innerHTML = archetypeOptions
}
const intentChecks = Array.from(form.querySelectorAll('input[name="intent-beat"]'))

function field(id, personLabel, key, label, value, attributes, className = '') {
  return `<label class="${className}">
    <span class="draft-field-label" aria-hidden="true">${label}</span>
    <input name="${esc(id)}-${key}" aria-label="${esc(personLabel)}の${label}" value="${esc(value)}" required ${attributes} />
  </label>`
}

function syncWorldVisibility() {
  const show = form.dataset.mode === 'custom' && enableWorld.checked
  form.dataset.world = show ? 'on' : ''
  const header = document.getElementById('draft-next-expected-label')
  if (header) header.hidden = !show
  for (const el of personFields.querySelectorAll('.draft-next-expected')) el.hidden = !show
}

function personRow(id, personLabel, values, custom = false) {
  const input = (key, label, attributes, className) =>
    field(id, personLabel, key, label, values[key] ?? '', attributes, className)
  const nextVal = values.nextExpected !== undefined && values.nextExpected !== values.expected ? values.nextExpected : ''
  return `<div class="draft-person" data-person-id="${esc(id)}" role="group" aria-label="${esc(personLabel)}">
    ${custom ? input('name', '名前', 'type="text"', 'draft-person-name') : `<strong>${esc(personLabel)}</strong>`}
    ${input('domain', '知識の分野', 'type="text"')}
    ${input('accuracy', '正確さ', 'type="number" min="0" max="1" step="any"')}
    ${input('tolerance', '許容幅', 'type="number" min="0" step="any"')}
    ${custom ? input('expected', '見込みの値', 'type="number" step="any"') : input('expected', '重さの見込み', 'type="number" min="0" step="any"')}
    ${custom ? `<label class="draft-next-expected" hidden><span class="draft-field-label" aria-hidden="true">第2段階の見込み</span><input name="${esc(id)}-next-expected" aria-label="${esc(personLabel)}の第2段階の見込み" value="${esc(nextVal)}" type="number" step="any" placeholder="第1段階と同じ" /></label>` : ''}
    ${custom ? `<button type="button" class="btn draft-remove-person" data-remove-person aria-label="${esc(personLabel)}を外す">外す</button>` : ''}
  </div>`
}

function appendPerson() {
  nextPerson += 1
  personFields.insertAdjacentHTML('beforeend', personRow(`person_${nextPerson}`, `人物${nextPerson}`, { domain: 'general' }, true))
  updateRemoveButtons()
  syncWorldVisibility()
  return personFields.lastElementChild
}

function updateRemoveButtons() {
  for (const button of personFields.querySelectorAll('[data-remove-person]')) {
    button.disabled = personFields.childElementCount === 1
  }
}

function readText(fields, key, label) {
  const text = fields.get(key)?.trim()
  if (!text) throw new Error(`${label}を入力してください。`)
  return text
}

function readSample(fields) {
  const premise = structuredClone(sample)
  const focus = premise.scene.focus
  premise.entities[focus].name = readText(fields, 'thing-name', '物の名前')
  premise.entities[focus].properties.weight.defaultValue = Number(fields.get('actual'))
  for (const belief of premise.beliefs.filter(({ entity }) => entity === focus)) {
    const { character: id } = belief
    const person = premise.characters[id]
    const profile = person.knowledgeProfiles.find(({ domain }) => domain === belief.domain)
    const domain = readText(fields, `${id}-domain`, `${person.name}の知識の分野`)
    Object.assign(profile, { domain, accuracy: Number(fields.get(`${id}-accuracy`)), tolerance: Number(fields.get(`${id}-tolerance`)) })
    belief.domain = domain
    belief.expectations.weight = Number(fields.get(`${id}-expected`))
  }
  return premise
}

function optionalFinite(raw, integer = false) {
  const trimmed = raw?.trim()
  if (!trimmed) return undefined
  const n = Number(trimmed)
  if (!Number.isFinite(n)) return undefined
  return integer ? Math.trunc(n) : n
}

function readCommunication(fields) {
  const hearsayEnabled = Boolean(fields.get('comm-hearsay'))
  const liesEnabled = Boolean(fields.get('comm-lies'))
  const mishearingEnabled = Boolean(fields.get('comm-mishearing'))
  if (!hearsayEnabled && !liesEnabled && !mishearingEnabled) return undefined
  const comm = {}
  if (hearsayEnabled) {
    comm.hearsay = {
      enabled: true,
      decay: optionalFinite(fields.get('comm-hearsay-decay')) ?? 0.5,
      maxHops: optionalFinite(fields.get('comm-hearsay-hops'), true) ?? 2,
    }
  }
  if (liesEnabled) {
    comm.lies = {
      enabled: true,
      defaultMode: fields.get('comm-lies-mode') || 'none',
      defaultTendency: optionalFinite(fields.get('comm-lies-tendency')) ?? 0.5,
    }
  }
  if (mishearingEnabled) {
    comm.mishearing = {
      enabled: true,
      rate: optionalFinite(fields.get('comm-mishearing-rate')) ?? 0.5,
      shiftFactor: optionalFinite(fields.get('comm-mishearing-shift')) ?? 0.25,
    }
  }
  return comm
}

function readCustom(fields) {
  const thing = readText(fields, 'thing-name', '物の名前')
  const property = readText(fields, 'property-name', '性質の名前')
  const people = Array.from(personFields.children, (row) => {
    const id = row.dataset.personId
    const name = readText(fields, `${id}-name`, `${row.getAttribute('aria-label')}の名前`)
    const domain = readText(fields, `${id}-domain`, `${name}の知識の分野`)
    const accuracy = Number(fields.get(`${id}-accuracy`))
    const tolerance = Number(fields.get(`${id}-tolerance`))
    const expected = Number(fields.get(`${id}-expected`))
    const rawNextExpected = enableWorld.checked ? fields.get(`${id}-next-expected`)?.trim() : ''
    const nextExpected = rawNextExpected !== undefined && rawNextExpected !== '' && Number.isFinite(Number(rawNextExpected))
      ? Number(rawNextExpected)
      : undefined
    return nextExpected !== undefined
      ? { id, name, domain, accuracy, tolerance, expected, nextExpected }
      : { id, name, domain, accuracy, tolerance, expected }
  })
  const baseArgs = {
    title: fields.get('story-title').trim(),
    thing, property, actual: Number(fields.get('actual')), people,
    include: fields.getAll('intent-beat'),
    ending: fields.get('intent-ending'),
    communication: readCommunication(fields),
  }
  if (!enableWorld.checked) return makePremise(baseArgs)
  const rawNextActual = fields.get('next-actual')?.trim()
  const rawVariants = fields.get('lex-variants')?.trim() ?? ''
  return makeMultiPremise({
    ...baseArgs,
    environmentName: fields.get('env-name')?.trim(),
    environmentKey: fields.get('env-key')?.trim(),
    environmentValue: fields.get('env-value')?.trim(),
    lexiconKey: fields.get('lex-key')?.trim(),
    lexiconVariants: rawVariants ? rawVariants.split(/[、,\n]/).map((s) => s.trim()).filter(Boolean) : [],
    firstArchetype: fields.get('stage1-archetype') || 'anomaly',
    nextArchetype: fields.get('stage2-archetype') || 'anomaly',
    nextThing: fields.get('next-thing')?.trim(),
    nextProperty: fields.get('next-property')?.trim(),
    nextActual: rawNextActual ? Number(rawNextActual) : Number(fields.get('actual')),
    continueOn: fields.get('continue-on') || 'verified',
  })
}

function focusValue(premise) {
  const focusId = premise.scene?.focus ?? premise.stages?.[0]?.focus ?? customFocus
  const entity = premise.entities[focusId]
  const key = focusId === customFocus ? customProperty : Object.keys(entity?.properties ?? {})[0] ?? 'weight'
  return { thing: entity.name, property: premise.wording.propertyNames[key] ?? key, value: entity.properties[key].defaultValue }
}

function outcome(noticed) {
  return `<span class="draft-outcome${noticed ? ' is-noticed' : ''}">${noticed ? '違和感あり' : '気に留めない'}</span>`
}

function rangeValues({ rangeMin, rangeMax, expected, actual }) {
  return [rangeMin, rangeMax, expected, actual]
}

function weightScale(facts) {
  const values = facts.flatMap(rangeValues).filter(Number.isFinite)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const magnitude = Math.max(Math.abs(min), Math.abs(max)) || 1
  const start = min / magnitude
  const span = max / magnitude - start
  return { min, max, position: (value) => span ? (value / magnitude - start) / span * 100 : 50 }
}

function rangeLine(fact, scale, label) {
  const [lo, hi, expected, actual] = rangeValues(fact)
  const description = `${label}。見込み ${expected}、許容範囲 ${lo}〜${hi}、実際 ${actual}`
  const chart = [lo, hi, expected, actual].every(Number.isFinite)
    ? `<div class="draft-range-track" role="img" aria-label="${description}">
        <span class="draft-range-band" style="left:${scale.position(lo)}%;width:${scale.position(hi) - scale.position(lo)}%"></span>
        <span class="draft-expected-mark" style="left:${scale.position(expected)}%"></span>
        <span class="draft-actual-mark" style="left:${scale.position(actual)}%"></span>
      </div>`
    : '<span class="sub">数値が表示範囲を超えています</span>'
  return `<div class="draft-range-line">
    <span class="sub" aria-hidden="true">${label}</span>${chart}
  </div>`
}

function bar(value, kind = '') {
  const width = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) * 100 : 0
  return `<span class="draft-bar ${kind}" aria-hidden="true"><span style="width:${width}%"></span></span>`
}

function judgmentRow(name, fact, before, scale, label, referenceLabel) {
  const changed = before && before.noticed !== fact.noticed
  const range = rangeValues(fact)
  const rangeChanged = before && rangeValues(before).some((value, i) => value !== range[i])
  const accuracyChanged = before && before.accuracy !== fact.accuracy
  const result = changed
    ? `<div class="draft-transition">
        ${outcome(before.noticed)}
        <span aria-hidden="true">→</span>
        ${outcome(fact.noticed)}
      </div>`
    : outcome(fact.noticed)
  return `<li class="draft-judgment${changed ? ' is-changed' : ''}">
    <div class="draft-judgment-head"><strong>${esc(name)}</strong>${result}</div>
    ${rangeChanged ? rangeLine(before, scale, referenceLabel) : ''}
    ${rangeLine(fact, scale, label)}
    <p class="sub draft-range-values">見込み ${fact.expected}　許容範囲 ${fact.rangeMin}〜${fact.rangeMax}</p>
    <div class="draft-accuracy">
      <span class="sub">正確さ</span>
      <div class="draft-paired-bars">${accuracyChanged ? bar(before.accuracy, 'is-sample') : ''}${bar(fact.accuracy, 'is-accuracy')}</div>
      <span class="sub">${accuracyChanged ? `${before.accuracy} → ` : ''}${fact.accuracy}</span>
    </div>
  </li>`
}

function judgmentsHtml(result, reference) {
  const { premise, label, story: { derivation: { perceptions: facts } } } = result
  const previousFacts = reference?.story.derivation.perceptions ?? []
  const before = new Map(previousFacts.map((fact) => [fact.character, fact]))
  const scale = weightScale([...previousFacts, ...facts])
  const { thing, property, value } = focusValue(premise)
  const referenceValue = reference && focusValue(reference.premise).value
  const comparison = reference && referenceValue !== value ? `${reference.label} ${referenceValue} → ${label} ${value}` : value
  return `<h3>最初に見たときの判断</h3>
    <p class="sub">${esc(thing)}の${esc(property)}　${comparison}</p>
    <div class="draft-chart-key sub" aria-hidden="true">
      <span><i class="draft-range-band"></i>許容範囲</span>
      <span><i class="draft-expected-mark"></i>見込み</span>
      <span><i class="draft-actual-mark"></i>実際の値</span>
    </div>
    <div class="draft-weight-axis sub" aria-hidden="true">
      <span>${num(scale.min)}</span><span>${num(scale.min / 2 + scale.max / 2)}</span><span>${num(scale.max)}</span>
    </div>
    <ul class="draft-judgments">${facts.map((fact) =>
      judgmentRow(premise.characters[fact.character].name, fact, before.get(fact.character), scale, label, reference?.label)).join('')}</ul>`
}

function shareText(value) {
  // The engine includes only reachable endings, even if their share rounds to zero.
  return value === 0 ? '0.01%未満' : percent.format(value ?? 0)
}

function shareChart(rows, heading, summary, label, referenceLabel) {
  const charts = []
  const numbers = []
  for (const { label: rowLabel, before, after, main } of rows) {
    const text = esc(rowLabel)
    const beforeText = shareText(before)
    const afterText = shareText(after)
    const rises = after !== undefined && (before === undefined || after > before)
    const delta = referenceLabel && before !== after
      ? `<span class="draft-direction"><span aria-hidden="true">${rises ? '↑' : '↓'}</span> ${rises ? '増える' : '減る'}</span>`
      : ''
    const chartLabel = referenceLabel ? `${referenceLabel} ${beforeText}、${label} ${afterText}` : `${label} ${afterText}`
    charts.push(`<li>
      <div class="draft-share-head"><strong>${text}</strong>${main ? '<span class="draft-main">主線</span>' : ''}${delta}</div>
      <div class="draft-paired-bars" role="img" aria-label="${chartLabel}">
        ${referenceLabel ? bar(before, 'is-sample') : ''}${bar(after, label === '見本' ? 'is-sample' : '')}
      </div>
    </li>`)
    numbers.push(`<tr><th scope="row">${text}</th>${referenceLabel ? `<td>${beforeText}</td>` : ''}<td>${afterText}</td></tr>`)
  }
  return `<div class="draft-chart-key sub" aria-hidden="true">
      ${referenceLabel ? `<span><i class="draft-share-swatch is-sample"></i>${referenceLabel}</span>` : ''}
      <span><i class="draft-share-swatch${label === '見本' ? ' is-sample' : ''}"></i>${label}</span>
      <span class="draft-share-scale">0〜100%</span>
    </div>
    <ul class="draft-share-chart" aria-labelledby="${heading}">${charts.join('')}</ul>
    <details class="draft-details">
      <summary>${summary}</summary>
      <table class="draft-shares" aria-labelledby="${heading}">
        <thead><tr><th scope="col">項目</th>${referenceLabel ? `<th scope="col">${referenceLabel}</th>` : ''}<th scope="col">${label}</th></tr></thead>
        <tbody>${numbers.join('')}</tbody>
      </table>
    </details>`
}

function endingsHtml(result, reference) {
  const { label, story: { derivation } } = result
  const shares = (value) => new Map(value?.endings.map(({ ending, probability }) => [ending, probability]))
  const before = shares(reference?.story.derivation)
  const after = shares(derivation)
  const rows = [...new Set([...before.keys(), ...after.keys()])].map((ending) => ({
    label: endingLabel(ending), before: before.get(ending), after: after.get(ending),
  }))
  return `<h3 id="draft-endings">結末の割合</h3>
    ${derivation.searchMode === 'bounded' ? '<p class="sub">探索方式: 近似（ビーム探索＋加重ロールアウト）</p>' : ''}
    ${derivation.truncated ? '<p class="sub">試算は上限までに調べた範囲の割合です。</p>' : ''}
    ${shareChart(rows, 'draft-endings', '結末の数値を見る', label, reference?.label)}`
}

function actionsHtml(result, reference) {
  const { premise, story, label } = result
  const options = ({ model, derivation }) => derivation.scenes[model.startNode]
  const current = options(story)
  const before = new Map(reference && options(reference.story).options.map((action) => [action.key, action]))
  const after = new Map(current.options.map((action) => [action.key, action]))
  const rows = [...new Set([...before.keys(), ...after.keys()])].map((key) => {
    const sampleAction = before.get(key)
    const trialAction = after.get(key)
    const action = trialAction ?? sampleAction
    const actionPremise = trialAction ? premise : reference.premise
    return {
      label: action.kind === 'look' ? `${actionPremise.characters[action.actor].name}が見る` : explainAction(actionPremise, action).label,
      before: sampleAction?.probability,
      after: trialAction?.probability,
      main: key === current.main,
    }
  })
  return `<h3 id="draft-actions">最初の行為の蓋然</h3>
    ${after.size === 0 ? '<p class="sub">この前提から始められる行為がありません。</p>' : ''}
    ${rows.length ? shareChart(rows, 'draft-actions', '行為の数値を見る', label, reference?.label) : ''}`
}

function renderResult(result, reference) {
  const { derivation } = result.story
  const intent = derivation.intent
  const requested = intent ? [
    ...(intent.include ?? []).map(beatLabel),
    ...(intent.ending ? [`結末「${endingLabel(intent.ending)}」`] : []),
  ] : []
  output.innerHTML = `
    ${requested.length ? `<p class="sub">作者の意図　${requested.map(esc).join('、')}</p><p class="sub">意図を満たす展開　${percent.format(derivation.intentShare)}${derivation.truncated ? '（調べた範囲）' : ''}</p>` : ''}
    ${derivation.warnings.map((warning) => `<p class="sub">${esc(warning)}</p>`).join('')}
    ${judgmentsHtml(result, reference)}
    ${endingsHtml(result, reference)}
    ${actionsHtml(result, reference)}`
  latestTrial = result
  openStory.hidden = false
}

function stopTrial() {
  trialWorker?.terminate()
  trialWorker = undefined
  submit.removeAttribute('aria-disabled')
}

function setMode(mode) {
  stopTrial()
  firstTrial = undefined
  latestTrial = undefined
  openStory.hidden = true
  form.dataset.mode = mode
  const custom = mode === 'custom'
  propertyField.hidden = !custom
  propertyName.disabled = !custom
  titleField.hidden = !custom
  title.disabled = !custom
  intentField.hidden = !custom
  worldField.hidden = !custom
  commField.hidden = !custom
  savePremise.hidden = !custom
  newPremise.hidden = custom
  addPerson.hidden = !custom
  document.getElementById('draft-actual-label').textContent = custom ? '実際の値' : '重さの実際の値'
  document.getElementById('draft-expected-label').textContent = custom ? '見込みの値' : '重さの見込み'
  syncWorldVisibility()
}

function showSample(message) {
  setMode('sample')
  document.getElementById('draft-sample').textContent = `見本　${sample.title}`
  const focus = sample.scene.focus
  const { thing, value } = focusValue(sample)
  thingName.value = thing
  actualValue.min = '0'
  actualValue.value = value
  personFields.innerHTML = sample.scene.present.map((id) => {
    const person = sample.characters[id]
    const belief = sample.beliefs.find(({ character, entity }) => character === id && entity === focus)
    const profile = person.knowledgeProfiles.find(({ domain }) => domain === belief.domain)
    return personRow(id, person.name, { ...profile, expected: belief.expectations.weight })
  }).join('')
  renderResult(sampleResult)
  status.textContent = message
}

function resetWorldFields() {
  for (const name of ['env-name', 'env-key', 'env-value', 'lex-key', 'lex-variants', 'next-thing', 'next-property', 'next-actual']) {
    const el = form.elements.namedItem(name)
    if (el) el.value = ''
  }
  for (const name of ['stage1-archetype', 'stage2-archetype']) {
    const el = form.elements.namedItem(name)
    if (el) el.value = 'anomaly'
  }
  const continueEl = form.elements.namedItem('continue-on')
  if (continueEl) continueEl.value = 'verified'
  enableWorld.checked = false
  worldField.open = false
}

function resetCommFields() {
  form.elements.namedItem('comm-hearsay').checked = false
  form.elements.namedItem('comm-hearsay-decay').value = '0.5'
  form.elements.namedItem('comm-hearsay-hops').value = '2'
  form.elements.namedItem('comm-lies').checked = false
  form.elements.namedItem('comm-lies-mode').value = 'conceal'
  form.elements.namedItem('comm-lies-tendency').value = '0.5'
  form.elements.namedItem('comm-mishearing').checked = false
  form.elements.namedItem('comm-mishearing-rate').value = '0.5'
  form.elements.namedItem('comm-mishearing-shift').value = '0.25'
  commField.open = false
}

function showCustom() {
  setMode('custom')
  document.getElementById('draft-sample').textContent = '自分の前提'
  title.value = ''
  thingName.value = ''
  propertyName.value = ''
  actualValue.removeAttribute('min')
  actualValue.value = ''
  for (const check of intentChecks) check.checked = false
  intentEnding.value = ''
  intentField.open = false
  resetWorldFields()
  resetCommFields()
  personFields.replaceChildren()
  nextPerson = 0
  appendPerson()
  output.replaceChildren()
  status.textContent = '物と人物の前提を入力すると試算できます。'
  thingName.focus()
}

function markStale() {
  stopTrial()
  latestTrial = undefined
  openStory.hidden = true
  status.textContent = output.hasChildNodes()
    ? '入力が変わりました。下の結果は前回の試算です。'
    : '物と人物の前提を入力すると試算できます。'
}

newPremise.addEventListener('click', showCustom)
document.getElementById('draft-reset').addEventListener('click', () => showSample('見本の入力と結果に戻しました。'))
document.getElementById('draft-load-premise').addEventListener('click', () => premiseFile.click())
premiseFile.addEventListener('change', async () => {
  const file = premiseFile.files?.[0]
  premiseFile.value = ''
  if (!file) return
  try {
    const fields = readPremiseFile(JSON.parse(await file.text()))
    showCustom()
    title.value = fields.title
    thingName.value = fields.thing
    propertyName.value = fields.property
    actualValue.value = fields.actual
    personFields.innerHTML = fields.people.map((person) =>
      personRow(person.id, `人物${person.id.slice(7)}`, person, true)).join('')
    nextPerson = Math.max(...fields.people.map(({ id }) => Number(id.slice(7))))
    updateRemoveButtons()
    for (const check of intentChecks) check.checked = fields.include.includes(check.value)
    intentEnding.value = fields.ending ?? ''
    intentField.open = fields.include.length > 0 || Boolean(fields.ending)
    if (fields.world) {
      enableWorld.checked = true
      worldField.open = true
      form.elements.namedItem('env-name').value = fields.world.environmentName
      form.elements.namedItem('env-key').value = fields.world.environmentKey
      form.elements.namedItem('env-value').value = fields.world.environmentValue
      form.elements.namedItem('lex-key').value = fields.world.lexiconKey
      form.elements.namedItem('lex-variants').value = fields.world.lexiconVariants.join('、')
      form.elements.namedItem('next-thing').value = fields.world.nextThing
      form.elements.namedItem('next-property').value = fields.world.nextProperty
      form.elements.namedItem('next-actual').value = String(fields.world.nextActual)
      form.elements.namedItem('stage1-archetype').value = fields.world.firstArchetype
      form.elements.namedItem('stage2-archetype').value = fields.world.nextArchetype
      form.elements.namedItem('continue-on').value = fields.world.continueOn
      syncWorldVisibility()
    }
    if (fields.communication) {
      const c = fields.communication
      commField.open = true
      if (c.hearsay?.enabled) {
        form.elements.namedItem('comm-hearsay').checked = true
        if (c.hearsay.decay !== undefined) form.elements.namedItem('comm-hearsay-decay').value = String(c.hearsay.decay)
        if (c.hearsay.maxHops !== undefined) form.elements.namedItem('comm-hearsay-hops').value = String(c.hearsay.maxHops)
      }
      if (c.lies?.enabled) {
        form.elements.namedItem('comm-lies').checked = true
        if (c.lies.defaultMode !== undefined) form.elements.namedItem('comm-lies-mode').value = c.lies.defaultMode
        if (c.lies.defaultTendency !== undefined) form.elements.namedItem('comm-lies-tendency').value = String(c.lies.defaultTendency)
      }
      if (c.mishearing?.enabled) {
        form.elements.namedItem('comm-mishearing').checked = true
        if (c.mishearing.rate !== undefined) form.elements.namedItem('comm-mishearing-rate').value = String(c.mishearing.rate)
        if (c.mishearing.shiftFactor !== undefined) form.elements.namedItem('comm-mishearing-shift').value = String(c.mishearing.shiftFactor)
      }
    }
    status.textContent = '前提を開きました。内容を確認して試算できます。'
  } catch (error) {
    status.textContent = `前提を開けませんでした。${error.message}`
  }
})
savePremise.addEventListener('click', () => {
  if (!form.reportValidity()) return
  try {
    const premise = readCustom(new FormData(form))
    const filename = downloadJson(`${premise.title}-前提`, premise)
    status.textContent = `「${filename}」に前提を保存しました。`
  } catch (error) {
    status.textContent = `前提を保存できませんでした。${error.message}`
  }
})
openStory.addEventListener('click', () => {
  if (!latestTrial) return
  try {
    openTrialTab(latestTrial)
  } catch (error) {
    status.textContent = `物語を開けませんでした。${error.message}`
  }
})
addPerson.addEventListener('click', () => {
  const row = appendPerson()
  markStale()
  row.querySelector('input').focus()
})
personFields.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-person]')
  if (!button || button.disabled) return
  const row = button.closest('.draft-person')
  const next = row.nextElementSibling?.querySelector('input') ?? addPerson
  row.remove()
  updateRemoveButtons()
  markStale()
  next.focus()
})
enableWorld.addEventListener('change', syncWorldVisibility)
form.addEventListener('input', markStale)

function showTrial(premise, story, custom) {
  const result = { premise, story, label: '試算' }
  if (!custom) {
    renderResult(result, sampleResult)
    status.textContent = '入力した前提で試算しました。'
    return
  }
  const current = focusValue(premise)
  const original = firstTrial && focusValue(firstTrial.premise)
  if (!original || current.thing !== original.thing || current.property !== original.property) {
    renderResult(result)
    firstTrial = { ...result, label: '初回' }
    status.textContent = 'この物と性質の初回の試算です。次の試算からこの結果と比較できます。'
  } else {
    renderResult(result, firstTrial)
    status.textContent = '入力した前提で試算しました。'
  }
}

function showError(message) {
  stopTrial()
  latestTrial = undefined
  openStory.hidden = true
  status.textContent = `試算できませんでした。${message}`
  output.replaceChildren()
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (trialWorker) return
  try {
    const custom = form.dataset.mode === 'custom'
    const fields = new FormData(form)
    const premise = custom ? readCustom(fields) : readSample(fields)
    const worker = new Worker(new URL('./premise-worker.js', import.meta.url), { type: 'module' })
    trialWorker = worker
    latestTrial = undefined
    openStory.hidden = true
    submit.setAttribute('aria-disabled', 'true')
    status.textContent = output.hasChildNodes()
      ? '試算中です。下は前回の結果です。'
      : '試算中です。'
    worker.addEventListener('message', ({ data }) => {
      if (trialWorker !== worker) return
      stopTrial()
      try {
        if (data.error) throw new Error(data.error)
        showTrial(premise, data.story, custom)
      } catch (error) {
        showError(error.message)
      }
    })
    worker.addEventListener('error', () => {
      if (trialWorker === worker) showError('試算を実行できませんでした。')
    })
    worker.postMessage(premise)
  } catch (error) {
    showError(error.message)
  }
})

showSample('見本の結果を表示しています。')
