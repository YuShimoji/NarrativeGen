# Operator Workflow

人間オペレーターの実ワークフロー・痛点・品質目標を保持する正本。

## 全体フロー

制作ワークフローの正本は [SP-PIPE-001](specs/pipeline-workflow.md)（2026-11-22体系化）。工程は次の7つ。

1. **前提を置く** -- 物・人物・思い込み・場を定義する (人)
2. **組む** -- 前提から組む ([SP-PREMISE-001](specs/premise-driven-story.md)) か、Studio で手で組む
3. **判断を見る** -- Studio の実行で、エンジンの判断を右列で読む
4. **全体を点検する** -- Studio の点検で、結末・行き止まり・開かない選択肢を調べる
5. **直す・文章を書く** -- Studio のその場で編集。作品として採る文章は人が決める
6. **保存して守る** -- 保存時の検査、`npm run check:safety`、`npm run test:engine`
7. **出す・つなぐ** -- 出力と Unity 統合 (ゲーム層の凍結中は扱わない)

1人で3つの帽子 (Writer / TechDesigner / Integrator) を切り替えて全工程を担当する。

日常の作業は 3 → 4 → 5 の輪。世界の定義を変える時だけ 1 へ戻る。

## 工程ごとの痛点

- **1**: 前提ファイルは JSON の手書きで、数値を変えて比べる往復が遅い
- **2 → 5**: 前提から生成した物語を手で直すと、再生成と食い違う。育てる物語は Studio の「写して育てる」で `models/examples/` へ写す (2026-11-22 user)
- **5**: 会話テンプレート・言い換え辞書・経過数の条件を Studio で編集できない。WritingPageとの原稿受け渡しは[アプリ内の入出力](specs/writingpage-io-contract.md)から行える
- **7**: Dynamic Text 構文が JSON 以外のフォーマットで失われる (JSON 主軸戦略で回避)。出力ファイルの Unity への配置は手作業

## AI との開発の回し方

進め方の規則は [REPO_LOCAL_RULES.md](REPO_LOCAL_RULES.md)。ここには回し方と、繰り返したくない摩擦だけを置く。

1. **Orient**: リモートと正本を確かめ、今の成果物とボトルネックを復元する。分かっていることは聞き直さない。
2. **Shape**: 体験が分かれる方向だけ、異なる 2-4 案と最小の比較材料を出し、user が選ぶ。
3. **Build**: 選ばれた効果の範囲を、分解・実装・関連する修正まで続けて終える。選択の後に実装の承認を取り直さない。
4. **Verify**: 自動の検査と、必要な時だけ一まとまりの目視。小さな変更ごとに手動確認を挟まない。
5. **Close**: `CONTINUATION.md` を現在形に書き換え、差分を各正本へ反映し、commit・push まで閉じる。

### 繰り返したくない摩擦

- 安全確認が通常の実装まで止め、開発が進まない
- 依頼がファイル単位・確認単位に分かれ、一つの成果が多数の往復になる
- 完了報告と次の作業が複数の文書に写され、現在地が古くなる
- 古い禁止や承認の手続きが残り、user が選んだ後も実装に入れない (2026-11-22 に整理)
- AI が選択肢や試作を出さず、大きな成果物を初見で出してから微修正を繰り返す

同じ種類の微修正が 3 巡したら微調整を止め、配置・情報の設計・方向の選択を開き直す。

## 品質目標

- 全モデルが `npm run validate` でスキーマバリデーション通過
- Studio の点検で、行き止まり・解決できない参照がゼロ
- 主要ルートのプレイテストが完了済み
- 前提から生成した物語が、実行時の再生で生成器の予測と一致する
- TODO / FIXME / HACK: 0 を維持

## Actor Boundaries

- **user**: 作品の前提の中身 (物・人物・思い込み・場・意図)、作品として採る文章、プレイテストの目視確認、表現と方式の採否、ゲーム層の再開と Unity UI 接続の判断、UI 方向性判断
- **assistant**: ドキュメント作成・同期、コード実装、検査の設計、テスト修正、方向比較のための調査・選択肢・低コスト試作、見本と試験用の前提・物語・骨子文・文章案、選ばれた方向の実装と仕上げ
- **tool**: スキーマ検証、違和感の判定、展開の列挙と割合、物語全体の点検、保存時の検査
- **shared**: 点検結果の読み取りと直す場所の決定、次スライス選定、仕様策定

## 人が行う工程

- 作品の前提の中身と、作品として採る文章を決めること (工程 1・5)
- プレイテスト目視確認 (工程 3)
- BGM / 画像の感性確認 (ゲーム層、凍結中)
- Unity UI 接続の設計判断 (工程 7)
- UI デザインの方向性判断

## 運用ルール

- 一度説明された workflow pain はここへ固定する
- 「本制作へ進む前に workflow proof が必要」な案件では、その proof 条件もここへ残す
- 一つの成果を閉じる実装を、調査・実装・関連修正・検証・状態更新の別 Prompt に分解しない
- 目視レビューは、方向選択前の比較と実装後の受入に集約する

## 使えるもの

| 対象 | 状態 | 起動・確認 |
|---|---|---|
| 前提から物語を組む | 前提ファイル → 物語のモデル＋導出の記録。違和感判定はエンジンが決め、行為種別・見込み更新・多段連鎖（`stages`）・環境（`world_env`）・語彙スロット（`{@slot}`）・初回/再訪描写（`[entity~]`）・アーキタイプ4種・二層分離（`StoryExpressionLayer`）・4人以上自動近似探索（`bounded`）・`communication`（又聞き・嘘・聞き違い）をTS版とC# SDK双方に実装・一致検証済み（方法は[SP-PREMISE-001](specs/premise-driven-story.md)） | `npm run generate:story -- models/premises/brass-weight.json` → Studioの物語選択「六目の分銅（前提から生成）」「峡谷踏査（前提から生成）」。[導出の記録の見本](samples/premise-story-cheeseburger-weight-review-ja.md) |
| Studio（主画面） | 実行（本文＋判断の列＋道筋）、点検、その場で編集（範囲は[SP-STUDIO-001](specs/studio-rebuild.md) 4・6節。`timeWindow`/`modifyVariable`/性質名改名・語彙スロット・会話テンプレート・表現保持再生成・`wp-ng-0.3` 非破壊反映・本番化済み前提入力＋3B伝達力学UI・7工程ガイド [AUTHORING_GUIDE](AUTHORING_GUIDE.md) を含む）。`models/`の物語は「保存」で元のJSONへ書き戻し、`models/generated/`は「写して育てる」で`models/examples/`へ写す。ルート `build:all`/`test` および CI `studio` ジョブに統合済み | `npm run dev:studio` → `http://127.0.0.1:5185/`、Studio試験は `npm run test:studio`（14件）、エンジン試験は `npm run test:engine`（427件） |
| エンジンの判断の記録 | 物の性質で選択肢が開閉し、証言などの出来事で条件付きの本文が変わる。Studioの判断欄には条件が変わった手数と操作、更新された出来事の値が出る。点検は待つ操作や証言の更新を含む道筋をたどる | [レシートの矛盾](http://127.0.0.1:5185/?story=originality-spine-probe)でミラに照合を頼み、台帳へ進む条件の出所を見る。[判断の仕様](specs/studio-rebuild.md) |
| 画面フレーム（SP-SCREEN-001） | TSとC# SDKが同じ経路から同じ画面情報を出す。UnityのEditor試遊とWritingPageのReaderで「藍布の耳」の固定経路を確認済み | `npm run check:screen-frames`、Studio試験、.NET試験（`ScreenFrameConformanceTests`）。[仕様](specs/screen-frame.md) |
| レガシー | 「閉館前の返却箱」は鍵の本数から生まれる選択を比べられる。「舞台の暗転」と「搬入口の荷箱」は三人が同じ証言を聞く前後を比べられる（旧 Web Tester は 12/02 退役・削除済み） | 「レガシーを開く…」で物語か「見本場面｜証言への反応を比べる」を選ぶ。[見本の仕様](specs/premise-driven-story.md#3-試作の契約) |
| ゲーム層 | Unity SDKはStudioの話者ラベル、継承した物の属性、多段前提生成および3B拡張（`PremiseStoryGenerator`）に対応し、C# ビルド警告を整理済み。Play演出・BGM、Public Studio、Sites adapterは作業場再構築中の凍結を継続 | .NET試験59件（警告0件）。現行サンプル「藍布の耳」「潮待ちの石段」「六目の分銅」「砂岩の峡谷」「峡谷踏査」「港鐘の噂（見本・仮）」で `ScreenFrame` 一致・結末到達を確認 |

数値が増え続ける物語（`trading`・`writer_tutorial` の2件。`full_integration`・`inventory_test`・`multiple_endings`・`property_test`・`resource_management`・`tutorial` の6件は数値状態同一視により完走）の点検は状態数2000で打ち切る。画面に打ち切りを明示し、「問題なし」は調べた範囲だけの結果と表示する。

## UnityChatNovelGame・WritingPageとの接続

本人依頼（2026-11-27）「NarrativeGen と UnityChatNovelGameおよびWritingPageを接続するタスクについて明確化してリモートに反映して、開発再開可能なようにしてください。」画面の互換性を求めた11月26日の原文と着手時の差は[SP-SCREEN-001](specs/screen-frame.md)にある。

WritingPageで書いた本文・話者・分岐をStudioで試遊し、原稿に戻せるようにする。同じ物語をStudioとUnityで進め、選んだ経路をWritingPageのReaderで読めるようにする。

| 工程と担当 | 現在地 | 操作・確認 |
|---|---|---|
| 画面と原稿受け渡しの契約 / NarrativeGen | [SP-SCREEN-001](specs/screen-frame.md) v1のTS・C#基準と[SP-WP-001](specs/writingpage-io-contract.md) 0.3。Studioから取り込み・既存物語への非破壊反映・書き出しができる | 物語の一覧にあるWritingPageの操作を使う。新規取り込みに加え「WritingPageの原稿を今の物語へ反映…」は`conditions`/`effects`/`properties`/`knowledgeProfiles`と条件付き語彙を保ったまま本文・話者・Wiki表現層を更新する。エラー時は編集中のモデルを保持する |
| Editor・配布Playerでの再生 / UnityChatNovelGame | [Editor試遊・Player](https://github.com/YuShimoji/UnityChatNovelGame/blob/adventure-reader/docs/OPERATOR_WORKFLOW.md)の`adventure-reader@9da5f2c`（SDK `f5a5ef5`）で `TitleScene` / `AdventureReader`・`AdventurePlayback` が完了モデルと Wave 3B 前提JSONの両対応。Unity 6000.4.9f1 EditMode 92/92・PlayMode 16/16（`blue-selvedge` 6選択＋場所・話者・手帳3件・依頼完了、仮検証4人 Wave 3B 前提 `wave3b-sample-premise.json` の結末到達）、Windows x64 `Adventure.exe`（エラー0）を確認 | 作品一覧から「藍布の耳」「【仮検証】分銅の噂（4人・伝達力学）」を再生（`Adventure.exe` 対話実機目視は別途） |
| 原稿入出力とReader / WritingPage | 「構造 → ドキュメント → 入出力」で原稿を読み込み・書き出しできる。コマンドパレットから再生記録をReaderに開ける | StudioとWritingPageで受付の3場面を往復し、保存・再読込後も本文・話者・分岐・ルビが一致。Studioで2経路を結末まで再生。Readerで「藍布の耳」の場所・左右の吹き出し・手帳3件・結末と、執筆画面への復帰を確認 |

画面比較には [藍布の耳のモデル](../models/examples/blue-selvedge.json) と [固定の選択経路・期待フレーム](../packages/tests/NarrativeGen.Tests/ScreenFrames/blue-selvedge.json) を使う。原稿の往復には [受付の分岐サンプル](samples/writingpage/README.md) を使う。ゲームの進行・条件の正本はNarrativeGenのモデルJSONとランタイム。WritingPageは選んだ経路をReaderで表示し、ゲームの選択実行はStudio・Unityが受け持つ。
