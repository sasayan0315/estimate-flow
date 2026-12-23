import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { yen } from "@/lib/format";
import { PER_PAGE, updateFilter } from "@/lib/list-filter";
import type { EstimateList } from "@/lib/types";

const pageButton =
  "flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-md border border-input bg-card px-1.5 text-(length:--t-m) whitespace-nowrap text-slate-700 shadow-btn transition hover:border-primary hover:bg-accent hover:text-primary-strong disabled:pointer-events-none disabled:text-slate-400 disabled:shadow-none aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-white";

/** 一覧の下端。件数の範囲、ページ送り、条件に合う全件の合計。見積は最大50件なので、ページ番号は省略しない。 */
export function ListPager({ data: d }: { data: EstimateList }) {
  const from = (d.page - 1) * d.perPage + 1;
  const go = (page: number) => updateFilter({ page });
  return (
    <div className="mx-(--gut) mb-(--gut) flex flex-none flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-(length:--t-b) text-muted-foreground">
      <span data-testid="range" className="text-(length:--t-m) text-foreground">
        {d.total === 0 ? "0件" : `${from}〜${from + d.items.length - 1}件 / 全${d.total}件`}
      </span>
      <Select value={String(d.perPage)} onValueChange={(v) => updateFilter({ perPage: Number(v) })}>
        <SelectTrigger asUnstyled className="field w-20 justify-between" aria-label="1ページの件数">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="min-w-20">
          {PER_PAGE.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n}件
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <nav aria-label="ページ送り" className="flex items-center gap-1">
        <button type="button" className={pageButton} disabled={d.page === 1} onClick={() => go(d.page - 1)}>
          <ChevronLeft className="size-3.5" />
          前へ
        </button>
        {Array.from({ length: d.totalPages }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            className={pageButton}
            aria-label={`${n}ページ目`}
            aria-current={n === d.page ? "page" : undefined}
            onClick={() => go(n)}
          >
            {n}
          </button>
        ))}
        <button type="button" className={pageButton} disabled={d.page === d.totalPages} onClick={() => go(d.page + 1)}>
          次へ
          <ChevronRight className="size-3.5" />
        </button>
      </nav>
      <span className="ml-auto px-(--px)">
        合計（税抜）<b className="ml-1.5 text-[15px] text-foreground">¥{yen(d.subtotalSum)}</b>
      </span>
    </div>
  );
}
