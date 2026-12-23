import type { LucideIcon } from "lucide-react";
import { FileSearch } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** main は、編集中ならAIチャット、申請後なら承認ルート。 */
export type SideTab = "main" | "evidence";

/** 右ペインの切り替え。根拠はどの状態でも見られるので、2つ目の位置を固定する。 */
export function SideTabs({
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
      <div className="flex-none border-b border-[#c9d7ec] px-3.5 py-2">
        <TabsList className="grid h-[calc(var(--h-btn)+4px)]! w-full grid-cols-2 rounded-lg bg-[#d6e2f5] p-[3px]">
          {items.map(({ value, label, icon: Icon, count }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="group h-full gap-1.5 rounded-md px-1 text-(length:--t-m) font-semibold text-[#3d4f6b] transition hover:text-primary-strong data-active:bg-white data-active:text-primary-strong data-active:shadow"
            >
              <Icon className="size-3.5" />
              {label}
              {count !== null && (
                <span className="min-w-5 rounded-full bg-[#8fa3c2] px-1.5 text-center text-(length:--t-xs) leading-[17px] text-white group-data-active:bg-primary">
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
