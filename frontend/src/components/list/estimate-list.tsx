"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { WelcomeCard } from "@/components/app/welcome-card";
import { EstimateStatusBadge } from "@/components/estimate/badges";
import { ListConditions } from "@/components/list/list-conditions";
import { ListPager } from "@/components/list/list-pager";
import { MarginBar } from "@/components/patterns/margin-bar";
import { PageHeader } from "@/components/patterns/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/patterns/page-state";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks/use-api-query";
import { api } from "@/lib/api";
import { showDateTime } from "@/lib/dates";
import { marginTone, STATUS_LABEL, STATUSES } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import { DEFAULT_FILTER, listFilterStore, syncFilterFromUrl, toQuery, updateFilter } from "@/lib/list-filter";
import type { EstimateSummary, Status } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS: ("" | Status)[] = ["", ...STATUSES];

export function EstimateListView() {
  const router = useRouter();
  const filter = listFilterStore.use();
  const url = useSearchParams();
  const [detailOpen, setDetailOpen] = useState(false);
  const { q, status, sort } = filter;

  useEffect(syncFilterFromUrl, [url]);

  // 文字の入力中は、1文字ごとに送らず打ち終わりを待つ。
  const query = toQuery(filter, true);
  const { data, error, reload } = useApiQuery(query, (signal) => api.list(query, signal), { delayMs: q ? 200 : 0 });

  const items = data?.items;
  const conditions = (filter.minAmount !== null || filter.maxAmount !== null ? 1 : 0) + (filter.assignee ? 1 : 0);

  // 見出しでの並べ替え。初めて選んだ列は大きい順・新しい順から始める。
  const th = (key: string, label: string, className?: string) => {
    const dir = sort === key ? "ascending" : sort === `-${key}` ? "descending" : undefined;
    return (
      <th className={className} aria-sort={dir}>
        <button
          type="button"
          className="hover:text-primary hover:underline"
          onClick={() => updateFilter({ sort: dir === "descending" ? key : `-${key}` })}
        >
          {label}
          {dir && (
            <span aria-hidden className="ml-0.5 text-[9px]">
              {dir === "ascending" ? "▲" : "▼"}
            </span>
          )}
        </button>
      </th>
    );
  };

  return (
    <main className="flex min-h-full flex-col lg:h-full">
      <PageHeader
        title="見積一覧"
        className="flex flex-wrap items-center gap-x-5 gap-y-2"
        below={detailOpen && <ListConditions filter={filter} />}
      >
        <div role="group" aria-label="ステータスで絞り込み" className="flex flex-wrap gap-1.5">
          {TABS.map((s) => (
            <button
              key={s || "all"}
              type="button"
              aria-pressed={status === s}
              onClick={() => updateFilter({ status: s })}
              className="group flex h-(--control-height) items-center gap-1.5 rounded-full border border-[#94a3b8] bg-card pr-1.5 pl-3 text-(length:--text-data) whitespace-nowrap text-slate-700 shadow-btn transition hover:border-primary hover:bg-accent hover:text-primary-strong active:scale-[0.98] aria-pressed:border-primary aria-pressed:bg-selected aria-pressed:font-bold aria-pressed:text-selected-foreground aria-pressed:ring-1 aria-pressed:ring-primary"
            >
              {s ? STATUS_LABEL[s] : "すべて"}
              <small className="min-w-5 rounded-full bg-slate-200 px-1.5 text-center text-(length:--text-caption) leading-[18px] font-semibold text-slate-700 group-aria-pressed:bg-primary group-aria-pressed:text-white">
                {data?.statusCounts[s || "all"] ?? "–"}
              </small>
            </button>
          ))}
        </div>
        <label className="ml-auto flex h-(--control-height) w-72 items-center gap-1.5 rounded-(--radius-control) border border-input bg-card px-2.5 text-muted-foreground shadow-[inset_0_1px_2px_rgb(15_23_42/.08)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 hover:border-primary max-sm:w-auto max-sm:min-w-0 max-sm:flex-1">
          <Search className="size-3.5 flex-none" />
          <input
            value={q}
            onChange={(e) => updateFilter({ q: e.target.value })}
            aria-label="見積を検索"
            placeholder="案件名・取引先・担当・番号で検索"
            className="min-w-0 flex-1 bg-transparent text-(length:--text-data) text-foreground outline-none placeholder:text-[#6b7a8f]"
          />
          {q && (
            <button type="button" onClick={() => updateFilter({ q: "" })} aria-label="検索文字を消す">
              <X className="size-3.5" />
            </button>
          )}
        </label>
        <button
          type="button"
          aria-expanded={detailOpen}
          aria-controls="list-detail"
          onClick={() => setDetailOpen(!detailOpen)}
          className="-ml-3 flex h-(--control-height) flex-none items-center gap-1 rounded-(--radius-control) border border-input bg-card px-2.5 text-(length:--text-data) whitespace-nowrap text-slate-700 shadow-btn transition hover:border-primary hover:bg-accent hover:text-primary-strong aria-expanded:border-primary aria-expanded:bg-accent aria-expanded:text-primary-strong"
        >
          詳細条件
          {conditions > 0 && (
            <span
              aria-label={`${conditions}件適用中`}
              className="min-w-[18px] rounded-full bg-primary px-1 text-center text-[11px] leading-[18px] font-semibold text-white"
            >
              {conditions}
            </span>
          )}
          <ChevronDown className={cn("size-3.5 transition-transform", detailOpen && "rotate-180")} />
        </button>
      </PageHeader>

      <div className="page flex min-h-0 flex-1 flex-col">
        <WelcomeCard />

        <div className="panel mx-(--space-page) mt-(--space-gap) min-h-0 flex-1 overflow-auto">
          {error ? (
            <ErrorState title="一覧を読み込めませんでした" message={error.message} onRetry={reload} />
          ) : !items ? (
            <LoadingState />
          ) : items.length === 0 ? (
            <EmptyState message="条件に合う見積はありません。">
              <Button variant="link" onClick={() => updateFilter({ ...DEFAULT_FILTER, perPage: filter.perPage })}>
                検索条件をクリア
              </Button>
            </EmptyState>
          ) : (
            <table className="list-table">
              <thead>
                <tr>
                  {th("id", "見積番号")}
                  <th>案件名</th>
                  <th>取引先</th>
                  <th className="hidden xl:table-cell">担当</th>
                  {th("subtotal", "見積金額（税抜）", "num")}
                  {th("margin", "粗利率", "num")}
                  <th className="max-[1100px]:hidden">AI活用</th>
                  {th("updatedAt", "更新", "max-[1024px]:hidden")}
                  <th>ステータス</th>
                  <th aria-label="開く" />
                </tr>
              </thead>
              <tbody>
                {items.map((e) => (
                  <Row key={e.id} e={e} onOpen={() => router.push(`/estimates/${e.id}`)} />
                ))}
              </tbody>
            </table>
          )}
        </div>
        {data && !error && <ListPager data={data} />}
      </div>
    </main>
  );
}

function Row({ e, onOpen }: { e: EstimateSummary; onOpen: () => void }) {
  const m = e.margin;
  return (
    <tr onClick={(ev) => !(ev.target as HTMLElement).closest("a") && onOpen()}>
      <td className="c-id">{e.id}</td>
      <td className="c-title w-[34%] max-w-0 truncate">
        <Link
          href={`/estimates/${e.id}`}
          prefetch={false}
          title={e.title}
          className="font-semibold text-primary-strong hover:underline hover:underline-offset-3"
        >
          {e.title}
        </Link>
      </td>
      <td className="c-customer">{e.customerName}</td>
      <td className="hide-sp hidden xl:table-cell">{e.assigneeName}</td>
      <td className="num font-semibold">
        <span className="sm:hidden">¥</span>
        {yen(e.subtotal)}
      </td>
      <td className="num hide-sp">
        <MarginBar margin={m} className="mr-2 h-1 w-11 align-middle max-[1024px]:hidden" />
        <span className={cn(marginTone(m) === "bad" && "font-semibold text-destructive")}>{pct(m)}</span>
      </td>
      <td className="hide-sp max-[1100px]:hidden">
        {e.aiLineCount ? (
          <span className="bd border-transparent!" data-kind="ai">
            AI {e.aiLineCount}行
          </span>
        ) : (
          <span className="text-muted-foreground">なし</span>
        )}
        {e.checkCount > 0 && (
          <span className="bd ml-1 border-transparent!" data-kind="check">
            要確認 {e.checkCount}
          </span>
        )}
      </td>
      <td className="hide-sp max-[1024px]:hidden">{showDateTime(e.updatedAt)}</td>
      <td className="c-status">
        <EstimateStatusBadge status={e.status} />
      </td>
      <td className="hide-sp w-8 pl-0!">
        <ChevronRight className="size-3 text-slate-500" />
      </td>
    </tr>
  );
}
