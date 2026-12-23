import { expect, test } from "@playwright/test";
import { validateCustomer, validateProduct } from "@/lib/master-rules";
import { invalidateMasters, loadMasters, mastersCache } from "@/lib/masters";
import type { ProductInput } from "@/lib/types";

/** fetch を差し替え、呼ばれた順に手動で応答できるようにする。 */
function stubFetch() {
  const calls: ((units: string[] | null) => void)[] = [];
  globalThis.fetch = () =>
    new Promise((resolve, reject) =>
      calls.push((units) =>
        units ? resolve(new Response(JSON.stringify({ units }))) : reject(new TypeError("offline")),
      ),
    );
  return calls;
}

test("選択肢のキャッシュ：失効するまで取り直さず、古い応答は捨て、失敗したら次に取り直す", async () => {
  const original = globalThis.fetch;
  try {
    const calls = stubFetch();
    const first = Promise.all([loadMasters(), loadMasters()]);
    expect(calls).toHaveLength(1); // 同時に呼んでも1回
    calls[0](["台"]);
    await first;
    await loadMasters();
    expect(calls).toHaveLength(1);

    invalidateMasters();
    const stale = loadMasters();
    expect(mastersCache.get()?.units).toEqual(["台"]); // 取り直す間も前の値を残す
    invalidateMasters(); // 取得中に、もう一度マスタが変わった
    const latest = loadMasters();
    calls[2](["新しい"]);
    await latest;
    calls[1](["古い"]);
    await stale;
    expect(mastersCache.get()?.units).toEqual(["新しい"]);

    invalidateMasters();
    const failed = loadMasters();
    calls[3](null);
    await failed;
    expect(mastersCache.get()?.units).toEqual(["新しい"]);
    const retry = loadMasters();
    expect(calls).toHaveLength(5);
    calls[4](["復旧"]);
    await retry;
    expect(mastersCache.get()?.units).toEqual(["復旧"]);
  } finally {
    globalThis.fetch = original;
  }
});

// Go の domain/master_test.go と同じ境目を確かめる。
test("マスタの入力検証は、Go と同じ code を返す", () => {
  const codes = (errs: { field: string; code: string }[]) => errs.map((e) => `${e.field}:${e.code}`);
  const long = "あ".repeat(120);
  expect(codes(validateCustomer({ name: "株式会社ミホン", kana: "みほん ー・ABC　1" }))).toEqual([]);
  expect(codes(validateCustomer({ name: long, kana: long }))).toEqual([]);
  expect(codes(validateCustomer({ name: " ", kana: "" }))).toEqual(["name:required"]);
  expect(codes(validateCustomer({ name: `${long}あ`, kana: "ミホン" }))).toEqual(["name:too_long", "kana:invalid"]);

  const product: ProductInput = {
    kind: "office",
    category: 0,
    name: "机",
    spec: "",
    unit: "台",
    unitCost: 0,
    unitPrice: 99_999_999,
  };
  expect(codes(validateProduct(product))).toEqual([]);
  expect(codes(validateProduct({ ...product, name: "　", unitCost: null, unitPrice: 100_000_000 }))).toEqual([
    "name:required",
    "unitCost:required",
    "unitPrice:too_large",
  ]);
});
