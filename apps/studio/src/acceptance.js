import {
  ACCEPTANCE_ITEMS,
  STORAGE_KEY,
  VERDICTS,
  WAVE3_TRACKS,
  createInitialState,
  formatAcceptanceReport,
  normalizeAcceptanceState,
  summarizeAcceptance,
} from './acceptance-data.js'
import { esc } from './format.js'

const summaryEl = document.getElementById('accept-summary')
const itemsEl = document.getElementById('accept-items')
const tracksEl = document.getElementById('accept-wave3-tracks')
const wave3NoteEl = document.getElementById('accept-wave3-note')
const previewEl = document.getElementById('accept-preview')
const statusEl = document.getElementById('accept-status')
const copyBtn = document.getElementById('accept-copy')
const downloadBtn = document.getElementById('accept-download')
const resetBtn = document.getElementById('accept-reset')

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? normalizeAcceptanceState(JSON.parse(raw)) : createInitialState()
  } catch {
    return createInitialState()
  }
}

let state = loadState()

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage quota/privacy-mode errors
  }
}

function updateSummaryAndPreview() {
  const s = summarizeAcceptance(state)
  const doneClass = s.requiredJudged === s.requiredTotal ? ' is-done' : ''
  summaryEl.innerHTML = `
    <span class="accept-pill${doneClass}">必須判定: ${s.requiredJudged} / ${s.requiredTotal}</span>
    <span class="accept-pill">手順チェック: ${s.doneSteps} / ${s.totalSteps}</span>
  `
  previewEl.value = formatAcceptanceReport(state)
}

function renderAll() {
  itemsEl.innerHTML = ACCEPTANCE_ITEMS.map((item) => {
    const entry = state.items[item.id]
    const stepsHtml = item.steps.map((step, idx) => {
      const checked = Boolean(entry.checked[idx])
      return `<li>
        <label class="accept-step-label${checked ? ' is-checked' : ''}">
          <input type="checkbox" data-step-item="${esc(item.id)}" data-step-idx="${idx}"${checked ? ' checked' : ''} />
          <span>${esc(step)}</span>
        </label>
      </li>`
    }).join('')

    const linksHtml = item.links.map((link) =>
      `<a class="btn btn-small accept-open-link" href="${esc(link.href)}" target="_blank" rel="noopener">${esc(link.label)} ↗</a>`,
    ).join('')

    const verdictsHtml = VERDICTS.map((v) => {
      const checked = entry.verdict === v.value ? ' checked' : ''
      return `<label class="accept-verdict-option">
        <input type="radio" name="verdict-${esc(item.id)}" data-verdict-item="${esc(item.id)}" value="${esc(v.value)}"${checked} />
        <span>${esc(v.label)}</span>
      </label>`
    }).join('')

    const sampleFilesHtml = item.sampleFiles?.length
      ? `<p class="sub">使用ファイル: ${item.sampleFiles.map((f) => `<code class="term">${esc(f)}</code>`).join(' ')}</p>`
      : ''

    return `<article class="card accept-card" data-item-id="${esc(item.id)}">
      <div class="accept-card-head">
        <h2>${esc(item.title)}</h2>
        <span class="accept-badge${item.required ? '' : ' is-optional'}">${item.required ? '必須' : '任意'}</span>
      </div>
      <p class="sub">決まること: ${esc(item.decides)}</p>
      <div class="accept-links">${linksHtml}</div>
      ${sampleFilesHtml}
      <ul class="accept-steps">${stepsHtml}</ul>
      <fieldset class="accept-verdicts">
        <legend>判定</legend>
        ${verdictsHtml}
      </fieldset>
      <label class="accept-note-label">
        <span>引っかかった点・不足している要素</span>
        <textarea rows="2" data-note-item="${esc(item.id)}" placeholder="気になった操作・読みにくかった箇所・足りない機能など">${esc(entry.note)}</textarea>
      </label>
    </article>`
  }).join('')

  tracksEl.innerHTML = WAVE3_TRACKS.map((track) => {
    const checked = state.wave3Tracks.includes(track.id) ? ' checked' : ''
    return `<label class="accept-track-item">
      <input type="checkbox" data-wave3-track="${esc(track.id)}"${checked} />
      <span>${esc(track.label)}</span>
    </label>`
  }).join('')

  wave3NoteEl.value = state.wave3Note
  updateSummaryAndPreview()
}

itemsEl.addEventListener('change', (event) => {
  const stepBox = event.target.closest('input[data-step-item]')
  if (stepBox) {
    const { stepItem, stepIdx } = stepBox.dataset
    state.items[stepItem].checked[Number(stepIdx)] = stepBox.checked
    stepBox.closest('.accept-step-label')?.classList.toggle('is-checked', stepBox.checked)
    saveState()
    updateSummaryAndPreview()
    return
  }

  const verdictRadio = event.target.closest('input[data-verdict-item]')
  if (verdictRadio) {
    state.items[verdictRadio.dataset.verdictItem].verdict = verdictRadio.value
    saveState()
    updateSummaryAndPreview()
  }
})

itemsEl.addEventListener('input', (event) => {
  const noteArea = event.target.closest('textarea[data-note-item]')
  if (!noteArea) return
  state.items[noteArea.dataset.noteItem].note = noteArea.value
  saveState()
  updateSummaryAndPreview()
})

tracksEl.addEventListener('change', (event) => {
  const box = event.target.closest('input[data-wave3-track]')
  if (!box) return
  const id = box.dataset.wave3Track
  const set = new Set(state.wave3Tracks)
  if (box.checked) set.add(id)
  else set.delete(id)
  state.wave3Tracks = WAVE3_TRACKS.map((t) => t.id).filter((tid) => set.has(tid))
  saveState()
  updateSummaryAndPreview()
})

wave3NoteEl.addEventListener('input', () => {
  state.wave3Note = wave3NoteEl.value
  saveState()
  updateSummaryAndPreview()
})

copyBtn.addEventListener('click', async () => {
  const text = previewEl.value
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      throw new Error('clipboard unavailable')
    }
    statusEl.textContent = '返却用レポートをクリップボードにコピーしました。チャットにそのまま貼り付けられます。'
  } catch {
    previewEl.focus()
    previewEl.select()
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy')
    statusEl.textContent = ok
      ? '返却用レポートをクリップボードにコピーしました。'
      : '自動コピーできませんでした。下の欄を選択して Ctrl+C でコピーしてください。'
  }
})

downloadBtn.addEventListener('click', () => {
  const blob = new Blob([previewEl.value + '\n'], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'wave2-acceptance-report.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  statusEl.textContent = 'wave2-acceptance-report.md を保存しました。'
})

resetBtn.addEventListener('click', () => {
  if (!window.confirm('チェック状況とメモを初期状態に戻しますか？')) return
  state = createInitialState()
  saveState()
  renderAll()
  statusEl.textContent = '入力内容をリセットしました。'
})

renderAll()
