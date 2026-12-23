"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, CircleAlert, Clock, Loader2, UserRoundCheck } from "lucide-react";
import { WelcomeCard } from "@/components/app/welcome-card";
import { StatusBadge } from "@/components/estimate/badges";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { resetStore } from "@/lib/app-state";
import { showDate, showDateTime } from "@/lib/dates";
import { MARGIN_TARGET, MARGIN_THRESHOLD } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import type { AttentionItem, Dashboard, WaitingItem } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 全案件の状況。集計はすべて Go 側で行い、画面は並べるだけにする。 */
export function DashboardView() {
  const reset = resetStore.use();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctl = new AbortController();
    api.dashboard(ctl.signal).then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e) => !ctl.signal.aborted && setError((e as ApiError).message),
    );
    return () => ctl.abort();
  }, [reset, attempt]);

  return (
    <main className="flex min-h-full flex-col lg:h-full lg:min-h-[600px] lg:in-data-[density=relaxed]:min-h-[760px]">
      <h1 className="sr-only">ダッシュボード</h1>
      <div className="page flex min-h-0 flex-1 flex-col pb-(--gut)">
        <WelcomeCard />
        {error ? (
          <div className="panel mx-(--gut) mt-(--gap) px-4 py-16 text-center">
            <p className="font-semibold">ダッシュボードを読み込めませんでした</p>
            <p className="mt-1 mb-3 text-muted-foreground">{error}</p>
            <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
              再読み込み
            </Button>
          </div>
        ) : !data ? (
          <p role="status" className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            読み込んでいます
          </p>
        ) : (
          <>
            <Summary data={data} />
            <Pipeline stages={data.pipeline} />
            <div className="mx-(--gut) mt-(--gap) grid min-h-0 flex-1 gap-(--gap) lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
              <TodoList
                title="承認待ち"
                count={data.waiting.length}
                note="長く待っている順"
                empty="承認待ちの見積はありません。"
              >
                {data.waiting.map((w) => (
                  <Waiting key={w.id} item={w} />
                ))}
              </TodoList>
              <TodoList
                title="要確認・期限間近"
                count={data.attention.length}
                note="有効期限の近い順"
                empty="対応が必要な見積はありません。"
              >
                {data.attention.map((a) => (
                  <Attention key={a.id} item={a} />
                ))}
              </TodoList>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Summary({ data: d }: { data: Dashboard }) {
  const m = d.monthMargin;
  const month = `${Number(d.month.slice(5))}月`;
  const checks = d.attention.filter((a) => a.checkCount > 0).length;
  const expiring = d.attention.filter((a) => a.expiring).length;
  const director = d.waiting.filter((w) => w.stepNo > 2).length;
  return (
    <section
      aria-label="サマリー"
      className="panel mx-(--gut) mt-(--gap) grid flex-none grid-cols-2 *:border-line lg:grid-cols-4 [&>*:nth-child(even)]:border-l max-lg:[&>*:nth-child(n+3)]:border-t lg:[&>*+*]:border-l"
    >
      <Kpi label={`今月の見積総額（${month}・税抜）`} note={`${d.monthCount}件`}>
        <small className="mr-0.5 text-(length:--t-b) font-normal text-muted-foreground">¥</small>
        {yen(d.monthTotal)}
      </Kpi>
      <Kpi
        label="今月の平均粗利率"
        note={`目標 ${MARGIN_TARGET * 100}%`}
        className={cn(
          m !== null && (m >= MARGIN_TARGET ? "text-good" : m < MARGIN_THRESHOLD ? "text-destructive" : "text-warn"),
        )}
      >
        {pct(m)}
      </Kpi>
      <Kpi label="承認待ち" note={director ? `うち事業部長 ${director}件` : ""}>
        {d.waiting.length}
        <Unit />
      </Kpi>
      <Kpi label="要確認・期限間近" note={`要確認 ${checks}・期限${d.expiringDays}日以内 ${expiring}`}>
        {d.attention.length}
        <Unit />
      </Kpi>
    </section>
  );
}

const Unit = () => <small className="ml-0.5 text-(length:--t-b) font-normal text-muted-foreground">件</small>;

function Kpi({
  label,
  note,
  className,
  children,
}: {
  label: string;
  note: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 px-(--px) py-(--py-kpi)">
      <div className="flex flex-wrap justify-between gap-x-2 text-(length:--t-s) text-muted-foreground">
        <span>{label}</span>
        <span>{note}</span>
      </div>
      <div className={cn("text-(length:--t-kpi1) leading-[1.3] font-semibold whitespace-nowrap", className)}>
        {children}
      </div>
    </div>
  );
}

/** ステータス別の件数と金額。棒の長さは最も金額の大きい段階を基準にする。 */
function Pipeline({ stages }: { stages: Dashboard["pipeline"] }) {
  const top = Math.max(1, ...stages.map((s) => s.subtotal));
  return (
    <section aria-label="ステータス別の件数と金額" className="panel mx-(--gut) mt-(--gap) flex-none overflow-hidden">
      <ol className="grid sm:grid-cols-5">
        {stages.map((s, i) => (
          <li
            key={s.status}
            className="relative border-line not-first:border-t sm:not-first:border-t-0 sm:not-first:border-l"
          >
            <Link
              href={`/estimates?status=${s.status}`}
              prefetch={false}
              title="この状態の見積を一覧で見る"
              className="group block px-(--px) py-(--py-sec) transition-colors hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="flex items-center justify-between gap-2">
                <StatusBadge status={s.status} />
                <ChevronRight
                  aria-hidden
                  className="size-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </span>
              <span className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="text-(length:--t-kpi) leading-tight font-semibold">
                  {s.count}
                  <Unit />
                </span>
                <span className="text-(length:--t-m) font-semibold text-slate-700">¥{yen(s.subtotal)}</span>
              </span>
              <span aria-hidden className="mt-1.5 block h-1.5 rounded-full bg-[#e9eef4]">
                <span
                  className={cn("block h-full rounded-full", BAR[i])}
                  style={{ width: `${(s.subtotal / top) * 100}%` }}
                />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
const BAR = ["bg-slate-400", "bg-ai", "bg-[#d9962b]", "bg-primary", "bg-[#1d9a73]"];

function TodoList({
  title,
  count,
  note,
  empty,
  children,
}: {
  title: string;
  count: number;
  note: string;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="panel flex min-h-0 min-w-0 flex-col overflow-hidden">
      <h2 className="flex h-(--h-bar) flex-none items-center gap-2 border-b bg-[#eef2f7] px-(--px) text-(length:--t-l) font-semibold">
        {title}
        <span className="rounded-full bg-slate-600 px-1.5 text-(length:--t-xs) leading-[18px] text-white">{count}</span>
        <span className="ml-auto text-(length:--t-s) font-normal text-muted-foreground">{note}</span>
      </h2>
      {count === 0 ? (
        <p className="px-4 py-10 text-center text-muted-foreground">{empty}</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">{children}</ul>
      )}
    </section>
  );
}

function Item({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={`/estimates/${id}`}
        prefetch={false}
        className="group flex items-center gap-3 px-(--px) py-(--py-sec) transition-colors hover:bg-accent focus-visible:-outline-offset-2"
      >
        <span className="flex min-w-0 flex-1 gap-x-3 gap-y-1 max-sm:flex-col sm:items-center">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-(length:--t-m) font-semibold text-primary-strong group-hover:underline">
              {title}
            </span>
            <span className="block truncate text-(length:--t-s) text-muted-foreground">{sub}</span>
          </span>
          <span className="flex flex-none flex-col items-end gap-0.5 text-(length:--t-s) max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2">
            {children}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-3.5 flex-none text-slate-400 group-hover:text-primary" />
      </Link>
    </li>
  );
}

function Waiting({ item: w }: { item: WaitingItem }) {
  return (
    <Item id={w.id} title={w.title} sub={`${w.id}・¥${yen(w.subtotal)}・${w.customerName}`}>
      <span className="inline-flex items-center gap-1 font-semibold text-warn">
        <UserRoundCheck aria-hidden className="size-3.5" />
        {w.role} {w.person}
      </span>
      <span className="text-muted-foreground">
        {w.stepLabel}（{w.stepNo}/{w.stepCount}）・{showDateTime(w.since)}から
      </span>
    </Item>
  );
}

function Attention({ item: a }: { item: AttentionItem }) {
  return (
    <Item id={a.id} title={a.title} sub={`${a.id}・${a.customerName}・${a.assigneeName}`}>
      <span className="flex items-center gap-1">
        {a.checkCount > 0 && (
          <span className="bd" data-kind="check">
            <CircleAlert aria-hidden />
            要確認 {a.checkCount}件
          </span>
        )}
        <StatusBadge status={a.status} />
      </span>
      <span
        className={cn(
          "inline-flex items-center gap-1",
          a.expiring ? "font-semibold text-destructive" : "text-muted-foreground",
        )}
      >
        <Clock aria-hidden className="size-3" />
        {a.daysLeft < 0 ? "期限切れ" : a.daysLeft === 0 ? "今日が期限" : `期限まで${a.daysLeft}日`}（
        {showDate(a.validUntil).slice(5)}）
      </span>
    </Item>
  );
}
