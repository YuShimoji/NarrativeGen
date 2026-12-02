import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ACCEPTANCE_ITEMS,
  createInitialState,
  formatAcceptanceReport,
  normalizeAcceptanceState,
  summarizeAcceptance,
} from '../src/acceptance-data.js'

const repoRoot = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)))

test('all referenced story samples and writingpage fixtures exist', () => {
  for (const item of ACCEPTANCE_ITEMS) {
    for (const link of item.links) {
      if (!link.story) continue
      const inExamples = fs.existsSync(path.join(repoRoot, 'models/examples', `${link.story}.json`))
      const inGenerated = fs.existsSync(path.join(repoRoot, 'models/generated', `${link.story}.json`))
      assert.ok(inExamples || inGenerated, `missing story model for ${link.story}`)
    }
    for (const file of item.sampleFiles ?? []) {
      assert.ok(fs.existsSync(path.join(repoRoot, file)), `missing sample file ${file}`)
    }
  }
})

test('acceptance state normalization and Markdown report formatting include verdicts, steps, notes, and wave 3 tracks', () => {
  const initial = createInitialState()
  assert.equal(summarizeAcceptance(initial).requiredJudged, 0)

  const normalized = normalizeAcceptanceState({
    items: {
      'w2-premise-e2e': {
        verdict: 'partial',
        checked: [true, true, false, false, false],
        note: '3段目の編集欄が欲しい\n保存は問題なし',
      },
      'w2-g0-originality': {
        verdict: 'pass',
        checked: [true, true],
        note: '',
      },
    },
    wave3Tracks: ['3A', 'invalid', '3B'],
    wave3Note: 'まず Studio 編集を完結させたい',
  })

  const summary = summarizeAcceptance(normalized)
  assert.equal(summary.requiredJudged, 2)
  assert.equal(summary.requiredTotal, 4)
  assert.equal(summary.doneSteps, 4)

  const report = formatAcceptanceReport(normalized, '2026-12-02')
  assert.match(report, /^# Wave 2 受入確認結果（2026-12-02）/m)
  assert.match(report, /必須判定: 2 \/ 4 件/)
  assert.match(report, /一部違う（要調整）/)
  assert.match(report, /3段目の編集欄が欲しい \/ 保存は問題なし/)
  assert.match(report, /3A: Studio完結と旧Web Tester退役/)
  assert.match(report, /3B: 前提生成の力学拡張/)
  assert.doesNotMatch(report, /invalid/)
  assert.match(report, /まず Studio 編集を完結させたい/)
})
