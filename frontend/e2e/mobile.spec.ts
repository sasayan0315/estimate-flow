import type { Page } from "@playwright/test";
import { expect, open, overflowing, rows, test } from "./fixtures";

// スマホとタッチ端末での入力のしやすさ。
// Chromium は iOS のような自動ズームをしないので、ズームの原因になる「16px未満の入力欄」がないことを確かめる。

/** いま画面にある入力欄のうち、文字が16px未満のもの。欄が1つもなければ、確認になっていないので失敗にする。 */
async function smallInputs(page: Page) {
  const fields = await page.locator("input, textarea, select").evaluateAll((els) =>
    els.map((el) => ({
      name: el.getAttribute("aria-label") ?? el.id ?? el.className,
      size: parseFloat(getComputedStyle(el).fontSize),
    })),
  );
  expect(fields.length).toBeGreaterThan(0);
  return fields.filter((f) => f.size < 16);
}

/** 入力欄の文字と、画面の横はみ出しをまとめて確かめる。 */
async function checkScreen(page: Page, name: string) {
  expect(await smallInputs(page), `${name}：16px未満の入力欄`).toEqual([]);
  expect(await overflowing(page), `${name}：横はみ出し`).toEqual([]);
  // 開いているダイアログやポップオーバー
  const popups = await page
    .locator('[role="dialog"]')
    .evaluateAll((els) =>
      els
        .filter((el) => el.scrollWidth > el.clientWidth || el.getBoundingClientRect().right > innerWidth)
        .map((el) => `${el.scrollWidth}>${el.clientWidth}`),
    );
  expect(popups, `${name}：ダイアログの横はみ出し`).toEqual([]);
}

/** 数値の入力欄で、桁が欄の外に隠れているもの。 */
const clippedCells = (page: Page) =>
  page
    .locator('input.cell[inputmode="decimal"]')
    .evaluateAll((els) =>
      (els as HTMLInputElement[]).filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.value),
    );

test.describe("スマホ（幅390px・タッチ）", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("入力系のダイアログ：開いた直後は入力欄ではなく、ダイアログ本体にフォーカスがある", async ({ page }) => {
    const check = async (name: string) => {
      const dialog = page.getByRole("dialog", { name });
      await expect(dialog).toBeFocused();
      await page.waitForTimeout(200); // 開く動きのあとに、入力欄へ移らないこと
      await expect(dialog).toBeFocused();
      await checkScreen(page, name);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    };

    await page.goto("/masters");
    await page.getByRole("button", { name: "デモテック株式会社を編集" }).tap();
    await check("取引先の編集");
    await page.getByRole("button", { name: "取引先を登録" }).tap();
    await check("取引先の登録");
    await page.getByRole("tab", { name: "商品マスタ" }).tap();
    await page.getByRole("button", { name: "昇降式デスクを編集" }).tap();
    await check("商品の編集");
    await page.getByRole("button", { name: "商品を登録" }).tap();
    await check("商品の登録");
    await page.getByRole("button", { name: "新規見積", exact: true }).tap();
    await check("新規見積");
    await open(page, "/estimates/EST-2026-0398"); // 例外承認の理由が要る見積
    await page.getByRole("button", { name: "承認申請" }).tap();
    await expect(page.getByLabel(/例外承認の理由/)).toBeVisible();
    await check("承認申請");
  });

  for (const density of ["高密度", "ゆったり"])
    test(`${density}：すべての画面の入力欄が16px以上で、崩れない`, async ({ page }) => {
      await page.goto("/estimates");
      await expect(rows(page).first()).toBeVisible();
      await page.getByRole("button", { name: new RegExp(density) }).tap();
      await page.getByRole("button", { name: "詳細条件" }).tap();
      await checkScreen(page, "見積一覧と詳細条件");

      for (const tab of ["clients", "items"]) {
        await page.goto(`/masters?tab=${tab}`);
        await expect(rows(page).first()).toBeVisible();
        await checkScreen(page, `マスタ管理 ${tab}`);
      }

      await open(page);
      await checkScreen(page, "見積編集");
      expect(await clippedCells(page)).toEqual([]);
      await page.getByRole("combobox", { name: "取引先" }).tap();
      await expect(page.getByPlaceholder("会社名・よみがなで検索")).toBeVisible();
      await checkScreen(page, "取引先の検索");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "明細行を追加" }).first().tap();
      await expect(page.getByPlaceholder(/商品マスタを検索/)).toBeVisible();
      await checkScreen(page, "商品の検索");

      await open(page, "/estimates/EST-2026-0417");
      await expect(page.getByLabel(/^コメント/)).toBeVisible();
      await checkScreen(page, "承認のコメント");
    });

  test("ピンチでの拡大は止めない", async ({ page }) => {
    await page.goto("/masters");
    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).not.toMatch(/maximum-scale|user-scalable/);
  });
});

for (const width of [768, 1024, 1180])
  test.describe(`タブレット（幅${width}px・タッチ）`, () => {
    test.use({ viewport: { width, height: 1000 }, hasTouch: true, isMobile: true });

    test("明細表の入力欄が16pxでも、桁が隠れず横にはみ出さない", async ({ page }) => {
      await open(page);
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
      for (const density of ["高密度", "ゆったり"]) {
        await page.getByRole("button", { name: new RegExp(density) }).tap();
        await checkScreen(page, density);
        expect(await clippedCells(page), density).toEqual([]);
      }
    });
  });

test("マウスで使うPCでは、入力欄の文字は表示密度のまま変わらない", async ({ page }) => {
  await open(page);
  const size = (field: string) =>
    page.locator(`[data-cell="L01:${field}"]`).evaluate((el) => getComputedStyle(el).fontSize);
  expect([await size("quantity"), await size("name"), await size("spec")]).toEqual(["12.5px", "12.5px", "11px"]);
  await page.getByRole("button", { name: /ゆったり/ }).click();
  expect([await size("quantity"), await size("name"), await size("spec")]).toEqual(["14px", "14px", "12px"]);
  await page.goto("/masters");
  await page.getByRole("button", { name: "デモテック株式会社を編集" }).click();
  await expect(page.getByRole("dialog", { name: "取引先の編集" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("取引先名")).toBeFocused();
});
