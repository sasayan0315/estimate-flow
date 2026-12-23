import { defineConfig } from "@playwright/test";

// lib の純粋関数のテスト。ブラウザもサーバーも使わない。
// E2E と同じ実行環境にそろえ、テスト用の依存を増やさない。
export default defineConfig({
  testDir: "./src",
  testMatch: "**/*.test.ts",
  reporter: "list",
  // 既定の test-results/ は E2E も使う。同じ場所だと、並行して実行したときに相手の途中のファイルを消してしまう。
  outputDir: "node_modules/.cache/unit-test-results",
});
