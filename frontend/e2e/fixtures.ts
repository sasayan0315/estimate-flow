import { expect, test as base, type Page } from "@playwright/test";

/** JSエラーとコンソールエラーを集め、1件でもあれば失敗にする。通信の失敗を示すログは、異常系の確認で意図的に出すため除く。 */
export const test = base.extend<{ jsErrors: string[]; reset: void }>({
  jsErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
      });
      await use(errors);
      expect(errors, "JSエラー").toEqual([]);
    },
    { auto: true },
  ],
  // サーバーのデータはテスト間で共有しているため、毎回初期化してから始める。
  reset: [
    async ({ request }, use) => {
      expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
      await use();
    },
    { auto: true },
  ],
});

export const MAIN = "/estimates/EST-2026-0418";

export const cell = (page: Page, line: string, field: string) => page.locator(`[data-cell="${line}:${field}"]`);
export const row = (page: Page, line: string) => page.locator(`[data-row="${line}"]`);
export const toast = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text });
/** 一覧の行。読み込みが終わってから数える。 */
export const rows = (page: Page) => page.locator(".list-table tbody tr");
export async function open(page: Page, path = MAIN) {
  await page.goto(path);
  await expect(page.locator("tr.ln").first()).toBeVisible();
}

/** 横にはみ出している要素。どの幅・密度でも空になるはず。 */
export const overflowing = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const root = document.getElementById("scroll-root")!;
    if (document.documentElement.scrollWidth > innerWidth) out.push("html");
    if (root.scrollWidth > root.clientWidth) out.push("scroll-root");
    for (const sel of ["header", "main > div", ".page", ".panel", '[data-testid="lines"]']) {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        if (el.getBoundingClientRect().right > innerWidth + 0.5 || el.scrollWidth > el.clientWidth + 1)
          out.push(`${sel} ${el.scrollWidth}>${el.clientWidth}`);
      });
    }
    return out;
  });

export { expect };
