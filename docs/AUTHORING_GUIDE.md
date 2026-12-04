# NarrativeGen Authoring Guide（現行 Studio・7 工程ガイド）

**対象**: NarrativeGen で物語を設計・編集・検証したい制作者（1 人運用対応）
**主画面**: NarrativeGen Studio（`npm run dev:studio` → `http://127.0.0.1:5185/`）
**前提入力画面**: Studio「ファイル → 前提入力を開く…」または `http://127.0.0.1:5185/premise-draft.html`
**作業の全体正本**: [制作ワークフロー（SP-PIPE-001）](specs/pipeline-workflow.md) / [Studio 仕様（SP-STUDIO-001）](specs/studio-rebuild.md) / [前提から物語を組む（SP-PREMISE-001）](specs/premise-driven-story.md)

> [!NOTE]
> 旧画面 `apps/web-tester`（Story / NodeGraph / Reference タブや Validation Panel 等）および旧式の互換エクスポータ（Yarn / Ink / Twine / CSV の GUI 出力）は 2026-12-02 に退役・削除され、Git 履歴に保管されています。現在の制作・検証・保存・WritingPage 往復はすべて **Studio** で行います。

---

## 全体像（7 工程と役割分担）

NarrativeGen の制作は次の 7 工程で進み、工程 5（「その場で編集」）から工程 3（「判断を見る」）への反復が日常作業の中心になります。

```text
1 前提を置く ──→ 2a 前提から組む（生成器＋導出の記録） ──┐
                 2b 手で組む（Studio その場で編集）  ──┼─→ 3 判断を見る（Studio 実行）
                                                           │
  ┌────────────────────────────────────────────────────────┘
  ▼
4 全体を点検する（Studio 点検）──→ 5 直す・文章を書く（Studio その場で編集）
  │                                  │
  └─ 前提がずれていれば 1 へ戻る       └─→ 6 保存して守る ──→ 7 出す・つなぐ（WritingPage / Unity SDK）
```

| 主体 | 決めること | 決めないこと |
|---|---|---|
| 人（作者） | 物・人物・思い込み・場・意図の中身、作品に採る文章と表現、採否の判断 | — |
| エンジン（必然） | 知識と実際値の差からの違和感判定、出来事、Dynamic Text 展開、選択肢の開閉、全体点検 | 何を物語にするか |
| 生成器（蓋然） | 前提から起こりうる展開と割合、意図に合う主線、骨子文の骨格 | 作品として採る表現、前提の中身 |
| AI（作業補助） | システム実装・検査・検証・見本データ用意 | 作品として採る文章・表現の採否 |

---

## 現行サンプルと Studio の起動

```powershell
cd NarrativeGen
npm run dev:studio
# http://127.0.0.1:5185/ をブラウザで開く
```

Studio 上部のツールバーには常時 3 つの操作（「物語」選択・「最初から」・「実行 / 点検」切替）があり、編集中の変更がある場合のみ「未保存の変更 n か所・保存」が表示されます。

**「現行サンプル」棚に並ぶ代表モデル**:

| モデル名 | 確認できる内容 | 出所 |
|---|---|---|
| `blue-selvedge`（藍布の耳） | 聞き込み形式（`表示形式: 聞き込み`）・話題リンク・旅の手帳・SP-SCREEN-001 基準経路 | `models/examples/` |
| `ebb-stair`（潮待ちの石段） | 時刻条件を含む聞き込み進行 | `models/examples/` |
| `brass-weight`（六目の分銅） | 2 人の見込みと許容幅からの単一場前提生成 | `models/generated/` |
| `sandstone-expedition`（砂岩の峡谷） | 多段 `stages`・環境 `environment`・語彙スロット `{@slot}` | `models/generated/` |
| `canyon-traverse-survey`（峡谷踏査） | 複数段 `stages`・段階別アーキタイプ（`hazard` / `exchange` / `inquiry` 等） | `models/generated/` |
| `harbor-bell-rumor`（港鐘の噂・見本・仮） | 4 人以上近似探索（`bounded`）＋ `communication`（又聞き・嘘・聞き違い） | `models/generated/` |

以前のチュートリアルや検証用サンプル 25 作（`writer_tutorial`、`originality-spine-probe` 等）は「レガシーを開く…」から開けます（URL パラメータ `?story=<ファイル名>` での直接指定にも対応）。

---

## 工程 1: 前提を置く

「世界（物と性質）と人物（知識の分野・正確さ・許容幅・見込み）を一度定義する」工程です。

### 画面から作る（`premise-draft.html`）

Studio の物語選択メニュー「ファイル → 前提入力を開く…」から `premise-draft.html` を開けます。

1. 「自分の前提を作る」を押す（見本と比較するだけなら初期の見本欄を書き換えます）。
2. **場の物**: 物語の名前（任意）・物の名前・性質の名前・実際の値を入力します。
3. **人物の知識**: 「＋ 人物を追加」で人物を増やし、知識の分野（`domain`）・正確さ（`accuracy`: 0〜1）・許容幅（`tolerance`: 見込み値に対する割合、例 `0.05` = 5%）・見込みの値を入力します。
4. **任意の折りたたみ欄**:
   - **作者の意図（任意）**: 含めたい出来事ビート（`noticed`, `heard`, `relayed`, `lied`, `misheard`, `realized`, `dissolved` 等）と望む結末（`verified`, `faded`, `nothing`）を指定できます。
   - **多段の場・環境・言い換え辞書（任意）**: 環境名・性質キー/値（`world_env`）・語彙スロット（`paraphraseLexicon`）・第 2 段階対象と各人物の第 2 段階見込み・段階ごとのアーキタイプ（`anomaly`, `hazard`, `exchange`, `inquiry`）・進行条件（`continueOn`）を設定できます。
   - **伝達・力学（任意：又聞き・嘘・聞き違い）**: `hearsay`（減衰率 `decay`・最大ホップ数 `maxHops`）、`lies`（既定の嘘モード `none` / `conceal` / `exaggerate`・傾向 `defaultTendency`）、`mishearing`（聞き違い率 `rate`・ズレ幅 `shiftFactor`）を設定できます。
5. **前提 JSON の保存・再読込**: 「前提を保存」で単一場/多段・伝達力学を含む前提 JSON をファイル保存し、「前提を開く」で再読込できます。

### ファイルで細かく定義する（`models/premises/*.json`）

人物別の嘘ルール `communication.lies.rules[]` や場面ごとの細かい `wording.patterns`・`conversationTemplates` を使う場合は、[SP-PREMISE-001](specs/premise-driven-story.md) の形に沿って `models/premises/<名前>.json` に記述します。

---

## 工程 2: 組む（2a 前提から組む / 2b 手で組む）

### 2a. 前提から組む（生成器＋導出の記録）

- **Studio から試算して開く**: `premise-draft.html` で「試算する」を押すと、初期知覚・結末割合・初手蓋然が表示され、「この物語を開く」で Studio 本体にその試算結果を直接開けます（ポップアップ制限時は同タブへ切り替わります）。
- **CLI から生成して現行サンプルへ載せる**:

```powershell
npm run generate:story -- models/premises/<名前>.json
```

`models/generated/<名前>.json` にモデルと導出の記録が書き出され、Studio の「現行サンプル」棚へ自動的に加わります。

**探索モードの自動切替**:
- **3 人以下かつ状態数上限内**: `searchMode: 'exact'`（厳密 DP 探索。従来前提の生成結果とバイト単位で一致）。
- **4 人以上または上限超過時**: `searchMode: 'bounded'`（ビーム探索＋加重ロールアウトによる決定論的な近似探索。4〜8 人規模でも短時間で完走し、画面上に「近似（ビーム探索＋加重ロールアウト）」と表示されます）。

### 2b. 手で組む・写して育てる

- **既存モデルを直接編集する**: `models/examples/*.json` の物語は Studio の「この場面を編集」から場面・選択肢・条件・効果を組めます。
- **生成物を手で育てる場合**: `models/generated/` は前提からの再生成対象であるため、生成後の物語を手で直して育てる場合は Studio の **「写して育てる」** を使って `models/examples/` へ複製してから編集します（[SP-PREMISE-001 4.2 節](specs/premise-driven-story.md)）。

---

## 工程 3: 判断を見る（Studio 実行画面）

Studio の「実行」タブでは、左列に本文・選択肢、右列に **「この場面でエンジンが判断したこと」** が同期表示されます。画面には生の JSON を出しません。

- **左列（本文と道筋）**:
  - 生成テキストには種別ごとの色が付きます（物の性質 / 状態 / 出来事 / 言い換え語彙 / 差し込み文）。語を押すと出所が表示されます。
  - 閉じた選択肢も「開く条件」の理由付きで確認できます。
  - 下部の道筋をクリックすると過去の手へ巻き戻して見比べられます。
- **右列（判断の記録）**:
  - **知覚**: 知識領域・予想値・許容範囲・実際値・ずれ・違和感の有無と出来事生成。
  - **状態の変化**: フラグ・変数・リソース・所持品・出来事の更新前後。
  - **本文の組み立て**: 差し込み候補 `conversationTemplates` の照合結果と選ばれなかった理由。
  - **蓋然**: 前提から組んだ物語（未改変時）では、各選択肢の重み計算式・参照量・全体の結末割合（近似時はその旨を明記）を確認できます。
- **聞き込み形式（`variables.表示形式 == "聞き込み"`）**:
  - 専用の会話窓表示になり、話者名「場所｜名前」・話題ハイライト・済マーク・旅の手帳（出来事一覧）・依頼完了を確認したうえで「Studioで道筋・判断を見る」で詳細列へ切り替えられます。

---

## 工程 4: 全体を点検する（Studio 点検画面）

右上の「点検」タブを開くと、`checkModel` が開いているすべての選択肢を幅優先で探索した結果を一覧表示します。

- 確認項目: 結末の種類と数、行き止まり（`stuck`）、一度も開かない選択肢（`neverOpened`）、作られない出来事（`impossibleEvents`）、解決できない参照（`unresolvedRefs`）、存在しない行き先（`missingTargets`）、どこからもつながらない場面（`unlinkedNodes`）、実行時エラー。
- 数値が増え続ける物語では探索上限（既定 2000 状態）で打ち切られ、画面に「上限で打ち切り」が明示されます（単純な加減算のみの数値変数/リソースは閾値正規化により状態畳み込みが行われます）。
- 問題のある結末や行き止まりは **「この道筋を再生」** で左列・実行画面へ即座に再現でき、孤立場面は点検画面から直接削除できます。

---

## 工程 5: 直す・文章を書く（Studio「その場で編集」）

左列ヘッダーの **「✎ この場面を編集」** を押すと編集欄が開き、変更のたびに現在の道筋が即座に再トレースされて右列とプレビューに反映されます。

### 場面・選択肢の編集

- 話者（`speaker`）・本文（Dynamic Text 構文含む）・選択肢文言・行き先ノード（新規場面の同時作成可）・新しい場面 ID の改名・場面削除に対応しています。
- **条件（Condition）**: `flag`, `resource`, `variable`, `hasItem`, `property`, `hasEvent`, `knowledgeRule`, `timeWindow`（経過手数範囲）, および入れ子可能な `and` / `or` / `not`。
- **効果（Effect）**: `setFlag`, `addResource`, `setVariable`, `modifyVariable`（`+`/`-`/`*`/`/`）, `addItem`, `removeItem`, `perceiveEntity`（知覚先・分野・予想値・生まれる出来事）, `createEvent`, `goto`。場面入室時の知覚方針（`perceptionPolicies`）も追加・編集できます。

### 人物・物・表現層の編集

- **人物と物**: 人物の `knowledgeProfiles`（分野・正確さ・許容幅）、エンティティの名前・親エンティティ（`parentEntity` 継承）・プロパティ型/初期値、および自身の性質名の改名（継承子・条件/効果・知識ルール・本文 `[entity.prop]` まで一括追従）、`knowledgeRules` の追加・編集を行えます。
- **差し込み文と語彙辞書**: `conversationTemplates`（発火条件・`priority`・`maxUses`）および `paraphraseLexicon`（単純候補と状態条件付き候補 `{ match, weight }`）を編集できます。
- **二層分離の表現保持再生成**: 前提の数値を組み直しても、人手で磨いた `wording`・`paraphraseLexicon`・`conversationTemplates`・`entities[].description`（`StoryExpressionLayer`）を保持したまま骨格を再生成できます（API: `extractExpressionLayer` / `applyExpressionLayerToPremise` / `regenerateWithExpression`）。

---

## 工程 6: 保存して守る

- **`models/` 配下のサンプル保存**: 開発サーバー起動時、上部の「未保存の変更 n か所・保存」を押すと `/__studio/save` 経由で `loadModel` スキーマ＋整合検査と事前 `checkModel` を通したうえで元の JSON へ書き戻します。`models/generated/` 配下を編集した場合は「写して育てる」で `models/examples/` へ保存します。
- **ローカルファイル入出力**: ローカルからドロップまたは「物語のファイルを開く…」で開いた物語は、「保存」で JSON ダウンロードとして書き出せます。
- **CLI 回帰検査・安全性チェック**:

```powershell
npm run build:all
npm run test          # engine-ts + studio + public-studio
npm run validate      # models/examples/*.json スキーマ・整合一括検証
npm run check:screen-frames
npm run check:safety  # spec-index / docs-authority / encoding / tracked-eol
```

---

## 工程 7: 出す・つなぐ

NarrativeGen の表現・知覚・履歴機能を余さず保持できる正本出力形式は **モデル JSON** です。各接続先とは **SP-SCREEN-001（画面フレーム）** および **SP-WP-001** を境界として接続します。

| 接続先 | 主な入口・契約 | 確認方法 |
|---|---|---|
| WritingPage | Studio「WritingPage の原稿を開く…」／「WritingPage の原稿を今の物語へ反映…」（`wp-ng-0.3` 形式・既存 `conditions`/`effects`/`properties` を保って非破壊反映） | Studio と WritingPage 往復、Reader での再生記録確認（[SP-WP-001](specs/writingpage-io-contract.md)） |
| Unity C# SDK | `packages/sdk-unity`（UPM `com.yushimoji.narrativegen`）。`Engine.LoadModel` / `GameSession` / `ScreenFrameBuilder` / `PremiseStoryGenerator`（Wave 3B 近似探索・伝達力学対応済み） | `dotnet test packages/tests/NarrativeGen.Tests/NarrativeGen.Tests.csproj` / `npm run check:screen-frames`（[SP-UNITY-001](specs/unity-sdk.md)） |
| UnityChatNovelGame | `adventure-reader` ブランチの `TitleScene` / `AdventureReader`・`Tools > FoundPhone > Play NarrativeGen JSON...` | EditMode / PlayMode テスト、配布 Player ビルド（[CONTINUATION.md](OPERATOR_WORKFLOW.md#unitychatnovelgamewritingpageとの接続)） |

---

## クイックリファレンス

### 条件（Condition）一覧

| `type` | 用途 | 例 |
|---|---|---|
| `flag` | フラグ真偽 | `{ "type": "flag", "key": "met_npc", "value": true }` |
| `resource` | リソース数値比較（`>=`, `<=`, `>`, `<`, `==`） | `{ "type": "resource", "key": "clues", "op": ">=", "value": 4 }` |
| `variable` | 変数比較（数値・文字列・`contains` 等） | `{ "type": "variable", "key": "place", "op": "==", "value": "port" }` |
| `hasItem` | 所持品確認 | `{ "type": "hasItem", "key": "room_key", "value": true }` |
| `property` | エンティティ属性比較 | `{ "type": "property", "entity": "bell", "key": "marks", "op": ">=", "value": 5 }` |
| `hasEvent` | 発生済みイベント確認 | `{ "type": "hasEvent", "key": "notice_hal", "value": true }` |
| `knowledgeRule` | 人物と物に関する知覚異常評価 | `{ "type": "knowledgeRule", "ruleId": "belief_hal_bell" }` |
| `timeWindow` | 経過手数範囲（`start` 〜 `end`） | `{ "type": "timeWindow", "start": 0, "end": 5 }` |
| `and` / `or` / `not` | 論理結合・否定（入れ子可） | `{ "type": "not", "condition": { "type": "hasItem", "key": "key", "value": true } }` |

### 効果（Effect）一覧

| `type` | 用途 | 例 |
|---|---|---|
| `setFlag` | フラグ設定 | `{ "type": "setFlag", "key": "found_letter", "value": true }` |
| `addResource` | リソース増減 | `{ "type": "addResource", "key": "trust", "delta": 10 }` |
| `setVariable` | 変数代入 | `{ "type": "setVariable", "key": "speaker", "value": "Haru" }` |
| `modifyVariable` | 変数四則演算（`+`, `-`, `*`, `/`） | `{ "type": "modifyVariable", "key": "score", "op": "+", "value": 1 }` |
| `addItem` / `removeItem` | 所持品追加・削除 | `{ "type": "addItem", "key": "letter" }` |
| `perceiveEntity` | 知識に基づく違和感判定とイベント生成 | `{ "type": "perceiveEntity", "character": "a", "entity": "obj", "domain": "d", "expectations": { "weight": 4 }, "onlyIfNoticed": true }` |
| `createEvent` | 事象イベントの動的生成・更新 | `{ "type": "createEvent", "id": "tell_a_b", "name": "会話", "properties": { "severity": { "defaultValue": 80 } } }` |
| `goto` | 別ノードへの強制遷移 | `{ "type": "goto", "target": "ending_a" }` |

### Dynamic Text・語彙スロット構文

| 構文 | 働き | 例 |
|---|---|---|
| `{key}` | フラグ・リソース・変数の値 | `{clues}` / `{場所}` |
| `[entity]` / `[entity.prop]` | エンティティ名・継承込みプロパティ値 | `[harbor_bell]` / `[harbor_bell.ring_count]` |
| `[entity~]` | 未描写プロパティを順送り選択（反復回避） | `[rock~]` |
| `{@slot}` / `{@slot@entityId}` | `paraphraseLexicon` から状態一致＋反復回避で語彙選択 | `{@air_feel}` / `{@mood@world_env}` |
| `{?cond:text}` | 条件が真の時だけ本文を差し込み（`?!` で否定） | `{?hasEvent:notice_a:気づいた様子だ。}` |

---

## 関連正本

- [再開先（CONTINUATION.md）](../CONTINUATION.md)
- [製品の境界（INVARIANTS.md）](INVARIANTS.md) / [作業規則（REPO_LOCAL_RULES.md）](REPO_LOCAL_RULES.md)
- [SP-PIPE-001 制作ワークフロー](specs/pipeline-workflow.md) / [SP-STUDIO-001 Studio](specs/studio-rebuild.md)
- [SP-PREMISE-001 前提から物語を組む](specs/premise-driven-story.md) / [SP-SCREEN-001 画面フレーム](specs/screen-frame.md)
- [SP-WP-001 WritingPage I/O](specs/writingpage-io-contract.md) / [SP-UNITY-001 Unity SDK](specs/unity-sdk.md)
- [SP-VAR-001 変数システム](specs/variable-system.md) / [仕様一覧](spec-index.json)
