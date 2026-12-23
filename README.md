# EstimateFlow — AI見積管理システム

B2Bの見積作成で、**PDF資料からの明細化 → 過去単価との比較 → 粗利の調整 → 例外承認**までを1画面で行うサンプルアプリです。
AIは提案まで、判断は人。提案の根拠をその場で確かめて直せるUIと、サーバー側の業務ルール検証を中心に設計しました。

**Next.js 16 / React 19 / TypeScript** ＋ **Go 1.27（標準ライブラリのみ）**

![見積編集画面。左に明細、右にAIアシスタント](docs/editor.png)

> 取引先・案件・単価はすべて架空です。AIは外部サービスを呼ばず、同じ入力に同じ結果を返すデモ用エンジンです。PDF資料の読み込みも模擬で、実際のファイルは解析しません。

## 解こうとした課題

見積業務でAIに下書きを任せると、「この単価はどこから来たのか」が分からず、結局すべて確認し直すことになりがちです。そこで次の流れにしました。

1. **下書き**：PDF資料から品目・数量・単価を明細にする
2. **根拠の確認**：各行の「PDF資料」「過去案件」「要確認」から、読み取り箇所や過去3案件の単価を開く
3. **調整**：粗利率の低い行から順に、目標に届く最小限の値上げをAIが提案する。1クリックで戻せる
4. **承認**：粗利率25%未満か過去最高単価超えなら、理由を書かないと申請できない

## アーキテクチャ

```mermaid
flowchart LR
  user(["ブラウザ"])

  subgraph web["frontend — Next.js App Router"]
    ui["UI<br/>components/"]
    calc["即時計算・入力検証<br/>lib/estimate.ts"]
    client["APIクライアント・通信ログ<br/>lib/api.ts"]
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
    G-->>W: 200 承認待ち
  end
```

## 設計のこだわり

- **計算と業務ルールはサーバーが正。** 画面でも同じ規則で即時に計算しますが、保存時はGoが計算し直します。過去単価は画面の値を受け取らずカタログから引き、例外承認の要否も保存済みの明細からサーバーが判定します。入力の誤りは欄ごとに `422` で返し、画面が該当セルへ案内します。
- **AIの提案が人の作業を壊さない。** 結果を丸ごと置き換えず差分で反映します。応答を待つ間に人が直した単価は上書きせず、「元に戻す」もAIが変えた値だけを戻します。
- **高密度 ⇄ ゆったりの切り替え。** 1画面の情報量を重視する日本の業務画面と、確認・閲覧向けの余白を両立させました。寸法はCSSカスタムプロパティだけで切り替わるので、入力中の状態は変わりません。
- **shadcn/ui を業務画面向けに調整。** 入力欄と自動計算の見分け、Enterと矢印でのセル移動、全角数字の入力、検索できる取引先選択、日付のクイック選択などを加えています。
- **Goは標準ライブラリだけ。** `net/http` のルーティングと `log/slog` で足りる規模なので、外部依存を持たせていません。
- **同時編集の保護。** `version` による楽観ロックで、古い内容での上書きを `409` で止めます。
- **テスト。** Goは業務ルールの境目（ちょうど25%、過去最高と同額など）を含めてカバレッジ約94%（`internal/` 以下）。PlaywrightのE2E 30件で、入力検証・AI・申請・競合・印刷・画面幅を確認しています。

![例外承認の理由を求める申請画面](docs/approval.png)

## ローカルで動かす

必要なもの：Go 1.27、Node.js 24、pnpm 10

```sh
make install
make dev      # http://localhost:3000 （APIは http://127.0.0.1:8787）
```

`Ctrl+C` で両方止まります。データはメモリ上にあり、再起動か画面の「デモ初期化」で12案件の初期状態に戻ります。

| コマンド | 内容 |
| --- | --- |
| `make test` | 整形の確認、`go vet`、`go test -race`、型チェック、lint |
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

**デモとしての割り切り：** 認証はなく、データは全員で共有します（画面の下部に常時表示）。使い切られないよう、見積は50件、明細は1件あたり100行までです。インメモリのため、APIは1インスタンスで動かしてください（複数にすると見る先によって内容が変わります）。インスタンスが入れ替わると初期データに戻ります。

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/health` | 稼働確認 |
| GET | `/api/masters` | 取引先・商品・担当者・単位・案件種別 |
| GET | `/api/estimates?q=&status=` | 一覧 |
| POST | `/api/estimates` | 新規作成 |
| GET / PUT | `/api/estimates/{id}` | 取得／検証して保存 |
| POST | `/api/estimates/{id}/ai-suggest` | `extract_pdf` / `propose_prices` / `adjust_margin` / `free_text` |
| POST | `/api/estimates/{id}/submit` | 承認申請 |
| POST | `/api/estimates/{id}/withdraw` | 申請の取り下げ |
| POST | `/api/demo/reset` | 12案件を初期化 |

## ディレクトリ

```
backend/
  cmd/server             起動、環境変数、終了処理
  internal/domain        型、金額計算、入力検証、承認ルール
  internal/service       ユースケース、AIデモエンジン
  internal/store         架空データとインメモリ保管
  internal/handler       ルーティング、JSON、CORS
frontend/
  src/app                ルーティングと全体のスタイル
  src/components         app（ヘッダー・ガイド・通信ログ）、list、estimate、form、ui（shadcn/ui）
  src/lib                APIクライアント、計算と検証、画面共通の状態
  e2e                    Playwright
```

## ライセンス

[MIT License](LICENSE)
