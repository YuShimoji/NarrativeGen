# User Request Ledger

ユーザーの継続要望・差分要求・backlog を保持する台帳。

## 現在有効な要求

- 2026-12-02: Wave 1（Studio ビルド・CI 統合、C# SDK 警告整理、正本同期）を実施し、Wave 2 の確認手段（Studio 受入確認ページ）を構築する。Wave 3 以降は推奨対応を基本方針としつつ、判断タスクが大きいため都度分かりやすく説明しながら進める。
- 2026-12-01: 残タスクフォローアップ（「NarrativeGenの現状評価と統合テスト方針」の未確認解消＋A4 `wp-ng-0.3` 実装・一貫検証、事前承認・推奨自動適用）。VastCore `6000.3.6f1` EditMode（5/5）・Studio実ブラウザ操作確認の後、Story Wiki＋章連携 `wp-ng-0.3` と非破壊マージを実装・検証済み。
- 2026-11-30: 「NarrativeGen＋WritingPage＋VastCoreへの組み込みテスト確認まで一貫して扱えるようにしたい」「あらかじめ組み込まれた固定化したストーリーではなく、動的にストーリーを生成したい」「WritingPageのWiki連携＋章との連携はできると良いです。ただしまだ構想段階です」「今後の開発についてGrill-meで進めたいです。より推奨が自動適用できるならそれでも良いです」 -- 第1回（`runtime_state_driven` 等）に続き第2回推奨4項目（A1二層分離 `StoryExpressionLayer`・A2場面アーキタイプ `anomaly`/`hazard`/`exchange`/`inquiry`・A3 VastCore `ScreenFrameBuilder` 直結・A4 VastCore接続後に `wp-ng-0.3`）を確定・適用。`wp-ng-0.3` は [SP-WP-001](specs/writingpage-io-contract.md) に反映。

- 2026-11-25: 「このプロジェクトを利用して、Morrowind風の聞いて回るクエストの一つを作成してください。ウィンドウなどUIもそれらしくできればなお良いです。」 — Studioの見本[七人目の渡し賃](../models/examples/ash-ferry.json)。

- 2026-11-22: 「このプロジェクトの構築しようとしている開発ワークフローを体系化したい」「このプロジェクトが実現しようとしているストーリー構築方法についてより具体化したい」「前提をいくつか与えただけで蓋然的にストーリーが構築できるシステムのプロトタイプを構築したい」 -- 初版は [SP-PIPE-001](specs/pipeline-workflow.md) と [SP-PREMISE-001](specs/premise-driven-story.md)。「開発ワークフロー」が物語を作る工程を指すことは同日userが確認（「合っている」）。方式の採否は同日回答済み（SP-PREMISE-001 4節）
- 2026-11-22: 「プロジェクト再スタートの意味合いが強いため、ここまでの障害になっている規則などは強めに整理して良いです。」「AIへの禁止がブロッカーになっている場合全て推奨で再検討したいです。かなり古いルールばかりになっているため。」 -- 規則を [REPO_LOCAL_RULES.md](REPO_LOCAL_RULES.md) の1ファイルへ整理し、`docs/ai/`を廃止した
- 2026-11-22: 前提から組む物語の行為について (問い `01M81TNDSDKW3DMTH8MN8CXVJ5` のメモ) 「人物ごとの設定というより状況と前提などの組み合わせで、この人物だからこの経路が塞がれる、という作りではなくしたい。」選択は「行為の種類を増やす」「行為の結果で見込みが変わるようにする」、足す行為は「尋ねる」「見直す」
- 2026-11-23: 尋ねる・見直すの重みと見込みの混ぜ方 (SP-PREMISE-001 4.3節) について「採る」
- WritingPage 連携 (双方向テキスト受け渡し) -- 2026-11-26 userの依頼で着手。SP-WP-001 0.2と画面フレーム SP-SCREEN-001 を実装（WritingPage側のUI接続は未）
- Pipeline 定義の完了と AUTHORING_GUIDE.md の全5ステージ拡張 (Decision #5)
- 意思決定・手動確認地点で区切りを設け、プランを提示する
- 監修 AI は実装手順を細切れにせず、1 bottleneck を閉じる成果契約として Prompt を渡す
- 開発 AI はスコープ内の可逆な判断、関連修正、ローカル検証、正本同期、git follow-through を連続して行い、routine な継続許可を求めない
- 高主観な UI・言語・コンテンツ・色・フォント・アニメーション変更では、実装前に異質な方向案と比較材料を出し、人間の高位判断後は一まとまりで実装・レビューする
- 進捗と次作業は `HANDOVER.md` の current snapshot に集約し、GitHub 上から同じ内容を確認可能にする。手動更新の Wiki や status 文書を第二正本にしない
- 今後、外部 status 面を設ける場合は正本から自動投影する。GitHub Pages / Wiki 初期化のような外部公開は人間の承認後に行う
- material slice の CLOSE では、検証鮮度、未決事項、触らない範囲、次回確認ファイル、remote parity を current snapshot に残して push し、別端末が会話ログなしで再開できる状態にする

## 未反映の是正要求

- GitHub Pages または Wiki による外部 Project Cockpit は未実装。内部正本の整理と再発防止を先に完了し、公開方式と公開範囲を決めてから着手する

## Backlog Delta

| ID | 項目 | 優先度 | 状態 |
|----|------|--------|------|
| B-001 | Unity SDK 残パリティ (SP-UNITY-001 96% → 100%) | 高 | 完了（C# createEvent runtime、expandTemplate 主要エッジ、ローカル NuGet pack 準備。公開は human-owned） |
| B-002 | SP-PLAY-001 BGM 手動ブラウザ確認 → 100% | 中 | 完了（`play-media-bgm-ac.spec.js` + 検証表 Pass。耳視聴は任意） |
| B-003 | Visual evidence 再取得 (スクリーンショット消失) | 中 | 未着手 |
| B-004 | Dynamic Text エクスポート変換ルール定義 | 低 | 未着手 (JSON 主軸で回避可能) |
| B-005 | CI 統合 (spec-index / encoding-safety / models-sync checks) | 中 | 完了（governance job） |
| B-006 | GUI Undo/Redo 手動回帰テスト | 中 | 未着手 |

## 今後明文化すべきこと

- WritingPage 連携の具体設計 (データフォーマット、インターフェース) -- `docs/specs/writingpage-io-contract.md` に最小契約を定義済み
- Stage 1 → 2 のデータ引き継ぎ方法の改善策

## ロードマップ上の扱い（2026-04 更新）

- 参照: `docs/plans/DEVELOPMENT_PLAN.md`
- WritingPage 連携は **長期トラック（3〜6か月）** で扱う
- 着手条件:
  - 外部フォーマットが安定していること
  - 入出力契約（最小フィールド）が確定していること
  - 先行して短期（SP-PLAY / SP-UNITY / E2E安定化）が完了していること
  - `docs/specs/writingpage-io-contract.md` の着手ゲートを満たすこと

## 運用ルール

- 会話で一度出た要求のうち、次回以降も効くものをここへ残す
- 単なる感想ではなく、仕様・設計・backlog に効くものを優先する
