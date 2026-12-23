"use client";

import Link from "next/link";
import { ChevronRight, CircleAlert, Clock, UserRoundCheck } from "lucide-react";
import { WelcomeCard } from "@/components/app/welcome-card";
import { EstimateStatusBadge, STATUS_TONE } from "@/components/estimate/badges";
import { KpiCard, KpiStrip, Unit } from "@/components/patterns/kpi-card";
import { EmptyState, ErrorState, LoadingState } from "@/components/patterns/page-state";
import { SectionCard } from "@/components/patterns/section-card";
import { TONE_FILL } from "@/components/patterns/tone";
import { useApiQuery } from "@/hooks/use-api-query";
import { api } from "@/lib/api";
import { showDate, showDateTime } from "@/lib/dates";
import { MARGIN_TARGET, marginTone } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import type { AttentionItem, Dashboard, WaitingItem } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 全案件の状況。集計はすべて Go 側で行い、画面は並べるだけにする。 */
export function DashboardView() {
  const { data, error, reload } = useApiQuery("dashboard", api.dashboard);

  return (
    <main className="flex min-h-full flex-col lg:h-full lg:min-h-[600px] lg:in-data-[density=relaxed]:min-h-[760px]">
      <h1 className="sr-only">ダッシュボード</h1>
      <div className="page flex min-h-0 flex-1 flex-col pb-(--space-page)">
        <WelcomeCard />
        {error ? (
          <div className="panel mx-(--space-page) mt-(--space-gap)">
            <ErrorState title="ダッシュボードを読み込めませんでした" message={error.message} onRetry={reload} />
          </div>
        ) : !data ? (
          <LoadingState />
        ) : (
          <>
            <Summary data={data} />
            <Pipeline stages={data.pipeline} />
            <div className="mx-(--space-page) mt-(--space-gap) grid min-h-0 flex-1 gap-(--space-gap) lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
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
  const month = `${Number(d.month.slice(5))}月`;
  const checks = d.attention.filter((a) => a.checkCount > 0).length;
  const expiring = d.attention.filter((a) => a.expiring).length;
  const director = d.waiting.filter((w) => w.stepNo > 2).length;
  return (
    <KpiStrip label="サマリー">
      <KpiCard lead label={`今月の見積総額（${month}・税抜）`} note={`${d.monthCount}件`}>
        <Unit>¥</Unit>
        {yen(d.monthTotal)}
      </KpiCard>
      <KpiCard
        lead
        label="今月の平均粗利率"
        note={`目標 ${pct(MARGIN_TARGET)}`}
        tone={d.monthMargin === null ? undefined : marginTone(d.monthMargin)}
      >
        {pct(d.monthMargin)}
      </KpiCard>
      <KpiCard lead label="承認待ち" note={director > 0 && `うち事業部長 ${director}件`}>
        {d.waiting.length}
        <Unit>件</Unit>
      </KpiCard>
      <KpiCard lead label="要確認・期限間近" note={`要確認 ${checks}・期限${d.expiringDays}日以内 ${expiring}`}>
        {d.attention.length}
        <Unit>件</Unit>
      </KpiCard>
    </KpiStrip>
  );
}

/** ステータス別の件数と金額。棒の長さは最も金額の大きい段階を基準にする。 */
function Pipeline({ stages }: { stages: Dashboard["pipeline"] }) {
  const top = Math.max(1, ...stages.map((s) => s.subtotal));
  return (
    <section
      aria-label="ステータス別の件数と金額"
      className="panel mx-(--space-page) mt-(--space-gap) flex-none overflow-hidden"
    >
      <ol className="grid sm:grid-cols-5">
        {stages.map((s) => (
          <li
            key={s.status}
            className="relative border-line not-first:border-t sm:not-first:border-t-0 sm:not-first:border-l"
          >
            <Link
              href={`/estimates?status=${s.status}`}
              prefetch={false}
              title="この状態の見積を一覧で見る"
              className="group block px-(--space-card-x) py-(--space-section-y) transition-colors hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="flex items-center justify-between gap-2">
                <EstimateStatusBadge status={s.status} />
                <ChevronRight
                  aria-hidden
                  className="size-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </span>
              <span className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="text-(length:--text-kpi) leading-tight font-semibold">
                  {s.count}
                  <Unit>件</Unit>
                </span>
                <span className="text-(length:--text-data) font-semibold text-slate-700">¥{yen(s.subtotal)}</span>
              </span>
              <span aria-hidden className="mt-1.5 block h-1.5 rounded-full bg-track">
                <span
                  className={cn("block h-full rounded-full", TONE_FILL[STATUS_TONE[s.status]])}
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
    <SectionCard
      title={title}
      meta={
        <>
          <span className="-ml-1 rounded-full bg-slate-600 px-1.5 text-(length:--text-caption) leading-[18px] text-white">
            {count}
          </span>
          <span className="ml-auto text-(length:--text-note)">{note}</span>
        </>
      }
    >
      {count === 0 ? <EmptyState message={empty} /> : <ul className="min-h-0 flex-1 overflow-y-auto">{children}</ul>}
    </SectionCard>
  );
}

function Item({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={`/estimates/${id}`}
        prefetch={false}
        className="group flex items-center gap-3 px-(--space-card-x) py-(--space-section-y) transition-colors hover:bg-accent focus-visible:-outline-offset-2"
      >
        <span className="flex min-w-0 flex-1 gap-x-3 gap-y-1 max-sm:flex-col sm:items-center">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-(length:--text-data) font-semibold text-primary-strong group-hover:underline">
              {title}
            </span>
            <span className="block truncate text-(length:--text-note) text-muted-foreground">{sub}</span>
          </span>
          <span className="flex flex-none flex-col items-end gap-0.5 text-(length:--text-note) max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2">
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
        <EstimateStatusBadge status={a.status} />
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
