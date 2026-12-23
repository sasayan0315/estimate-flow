"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Search, X } from "lucide-react";
import { StatusBadge } from "@/components/estimate/badges";
import { WelcomeCard } from "@/components/app/welcome-card";
import { ListConditions } from "@/components/list/list-conditions";
import { ListPager } from "@/components/list/list-pager";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { resetStore } from "@/lib/app-state";
import { MARGIN_TARGET, MARGIN_THRESHOLD, STATUS_LABEL, STATUSES } from "@/lib/estimate";
import { showDateTime } from "@/lib/dates";
import { DEFAULT_FILTER, listFilterStore, syncFilterFromUrl, toQuery, updateFilter } from "@/lib/list-filter";
import { pct, yen } from "@/lib/format";
import type { EstimateList, EstimateSummary, Status } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS: ("" | Status)[] = ["", ...STATUSES];

export function EstimateListView() {
  const router = useRouter();
  const reset = resetStore.use();
  const filter = listFilterStore.use();
  const url = useSearchParams();
  const [data, setData] = useState<EstimateList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const query = toQuery(filter, true);
  const { q, status, sort } = filter;

  useEffect(syncFilterFromUrl, [url]);

  // 入力のたびに送らず、打ち終わりを待って検索する。古い検索は中断する。
  useEffect(() => {
    const ctl = new AbortController();
    const timer = setTimeout(
      () => {
        api.list(query, ctl.signal).then(
          (r) => {
            setData(r);
            setError(null);
          },
          (e) => !ctl.signal.aborted && setError((e as ApiError).message),
        );
      },
      q ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [query, q, reset, attempt]);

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
      <h1 className="sr-only">見積一覧</h1>
      <div className="flex-none border-b bg-card">
        <div className="page flex flex-wrap items-center gap-x-5 gap-y-2 px-(--gut) py-2">
          <div role="group" aria-label="ステータスで絞り込み" className="flex flex-wrap gap-1.5">
            {TABS.map((s) => (
              <button
                key={s || "all"}
                type="button"
                aria-pressed={status === s}
                onClick={() => updateFilter({ status: s })}
                className="group flex h-(--h-btn) items-center gap-1.5 rounded-full border border-[#94a3b8] bg-card pr-1.5 pl-3 text-(length:--t-m) whitespace-nowrap text-slate-700 shadow-btn transition hover:border-primary hover:bg-accent hover:text-primary-strong active:scale-[0.98] aria-pressed:border-primary aria-pressed:bg-[#cfe3fb] aria-pressed:font-bold aria-pressed:text-[#003e7e] aria-pressed:ring-1 aria-pressed:ring-primary"
              >
                {s ? STATUS_LABEL[s] : "すべて"}
                <small className="min-w-5 rounded-full bg-slate-200 px-1.5 text-center text-(length:--t-xs) leading-[18px] font-semibold text-slate-700 group-aria-pressed:bg-primary group-aria-pressed:text-white">
                  {data?.statusCounts[s || "all"] ?? "–"}
                </small>
              </button>
            ))}
          </div>
          <label className="ml-auto flex h-(--h-btn) w-72 items-center gap-1.5 rounded-(--r-c) border border-input bg-card px-2.5 text-muted-foreground shadow-[inset_0_1px_2px_rgb(15_23_42/.08)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 hover:border-primary max-sm:w-auto max-sm:min-w-0 max-sm:flex-1">
            <Search className="size-3.5 flex-none" />
            <input
              value={q}
              onChange={(e) => updateFilter({ q: e.target.value })}
              aria-label="見積を検索"
              placeholder="案件名・取引先・担当・番号で検索"
              className="min-w-0 flex-1 bg-transparent text-(length:--t-m) text-foreground outline-none placeholder:text-[#6b7a8f]"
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
            className="-ml-3 flex h-(--h-btn) flex-none items-center gap-1 rounded-(--r-c) border border-input bg-card px-2.5 text-(length:--t-m) whitespace-nowrap text-slate-700 shadow-btn transition hover:border-primary hover:bg-accent hover:text-primary-strong aria-expanded:border-primary aria-expanded:bg-accent aria-expanded:text-primary-strong"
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
        </div>
        {detailOpen && <ListConditions filter={filter} />}
      </div>

      <div className="page flex min-h-0 flex-1 flex-col">
        <WelcomeCard />

        <div className="panel mx-(--gut) mt-(--gap) min-h-0 flex-1 overflow-auto">
          {error ? (
            <div className="px-4 py-16 text-center">
              <p className="font-semibold">一覧を読み込めませんでした</p>
              <p className="mt-1 mb-3 text-muted-foreground">{error}</p>
              <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                再読み込み
              </Button>
            </div>
          ) : !items ? (
            <p role="status" className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              読み込んでいます
            </p>
          ) : items.length === 0 ? (
            <div className="px-4 py-16 text-center text-muted-foreground">
              <p>条件に合う見積はありません。</p>
              <Button variant="link" onClick={() => updateFilter({ ...DEFAULT_FILTER, perPage: filter.perPage })}>
                検索条件をクリア
              </Button>
            </div>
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
  const color =
    m === null ? "" : m >= MARGIN_TARGET ? "bg-[#1d9a73]" : m < MARGIN_THRESHOLD ? "bg-destructive" : "bg-[#d9962b]";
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
        <span
          aria-hidden
          className="relative mr-2 inline-block max-[1024px]:hidden h-1 w-11 overflow-hidden rounded-full bg-[#e9eef4] align-middle"
        >
          <span
            className={cn("absolute inset-y-0 left-0", color)}
            style={{ width: `${Math.max(0, Math.min(100, (m ?? 0) * 200))}%` }}
          />
        </span>
        <span className={cn(m !== null && m < MARGIN_THRESHOLD && "font-semibold text-destructive")}>{pct(m)}</span>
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
        <StatusBadge status={e.status} />
      </td>
      <td className="hide-sp w-8 pl-0!">
        <ChevronRight className="size-3 text-slate-500" />
      </td>
    </tr>
  );
}
