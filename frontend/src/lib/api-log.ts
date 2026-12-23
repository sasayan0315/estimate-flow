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

/** 応答の本文も持つため、古いものから捨ててメモリの増え続けを防ぐ。 */
const LIMIT = 50;
let nextId = 1;

/**
 * 画面の「API Log」に出す通信記録。表示用の作り物ではなく、api.ts の request が
 * 実際の fetch の前後で記録する。
 */
export const apiLog = createStore<ApiLogEntry[]>([]);

export function pushLog(e: Omit<ApiLogEntry, "id">) {
  apiLog.set((prev) => [{ ...e, id: nextId++ }, ...prev].slice(0, LIMIT));
}
