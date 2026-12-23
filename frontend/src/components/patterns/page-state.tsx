import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

// 読み込み中・失敗・0件の表示。どの画面でも同じ見た目と言い回しにする。

export function LoadingState() {
  return (
    <p role="status" className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      読み込んでいます
    </p>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
  children,
}: {
  title: string;
  message: string;
  /** 渡すと「再読み込み」を出す。読み直しても直らない失敗では渡さない */
  onRetry?: () => void;
  /** ほかの行き先など */
  children?: React.ReactNode;
}) {
  return (
    <div role="alert" className="px-4 py-16 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-muted-foreground">{message}</p>
      <div className="mt-3 flex justify-center gap-2">
        {children}
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            再読み込み
          </Button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div className="px-4 py-10 text-center text-muted-foreground">
      <p>{message}</p>
      {children}
    </div>
  );
}
