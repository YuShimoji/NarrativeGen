# NarrativeGen 再開先

使えるもの・接続の詳細・残る作業は [HANDOVER.md](HANDOVER.md)、工程の全体は [SP-PIPE-001](docs/specs/pipeline-workflow.md)、規則は [作業規則](docs/REPO_LOCAL_RULES.md)。
この文書は現在地・判断待ち・再開点だけを持つ。

## 目標と完成条件

作者が物と人物の知識を一度定義すれば、エンジンが違和感・出来事・文章・選択肢の開閉を決定論で導き、作者がその判断を Studio で確かめられる物語生成システムにする。
UnityChatNovelGame・WritingPage・VastCore と同じ物語を往復できることを含む。詳細は [HANDOVER.md](HANDOVER.md) と [SP-PREMISE-001](docs/specs/premise-driven-story.md)。

## 現在地

- 対象: `main` @ `947c401`（Wave 3B 見本 harbor-bell-rumor と AUTHORING_GUIDE の Studio 対応）。
- 通常入口: `npm run dev:studio` → Studio（5185番）。
- 到達点: Wave 2 受入・G0・Wave 3A（旧 Web Tester 退役）・Wave 3B（TS エンジン・Studio・C# SDK）・Wave 3C-1（UnityChatNovelGame 追従・配布 Player）まで完了。
- 画面フレーム SP-SCREEN-001 は TS と C# SDK で一致。WritingPage 契約は SP-WP-001 0.3。
- ゲーム層（演出・Public Studio・Sites adapter）は凍結中で、再開は本人が決める。

## 判断待ち

| ID | 問い | 選択肢 | 選ぶと変わること | 止まっている作業 | Recordinator Q |
|---|---|---|---|---|---|
| N1 | 次に着手する接続 | 3C-2 VastCore／3C-3 WritingPage／時間経過・複数物の力学 | 次の Wave の対象が決まる | Wave 3C-2・3C-3 の着手 | `01M8ZG0E3BXRJBKBYEGR4Q5F7W` |
| N2 | 見本 harbor-bell-rumor の表現と Adventure.exe での再生の目視 | 項目ごとに採用・問題なし／直す点を書く／未確認 | 見本の「仮」を外すか | 見本の公式化 | `01M8ZG2JBY1RNC3T8472BJRM8W` |

## 次の一手

- Claude または Codex: N1 の回答で選ばれた接続に着手する。終了条件は接続先での往復が通常入口で再現できること。
- Claude または Codex: 点検の打ち切り緩和（`trading`・`writer_tutorial`）は必要時に追加改善する。
- 本人: N1・N2 に回答する。

## ブロッカー

- 数値が増え続ける物語（`trading`・`writer_tutorial`）の点検は状態数2000で打ち切る。画面に打ち切りを明示している。
- 状態文書の統一が途中: [HANDOVER.md](HANDOVER.md) は `scripts/docs-authority-check.mjs`・`docs/spec-index.json` が参照する。一本化には検査スクリプトの付け替えが要り、持ち主の判断を待つ。

## 引き継ぎ

- 実装commit: `947c401`。HEAD はこの文書を追加したcommit（branch `docs/continuation-state`）。
- テスト: エンジン427件・Studio 14件・.NET 59件（警告0）が HANDOVER の記録。この文書の追加ではテストを再実行していない。
- 上流: branch `docs/continuation-state` はローカルだけ。GitHub 上でこのリポジトリが公開（PUBLIC）設定のため、共通の Git 規則に従い未push。
