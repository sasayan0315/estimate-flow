import { createStore } from "@/lib/store";
import { STATUSES } from "@/lib/estimate";
import type { Status } from "@/lib/types";

export const PER_PAGE = [10, 20, 50];
export const DEFAULT_SORT = "-updatedAt";
export const SORTS = [
  { value: "-updatedAt", label: "更新日が新しい順" },
  { value: "updatedAt", label: "更新日が古い順" },
  { value: "-subtotal", label: "見積金額が高い順" },
  { value: "subtotal", label: "見積金額が低い順" },
  { value: "-margin", label: "粗利率が高い順" },
  { value: "margin", label: "粗利率が低い順" },
  { value: "-id", label: "見積番号が新しい順" },
  { value: "id", label: "見積番号が古い順" },
];

export interface ListFilter {
  q: string;
  status: "" | Status;
  assignee: string;
  /** 円。null は指定なし */
  minAmount: number | null;
  maxAmount: number | null;
  sort: string;
  page: number;
  perPage: number;
}

export const DEFAULT_FILTER: ListFilter = {
  q: "",
  status: "",
  assignee: "",
  minAmount: null,
  maxAmount: null,
  sort: DEFAULT_SORT,
  page: 1,
  perPage: PER_PAGE[0],
};

/**
 * 条件をクエリ文字列にする。画面のURLとAPIで同じ項目名を使う。
 * URLでは既定値を省いて短くし、APIには並び順とページを常に送る（API Log で条件を読み取れるように）。
 */
export function toQuery(f: ListFilter, forApi = false): string {
  const p = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_FILTER) as (keyof ListFilter)[]) {
    const v = key === "q" ? f.q.trim() : f[key];
    if (v !== null && v !== "" && (forApi || v !== DEFAULT_FILTER[key])) p.set(key, String(v));
  }
  return p.toString();
}

/** CSV出力の条件。いま見ているページに限らず全件を出すので、ページの指定だけを外す。 */
export function toExportQuery(f: ListFilter): string {
  const p = new URLSearchParams(toQuery(f, true));
  p.delete("page");
  p.delete("perPage");
  return p.toString();
}

/** URLから条件を読む。手で書き換えられた値は、読めるものだけを使う。 */
export function parseQuery(search: string): ListFilter {
  const p = new URLSearchParams(search);
  const int = (key: string) => (/^\d{1,12}$/.test(p.get(key) ?? "") ? Number(p.get(key)) : null);
  const perPage = int("perPage");
  return {
    q: p.get("q") ?? "",
    status: STATUSES.find((s) => s === p.get("status")) ?? "",
    assignee: p.get("assignee") ?? "",
    minAmount: int("minAmount"),
    maxAmount: int("maxAmount"),
    sort: SORTS.find((s) => s.value === p.get("sort"))?.value ?? DEFAULT_SORT,
    page: int("page") || 1,
    perPage: perPage && PER_PAGE.includes(perPage) ? perPage : DEFAULT_FILTER.perPage,
  };
}

/** 一覧の条件。URLにも写し、詳細から「戻る」で戻ったときや共有したときに同じ結果を出す。 */
export const listFilterStore = createStore<ListFilter>(DEFAULT_FILTER);

/** 条件を変える。絞り込みを変えたら、前のページ番号に意味がなくなるため1ページ目へ戻す。 */
export function updateFilter(patch: Partial<ListFilter>) {
  const next = { ...listFilterStore.get(), page: 1, ...patch };
  listFilterStore.set(next);
  const query = toQuery(next);
  window.history.replaceState(null, "", `${window.location.pathname}${query && `?${query}`}`);
}

/** URLが画面の外（ダッシュボードのリンクや戻る操作）で変わったとき、条件を合わせる。 */
export function syncFilterFromUrl() {
  const next = parseQuery(window.location.search);
  if (toQuery(next) !== toQuery(listFilterStore.get())) listFilterStore.set(next);
}
