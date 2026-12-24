# 設計と開発の決まりごと

このリポジトリに画面やAPIを足す人向けの資料です。何を作ったアプリかは [README](../README.md) にあります。

初めての人は 1 と 2 を読み、3 のチェックリストに沿って進めてください。迷ったら、既存の画面をまねるのが早道です。登録・編集・削除のある画面は「マスタ管理」（[3 の手順で足した実例](#実例マスタ管理)）、読むだけの画面は「見積一覧」、入力欄が多く状態の遷移がある画面は「見積編集」が近い形です。

APIの入出力は [`openapi.yaml`](openapi.yaml) にまとめています。

1. [全体設計と責務の境界](#1-全体設計と責務の境界)
2. [実装の決まりごと](#2-実装の決まりごと)
3. [画面を1枚足す手順](#3-画面を1枚足す手順)
4. [デモ版から本番・パッケージ版へ](#4-デモ版から本番パッケージ版へ)

---

## 1. 全体設計と責務の境界

```mermaid
flowchart TB
  subgraph front["frontend/src"]
    app["app/<br/>URLと画面の対応"]
    feature["components/estimate, list, dashboard, masters<br/>業務の画面"]
    patterns["components/patterns<br/>業務画面の定番部品"]
    form["components/form<br/>業務向けの入力欄"]
    ui["components/ui<br/>shadcn/ui"]
    hooks["hooks/<br/>読み込みと更新"]
    lib["lib/<br/>API・計算・書式・共有状態"]
    app --> feature
    feature --> patterns & form & hooks & lib
    patterns --> ui & lib
    form --> ui
    hooks --> lib
  end

  subgraph back["backend/internal"]
    handler["handler<br/>HTTPとJSON"]
    service["service<br/>業務操作の手順"]
    domain["domain<br/>計算とルール"]
    store[("store<br/>保管と排他")]
    handler --> service
    service --> domain
    service --> store
    store --> domain
  end

  lib -->|"/api/*（Next.js が中継）"| handler
```

### Go

| 層 | 書くこと | 書かないこと |
| --- | --- | --- |
| `handler` | JSONの読み書き、CSVの組み立て、エラーとHTTPステータスの対応（`respond` の1か所） | 業務の判断 |
| `service` | 「保存する」「申請する」といった操作1つ分の手順。版と状態の確認 | HTTPのこと、金額の計算式 |
| `domain` | 金額・粗利の計算、入力検証、承認ルール。引数だけで結果が決まる関数 | 時計、保管先、通信 |
| `store` | 保管、採番、ロック、架空データ | 業務のルール |

`service` が使う保管先は、`service/estimate.go` の `Repository` インターフェースです。マスタの分は `service/master.go` の `MasterRepository` に分けてあります。使う側に置いてあるので、`service` の手順を変えずに保管先を差し替えられます。ただし、AIデモが読むカタログの型（`store.Item`、`store.Template`）だけは `service` が `store` のものを直接使っています。

### Next.js

| 場所 | 置くもの | 目安 |
| --- | --- | --- |
| `app/` | ページの題名と、画面部品の呼び出しだけ | 10行前後 |
| `components/<業務>/` | その業務の画面。ほかの業務から読み込まない（例外は `EstimateStatusBadge` のような表示だけの部品） | |
| `components/patterns/` | 2画面以上で使う業務画面の部品。業務の型を知らない | `KpiCard`、`SectionCard` など |
| `components/form/` | 選択・検索・日付・数値セルなどの入力欄 | `SelectField`、`SearchBox`、`FormRow` など |
| `components/ui/` | shadcn/ui の部品。変更は見た目の調整にとどめる | |
| `hooks/` | 読み込み（`useApiQuery`）、更新（`useMutation`）、マスタの選択肢（`useMasters`）、閉じたときのフォーカス（`useReturnFocus`） | |
| `lib/` | Reactの部品を含まない処理。API、計算、書式、画面をまたぐ状態 | |

`patterns/` にある部品：

| 部品 | 使いどころ |
| --- | --- |
| `PageHeader` | 画面上部の白い帯。詳細画面ではパンくずも出る |
| `KpiStrip` / `KpiCard` | 指標の横並び |
| `SectionCard` | 見出しつきのカード |
| `StatusBadge` | ステータスの表示。通常は `neutral`（文字だけ）、対応が必要な状態だけ `tone` で色を付ける |
| `LoadingState` / `ErrorState` / `EmptyState` | 読み込み中、読み込みの失敗、0件 |
| `FailureNotice` | 保存や申請の失敗。再読み込み・再試行のボタンがつく |
| `ErrorSummaryBanner` | 入力欄が多い画面の、入力エラーの一覧 |
| `ToggleChip` / `MarginBar` / `GuardedLink` | 絞り込みのチップ、粗利率の棒、未保存なら確認を挟むリンク |

### 計算はサーバーが正

画面でも金額を計算しますが、入力と同時に見せるためのものです。保存すると、Goの計算結果で置き換わります。

二重に持つ以上、ずれると困ります。そこで同じ入力と期待値の [`totals.json`](../backend/internal/domain/testdata/totals.json) を、Go（`totals_test.go`）と画面（`estimate.test.ts`）の両方のテストで読みます。計算を変えるときは、このファイルに例を足してから両方を直してください。

1行の金額は1兆円未満に制限しています。JavaScriptの数値は 2^53 を超えると1円単位で正確に表せず、上限なしで100行を合計すると、Goと画面の税込金額がずれるためです。

---

## 2. 実装の決まりごと

### 2.1 エラーの返し方と受け方

エラーの形はすべて同じです。

```json
{ "error": { "code": "validation_failed", "message": "入力内容に誤りがあります", "fields": [] } }
```

| 状況 | HTTP | `code` | 画面での扱い（`recovery`） |
| --- | --- | --- | --- |
| 入力の誤り | 422 | `validation_failed` | `fix`：`fields` を該当の欄に出す |
| 例外承認の理由がない | 422 | `exception_reason_required` | `fix`：理由の欄を出す |
| ほかの人が先に更新した | 409 | `version_conflict` | `reload`：最新を読み込む |
| 今の状態ではできない | 409 | `invalid_state` | `reload`：最新を読み込む |
| 見積で使われているマスタの削除 | 409 | `in_use` | `fix`：どの見積で使われているかを読んで対処する |
| 件数の上限 | 409 | `limit_reached` | `fix`：メッセージを読んで対処する |
| 対象がない | 404 | `not_found` | `reload` |
| サーバーの不具合 | 500 | `internal` | `retry`：同じ内容でもう一度試す |
| 通信断、20秒応答なし | なし | `network` | `retry`：同じ内容でもう一度試す |

**422 と 409 の分け方**：送った内容を直せば通るなら 422、内容は正しいのにデータの状態が合わないなら 409 です。

- Goでは、`service` が `errors.go` のエラーを返し、`handler` の `respond` がステータスに変えます。各ハンドラでステータスを決めないでください。
- 画面では、`status` の数字ではなく `code` か `recovery` で分岐します。新しい409を足すときは、読み込み直せば解決するものかを考え、そうなら `lib/api-client.ts` の `STALE` に加えます。
- 失敗しても、**入力中の内容を消さず、自動で読み込み直しもしません**。何が起きたかと次にできることを `FailureNotice` で示し、選ぶのは利用者です。

### 2.2 更新には必ず version を付ける

保存済みのデータを変えるAPIは、画面が最後に受け取った `version` を必ず受け取ります。保存だけでなく、申請・承認・差戻し・取下げ・提出済み、マスタの変更と削除も同じです。

例えば、一次承認が済んだことを知らない人が、古い画面から取り下げるとします。状態は「承認待ち」のままなので、状態の確認だけでは通ってしまい、承認が無かったことになります。版の確認があれば 409 で止まります。

見積では、`service` の `mutate` が唯一の入口です。

```go
func (s *Service) Withdraw(id string, in ReviewInput) (domain.Estimate, error) {
	return s.mutate(id, in.Version, []domain.Status{domain.StatusPending}, func(e *domain.Estimate) error {
		reopen(e)
		return nil
	})
}
```

- 確認の順番は、版 → 状態 → 内容です。版を先に見るのは、「この状態ではできません」より「ほかの人が先に更新しました」のほうが、次に何をすればよいか分かるためです。
- `version` を送り忘れると 0 とみなされ、必ず 409 になります。
- 確認と書き込みは `Repository.Update` の中で一度に行います。`Get` で確かめてから別に書き込むと、その間にほかの人の更新が入ります。
- 「版を確かめる → 変更する → 版と更新日時を進める」の部分は `revise` にまとめてあり、見積もマスタもここを通ります。状態の確認のように業務で違うものは、`revise` に渡す関数の中に書きます。
- `DELETE` の版は `?version=3` で受け取ります。本文つきの `DELETE` は、途中のプロキシが本文を捨てることがあるためです。
- 操作を足したら、見積は `TestEveryMutationChecksVersionFirst`、マスタは `TestEveryMasterMutationChecksVersionFirst` の表にも足します。

`ai-suggest` と `approval-preview` は保存済みのデータを変えないので、`version` は要りません。

### 2.3 保管しているデータを外に渡さない（Clone）

`store` は、出し入れのたびに `Clone()` で複製します。Goのスライス・マップ・ポインタは、構造体をコピーしても中身を共有します。複製が漏れると、レスポンスをJSONにしている最中に別のリクエストが書き換える、といった再現しにくい不具合になります。

`Estimate` にスライス・マップ・ポインタの項目を足したら、`Clone()` にも足してください。忘れると `TestCloneSharesNothing` が失敗します。項目を自動でたどって確かめるので、テストの修正は要りません。`Customer` と `Product` も同じ扱いです。保管する型を増やしたときだけ、このテストに1行足します。

### 2.4 読み込みと更新

**読み込み**は `useApiQuery` を使います。条件が変わったときの取り直し、古い応答の破棄、デモ初期化への追従を受け持ちます。

```tsx
const { data, error, reload } = useApiQuery(query, (signal) => api.list(query, signal));
if (error) return <ErrorState title="一覧を読み込めませんでした" message={error.message} onRetry={reload} />;
if (!data) return <LoadingState />;
```

**更新**は `useMutation` を使います。二重送信を防ぎ、失敗を `failure` に入れます。

```tsx
const { run, busy, failure, dismiss } = useMutation();

async function save() {
  const res = await run(() => api.save(id, version, draft), { retry: save });
  if (res) setSaved(res); // 失敗なら null。draft には触れない
}

{failure && <FailureNotice failure={failure} dirty={dirty} onReload={reload} onDismiss={dismiss} />}
```

**時間のかかる問い合わせ**（AIなど）は、待つ間に画面の状態が変わります。`use-ai-assistant.ts` のように依頼ごとに `AbortController` を作り、申請・画面の移動・読み込み直しで中断します。応答を反映する直前にも、中断済みでないかを確かめます。

**マスタの選択肢**（取引先・商品など）は多くの画面で使うので、`useMasters` が1回だけ取得して使い回します。使い回す以上、いつ古くなるかを決めておく必要があります。

| 古くなるとき | 失効させる場所 |
| --- | --- |
| マスタの登録・変更・削除、競合後の読み込み直し | `components/masters/` のダイアログ |
| デモ初期化 | `app-header.tsx` |
| 別のタブやほかの人が変えたかもしれない（この画面へ戻ってきた） | `app-shell.tsx` |
| 選んだ取引先が、保存したら削除されていた | 見積編集、新規見積 |

どの場所も `lib/masters.ts` の `invalidateMasters()` を1回呼ぶだけです。選択肢の版（`mastersRevision`）が1つ進み、表示中の画面はその場で、ほかの画面は次に開いたときに取り直します。取り直す間は前の選択肢を残し、取得中にさらに失効したら古い応答は捨てます。

- マスタを変えるAPIを足したら、成功したあとに `invalidateMasters()` を呼びます。呼び忘れると、見積の画面に古い選択肢が残ります。
- マスタ管理の一覧も、`useApiQuery` の key に `mastersRevision` を含めて同じ合図で取り直しています。

### 2.5 色と寸法

色と寸法は `src/styles/tokens.css` の変数を使い、画面に直接書きません。既存の画面には小さな装飾用の直書きが少し残っていますが、同じ値を2か所目で使うときは変数にします。

| 種類 | 変数の例 | 書き方 |
| --- | --- | --- |
| 色 | `--primary` `--warn-soft` `--selected` | `bg-warn-soft` |
| 文字 | `--text-caption` `--text-body` `--text-data` `--text-title` | `text-(length:--text-body)` |
| 高さ | `--control-height` `--row-height` `--header-height` | `h-(--control-height)` |
| 余白 | `--space-page` `--space-gap` `--space-card-x` | `px-(--space-card-x)` |

- **文字の変数に `length:` を付ける理由**：付けないと、Tailwind が色の指定と区別できません。
- **`--text-xs` や `--text-sm` を使わない理由**：Tailwind 自身の変数名です。上書きすると、shadcn/ui の部品の大きさまで変わります。
- **高密度とゆったり**：`<html data-density>` で変数の値だけが切り替わります。寸法の変数を足すときは両方の値を書いてください。`density === "dense" ? … : …` のような分岐は部品に書きません。
- **ステータスの色**：`patterns/tone.ts` の `tone`（`good`、`warn` など）で選びます。業務ごとの対応表は `estimate/badges.tsx` の `STATUS_TONE` のように1か所にまとめます。
- **スマホとタッチ端末の入力欄**：`globals.css` が `input` `textarea` `select` をすべて16pxにします。16px未満だと、iOS Safari がフォーカスのたびに画面を拡大するためです。欄ごとの指定は要りません。指での拡大まで止まるので、`maximum-scale` は使わないでください。
- **1つの表だけの列幅**：全体の変数にはせず、その表のCSSに置きます（`styles/estimate-lines.css` の `--col-*`）。

**ダイアログのフォーカス**：開いた直後は、入力欄ではなくダイアログ本体に当たります（`ui/dialog.tsx`）。スマホで、開いただけでキーボードが出るのを防ぐためです。Tab で最初の欄へ進めます。中の入力欄に `autoFocus` を付けると、この動きが崩れます。

#### ボタンの3段階

ボタンは「この画面で次に何をすればよいか」が一目で分かるよう、3段階で使い分けます。見た目は `components/ui/button.tsx` の `variant` で選び、画面側で色を足しません。

| 段階 | `variant` | 見た目 | 使いどころ | 例 |
| --- | --- | --- | --- | --- |
| Tier 1 主操作 | `default` | 青の塗りつぶし | その画面の目的になる操作。**1画面に1つだけ** | 編集の「承認申請」、一覧の「新規見積」 |
| Tier 2 推し | `recommended` | 淡い青の地、濃い青の文字、青い枠 | 必須ではないが、初めての人に勧めたい近道。1画面に1つまで | 初回案内の「30秒ガイドで体験する」、AIパネルの「サンプルPDF資料を読み込んで見積作成」 |
| Tier 3 通常 | `outline` | 白地に灰色の枠 | そのほかの操作。枠と影は残し、押せることを示す | 保存、PDFプレビュー、CSV出力 |

- ヘッダーの「新規見積」は、一覧とダッシュボードでは Tier 1、主操作が別にある画面では Tier 3 にします（`app-header.tsx` の `CREATE_IS_MAIN`）。
- ダイアログは独立した1画面と数え、確定のボタンを Tier 1 にします。取り消せない削除などは、段階とは別に `destructive` を使います。
- 動きを付けるのは Tier 2 だけです。ホバーで矢印を少し右へ動かし、初回案内のボタンだけ、最初の表示で一度だけ枠を淡く広げます（`data-hint`）。点滅の繰り返しや発光は使いません。
- 「視差効果を減らす」（`prefers-reduced-motion`）の設定では、どちらも動かしません。

### 2.6 共通化の目安

- 1か所でしか使わないものは、使う場所の近くに書きます。
- 2か所目が出てきて、**同じ理由で一緒に変わる**なら共通化します。形が似ているだけなら分けたままにします。
- 共通部品に業務ごとの分岐（`if (isEstimate)`）が要るようになったら、分け直します。
- 共通にしたものには、何をするかに加えて、なぜその制約があるかをコメントに残します。

すでに共通になっているもの：

| やりたいこと | 使うもの |
| --- | --- |
| 金額・率・ポイント差の表示 | `lib/format.ts` の `yen` `pct` `pt` |
| 日付の表示と計算 | `lib/dates.ts` |
| ステータス名、粗利の良し悪し | `lib/estimate.ts` の `STATUS_LABEL` `marginTone` |
| 入力欄ごとのエラー文 | `lib/api-client.ts` の `fieldMessage` |
| 未保存のまま移動するときの確認 | `lib/app-state.ts` の `dirtyStore` `guardedMove` |

検索欄（`SearchBox`）とダイアログの入力行（`FormRow`）は、マスタ管理が2か所目になったので `form/` へ移したものです。

ページ送り（`list-pager.tsx`）と並べ替えの見出しは、使う一覧がまだ見積一覧だけなので `list/` に置いています。マスタ管理は上限が100件で、1枚の表に収まるため使っていません。次に必要になったときに `patterns/` へ移してください。

### 2.7 マスタと見積の関係

マスタは後から変わるので、見積が何を写して持ち、何を参照し続けるかを決めています。

| 操作 | 既存の見積への影響 |
| --- | --- |
| 商品の変更 | なし。明細は、追加したときの品名・単価・過去単価を写して持つ |
| 取引先名の変更 | 編集中の見積には、次の保存か申請で反映する。申請した時点で固定し、承認・提出した見積の宛名は変えない |
| 使用中のマスタの削除 | できない。`409 in_use` で、使っている見積の件数と番号を返す |
| 未使用のマスタの削除 | なし |

- 使われていないことの確認と削除は、見積のロックを持ったまま行います（`store/master.go` の `removeUnlessUsed`）。見積の新規作成と保存も、取引先の確認から書き込みまでを同じロックの中で行うので、消えた取引先を指す見積はできません。
- ロックは必ず、見積 → マスタの順に取ります。`MasterRepository` の `Update` と `Delete` に渡す関数の中で、見積を読まないでください。
- 過去案件の実績（`pastPrices`）とAIデモが読むPDF資料は、商品マスタの編集では変わりません。記録された事実であり、担当者が書き換えると過去最高単価の判定を逃れられるためです。

### 2.8 APIの定義（OpenAPI）

APIを足すか変えたら、[`openapi.yaml`](openapi.yaml) も同じコミットで直します。直し忘れは、次のテストで見つかります。

| 見つかること | テスト |
| --- | --- |
| YAMLの誤り、切れた `$ref`、Goのルートとの過不足 | `src/lib/openapi.test.ts`（`make test` と CI） |
| 実際の応答と定義のずれ（項目の不足・余分、型の違い） | `e2e/openapi.spec.ts`（`make e2e`） |

### 2.9 CSVと見積書

**CSV**は `handler/csv.go` で組み立てます。

- 対象と並び順は、一覧と同じ `service` の `search` で決めます。絞り込みの条件を足すときは、ここに足せば両方に効きます。
- 利用者が入力した文字の列は、必ず `csvText` を通します。先頭が `=` などのセルは、Excel で開いただけで数式として実行されるためです。数値の列には通しません。文字列になり、集計できなくなります。
- 画面では `api-client.ts` の `download` で受け取り、`save-file.ts` で保存します。応答を文字列にすると BOM が消えるので、受け取ったバイト列のまま保存します。

**見積書**の内容は `estimate-sheet.tsx`、見た目は `estimate-sheet.css`、印刷の制御は `print.css` にあります。

- 顧客に渡すものなので、原価・粗利・根拠などの社内の情報を足さないでください。
- 発行元・角印・支払条件・備考は `lib/issuer.ts` の固定値です。
- 紙の余白は、`print.css` の `@page` と `estimate-sheet.css` の `--page-margin` を同じ値にします。
- PDFのファイル名はページの題名で決まるため、プレビューを開いている間だけ題名を変えています。

### 2.10 テスト

| 確かめたいこと | 書く場所 |
| --- | --- |
| 計算とルールの境目（ちょうど25%、上限と同じ値） | `domain/*_test.go` |
| 操作の手順、版と状態の確認 | `service/*_test.go` |
| ステータスコードとJSONの形 | `handler/handler_test.go` |
| 画面側の計算とエラーの分類 | `src/lib/*.test.ts` |
| 利用者の操作、通信断や競合からの復帰 | `e2e/app.spec.ts`、`e2e/masters.spec.ts`。共通の準備は `e2e/fixtures.ts` |
| CSVの中身、見積書の項目と印刷の枚数 | `e2e/output.spec.ts`。文字の無害化は `handler/csv_test.go` |
| スマホとタブレットでの入力（文字の大きさ、フォーカス、桁の隠れ） | `e2e/mobile.spec.ts`。入力欄のある画面やダイアログを足したら、ここにも足す |

コミットの前に `make test`、画面や API を変えたら `make e2e` も実行します。

---

## 3. 画面を1枚足す手順

### 実例：マスタ管理

`/masters` は、この手順どおりに足した画面です。新しく書いたのは業務ごとの違いだけで、読み込み・更新・競合・エラーの表示は既存の部品をそのまま使っています。

| 決まりごと | 使ったもの | 書いた場所 |
| --- | --- | --- |
| 版の確認 | `revise` | `service/master.go` |
| エラーの対応 | `respond` に `in_use` を1つ追加 | `handler/handler.go` |
| 読み込み・更新 | `useApiQuery` / `useMutation` | `masters/master-panel.tsx`、`master-dialog.tsx`、`delete-dialog.tsx` |
| 見た目 | `PageHeader`、`SectionCard`、`FailureNotice`、`LoadingState` など | 同上 |
| 種類ごとの違い | `MasterDefinition`（列・入力欄・検証・文言） | `masters/customers.tsx`、`products.tsx` |

取引先と商品は、一覧・登録・編集・削除の流れが同じで、同じ理由で変わるため `MasterPanel` を共有しています。3種類目のマスタ（例：仕入先）を足すなら、画面側は `MasterDefinition` を1つとタブを1つ足すだけです。`ErrorSummaryBanner` は、欄が数個のダイアログなので使っていません（欄の下に出せば足ります）。

### 手順


次に作る画面として、承認済みの見積から発注書を作る「発注管理」を例にします。**このリポジトリにはまだない機能**で、名前は仮のものです。

### 先に決めること

- [ ] ステータスと、進む順番（例：作成中 → 発注済 → 入荷済）
- [ ] 操作ごとの、実行できるステータス
- [ ] 見積からコピーする項目と、参照だけにする項目（発注後に見積が変わっても、発注の金額は変えない、など）

### Go

- [ ] `domain/purchase.go`：`PurchaseOrder` 型、ステータス、計算、検証、`Clone()`。`Version` と `UpdatedAt` を必ず持たせる
- [ ] `domain`：`clone_test.go` の `TestCloneSharesNothing` に `PurchaseOrder` を1行足す
- [ ] `store/purchase.go`：`List` / `Get` / `Create` / `Update`。`memory.go` と同じく、出し入れで複製し、`Update` は1つのロックで行う
- [ ] `store`：架空データと、デモ初期化で戻す処理。公開デモなので件数の上限も決める
- [ ] `service/purchase.go`：発注用の `Repository` インターフェースと操作。更新には、版 → 状態 → 内容の順に確かめる入口を1つ作る。版の確認は `revise` を使う
- [ ] `service/errors.go`：既存のエラーで足りるか確かめる。足すなら `respond` に対応を書く
- [ ] `handler/handler.go`：ルートを追加する。入出力は `onGet` / `onCreate` / `onResource` / `onDelete` がそのまま使える
- [ ] `docs/openapi.yaml`：パスとスキーマを足す

```go
mux.HandleFunc("GET /api/purchase-orders", h.listPurchaseOrders)
mux.HandleFunc("POST /api/purchase-orders/{id}/order", onResource(purchases.Order))
```

### Next.js

- [ ] `lib/types.ts`：Goのレスポンスに合わせた型
- [ ] `lib/api.ts`：呼び出しの追加。更新には `version` を渡す
- [ ] `lib/purchase.ts`：ステータス名など、発注だけの定義
- [ ] `components/purchase/badges.tsx`：ステータスと `tone` の対応
- [ ] `components/purchase/purchase-list.tsx`：下の骨組みから始める
- [ ] `app/purchase-orders/page.tsx`：題名と画面の呼び出し。URLの検索条件を読むなら `Suspense` で囲む
- [ ] `components/app/app-header.tsx` の `NAV`：メニューに追加
- [ ] `list-pager.tsx` と並べ替えの見出しを `patterns/` へ移す

```tsx
"use client";

export function PurchaseListView() {
  const { data, error, reload } = useApiQuery("purchase-orders", (signal) => api.purchaseOrders(signal));

  return (
    <main className="flex min-h-full flex-col lg:h-full">
      <PageHeader title="発注管理">{/* 絞り込みとボタン */}</PageHeader>
      {error ? (
        <ErrorState title="発注を読み込めませんでした" message={error.message} onRetry={reload} />
      ) : !data ? (
        <LoadingState />
      ) : data.items.length === 0 ? (
        <EmptyState message="発注はまだありません" />
      ) : (
        <SectionCard title="発注">{/* 表 */}</SectionCard>
      )}
    </main>
  );
}
```

### テストと仕上げ

- [ ] `domain`：計算とルールの境目
- [ ] `service`：すべての更新操作が、古い `version` を 409 にする
- [ ] `handler`：正常、422、409、404 を1つずつ
- [ ] E2E：主な流れを1本。競合したときと通信が切れたときに、入力が残る
- [ ] 画面：高密度とゆったりの両方、幅 390px と 1280px、タッチ操作、キーボードだけでの操作
- [ ] README のAPI表と `openapi.yaml` を更新し、`make test` と `make e2e` を通す

---

## 4. デモ版から本番・パッケージ版へ

ここに挙げるものは**まだ実装していません**。必要になったときに、どこを変えるかの見取り図です。

| 足すもの | 変える場所 |
| --- | --- |
| 認証 | `handler` のミドルウェア |
| 権限 | `service` の各操作 |
| RDB | `store` に別の実装を足す |
| 監査ログ | `Repository.Update` と同じトランザクション |
| 冪等キー | 新規作成と、外部へ送る操作 |
| サイドバー | `app-header.tsx` と `app-shell.tsx` |

### 認証と権限（RBAC）

今は、誰でも承認者として操作できます。本番では、ミドルウェアでログイン中の利用者を確かめて `context.Context` に入れ、`service` の各操作の第1引数で渡します。今の操作は `context` を受け取らないので、最初にこの引数を足します。

権限は `service` で確かめます。同じ「承認」でも、その段階の承認者本人かどうかは見積を読まないと分からないためです。画面でボタンを隠すのは案内にすぎず、権限の確認の代わりにはなりません。

複数の会社で使うなら、会社のIDも利用者の情報から取り、すべての検索条件に付けます。画面から送られた会社IDは信用しません。

Cookie でログインを保つ場合は、CSRF の対策も必要です。

### RDBとトランザクション

`Repository` を実装した `store/postgres` などを作り、`cmd/server/main.go` で差し替えます。`Update(id, fn)` は、次の形にそのまま置き換えられます。

1. トランザクションを始め、`SELECT … FOR UPDATE` で対象を読む
2. `fn` で版と状態を確かめ、変更する
3. 書き込んでコミットする。`fn` がエラーを返したらロールバックする

インメモリの前提で書いた部分は、あわせて直します。

- `List()` は全件を返し、絞り込みと集計を `service` で行っています。件数が増えたらSQLへ移します。
- `Repository` の多くのメソッドは `context` を受け取らず、`List` などはエラーも返しません。どちらも足します。
- 採番は、データベースのシーケンスか採番表に替えます。

`fn` の中では、メール送信などの外部通信をしないでください。ロックを持ったまま待つことになり、ロールバックしても送信は取り消せません。

### 監査ログ

誰が・いつ・何を・どの版からどの版へ変えたかを残します。更新はすべて `mutate` を通るので、記録もここに集められます。本体の更新と同じトランザクションで書き、片方だけが残ることを防ぎます。承認ルートに出る日時と差戻しのコメントは画面に見せるための経過で、申請し直すと消えるため、監査ログの代わりにはなりません。

### 冪等キー

応答が届く前に通信が切れると、処理されたかどうかが画面からは分かりません。更新は `version` があるので、再試行しても二重に適用されることはなく、409 になります。

`version` のない新規作成では、再試行すると2件できることがあります。画面で操作ごとにキーを作って `Idempotency-Key` ヘッダーで送り、サーバーはキーと結果を保存して、同じキーには同じ結果を返します。画面側で足す場所は `lib/api-client.ts` の `request` です。キーは再試行の間で同じ値を使います。

### 画面が増えたとき

- **メニュー**：いまは画面が3つなので、上部のメニューで足ります。10画面ほどになったら、`NAV` を業務ごとのグループに分けて `app-shell.tsx` のサイドバーに出します。各画面は `PageHeader` から下だけを持つので、変更は要りません。
- **`Repository` の分割**：マスタの分は `MasterRepository` に分けましたが、実装と `Service` はまだ1つです。業務が増えたら `EstimateRepository`、`PurchaseRepository` も分け、`Service` も業務ごとに分けます。2つの業務を同時に更新する操作のために、トランザクションの範囲を `service` から指定できるようにします。
- **`lib/api.ts` と `lib/types.ts`**：業務ごとのファイルに分けます。型の手書きが負担になったら、`openapi.yaml` からの生成を検討します。
