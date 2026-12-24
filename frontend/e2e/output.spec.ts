import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { cell, expect, MAIN, open, overflowing, rows, test, toast } from "./fixtures";

// 画面の外へ出すもの：見積一覧のCSVと、顧客に渡す見積書（印刷・PDF）。

/** CSV出力を押し、保存されたファイルの中身を返す。 */
async function exportCsv(page: Page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "CSV出力" }).click(),
  ]);
  const bytes = readFileSync(await file.path());
  expect([...bytes.subarray(0, 3)], "UTF-8 の BOM").toEqual([0xef, 0xbb, 0xbf]);
  const text = bytes.subarray(3).toString("utf8");
  expect(text.replaceAll("\r\n", ""), "CRLF 以外の改行").not.toMatch(/[\r\n]/);
  const [header, ...records] = text.trimEnd().split("\r\n");
  return { name: file.suggestedFilename(), header, records };
}

test("CSV出力：全ページ分を、BOMつき・CRLFのファイルで保存する", async ({ page }) => {
  await page.goto("/estimates");
  await expect(rows(page)).toHaveCount(10);
  const csv = await exportCsv(page);
  expect(csv.name).toMatch(/^見積一覧_\d{8}\.csv$/);
  expect(csv.header).toBe(
    "見積番号,案件名,取引先,担当者,ステータス,見積日,有効期限,見積金額（税抜）,消費税,見積金額（税込）,粗利率,明細数,更新日時",
  );
  expect(csv.records).toHaveLength(28);
  await expect(toast(page, "CSVを出力しました")).toContainText(csv.name);

  await page.getByRole("button", { name: /API Log/ }).click();
  const drawer = page.getByRole("region", { name: "Go API 通信ログ" });
  await expect(drawer.getByRole("listitem").first()).toContainText("/api/estimates/export.csv?sort=-updatedAt");
  await expect(drawer.getByRole("listitem").first()).toContainText("200");
  await expect(drawer.locator("pre")).toContainText("見積番号,案件名,取引先");
});

test("CSV出力：検索・ステータス・金額・担当者・並び順を引き継ぐ", async ({ page }) => {
  await page.goto("/estimates?q=什器&assignee=U01&minAmount=1000000&maxAmount=9000000&sort=-subtotal");
  await expect(rows(page).first()).toBeVisible();
  const shown = await rows(page).locator(".c-id").allInnerTexts();
  expect(shown.length).toBeGreaterThan(1);
  expect((await exportCsv(page)).records.map((r) => r.split(",")[0])).toEqual(shown);

  await page.goto("/estimates?status=approved");
  await expect(rows(page)).toHaveCount(5);
  const { records } = await exportCsv(page);
  expect(records).toHaveLength(5);
  for (const r of records) expect(r).toContain(",承認済,");

  await page.getByLabel("見積を検索").fill("存在しない案件");
  await expect(page.getByText("条件に合う見積はありません。")).toBeVisible();
  await expect(page.getByRole("button", { name: "CSV出力" })).toBeDisabled();
});

test("CSV出力：失敗したら理由を示し、もう一度試せる", async ({ page }) => {
  await page.goto("/estimates");
  await expect(rows(page).first()).toBeVisible();
  const url = "**/api/estimates/export.csv*";
  await page.route(url, (route) => route.abort());
  await page.getByRole("button", { name: "CSV出力" }).click();
  const notice = page.getByRole("alert", { name: "処理できませんでした" });
  await expect(notice).toContainText("APIに接続できません");
  // 中継先の案内ページなど、CSVではない応答をファイルとして保存しない
  await page.unroute(url);
  await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: "<p>メンテナンス中</p>" }));
  await notice.getByRole("button", { name: "もう一度試す" }).click();
  await expect(notice).toContainText("APIに接続できません");
  await expect(page.getByRole("button", { name: "CSV出力" })).toBeEnabled();
  await page.unroute(url);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    notice.getByRole("button", { name: "もう一度試す" }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  await expect(notice).toBeHidden();
});

test("見積書：顧客に渡す項目がそろい、社内の情報は載らない", async ({ page, request }) => {
  await open(page);
  const e = await (await request.get(`/api${MAIN}`)).json();
  await page.evaluate(() => {
    window.print = () => document.documentElement.setAttribute("data-printed", document.title);
  });
  const title = await page.title();
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  const sheet = page.getByRole("article", { name: "見積書" });
  const [y, m, d] = e.issueDate.split("-").map(Number);
  for (const text of [
    "御見積書",
    e.id,
    e.title,
    `${y}年${m}月${d}日`,
    "有効期限",
    "デモ見積株式会社",
    `担当：${e.assigneeName}`,
    "小計（税抜）",
    "消費税（10%）",
    "合計（税込）",
    "お支払条件",
    "備考",
  ])
    await expect(sheet).toContainText(text);
  await expect(sheet.locator(".sheet-customer")).toHaveText(`${e.customerName}御中`);
  await expect(sheet.getByRole("img", { name: "デモ見積株式会社の角印" })).toBeVisible();
  const yen = (n: number) => n.toLocaleString("ja-JP");
  await expect(sheet.getByTestId("sheet-total")).toHaveText(`¥${yen(e.totals.total)}`);
  await expect(sheet.locator(".sheet-sums .num")).toHaveText([
    yen(e.totals.subtotal),
    yen(e.totals.tax),
    yen(e.totals.total),
  ]);
  await expect(sheet.locator("[data-sheet-line]")).toHaveCount(e.lines.length);
  await expect(sheet).not.toContainText(/原価|粗利|過去/);

  // PDFのファイル名になる題名は、開いている間だけ変わる
  await page.getByRole("button", { name: "PDF保存 / 印刷" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", `御見積書_${e.id}_${e.customerName}`);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveTitle(title);
});

/** 印刷したPDFの枚数。 */
const pageCount = async (page: Page) =>
  (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g)!
    .length;

test("印刷：見積書だけがA4に出て、AIが作った12行でも1枚、100行なら複数枚に収まる", async ({ page, request }) => {
  await open(page);
  await page.getByRole("button", { name: "サンプルPDF資料を読み込んで見積作成" }).click();
  await expect(page.locator("tr.ln")).toHaveCount(12);
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  await page.emulateMedia({ media: "print" });
  expect(await page.locator(".sheet").boundingBox()).toMatchObject({ x: 0, y: 0 });
  await expect(page.locator("header")).toBeHidden();
  await expect(page.getByRole("button", { name: "PDF保存 / 印刷" })).toBeHidden();
  await expect(page.getByRole("button", { name: "閉じる" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "PDFプレビュー" })).toBeHidden();
  expect(await pageCount(page)).toBe(1);

  const e = await (await request.get(`/api${MAIN}`)).json();
  const line = { ...e.lines[0], catalogKey: "" };
  for (const key of ["pastPrices", "amount", "costAmount", "margin", "belowCost", "overPastMax"]) delete line[key];
  const { version, title, customerId, assigneeId, status, issueDate, validUntil } = e;
  const lines = Array.from({ length: 100 }, (_, i) => ({ ...line, id: `n${i}`, category: i % 3 }));
  const saved = await request.put(`/api${MAIN}`, {
    data: { version, title, customerId, assigneeId, status, issueDate, validUntil, lines },
  });
  expect(saved.status()).toBe(200);
  await page.emulateMedia({ media: null });
  page.on("dialog", (d) => d.accept()); // 未保存のまま離れる確認
  await open(page);
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  await expect(page.locator("[data-sheet-line]")).toHaveCount(100);
  const pages = await pageCount(page);
  expect(pages).toBeGreaterThan(2);
  expect(pages).toBeLessThan(7);
});

test("見積書のプレビュー：長い名前と大きな金額でも、スマホとPCで横にはみ出さない", async ({ page }) => {
  await open(page);
  await cell(page, "L01", "name").fill("長い品名".repeat(20));
  await cell(page, "L01", "quantity").fill("9999");
  await cell(page, "L01", "unitPrice").fill("99999999");
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  const dialog = page.getByRole("dialog", { name: "PDFプレビュー" });
  for (const width of [390, 700, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const over = await dialog.evaluate((el) =>
      [el, ...el.querySelectorAll<HTMLElement>(".sheet-scroll, .sheet")]
        .filter((n) => n.scrollWidth > n.clientWidth + 1)
        .map((n) => `${n.className} ${n.scrollWidth}>${n.clientWidth}`),
    );
    expect(over, `幅${width}px`).toEqual([]);
    expect(await overflowing(page), `幅${width}px`).toEqual([]);
  }
});
