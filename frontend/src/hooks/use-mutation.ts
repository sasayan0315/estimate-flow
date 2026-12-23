"use client";

import { useCallback, useRef, useState } from "react";
import { toApiError, withMinDuration, type ApiError } from "@/lib/api-client";

export interface Failure {
  error: ApiError;
  /** 同じ操作をもう一度行う。渡さなければ「もう一度試す」は出ない */
  retry?: () => void;
}

interface RunOptions {
  /** 処理中の表示を読める長さ。ローカルのAPIは数ミリ秒で返るため */
  minMs?: number;
  retry?: () => void;
  /** 画面固有の失敗（入力欄への対応付けなど）を先に処理する。処理したら true を返す */
  onError?: (e: ApiError) => boolean;
}

/**
 * 保存・申請などの更新。二重送信の防止と、失敗の受け止めをまとめて受け持つ。
 *
 *   const { run, busy, failure, dismiss } = useMutation();
 *   const res = await run(() => api.save(id, version, draft), { retry: save });
 *   if (res) setSaved(res);
 *
 * - 失敗したら null を返し、failure に入れる。画面はそれを FailureNotice に渡す。
 *   入力中の値には触れないので、通信断や競合で編集内容が消えることはない。
 * - 実行中にもう一度呼ぶと何もせず null を返す。同じ version を2回送って、自分の操作と競合するのを防ぐ。
 */
export function useMutation() {
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = useCallback(async <T>(call: () => Promise<T>, options: RunOptions = {}): Promise<T | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      return await withMinDuration(call(), options.minMs ?? 400);
    } catch (e) {
      const error = toApiError(e);
      if (!options.onError?.(error)) setFailure({ error, retry: options.retry });
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  const dismiss = useCallback(() => setFailure(null), []);
  return { run, busy, failure, dismiss };
}
