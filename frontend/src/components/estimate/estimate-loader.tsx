"use client";

import Link from "next/link";
import { useState } from "react";
import { EstimateEditor } from "@/components/estimate/estimate-editor";
import { ErrorState, LoadingState } from "@/components/patterns/page-state";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks/use-api-query";
import { api } from "@/lib/api";
import type { ApiError } from "@/lib/api-client";
import { resetStore, SAMPLE_ID } from "@/lib/app-state";
import type { Estimate } from "@/lib/types";

/** 案件の切り替えとデモ初期化のたびに、編集状態ごと作り直す。 */
export function EstimateLoader({ id }: { id: string }) {
  const reset = resetStore.use();
  return <Load key={`${id}:${reset}`} id={id} />;
}

function Load({ id }: { id: string }) {
  const first = useApiQuery(id, (signal) => api.get(id, signal));
  // 編集画面が読み込み直した結果。n を key にして、同じ版でも編集状態を作り直す。
  const [reloaded, setReloaded] = useState<{ n: number; estimate?: Estimate; error?: ApiError } | null>(null);
  const estimate = reloaded ? reloaded.estimate : first.data;
  const error = reloaded ? reloaded.error : first.error;

  if (error) {
    const gone = error.status === 404;
    return (
      <div className="panel mx-auto mt-16 w-[min(440px,calc(100%-24px))]">
        <ErrorState
          title={gone ? `見積 ${id} は見つかりません` : "見積を読み込めませんでした"}
          message={gone ? "デモ初期化で消えた可能性があります。" : error.message}
          onRetry={gone ? undefined : first.reload}
        >
          <Button variant="outline" asChild>
            <Link href="/estimates">見積一覧へ</Link>
          </Button>
          {gone && (
            <Button asChild>
              <Link href={`/estimates/${SAMPLE_ID}`}>サンプル案件を開く</Link>
            </Button>
          )}
        </ErrorState>
      </div>
    );
  }
  if (!estimate) return <LoadingState />;
  return (
    <EstimateEditor
      key={reloaded?.n ?? 0}
      initial={estimate}
      onReloaded={(latest) => setReloaded((r) => ({ n: (r?.n ?? 0) + 1, estimate: latest }))}
      onGone={(e) => setReloaded((r) => ({ n: (r?.n ?? 0) + 1, error: e }))}
    />
  );
}
