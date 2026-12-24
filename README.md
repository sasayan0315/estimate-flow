# EstimateFlow — AI見積管理システム

B2Bの見積作成で、**PDF資料からの明細化 → 過去単価との比較 → 粗利の調整 → 承認 → 顧客への提出**までを通して行うサンプルアプリです。
AIは提案まで、判断は人。提案の根拠をその場で確かめて直せるUIと、サーバー側の業務ルール検証を中心に設計しました。

**Next.js 16 / React 19 / TypeScript** ＋ **Go 1.27（標準ライブラリのみ）**

![見積編集画面。左に明細、右にAIアシスタント](docs/editor.png)

> 取引先・案件・単価はすべて架空です。AIは外部サービスを呼ばず、同じ入力に同じ結果を返すデモ用エンジンです。PDF資料の読み込みも模擬で、実際のファイルは解析しません。

## 解こうとした課題

見積業務でAIに下書きを任せると、「この単価はどこから来たのか」が分からず、結局すべて確認し直すことになりがちです。そこで次の流れにしました。

1. **下書き**：PDF資料から品目・数量・単価を明細にする
2. **根拠の確認**：各行の「PDF資料」「過去案件」「要確認」から、読み取り箇所や過去3案件の単価を開く
3. **調整**：粗利率の低い行から順に、目標に届く最小限の値上げをAIが提案する。1クリックで戻せる
4. **承認**：粗利率25%未満か過去最高単価超えなら、理由の入力を必須にし、事業部長の承認を1段階加える
5. **提出と追跡**：どの見積が誰のところで止まっているかを、ダッシュボードと承認ルート図で示す

![ダッシュボード。サマリー、ステータス別の件数と金額、要対応リスト](docs/dashboard.png)

## アーキテクチャ

画面やAPIを足すときの決まりごとと手順、本番化するときの拡張ポイントは [設計と開発の決まりごと](docs/architecture.md) に、APIの入出力は [OpenAPI 3.1 の定義](docs/openapi.yaml) にまとめています。マスタ管理（`/masters`）は、この手順どおりに足した画面の[実例](docs/architecture.md#実例マスタ管理)です。

```mermaid
flowchart LR
  user(["ブラウザ"])

  subgraph web["frontend — Next.js App Router"]
    ui["UI<br/>components/"]
    calc["即時計算・入力検証<br/>lib/estimate.ts"]
    client["APIクライアント・通信ログ<br/>lib/api.ts, api-client.ts"]
    proxy["API Proxy<br/>rewrites /api/*"]
    ui --> calc
    ui --> client
  end

  subgraph api["backend — Go 標準ライブラリのみ"]
    handler["Handler<br/>HTTP・JSON・CORS"]
    service["Service<br/>ユースケース・AIデモ"]
    domain["Domain<br/>金額計算・業務ルール"]
    store[("Store<br/>インメモリ・架空データ")]
    handler --> service
    service --> domain
    service --> store
  end

  user --> ui
  client -->|"同一オリジン"| proxy
  proxy -->|"BACKEND_URL"| handler
```

| 層 | 責務 | 持たないもの |
| --- | --- | --- |
| UI / `lib` | 表示、編集中の状態、入力と同時の計算と警告 | 最終的な金額と承認可否の決定 |
| Handler | JSONの読み書き、エラーとHTTPステータスの対応付け | 業務判断 |
| Service | 保存・申請・AI提案の手順、楽観ロックの確認 | HTTPの知識 |
| Domain | 金額・粗利の計算、入力検証、例外承認の条件 | 入出力と外部依存 |
| Store | 保管と排他制御。`Repository` インターフェースの実装 | 業務ルール |

保存から申請までの流れ：

```mermaid
sequenceDiagram
  actor U as 担当者
  participant W as Next.js
  participant G as Go API

  U->>W: AIに粗利の調整を依頼
  W->>G: POST /ai-suggest（未保存の明細つき）
  G-->>W: 変更案・根拠・過去最高単価の超過
  Note over W: 差分だけ反映（保存はまだ）
  U->>W: 確認して承認申請
  W->>G: PUT /estimates/{id}（version つき）
  Note over G: 検証し、金額を計算し直す
  G-->>W: 200（古い version なら 409）
  opt 粗利率25%未満 または 過去最高単価超え
    W->>U: 例外承認の理由を求める
    U->>W: 理由を入力
  end
  W->>G: POST /submit
  Note over G: 保存済みの明細で判定し直す
  alt 理由が必要なのに空
    G-->>W: 422 exception_reason_required
  else
    G-->>W: 200 承認待ち・承認ルート
  end
  U->>W: 承認者として承認（デモ操作）
  W->>G: POST /approve（version つき）
  Note over G: 通常は2段階、例外は3段階。<br/>最後の段階なら承認済にする
  G-->>W: 200 次の承認者、または承認済
  W->>G: POST /mark-sent
  G-->>W: 200 顧客提出済
```

## 設計のこだわり

- **計算と業務ルールはサーバーが正。** 画面でも同じ規則で即時に計算しますが、保存時はGoが計算し直します。過去単価は画面の値を受け取らずカタログから引き、例外承認の要否も保存済みの明細からサーバーが判定します。入力の誤りは欄ごとに `422` で返し、画面が該当セルへ案内します。
- **承認ルートもサーバーが決める。** 申請前のプレビューと申請後のルート図は、どちらもGoが返す同じデータを描いています。差戻しはコメントを必須にし、作成中へ戻った見積の上部に理由を残します。ステータスは「作成中 → AI下書き → 承認待ち → 承認済 → 顧客提出済」の5段階で、順番を飛ばす操作は `409` で止めます。
- **一覧の条件はURLに残す。** 絞り込み・並べ替え・ページングはGo側で行い、条件をURLに写すので、詳細から戻っても共有しても同じ結果になります。
- **CSVは、日本語版の Excel でそのまま開ける形に。** いまの検索条件と並び順のまま、全ページ分をGoがBOM付きUTF-8・CRLFで出力します。`=` などで始まる文字は、開いたときに数式として実行されないよう無害化します。
- **見積書は、A4でそのまま渡せる形に。** 宛先・発行元・角印・合計・明細・支払条件・備考を載せ、原価や粗利は載せません。明細が多いときは見出しを各ページに繰り返し、ページ番号を付けます。PDFの作成はブラウザの印刷機能に任せ、専用のライブラリは使っていません。発行元と支払条件は架空の固定値です（`frontend/src/lib/issuer.ts`）。
- **AIの提案が人の作業を壊さない。** 結果を丸ごと置き換えず差分で反映します。応答を待つ間に人が直した単価は上書きせず、「元に戻す」もAIが変えた値だけを戻します。
- **高密度 ⇄ ゆったりの切り替え。** 1画面の情報量を重視する日本の業務画面と、確認・閲覧向けの余白を両立させました。寸法はCSSカスタムプロパティだけで切り替わるので、入力中の状態は変わりません。
- **shadcn/ui を業務画面向けに調整。** 入力欄と自動計算の見分け、Enterと矢印でのセル移動、全角数字の入力、検索できる取引先選択、日付のクイック選択などを加えています。
- **Goは標準ライブラリだけ。** `net/http` のルーティングと `log/slog` で足りる規模なので、外部依存を持たせていません。
- **マスタの変更は、すぐ選択肢に反映し、過去の見積は変えない。** 取引先や商品を登録・編集すると、共有しているキャッシュが失効し、見積編集の検索付き選択欄に再読み込みなしで出ます。明細は追加した時点の単価を、申請済みの見積はその時点の取引先名を持ち続けます。見積で使われているマスタの削除は、使用中の見積番号を添えて `409` で断ります。
- **同時編集の保護。** 保存・申請・承認・取下げ、マスタの編集と削除など、保存済みのデータを変える操作はすべて `version` を確かめ、古い画面からの操作を `409` で止めます。競合や通信断のときも編集中の内容は残し、読み込み直すか再試行するかを選べます。
- **テスト。** Goは業務ルールの境目（ちょうど25%、過去最高と同額など）を含めてカバレッジ約95%（`internal/` 以下）。税込金額は同じ計算例をGoと画面の両方のテストで読み、ずれを防ぎます。PlaywrightのE2E 75件で、ダッシュボード・検索とページング・入力検証・AI・2段階と3段階の承認・差戻し・マスタ管理・競合・通信断・CSV出力・見積書の印刷・画面幅・スマホでの入力を確認しています。APIの定義は、Goのルートとの過不足に加え、全APIの実際の応答と一致することもテストします。

![例外ルートの承認画面。右に縦型の承認ルート図と承認者の操作](docs/approval.png)

## ローカルで動かす

必要なもの：Go 1.27、Node.js 24、pnpm 10

```sh
make install
make dev      # http://localhost:3000 （APIは http://127.0.0.1:8787）
```

`Ctrl+C` で両方止まります。データはメモリ上にあり、再起動か画面の「デモ初期化」で、28案件とマスタが初期状態に戻ります。

| コマンド | 内容 |
| --- | --- |
| `make test` | 整形の確認、`go vet`、`go test -race`、画面側の単体テスト、型チェック、lint |
| `make e2e` | 専用ポート（3100 / 8797）で本番ビルドを起動し、Chromiumで操作を確認。初回だけ `pnpm --dir frontend exec playwright install chromium` が必要 |
| `make fmt` | `gofmt` と Prettier で整形 |
| `make start` | 本番ビルドで起動 |
| `make docker` | APIの本番イメージを作る |

## 配備

APIはコンテナ、画面は Vercel などの Next.js 対応環境を想定しています。

```sh
# API：distroless・非rootのイメージ
docker build -t estimateflow-api backend
docker run --rm -p 8787:8787 estimateflow-api

# Cloud Run の例
gcloud run deploy estimateflow-api --source backend --region asia-northeast1 \
  --allow-unauthenticated --max-instances 1
```

Vercel では Root Directory を `frontend` にし、`BACKEND_URL` にAPIのURLを設定してからビルドします。

| 対象 | 環境変数 | 既定値 | 内容 |
| --- | --- | --- | --- |
| Go | `PORT` | `8787` | 待ち受けポート。Cloud Run が渡す値にそのまま従う |
| Go | `HOST` | `127.0.0.1` | 待ち受けアドレス。Dockerfile では `0.0.0.0` |
| Go | `CORS_ALLOW_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | APIの直接呼び出しを許すオリジン |
| Next.js | `BACKEND_URL` | `http://127.0.0.1:8787` | `/api` の中継先。**ビルド時に確定** |
| Next.js | `NEXT_PUBLIC_API_BASE` | なし | 設定すると中継せずに直接呼ぶ。**ビルド時に確定** |

記入例は [`backend/.env.example`](backend/.env.example) と [`frontend/.env.example`](frontend/.env.example) にあります。

**デモとしての割り切り：** 認証はなく、データは全員で共有します（画面の下部に常時表示）。使い切られないよう、見積は50件、明細は1件あたり100行、取引先は50件、商品は100件（初期データが49件）までです。インメモリのため、APIは1インスタンスで動かしてください（複数にすると見る先によって内容が変わります）。インスタンスが入れ替わると初期データに戻ります。

## API

入出力の詳しい定義は [`docs/openapi.yaml`](docs/openapi.yaml)（OpenAPI 3.1）にあります。[Swagger Editor](https://editor.swagger.io/) などに貼り付けると、画面で読めます。

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/health` | 稼働確認 |
| GET | `/api/masters` | 取引先・商品・担当者・単位・案件種別 |
| GET / POST | `/api/masters/clients` | 取引先の一覧（`q` で検索）／登録 |
| GET / PUT / DELETE | `/api/masters/clients/{id}` | 取引先の取得／変更／削除。削除は `?version=` が必要 |
| GET / POST | `/api/masters/items` | 商品の一覧（`q` `kind` で絞り込み）／登録 |
| GET / PUT / DELETE | `/api/masters/items/{id}` | 商品の取得／変更／削除。削除は `?version=` が必要 |
| GET | `/api/dashboard` | 今月の集計、ステータス別の件数と金額、要対応の見積 |
| GET | `/api/estimates` | 一覧。`q` `status` `assignee` `minAmount` `maxAmount` `sort` `page` `perPage` で絞り込む。`sort` は `updatedAt` `subtotal` `margin` `id`、先頭に `-` で降順 |
| GET | `/api/estimates/export.csv` | 一覧と同じ条件の全件をCSVで出力（BOM付きUTF-8・CRLF。`page` `perPage` は無視） |
| POST | `/api/estimates` | 新規作成 |
| GET / PUT | `/api/estimates/{id}` | 取得／検証して保存 |
| POST | `/api/estimates/{id}/ai-suggest` | `extract_pdf` / `propose_prices` / `adjust_margin` / `free_text` |
| POST | `/api/estimates/{id}/approval-preview` | 未保存の明細で、適用される承認ルートを計算する |
| POST | `/api/estimates/{id}/submit` | 承認申請 |
| POST | `/api/estimates/{id}/approve` | 現在の段階を承認し、次の段階か承認済へ進める |
| POST | `/api/estimates/{id}/reject` | コメントを付けて作成中へ差し戻す |
| POST | `/api/estimates/{id}/withdraw` | 申請の取り下げ。ほかの更新と同じく `version` が必要 |
| POST | `/api/estimates/{id}/mark-sent` | 承認済の見積を顧客提出済にする |
| POST | `/api/demo/reset` | 28案件とマスタを初期化 |

## ディレクトリ

```
backend/
  cmd/server             起動、環境変数、終了処理
  internal/domain        型、金額計算、入力検証、承認ルールと承認ルート
  internal/service       ユースケース、AIデモエンジン
  internal/store         架空データとインメモリ保管
  internal/handler       ルーティング、JSON、CSV、CORS
frontend/
  src/app                ルーティング
  src/components         app（ヘッダー・ガイド・通信ログ）、dashboard、list、estimate、masters、patterns（業務画面の定番部品）、form、ui（shadcn/ui）
  src/hooks              読み込みと更新、マスタ
  src/lib                APIクライアント、計算と検証、マスタのキャッシュ、画面共通の状態
  src/styles             色と寸法の変数、共通の見た目、見積書、印刷
  e2e                    Playwright
docs/architecture.md     設計と開発の決まりごと
docs/openapi.yaml        APIの定義（OpenAPI 3.1）
```

## ライセンス

[MIT License](LICENSE)
