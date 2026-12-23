"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { EstimateEditor } from "@/components/estimate/estimate-editor";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { resetStore, SAMPLE_ID } from "@/lib/app-state";
import type { Estimate } from "@/lib/types";

/** 案件の切り替えとデモ初期化のたびに、編集状態ごと作り直す。 */
export function EstimateLoader({ id }: { id: string }) {
  const reset = resetStore.use();
  return <Load key={`${id}:${reset}`} id={id} />;
}

function Load({ id }: { id: string }) {
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctl = new AbortController();
    api.get(id, ctl.signal).then(
      (e) => {
        setEstimate(e);
      },
      (e) => !ctl.signal.aborted && setError(e as ApiError),
    );
    return () => ctl.abort();
  }, [id, attempt]);

  if (estimate) return <EstimateEditor initial={estimate} />;
  if (error) {
    return (
      <div className="panel mx-auto mt-16 w-[min(440px,calc(100%-24px))] p-6 text-center">
        <p className="font-semibold">
          {error.status === 404 ? `見積 ${id} は見つかりません` : "見積を読み込めませんでした"}
        </p>
        <p className="mt-1 text-muted-foreground">
          {error.status === 404 ? "デモ初期化で消えた可能性があります。" : error.message}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/estimates">見積一覧へ</Link>
          </Button>
          {error.status === 404 ? (
            <Button asChild>
              <Link href={`/estimates/${SAMPLE_ID}`}>サンプル案件を開く</Link>
            </Button>
          ) : (
            <Button
              onClick={() => {
                setError(null);
                setAttempt((n) => n + 1);
              }}
            >
              再読み込み
            </Button>
          )}
        </div>
      </div>
    );
  }
  return (
    <p role="status" className="flex h-60 items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      読み込んでいます
    </p>
  );
}
