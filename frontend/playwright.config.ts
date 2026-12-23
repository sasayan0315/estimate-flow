import { defineConfig } from "@playwright/test";

// 普段の開発サーバー（3000 / 8787）とぶつからないよう、専用のポートで本番ビルドを動かす。
const WEB = 3100;
const API = 8797;

export default defineConfig({
  testDir: "./e2e",
  // サーバーのデータを共有し、テストごとに初期化するため直列で動かす。
  workers: 1,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${WEB}`,
    viewport: { width: 1280, height: 800 },
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "go run ./cmd/server",
      cwd: "../backend",
      env: { PORT: String(API) },
      url: `http://127.0.0.1:${API}/api/health`,
      gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    },
    {
      command: `pnpm build && pnpm start --port ${WEB}`,
      env: { BACKEND_URL: `http://127.0.0.1:${API}`, NEXT_DIST_DIR: ".next-e2e" },
      url: `http://localhost:${WEB}/estimates`,
      timeout: 180_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    },
  ],
});
