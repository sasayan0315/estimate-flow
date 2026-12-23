import { pushLog } from "@/lib/api-log";
import type {
  AIAction,
  AIResult,
  Dashboard,
  Estimate,
  EstimateList,
  FieldError,
  Line,
  Masters,
  RoutePreview,
  Status,
  Violation,
} from "@/lib/types";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: FieldError[] = [],
    readonly violations: Violation[] = [],
  ) {
    super(message);
  }
}

/** Go API を呼び、結果を通信ログへ記録する。中断したリクエストは記録しない。 */
async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const at = Date.now();
  const start = performance.now();
  const record = (status: number | null, response: unknown, serverMs: number | null = null) =>
    pushLog({ method, path, at, status, ms: performance.now() - start, serverMs, request: body, response });

  let res: Response;
  let text: string;
  try {
    res = await fetch(BASE + path, {
      method,
      signal,
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    text = await res.text();
  } catch (e) {
    if (signal?.aborted) throw e;
    record(null, { error: "network" });
    throw new ApiError(0, "network", "APIに接続できません。Goサーバーが起動しているか確認してください");
  }

  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // プロキシ先が落ちていると JSON 以外が返る。下でエラーとして扱う。
  }
  const dur = /dur=([\d.]+)/.exec(res.headers.get("Server-Timing") ?? "");
  record(res.status, json ?? text.slice(0, 500), dur ? Number(dur[1]) : null);

  if (!res.ok || json === null) {
    const err = (
      json as { error?: { code: string; message: string; fields?: FieldError[]; violations?: Violation[] } } | null
    )?.error;
    throw err
      ? new ApiError(res.status, err.code, err.message, err.fields, err.violations)
      : new ApiError(res.status, "network", "APIに接続できません。Goサーバーが起動しているか確認してください");
  }
  return json as T;
}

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

export const api = {
  masters: () => request<Masters>("GET", "/api/masters"),
  dashboard: (signal?: AbortSignal) => request<Dashboard>("GET", "/api/dashboard", undefined, signal),
  /** query は toQuery（lib/list-filter.ts）が作る。画面のURLと同じ項目名にそろえている。 */
  list: (query: string, signal?: AbortSignal) =>
    request<EstimateList>("GET", `/api/estimates${query && `?${query}`}`, undefined, signal),
  get: (id: string, signal?: AbortSignal) => request<Estimate>("GET", at(id), undefined, signal),
  create: (input: NewEstimate) => request<Estimate>("POST", "/api/estimates", input),
  save: (id: string, version: number, draft: EstimateDraft) =>
    request<Estimate>("PUT", at(id), { version, ...toPayload(draft) }),
  suggest: (id: string, input: { action: AIAction; targetMargin?: number; prompt?: string; lines: Line[] }) =>
    request<AIResult>("POST", `${at(id)}/ai-suggest`, { ...input, lines: input.lines.map(toLinePayload) }),
  submit: (id: string, version: number, exceptionReason: string) =>
    request<Estimate>("POST", `${at(id)}/submit`, { version, exceptionReason }),
  withdraw: (id: string) => request<Estimate>("POST", `${at(id)}/withdraw`),
  previewRoute: (id: string, lines: Line[]) =>
    request<RoutePreview>("POST", `${at(id)}/approval-preview`, { lines: lines.map(toLinePayload) }),
  approve: (id: string, version: number, comment: string) =>
    request<Estimate>("POST", `${at(id)}/approve`, { version, comment }),
  reject: (id: string, version: number, comment: string) =>
    request<Estimate>("POST", `${at(id)}/reject`, { version, comment }),
  markSent: (id: string, version: number) => request<Estimate>("POST", `${at(id)}/mark-sent`, { version }),
  reset: () => request<{ restored: number; ids: string[] }>("POST", "/api/demo/reset"),
};

/** ローカルAPIは数ミリ秒で返るため、処理中の表示が読める最短時間を確保する。 */
export async function withMinDuration<T>(p: Promise<T>, ms: number): Promise<T> {
  const [r] = await Promise.allSettled([p, new Promise((ok) => setTimeout(ok, ms))]);
  if (r.status === "rejected") throw r.reason;
  return r.value;
}
