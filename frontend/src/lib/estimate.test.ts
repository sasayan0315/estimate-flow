import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { amountOf, applySuggestion, blankLine, marginTone, sum, validateLine } from "@/lib/estimate";
import type { AIChange, Line } from "@/lib/types";

interface FixtureLine {
  repeat: number;
  quantity: number;
  unitCost: number;
  unitPrice: number;
}
// Go（domain/totals_test.go）と同じ例を読む。片方だけ計算を変えると、どちらかのテストが落ちる。
const fixture: {
  cases: {
    name: string;
    lines: FixtureLine[];
    want: Record<"subtotal" | "cost" | "profit" | "tax" | "total", number>;
  }[];
  overLimit: FixtureLine;
} = JSON.parse(readFileSync(path.resolve("../backend/internal/domain/testdata/totals.json"), "utf8"));

const line = (over: Partial<Line>): Line => ({ ...blankLine(0, "品目"), unitCost: 100, unitPrice: 200, ...over });

for (const c of fixture.cases) {
  test(`合計が Go と一致する：${c.name}`, () => {
    const lines = c.lines.flatMap(({ repeat, ...l }) => Array.from({ length: repeat }, () => line(l)));
    expect(lines.flatMap(validateLine)).toEqual([]);
    expect(sum(lines)).toMatchObject(c.want);
    expect(Number.isSafeInteger(sum(lines).total)).toBe(true);
  });
}

test("1行の金額が上限を超えたら、保存する前に数量の欄で知らせる", () => {
  const { quantity, unitCost, unitPrice } = fixture.overLimit;
  for (const l of [line({ quantity, unitCost, unitPrice }), line({ quantity, unitCost: unitPrice, unitPrice: 1 })]) {
    expect(validateLine(l)).toMatchObject([{ field: "quantity", code: "amount_too_large" }]);
  }
});

test("未入力の単価は0円として計算する", () => {
  expect(amountOf(line({ quantity: 3, unitPrice: null }))).toBe(0);
});

test("粗利率の評価は、ちょうど30%を達成、ちょうど25%を注意とする", () => {
  expect([null, 0.3, 0.2999, 0.25, 0.2499].map(marginTone)).toEqual(["neutral", "good", "warn", "warn", "bad"]);
});

test("AIの提案は、依頼後に人が直した行を上書きしない", () => {
  const lines = [line({ id: "a", unitPrice: 100 }), line({ id: "b", unitPrice: 150 })];
  const change = (lineId: string) => ({ type: "update", lineId, before: 100, after: 130 }) as AIChange;
  const res = applySuggestion(lines, { changes: [change("a"), change("b")], lines: [] });
  expect(res.lines.map((l) => l.unitPrice)).toEqual([130, 150]);
  expect(res.applied.map((c) => c.lineId)).toEqual(["a"]);
});
