import { createStore } from "@/lib/store";

export interface ApiLogEntry {
  id: number;
  at: number;
  method: string;
  path: string;
  /** null は接続できなかったリクエスト */
  status: number | null;
  /** 画面から見た往復時間 */
  ms: number;
  /** Go 側の処理時間（Server-Timing） */
  serverMs: number | null;
  request: unknown;
  response: unknown;
}

const LIMIT = 50;
let nextId = 1;

export const apiLog = createStore<ApiLogEntry[]>([]);

export function pushLog(e: Omit<ApiLogEntry, "id">) {
  apiLog.set((prev) => [{ ...e, id: nextId++ }, ...prev].slice(0, LIMIT));
}
