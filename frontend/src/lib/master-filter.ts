import { createStore } from "@/lib/store";

export type MasterTab = "clients" | "items";

/** マスタ管理の条件。見積一覧（list-filter.ts）と同じくURLにも写し、共有や再読み込みで同じ画面を出す。 */
export interface MasterFilter {
  tab: MasterTab;
  q: string;
  /** 案件種別。商品だけで使い、空は指定なし */
  kind: string;
}

const DEFAULT: MasterFilter = { tab: "clients", q: "", kind: "" };

/** APIへ送る条件。tab は呼び先で分かれるので含めない。 */
export function toMasterQuery({ q, kind }: Pick<MasterFilter, "q" | "kind">): string {
  const p = new URLSearchParams();
  if (q.trim()) p.set("q", q.trim());
  if (kind) p.set("kind", kind);
  return p.toString();
}

const toUrl = (f: MasterFilter) =>
  [f.tab === DEFAULT.tab ? "" : `tab=${f.tab}`, toMasterQuery(f)].filter(Boolean).join("&");

export function parseMasterQuery(search: string): MasterFilter {
  const p = new URLSearchParams(search);
  const tab = p.get("tab") === "items" ? "items" : "clients";
  return { tab, q: p.get("q") ?? "", kind: tab === "items" ? (p.get("kind") ?? "") : "" };
}

export const masterFilterStore = createStore<MasterFilter>(DEFAULT);

/** 条件を変える。タブを移ったら、探しているものが違うので検索条件は引き継がない。 */
export function updateMasterFilter(patch: Partial<MasterFilter>) {
  const next = { ...(patch.tab ? DEFAULT : masterFilterStore.get()), ...patch };
  masterFilterStore.set(next);
  const query = toUrl(next);
  window.history.replaceState(null, "", `${window.location.pathname}${query && `?${query}`}`);
}

/** URLが画面の外（メニューや戻る操作）で変わったとき、条件を合わせる。 */
export function syncMasterFilterFromUrl() {
  const next = parseMasterQuery(window.location.search);
  if (toUrl(next) !== toUrl(masterFilterStore.get())) masterFilterStore.set(next);
}
