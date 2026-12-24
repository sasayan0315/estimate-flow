import { download, request } from "@/lib/api-client";
import type {
  AIAction,
  AIResult,
  Customer,
  CustomerInput,
  Dashboard,
  Estimate,
  EstimateList,
  Line,
  MasterList,
  Masters,
  Product,
  ProductInput,
  RoutePreview,
  Status,
} from "@/lib/types";

export interface EstimateDraft {
  title: string;
  customerId: string;
  assigneeId: string;
  status: Status;
  issueDate: string;
  validUntil: string;
  lines: Line[];
}

export interface NewEstimate {
  title: string;
  customerId: string;
  assigneeId: string;
  kind: string;
  issueDate: string;
  validUntil: string;
}

/** 計算項目（金額・粗利・過去単価）は送らない。サーバーが計算する。 */
function toLinePayload(l: Line) {
  return {
    id: l.id,
    catalogKey: l.catalogKey ?? "",
    category: l.category,
    name: l.name,
    spec: l.spec,
    quantity: l.quantity ?? 0,
    unit: l.unit,
    unitCost: l.unitCost,
    unitPrice: l.unitPrice,
    source: l.source,
  };
}

export function toPayload(d: EstimateDraft) {
  return {
    title: d.title,
    customerId: d.customerId,
    assigneeId: d.assigneeId,
    status: d.status,
    issueDate: d.issueDate,
    validUntil: d.validUntil,
    lines: d.lines.map(toLinePayload),
  };
}

const at = (id: string) => `/api/estimates/${encodeURIComponent(id)}`;

/** マスタ1種類分のAPI。取引先と商品で、パスと型だけが違う。 */
export interface MasterApi<T, Input> {
  list: (query: string, signal?: AbortSignal) => Promise<MasterList<T>>;
  get: (id: string) => Promise<T>;
  create: (input: Input) => Promise<T>;
  update: (id: string, version: number, input: Input) => Promise<T>;
  remove: (id: string, version: number) => Promise<{ id: string }>;
}

function masterApi<T, Input>(base: string): MasterApi<T, Input> {
  const one = (id: string) => `${base}/${encodeURIComponent(id)}`;
  return {
    list: (query, signal) => request("GET", `${base}${query && `?${query}`}`, undefined, signal),
    get: (id) => request("GET", one(id)),
    create: (input) => request("POST", base, input),
    update: (id, version, input) => request("PUT", one(id), { version, ...input }),
    remove: (id, version) => request("DELETE", `${one(id)}?version=${version}`),
  };
}

/** エンドポイントの一覧。保存済みのデータを変えるものは、必ず画面が見ている version を受け取って送る。 */
export const api = {
  masters: () => request<Masters>("GET", "/api/masters"),
  /** 変更したら lib/masters.ts の invalidateMasters を呼び、選択肢を取り直す。 */
  customers: masterApi<Customer, CustomerInput>("/api/masters/clients"),
  products: masterApi<Product, ProductInput>("/api/masters/items"),
  dashboard: (signal?: AbortSignal) => request<Dashboard>("GET", "/api/dashboard", undefined, signal),
  /** query は toQuery（lib/list-filter.ts）が作る。画面のURLと同じ項目名にそろえている。 */
  list: (query: string, signal?: AbortSignal) =>
    request<EstimateList>("GET", `/api/estimates${query && `?${query}`}`, undefined, signal),
  /** query は toExportQuery が作る。一覧と同じ条件の全件が返る。 */
  exportCsv: (query: string) => download(`/api/estimates/export.csv${query && `?${query}`}`, "text/csv"),
  get: (id: string, signal?: AbortSignal) => request<Estimate>("GET", at(id), undefined, signal),
  create: (input: NewEstimate) => request<Estimate>("POST", "/api/estimates", input),
  save: (id: string, version: number, draft: EstimateDraft) =>
    request<Estimate>("PUT", at(id), { version, ...toPayload(draft) }),
  suggest: (
    id: string,
    input: { action: AIAction; targetMargin?: number; prompt?: string; lines: Line[] },
    signal?: AbortSignal,
  ) => request<AIResult>("POST", `${at(id)}/ai-suggest`, { ...input, lines: input.lines.map(toLinePayload) }, signal),
  submit: (id: string, version: number, exceptionReason: string) =>
    request<Estimate>("POST", `${at(id)}/submit`, { version, exceptionReason }),
  withdraw: (id: string, version: number) => request<Estimate>("POST", `${at(id)}/withdraw`, { version }),
  previewRoute: (id: string, lines: Line[], signal?: AbortSignal) =>
    request<RoutePreview>("POST", `${at(id)}/approval-preview`, { lines: lines.map(toLinePayload) }, signal),
  approve: (id: string, version: number, comment: string) =>
    request<Estimate>("POST", `${at(id)}/approve`, { version, comment }),
  reject: (id: string, version: number, comment: string) =>
    request<Estimate>("POST", `${at(id)}/reject`, { version, comment }),
  markSent: (id: string, version: number) => request<Estimate>("POST", `${at(id)}/mark-sent`, { version }),
  reset: () => request<{ restored: number; ids: string[] }>("POST", "/api/demo/reset"),
};
