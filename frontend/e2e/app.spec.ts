import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

/** JSエラーとコンソールエラーを集め、1件でもあれば失敗にする。通信の失敗を示すログは、異常系の確認で意図的に出すため除く。 */
const test = base.extend<{ jsErrors: string[] }>({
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
});

const MAIN = "/estimates/EST-2026-0418";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
});

const cell = (page: Page, line: string, field: string) => page.locator(`[data-cell="${line}:${field}"]`);
const row = (page: Page, line: string) => page.locator(`[data-row="${line}"]`);
const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
/** 一覧の行。読み込みが終わってから数える。 */
const rows = (page: Page) => page.locator(".list-table tbody tr");
const routeStep = (page: Page, title: string) =>
  page.getByRole("list", { name: "承認ルート" }).getByRole("listitem").filter({ hasText: title });
async function open(page: Page, path = MAIN) {
  await page.goto(path);
  await expect(page.locator("tr.ln").first()).toBeVisible();
}

test("ダッシュボード：サマリー・パイプラインから一覧へ・要対応から詳細へ", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  const summary = page.getByRole("region", { name: "サマリー" });
  await expect(summary).toContainText("今月の見積総額");
  await expect(summary).toContainText("うち事業部長 2件");

  const pipeline = page.getByRole("region", { name: "ステータス別の件数と金額" });
  await expect(pipeline.getByRole("listitem")).toHaveCount(5);
  await expect(pipeline.getByRole("link", { name: /承認待ち/ })).toContainText("6件");

  const waiting = page.getByRole("region", { name: "承認待ち" });
  await expect(waiting.getByRole("listitem")).toHaveCount(6);
  await expect(waiting.getByRole("listitem").filter({ hasText: "EST-2026-0414" })).toContainText("事業部長 高橋 誠");
  await expect(waiting.getByRole("listitem").filter({ hasText: "EST-2026-0417" })).toContainText("営業課長 佐藤 健一");
  await expect(page.getByRole("region", { name: "要確認・期限間近" }).getByRole("listitem").first()).toBeVisible();

  await pipeline.getByRole("link", { name: /承認済/ }).click();
  await expect(page).toHaveURL(/\/estimates\?status=approved$/);
  await expect(page.getByRole("button", { name: /^承認済/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(5);

  await page.goBack();
  await waiting.getByRole("link", { name: /EST-2026-0414/ }).click();
  await expect(page).toHaveURL(/EST-2026-0414$/);
  await expect(page.getByRole("complementary", { name: "承認・提出ルート" })).toBeVisible();
});

test("一覧：検索・絞り込み・並べ替え・行から編集へ", async ({ page }) => {
  await page.goto("/estimates");
  await expect(rows(page)).toHaveCount(10);
  await page.getByLabel("見積を検索").fill("EST-2026-0402");
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^作成中/ }).click();
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole("button", { name: "検索条件をクリア" }).click();
  await expect(rows(page)).toHaveCount(10);
  const amount = page.getByRole("columnheader", { name: /見積金額/ });
  await amount.getByRole("button").click();
  await expect(amount).toHaveAttribute("aria-sort", "descending");
  await expect(rows(page).first()).toContainText("EST-2026-0402");
  await rows(page).first().locator("td").nth(4).click();
  await expect(page).toHaveURL(/EST-2026-0402$/);
  await expect(cell(page, "L01", "quantity")).toBeDisabled();
});

test("詳細検索：金額・担当者・並び替えを重ね、件数バッジを出し、まとめて解除する", async ({ page, request }) => {
  await page.goto("/estimates");
  const range = page.getByTestId("range");
  await expect(range).toHaveText("1〜10件 / 全28件");
  const toggle = page.getByRole("button", { name: /詳細条件/ });
  await expect(page.getByRole("group", { name: "詳細条件" })).toHaveCount(0); // 普段は閉じている
  await toggle.click();
  const panel = page.getByRole("group", { name: "詳細条件" });

  const total = async (query: string) => (await (await request.get(`/api/estimates?${query}`)).json()).total;
  await panel.getByRole("button", { name: "100〜300万円" }).click();
  const byAmount = await total("minAmount=1000000&maxAmount=3000000");
  expect(byAmount).toBeGreaterThan(0);
  expect(byAmount).toBeLessThan(28);
  await expect(range).toContainText(`全${byAmount}件`);
  await expect(toggle).toContainText("1");
  await expect(panel.getByLabel("金額の最小（万円）")).toHaveValue("100");

  await panel.getByRole("combobox", { name: "担当者で絞り込み" }).click();
  await page.getByRole("option").nth(1).click();
  await expect(toggle).toContainText("2");
  await expect(page).toHaveURL(/assignee=U01/);
  const both = await total("minAmount=1000000&maxAmount=3000000&assignee=U01");
  await expect(rows(page)).toHaveCount(both);

  await panel.getByRole("combobox", { name: "並び替え" }).click();
  await page.getByRole("option", { name: "粗利率が低い順" }).click();
  await expect(page.getByRole("columnheader", { name: /粗利率/ })).toHaveAttribute("aria-sort", "ascending");
  await page.reload(); // 条件はURLに残る
  await expect(rows(page)).toHaveCount(both);

  await toggle.click();
  await panel.getByRole("button", { name: "条件クリア" }).click();
  await expect(range).toHaveText("1〜10件 / 全28件");
  await expect(page).toHaveURL(/\/estimates$/);

  // 手入力。大小を逆に入れても範囲として受け付ける。
  await panel.getByLabel("金額の最小（万円）").fill("３００");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/minAmount=3000000/);
  await panel.getByLabel("金額の最大（万円）").fill("100");
  await page.keyboard.press("Enter");
  await expect(range).toContainText(`全${byAmount}件`);
  await expect(panel.getByLabel("金額の最小（万円）")).toHaveValue("100");
});

test("ページング：ページ送り・件数の切替・詳細から戻っても同じ位置・API Log", async ({ page }) => {
  await page.goto("/estimates");
  const range = page.getByTestId("range");
  const pager = page.getByRole("navigation", { name: "ページ送り" });
  await expect(range).toHaveText("1〜10件 / 全28件");
  await expect(pager.getByRole("button", { name: "前へ" })).toBeDisabled();
  const first = await rows(page).first().innerText();
  await pager.getByRole("button", { name: "次へ" }).click();
  await expect(range).toHaveText("11〜20件 / 全28件");
  expect(await rows(page).first().innerText()).not.toBe(first);
  await pager.getByRole("button", { name: "3ページ目" }).click();
  await expect(range).toHaveText("21〜28件 / 全28件");
  await expect(rows(page)).toHaveCount(8);
  await expect(pager.getByRole("button", { name: "次へ" })).toBeDisabled();

  await rows(page).first().getByRole("link").click();
  await expect(page.locator("tr.ln").first()).toBeVisible();
  await page.goBack();
  await expect(range).toHaveText("21〜28件 / 全28件");

  await page.getByRole("combobox", { name: "1ページの件数" }).click();
  await page.getByRole("option", { name: "50件" }).click();
  await expect(rows(page)).toHaveCount(28);
  await expect(range).toHaveText("1〜28件 / 全28件");
  await page.getByRole("button", { name: /API Log/ }).click();
  await expect(page.getByRole("region", { name: "Go API 通信ログ" }).getByRole("listitem").first()).toContainText(
    "page=1&perPage=50",
  );
});

test("入力検証：赤枠・一覧・該当セルへの移動・原価割れ", async ({ page }) => {
  await open(page);
  const qty = cell(page, "L10", "quantity");
  await qty.fill("0");
  await expect(qty).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("tooltip")).toContainText("数量は0より大きい値");
  await expect(qty).toBeFocused();
  await cell(page, "L02", "unitPrice").fill("-5");
  await cell(page, "L03", "name").fill("");
  await cell(page, "L01", "unitPrice").fill("４０，０００"); // 全角
  await expect(row(page, "L01")).toContainText("原価割れ");

  await page.getByRole("button", { name: "保存", exact: true }).click();
  const banner = page.getByRole("alert").filter({ hasText: "入力エラーが3件あります" });
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: /10行目/ }).click();
  await expect(qty).toBeFocused();
  await expect(qty).toBeInViewport();

  await qty.fill("1");
  await cell(page, "L02", "unitPrice").fill("29800");
  await cell(page, "L03", "name").fill("会議テーブル");
  await expect(banner).toBeHidden();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(toast(page, "保存しました")).toBeVisible();
  await page.reload();
  await expect(cell(page, "L01", "unitPrice")).toHaveValue("40,000");
  await expect(cell(page, "L03", "name")).toHaveValue("会議テーブル");
});

test("キー操作：Enterと矢印で上下のセルへ移る", async ({ page }) => {
  await open(page);
  await cell(page, "L01", "unitPrice").click();
  await page.keyboard.press("Enter");
  await expect(cell(page, "L02", "unitPrice")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(cell(page, "L01", "unitPrice")).toBeFocused();
});

test("AI：PDF読み込み・粗利調整・元に戻す・自由入力", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "サンプルPDF資料を読み込んで見積作成" }).click();
  await expect(page.locator("tr.ln")).toHaveCount(12);
  await expect(page.locator("tr.ln[data-flash]")).toHaveCount(2);
  await expect(page.getByTestId("dirty-badge")).toBeVisible();
  await toast(page, "AIが2行を追加").getByRole("button", { name: "元に戻す" }).click();
  await expect(page.locator("tr.ln")).toHaveCount(10);
  await expect(page.getByTestId("dirty-badge")).toBeHidden();

  await page.getByRole("button", { name: "粗利率30%へ自動調整" }).click();
  await expect(page.getByTestId("kpi-margin")).toHaveText(/^30\.\d%$/);
  await expect(page.locator("tr.ln").filter({ hasText: "過去最高超" }).first()).toBeVisible();
  await page.getByTestId("chat-log").getByRole("button", { name: "この変更を元に戻す" }).last().click();
  await expect(page.getByTestId("kpi-margin")).toHaveText("26.9%");

  await page.getByLabel("AIへの指示").fill("粗利率を３５％にして");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("kpi-margin")).toHaveText(/^35\.\d%$/);
});

test("AIの処理中に手で直した単価は上書きしない", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "粗利率30%へ自動調整" }).click();
  await cell(page, "L09", "unitPrice").fill("300000");
  await expect(toast(page, /AIが\d+行の売価を変更/)).toBeVisible();
  await page.getByLabel("案件名").focus();
  await expect(cell(page, "L09", "unitPrice")).toHaveValue("300,000");
});

test("根拠バッジ：PDF資料の読取位置を開き、要確認を確認済みにする", async ({ page }) => {
  await open(page);
  await row(page, "L05")
    .getByRole("button", { name: /要確認/ })
    .click();
  const ev = page.getByTestId("evidence");
  await expect(ev).toContainText("幅が一致しません");
  await expect(ev).toContainText("サンプル資料_オフィス什器.pdf");
  await expect(ev).toBeFocused();
  await expect(ev).toHaveAttribute("data-spot", "");
  await expect(page.getByRole("tab", { name: /根拠・過去案件/ })).toHaveAttribute("aria-selected", "true");
  await ev.getByRole("button", { name: "確認済みにする" }).click();
  await expect(row(page, "L05")).toContainText("手入力");
});

test("行の削除と復元、商品マスタからの追加、単位の変更", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "2行目を削除" }).click();
  await expect(page.locator("tr.ln")).toHaveCount(9);
  await toast(page, "オフィスチェア").getByRole("button", { name: "元に戻す" }).click();
  await expect(cell(page, "L02", "name")).toHaveValue("オフィスチェア");
  await expect(page.locator("tr.ln").nth(1)).toHaveAttribute("data-row", "L02");

  await page.getByRole("button", { name: "行を追加", exact: true }).first().click();
  await page.getByPlaceholder(/商品マスタを検索/).fill("ハンガー");
  await page.keyboard.press("Enter");
  const added = page.locator("tr.ln").nth(4);
  await expect(added.locator('[data-cell$=":name"]')).toHaveValue("ハンガーラック");
  await expect(added.locator('[data-cell$=":quantity"]')).toBeFocused();
  await added.locator('[data-cell$=":unit"]').click();
  await page.getByRole("option", { name: "組", exact: true }).click();
  await expect(added.locator('[data-cell$=":unit"]')).toContainText("組");

  await page.getByRole("button", { name: "行を追加", exact: true }).nth(1).click();
  await page.getByPlaceholder(/商品マスタを検索/).fill("特製プレート");
  await page.getByRole("option", { name: /「特製プレート」を手入力で追加/ }).click();
  await expect(page.locator('tr.ln [aria-invalid="true"]')).toHaveCount(2); // 原価・売価が未入力
});

test("取引先の検索選択と日付のクイック選択", async ({ page }) => {
  await open(page);
  await page.getByRole("combobox", { name: "取引先" }).click();
  await page.getByPlaceholder("会社名・よみがなで検索").fill("かくう");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "取引先" })).toContainText("株式会社カクウ製作所");
  await page.getByRole("button", { name: "見積日" }).click();
  await page.getByRole("button", { name: /^今日/ }).click();
  await page.getByRole("button", { name: "有効期限" }).click();
  await expect(page.getByRole("grid")).toBeVisible();
  await page.getByRole("button", { name: /^翌月末/ }).click();
  const [issue, valid] = await Promise.all(
    ["見積日", "有効期限"].map((n) => page.getByRole("button", { name: n }).innerText()),
  );
  const d = new Date(issue);
  const end = new Date(d.getFullYear(), d.getMonth() + 2, 0);
  expect(new Date(valid).getTime()).toBe(end.getTime());
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(toast(page, "保存しました")).toBeVisible();
});

test("未保存の確認：リンク・戻る・保存して移動・破棄", async ({ page }) => {
  await page.goto("/estimates");
  await page.getByRole("link", { name: /会議室リニューアル/ }).click();
  await cell(page, "L01", "quantity").fill("20");
  await expect(page.getByTestId("dirty-badge")).toBeVisible();
  const dialog = page.getByRole("alertdialog");

  await page.getByRole("navigation", { name: "メイン" }).getByRole("link", { name: "見積一覧" }).click();
  await expect(dialog).toContainText("未保存の変更があります");
  await dialog.getByRole("button", { name: "編集に戻る" }).click();
  await expect(page).toHaveURL(/0411$/);

  await page.evaluate(() => history.back());
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "保存して移動" }).click();
  await expect(page).toHaveURL(/\/estimates$/);
  await page.getByRole("link", { name: /会議室リニューアル/ }).click();
  await expect(cell(page, "L01", "quantity")).toHaveValue("20");

  await cell(page, "L01", "quantity").fill("99");
  await page.getByRole("navigation", { name: "メイン" }).getByRole("link", { name: "見積一覧" }).click();
  await dialog.getByRole("button", { name: "破棄して移動" }).click();
  await page.getByRole("link", { name: /会議室リニューアル/ }).click();
  await expect(cell(page, "L01", "quantity")).toHaveValue("20");
});

test("例外ルート：理由が必須・3段階で承認・顧客へ提出", async ({ page }) => {
  await open(page, "/estimates/EST-2026-0398");
  await expect(page.getByRole("complementary", { name: "AI見積アシスタント" })).toBeVisible();
  await page.getByRole("button", { name: "承認申請" }).click();
  const dialog = page.getByRole("dialog", { name: "承認申請" });
  await expect(dialog).toContainText("23.7%");
  const preview = dialog.getByRole("region", { name: "この見積の承認ルート" });
  await expect(preview).toContainText("事業部長の承認が追加されます");
  await expect(preview.getByRole("listitem")).toHaveCount(3);
  await expect(preview.getByRole("listitem").last()).toContainText("事業部長：高橋 誠");
  await dialog.getByRole("button", { name: "例外承認で申請する" }).click();
  await expect(dialog.getByRole("alert")).toContainText("例外承認の理由を入力してください");
  await dialog.getByLabel(/例外承認の理由/).fill("継続取引の初回案件のため");
  await dialog.getByRole("button", { name: "例外承認で申請する" }).click();
  await expect(toast(page, "承認申請しました")).toBeVisible();

  // 右ペインがAIから承認ルートへ切り替わり、明細は編集できない
  await expect(cell(page, "L01", "quantity")).toBeDisabled();
  await expect(page.getByRole("complementary", { name: "AI見積アシスタント" })).toHaveCount(0);
  await expect(routeStep(page, "申請").first()).toContainText("継続取引の初回案件のため");
  await expect(routeStep(page, "一次承認")).toHaveAttribute("aria-current", "step");

  const approve = page.getByRole("button", { name: "承認者として承認する" });
  await page.getByLabel(/^コメント/).fill("課長確認済み");
  await approve.click();
  await expect(routeStep(page, "例外承認")).toHaveAttribute("aria-current", "step");
  await expect(routeStep(page, "一次承認")).toHaveAttribute("data-state", "done");
  await expect(routeStep(page, "一次承認")).toContainText("課長確認済み");
  await expect(page.getByText("事業部長 高橋 誠として操作")).toBeVisible();
  await approve.click();
  await expect(approve).toHaveCount(0);
  await page.getByRole("button", { name: "顧客へ提出済みにする" }).click();
  await expect(routeStep(page, "顧客へ提出")).toHaveAttribute("data-state", "done");
  await page.reload();
  await expect(page.getByText("顧客提出済").first()).toBeVisible();
  await expect(cell(page, "L01", "quantity")).toBeDisabled();
});

test("通常ルート：2段階で承認まで進む", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "承認申請" }).click();
  const dialog = page.getByRole("dialog", { name: "承認申請" });
  await expect(dialog.getByRole("region", { name: "この見積の承認ルート" }).getByRole("listitem")).toHaveCount(2);
  await dialog.getByRole("button", { name: "申請する" }).click();
  await expect(routeStep(page, "例外承認")).toHaveCount(0);
  await page.getByRole("button", { name: "承認者として承認する" }).click();
  await expect(page.getByText("承認が完了しました")).toBeVisible();
  await expect(routeStep(page, "顧客へ提出")).toHaveAttribute("aria-current", "step");
});

test("差戻し：コメントが必須・作成中へ戻り、理由を見ながら直せる", async ({ page }) => {
  await open(page, "/estimates/EST-2026-0417");
  await page.getByRole("button", { name: "差戻す" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "差戻しの理由を入力してください" })).toBeVisible();
  await expect(page.getByLabel(/^コメント/)).toBeFocused();
  await page.getByLabel(/^コメント/).fill("搬入費の内訳を追記してください");
  await page.getByRole("button", { name: "差戻す" }).click();
  await expect(cell(page, "L01", "quantity")).toBeEnabled();
  await expect(page.getByText("搬入費の内訳を追記してください")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "AI見積アシスタント" })).toBeVisible();
});

test("取り下げ：申請前の状態に戻り、編集できる", async ({ page }) => {
  await open(page, "/estimates/EST-2026-0414");
  await page.getByRole("button", { name: "申請を取り下げる" }).click();
  await expect(cell(page, "L01", "quantity")).toBeEnabled();
  await expect(page.getByRole("button", { name: "承認申請" })).toBeVisible();
});

test("承認申請：未保存の変更を保存してから申請する", async ({ page }) => {
  await open(page);
  await cell(page, "L01", "quantity").fill("30");
  await page.getByRole("button", { name: "承認申請" }).click();
  const dialog = page.getByRole("dialog", { name: "承認申請" });
  await expect(dialog.getByLabel(/例外承認の理由/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "申請する" }).click();
  await expect(toast(page, "承認申請しました")).toBeVisible();
  await page.reload();
  await expect(cell(page, "L01", "quantity")).toHaveValue("30");
});

/** ほかの人が先に案件名を変えて保存した状態を作る。 */
async function saveByOther(request: APIRequestContext, title: string) {
  const e = await (await request.get(`/api${MAIN}`)).json();
  const keys = ["id", "catalogKey", "category", "name", "spec", "quantity", "unit", "unitCost", "unitPrice", "source"];
  const pick = (o: Record<string, unknown>, ks: string[]) =>
    Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
  const header = pick(e, ["version", "customerId", "assigneeId", "status", "issueDate", "validUntil"]);
  const res = await request.put(`/api${MAIN}`, {
    data: { ...header, title, lines: e.lines.map((l: Record<string, unknown>) => pick(l, keys)) },
  });
  expect(res.ok()).toBeTruthy();
}
const failure = (page: Page) => page.getByRole("alert", { name: "処理できませんでした" });
/** 応答を止めておき、release で流す。 */
async function hold(page: Page, url: string) {
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  await page.route(url, async (route) => {
    await gate;
    await route.continue().catch(() => {}); // 画面側で中断済みのことがある
  });
  return release;
}

test("版の競合：上書きも破棄もせず、利用者が選んでから最新を読み込む", async ({ page, request }) => {
  await open(page);
  await saveByOther(request, "別の人の変更");
  await cell(page, "L01", "quantity").fill("5");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(failure(page)).toContainText("ほかの操作で見積が更新されています");
  await expect(failure(page)).toContainText("編集中の内容は、この画面に残っています");
  await expect(cell(page, "L01", "quantity")).toHaveValue("5");
  await expect(page.getByTestId("dirty-badge")).toBeVisible();

  // 読み込みに失敗しても、編集中の内容は消えない
  await page.route(`**/api${MAIN}`, (route) => route.abort());
  await failure(page).getByRole("button", { name: "編集を破棄して最新を読み込む" }).click();
  await expect(failure(page)).toContainText("APIに接続できません");
  await expect(cell(page, "L01", "quantity")).toHaveValue("5");
  await page.unroute(`**/api${MAIN}`);
  await failure(page).getByRole("button", { name: "もう一度試す" }).click();
  await expect(page.getByLabel("案件名")).toHaveValue("別の人の変更");
  await expect(cell(page, "L01", "quantity")).toHaveValue("24");
  await expect(failure(page)).toHaveCount(0);
});

test("古い画面からの取り下げ：先に進んだ承認を消さない", async ({ page, request }) => {
  await open(page, "/estimates/EST-2026-0403");
  expect((await request.post("/api/estimates/EST-2026-0403/approve", { data: { version: 1 } })).ok()).toBeTruthy();
  await page.getByRole("button", { name: "申請を取り下げる" }).click();
  await expect(failure(page)).toContainText("ほかの操作で見積が更新されています");
  await failure(page).getByRole("button", { name: "最新を読み込む" }).click();
  await expect(routeStep(page, "一次承認")).toHaveAttribute("data-state", "done");
  await expect(routeStep(page, "例外承認")).toHaveAttribute("aria-current", "step");
});

test("ほかの人が申請済み：編集中の内容を残して知らせる", async ({ page, request }) => {
  await open(page);
  expect((await request.post(`/api${MAIN}/submit`, { data: { version: 1 } })).ok()).toBeTruthy();
  await cell(page, "L01", "quantity").fill("6");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(failure(page)).toBeVisible();
  await expect(cell(page, "L01", "quantity")).toHaveValue("6");
  await failure(page).getByRole("button", { name: "編集を破棄して最新を読み込む" }).click();
  await expect(page.getByRole("complementary", { name: "承認・提出ルート" })).toBeVisible();
});

test("保存の失敗：500でも通信断でも編集内容が残り、再試行で保存できる", async ({ page }) => {
  await open(page);
  await cell(page, "L01", "quantity").fill("31");
  const error = { error: { code: "internal", message: "サーバーでエラーが発生しました" } };
  await page.route(`**/api${MAIN}`, (route) => route.fulfill({ status: 500, json: error }));
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(failure(page)).toContainText("サーバーでエラーが発生しました");
  await page.unroute(`**/api${MAIN}`);
  await page.route(`**/api${MAIN}`, (route) => route.abort());
  await failure(page).getByRole("button", { name: "もう一度試す" }).click();
  await expect(failure(page)).toContainText("APIに接続できません");
  await expect(cell(page, "L01", "quantity")).toHaveValue("31");
  await page.unroute(`**/api${MAIN}`);
  await failure(page).getByRole("button", { name: "もう一度試す" }).click();
  await expect(toast(page, "保存しました")).toBeVisible();
  await expect(failure(page)).toHaveCount(0);
  await page.reload();
  await expect(cell(page, "L01", "quantity")).toHaveValue("31");
});

test("申請の通信断：入力した理由を残したまま、ダイアログから再試行できる", async ({ page }) => {
  await open(page, "/estimates/EST-2026-0398");
  await page.getByRole("button", { name: "承認申請" }).click();
  const dialog = page.getByRole("dialog", { name: "承認申請" });
  await dialog.getByLabel(/例外承認の理由/).fill("継続取引のため");
  await page.route("**/submit", (route) => route.abort());
  await dialog.getByRole("button", { name: "例外承認で申請する" }).click();
  await expect(failure(page)).toContainText("APIに接続できません");
  await expect(dialog.getByLabel(/例外承認の理由/)).toHaveValue("継続取引のため");
  await page.unroute("**/submit");
  await dialog.getByRole("button", { name: "もう一度試す" }).click();
  await expect(toast(page, "承認申請しました")).toBeVisible();
  await expect(routeStep(page, "申請").first()).toContainText("継続取引のため");
});

test("AIの応答待ちで申請：遅れて届いた提案を反映しない", async ({ page, request }) => {
  await open(page);
  const release = await hold(page, "**/ai-suggest");
  await page.getByRole("button", { name: "サンプルPDF資料を読み込んで見積作成" }).click();
  await expect(page.getByText("処理中", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "承認申請" }).click();
  await expect(page.getByTestId("chat-log")).toContainText("処理を中止しました");
  await page.getByRole("dialog", { name: "承認申請" }).getByRole("button", { name: "申請する" }).click();
  await expect(toast(page, "承認申請しました")).toBeVisible();
  release();
  await page.waitForTimeout(1800); // 中止していなければ、反映が終わっている時間
  await expect(page.locator("tr.ln")).toHaveCount(10);
  await expect(toast(page, /AIが/)).toHaveCount(0);
  await expect(page.getByTestId("dirty-badge")).toHaveCount(0);
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  const saved = await (await request.get(`/api${MAIN}`)).json();
  await expect(page.locator(".sheet")).toContainText(`¥${saved.totals.total.toLocaleString("ja-JP")}`);
});

test("AIの応答待ちで画面を移動：移動先に影響しない", async ({ page }) => {
  await open(page);
  const release = await hold(page, "**/ai-suggest");
  await page.getByRole("button", { name: "粗利率30%へ自動調整" }).click();
  await page.getByRole("navigation", { name: "メイン" }).getByRole("link", { name: "見積一覧" }).click();
  await page.getByRole("link", { name: /会議室リニューアル/ }).click();
  await expect(cell(page, "L01", "quantity")).toBeVisible();
  release();
  await page.waitForTimeout(1400);
  await expect(toast(page, /AIが/)).toHaveCount(0);
  await expect(page.getByTestId("dirty-badge")).toHaveCount(0);
});

test("AIの応答待ちでデモ初期化：初期状態のまま変わらない", async ({ page }) => {
  await open(page);
  const release = await hold(page, "**/ai-suggest");
  await page.getByRole("button", { name: "サンプルPDF資料を読み込んで見積作成" }).click();
  await page.getByRole("button", { name: "デモ初期化" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "初期化する" }).click();
  await expect(toast(page, "28案件を初期状態に戻しました")).toBeVisible();
  release();
  await page.waitForTimeout(1800);
  await expect(page.locator("tr.ln")).toHaveCount(10);
  await expect(page.getByText("待機中")).toBeVisible();
});

test("PDFプレビュー：開いている間に届いたAIの提案で、内容が変わらない", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "粗利率30%へ自動調整" }).click();
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  const total = await page.locator(".sheet b").innerText();
  await expect(toast(page, /AIが\d+行の売価を変更/)).toBeVisible();
  await expect(page.locator(".sheet b")).toHaveText(total);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("kpi-margin")).toHaveText(/^30\.\d%$/);
});

test("金額の上限：1行が1兆円以上なら、保存する前に止める", async ({ page }) => {
  await open(page);
  await cell(page, "L01", "quantity").fill("999999");
  await cell(page, "L01", "unitPrice").fill("1000002");
  await expect(cell(page, "L01", "quantity")).toHaveAttribute("aria-invalid", "true");
  await cell(page, "L01", "unitPrice").fill("1000001");
  await expect(cell(page, "L01", "quantity")).not.toHaveAttribute("aria-invalid", "true");
});

test("新規見積：検証・作成・空の明細へのPDF読み込み", async ({ page }) => {
  await page.goto("/estimates");
  await page.getByRole("button", { name: "新規見積", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新規見積" });
  await dialog.getByRole("button", { name: "作成して明細へ" }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(2);
  await dialog.getByLabel("案件名").fill("新店舗の備品一式");
  await dialog.getByRole("combobox", { name: "取引先" }).click();
  await page.getByRole("option", { name: "ダミーロジ株式会社" }).click();
  await dialog.getByRole("combobox", { name: "案件種別" }).click();
  await page.getByRole("option", { name: "店舗備品" }).click();
  await dialog.getByRole("button", { name: "作成して明細へ" }).click();
  await expect(page).toHaveURL(/EST-\d{4}-0419$/);
  await page.getByRole("button", { name: "サンプルPDF資料を読み込んで見積作成" }).click();
  await expect(page.locator("tr.ln")).toHaveCount(8);
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(toast(page, "保存しました")).toBeVisible();
});

test("30秒ガイド：一覧から開始し4ステップを試してPDFまで", async ({ page }) => {
  await page.goto("/estimates");
  await expect(page.getByRole("dialog")).toHaveCount(0); // 自動では出さない
  await page.getByRole("button", { name: "30秒ガイドで体験する（おすすめ）" }).click();
  const step = (n: number) => page.getByRole("dialog", { name: `30秒ガイド ${n}/4` });
  await step(1).getByRole("button", { name: "PDF資料を読み込む" }).click();
  await expect(page.locator("tr.ln")).toHaveCount(12);
  await step(1).getByRole("button", { name: "次へ" }).click();
  await step(2).getByRole("button", { name: "根拠を開く" }).click();
  await expect(page.getByTestId("evidence")).toContainText("昇降式デスク");
  await step(2).getByRole("button", { name: "次へ" }).click();
  await step(3).getByRole("button", { name: "30%に調整する" }).click();
  await expect(page.getByTestId("kpi-margin")).toHaveText(/^30\.\d%$/);
  await step(3).getByRole("button", { name: "次へ" }).click();
  await step(4).getByRole("button", { name: "表示を切り替える" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-density", "relaxed");
  await expect(page.locator("tr.ln")).toHaveCount(12); // 編集中の状態は保たれる
  await step(4).getByRole("button", { name: "PDFを見て終了" }).click();
  await expect(page.getByRole("dialog", { name: "PDFプレビュー" })).toContainText("御見積書");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "30秒ガイド", exact: true }).click();
  await step(1).getByRole("button", { name: "スキップ" }).click();
  await expect(step(1)).toBeHidden();
});

test("印刷：見積書だけが用紙の左上から出る", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "PDFプレビュー" }).click();
  await page.emulateMedia({ media: "print" });
  const box = await page.locator(".sheet").boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0 });
  await expect(page.locator("header")).toBeHidden();
  await expect(page.getByRole("button", { name: "印刷・PDF保存" })).toBeHidden();
});

test("API Log：実際の通信を記録し、中身を見られる", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /API Log/ }).click();
  const drawer = page.getByRole("region", { name: "Go API 通信ログ" });
  await page.getByRole("button", { name: "過去の類似案件から単価を提案" }).click();
  await expect(drawer.getByRole("listitem").first()).toContainText("/ai-suggest");
  await expect(drawer.getByRole("listitem").first()).toContainText("200");
  await expect(drawer.locator("pre")).toContainText('"resolvedAction": "propose_prices"');
  await drawer.getByRole("button", { name: "Request" }).click();
  await expect(drawer.locator("pre")).toContainText('"action": "propose_prices"');
  await expect(drawer).toContainText(/うち Go [\d.]+ms/);
});

test("デモ初期化：保存した変更を28案件の初期状態へ戻す", async ({ page }) => {
  await open(page);
  await cell(page, "L01", "quantity").fill("7");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(toast(page, "保存しました")).toBeVisible();
  await page.getByRole("button", { name: "デモ初期化" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "初期化する" }).click();
  await expect(toast(page, "28案件を初期状態に戻しました")).toBeVisible();
  await expect(cell(page, "L01", "quantity")).toHaveValue("24");
});

test("デモ初期化：新規作成した見積の画面からは一覧へ移る", async ({ page, request }) => {
  const created = await request.post("/api/estimates", {
    data: {
      title: "消える見積",
      customerId: "C001",
      assigneeId: "U01",
      kind: "office",
      issueDate: "2026-04-01",
      validUntil: "2026-04-30",
    },
  });
  await page.goto(`/estimates/${(await created.json()).id}`);
  await page.getByLabel("案件名").fill("未保存の変更");
  await page.getByRole("button", { name: "デモ初期化" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "初期化する" }).click();
  await expect(page).toHaveURL(/\/estimates$/);
  await expect(toast(page, "一覧へ移動しました")).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
  await expect(page.getByText("見つかりません")).toHaveCount(0);
  await expect(page.getByTestId("dirty-badge")).toBeHidden();
});

test("初回の案内：閉じると再訪しても出ない・新規見積の入口", async ({ page }) => {
  await page.goto("/estimates");
  const card = page.getByRole("region", { name: "はじめての方へ" });
  await card.getByRole("button", { name: "新規見積を作ってみる" }).click();
  await expect(page.getByRole("dialog", { name: "新規見積" })).toBeVisible();
  await page.reload();
  await expect(rows(page)).toHaveCount(10);
  await expect(card).toHaveCount(0);
});

test("ナビ：パンくずと、編集中に押した新規見積の未保存確認", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("navigation", { name: "パンくず" })).toContainText("EST-2026-0418");
  await expect(page.getByText("見積編集")).toHaveCount(0);
  await cell(page, "L01", "quantity").fill("9");
  await page.getByRole("button", { name: "新規見積", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "破棄して移動" }).click();
  await expect(page).toHaveURL(/\/estimates$/);
  await expect(page.getByRole("dialog", { name: "新規見積" })).toBeVisible();
});

test("明細行の追加：右上と最下部のボタンから分類を選んで足す", async ({ page }) => {
  await open(page);
  const add = page.getByRole("button", { name: "明細行を追加" });
  await expect(add).toHaveCount(2);
  await add.first().click();
  await page.getByRole("group", { name: "追加先の分類" }).getByRole("button", { name: "特注造作・サイン" }).click();
  await page.getByRole("option", { name: "空の行を追加" }).click();
  await expect(page.locator("tr.ln").nth(7).locator('[data-cell$=":name"]')).toBeFocused();
  await add.last().click();
  await page.getByPlaceholder(/商品マスタを検索/).fill("養生");
  await page.keyboard.press("Enter");
  await expect(page.locator("tr.ln").last().locator('[data-cell$=":name"]')).toHaveValue("搬入経路の養生費");
});

test("大画面では1440pxで中央に収まる", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  for (const path of ["/dashboard", "/estimates", MAIN]) {
    await page.goto(path);
    await expect(page.locator("tbody tr, main li").first()).toBeVisible();
    for (const box of [
      await page.locator("header > div").boundingBox(),
      await page.locator("main .page").last().boundingBox(),
    ]) {
      expect(box).toMatchObject({ x: 240, width: 1440 });
    }
  }
});

test("公開デモの案内を、一覧でも編集画面でも常に表示する", async ({ page }) => {
  for (const path of ["/dashboard", "/estimates", MAIN]) {
    await page.goto(path);
    await expect(page.locator("tbody tr, main li").first()).toBeVisible();
    await expect(page.getByText("公開デモ環境（共有データ・実データ入力禁止）")).toBeInViewport({ ratio: 1 });
  }
});

test("表示密度は再読み込み後も保たれる", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /ゆったり/ }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /ゆったり/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-density", "relaxed");
});

test("Goサーバーへ CORS で直接アクセスできる", async ({ request }) => {
  const res = await request.fetch("http://127.0.0.1:8797/api/estimates/EST-2026-0418", {
    method: "OPTIONS",
    headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "PUT" },
  });
  expect(res.status()).toBe(204);
  expect(res.headers()["access-control-allow-origin"]).toBe("http://localhost:3000");
});

for (const width of [390, 768, 1024, 1280, 1920]) {
  test(`幅${width}pxで横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/dashboard", "/estimates", MAIN]) {
      await page.goto(path);
      await expect(page.locator("tbody tr, main li").first()).toBeVisible();
      for (const density of ["高密度", "ゆったり"]) {
        await page.getByRole("button", { name: new RegExp(density) }).click();
        const over = await page.evaluate(() => {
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
        expect(over, `${path} ${density}`).toEqual([]);
      }
    }
  });
}
