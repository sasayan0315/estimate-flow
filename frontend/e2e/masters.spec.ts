import type { Page } from "@playwright/test";
import { cell, expect, MAIN, open, rows, test, toast } from "./fixtures";

const failure = (page: Page) => page.getByRole("alert", { name: "処理できませんでした" });
const nav = (page: Page) => page.getByRole("navigation", { name: "メイン" });
const customerCombo = (page: Page) => page.getByRole("combobox", { name: "取引先" });

async function openMasters(page: Page, path = "/masters") {
  await page.goto(path);
  await expect(rows(page).first()).toBeVisible();
}
/** 編集画面の Combobox を開いて検索する。 */
async function searchCustomer(page: Page, text: string) {
  await customerCombo(page).click();
  await page.getByPlaceholder("会社名・よみがなで検索").fill(text);
}

test("取引先の登録：見積編集のComboboxで、再読み込みなしにすぐ選べて保存できる", async ({ page }) => {
  // 先に編集画面を開き、選択肢をキャッシュさせておく。
  await open(page);
  await searchCustomer(page, "みほん");
  await expect(page.getByText("該当する候補がありません")).toBeVisible();
  await page.keyboard.press("Escape");

  await nav(page).getByRole("link", { name: "マスタ管理" }).click();
  await expect(page.getByTestId("master-count")).toHaveText("全8件（上限50件）");
  await page.getByRole("button", { name: "取引先を登録" }).click();
  const dialog = page.getByRole("dialog", { name: "取引先の登録" });
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("取引先名を入力してください");
  await dialog.getByLabel("取引先名").fill("株式会社ミホン");
  await dialog.getByLabel("よみがな").fill("ミホン");
  await expect(dialog.getByRole("alert")).toHaveText("よみがなはひらがなで入力してください");
  await dialog.getByLabel("よみがな").fill("みほん");
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(toast(page, "「株式会社ミホン」を登録しました")).toBeVisible();
  await expect(rows(page)).toHaveCount(9);
  await expect(rows(page).first()).toContainText("C009");

  await nav(page).getByRole("link", { name: "見積一覧" }).click();
  await page.getByRole("link", { name: /オフィス移転 5F/ }).click();
  await searchCustomer(page, "みほん");
  await page.getByRole("option", { name: "株式会社ミホン" }).click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(toast(page, "保存しました")).toBeVisible();
  await expect(customerCombo(page)).toHaveText("株式会社ミホン");
});

test("取引先の改名：編集中の見積には反映し、申請済みの見積の宛名は変えない", async ({ page }) => {
  await openMasters(page);
  await page.getByRole("button", { name: "株式会社アオバ商事を編集" }).click();
  const dialog = page.getByRole("dialog", { name: "取引先の編集" });
  await expect(dialog.getByRole("button", { name: "保存する" })).toBeDisabled();
  await dialog.getByLabel("取引先名").fill("アオバホールディングス株式会社");
  await dialog.getByRole("button", { name: "保存する" }).click();
  await expect(toast(page, "保存しました")).toBeVisible();

  await open(page, "/estimates/EST-2026-0399"); // AI下書き
  await expect(customerCombo(page)).toHaveText("アオバホールディングス株式会社");
  await open(page, "/estimates/EST-2026-0417"); // 承認待ち
  await expect(customerCombo(page)).toHaveText("株式会社アオバ商事");
});

test("商品の登録と編集：見積の行の追加に反映し、追加済みの行は変えない", async ({ page }) => {
  await openMasters(page, "/masters?tab=items");
  await expect(rows(page)).toHaveCount(49);
  await page.getByRole("button", { name: "商品を登録" }).click();
  let dialog = page.getByRole("dialog", { name: "商品の登録" });
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(3); // 商品名・原価・売価
  await dialog.getByLabel("商品名").fill("集音パネル");
  await dialog.getByLabel("詳細").fill("W900 グレー");
  await dialog.getByLabel("原価単価").fill("７,０００");
  await dialog.getByLabel("売価単価").fill("10000");
  await dialog.getByRole("combobox", { name: "単位" }).click();
  await page.getByRole("option", { name: "枚", exact: true }).click();
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(toast(page, "「集音パネル」を登録しました")).toBeVisible();

  const pick = async () => {
    await page.getByRole("button", { name: "明細行を追加" }).first().click();
    await page.getByPlaceholder(/商品マスタを検索/).fill("集音");
    await page.getByRole("option", { name: /集音パネル/ }).click();
  };
  const lineOf = (n: number) =>
    page
      .locator("tr.ln")
      .filter({ has: page.locator('input[value="集音パネル"]') })
      .nth(n);
  await nav(page).getByRole("link", { name: "見積一覧" }).click();
  await page.getByRole("link", { name: /オフィス移転 5F/ }).click();
  await pick();
  await expect(lineOf(0).locator('[data-cell$=":unitPrice"]')).toHaveValue("10,000");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(toast(page, "保存しました")).toBeVisible();

  await nav(page).getByRole("link", { name: "マスタ管理" }).click();
  await page.getByRole("tab", { name: "商品マスタ" }).click();
  await rows(page).filter({ hasText: "集音パネル" }).click(); // 行のどこを押しても編集できる
  dialog = page.getByRole("dialog", { name: "商品の編集" });
  await dialog.getByLabel("売価単価").fill("12000");
  await dialog.getByRole("button", { name: "保存する" }).click();
  await expect(dialog).toBeHidden();

  await nav(page).getByRole("link", { name: "見積一覧" }).click();
  await page.getByRole("link", { name: /オフィス移転 5F/ }).click();
  await pick();
  await expect(lineOf(0).locator('[data-cell$=":unitPrice"]')).toHaveValue("10,000");
  await expect(lineOf(1).locator('[data-cell$=":unitPrice"]')).toHaveValue("12,000");
});

test("楽観ロック：ほかの人が先に変えていたら409で止め、入力を残し、選んでから読み込み直す", async ({
  page,
  request,
}) => {
  await openMasters(page);
  await page.getByRole("button", { name: "デモテック株式会社を編集" }).click();
  const dialog = page.getByRole("dialog", { name: "取引先の編集" });
  await dialog.getByLabel("取引先名").fill("わたしの変更");
  const other = await request.put("/api/masters/clients/C003", {
    data: { version: 1, name: "ほかの人の変更", kana: "ほかのひと" },
  });
  expect(other.ok()).toBeTruthy();

  const response = page.waitForResponse((r) => r.request().method() === "PUT");
  await dialog.getByRole("button", { name: "保存する" }).click();
  expect((await response).status()).toBe(409);
  await expect(failure(page)).toContainText("ほかの操作でこの取引先が更新されています");
  await expect(dialog.getByLabel("取引先名")).toHaveValue("わたしの変更");

  await dialog.getByRole("button", { name: "編集を破棄して最新を読み込む" }).click();
  await expect(dialog.getByLabel("取引先名")).toHaveValue("ほかの人の変更");
  await dialog.getByLabel("取引先名").fill("相談後の変更");
  await dialog.getByRole("button", { name: "保存する" }).click();
  await expect(toast(page, "「相談後の変更」を保存しました")).toBeVisible();
  await expect(rows(page).first()).toContainText("相談後の変更");
});

test("保存の通信断：入力を残したまま、ダイアログから再試行できる", async ({ page }) => {
  await openMasters(page);
  await page.getByRole("button", { name: "取引先を登録" }).click();
  const dialog = page.getByRole("dialog", { name: "取引先の登録" });
  await dialog.getByLabel("取引先名").fill("株式会社ミホン");
  await page.route("**/api/masters/clients", (route) => route.abort());
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(failure(page)).toContainText("APIに接続できません");
  await page.unroute("**/api/masters/clients");
  await dialog.getByRole("button", { name: "もう一度試す" }).click();
  await expect(toast(page, "「株式会社ミホン」を登録しました")).toBeVisible();
});

test("削除：使用中は理由を示して止め、未使用なら確認してから消す", async ({ page, request }) => {
  const created = await (await request.post("/api/masters/clients", { data: { name: "消す会社", kana: "" } })).json();
  await openMasters(page);
  const alert = page.getByRole("alertdialog");
  await page.getByRole("button", { name: "デモテック株式会社を削除" }).click();
  await expect(alert).toContainText("この取引先は削除できません");
  await expect(alert).toContainText("見積4件で使われています");
  await expect(alert.getByRole("button", { name: "削除する" })).toHaveCount(0);
  await alert.getByRole("button", { name: "閉じる" }).click();

  // 確認を開いている間に、ほかの人が使い始めた。
  await page.getByRole("button", { name: "消す会社を削除" }).click();
  const estimate = await request.post("/api/estimates", {
    data: {
      title: "使い始めた見積",
      customerId: created.id,
      assigneeId: "U01",
      kind: "office",
      issueDate: "2026-04-01",
      validUntil: "2026-04-30",
    },
  });
  await alert.getByRole("button", { name: "削除する" }).click();
  await expect(failure(page)).toContainText("この取引先は見積1件");
  await alert.getByRole("button", { name: "キャンセル" }).click();

  const { id, version } = await estimate.json();
  const saved = await request.put(`/api/estimates/${id}`, {
    data: {
      version,
      title: "別の取引先へ変更",
      customerId: "C001",
      assigneeId: "U01",
      status: "draft",
      issueDate: "2026-04-01",
      validUntil: "2026-04-30",
      lines: [],
    },
  });
  expect(saved.ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("button", { name: "消す会社を削除" }).click();
  await alert.getByRole("button", { name: "削除する" }).click();
  await expect(toast(page, "「消す会社」を削除しました")).toBeVisible();
  await expect(rows(page)).toHaveCount(8);
});

test("編集中に取引先が削除された：保存を止め、選択肢を取り直す", async ({ page, request }) => {
  await request.post("/api/masters/clients", { data: { name: "消える会社", kana: "きえる" } });
  await open(page);
  await searchCustomer(page, "きえる");
  await page.getByRole("option", { name: "消える会社" }).click();
  await request.delete("/api/masters/clients/C009?version=1");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "取引先を選択してください" })).toBeVisible();
  await expect(customerCombo(page)).toHaveText("取引先を選択");
  await searchCustomer(page, "きえる");
  await expect(page.getByText("該当する候補がありません")).toBeVisible();
});

test("別のタブでの変更：画面に戻ると選択肢を取り直し、編集中の内容は残す", async ({ page, request }) => {
  await open(page);
  await cell(page, "L01", "quantity").fill("9");
  await request.post("/api/masters/clients", { data: { name: "別タブの会社", kana: "べつたぶ" } });
  const refreshed = page.waitForResponse("**/api/masters");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refreshed;
  await searchCustomer(page, "べつたぶ");
  await expect(page.getByRole("option", { name: "別タブの会社" })).toBeVisible();
  await expect(cell(page, "L01", "quantity")).toHaveValue("9");
});

test("検索とタブ：条件をURLに残し、再読み込みで同じ結果になる", async ({ page }) => {
  await openMasters(page);
  await page.getByLabel("取引先を検索").fill("あおば");
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("tab", { name: "商品マスタ" }).click();
  await expect(rows(page)).toHaveCount(49); // 検索条件は引き継がない
  await page.getByRole("combobox", { name: "案件種別で絞り込み" }).click();
  await page.getByRole("option", { name: "店舗備品" }).click();
  await page.getByLabel("商品を検索").fill("棚");
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByTestId("master-count")).toHaveText("3件 / 全49件（上限100件）");
  await expect(page).toHaveURL(/tab=items&q=.+&kind=shop$/);
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel("商品を検索").fill("該当しない言葉");
  await page.getByRole("button", { name: "検索条件をクリア" }).click();
  await expect(rows(page)).toHaveCount(49);
});

test("デモ初期化：マスタも元に戻り、一覧と選択肢の両方に反映する", async ({ page, request }) => {
  await request.post("/api/masters/clients", { data: { name: "消える会社", kana: "きえる" } });
  await openMasters(page);
  await expect(rows(page)).toHaveCount(9);
  await page.getByRole("button", { name: "デモ初期化" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "初期化する" }).click();
  await expect(rows(page)).toHaveCount(8);
  await page.getByRole("button", { name: "新規見積", exact: true }).click();
  await searchCustomer(page, "きえる");
  await expect(page.getByText("該当する候補がありません")).toBeVisible();
});

test("登録件数の上限：画面に理由を出し、入力を残す", async ({ page, request }) => {
  for (let i = 9; i <= 50; i++)
    expect((await request.post("/api/masters/clients", { data: { name: `会社${i}`, kana: "" } })).status()).toBe(201);
  await openMasters(page);
  await page.getByRole("button", { name: "取引先を登録" }).click();
  const dialog = page.getByRole("dialog", { name: "取引先の登録" });
  await dialog.getByLabel("取引先名").fill("51件目");
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(failure(page)).toContainText("取引先は50件までです");
  await expect(dialog.getByLabel("取引先名")).toHaveValue("51件目");
});

test("キーボードだけで、タブの切り替えから編集まで行える", async ({ page }) => {
  await openMasters(page);
  await page.getByRole("tab", { name: "取引先マスタ" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "商品マスタ" })).toBeFocused();
  await expect(rows(page)).toHaveCount(49);
  const edit = page.getByRole("button", { name: "昇降式デスクを編集" });
  await edit.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "商品の編集" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("商品名")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
});

test("使っていないデータは変えない：マスタを操作しても代表案件の版は進まない", async ({ page, request }) => {
  await openMasters(page, "/masters?tab=items");
  await page.getByRole("button", { name: "昇降式デスクを編集" }).click();
  const dialog = page.getByRole("dialog", { name: "商品の編集" });
  await dialog.getByLabel("売価単価").fill("99000");
  await dialog.getByRole("button", { name: "保存する" }).click();
  await expect(dialog).toBeHidden();
  const e = await (await request.get(`/api${MAIN}`)).json();
  expect(e.version).toBe(1);
  expect(e.lines[0].unitPrice).toBe(62000);
});
