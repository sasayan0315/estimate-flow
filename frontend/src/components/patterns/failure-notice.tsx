import { CloudAlert, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Failure } from "@/hooks/use-mutation";

/**
 * 保存や申請に失敗したときのお知らせ。閉じるか、次の操作をするまで消えない。
 * 自動で読み込み直さないのは、書きかけの内容を利用者が知らないうちに失わせないため。
 */
export function FailureNotice({
  failure: { error, retry },
  dirty = false,
  busy = false,
  onReload,
  onDismiss,
}: {
  failure: Failure;
  /** 未保存の内容があるか。あれば、残っていることと、読み込み直すと消えることを伝える */
  dirty?: boolean;
  busy?: boolean;
  /** 最新を読み込む。画面が古いことによる失敗（recovery が reload）のときだけボタンを出す */
  onReload?: () => void;
  onDismiss?: () => void;
}) {
  const reload = error.recovery === "reload" && onReload;
  return (
    <section
      role="alert"
      aria-label="処理できませんでした"
      className="flex flex-none animate-in flex-wrap items-center gap-x-3 gap-y-2 rounded-(--radius-card) border border-warn-border bg-warn-soft px-3.5 py-2 text-(length:--text-body) duration-200 fade-in"
    >
      <CloudAlert className="size-4 flex-none text-warn" />
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-(length:--text-data) font-semibold text-warn">{error.message}</p>
        {dirty && (
          <p>
            編集中の内容は、この画面に残っています。
            {reload && "最新を読み込むと消えるため、必要な部分は先に控えてください。"}
          </p>
        )}
      </div>
      {reload && (
        <Button variant="outline" onClick={onReload} loading={busy}>
          {!busy && <RotateCw />}
          {dirty ? "編集を破棄して最新を読み込む" : "最新を読み込む"}
        </Button>
      )}
      {error.recovery === "retry" && retry && (
        <Button variant="outline" onClick={retry} loading={busy}>
          {!busy && <RotateCw />}
          もう一度試す
        </Button>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="お知らせを閉じる"
          className="grid size-6 flex-none place-items-center rounded text-warn hover:bg-warn-border/30"
        >
          <X className="size-3.5" />
        </button>
      )}
    </section>
  );
}
