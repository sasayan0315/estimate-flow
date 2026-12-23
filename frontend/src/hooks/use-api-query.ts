"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { toApiError, type ApiError } from "@/lib/api-client";
import { resetStore } from "@/lib/app-state";

/**
 * 画面を開いたときの読み込み。中断・エラー・再読み込み・デモ初期化への追従をまとめて受け持つ。
 *
 *   const { data, error, reload } = useApiQuery(query, (signal) => api.list(query, signal));
 *
 * - key が変わると取り直す。前の取得は中断するので、遅れて届いた古い結果が新しい結果を上書きしない。
 * - 取り直している間は前の data を残す。条件を変えるたびに画面が空になるのを避けるため。
 * - 更新（POST / PUT）には使わない。そちらは useMutation を使う。
 */
export function useApiQuery<T>(key: unknown, fetch: (signal: AbortSignal) => Promise<T>, { delayMs = 0 } = {}) {
  const reset = resetStore.use();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  // key だけを取り直しの合図にする。呼び出し側は fetch を useCallback で包まなくてよい。
  const load = useEffectEvent(fetch);
  const delay = useEffectEvent(() => delayMs);

  useEffect(() => {
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      load(ctl.signal).then(
        (d) => {
          if (ctl.signal.aborted) return;
          setData(d);
          setError(null);
        },
        (e) => !ctl.signal.aborted && setError(toApiError(e)),
      );
    }, delay());
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [key, reset, attempt]);

  const reload = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);
  return { data, error, reload };
}
