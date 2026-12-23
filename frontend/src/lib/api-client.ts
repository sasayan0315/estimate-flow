import { pushLog } from "@/lib/api-log";
import type { FieldError, Violation } from "@/lib/types";

// 通信の土台。画面ごとのAPIは lib/api.ts に足し、ここには書かない。

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";
/** これを過ぎたら通信断として扱う。応答のないサーバーを待ち続けて、画面が固まったように見えるのを防ぐ。 */
const TIMEOUT_MS = 20_000;
const UNREACHABLE = "APIに接続できません。Goサーバーが起動しているか確認してください";

/**
 * 失敗したあと、利用者が次に取れる行動。
 *
 * - reload：画面が古い（409 の競合・状態違い、404）。同じ内容を送り直しても通らないので、読み込み直す。
 * - retry：通信断か 5xx。内容に問題はないので、そのまま再試行できる。
 * - fix：入力や上限の問題。メッセージを読んで直す。
 */
export type Recovery = "reload" | "retry" | "fix";
const STALE = ["version_conflict", "invalid_state", "not_found"];

/** APIの失敗はすべてこの型で届く。画面は status ではなく code と recovery で分岐する。 */
export class ApiError extends Error {
  constructor(
    /** 0 は応答がなかったとき */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: FieldError[] = [],
    readonly violations: Violation[] = [],
  ) {
    super(message);
  }

  get recovery(): Recovery {
    if (STALE.includes(this.code)) return "reload";
    return this.code === "network" || this.status >= 500 ? "retry" : "fix";
  }
}

/** catch で受けた値を ApiError にそろえる。想定外の例外も、画面には必ずメッセージつきで届く。 */
export function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError(0, "unexpected", "予期しないエラーが発生しました");
}

/** 指定した項目のエラー文。入力欄の横に出すときに使う。 */
export const fieldMessage = (errors: FieldError[] | undefined, field: string) =>
  errors?.find((e) => e.field === field)?.message;

/** Go API を呼び、結果を通信ログへ記録する。中断したリクエストは記録しない。 */
export async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const at = Date.now();
  const start = performance.now();
  const record = (status: number | null, response: unknown, serverMs: number | null = null) =>
    pushLog({ method, path, at, status, ms: performance.now() - start, serverMs, request: body, response });

  let res: Response;
  let text: string;
  try {
    res = await fetch(BASE + path, {
      method,
      signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]),
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    text = await res.text();
  } catch (e) {
    if (signal?.aborted) throw e;
    record(null, { error: "network" });
    throw new ApiError(0, "network", UNREACHABLE);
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
      : new ApiError(res.status, "network", UNREACHABLE);
  }
  return json as T;
}

/** ローカルAPIは数ミリ秒で返るため、処理中の表示が読める最短時間を確保する。 */
export async function withMinDuration<T>(p: Promise<T>, ms: number): Promise<T> {
  const [r] = await Promise.allSettled([p, new Promise((ok) => setTimeout(ok, ms))]);
  if (r.status === "rejected") throw r.reason;
  return r.value;
}
