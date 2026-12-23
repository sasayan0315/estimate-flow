import { cn } from "@/lib/utils";

/**
 * 見出しつきのカード。中身が長いときは、カードの中だけがスクロールするように使う
 * （children 側に min-h-0 flex-1 overflow-y-auto を付ける）。
 */
export function SectionCard({
  title,
  label = title,
  meta,
  plain,
  children,
}: {
  title: string;
  /** 読み上げ用の名前。見出しより詳しくしたいときに渡す */
  label?: string;
  /** 見出しの右に並べる件数・補足・ボタン */
  meta?: React.ReactNode;
  /** 見出しの背景を白にする。すぐ下に色つきの表見出しが来るとき */
  plain?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className="panel flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div
        className={cn(
          "flex min-h-(--section-head-height) flex-none flex-wrap items-center gap-x-3 gap-y-1 px-(--space-card-x) py-1 text-(length:--text-body) whitespace-nowrap text-muted-foreground",
          !plain && "border-b bg-secondary",
        )}
      >
        <h2 className="text-(length:--text-heading) font-semibold text-foreground">{title}</h2>
        {meta}
      </div>
      {children}
    </section>
  );
}
