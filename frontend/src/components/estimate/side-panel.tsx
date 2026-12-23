import type { LucideIcon } from "lucide-react";
import { FileSearch } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/** main は、編集中ならAIチャット、申請後なら承認ルート。 */
export type SideTab = "main" | "evidence";

/** 根拠はどの状態でも見られるので、2つ目の位置を固定する。 */
function SideTabs({
  tab,
  onTab,
  main,
  evidenceCount,
  children,
}: {
  tab: SideTab;
  onTab: (t: SideTab) => void;
  main: { label: string; icon: LucideIcon };
  evidenceCount: number;
  children: React.ReactNode;
}) {
  const items = [
    { value: "main", ...main, count: null },
    { value: "evidence", label: "根拠・過去案件", icon: FileSearch, count: evidenceCount },
  ];
  return (
    <Tabs value={tab} onValueChange={(v) => onTab(v as SideTab)} className="min-h-0 flex-1 gap-0">
      <div className="flex-none border-b border-assist-line px-3.5 py-2">
        <TabsList className="grid h-[calc(var(--control-height)+4px)]! w-full grid-cols-2 rounded-lg bg-[#d6e2f5] p-[3px]">
          {items.map(({ value, label, icon: Icon, count }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="group h-full gap-1.5 rounded-md px-1 text-(length:--text-data) font-semibold text-[#3d4f6b] transition hover:text-primary-strong data-active:bg-white data-active:text-primary-strong data-active:shadow"
            >
              <Icon className="size-3.5" />
              {label}
              {count !== null && (
                <span className="min-w-5 rounded-full bg-[#8fa3c2] px-1.5 text-center text-(length:--text-caption) leading-[17px] text-white group-data-active:bg-primary">
                  {count}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {children}
    </Tabs>
  );
}

/** 編集画面の右ペインの枠。編集中のAIアシスタントと、申請後の承認ルートで共有する。 */
export function SidePanel({
  label,
  title,
  icon: Icon,
  iconClass,
  status,
  className,
  "data-tour": tour,
  ...tabs
}: {
  /** 読み上げ用の名前 */
  label: string;
  title: string;
  icon: LucideIcon;
  iconClass: string;
  /** 見出しの右端 */
  status: React.ReactNode;
  className?: string;
  "data-tour"?: string;
} & React.ComponentProps<typeof SideTabs>) {
  return (
    <aside
      id="side-panel"
      aria-label={label}
      data-tour={tour}
      className={cn(
        "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-(--radius-card) border border-assist-border bg-assist shadow-card",
        className,
      )}
    >
      <div className="flex h-[calc(var(--section-head-height)+4px)] flex-none items-center gap-2 border-b border-assist-border bg-assist-head px-3.5 font-semibold whitespace-nowrap">
        <span className={cn("grid size-[22px] place-items-center rounded-md text-white", iconClass)}>
          <Icon className="size-3.5" />
        </span>
        {title}
        <span className="ml-auto text-(length:--text-note) font-normal">{status}</span>
      </div>
      <SideTabs {...tabs} />
    </aside>
  );
}
