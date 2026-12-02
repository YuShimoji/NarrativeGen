import type { KnowledgeProfile } from './anomaly-detector.js'
import type { CharacterDef } from './character-knowledge.js'
import { findKnowledgeProfile, perceiveEntity } from './character-knowledge.js'
import type { ConversationTemplate } from './conversation-templates.js'
import type { PropertyAwareLexicon } from './paraphrase.js'
import type { Choice, Condition, Effect, EntityDef, FlagState, Model, NodeDef, PropertyDef, VariableState } from './types.js'

/**
 * SP-PREMISE-001 prototype: build a story from a few premises.
 *
 * Premises are things (entities), people (characters), what each person expects
 * of a thing (beliefs) and who is present with which thing (scene). Whether a
 * person notices a gap is decided by the engine's own perception (necessary
 * step). Who looks, who tells or asks whom, who looks again, who checks or lets
 * go is chosen by weight (probable step). What a person expects changes with
 * whose account they have heard, so a path opens or closes by the situation,
 * not by who the person is. The result is an ordinary model that the runtime replays.
 */

export interface PremiseBelief {
  character: string
  entity: string
  domain: string
  expectations: Record<string, number>
}

export interface PremiseWording {
  /** Display a generated scene as an inquiry in Studio; the action weights and gates stay premise-driven. */
  inquiry?: { region: string; place: string; goal: string }
  /** display names for property keys, e.g. { weight: '重さ' } */
  propertyNames?: Record<string, string>
  /** overrides for the skeleton sentence patterns, keyed by pattern id */
  patterns?: Partial<Record<PatternId, string>>
}

export type StageArchetype = 'anomaly' | 'exchange' | 'hazard' | 'inquiry'

export interface EntityExpressionOverlay {
  description?: string
}

export interface StoryExpressionLayer {
  wording?: PremiseWording
  stageWording?: Record<string, PremiseWording>
  paraphraseLexicon?: PropertyAwareLexicon
  conversationTemplates?: ConversationTemplate[]
  entityDescriptions?: Record<string, EntityExpressionOverlay>
}

export interface PremiseStage {
  id: string
  place?: string
  speaker?: string
  /** stage interaction archetype (default: 'anomaly') */
  archetype?: StageArchetype
  /** character ids present in this stage */
  present: string[]
  /** the entity in front of them in this stage */
  focus: string
  intent?: StoryIntent
  wording?: PremiseWording
  /** environment flags/variables applied upon entering this stage */
  environment?: Record<string, string | number | boolean>
  /** which endings of this stage continue to the next stage (default: ['verified', 'faded']) */
  continueOn?: StoryEnding[]
  /** choice label for advancing to the next stage */
  transitionText?: string
}

export interface PremiseLieRule {
  character: string
  property?: string
  mode: 'none' | 'conceal' | 'exaggerate' | 'custom'
  claimedValue?: number
  tendency?: number
}

export interface PremiseCommunication {
  hearsay?: {
    enabled: boolean
    /** weight decay per hop (default: 0.5) */
    decay?: number
    /** max hops to relay (default: 2) */
    maxHops?: number
  }
  lies?: {
    enabled: boolean
    /** optional situation-driven default mode for characters without an explicit rule (default: 'none') */
    defaultMode?: 'none' | 'conceal' | 'exaggerate'
    /** default probability share of lying when active (default: 0.5) */
    defaultTendency?: number
    rules?: PremiseLieRule[]
  }
  mishearing?: {
    enabled: boolean
    /** base mishearing rate scaled by (1 - listener.accuracy) (default: 0.5) */
    rate?: number
    /** expectation shift multiplier scaled by (1 - listener.accuracy) (default: 0.25) */
    shiftFactor?: number
  }
}

export interface StoryPremise {
  title?: string
  entities: Record<string, EntityDef>
  characters: Record<string, CharacterDef>
  beliefs: PremiseBelief[]
  scene: {
    /** stage interaction archetype (default: 'anomaly') */
    archetype?: StageArchetype
    /** character ids that are present, in the order they are named */
    present: string[]
    /** the entity in front of them */
    focus: string
  }
  /** what the author wants the story to contain; the generator picks the most probable unfolding that has it */
  intent?: StoryIntent
  wording?: PremiseWording
  /** optional communication mechanics: hearsay, lies, mishearing (Wave 3B-2) */
  communication?: PremiseCommunication
  /** initial environment flags/variables (also projected onto world_env entity) */
  environment?: Record<string, string | number | boolean>
  /** explicit paraphrase lexicon embedded into the generated model */
  paraphraseLexicon?: PropertyAwareLexicon
  /** conversation templates embedded into the generated model */
  conversationTemplates?: ConversationTemplate[]
  /** multi-stage world chain; when omitted, single-scene generation runs identically to legacy */
  stages?: PremiseStage[]
}

/** kinds of events an unfolding can contain */
export type StoryBeat =
  | 'noticed'
  | 'missed'
  | 'heard'
  | 'shared'
  | 'disagreement'
  | 'letGo'
  | 'verified'
  | 'asked'
  | 'realized'
  | 'dissolved'
  | 'confirmed'
  | 'unmoved'
  | 'relayed'
  | 'lied'
  | 'misheard'

export interface StoryIntent {
  include?: StoryBeat[]
  ending?: StoryEnding
}

export type StoryActionKind = 'look' | 'relook' | 'tell' | 'lie' | 'ask' | 'verify' | 'letGo'
export type LookResult = 'noticed' | 'missed'
/** looking again after hearing someone: missed→noticed, noticed→missed, noticed→noticed, missed→missed */
export type RelookResult = 'realized' | 'dissolved' | 'confirmed' | 'unmoved'
export type TellResult = 'heard' | 'shared' | 'disagreement'
export type StoryEnding = 'verified' | 'faded' | 'nothing'

export interface WeightFactor {
  /** which premise quantity this factor reads */
  source: 'accuracy' | 'severity' | 'toldSeverity' | 'listeners' | 'lieTendency' | 'mishearRate'
  /** whose quantity */
  character: string
  value: number
}

export interface StoryAction {
  key: string
  kind: StoryActionKind
  archetype?: StageArchetype
  actor: string
  target?: string
  result?: LookResult | RelookResult | TellResult
  relayed?: boolean
  misheard?: boolean
  lieMode?: 'conceal' | 'exaggerate' | 'custom'
  weight: number
  probability: number
  factors: WeightFactor[]
  /** look, relook: what the engine judged with the expectation the person holds at that moment */
  perception?: PerceptionFact
  /** look, relook: id of the runtime event that exists when the person noticed */
  eventId?: string
}

export interface PerceptionFact {
  character: string
  entity: string
  domain: string
  /** exact: the character has this domain; general: fell back; none: no usable profile */
  profileMatch: 'exact' | 'general' | 'none'
  accuracy: number
  tolerance: number
  property: string
  expected: number
  actual: number
  rangeMin: number
  rangeMax: number
  deviation: number
  noticed: boolean
  /** the engine's event severity: min(100, round(totalDeviation * 20)) */
  severity: number
  /** whose accounts are blended into this expectation (absent for the person's own) */
  heardFrom?: string[]
  /** relayed (hop >= 2) sources included in heardFrom */
  relayedFrom?: string[]
  /** speakers whose account was a lie */
  liedBy?: string[]
  /** speakers whose account was misheard */
  misheardFrom?: string[]
  /** the person's own expectation and tolerance before hearing anyone, when they had them */
  ownExpected?: number
  ownTolerance?: number
}

export interface PremiseReaction {
  character: string
  before: PerceptionFact | null
  after: PerceptionFact | null
}

export interface StoryStep {
  /** node the step starts from */
  from: string
  /** node the step arrives at */
  to: string
  action: StoryAction
  /** every action that was possible in this state, most probable first */
  options: StoryAction[]
}

/** What was possible in one scene of the generated model, and what the model kept playable. */
export interface SceneDerivation {
  /** every action possible in this scene, most probable first */
  options: StoryAction[]
  /** action key -> choice id, for the options the model kept as choices */
  choices: Record<string, string>
  /** action key the main line takes from here, when the scene is on the main line */
  main?: string
  /** set when nothing more can happen here */
  ending?: StoryEnding
}

/** Wording for one action: what it is, how its weight is formed, and the premise quantities read. */
export interface ActionExplanation {
  label: string
  formula: string
  factors: string[]
  /** look, relook after hearing someone: how the expectation changed and what the engine judged */
  judgment?: string
}

export interface EndingShare {
  ending: StoryEnding
  probability: number
}

export interface StoryDerivation {
  title: string
  focus: string
  perceptions: PerceptionFact[]
  /** the constructed story: one step per event, start to ending */
  mainLine: StoryStep[]
  /** per node id of the generated model: the actions that were possible there */
  scenes: Record<string, SceneDerivation>
  ending: StoryEnding
  /** product of the step probabilities on the main line */
  mainLineProbability: number
  /** the intent the main line was chosen for, if the premise gave one */
  intent?: StoryIntent
  /** share of all unfoldings that satisfy the intent (1 when there is no intent) */
  intentShare: number
  /** how all possible unfoldings of this premise end (exact, over the whole state space) */
  endings: EndingShare[]
  searchMode?: 'exact' | 'bounded'
  statesExplored: number
  truncated: boolean
  nodeCount: number
  /** premises the generator could not use, in plain words */
  warnings: string[]
}

export interface GenerateStoryOptions {
  /** choose the main line by weighted sampling with this seed; omitted = the most probable whole unfolding */
  seed?: number
  /** how many alternatives besides the main line stay playable at each step (default 2) */
  alternatives?: number
  /** alternatives below this probability are left out of the model (default 0.1) */
  minProbability?: number
  /** stop exact exploration after this many states (default 200000) */
  maxStates?: number
  /** 'auto' (default): exact for <= 3 people, bounded beam+rollout for 4+ or overflow */
  searchMode?: 'auto' | 'exact' | 'bounded'
  /** beam width for bounded search (default 48) */
  beamWidth?: number
  /** weighted rollouts for bounded ending/intent estimation (default 500) */
  rollouts?: number
}

export interface GeneratedStory {
  model: Model
  derivation: StoryDerivation
}

export type PatternId =
  | 'start'
  | 'lookNoticed'
  | 'lookMissed'
  | 'tellHeard'
  | 'tellShared'
  | 'tellDisagreement'
  | 'tellRelayed'
  | 'tellMisheard'
  | 'lie'
  | 'ask'
  | 'askMisheard'
  | 'relookRealized'
  | 'relookDissolved'
  | 'relookConfirmed'
  | 'relookUnmoved'
  | 'verify'
  | 'letGo'
  | 'endVerified'
  | 'endFaded'
  | 'endNothing'
  | 'choiceLook'
  | 'choiceTell'
  | 'choiceTellMishear'
  | 'choiceLie'
  | 'choiceAsk'
  | 'choiceAskMishear'
  | 'choiceRelook'
  | 'choiceVerify'
  | 'choiceLetGo'

/**
 * Skeleton sentence patterns. They state what happened and nothing more; the
 * author replaces them through `premise.wording.patterns`.
 * `{...}` is filled by the generator; `[...]` is left for the runtime.
 */
export const DEFAULT_PATTERNS: Record<PatternId, string> = {
  start: '[{focus}]がある。{present}がいる。',
  lookNoticed:
    '{actor}は[{focus}]を見る。{property}は[{noticeEvent}.expected_value]のはずだと思っていた。実際は[{noticeEvent}.actual_value]。{actor}は違和感を覚える。',
  lookMissed:
    '{actor}は[{focus}]を見る。{property}は{expected}のはずだと思っていて、実際の[{focus}.{propertyKey}]はその見込みの幅に収まる。{actor}は何も気に留めない。',
  tellHeard: '{actor}は{target}に、[{focus}]の{property}が思っていたのと違うと話す。{target}はまだそれを見ていない。',
  tellShared:
    '{actor}は{target}に、[{focus}]の{property}が思っていたのと違うと話す。{target}も同じ違和感を覚えていた。二人に共通の話題ができる。',
  tellDisagreement:
    '{actor}は{target}に、[{focus}]の{property}が思っていたのと違うと話す。{target}は自分で見て何も気に留めなかった。二人の見方は食い違う。',
  tellRelayed:
    '{actor}は{target}に、人づてに聞いた話も含めて[{focus}]の{property}が思っていたのと違うと話す。',
  tellMisheard:
    '{actor}は{target}に[{focus}]の{property}について話すが、{target}は数値を聞き違える。',
  lie: '{actor}は{target}に、[{focus}]の{property}について事実と違う説明をする。',
  ask: '{actor}は{target}に、[{focus}]のどこが気になるのかを尋ねる。{target}は、{property}が思っていたのと違うと答える。',
  askMisheard:
    '{actor}は{target}に[{focus}]のどこが気になるのか尋ねるが、{target}の説明の数値を聞き違える。',
  relookRealized:
    '{actor}は{heardFrom}の話を踏まえて、[{focus}]をもう一度見る。{property}は[{noticeEvent}.expected_value]のはず。実際は[{noticeEvent}.actual_value]。今度は{actor}も違和感を覚える。',
  relookDissolved:
    '{actor}は{heardFrom}の話を踏まえて、[{focus}]をもう一度見る。実際の[{focus}.{propertyKey}]は、改めた見込みの幅に収まる。{actor}の違和感は消える。',
  relookConfirmed:
    '{actor}は{heardFrom}の話を踏まえて、[{focus}]をもう一度見る。{property}は[{noticeEvent}.expected_value]のはず。実際は[{noticeEvent}.actual_value]。{actor}の違和感は残る。',
  relookUnmoved:
    '{actor}は{heardFrom}の話を踏まえて、[{focus}]をもう一度見る。実際の[{focus}.{propertyKey}]は、やはり見込みの幅に収まる。{actor}は何も気に留めない。',
  verify: '{actor}は[{focus}]の{property}を確かめる。[{focus}.{propertyKey}]。見込みの{expected}とは違っていた。',
  letGo: '{actor}は違和感をそのままにする。',
  endVerified: '違和感は確かめられ、事実として残った。',
  endFaded: '違和感は誰にも確かめられないまま流れた。',
  endNothing: '誰も違和感を覚えなかった。この前提からは出来事が起きない。',
  choiceLook: '{actor}が見る',
  choiceTell: '{actor}が{target}に話す',
  choiceTellMishear: '{actor}が{target}に話す（聞き違い）',
  choiceLie: '{actor}が{target}にごまかして話す',
  choiceAsk: '{actor}が{target}に尋ねる',
  choiceAskMishear: '{actor}が{target}に尋ねる（聞き違い）',
  choiceRelook: '{actor}が見直す',
  choiceVerify: '{actor}が確かめる',
  choiceLetGo: '{actor}がそのままにする',
}

export const ARCHETYPE_PATTERNS: Record<StageArchetype, Partial<Record<PatternId, string>>> = {
  anomaly: {},
  hazard: {
    start: '前方には[{focus}]という障害がある。{present}が状況を見ている。',
    lookNoticed: '{actor}は[{focus}]の危険を読む。{property}は[{noticeEvent}.expected_value]のはずだったが実際は[{noticeEvent}.actual_value]。警戒が必要になる。',
    lookMissed: '{actor}は[{focus}]を見るが、{property}は{expected}の見込みと大差なく([{focus}.{propertyKey}])、通り抜けられそうだと見る。',
    tellHeard: '{actor}は{target}に、[{focus}]の{property}が危険域にあると伝える。{target}はまだ見ていない。',
    tellShared: '{actor}は{target}に[{focus}]の危険を伝え、{target}も同じ懸念を抱いていたと分かる。',
    tellDisagreement: '{actor}は{target}に危険を伝えるが、{target}は安全範囲だと見ており判断が割れる。',
    ask: '{actor}は{target}に[{focus}]をどう抜けるか見立てを聞く。{target}は{property}の異常を挙げる。',
    relookRealized: '{actor}は{heardFrom}の警戒を踏まえて[{focus}]を見直す。実際は[{noticeEvent}.actual_value]で危険だと分かる。',
    relookDissolved: '{actor}は{heardFrom}の話を踏まえて[{focus}]を見直す。実際の[{focus}.{propertyKey}]は許容範囲に収まり警戒が解ける。',
    relookConfirmed: '{actor}は{heardFrom}の話を踏まえて[{focus}]を見直す。やはり実際は[{noticeEvent}.actual_value]で危険が残る。',
    relookUnmoved: '{actor}は{heardFrom}の話を踏まえて[{focus}]を見直すが、[{focus}.{propertyKey}]は許容範囲に見える。',
    verify: '{actor}は[{focus}]の{property}([{focus}.{propertyKey}])に合わせて対策を講じ、安全な通過路を開く。',
    letGo: '{actor}は[{focus}]への強行を避け、安全な迂回路を選ぶ。',
    endVerified: '危険に対策を講じて突破した。',
    endFaded: '強行を避けて迂回を選んだ。',
    endNothing: '障害は予期通りで、そのまま通過できた。',
    choiceLook: '{actor}が状況を読む',
    choiceTell: '{actor}が{target}に警戒を伝える',
    choiceAsk: '{actor}が{target}に見立てを聞く',
    choiceRelook: '{actor}が進路を見直す',
    choiceVerify: '{actor}が対策して突破する',
    choiceLetGo: '{actor}が迂回を選ぶ',
  },
  exchange: {
    start: '[{focus}]を前に、{present}が条件の交渉を始める。',
    lookNoticed: '{actor}は[{focus}]の提示値を見る。{property}は[{noticeEvent}.expected_value]と見込んでいたが実際は[{noticeEvent}.actual_value]。折り合いが必要になる。',
    lookMissed: '{actor}は[{focus}]を見る。{property}は{expected}の見込みに沿う([{focus}.{propertyKey}])ため差し支えないと見る。',
    tellHeard: '{actor}は{target}に、[{focus}]の{property}が相場や条件と違うと伝える。{target}はまだ検めていない。',
    tellShared: '{actor}は{target}に評価の食い違いを話し、{target}も同じ点を見ていたと確かめる。',
    tellDisagreement: '{actor}は{target}に条件の違和感を話すが、{target}は妥当だと見て折り合わない。',
    ask: '{actor}は{target}に、[{focus}]のどの条件が釣り合わないのか尋ねる。{target}は{property}を挙げる。',
    relookRealized: '{actor}は{heardFrom}の指摘を踏まえて[{focus}]を見直す。実際は[{noticeEvent}.actual_value]で再交渉が必要だと気付く。',
    relookDissolved: '{actor}は{heardFrom}の話を踏まえて[{focus}]を見直す。[{focus}.{propertyKey}]は折り合える範囲に収まる。',
    relookConfirmed: '{actor}は{heardFrom}の話を踏まえて[{focus}]を見直す。やはり実際は[{noticeEvent}.actual_value]で再調整が要る。',
    relookUnmoved: '{actor}は{heardFrom}の話を踏まえて[{focus}]を見直すが、[{focus}.{propertyKey}]は予定通りと見る。',
    verify: '{actor}は[{focus}]の{property}([{focus}.{propertyKey}])を踏まえて条件を詰め、取り決めに合意する。',
    letGo: '{actor}はこの条件では折り合えないと判断し、取引を見送る。',
    endVerified: '条件の摺り合わせが成立した。',
    endFaded: '今回は取り決めを見送って離れた。',
    endNothing: '条件の食い違いはなく、交渉は発生しなかった。',
    choiceLook: '{actor}が条件を見極める',
    choiceTell: '{actor}が{target}に評価を共有する',
    choiceAsk: '{actor}が{target}に見立てを尋ねる',
    choiceRelook: '{actor}が条件を見直す',
    choiceVerify: '{actor}が条件を詰めて合意する',
    choiceLetGo: '{actor}が取引を見送る',
  },
  inquiry: {
    start: '[{focus}]をめぐり、{present}が聞き込みと照合を行う。',
    lookNoticed: '{actor}は[{focus}]の証言と現場を比べる。{property}は[{noticeEvent}.expected_value]のはずが実際は[{noticeEvent}.actual_value]。矛盾が見つかる。',
    lookMissed: '{actor}は[{focus}]を見る。{property}は{expected}という説明通りに([{focus}.{propertyKey}])見える。',
    tellHeard: '{actor}は{target}に、[{focus}]の{property}で話が合わない点を伝える。{target}はまだ聞いていない。',
    tellShared: '{actor}は{target}に矛盾を伝え、{target}も別の証言から同じ違和感を掴んでいたと分かる。',
    tellDisagreement: '{actor}は{target}に矛盾を話すが、{target}は裏が取れていると見て意見が割れる。',
    ask: '{actor}は{target}に、[{focus}]の証言のどこに食違いがあるか詳しく尋ねる。{target}は{property}を指摘する。',
    relookRealized: '{actor}は{heardFrom}の証言を踏まえて[{focus}]を見直す。実際は[{noticeEvent}.actual_value]で食違いがはっきりする。',
    relookDissolved: '{actor}は{heardFrom}の話を踏まえて[{focus}]を照合し直す。[{focus}.{propertyKey}]は説明と一致し疑問が晴れる。',
    relookConfirmed: '{actor}は{heardFrom}の話を踏まえて[{focus}]を照合し直す。やはり[{noticeEvent}.actual_value]の食違いが残る。',
    relookUnmoved: '{actor}は{heardFrom}の話を踏まえて[{focus}]を照合し直すが、[{focus}.{propertyKey}]に不審な点を見いだせない。',
    verify: '{actor}は[{focus}]の{property}([{focus}.{propertyKey}])の裏付けを取り、見込みの{expected}との差を記録する。',
    letGo: '{actor}はこれ以上の追及を控え、聞き込みを切り上げる。',
    endVerified: '裏付けが取れ、記録として残った。',
    endFaded: '裏付けを取れないまま聞き込みを終えた。',
    endNothing: '証言に食違いはなく、それ以上の調査は不要だった。',
    choiceLook: '{actor}が証言の手掛かりを見る',
    choiceTell: '{actor}が{target}に食違いを伝える',
    choiceAsk: '{actor}が{target}に詳しく尋ねる',
    choiceRelook: '{actor}が証言を照らし合わせる',
    choiceVerify: '{actor}が裏付けを記録する',
    choiceLetGo: '{actor}が聞き込みを切り上げる',
  },
}

interface State {
  /** person -> key of the accounts they had heard at their latest look */
  looked: Record<string, string>
  /** person -> ids of the people whose account they have heard (sorted) */
  sources: Record<string, string[]>
  /** person -> key of the look at which they let the gap go */
  letGo: Record<string, string>
  verifiedBy: string | null
  /** someone has noticed a gap at some point */
  felt: boolean
}

interface Participant {
  id: string
  name: string
  character: CharacterDef
  /** what the person expects of the thing in front of them, if anything */
  belief?: PremiseBelief
  /** the person's own knowledge of the field, if any */
  profile?: KnowledgeProfile
  profileMatch: 'exact' | 'general' | 'none'
  accuracy: number
}

/** One expectation a person can hold: their own, or their own blended with the accounts they heard. */
interface View {
  key: string
  sources: string[]
  /** knowledge domain the runtime reads the tolerance from */
  domain: string
  expectations: Record<string, number>
  tolerance: number
  eventId: string
  fact: PerceptionFact
}

interface World {
  people: Participant[]
  archetype: StageArchetype
  comm?: PremiseCommunication
  view(person: string, sources: string[]): View | null
  /** the same expectation, addressed by the key a state stores */
  viewAt(person: string, key: string): View | null
  /** actions already worked out, by state key */
  actions: Map<string, StoryAction[]>
  /** where each of those actions leads, in the same order */
  next: Map<string, Array<{ state: State; key: string; beat: number }>>
}

type SourceKind = 'direct' | 'relayed' | 'lie' | 'mishear'

interface ParsedSource {
  id: string
  kind: SourceKind
  hop: number
}

function parseSourceToken(token: string): ParsedSource {
  const atIdx = token.indexOf('@')
  if (atIdx !== -1) {
    return { id: token.slice(0, atIdx), kind: 'relayed', hop: Number(token.slice(atIdx + 1)) || 2 }
  }
  if (token.endsWith('~lie')) return { id: token.slice(0, -4), kind: 'lie', hop: 1 }
  if (token.endsWith('~mishear')) return { id: token.slice(0, -8), kind: 'mishear', hop: 1 }
  return { id: token, kind: 'direct', hop: 1 }
}

function sanitizeTokenForId(token: string): string {
  return token.replace(/@/g, '_r').replace(/~/g, '_')
}

function hasHeardDirect(tokens: readonly string[], speakerId: string): boolean {
  return tokens.some((t) => {
    const ps = parseSourceToken(t)
    return ps.id === speakerId && ps.kind !== 'relayed'
  })
}

function resolveNumericProp(entities: Record<string, EntityDef>, entityId: string, propKey: string): number | undefined {
  const seen = new Set<string>()
  for (let cur: string | undefined = entityId; cur && entities[cur] && !seen.has(cur); cur = entities[cur].parentEntity) {
    seen.add(cur)
    const val = entities[cur].properties?.[propKey]?.defaultValue
    if (typeof val === 'number' && Number.isFinite(val)) return val
  }
  return undefined
}

function resolveLieRule(comm: PremiseCommunication | undefined, actorId: string, propertyKey?: string): PremiseLieRule | null {
  if (!comm?.lies?.enabled) return null
  const rules = comm.lies.rules ?? []
  const specific = propertyKey ? rules.find((r) => r.character === actorId && r.property === propertyKey) : undefined
  const general = rules.find((r) => r.character === actorId && !r.property)
  const matched = specific ?? general
  if (matched) return matched.mode === 'none' ? null : matched
  const def = comm.lies.defaultMode
  if (def && def !== 'none') {
    return { character: actorId, mode: def, tendency: comm.lies.defaultTendency ?? 0.5 }
  }
  return null
}

function relayedTokensFor(
  speakerTokens: readonly string[],
  listenerId: string,
  listenerTokens: readonly string[],
  maxHops: number,
): string[] {
  const out: string[] = []
  for (const raw of speakerTokens) {
    const ps = parseSourceToken(raw)
    if (ps.id === listenerId) continue
    if (ps.kind !== 'direct' && ps.kind !== 'relayed') continue
    const nextHop = ps.hop + 1
    if (nextHop > maxHops) continue
    const existing = listenerTokens.map(parseSourceToken).find((x) => x.id === ps.id)
    if (existing && (existing.kind !== 'relayed' || existing.hop <= nextHop)) continue
    out.push(`${ps.id}@${nextHop}`)
  }
  return out
}

const EMPTY_STATE: State = { looked: {}, sources: {}, letGo: {}, verifiedBy: null, felt: false }

function round(value: number, digits = 4): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

const keyOf = (sources: string[]) => sources.join('+')
const sourcesOf = (key: string) => (key === '' ? [] : key.split('+'))

/** mulberry32: small deterministic generator so a seed always gives the same story */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** average weighted by how well each person knows the field; plain average when no one does */
function blend(items: Array<{ weight: number; value: number }>): number {
  const total = items.reduce((sum, i) => sum + i.weight, 0)
  if (total > 0) return items.reduce((sum, i) => sum + i.weight * i.value, 0) / total
  return items.reduce((sum, i) => sum + i.value, 0) / items.length
}

interface StagePrefixOptions {
  stageId: string
  place?: string
  speakerOverride?: string
  archetype?: StageArchetype
}

/**
 * The expectations people can hold. A person's own comes straight from the premise.
 * After hearing others, the expected value and the tolerance are blended with theirs,
 * weighted by accuracy (and decay/lie/mishearing when communication mechanics are enabled).
 * Whether the person notices is always asked of the engine.
 */
function createWorld(premise: StoryPremise, people: Participant[], stageOpts?: StagePrefixOptions): World {
  const focus = premise.scene.focus
  const byId = new Map(people.map((p) => [p.id, p]))
  const cache = new Map<string, Map<string, View | null>>(people.map((p) => [p.id, new Map()]))
  const eventPrefix = stageOpts ? `${stageOpts.stageId}__` : ''
  const domainSeg = stageOpts ? `+${stageOpts.stageId}` : ''
  const comm = premise.communication
  const decay = Math.max(0.01, Math.min(1, comm?.hearsay?.decay ?? 0.5))
  const shiftFactor = Math.max(0, comm?.mishearing?.shiftFactor ?? 0.25)

  function build(p: Participant, sources: string[]): View | null {
    const key = keyOf(sources)
    const parsedSources = sources.map(parseSourceToken)
    const sourceEntities = parsedSources.map((ps) => ({ ps, participant: byId.get(ps.id) })).filter((x) => x.participant)
    const holders = [
      ...(p.belief ? [p] : []),
      ...sourceEntities.filter((x) => x.participant!.belief).map((x) => x.participant!),
    ]
    const judges = [
      ...(p.profile ? [p] : []),
      ...sourceEntities.filter((x) => x.participant!.profile).map((x) => x.participant!),
    ]
    if (holders.length === 0 || judges.length === 0) return null

    let domain: string
    let expectations: Record<string, number>
    let tolerance: number
    let character: CharacterDef
    if (sources.length === 0) {
      // the person's own expectation: exactly what the runtime does with the premise as written
      if (!p.belief || !p.profile) return null
      domain = p.belief.domain
      expectations = p.belief.expectations
      tolerance = p.profile.tolerance
      character = p.character
    } else {
      const keys = [...new Set(holders.flatMap((m) => Object.keys(m.belief!.expectations)))]
      expectations = {}
      for (const k of keys) {
        const items: Array<{ weight: number; value: number }> = []
        if (p.belief && k in p.belief.expectations) {
          items.push({ weight: p.accuracy, value: p.belief.expectations[k] })
        }
        const actual = resolveNumericProp(premise.entities, focus, k)
        for (const { ps, participant: src } of sourceEntities) {
          if (!src?.belief || !(k in src.belief.expectations)) continue
          const srcVal = src.belief.expectations[k]
          const srcTol = src.profile?.tolerance ?? 0.1
          if (ps.kind === 'relayed') {
            items.push({ weight: src.accuracy * (decay ** (ps.hop - 1)), value: srcVal })
          } else if (ps.kind === 'lie') {
            const rule = resolveLieRule(comm, src.id, k)
            let claimed = srcVal
            if (rule?.mode === 'conceal') {
              claimed = actual ?? srcVal
            } else if (rule?.mode === 'exaggerate') {
              if (actual !== undefined) {
                const diff = srcVal - actual
                claimed = Math.abs(diff) > 1e-9
                  ? round(actual + diff * 2, 6)
                  : round(actual * (1 + Math.max(srcTol, 0.25) * 2), 6)
              }
            } else if (rule?.mode === 'custom') {
              claimed = rule.claimedValue ?? actual ?? srcVal
            }
            items.push({ weight: src.accuracy, value: claimed })
          } else if (ps.kind === 'mishear') {
            const shift = (1 - p.accuracy) * shiftFactor
            const dir = actual !== undefined ? (srcVal >= actual ? 1 : -1) : 1
            const distorted = srcVal !== 0 ? round(srcVal * (1 + dir * shift), 6) : round(dir * shift, 6)
            items.push({ weight: src.accuracy, value: distorted })
          } else {
            items.push({ weight: src.accuracy, value: srcVal })
          }
        }
        expectations[k] = round(blend(items), 6)
      }
      const tolItems: Array<{ weight: number; value: number }> = []
      if (p.profile) tolItems.push({ weight: p.accuracy, value: p.profile.tolerance })
      for (const { ps, participant: src } of sourceEntities) {
        if (!src?.profile) continue
        const w = ps.kind === 'relayed' ? src.accuracy * (decay ** (ps.hop - 1)) : src.accuracy
        tolItems.push({ weight: w, value: src.profile.tolerance })
      }
      tolerance = round(blend(tolItems), 6)
      const sanitizedKey = sources.map(sanitizeTokenForId).join('+')
      domain = `${(p.belief ?? holders[0].belief!).domain}${domainSeg}+${sanitizedKey}`
      character = { id: p.id, name: p.name, knowledgeProfiles: [{ domain, accuracy: p.accuracy, tolerance }] }
    }

    const perception = perceiveEntity(character, focus, expectations, domain, premise.entities)
    const primary = perception.anomalies.find((a) => a.anomalous) ?? perception.anomalies[0]
    if (!primary) return null
    const total = Number.isFinite(perception.totalDeviation) ? perception.totalDeviation : 0
    const fact: PerceptionFact = {
      character: p.id,
      entity: focus,
      domain,
      profileMatch: sources.length === 0 ? p.profileMatch : 'exact',
      accuracy: p.accuracy,
      tolerance,
      property: primary.propertyKey,
      expected: primary.expectedValue,
      actual: primary.actualValue,
      rangeMin: round(primary.toleranceRange[0], 6),
      rangeMax: round(primary.toleranceRange[1], 6),
      deviation: round(Number.isFinite(primary.deviation) ? primary.deviation : 0),
      noticed: perception.noticed,
      severity: Math.min(100, Math.round(total * 20)),
    }
    if (sources.length > 0) {
      fact.heardFrom = [...new Set(parsedSources.map((ps) => ps.id))]
      const relayedFrom = [...new Set(parsedSources.filter((ps) => ps.kind === 'relayed').map((ps) => ps.id))]
      const liedBy = [...new Set(parsedSources.filter((ps) => ps.kind === 'lie').map((ps) => ps.id))]
      const misheardFrom = [...new Set(parsedSources.filter((ps) => ps.kind === 'mishear').map((ps) => ps.id))]
      if (relayedFrom.length > 0) fact.relayedFrom = relayedFrom
      if (liedBy.length > 0) fact.liedBy = liedBy
      if (misheardFrom.length > 0) fact.misheardFrom = misheardFrom
      const own = p.belief?.expectations[primary.propertyKey]
      if (own !== undefined) fact.ownExpected = own
      if (p.profile) fact.ownTolerance = p.profile.tolerance
    }
    const eventSuffix = sources.length ? `_heard_${sources.map(sanitizeTokenForId).join('_')}` : ''
    return { key, sources, domain, expectations, tolerance, eventId: `${eventPrefix}notice_${p.id}${eventSuffix}`, fact }
  }

  function viewAt(person: string, key: string): View | null {
    const own = cache.get(person)!
    let found = own.get(key)
    if (found === undefined) {
      found = build(byId.get(person)!, sourcesOf(key))
      own.set(key, found)
    }
    return found
  }
  const archetype: StageArchetype = stageOpts?.archetype ?? premise.scene.archetype ?? 'anomaly'
  return { people, archetype, comm, view: (person, sources) => viewAt(person, keyOf(sources)), viewAt, actions: new Map(), next: new Map() }
}

function collectParticipants(premise: StoryPremise, warnings?: string[]): Participant[] {
  const { focus, present } = premise.scene
  if (!premise.entities[focus]) throw new Error(`場の物「${focus}」が物の定義にありません`)

  const people: Participant[] = []
  for (const id of present) {
    const character = premise.characters[id]
    if (!character) {
      warnings?.push(`場にいる「${id}」が人物の定義にありません`)
      continue
    }
    const belief = premise.beliefs.find((b) => b.character === id && b.entity === focus)
    const profile = findKnowledgeProfile(character, belief?.domain ?? 'general')
    people.push({
      id,
      name: character.name,
      character,
      belief,
      profile,
      profileMatch: !profile ? 'none' : belief && profile.domain === belief.domain ? 'exact' : 'general',
      accuracy: profile?.accuracy ?? 0,
    })
  }
  return people
}

/** Compare each listener's view before and after hearing the same people in the scene. */
export function comparePremiseReactions(premise: StoryPremise, witnesses: readonly string[]): PremiseReaction[] {
  const people = collectParticipants(premise)
  const sources = [...new Set(witnesses)].sort()
  for (const id of sources) {
    if (!people.some((p) => p.id === id)) throw new Error(`証言者「${id}」が場にいません`)
  }
  const world = createWorld(premise, people)
  return people.filter((person) => !sources.includes(person.id)).map(({ id }) => ({
    character: id,
    before: world.view(id, [])?.fact ?? null,
    after: world.view(id, sources)?.fact ?? null,
  }))
}

function stateKey(s: State, people: Participant[]): string {
  const each = people.map((p) => {
    const looked = s.looked[p.id] ?? '-'
    const lg = p.id in s.looked ? (s.letGo[p.id] === s.looked[p.id] ? '1' : '0') : '-'
    return `${looked}/${keyOf(s.sources[p.id] ?? [])}/${lg}`
  })
  return `${each.join(',')}|${s.verifiedBy ?? ''}|${s.felt ? 1 : 0}`
}

/** the expectation the person looked with last, or null when they have not looked */
function latest(world: World, s: State, c: string): View | null {
  return c in s.looked ? world.viewAt(c, s.looked[c]) : null
}

/**
 * Actions possible in a state with their weights. Every weight is built only
 * from premise quantities: the person's accuracy in the field and the engine's
 * severity of a gap someone currently holds (0..1). No action is reserved for
 * a particular person; what is open depends on what each has seen and heard.
 */
function possibleActions(world: World, s: State, key = stateKey(s, world.people)): StoryAction[] {
  if (s.verifiedBy !== null) return []
  const known = world.actions.get(key)
  if (known) return known
  const { people, archetype, comm } = world
  const archProp = archetype !== 'anomaly' ? { archetype } : {}
  const hearsayEnabled = Boolean(comm?.hearsay?.enabled)
  const maxHops = Math.max(2, Math.floor(comm?.hearsay?.maxHops ?? 2))
  const mishearEnabled = Boolean(comm?.mishearing?.enabled)
  const mishearRate = Math.max(0, comm?.mishearing?.rate ?? 0.5)
  // each person's standing in this state, read once
  const standing = people.map((p) => {
    const before = latest(world, s, p.id)
    const noticed = Boolean(before?.fact.noticed)
    return {
      id: p.id,
      acc: p.accuracy,
      heard: s.sources[p.id] ?? [],
      before,
      sev: noticed ? before!.fact.severity / 100 : 0,
      tension: noticed && s.letGo[p.id] !== s.looked[p.id],
    }
  })
  const of = new Map(standing.map((x) => [x.id, x]))
  const actions: Omit<StoryAction, 'probability'>[] = []

  for (const me of standing) {
    const c = me.id
    const now = world.viewAt(c, keyOf(me.heard))
    if (now && (!me.before || me.before.key !== now.key)) {
      // look, look again: the better a person knows the field, the more likely they look closely;
      // someone who heard of a gap looks at least as readily as the strongest account they heard
      let strongest: string | null = null
      for (const o of me.heard) {
        if (me.before?.sources.includes(o)) continue
        const oid = parseSourceToken(o).id
        const oSev = of.get(oid)?.sev ?? 0
        if (oSev > (strongest ? of.get(strongest)!.sev : 0)) strongest = oid
      }
      const factors: WeightFactor[] = [{ source: 'accuracy', character: c, value: me.acc }]
      let weight = me.acc
      if (strongest) {
        factors.push({ source: 'toldSeverity', character: strongest, value: of.get(strongest)!.sev })
        weight += of.get(strongest)!.sev
      }
      const result: LookResult | RelookResult = !me.before
        ? now.fact.noticed ? 'noticed' : 'missed'
        : now.fact.noticed
          ? me.before.fact.noticed ? 'confirmed' : 'realized'
          : me.before.fact.noticed ? 'dissolved' : 'unmoved'
      actions.push({
        key: `${me.before ? 'relook' : 'look'}:${c}`,
        kind: me.before ? 'relook' : 'look',
        ...archProp,
        actor: c,
        result,
        weight,
        factors,
        perception: now.fact,
        eventId: now.eventId,
      })
    }

    if (!me.tension) {
      // ask: someone without a gap of their own asks a person who visibly has one;
      // weight adapts to the stage archetype
      for (const o of standing) {
        if (o.id === c || !o.tension || hasHeardDirect(me.heard, o.id)) continue
        const askWeight = archetype === 'hazard'
          ? o.sev * (1 - me.acc * 0.5)
          : archetype === 'exchange'
            ? o.sev * (1 - me.acc * 0.6)
            : archetype === 'inquiry'
              ? o.sev * (1.2 - 0.8 * me.acc)
              : o.sev * (1 - me.acc)
        const relayed = hearsayEnabled && relayedTokensFor(o.heard, c, me.heard, maxHops).length > 0
        const mp = mishearEnabled && me.acc < 1 ? Math.min(0.95, Math.max(0, mishearRate * (1 - me.acc))) : 0
        if (mp > 0) {
          if (1 - mp > 0) {
            actions.push({
              key: `ask:${c}>${o.id}`,
              kind: 'ask',
              ...archProp,
              actor: c,
              target: o.id,
              ...(relayed ? { relayed: true } : {}),
              weight: askWeight * (1 - mp),
              factors: [
                { source: 'severity', character: o.id, value: o.sev },
                { source: 'accuracy', character: c, value: me.acc },
              ],
            })
          }
          actions.push({
            key: `ask_mishear:${c}>${o.id}`,
            kind: 'ask',
            ...archProp,
            actor: c,
            target: o.id,
            misheard: true,
            weight: askWeight * mp,
            factors: [
              { source: 'severity', character: o.id, value: o.sev },
              { source: 'accuracy', character: c, value: me.acc },
              { source: 'mishearRate', character: c, value: round(mp) },
            ],
          })
        } else {
          actions.push({
            key: `ask:${c}>${o.id}`,
            kind: 'ask',
            ...archProp,
            actor: c,
            target: o.id,
            ...(relayed ? { relayed: true } : {}),
            weight: askWeight,
            factors: [
              { source: 'severity', character: o.id, value: o.sev },
              { source: 'accuracy', character: c, value: me.acc },
            ],
          })
        }
      }
      continue
    }

    const listeners = standing.filter((o) => o.id !== c && !hasHeardDirect(o.heard, c))
    const tellMul = archetype === 'hazard' ? 1.25 : archetype === 'exchange' ? 0.9 : archetype === 'inquiry' ? 1.4 : 1
    const lieRule = resolveLieRule(comm, c, me.before?.fact.property)
    const lieTendency = lieRule ? Math.min(1, Math.max(0, lieRule.tendency ?? comm?.lies?.defaultTendency ?? 0.5)) : 0
    for (const o of listeners) {
      // tell / lie: the stronger the gap, the more it is voiced; the urge is shared among listeners
      const result: TellResult = !o.before ? 'heard' : o.before.fact.noticed ? 'shared' : 'disagreement'
      const baseWeight = (me.sev * tellMul) / listeners.length
      const honestWeight = baseWeight * (1 - lieTendency)
      const relayed = hearsayEnabled && relayedTokensFor(me.heard, o.id, o.heard, maxHops).length > 0
      if (honestWeight > 0) {
        const mp = mishearEnabled && o.acc < 1 ? Math.min(0.95, Math.max(0, mishearRate * (1 - o.acc))) : 0
        if (mp > 0) {
          if (1 - mp > 0) {
            actions.push({
              key: `tell:${c}>${o.id}`,
              kind: 'tell',
              ...archProp,
              actor: c,
              target: o.id,
              result,
              ...(relayed ? { relayed: true } : {}),
              weight: honestWeight * (1 - mp),
              factors: [
                { source: 'severity', character: c, value: me.sev },
                { source: 'listeners', character: c, value: listeners.length },
              ],
            })
          }
          actions.push({
            key: `tell_mishear:${c}>${o.id}`,
            kind: 'tell',
            ...archProp,
            actor: c,
            target: o.id,
            result,
            misheard: true,
            weight: honestWeight * mp,
            factors: [
              { source: 'severity', character: c, value: me.sev },
              { source: 'listeners', character: c, value: listeners.length },
              { source: 'mishearRate', character: o.id, value: round(mp) },
            ],
          })
        } else {
          actions.push({
            key: `tell:${c}>${o.id}`,
            kind: 'tell',
            ...archProp,
            actor: c,
            target: o.id,
            result,
            ...(relayed ? { relayed: true } : {}),
            weight: honestWeight,
            factors: [
              { source: 'severity', character: c, value: me.sev },
              { source: 'listeners', character: c, value: listeners.length },
            ],
          })
        }
      }
      if (lieRule && lieTendency > 0) {
        actions.push({
          key: `lie:${c}>${o.id}`,
          kind: 'lie',
          ...archProp,
          actor: c,
          target: o.id,
          lieMode: lieRule.mode as 'conceal' | 'exaggerate' | 'custom',
          weight: baseWeight * lieTendency,
          factors: [
            { source: 'severity', character: c, value: me.sev },
            { source: 'lieTendency', character: c, value: round(lieTendency) },
            { source: 'listeners', character: c, value: listeners.length },
          ],
        })
      }
    }
    const verifyWeight = archetype === 'hazard'
      ? me.sev * (0.4 + 0.6 * me.acc)
      : archetype === 'exchange'
        ? me.sev * (0.3 + 0.7 * me.acc)
        : archetype === 'inquiry'
          ? me.sev * (0.5 + 0.5 * me.acc)
          : me.sev * me.acc
    // verify: resolve/mitigate/settle/corroborate
    actions.push({
      key: `verify:${c}`,
      kind: 'verify',
      ...archProp,
      actor: c,
      weight: verifyWeight,
      factors: [
        { source: 'severity', character: c, value: me.sev },
        { source: 'accuracy', character: c, value: me.acc },
      ],
    })
    const letGoWeight = archetype === 'hazard'
      ? (0.4 + 0.6 * me.sev) * (1 - 0.7 * me.acc)
      : archetype === 'exchange'
        ? (0.3 + 0.7 * (1 - me.acc)) * (0.5 + 0.5 * (1 - me.sev))
        : (1 - me.sev) * (1 - me.acc)
    // let go: detour/decline/fade
    actions.push({
      key: `letGo:${c}`,
      kind: 'letGo',
      ...archProp,
      actor: c,
      weight: letGoWeight,
      factors: [
        { source: 'severity', character: c, value: me.sev },
        { source: 'accuracy', character: c, value: me.acc },
      ],
    })
  }

  const usable = actions.filter((a) => a.weight > 0)
  const total = usable.reduce((sum, a) => sum + a.weight, 0)
  const result = usable
    .map((a) => ({ ...a, weight: round(a.weight), probability: round(a.weight / total) }))
    // ties by plain code order, so the result does not depend on the machine's locale
    .sort((a, b) => b.probability - a.probability || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  world.actions.set(key, result)
  return result
}

function withSourceToken(sourcesMap: Record<string, string[]>, listener: string, token: string): Record<string, string[]> {
  const incoming = parseSourceToken(token)
  if (incoming.id === listener) return sourcesMap
  const had = sourcesMap[listener] ?? []
  const idx = had.findIndex((t) => parseSourceToken(t).id === incoming.id)
  if (idx === -1) return { ...sourcesMap, [listener]: [...had, token].sort() }
  const existing = parseSourceToken(had[idx])
  if (existing.kind !== 'relayed') return sourcesMap
  if (incoming.kind !== 'relayed' || incoming.hop < existing.hop) {
    const next = [...had]
    next[idx] = token
    return { ...sourcesMap, [listener]: next.sort() }
  }
  return sourcesMap
}

function withSourceTokens(sourcesMap: Record<string, string[]>, listener: string, tokens: readonly string[]): Record<string, string[]> {
  let next = sourcesMap
  for (const t of tokens) next = withSourceToken(next, listener, t)
  return next
}

function applyAction(s: State, a: StoryAction, comm?: PremiseCommunication): State {
  const maxHops = Math.max(2, Math.floor(comm?.hearsay?.maxHops ?? 2))
  if (a.kind === 'look' || a.kind === 'relook') {
    return { ...s, looked: { ...s.looked, [a.actor]: keyOf(s.sources[a.actor] ?? []) }, felt: s.felt || Boolean(a.perception?.noticed) }
  }
  if (a.kind === 'lie') {
    return { ...s, sources: withSourceToken(s.sources, a.target!, `${a.actor}~lie`) }
  }
  if (a.kind === 'tell') {
    // the listener hears the speaker's account; a listener who has looked answers with their own
    const toTarget = [a.misheard ? `${a.actor}~mishear` : a.actor]
    if (a.relayed && !a.misheard) {
      toTarget.push(...relayedTokensFor(s.sources[a.actor] ?? [], a.target!, s.sources[a.target!] ?? [], maxHops))
    }
    let nextSources = withSourceTokens(s.sources, a.target!, toTarget)
    if (a.result !== 'heard') {
      const toActor = [a.target!]
      if (comm?.hearsay?.enabled) {
        toActor.push(...relayedTokensFor(s.sources[a.target!] ?? [], a.actor, nextSources[a.actor] ?? [], maxHops))
      }
      nextSources = withSourceTokens(nextSources, a.actor, toActor)
    }
    return { ...s, sources: nextSources }
  }
  if (a.kind === 'ask') {
    const toAsker = [a.misheard ? `${a.target!}~mishear` : a.target!]
    if (a.relayed && !a.misheard) {
      toAsker.push(...relayedTokensFor(s.sources[a.target!] ?? [], a.actor, s.sources[a.actor] ?? [], maxHops))
    }
    return { ...s, sources: withSourceTokens(s.sources, a.actor, toAsker) }
  }
  if (a.kind === 'letGo') return { ...s, letGo: { ...s.letGo, [a.actor]: s.looked[a.actor] } }
  return { ...s, verifiedBy: a.actor }
}

function endingOf(s: State): StoryEnding {
  if (s.verifiedBy !== null) return 'verified'
  return s.felt ? 'faded' : 'nothing'
}

const BEATS: StoryBeat[] = [
  'noticed', 'missed', 'heard', 'shared', 'disagreement', 'letGo', 'verified',
  'asked', 'realized', 'dissolved', 'confirmed', 'unmoved', 'relayed', 'lied', 'misheard',
]

function beatsOfAction(a: StoryAction): StoryBeat[] {
  if (a.kind === 'lie') return ['lied']
  const base: StoryBeat = a.kind === 'verify' ? 'verified' : a.kind === 'letGo' ? 'letGo' : a.kind === 'ask' ? 'asked' : (a.result as StoryBeat)
  const out: StoryBeat[] = [base]
  if (a.relayed) out.push('relayed')
  if (a.misheard) out.push('misheard')
  return out
}

function beatMask(beats: StoryBeat[]): number {
  return beats.reduce((mask, b) => mask | (1 << BEATS.indexOf(b)), 0)
}

function fill(pattern: string, values: Record<string, string>): string {
  return pattern.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? values[key] : whole))
}

function applyEnvironmentToModel(
  model: Model,
  initialEnv: Record<string, string | number | boolean>,
  allEnvKeys: Record<string, string | number | boolean>,
): void {
  const entries = Object.entries(initialEnv)
  const allEntries = Object.entries(allEnvKeys)
  if (entries.length === 0 && allEntries.length === 0) return

  const flags: FlagState = { ...(model.flags ?? {}) }
  const variables: VariableState = { ...(model.variables ?? {}) }
  for (const [k, v] of entries) {
    if (typeof v === 'boolean') flags[k] = v
    else variables[k] = v
  }
  model.flags = flags
  model.variables = variables

  const envProps: Record<string, PropertyDef> = { ...(model.entities?.world_env?.properties ?? {}) }
  for (const [k, v] of allEntries) {
    const val = Object.prototype.hasOwnProperty.call(initialEnv, k) ? initialEnv[k] : v
    const type: PropertyDef['type'] = typeof val === 'boolean' ? 'boolean' : typeof val === 'number' ? 'number' : 'string'
    envProps[k] = { key: k, type, defaultValue: val }
  }
  model.entities = {
    ...(model.entities ?? {}),
    world_env: {
      ...(model.entities?.world_env ?? {}),
      id: 'world_env',
      name: model.entities?.world_env?.name ?? '環境',
      properties: envProps,
    },
  }
}

function stageOutcomeFlags(archetype: StageArchetype, stageKey: string): string[] {
  switch (archetype) {
    case 'hazard':
      return [`hazard_cleared_${stageKey}`, `hazard_detoured_${stageKey}`]
    case 'exchange':
      return [`deal_settled_${stageKey}`, `deal_declined_${stageKey}`]
    case 'inquiry':
      return [`inquiry_recorded_${stageKey}`]
    default:
      return []
  }
}

function generateSingleStage(
  premise: StoryPremise,
  options: GenerateStoryOptions = {},
  stageOpts?: StagePrefixOptions,
): GeneratedStory {
  const alternatives = options.alternatives ?? 2
  const minProbability = options.minProbability ?? 0.1
  const maxStates = options.maxStates ?? 200000
  const warnings: string[] = []
  const focus = premise.scene.focus
  const prefix = stageOpts ? `${stageOpts.stageId}__` : ''

  const people = collectParticipants(premise, warnings)
  const focusName = premise.entities[focus].name
  const world = createWorld(premise, people, stageOpts)
  const archetype = world.archetype
  const stageFlagKey = stageOpts?.stageId ?? focus
  const patterns = { ...DEFAULT_PATTERNS, ...ARCHETYPE_PATTERNS[archetype], ...(premise.wording?.patterns ?? {}) }
  const perceptions: PerceptionFact[] = []
  for (const p of people) {
    const own = world.view(p.id, [])
    if (own) perceptions.push(own.fact)
    else if (!p.belief) warnings.push(`${p.name}には「${focusName}」への思い込みがありません。誰かの話を聞くまで、見ても比べるものがありません`)
    else if (!p.profile) warnings.push(`${p.name}に分野「${p.belief.domain}」の知識も「general」の知識もありません。誰かの話を聞くまで、見ても違和感の幅が決まりません`)
    else warnings.push(`${p.name}の見込みは、「${focusName}」の数値の性質と比べられません`)
  }
  if (perceptions.length === 0) throw new Error('場にいて、場の物への思い込みを持つ人物が一人もいません')

  const name = (id: string) => premise.characters[id]?.name ?? id
  const propertyName = (key: string) => premise.wording?.propertyNames?.[key] ?? key

  // --- every possible unfolding: ending shares, intent share, best unfolding ---
  interface Walk {
    shares: Record<StoryEnding, number>
    /** probability mass of unfoldings from here that satisfy the intent */
    satisfied: number
    /** most probable satisfying unfolding from here: its probability and first action */
    bestProbability: number
    bestAction: StoryAction | null
  }
  const comm = premise.communication
  const maxDepth = Math.max(40, people.length * (people.length + 4))

  function exploreExact(intent: StoryIntent) {
    let hitLimit = false
    const need = beatMask(intent.include ?? [])
    const memo = new Map<string, Walk>()
    function walk(s: State, seen: number, here = stateKey(s, people)): Walk {
      const mask = seen & need
      if (s.verifiedBy !== null) {
        const result: Walk = { shares: { verified: 1, faded: 0, nothing: 0 }, satisfied: 0, bestProbability: 0, bestAction: null }
        if ((mask & need) === need && (!intent.ending || intent.ending === 'verified')) {
          result.satisfied = 1
          result.bestProbability = 1
        }
        return result
      }
      const key = `${here}#${mask}`
      const known = memo.get(key)
      if (known) return known
      const result: Walk = { shares: { verified: 0, faded: 0, nothing: 0 }, satisfied: 0, bestProbability: 0, bestAction: null }
      // reserve the slot first so the size limit counts states in progress too
      memo.set(key, result)
      const actions = possibleActions(world, s, here)
      if (actions.length === 0 || memo.size > maxStates) {
        if (actions.length > 0) hitLimit = true
        const ending = endingOf(s)
        result.shares[ending] = 1
        if ((mask & need) === need && (!intent.ending || intent.ending === ending)) {
          result.satisfied = 1
          result.bestProbability = 1
        }
        return result
      }
      let next = world.next.get(here)
      if (!next) {
        next = actions.map((a) => {
          const state = applyAction(s, a, comm)
          return { state, key: stateKey(state, people), beat: beatMask(beatsOfAction(a)) }
        })
        world.next.set(here, next)
      }
      for (let i = 0; i < actions.length; i++) {
        const a = actions[i]
        const sub = walk(next[i].state, mask | next[i].beat, next[i].key)
        result.shares.verified += a.probability * sub.shares.verified
        result.shares.faded += a.probability * sub.shares.faded
        result.shares.nothing += a.probability * sub.shares.nothing
        result.satisfied += a.probability * sub.satisfied
        const through = a.probability * sub.bestProbability
        if (through > result.bestProbability) {
          result.bestProbability = through
          result.bestAction = a
        }
      }
      return result
    }
    return { need, memo, walk, root: walk(EMPTY_STATE, 0), hitLimit }
  }

  function exploreBounded(intent: StoryIntent) {
    const need = beatMask(intent.include ?? [])
    const rollouts = Math.max(100, options.rollouts ?? 500)
    const beamWidth = Math.max(16, options.beamWidth ?? 48)
    const random = seeded(options.seed ?? 0x517cc1b7)
    const shares: Record<StoryEnding, number> = { verified: 0, faded: 0, nothing: 0 }
    let satisfiedCount = 0
    let bestRollout: { logProb: number; path: StoryAction[] } | null = null
    let bestAnyRollout: { logProb: number; path: StoryAction[] } | null = null

    for (let k = 0; k < rollouts; k++) {
      let s = EMPTY_STATE
      let key = stateKey(EMPTY_STATE, people)
      let mask = 0
      let logProb = 0
      const path: StoryAction[] = []
      for (let depth = 0; depth < maxDepth; depth++) {
        if (s.verifiedBy !== null) break
        const actions = possibleActions(world, s, key)
        if (actions.length === 0) break
        let r = random()
        let chosenIdx = actions.length - 1
        for (let i = 0; i < actions.length; i++) {
          r -= actions[i].probability
          if (r <= 0) {
            chosenIdx = i
            break
          }
        }
        const chosen = actions[chosenIdx]
        const cachedNext = world.next.get(key)
        let nextState: State
        let nextKey: string
        let nextBeat: number
        if (cachedNext) {
          nextState = cachedNext[chosenIdx].state
          nextKey = cachedNext[chosenIdx].key
          nextBeat = cachedNext[chosenIdx].beat
        } else {
          nextState = applyAction(s, chosen, comm)
          nextKey = stateKey(nextState, people)
          nextBeat = beatMask(beatsOfAction(chosen))
        }
        logProb += Math.log(Math.max(1e-12, chosen.probability))
        path.push(chosen)
        s = nextState
        key = nextKey
        mask = (mask | nextBeat) & need
      }
      const end = endingOf(s)
      shares[end] += 1 / rollouts
      if (!bestAnyRollout || logProb > bestAnyRollout.logProb) {
        bestAnyRollout = { logProb, path }
      }
      if ((mask & need) === need && (!intent.ending || intent.ending === end)) {
        satisfiedCount += 1
        if (!bestRollout || logProb > bestRollout.logProb) {
          bestRollout = { logProb, path }
        }
      }
    }

    interface BeamNode {
      state: State
      key: string
      mask: number
      logProb: number
      path: StoryAction[]
    }
    let frontier: BeamNode[] = [{ state: EMPTY_STATE, key: stateKey(EMPTY_STATE, people), mask: 0, logProb: 0, path: [] }]
    let bestSatisfying: { logProb: number; path: StoryAction[] } | null = null
    let bestAny: { logProb: number; path: StoryAction[] } | null = null

    for (let depth = 0; depth < maxDepth && frontier.length > 0; depth++) {
      const nextBuckets = new Map<number, Map<string, BeamNode>>()
      for (const node of frontier) {
        const actions = node.state.verifiedBy !== null ? [] : possibleActions(world, node.state, node.key)
        if (actions.length === 0) {
          const end = endingOf(node.state)
          if (!bestAny || node.logProb > bestAny.logProb) bestAny = { logProb: node.logProb, path: node.path }
          if ((node.mask & need) === need && (!intent.ending || intent.ending === end)) {
            if (!bestSatisfying || node.logProb > bestSatisfying.logProb) {
              bestSatisfying = { logProb: node.logProb, path: node.path }
            }
          }
          continue
        }
        const cachedNext = world.next.get(node.key)
        const branchLimit = Math.min(actions.length, 24)
        for (let i = 0; i < branchLimit; i++) {
          const a = actions[i]
          const step = cachedNext
            ? cachedNext[i]
            : (() => {
                const state = applyAction(node.state, a, comm)
                return { state, key: stateKey(state, people), beat: beatMask(beatsOfAction(a)) }
              })()
          const nextMask = (node.mask | step.beat) & need
          const nextLogProb = node.logProb + Math.log(Math.max(1e-12, a.probability))
          let bucket = nextBuckets.get(nextMask)
          if (!bucket) {
            bucket = new Map()
            nextBuckets.set(nextMask, bucket)
          }
          const prev = bucket.get(step.key)
          if (!prev || nextLogProb > prev.logProb) {
            bucket.set(step.key, {
              state: step.state,
              key: step.key,
              mask: nextMask,
              logProb: nextLogProb,
              path: [...node.path, a],
            })
          }
        }
      }
      if (nextBuckets.size === 0) break
      const perBucket = Math.max(8, Math.floor(beamWidth / nextBuckets.size))
      const combined: BeamNode[] = []
      const masks = [...nextBuckets.keys()].sort((a, b) => a - b)
      for (const m of masks) {
        const sorted = [...nextBuckets.get(m)!.values()].sort(
          (a, b) => b.logProb - a.logProb || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
        )
        combined.push(...sorted.slice(0, perBucket))
      }
      combined.sort((a, b) => b.logProb - a.logProb || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      frontier = combined.slice(0, beamWidth)
    }

    return {
      need,
      shares,
      intentShare: satisfiedCount / rollouts,
      bestSatisfying: bestSatisfying?.path ?? bestRollout?.path ?? null,
      bestAny: bestAny?.path ?? bestAnyRollout?.path ?? [],
      statesExplored: world.actions.size,
    }
  }

  function sampledPath(seed: number, needMask: number, targetIntent: StoryIntent): StoryAction[] | null {
    const random = seeded(seed)
    for (let attempt = 0; attempt < 500; attempt++) {
      const path: StoryAction[] = []
      let s = EMPTY_STATE
      let mask = 0
      for (let depth = 0; depth < maxDepth; depth++) {
        const actions = possibleActions(world, s)
        if (actions.length === 0) break
        let r = random()
        let chosen = actions[actions.length - 1]
        for (const a of actions) {
          r -= a.probability
          if (r <= 0) {
            chosen = a
            break
          }
        }
        path.push(chosen)
        s = applyAction(s, chosen, comm)
        mask |= beatMask(beatsOfAction(chosen))
      }
      if ((mask & needMask) === needMask && (!targetIntent.ending || targetIntent.ending === endingOf(s))) return path
    }
    return null
  }

  const hasIntent = Boolean(premise.intent && ((premise.intent.include?.length ?? 0) > 0 || premise.intent.ending))
  const requestedMode = options.searchMode ?? 'auto'
  let useBounded = requestedMode === 'bounded' || (requestedMode === 'auto' && people.length >= 4)
  let intent: StoryIntent = hasIntent ? premise.intent! : {}
  let shares: Record<StoryEnding, number> = { verified: 0, faded: 0, nothing: 0 }
  let intentShare = 0
  let truncated = false
  let statesExplored = 0
  let mainActions: StoryAction[] = []
  let activeNeed = beatMask(intent.include ?? [])

  if (!useBounded) {
    let space = exploreExact(intent)
    if (space.hitLimit && requestedMode === 'auto') {
      useBounded = true
    } else {
      truncated = space.hitLimit
      intentShare = space.root.satisfied
      if (hasIntent && space.root.bestProbability === 0) {
        warnings.push('意図を満たす展開がこの前提にはありません。意図なしで最も蓋然な展開を出します')
        intent = {}
        space = exploreExact(intent)
      }
      shares = space.root.shares
      statesExplored = space.memo.size
      activeNeed = space.need
      const path: StoryAction[] = []
      let s = EMPTY_STATE
      let mask = 0
      for (;;) {
        const a = space.walk(s, mask).bestAction
        if (!a) break
        path.push(a)
        s = applyAction(s, a, comm)
        mask |= beatMask(beatsOfAction(a))
      }
      mainActions = path
    }
  }
  if (useBounded) {
    const bounded = exploreBounded(intent)
    truncated = true
    shares = bounded.shares
    intentShare = bounded.intentShare
    statesExplored = bounded.statesExplored
    activeNeed = bounded.need
    if (hasIntent && !bounded.bestSatisfying) {
      warnings.push('意図を満たす展開がこの前提にはありません。意図なしで最も蓋然な展開を出します')
      intent = {}
      activeNeed = 0
      mainActions = bounded.bestAny
    } else {
      mainActions = bounded.bestSatisfying ?? bounded.bestAny
    }
  }
  if (options.seed !== undefined) {
    const sampled = sampledPath(options.seed, activeNeed, intent)
    if (sampled) mainActions = sampled
    else warnings.push('この種では意図を満たす展開を引けなかったため、最も蓋然な展開を出します')
  }

  // --- model: nodes are (state, arriving action) ----------------------------
  const nodes: Record<string, NodeDef> = {}
  const nodeIds = new Map<string, string>()
  const scenes: Record<string, SceneDerivation> = {}
  const choiceIdOf = (a: StoryAction) => `${prefix}${a.key.replace(/[:>]/g, '_')}`
  const pending: Array<{ id: string; state: State; onMain: boolean }> = []

  /** values for the sentence patterns; `s` is the state the action arrives at */
  function textValues(a: StoryAction | null, s: State): Record<string, string> {
    // whose gap the sentence is about: the one asked, otherwise the one acting
    const subject = a ? latest(world, s, a.kind === 'ask' ? a.target! : a.actor) : null
    const fact = subject?.fact
    return {
      focus,
      present: people.map((p) => p.name).join('、'),
      actor: a ? name(a.actor) : '',
      target: a?.target ? name(a.target) : '',
      property: fact ? propertyName(fact.property) : '',
      propertyKey: fact?.property ?? '',
      expected: fact ? String(fact.expected) : '',
      noticeEvent: subject?.eventId ?? '',
      heardFrom: subject ? [...new Set(subject.sources.map((t) => name(parseSourceToken(t).id)))].join('と') : '',
    }
  }

  const ARRIVAL: Record<string, PatternId> = {
    noticed: 'lookNoticed',
    missed: 'lookMissed',
    realized: 'relookRealized',
    dissolved: 'relookDissolved',
    confirmed: 'relookConfirmed',
    unmoved: 'relookUnmoved',
    heard: 'tellHeard',
    shared: 'tellShared',
    disagreement: 'tellDisagreement',
  }

  function arrivalPattern(a: StoryAction | null): PatternId {
    if (!a) return 'start'
    if (a.kind === 'lie') return 'lie'
    if (a.kind === 'ask') return a.misheard ? 'askMisheard' : 'ask'
    if (a.kind === 'verify') return 'verify'
    if (a.kind === 'letGo') return 'letGo'
    if (a.kind === 'tell') {
      if (a.misheard) return 'tellMisheard'
      if (a.relayed) return 'tellRelayed'
    }
    return ARRIVAL[a.result!]
  }

  function arrivalText(a: StoryAction | null, s: State): string {
    const id = arrivalPattern(a)
    const body = fill(patterns[id], textValues(a, s))
    if (possibleActions(world, s).length > 0) return body
    const end = endingOf(s)
    const closing = end === 'verified' ? patterns.endVerified : end === 'faded' ? patterns.endFaded : patterns.endNothing
    return `${body}\n\n${closing}`
  }

  function nodeFor(s: State, arriving: StoryAction | null, onMain: boolean): string {
    const key = `${stateKey(s, people)}#${arriving?.key ?? 'start'}`
    const existing = nodeIds.get(key)
    if (existing) return existing
    const rawId = arriving ? `s${nodeIds.size}_${arriving.kind}_${arriving.actor}${arriving.target ? `_${arriving.target}` : ''}` : 'start'
    const id = `${prefix}${rawId}`
    nodeIds.set(key, id)
    nodes[id] = { id, text: arrivalText(arriving, s) }
    if (stageOpts?.speakerOverride) {
      nodes[id].speaker = stageOpts.speakerOverride
    } else if (premise.wording?.inquiry || stageOpts?.place) {
      const placeLabel = stageOpts?.place ?? premise.wording?.inquiry?.place ?? stageOpts?.stageId ?? ''
      nodes[id].speaker = `${placeLabel}｜${arriving ? name(arriving.actor) : focusName}`
    }
    pending.push({ id, state: s, onMain })
    return id
  }

  /** knowledge a person holds after hearing others, written into the model so the runtime can judge with it */
  const derivedProfiles = new Map<string, Map<string, KnowledgeProfile>>()

  function effectsOf(a: StoryAction, from: State): Effect[] {
    if (a.kind === 'look' || a.kind === 'relook') {
      const view = world.view(a.actor, from.sources[a.actor] ?? [])!
      if (view.sources.length > 0) {
        const own = derivedProfiles.get(a.actor) ?? new Map<string, KnowledgeProfile>()
        own.set(view.domain, { domain: view.domain, accuracy: view.fact.accuracy, tolerance: view.tolerance })
        derivedProfiles.set(a.actor, own)
      }
      return [{
        type: 'perceiveEntity',
        character: a.actor,
        entity: focus,
        domain: view.domain,
        expectations: view.expectations,
        eventId: view.eventId,
        eventName: `${name(a.actor)}の違和感`,
        onlyIfNoticed: true,
      }]
    }
    if (a.kind === 'ask') {
      return [{
        type: 'createEvent',
        id: `${prefix}ask_${a.actor}_${a.target}${a.misheard ? '_mishear' : ''}`,
        name: `${name(a.actor)}が${name(a.target!)}に尋ねた`,
        properties: {
          asker: { defaultValue: a.actor },
          answerer: { defaultValue: a.target! },
          source_entity: { defaultValue: focus },
          severity: { defaultValue: latest(world, from, a.target!)!.fact.severity },
        },
      }]
    }
    const held = latest(world, from, a.actor)!
    const fact = held.fact
    if (a.kind === 'lie') {
      return [{
        type: 'createEvent',
        id: `${prefix}lie_${a.actor}_${a.target}`,
        name: `${name(a.actor)}が${name(a.target!)}に嘘をついた`,
        properties: {
          speaker: { defaultValue: a.actor },
          listener: { defaultValue: a.target! },
          source_entity: { defaultValue: focus },
          lie_mode: { defaultValue: a.lieMode ?? 'conceal' },
          severity: { defaultValue: fact.severity },
        },
      }]
    }
    if (a.kind === 'tell') {
      return [{
        type: 'createEvent',
        id: `${prefix}tell_${a.actor}_${a.target}${a.misheard ? '_mishear' : ''}`,
        name: `${name(a.actor)}が${name(a.target!)}に話した`,
        properties: {
          speaker: { defaultValue: a.actor },
          listener: { defaultValue: a.target! },
          source_entity: { defaultValue: focus },
          outcome: { defaultValue: a.result as string },
          severity: { defaultValue: fact.severity },
        },
      }]
    }
    if (a.kind === 'verify') {
      const verifyEffects: Effect[] = [{
        type: 'createEvent',
        id: `${prefix}verify_${a.actor}`,
        name: `${name(a.actor)}が確かめた`,
        properties: {
          observer: { defaultValue: a.actor },
          source_entity: { defaultValue: focus },
          primary_property: { defaultValue: fact.property },
          actual_value: { defaultValue: fact.actual },
        },
      }]
      if (archetype === 'hazard') {
        verifyEffects.push({ type: 'setFlag', key: `hazard_cleared_${stageFlagKey}`, value: true })
      } else if (archetype === 'exchange') {
        verifyEffects.push({ type: 'setFlag', key: `deal_settled_${stageFlagKey}`, value: true })
      } else if (archetype === 'inquiry') {
        verifyEffects.push({ type: 'setFlag', key: `inquiry_recorded_${stageFlagKey}`, value: true })
      }
      return verifyEffects
    }
    const letGoEffects: Effect[] = [{
      type: 'createEvent',
      id: `${prefix}letgo_${a.actor}${held.sources.length ? `_heard_${held.sources.map(sanitizeTokenForId).join('_')}` : ''}`,
      name: `${name(a.actor)}がそのままにした`,
      properties: { observer: { defaultValue: a.actor }, source_entity: { defaultValue: focus } },
    }]
    if (archetype === 'hazard') {
      letGoEffects.push({ type: 'setFlag', key: `hazard_detoured_${stageFlagKey}`, value: true })
    } else if (archetype === 'exchange') {
      letGoEffects.push({ type: 'setFlag', key: `deal_declined_${stageFlagKey}`, value: true })
    }
    return letGoEffects
  }

  /** only the knowledge-derived gate: the gap the action rests on must really exist at runtime */
  function conditionsOf(a: StoryAction, from: State): Condition[] | undefined {
    if (a.kind === 'look' || a.kind === 'relook') return undefined
    const gapOf = (c: string) => latest(world, from, c)!.eventId
    if (a.kind === 'ask') return [{ type: 'hasEvent', key: gapOf(a.target!), value: true }]
    const conditions: Condition[] = [{ type: 'hasEvent', key: gapOf(a.actor), value: true }]
    if (a.kind === 'tell' && a.result === 'shared') conditions.push({ type: 'hasEvent', key: gapOf(a.target!), value: true })
    if (a.kind === 'tell' && a.result === 'disagreement') conditions.push({ type: 'hasEvent', key: gapOf(a.target!), value: false })
    return conditions
  }

  const CHOICE: Record<StoryActionKind, PatternId> = {
    look: 'choiceLook',
    relook: 'choiceRelook',
    tell: 'choiceTell',
    lie: 'choiceLie',
    ask: 'choiceAsk',
    verify: 'choiceVerify',
    letGo: 'choiceLetGo',
  }

  function choiceText(a: StoryAction, from: State): string {
    const pat: PatternId = a.kind === 'tell' && a.misheard
      ? 'choiceTellMishear'
      : a.kind === 'ask' && a.misheard
        ? 'choiceAskMishear'
        : CHOICE[a.kind]
    return `${fill(patterns[pat], textValues(a, from))} 〔蓋然 ${Math.round(a.probability * 100)}%〕`
  }

  function choiceFor(from: State, a: StoryAction, onMain: boolean): Choice {
    const conditions = conditionsOf(a, from)
    return {
      id: choiceIdOf(a),
      text: choiceText(a, from),
      target: nodeFor(applyAction(from, a, comm), a, onMain),
      ...(conditions ? { conditions } : {}),
      effects: effectsOf(a, from),
    }
  }

  // main line first, each step keeping its strongest alternatives playable
  const mainLine: StoryStep[] = []
  let cursor: State = EMPTY_STATE
  let cursorId = nodeFor(cursor, null, true)
  for (const a of mainActions) {
    const all = possibleActions(world, cursor)
    const main = all.find((o) => o.key === a.key)!
    const kept = [main, ...all.filter((o) => o.key !== main.key && o.probability >= minProbability).slice(0, alternatives)]
    const from = cursor
    nodes[cursorId].choices = kept.map((o) => choiceFor(from, o, o === main))
    scenes[cursorId] = { options: all, choices: Object.fromEntries(kept.map((o) => [o.key, choiceIdOf(o)])), main: main.key }
    const next = applyAction(cursor, main, comm)
    const nextId = nodeFor(next, main, true)
    mainLine.push({ from: cursorId, to: nextId, action: main, options: all })
    cursor = next
    cursorId = nextId
  }
  const finalState = cursor
  // side paths run straight to an ending along their most probable action
  while (pending.length > 0) {
    const current = pending.shift()!
    if (nodes[current.id].choices) continue
    const all = possibleActions(world, current.state)
    if (all.length > 0) {
      nodes[current.id].choices = [choiceFor(current.state, all[0], false)]
      scenes[current.id] = { options: all, choices: { [all[0].key]: choiceIdOf(all[0]) } }
    } else {
      scenes[current.id] = { options: [], choices: {}, ending: endingOf(current.state) }
    }
  }

  const knowledgeRules: Model['knowledgeRules'] = {}
  for (const p of people) {
    if (!p.belief) continue
    knowledgeRules[`belief_${prefix}${p.id}_${focus}`] = {
      character: p.belief.character,
      entity: p.belief.entity,
      domain: p.belief.domain,
      expectations: p.belief.expectations,
    }
  }

  const characters: Record<string, CharacterDef> = {}
  for (const [id, character] of Object.entries(premise.characters)) {
    const derived = [...(derivedProfiles.get(id)?.values() ?? [])].sort((a, b) => (a.domain < b.domain ? -1 : 1))
    characters[id] = derived.length > 0 ? { ...character, knowledgeProfiles: [...character.knowledgeProfiles, ...derived] } : character
  }

  const initialFlags: FlagState = {}
  for (const fk of stageOutcomeFlags(archetype, stageFlagKey)) {
    initialFlags[fk] = false
  }

  const model: Model = {
    modelType: 'adventure-playthrough',
    startNode: `${prefix}start`,
    flags: initialFlags,
    resources: {},
    variables: premise.wording?.inquiry ? {
      表示形式: '聞き込み', 地域: premise.wording.inquiry.region, 依頼名: premise.title ?? focus, 依頼: premise.wording.inquiry.goal,
    } : {},
    entities: premise.entities,
    characters,
    knowledgeRules,
    nodes,
  }

  if (!stageOpts) {
    if (premise.environment) {
      applyEnvironmentToModel(model, premise.environment, premise.environment)
    }
    if (premise.paraphraseLexicon) {
      model.paraphraseLexicon = premise.paraphraseLexicon
    }
    if (premise.conversationTemplates) {
      model.conversationTemplates = premise.conversationTemplates
    }
  }

  const derivation: StoryDerivation = {
    title: premise.title ?? focus,
    focus,
    perceptions,
    mainLine,
    scenes,
    ending: endingOf(finalState),
    mainLineProbability: round(mainLine.reduce((p, step) => p * step.action.probability, 1), 6),
    ...(hasIntent ? { intent: premise.intent } : {}),
    intentShare: round(intentShare),
    endings: (['verified', 'faded', 'nothing'] as StoryEnding[])
      .map((ending) => ({ ending, probability: round(shares[ending]) }))
      .filter((e) => shares[e.ending] > 0),
    searchMode: useBounded ? 'bounded' : 'exact',
    statesExplored,
    truncated,
    nodeCount: Object.keys(nodes).length,
    warnings,
  }

  return { model, derivation }
}

/**
 * Build a story from premises. Deterministic: the same premise and options
 * always give the same model and derivation.
 */
export function generateStory(premise: StoryPremise, options: GenerateStoryOptions = {}): GeneratedStory {
  if (!premise.stages?.length) {
    return generateSingleStage(premise, options)
  }

  const stages = premise.stages
  const nodes: Record<string, NodeDef> = {}
  const scenes: Record<string, SceneDerivation> = {}
  const knowledgeRules: NonNullable<Model['knowledgeRules']> = {}
  const characters: Record<string, CharacterDef> = Object.fromEntries(
    Object.entries(premise.characters).map(([id, c]) => [id, { ...c, knowledgeProfiles: [...c.knowledgeProfiles] }]),
  )
  const perceptions: PerceptionFact[] = []
  const warnings: string[] = []
  const mainLine: StoryStep[] = []
  let statesExplored = 0
  let truncated = false
  let mainLineProbability = 1
  const stageNodeIds: string[][] = []
  const stageResults: GeneratedStory[] = []

  const allEnvKeys: Record<string, string | number | boolean> = { ...(premise.environment ?? {}) }
  for (const stage of stages) {
    if (stage.environment) {
      Object.assign(allEnvKeys, stage.environment)
    }
  }

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i]
    const stageWording: PremiseWording | undefined = premise.wording || stage.wording
      ? {
          ...(premise.wording?.inquiry || stage.wording?.inquiry ? { inquiry: stage.wording?.inquiry ?? premise.wording?.inquiry } : {}),
          propertyNames: { ...(premise.wording?.propertyNames ?? {}), ...(stage.wording?.propertyNames ?? {}) },
          patterns: { ...(premise.wording?.patterns ?? {}), ...(stage.wording?.patterns ?? {}) },
        }
      : undefined
    const stagePremise: StoryPremise = {
      title: premise.title,
      entities: premise.entities,
      characters: premise.characters,
      beliefs: premise.beliefs,
      scene: { archetype: stage.archetype, present: stage.present, focus: stage.focus },
      intent: stage.intent ?? (i === stages.length - 1 ? premise.intent : undefined),
      wording: stageWording,
      ...(premise.communication ? { communication: premise.communication } : {}),
    }
    const res = generateSingleStage(stagePremise, options, {
      stageId: stage.id,
      place: stage.place,
      speakerOverride: stage.speaker,
      archetype: stage.archetype,
    })
    stageResults.push(res)
    const ids = Object.keys(res.model.nodes)
    stageNodeIds.push(ids)
    Object.assign(nodes, res.model.nodes)
    Object.assign(scenes, res.derivation.scenes)
    Object.assign(knowledgeRules, res.model.knowledgeRules ?? {})
    for (const [cid, cdef] of Object.entries(res.model.characters ?? {})) {
      const target = characters[cid]
      const seenDomains = new Set(target.knowledgeProfiles.map((kp) => kp.domain))
      for (const kp of cdef.knowledgeProfiles) {
        if (!seenDomains.has(kp.domain)) {
          seenDomains.add(kp.domain)
          target.knowledgeProfiles.push(kp)
        }
      }
    }
    perceptions.push(...res.derivation.perceptions)
    warnings.push(...res.derivation.warnings)
    mainLine.push(...res.derivation.mainLine)
    statesExplored += res.derivation.statesExplored
    truncated = truncated || res.derivation.truncated
    mainLineProbability = round(mainLineProbability * res.derivation.mainLineProbability, 6)
  }

  for (let i = 0; i < stages.length - 1; i++) {
    const stage = stages[i]
    const nextStage = stages[i + 1]
    const continueOn = new Set<StoryEnding>(stage.continueOn ?? ['verified', 'faded'])
    const nextStartId = `${nextStage.id}__start`
    const goId = `go_${nextStage.id}`
    const goText = stage.transitionText ?? (nextStage.place ? `${nextStage.place}へ向かう` : '次の調査へ進む')
    const effects: Effect[] = [{ type: 'setVariable', key: '現在段階', value: nextStage.id }]
    if (nextStage.place) {
      effects.push({ type: 'setVariable', key: '場所', value: nextStage.place })
    }
    for (const [ek, ev] of Object.entries(nextStage.environment ?? {})) {
      effects.push(typeof ev === 'boolean' ? { type: 'setFlag', key: ek, value: ev } : { type: 'setVariable', key: ek, value: ev })
    }
    for (const nodeId of stageNodeIds[i]) {
      const node = nodes[nodeId]
      const sceneDeriv = scenes[nodeId]
      if (!node.choices?.length && sceneDeriv?.ending && continueOn.has(sceneDeriv.ending)) {
        node.choices = [{
          id: goId,
          text: goText,
          target: nextStartId,
          ...(effects.length ? { effects } : {}),
        }]
        delete sceneDeriv.ending
        sceneDeriv.choices[`go:${nextStage.id}`] = goId
      }
    }
  }

  const lastResult = stageResults[stageResults.length - 1]
  const firstStage = stages[0]
  const initialVars: VariableState = premise.wording?.inquiry
    ? {
        表示形式: '聞き込み',
        地域: premise.wording.inquiry.region,
        依頼名: premise.title ?? firstStage.focus,
        依頼: premise.wording.inquiry.goal,
      }
    : {}
  if (firstStage.place) initialVars['場所'] = firstStage.place
  initialVars['現在段階'] = firstStage.id

  const initialFlags: FlagState = {}
  for (const stage of stages) {
    for (const fk of stageOutcomeFlags(stage.archetype ?? 'anomaly', stage.id)) {
      initialFlags[fk] = false
    }
  }

  const model: Model = {
    modelType: 'adventure-playthrough',
    startNode: `${firstStage.id}__start`,
    flags: initialFlags,
    resources: {},
    variables: initialVars,
    entities: premise.entities,
    characters,
    knowledgeRules,
    nodes,
  }

  const initialEnv: Record<string, string | number | boolean> = {
    ...(premise.environment ?? {}),
    ...(firstStage.environment ?? {}),
  }
  applyEnvironmentToModel(model, initialEnv, allEnvKeys)

  if (premise.paraphraseLexicon) {
    model.paraphraseLexicon = premise.paraphraseLexicon
  }
  if (premise.conversationTemplates) {
    model.conversationTemplates = premise.conversationTemplates
  }

  let reachProb = 1
  const compound: Record<StoryEnding, number> = { verified: 0, faded: 0, nothing: 0 }
  for (let i = 0; i < stages.length; i++) {
    const shareMap = new Map(stageResults[i].derivation.endings.map((e) => [e.ending, e.probability]))
    if (i < stages.length - 1) {
      const contSet = new Set<StoryEnding>(stages[i].continueOn ?? ['verified', 'faded'])
      let contProb = 0
      for (const e of ['verified', 'faded', 'nothing'] as StoryEnding[]) {
        const p = shareMap.get(e) ?? 0
        if (contSet.has(e)) contProb += p
        else compound[e] += reachProb * p
      }
      reachProb *= contProb
    } else {
      for (const e of ['verified', 'faded', 'nothing'] as StoryEnding[]) {
        compound[e] += reachProb * (shareMap.get(e) ?? 0)
      }
    }
  }
  const compoundEndings = (['verified', 'faded', 'nothing'] as StoryEnding[])
    .map((ending) => ({ ending, probability: round(compound[ending], 4) }))
    .filter((e) => e.probability > 0)
  const compoundIntentShare = round(reachProb * lastResult.derivation.intentShare, 4)

  const derivation: StoryDerivation = {
    title: premise.title ?? firstStage.focus,
    focus: firstStage.focus,
    perceptions,
    mainLine,
    scenes,
    ending: lastResult.derivation.ending,
    mainLineProbability,
    ...(premise.intent ? { intent: premise.intent } : {}),
    intentShare: compoundIntentShare,
    endings: compoundEndings,
    searchMode: stageResults.some((r) => r.derivation.searchMode === 'bounded') ? 'bounded' : 'exact',
    statesExplored,
    truncated,
    nodeCount: Object.keys(nodes).length,
    warnings,
  }

  return { model, derivation }
}

const ENDING_LABEL: Record<StoryEnding, string> = {
  verified: '確かめて終わる',
  faded: '確かめられないまま流れる',
  nothing: '誰も気づかない',
}

const BEAT_LABEL: Record<StoryBeat, string> = {
  noticed: '誰かが違和感を覚える',
  missed: '誰かが気に留めない',
  heard: 'まだ見ていない相手に伝わる',
  shared: '共通の話題になる',
  disagreement: '見方が食い違う',
  letGo: '誰かがそのままにする',
  verified: '誰かが確かめる',
  asked: '気づいていない人が尋ねる',
  realized: '聞いて見直し、違和感を覚える',
  dissolved: '聞いて見直し、違和感が消える',
  confirmed: '聞いて見直しても、違和感が残る',
  unmoved: '聞いて見直しても、気に留めない',
  relayed: '又聞きが伝わる',
  lied: '誰かが嘘をつく',
  misheard: '誰かが聞き違える',
}

const FACTOR_TEXT: Record<WeightFactor['source'], (who: string, value: number) => string> = {
  accuracy: (who, v) => `${who}の知識の正確さ ${v}`,
  severity: (who, v) => `${who}の違和感の強さ ${v}`,
  toldSeverity: (who, v) => `${who}から聞いた違和感の強さ ${v}`,
  listeners: (who, v) => `${who}がまだ話していない相手 ${v}人`,
  lieTendency: (who, v) => `${who}の嘘の傾向 ${v}`,
  mishearRate: (who, v) => `${who}の聞き違いやすさ ${v}`,
}

const FORMULA: Record<StoryActionKind, string> = {
  look: '知識の正確さ',
  relook: '知識の正確さ',
  ask: '相手の違和感の強さ × (1 − 知識の正確さ)',
  tell: '違和感の強さ ÷ まだ話していない相手の数',
  lie: '違和感の強さ × 嘘の傾向 ÷ まだ話していない相手の数',
  verify: '違和感の強さ × 知識の正確さ',
  letGo: '(1 − 違和感の強さ) × (1 − 知識の正確さ)',
}

const ARCHETYPE_FORMULA: Partial<Record<StageArchetype, Partial<Record<StoryActionKind, string>>>> = {
  hazard: {
    ask: '相手の危険度 × (1 − 知識の正確さ × 0.5)',
    tell: '危険度 × 1.25 ÷ まだ話していない相手の数',
    verify: '危険度 × (0.4 + 0.6 × 知識の正確さ)',
    letGo: '(0.4 + 0.6 × 危険度) × (1 − 0.7 × 知識の正確さ)',
  },
  exchange: {
    ask: '相手の違和感の強さ × (1 − 知識の正確さ × 0.6)',
    tell: '違和感の強さ × 0.9 ÷ まだ話していない相手の数',
    verify: '違和感の強さ × (0.3 + 0.7 × 知識の正確さ)',
    letGo: '(0.3 + 0.7 × (1 − 知識の正確さ)) × (0.5 + 0.5 × (1 − 違和感の強さ))',
  },
  inquiry: {
    ask: '相手の違和感の強さ × (1.2 − 0.8 × 知識の正確さ)',
    tell: '違和感の強さ × 1.4 ÷ まだ話していない相手の数',
    verify: '違和感の強さ × (0.5 + 0.5 × 知識の正確さ)',
  },
}

const RELOOK_LABEL: Record<RelookResult, string> = {
  realized: '今度は違和感を覚える',
  dissolved: '違和感が消える',
  confirmed: '違和感が残る',
  unmoved: 'やはり気に留めない',
}

function actionLabel(name: (id: string) => string, a: StoryAction): string {
  const suffix = a.misheard ? '（聞き違い）' : a.relayed ? '（又聞き含む）' : ''
  if (a.kind === 'lie') {
    const modeText = a.lieMode === 'conceal' ? '隠す' : a.lieMode === 'exaggerate' ? '誇張する' : '偽る'
    return `${name(a.actor)}が${name(a.target!)}に嘘をつく（${modeText}）`
  }
  const arch = a.archetype ?? 'anomaly'
  if (arch === 'hazard') {
    if (a.kind === 'look') return `${name(a.actor)}が状況を読む → ${a.result === 'noticed' ? '危険を察知' : '問題なしと見る'}`
    if (a.kind === 'relook') return `${name(a.actor)}が進路を見直す → ${RELOOK_LABEL[a.result as RelookResult]}`
    if (a.kind === 'tell') {
      const out = a.result === 'heard' ? 'まだ見ていない相手に伝わる' : a.result === 'shared' ? '警戒を共有する' : '危険認識が割れる'
      return `${name(a.actor)}が${name(a.target!)}に警戒を伝える${suffix} → ${out}`
    }
    if (a.kind === 'ask') return `${name(a.actor)}が${name(a.target!)}に見立てを聞く${suffix} → 危険の根拠を聞く`
    if (a.kind === 'verify') return `${name(a.actor)}が対策して突破する`
    return `${name(a.actor)}が迂回を選ぶ`
  }
  if (arch === 'exchange') {
    if (a.kind === 'look') return `${name(a.actor)}が条件を見極める → ${a.result === 'noticed' ? '条件差に気づく' : '折り合うと見る'}`
    if (a.kind === 'relook') return `${name(a.actor)}が条件を見直す → ${RELOOK_LABEL[a.result as RelookResult]}`
    if (a.kind === 'tell') {
      const out = a.result === 'heard' ? 'まだ見ていない相手に伝わる' : a.result === 'shared' ? '評価が一致する' : '評価が割れる'
      return `${name(a.actor)}が${name(a.target!)}に評価を共有する${suffix} → ${out}`
    }
    if (a.kind === 'ask') return `${name(a.actor)}が${name(a.target!)}に見立てを尋ねる${suffix} → 相手の見立てを聞く`
    if (a.kind === 'verify') return `${name(a.actor)}が条件を詰めて合意する`
    return `${name(a.actor)}が取引を見送る`
  }
  if (arch === 'inquiry') {
    if (a.kind === 'look') return `${name(a.actor)}が証言の手掛かりを見る → ${a.result === 'noticed' ? '食違いを察知' : '説明通りと見る'}`
    if (a.kind === 'relook') return `${name(a.actor)}が証言を照らし合わせる → ${RELOOK_LABEL[a.result as RelookResult]}`
    if (a.kind === 'tell') {
      const out = a.result === 'heard' ? 'まだ聞いていない相手に伝わる' : a.result === 'shared' ? '矛盾点を共有する' : '見解が割れる'
      return `${name(a.actor)}が${name(a.target!)}に食違いを伝える${suffix} → ${out}`
    }
    if (a.kind === 'ask') return `${name(a.actor)}が${name(a.target!)}に詳しく尋ねる${suffix} → 証言の根拠を聞く`
    if (a.kind === 'verify') return `${name(a.actor)}が裏付けを記録する`
    return `${name(a.actor)}が聞き込みを切り上げる`
  }
  if (a.kind === 'look') return `${name(a.actor)}が見る → ${a.result === 'noticed' ? '違和感を覚える' : '気に留めない'}`
  if (a.kind === 'relook') return `${name(a.actor)}が見直す → ${RELOOK_LABEL[a.result as RelookResult]}`
  if (a.kind === 'tell') {
    const out = a.result === 'heard' ? 'まだ見ていない相手に伝わる' : a.result === 'shared' ? '共通の話題になる' : '見方が食い違う'
    return `${name(a.actor)}が${name(a.target!)}に話す${suffix} → ${out}`
  }
  if (a.kind === 'ask') return `${name(a.actor)}が${name(a.target!)}に尋ねる${suffix} → 相手の見方を聞く`
  if (a.kind === 'verify') return `${name(a.actor)}が確かめる`
  return `${name(a.actor)}がそのままにする`
}

/** how hearing others changed the expectation the person looked with, and what the engine judged */
function judgmentText(name: (id: string) => string, prop: (key: string) => string, f: PerceptionFact | undefined): string | undefined {
  if (!f?.heardFrom?.length) return undefined
  // blended values can run to many decimals; four significant digits are enough to read the judgment
  const n = (value: number) => String(Number(value.toPrecision(4)))
  const expected = f.ownExpected === undefined
    ? `${prop(f.property)}の見込み ${n(f.expected)} を持った`
    : f.ownExpected === f.expected ? `${prop(f.property)}の見込みは ${n(f.expected)} のまま` : `${prop(f.property)}の見込みを ${n(f.ownExpected)}→${n(f.expected)} に改めた`
  const tolerance = f.ownTolerance === undefined
    ? `許容幅は ${n(f.tolerance)}`
    : f.ownTolerance === f.tolerance ? `許容幅は ${n(f.tolerance)} のまま` : `許容幅を ${n(f.ownTolerance)}→${n(f.tolerance)} に改めた`
  const judged = f.noticed ? `違和感（強さ ${f.severity}）` : '気に留めない'
  const notes: string[] = []
  if (f.relayedFrom?.length) notes.push(`又聞き: ${f.relayedFrom.map(name).join('・')}`)
  if (f.liedBy?.length) notes.push(`嘘: ${f.liedBy.map(name).join('・')}`)
  if (f.misheardFrom?.length) notes.push(`聞き違い: ${f.misheardFrom.map(name).join('・')}`)
  const tagText = notes.length > 0 ? `〔${notes.join('／')}〕` : ''
  return `${f.heardFrom.map(name).join('と')}の話を聞いて${tagText}、${expected}、${tolerance}。幅 ${n(f.rangeMin)}〜${n(f.rangeMax)} に対して実際は ${n(f.actual)}（ずれ ${n(f.deviation)}）→ ${judged}`
}

/** Wording for one action of a derivation, for screens that show why it was probable. */
export function explainAction(premise: StoryPremise, action: StoryAction): ActionExplanation {
  const name = (id: string) => premise.characters[id]?.name ?? id
  const prop = (key: string) => premise.wording?.propertyNames?.[key] ?? key
  const heard = action.factors.some((f) => f.source === 'toldSeverity')
  const judgment = judgmentText(name, prop, action.perception)
  const archFormula = action.archetype ? ARCHETYPE_FORMULA[action.archetype]?.[action.kind] : undefined
  return {
    label: actionLabel(name, action),
    formula: heard ? '知識の正確さ ＋ 聞いた違和感の強さ' : (archFormula ?? FORMULA[action.kind]),
    factors: action.factors.map((f) => FACTOR_TEXT[f.source](name(f.character), f.value)),
    ...(judgment ? { judgment } : {}),
  }
}

export function endingLabel(ending: StoryEnding): string {
  return ENDING_LABEL[ending]
}

export function beatLabel(beat: StoryBeat): string {
  return BEAT_LABEL[beat]
}

/** Readable account of a derivation: what the engine judged, the story, and why each step was probable. */
export function describeDerivation(premise: StoryPremise, derivation: StoryDerivation): string {
  const name = (id: string) => premise.characters[id]?.name ?? id
  const prop = (key: string) => premise.wording?.propertyNames?.[key] ?? key
  const pct = (p: number) => `${(p * 100).toFixed((p > 0 && p < 0.1) || (p > 0.9 && p < 1) ? 1 : 0)}%`
  const lines: string[] = []
  const label = (a: StoryAction) => actionLabel(name, a)

  lines.push(`# 前提から組んだ物語: ${derivation.title}`, '')
  lines.push('## エンジンが前提から判断したこと（必然）', '')
  lines.push('| 人物 | 分野（知識の正確さ） | 見込み | 許容の幅 | 実際 | ずれ（1超で違和感） | 判断 |')
  lines.push('|---|---|---|---|---|---|---|')
  for (const f of derivation.perceptions) {
    const domain = f.profileMatch === 'general' ? `${f.domain}→general` : f.domain
    lines.push(
      `| ${name(f.character)} | ${domain}（${f.accuracy}） | ${prop(f.property)} ${f.expected} | ${f.rangeMin}〜${f.rangeMax} | ${f.actual} | ${f.deviation} | ${f.noticed ? `違和感（強さ ${f.severity}）` : '気づかない'} |`,
    )
  }
  lines.push('', '## 組み上がった物語（蓋然）', '')
  if (derivation.intent) {
    const wants = [
      ...(derivation.intent.include ?? []).map((b) => BEAT_LABEL[b]),
      ...(derivation.intent.ending ? [`結末は「${ENDING_LABEL[derivation.intent.ending]}」`] : []),
    ]
    lines.push(`作者の意図: ${wants.join('、')}。この意図を満たす展開は、起こりうる展開全体の ${pct(derivation.intentShare)}。その中で最も蓋然なものを選んだ。`, '')
  }
  if (derivation.mainLine.length === 0) lines.push('出来事は起きませんでした。')
  derivation.mainLine.forEach((step, i) => {
    const a = step.action
    const why = a.factors.map((f) => FACTOR_TEXT[f.source](name(f.character), f.value)).join('、')
    lines.push(`${i + 1}. **${label(a)}** — 蓋然 ${pct(a.probability)}（${why}）`)
    const others = step.options.filter((o) => o.key !== a.key)
    const judgment = judgmentText(name, prop, a.perception)
    if (judgment) lines.push(`   - 見込みの変化: ${judgment}`)
    if (others.length > 0) lines.push(`   - 他に起こりえたこと: ${others.map((o) => `${label(o)} ${pct(o.probability)}`).join(' / ')}`)
  })
  lines.push('', `結末: **${ENDING_LABEL[derivation.ending]}**（この道筋1本の蓋然 ${Number((derivation.mainLineProbability * 100).toPrecision(2))}%。同じ出来事でも順番が違えば別の道筋に数えるため、1本の値は小さい）`, '')
  lines.push('## この前提から起こりうる結末の割合', '')
  lines.push('| 結末 | 割合 |', '|---|---|')
  for (const e of derivation.endings) lines.push(`| ${ENDING_LABEL[e.ending]} | ${pct(e.probability)} |`)
  const modeNote = derivation.searchMode === 'bounded'
    ? '（近似: ビーム探索＋加重ロールアウトによる推定値）'
    : derivation.truncated ? '（上限で打ち切り。割合は調べた範囲の値）' : ''
  lines.push('', `調べた状態 ${derivation.statesExplored}${modeNote}、物語の場面 ${derivation.nodeCount}。`)
  if (derivation.warnings.length > 0) {
    lines.push('', '## 使えなかった前提', '')
    for (const w of derivation.warnings) lines.push(`- ${w}`)
  }
  return `${lines.join('\n')}\n`
}

function mergeWordingLayer(base: PremiseWording | undefined, overlay: PremiseWording | undefined): PremiseWording | undefined {
  if (!base && !overlay) return undefined
  const propertyNames = { ...(base?.propertyNames ?? {}), ...(overlay?.propertyNames ?? {}) }
  const patterns = { ...(base?.patterns ?? {}), ...(overlay?.patterns ?? {}) }
  const inquiry = overlay?.inquiry ?? base?.inquiry
  return {
    ...(inquiry ? { inquiry: structuredClone(inquiry) } : {}),
    ...(Object.keys(propertyNames).length > 0 ? { propertyNames } : {}),
    ...(Object.keys(patterns).length > 0 ? { patterns } : {}),
  }
}

/**
 * Extract the authorable expression layer (wording patterns, paraphrase lexicon,
 * conversation templates, and entity descriptions) from an existing model and optional premise.
 */
export function extractExpressionLayer(model: Model, premise?: StoryPremise): StoryExpressionLayer {
  const layer: StoryExpressionLayer = {}
  if (premise?.wording) {
    layer.wording = structuredClone(premise.wording)
  }
  if (premise?.stages?.some((s) => s.wording)) {
    layer.stageWording = Object.fromEntries(
      premise.stages.filter((s) => s.wording).map((s) => [s.id, structuredClone(s.wording!)]),
    )
  }
  if (model.paraphraseLexicon && Object.keys(model.paraphraseLexicon).length > 0) {
    layer.paraphraseLexicon = structuredClone(model.paraphraseLexicon)
  } else if (premise?.paraphraseLexicon && Object.keys(premise.paraphraseLexicon).length > 0) {
    layer.paraphraseLexicon = {}
  }
  if (model.conversationTemplates && model.conversationTemplates.length > 0) {
    layer.conversationTemplates = structuredClone(model.conversationTemplates)
  } else if (premise?.conversationTemplates && premise.conversationTemplates.length > 0) {
    layer.conversationTemplates = []
  }
  const entityDescriptions: Record<string, EntityExpressionOverlay> = {}
  for (const [id, ent] of Object.entries(model.entities ?? {})) {
    if (id === 'world_env') continue
    if (ent.description !== undefined && ent.description !== '') {
      entityDescriptions[id] = { description: ent.description }
    }
  }
  if (Object.keys(entityDescriptions).length > 0) {
    layer.entityDescriptions = entityDescriptions
  }
  return layer
}

/**
 * Overlay an extracted or authored expression layer onto a premise without mutating the input.
 */
export function applyExpressionLayerToPremise(premise: StoryPremise, expression: StoryExpressionLayer): StoryPremise {
  const next = structuredClone(premise)
  const mergedWording = mergeWordingLayer(next.wording, expression.wording)
  if (mergedWording) next.wording = mergedWording

  if (next.stages && expression.stageWording) {
    next.stages = next.stages.map((stage) => {
      const overlay = expression.stageWording![stage.id]
      if (!overlay) return stage
      const merged = mergeWordingLayer(stage.wording, overlay)
      return merged ? { ...stage, wording: merged } : stage
    })
  }
  if (expression.paraphraseLexicon) {
    if (Object.keys(expression.paraphraseLexicon).length > 0) {
      next.paraphraseLexicon = structuredClone(expression.paraphraseLexicon)
    } else {
      delete next.paraphraseLexicon
    }
  }
  if (expression.conversationTemplates) {
    if (expression.conversationTemplates.length > 0) {
      next.conversationTemplates = structuredClone(expression.conversationTemplates)
    } else {
      delete next.conversationTemplates
    }
  }
  if (expression.entityDescriptions) {
    for (const [id, overlay] of Object.entries(expression.entityDescriptions)) {
      if (next.entities[id] && overlay.description !== undefined) {
        next.entities[id].description = overlay.description
      }
    }
  }
  return next
}

/**
 * Regenerate the structural node graph from updated premises while keeping human-authored
 * lexicon slots, conversation templates, wording patterns, and entity descriptions.
 */
export function regenerateWithExpression(
  premise: StoryPremise,
  existingModel: Model,
  options: GenerateStoryOptions = {},
): GeneratedStory {
  const layer = extractExpressionLayer(existingModel, premise)
  const merged = applyExpressionLayerToPremise(premise, layer)
  return generateStory(merged, options)
}
