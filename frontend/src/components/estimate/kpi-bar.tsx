"use client";

import { useEffect, useRef, useState } from "react";
import { MARGIN_TARGET, MARGIN_THRESHOLD } from "@/lib/estimate";
import { pct, signed, yen } from "@/lib/format";
import type { Totals } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 値が変わったとき、前の値から短く数え上げて変化に気づかせる。 */
function useAnimatedNumber(value: number) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 380;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      current.current = p === 1 ? value : from + (value - from) * (1 - (1 - p) ** 3);
      setShown(current.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

export function KpiBar({ totals: t, saved }: { totals: Totals; saved: Totals }) {
  const margin = useAnimatedNumber(t.margin ?? 0);
  const good = t.margin !== null && t.margin >= MARGIN_TARGET;
  const bad = t.margin !== null && t.margin < MARGIN_THRESHOLD;
  const color = good ? "text-good" : bad ? "text-destructive" : "text-warn";
  return (
    <section
      aria-label="見積サマリー"
      className="panel mx-(--gut) mt-(--gap) grid flex-none grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr_1.6fr]"
    >
      <Money label="見積金額（税抜）" value={t.subtotal} delta={t.subtotal - saved.subtotal} big />
      <Money label="原価合計" value={t.cost} delta={t.cost - saved.cost} className="border-l" />
      <Money label="粗利額" value={t.profit} delta={t.profit - saved.profit} className="max-lg:border-t lg:border-l" />
      <div data-tour="kpi-margin" className="min-w-0 border-l px-(--px) py-(--py-kpi) max-lg:border-t">
        <div className="flex justify-between gap-2 text-(length:--t-s) whitespace-nowrap text-muted-foreground">
          <span>粗利率</span>
          <span>
            <span className={cn("font-semibold", color)}>
              {t.margin === null
                ? ""
                : good
                  ? "目標達成"
                  : bad
                    ? "25%未満・例外承認"
                    : `あと${((MARGIN_TARGET - t.margin) * 100).toFixed(1)}pt`}
            </span>
            <span className="ml-3 hidden xl:inline">目標 30.0%</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span
            data-testid="kpi-margin"
            className={cn("min-w-[3.4em] text-(length:--t-kpi) leading-[1.35] font-semibold", color)}
          >
            {t.margin === null ? "—" : pct(margin)}
          </span>
          <div
            role="img"
            aria-label={`粗利率 ${pct(t.margin)}、目標30%`}
            className="relative h-2 flex-1 rounded-full bg-[#e9eef4]"
          >
            <span
              className={cn(
                "absolute inset-y-0 left-0 rounded-full transition-[width,background-color] duration-300",
                good ? "bg-[#1d9a73]" : bad ? "bg-destructive" : "bg-[#d9962b]",
              )}
              style={{ width: `${Math.max(0, Math.min(100, (t.margin ?? 0) * 200))}%` }}
            />
            <span className="absolute -inset-y-[3px] left-[60%] w-0.5 bg-foreground" title="目標 30%" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Money({
  label,
  value,
  delta,
  big,
  className,
}: {
  label: string;
  value: number;
  delta: number;
  big?: boolean;
  className?: string;
}) {
  const shown = useAnimatedNumber(value);
  return (
    <div className={cn("min-w-0 px-(--px) py-(--py-kpi)", className)}>
      <div className="flex justify-between gap-2 text-(length:--t-s) whitespace-nowrap text-muted-foreground">
        <span>{label}</span>
        {delta !== 0 && (
          <span className="font-semibold text-primary" title="前回保存時との差">
            {signed(delta)}
          </span>
        )}
      </div>
      <div
        className={cn(
          "leading-[1.35] font-semibold whitespace-nowrap",
          big ? "text-(length:--t-kpi1) leading-[1.16]" : "text-(length:--t-kpi)",
        )}
      >
        <small className="mr-0.5 text-(length:--t-b) font-normal text-muted-foreground">¥</small>
        {yen(shown)}
      </div>
    </div>
  );
}
