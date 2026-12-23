# EstimateFlow — AI見積管理システム（デモ）

PDF資料と過去案件をもとにAIが見積を下書きし、人が根拠を確かめて直し、承認へ回すまでを1画面で行う業務アプリのデモです。
取引先・案件・単価はすべて架空です。AIは外部サービスを呼ばず、同じ入力に同じ結果を返すデモ用エンジンです。PDF資料の読み込みも模擬で、実際のファイルは扱いません。

## 起動

必要なもの：Go 1.27、Node.js 24、pnpm 10

```sh
make install
make dev      # http://localhost:3000 （APIは http://127.0.0.1:8787）
```

`Ctrl+C` で両方止まります。データはメモリ上にあり、再起動か画面の「デモ初期化」で12案件の初期状態に戻ります。

| コマンド | 内容 |
| --- | --- |
| `make test` | Goのテスト、型チェック、lint |
| `make e2e` | 通常の `.next` とは別の `.next-e2e` にビルドし、専用ポート（3100 / 8797）で起動して、Chromiumで主要操作を確認。初回だけ `cd frontend && pnpm exec playwright install chromium` が必要 |
| `make start` | 本番ビルドで起動 |

## 画面

- **見積一覧** `/estimates`：検索、ステータス絞り込み、並べ替え。初回訪問時だけ案内カードを表示
- **見積編集** `/estimates/{id}`：パンくず、左に明細、右にAIアシスタント（チャット／根拠・過去類似案件）
- **ヘッダー**：見積一覧、新規見積、高密度⇄ゆったりの切り替え、30秒ガイド、API Log、デモ初期化

## 構成

```
backend/                 Go。標準ライブラリのみ
  cmd/server             起動と終了処理
  internal/domain        型、金額計算、入力検証、承認ルール
  internal/service       ユースケース、AIデモエンジン
  internal/store         架空データとインメモリ保管
  internal/handler       ルーティング、JSON、CORS
frontend/                Next.js (App Router) / TypeScript / Tailwind CSS / shadcn/ui (Radix)
  src/lib                APIクライアント、計算と検証、画面共通の状態
  src/components         app（ヘッダー・ガイド・通信ログ）、estimate、list、form、ui
  e2e                    Playwright
```

画面は同一オリジンの `/api` を呼び、Next.js の rewrites が Go へ中継します。
`NEXT_PUBLIC_API_BASE=http://localhost:8787` を付けて起動すると、CORSで直接呼びます。

## 設計意図

- **計算と業務ルールはサーバーが正。** 画面でも同じ規則で即時に計算・検証しますが、保存時はGoが計算し直します。過去単価は画面の値を受け取らず、カタログから引き直します。
- **AIは提案だけを返し、保存しない。** 差分・根拠・過去最高単価の超過を返し、画面が反映します。待っている間に人が直した単価は上書きせず、「元に戻す」もAIが変えた値だけを戻します。
- **承認ルール。** 粗利率25%未満、または過去最高単価を超えた行があると、例外承認の理由が必須です。足りなければ `422` と `exception_reason_required` を返します。
- **同時編集。** `version` による楽観ロックで、古い内容での上書きを `409` で止めます。
- **表示密度。** 寸法はCSSカスタムプロパティだけで切り替えるので、入力中の状態は変わりません。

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

環境変数：Go は `ADDR`、`CORS_ORIGINS`。Next.js は `BACKEND_URL`、`NEXT_PUBLIC_API_BASE`（どちらもビルド時に確定）。
