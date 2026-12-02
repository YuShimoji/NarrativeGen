export const STORAGE_KEY = 'ng-studio:wave2-acceptance'

export const VERDICTS = [
  { value: 'unverified', label: '未確認' },
  { value: 'pass', label: '近い / pass' },
  { value: 'partial', label: '一部違う（要調整）' },
  { value: 'fail', label: '違う / fail' },
]

export const WAVE3_TRACKS = [
  { id: '3A', label: '3A: Studio完結と旧Web Tester退役（残編集UI・前提入力本番化・checkModel改善）' },
  { id: '3B', label: '3B: 前提生成の力学拡張（複数物・時間・又聞き/嘘）と4人以上スケール対策' },
  { id: '3C', label: '3C: 外部接続の実運用化（Unity配布Player・VastCore・WritingPage往復）' },
]

export const ACCEPTANCE_ITEMS = [
  {
    id: 'w2-premise-e2e',
    required: true,
    title: '1. 自作前提から一本を作る（制作経路の受入）',
    decides: '前提入力→試算→再生→編集→保存→再読込の一連フローが実作品制作に使えるか',
    links: [
      { label: '前提入力を開く', href: './premise-draft.html' },
      { label: 'Studio トップ', href: './' },
    ],
    steps: [
      '「自分の前提を作る」で物・性質・人物を入力し（任意で多段の場・環境・語彙も有効化）、「試算する」を押す',
      '「この物語を開く」で別タブに開き、結末まで再生して右列の判断・蓋然を読む',
      '「この場面を編集」で本文または語彙を編集し、即座に反映されることを確認する',
      '「物語を保存」で JSON を保存し、一覧の「物語のファイルを開く…」から開き直して内容が保たれることを確認する',
      '前提入力画面で「前提を保存」→「前提を開く」を試し、再読込後に再試算できることを確認する',
    ],
  },
  {
    id: 'w2-probability-grow',
    required: true,
    title: '2. 蓋然の欄と「写して育てる」の受入',
    decides: '物語を進めながら右列の蓋然と理由・見込みの変化を読めるか、写した後の編集で困らないか',
    links: [
      { label: 'チーズバーガー（聞いた話で見方が変わる）を開く', href: './?story=cheeseburger-weight-hearsay', story: 'cheeseburger-weight-hearsay' },
      { label: '多段サンプル（峡谷踏査）を開く', href: './?story=canyon-traverse-survey', story: 'canyon-traverse-survey' },
    ],
    steps: [
      '右列の先頭「蓋然」で、その場面の可能な行為・割合・重みの内訳が読めることを確認する',
      '「主線」の選択肢を進め、「ここへ来た行為」の下で見込みと許容幅の変化が読めることを確認する',
      '「この場面を編集」で本文を少し変え、蓋然欄に「前提から組んだ物語と違っています」と出ることを確認する',
      '（任意）「写して育てる」を押し、models/examples/ に別名保存される挙動を確認する（不要な写しは後で削除可）',
    ],
  },
  {
    id: 'w2-studio-edit',
    required: true,
    title: '3. Studio 編集の完結性と旧 Web Tester 退役判断',
    decides: '旧 Web Tester を開かずに知識ルール・知覚・人物と物を直せるか、旧画面を退役できるか',
    links: [
      { label: 'レシートの矛盾（選択肢の開閉）を開く', href: './?story=procedural-choice-spine-probe', story: 'procedural-choice-spine-probe' },
    ],
    steps: [
      '「ミラに書庫の記憶と照合してもらう」を選び、「この場面を編集」を押す',
      '条件の知識ルールで credibility の予想を 50→70 に変え、右列が「気づいた✓」→「気づいていない✗」に変わって選択肢が閉じるのを確認する',
      '「人物と物」で Mira の許容幅変更、または「＋効果」で知覚追加を試し、右列が即時に再トレースされることを確認する',
      '（保存を試した場合は git checkout -- models/examples/procedural-choice-spine-probe.json で元に戻せる）',
    ],
  },
  {
    id: 'w2-g0-originality',
    required: true,
    title: '4. G0 独自性の基準確認',
    decides: '知識プロファイルと知覚方針による分岐差が、旧来フラグ ADV と違う物語体験として伝わるか',
    links: [
      { label: 'レシートの矛盾（独自性の検証）を開く', href: './?story=originality-spine-probe', story: 'originality-spine-probe' },
    ],
    steps: [
      '2つの結末をそれぞれ最後まで再生して比較する',
      '右列の判断根拠と本文・選択肢の変化が、旧来フラグ管理と異なる手応えになっているか判定する',
    ],
  },
  {
    id: 'w2-writingpage-merge',
    required: false,
    title: '5.（任意）WritingPage wp-ng-0.3 非破壊反映の確認',
    decides: 'Story Wiki＋章原稿を Studio へ非破壊反映した際、条件・効果・知識プロファイルが保たれるか',
    links: [
      { label: '藍布の耳を開く', href: './?story=blue-selvedge', story: 'blue-selvedge' },
    ],
    sampleFiles: ['docs/samples/writingpage/wp-ng-0.3-wiki-chapters.json'],
    steps: [
      '物語一覧の「WritingPageの原稿を今の物語へ反映…」から docs/samples/writingpage/wp-ng-0.3-wiki-chapters.json を選ぶ',
      '本文・Wiki が反映されつつ、既存条件・効果が維持されていることを実行／点検で確認する',
    ],
  },
]

const VALID_VERDICTS = new Set(VERDICTS.map((v) => v.value))
const VALID_TRACKS = new Set(WAVE3_TRACKS.map((t) => t.id))

export function createInitialState() {
  const items = {}
  for (const item of ACCEPTANCE_ITEMS) {
    items[item.id] = {
      verdict: 'unverified',
      checked: item.steps.map(() => false),
      note: '',
    }
  }
  return {
    items,
    wave3Tracks: [],
    wave3Note: '',
  }
}

export function normalizeAcceptanceState(raw) {
  const state = createInitialState()
  if (!raw || typeof raw !== 'object') return state
  const rawItems = raw.items && typeof raw.items === 'object' ? raw.items : {}
  for (const item of ACCEPTANCE_ITEMS) {
    const entry = rawItems[item.id]
    if (!entry || typeof entry !== 'object') continue
    if (VALID_VERDICTS.has(entry.verdict)) state.items[item.id].verdict = entry.verdict
    if (Array.isArray(entry.checked)) {
      state.items[item.id].checked = item.steps.map((_, idx) => Boolean(entry.checked[idx]))
    }
    if (typeof entry.note === 'string') state.items[item.id].note = entry.note
  }
  if (Array.isArray(raw.wave3Tracks)) {
    state.wave3Tracks = raw.wave3Tracks.filter((id) => VALID_TRACKS.has(id))
  }
  if (typeof raw.wave3Note === 'string') state.wave3Note = raw.wave3Note
  return state
}

export function summarizeAcceptance(state) {
  const requiredItems = ACCEPTANCE_ITEMS.filter((item) => item.required)
  const requiredJudged = requiredItems.filter((item) => state.items[item.id]?.verdict !== 'unverified').length
  let doneSteps = 0
  let totalSteps = 0
  for (const item of ACCEPTANCE_ITEMS) {
    totalSteps += item.steps.length
    const checked = state.items[item.id]?.checked ?? []
    doneSteps += checked.filter(Boolean).length
  }
  return {
    requiredJudged,
    requiredTotal: requiredItems.length,
    doneSteps,
    totalSteps,
  }
}

function verdictLabel(value) {
  return VERDICTS.find((v) => v.value === value)?.label ?? '未確認'
}

export function formatAcceptanceReport(state, dateStr = new Date().toISOString().slice(0, 10)) {
  const summary = summarizeAcceptance(state)
  const lines = [
    `# Wave 2 受入確認結果（${dateStr}）`,
    '',
    `- 必須判定: ${summary.requiredJudged} / ${summary.requiredTotal} 件`,
    `- 確認ステップ: ${summary.doneSteps} / ${summary.totalSteps} 件`,
    '',
    '| 項目 | 種別 | 判定 | 手順 | メモ |',
    '|---|---|---|---|---|',
  ]

  for (const item of ACCEPTANCE_ITEMS) {
    const entry = state.items[item.id] ?? { verdict: 'unverified', checked: [], note: '' }
    const checkedCount = entry.checked.filter(Boolean).length
    const noteCell = (entry.note || '').trim().replace(/\r?\n+/g, ' / ').replace(/\|/g, '\\|') || '—'
    lines.push(
      `| ${item.title} | ${item.required ? '必須' : '任意'} | ${verdictLabel(entry.verdict)} | ${checkedCount}/${item.steps.length} | ${noteCell} |`,
    )
  }

  lines.push('', '## Wave 3 希望トラック・方針メモ')
  if (state.wave3Tracks.length > 0) {
    for (const id of state.wave3Tracks) {
      const track = WAVE3_TRACKS.find((t) => t.id === id)
      lines.push(`- ${track ? track.label : id}`)
    }
  } else {
    lines.push('- （未選択・AI 推奨順にお任せ）')
  }
  if (state.wave3Note.trim()) {
    lines.push('', state.wave3Note.trim())
  }
  return lines.join('\n')
}
