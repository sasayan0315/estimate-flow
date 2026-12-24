import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/** main は、編集中ならAIチャット、申請後なら承認ルート。 */
export type SideTab = "main" | "evidence";

/**
 * 編集画面の右ペインの枠。編集中のAIアシスタントと、申請後の承認ルートで共有する。
 * タブが見出しを兼ねる。根拠はどの状態でも見られるので、2つ目の位置を固定する。
 */
export function SidePanel({
  label,
  className,
  "data-tour": tour,
  tab,
  onTab,
  main,
  evidenceCount,
  children,
}: {
  /** 読み上げ用の名前 */
  label: string;
  className?: string;
  "data-tour"?: string;
  tab: SideTab;
  onTab: (t: SideTab) => void;
  /** 1つ目のタブの名前 */
  main: string;
  evidenceCount: number;
  children: React.ReactNode;
}) {
  const items = [
    { value: "main", label: main, count: null },
    { value: "evidence", label: "根拠・過去案件", count: evidenceCount },
  ];
  return (
    <aside
      id="side-panel"
      aria-label={label}
      data-tour={tour}
      className={cn("panel flex min-h-0 min-w-0 flex-col overflow-hidden", className)}
    >
      <Tabs value={tab} onValueChange={(v) => onTab(v as SideTab)} className="min-h-0 flex-1 gap-0">
        <TabsList className="grid h-[calc(var(--section-head-height)+4px)]! w-full flex-none grid-cols-2 rounded-none border-b bg-secondary p-0">
          {items.map(({ value, label: text, count }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-full gap-1.5 rounded-none border-0 px-1 text-(length:--text-data) font-semibold text-slate-600 transition hover:text-primary-strong focus-visible:-outline-offset-2 data-active:bg-card data-active:text-primary-strong data-active:shadow-none"
            >
              {text}
              {count !== null && <span className="font-normal">{count}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        {children}
      </Tabs>
    </aside>
  );
}
