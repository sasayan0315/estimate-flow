# 設計と開発の決まりごと

このリポジトリに画面やAPIを足す人向けの資料です。何を作ったアプリかは [README](../README.md) にあります。

初めての人は 1 と 2 を読み、3 のチェックリストに沿って進めてください。迷ったら、既存の「見積一覧」（読むだけの画面）か「見積編集」（更新のある画面）をまねるのが早道です。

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
    feature["components/estimate, list, dashboard<br/>業務の画面"]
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
| `handler` | JSONの読み書き、エラーとHTTPステータスの対応（`respond` の1か所） | 業務の判断 |
| `service` | 「保存する」「申請する」といった操作1つ分の手順。版と状態の確認 | HTTPのこと、金額の計算式 |
| `domain` | 金額・粗利の計算、入力検証、承認ルール。引数だけで結果が決まる関数 | 時計、保管先、通信 |
| `store` | 保管、採番、ロック、架空データ | 業務のルール |

`service` が使う保管先は、`service/estimate.go` の `Repository` インターフェースです。使う側に置いてあるので、`service` の手順を変えずに保管先を差し替えられます。ただし、商品カタログの型（`store.Item`、`store.Template`）だけは `service` が `store` のものを直接使っています。

### Next.js

| 場所 | 置くもの | 目安 |
| --- | --- | --- |
| `app/` | ページの題名と、画面部品の呼び出しだけ | 10行前後 |
| `components/<業務>/` | その業務の画面。ほかの業務から読み込まない（例外は `EstimateStatusBadge` のような表示だけの部品） | |
| `components/patterns/` | 2画面以上で使う業務画面の部品。業務の型を知らない | `KpiCard`、`SectionCard` など |
| `components/form/` | 選択・検索・日付・数値セルなどの入力欄 | `SelectField` など |
| `components/ui/` | shadcn/ui の部品。変更は見た目の調整にとどめる | |
| `hooks/` | 読み込み（`useApiQuery`）、更新（`useMutation`）、マスタ（`useMasters`） | |
| `lib/` | Reactの部品を含まない処理。API、計算、書式、画面をまたぐ状態 | |

`patterns/` にある部品：

| 部品 | 使いどころ |
| --- | --- |
| `PageHeader` | 画面上部の白い帯。詳細画面ではパンくずも出る |
| `KpiStrip` / `KpiCard` | 指標の横並び |
| `SectionCard` | 見出しつきのカード |
| `StatusBadge` | ステータスの表示。色は `tone` で選ぶ |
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
| 件数の上限 | 409 | `limit_reached` | `fix`：メッセージを読んで対処する |
| 対象がない | 404 | `not_found` | `reload` |
| サーバーの不具合 | 500 | `internal` | `retry`：同じ内容でもう一度試す |
| 通信断、20秒応答なし | なし | `network` | `retry`：同じ内容でもう一度試す |

**422 と 409 の分け方**：送った内容を直せば通るなら 422、内容は正しいのにデータの状態が合わないなら 409 です。

- Goでは、`service` が `errors.go` のエラーを返し、`handler` の `respond` がステータスに変えます。各ハンドラでステータスを決めないでください。
- 画面では、`status` の数字ではなく `code` か `recovery` で分岐します。新しい409を足すときは、読み込み直せば解決するものかを考え、そうなら `lib/api-client.ts` の `STALE` に加えます。
- 失敗しても、**入力中の内容を消さず、自動で読み込み直しもしません**。何が起きたかと次にできることを `FailureNotice` で示し、選ぶのは利用者です。

### 2.2 更新には必ず version を付ける

保存済みのデータを変えるAPIは、画面が最後に受け取った `version` を必ず受け取ります。保存だけでなく、申請・承認・差戻し・取下げ・提出済みも同じです。

例えば、一次承認が済んだことを知らない人が、古い画面から取り下げるとします。状態は「承認待ち」のままなので、状態の確認だけでは通ってしまい、承認が無かったことになります。版の確認があれば 409 で止まります。

Goでは、`service` の `mutate` が唯一の入口です。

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
- 操作を足したら、`TestEveryMutationChecksVersionFirst` の表にも足します。

`ai-suggest` と `approval-preview` は保存済みのデータを変えないので、`version` は要りません。

### 2.3 保管しているデータを外に渡さない（Clone）

`store` は、出し入れのたびに `Clone()` で複製します。Goのスライス・マップ・ポインタは、構造体をコピーしても中身を共有します。複製が漏れると、レスポンスをJSONにしている最中に別のリクエストが書き換える、といった再現しにくい不具合になります。

`Estimate` にスライス・マップ・ポインタの項目を足したら、`Clone()` にも足してください。忘れると `TestCloneSharesNothing` が失敗します。項目を自動でたどって確かめるので、テストの修正は要りません。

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
- **1つの表だけの列幅**：全体の変数にはせず、その表のCSSに置きます（`styles/estimate-lines.css` の `--col-*`）。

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

ページ送り（`list-pager.tsx`）と並べ替えの見出しは、使う一覧がまだ1つなので `list/` に置いています。2つ目の一覧を作るときに `patterns/` へ移してください。

### 2.7 テスト

| 確かめたいこと | 書く場所 |
| --- | --- |
| 計算とルールの境目（ちょうど25%、上限と同じ値） | `domain/*_test.go` |
| 操作の手順、版と状態の確認 | `service/*_test.go` |
| ステータスコードとJSONの形 | `handler/handler_test.go` |
| 画面側の計算とエラーの分類 | `src/lib/*.test.ts` |
| 利用者の操作、通信断や競合からの復帰 | `e2e/app.spec.ts` |

コミットの前に `make test`、画面や API を変えたら `make e2e` も実行します。

---

## 3. 画面を1枚足す手順

承認済みの見積から発注書を作る「発注管理」を例にします。**このリポジトリにはまだない機能**で、名前は仮のものです。

### 先に決めること

- [ ] ステータスと、進む順番（例：作成中 → 発注済 → 入荷済）
- [ ] 操作ごとの、実行できるステータス
- [ ] 見積からコピーする項目と、参照だけにする項目（発注後に見積が変わっても、発注の金額は変えない、など）

### Go

- [ ] `domain/purchase.go`：`PurchaseOrder` 型、ステータス、計算、検証、`Clone()`。`Version` と `UpdatedAt` を必ず持たせる
- [ ] `domain`：`clone_test.go` の確認を `PurchaseOrder` にも行う
- [ ] `store/purchase.go`：`List` / `Get` / `Create` / `Update`。`memory.go` と同じく、出し入れで複製し、`Update` は1つのロックで行う
- [ ] `store`：架空データと、デモ初期化で戻す処理。公開デモなので件数の上限も決める
- [ ] `service/purchase.go`：発注用の `Repository` インターフェースと操作。更新には、版 → 状態 → 内容の順に確かめる入口を1つ作る
- [ ] `service/errors.go`：既存のエラーで足りるか確かめる。足すなら `respond` に対応を書く
- [ ] `handler/handler.go`：ルートを追加する。`{id}` と本文を受け取る操作には `onEstimate` がそのまま使えるので、このとき `onResource` などの中立な名前に変える

```go
mux.HandleFunc("GET /api/purchase-orders", h.listPurchaseOrders)
mux.HandleFunc("POST /api/purchase-orders/{id}/order", onResource(purchases.Order))
```

`mutate` は見積専用です。発注の分を書くと2つ目になるので、版と状態の確認だけを共通の関数にできないか、そこで検討してください。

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
- [ ] 画面：高密度とゆったりの両方、幅 390px と 1280px、キーボードだけでの操作
- [ ] README のAPI表を更新し、`make test` と `make e2e` を通す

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

- **メニュー**：いまは画面が2つなので、上部のメニューで足ります。10画面ほどになったら、`NAV` を業務ごとのグループに分けて `app-shell.tsx` のサイドバーに出します。各画面は `PageHeader` から下だけを持つので、変更は要りません。
- **`Repository` の分割**：いまは見積とマスタが1つのインターフェースにまとまっています。業務が増えたら `EstimateRepository`、`PurchaseRepository`、`MasterRepository` に分け、`Service` も業務ごとに分けます。2つの業務を同時に更新する操作のために、トランザクションの範囲を `service` から指定できるようにします。
- **`lib/api.ts` と `lib/types.ts`**：業務ごとのファイルに分けます。型の手書きが負担になったら、OpenAPI からの生成を検討します。
