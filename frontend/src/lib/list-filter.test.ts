import { expect, test } from "@playwright/test";
import { DEFAULT_FILTER, toExportQuery } from "@/lib/list-filter";

test("CSV出力の条件：絞り込みと並び順を引き継ぎ、ページの指定だけを外す", () => {
  expect(toExportQuery(DEFAULT_FILTER)).toBe("sort=-updatedAt");
  const query = toExportQuery({
    q: " 什器 ",
    status: "approved",
    assignee: "U01",
    minAmount: 0,
    maxAmount: 5_000_000,
    sort: "-subtotal",
    page: 3,
    perPage: 50,
  });
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
    q: "什器",
    status: "approved",
    assignee: "U01",
    minAmount: "0",
    maxAmount: "5000000",
    sort: "-subtotal",
  });
});
