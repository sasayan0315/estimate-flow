"use client";

import { useEffect, useRef, useState } from "react";
import { KpiCard, KpiStrip, Unit } from "@/components/patterns/kpi-card";
import { MarginBar } from "@/components/patterns/margin-bar";
import { TONE_TEXT } from "@/components/patterns/tone";
import { MARGIN_TARGET, marginTone } from "@/lib/estimate";
import { pct, pt, signed, yen } from "@/lib/format";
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

const MARGIN_HINT = { neutral: "", good: "目標達成", bad: "25%未満・例外承認" };

/** 編集中の合計。前回保存した値からの増減も出し、変更の影響をその場で分かるようにする。 */
export function KpiBar({ totals: t, saved }: { totals: Totals; saved: Totals }) {
  const margin = useAnimatedNumber(t.margin ?? 0);
  const tone = marginTone(t.margin);
  return (
    <KpiStrip label="見積サマリー" className="lg:grid-cols-[1.15fr_1fr_1fr_1.6fr]">
      <Money label="見積金額（税抜）" value={t.subtotal} saved={saved.subtotal} lead />
      <Money label="原価合計" value={t.cost} saved={saved.cost} />
      <Money label="粗利額" value={t.profit} saved={saved.profit} />
      <KpiCard
        label="粗利率"
        data-tour="kpi-margin"
        tone={tone}
        note={
          <>
            <span className={cn("font-semibold", TONE_TEXT[tone])}>
              {tone === "warn" ? `あと${pt(MARGIN_TARGET - t.margin!)}` : MARGIN_HINT[tone]}
            </span>
            <span className="ml-3 hidden xl:inline">目標 {pct(MARGIN_TARGET)}</span>
          </>
        }
      >
        <span className="flex items-center gap-3">
          <span data-testid="kpi-margin" className="min-w-[3.4em]">
            {t.margin === null ? pct(null) : pct(margin)}
          </span>
          <MarginBar margin={t.margin} showTarget className="h-2 flex-1" />
        </span>
      </KpiCard>
    </KpiStrip>
  );
}

function Money({ label, value, saved, lead }: { label: string; value: number; saved: number; lead?: boolean }) {
  const shown = useAnimatedNumber(value);
  const delta = value - saved;
  return (
    <KpiCard
      label={label}
      lead={lead}
      note={
        delta !== 0 && (
          <span className="font-semibold text-primary" title="前回保存時との差">
            {signed(delta)}
          </span>
        )
      }
    >
      <Unit>¥</Unit>
      {yen(shown)}
    </KpiCard>
  );
}
