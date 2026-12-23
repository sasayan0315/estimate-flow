import { Check, FileText } from "lucide-react";
import { SourceBadge } from "@/components/estimate/badges";
import { Button } from "@/components/ui/button";
import { pastAverageOf } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import type { Estimate, Line, Source } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 選んだ明細の根拠カードを先頭に出し、フォーカスして短く光らせる。 */
export function spotEvidence() {
  const el = document.getElementById("evidence-card");
  if (!el) return;
  el.closest('[role="tabpanel"]')?.scrollTo({ top: 0 });
  el.focus({ preventScroll: true });
  el.removeAttribute("data-spot");
  void el.offsetWidth; // 続けて別の行を選んでも光らせ直す
  el.setAttribute("data-spot", "");
}

export function EvidencePane({
  estimate,
  lines,
  selected: l,
  onConfirm,
}: {
  estimate: Estimate;
  lines: Line[];
  selected: Line | null;
  /** 渡さなければ見るだけ（申請後） */
  onConfirm?: (id: string) => void;
}) {
  const compare = lines.filter((x) => x.pastPrices.length > 0 && x.unitPrice !== null).slice(0, 8);
  return (
    <div className="space-y-3 px-3.5 py-3 text-(length:--text-body) [&>section+section+section]:border-t [&>section+section+section]:border-assist-line [&>section+section+section]:pt-3">
      <section
        id="evidence-card"
        data-testid="evidence"
        tabIndex={-1}
        aria-label="選んだ明細の根拠"
        className="rounded-lg border border-assist-border bg-white p-3 outline-none"
      >
        {l ? (
          <>
            <h3 className="mb-1.5 flex items-center justify-between gap-2 text-(length:--text-data) font-semibold">
              <span>{l.name || "（品名未入力）"}</span>
              <SourceBadge kind={l.source.kind} />
            </h3>
            <p className="text-slate-600">{l.source.note}</p>
            {l.source.document && <SpecExcerpt source={l.source} />}
            <PriceStrip line={l} />
            {l.source.kind === "check" && onConfirm && (
              <Button variant="outline" className="mt-2" onClick={() => onConfirm(l.id)}>
                <Check />
                確認済みにする
              </Button>
            )}
          </>
        ) : (
          <p className="text-slate-600">
            明細の「根拠」バッジを押すと、PDF資料の読取位置や単価の出どころをここに表示します。
          </p>
        )}
      </section>

      <section>
        <h3 className="text-(length:--text-data) font-semibold">参照した過去案件</h3>
        {estimate.similarCases.map((c) => (
          <div
            key={c.title}
            className="grid grid-cols-[42px_1fr_auto] items-center gap-x-2 border-b border-assist-line py-1.5 last:border-b-0"
          >
            <b className="text-[15px] leading-tight text-good">
              {c.similarity}
              <small className="text-[10.5px]">%</small>
            </b>
            <div className="min-w-0">
              <p className="truncate" title={c.title}>
                {c.title}
              </p>
              <p className="text-(length:--text-caption) text-muted-foreground">類似度・{c.monthsAgo}か月前に受注</p>
            </div>
            <div className="text-right leading-snug">
              {yen(c.amount)}
              <p className="text-(length:--text-caption) text-muted-foreground">粗利率 {pct(c.margin)}</p>
            </div>
          </div>
        ))}
      </section>

      {compare.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-(length:--text-data) font-semibold">売価単価の比較</h3>
          <table className="w-full table-fixed text-(length:--text-note)">
            <colgroup>
              <col />
              <col className="w-[5.6em]" />
              <col className="w-[5.6em]" />
              <col className="w-[5em]" />
            </colgroup>
            <thead>
              <tr className="bg-[#e6edf8] text-(length:--text-caption) text-[#43526a] [&>th]:px-1 [&>th]:py-0.5 [&>th]:font-semibold">
                <th className="text-left">品名</th>
                <th className="text-right">今回</th>
                <th className="text-right">過去平均</th>
                <th className="text-right">差</th>
              </tr>
            </thead>
            <tbody>
              {compare.map((x) => {
                const avg = pastAverageOf(x)!;
                const d = Math.round(((x.unitPrice! - avg) / avg) * 1000) / 10;
                return (
                  <tr key={x.id} className="[&>td]:border-b [&>td]:border-assist-line [&>td]:px-1 [&>td]:py-1">
                    <td className="truncate" title={x.name}>
                      {x.name}
                    </td>
                    <td className="text-right">{yen(x.unitPrice!)}</td>
                    <td className="text-right">{yen(avg)}</td>
                    <td className={cn("text-right", Math.abs(d) > 5 && "font-semibold text-warn")}>
                      {d > 0 ? "+" : d < 0 ? "−" : "±"}
                      {Math.abs(d).toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

/** PDF資料ページの縮図。読み取った行だけ原文を示し、ほかは線で省く。 */
function SpecExcerpt({ source: s }: { source: Source }) {
  const bars = (w: string) => (
    <div className="flex h-4 items-center gap-6 border-b border-line px-2">
      <i className={cn("h-1 rounded bg-slate-300", w)} />
      <i className="h-1 w-1/4 rounded bg-slate-300" />
      <i className="ml-auto h-1 w-5 rounded bg-slate-300" />
    </div>
  );
  return (
    <figure className="my-2">
      <div className="rounded border bg-white p-2.5 shadow-[inset_0_0_0_3px_#f8fafc]">
        <div className="mb-2 flex justify-between">
          <i className="h-1.5 w-20 rounded bg-slate-400" />
          <i className="h-1 w-12 rounded bg-slate-300" />
        </div>
        {bars("w-1/4")}
        <div className="my-0.5 rounded-sm border-[1.5px] border-ai bg-ai/10 px-2 py-1 text-(length:--text-note)">
          {s.excerpt}
        </div>
        {bars("w-1/5")}
        {bars("w-1/3")}
      </div>
      <figcaption className="mt-1 flex items-center gap-1 text-(length:--text-caption) text-muted-foreground">
        <FileText className="size-3" />
        {s.document}　{s.page}ページ
      </figcaption>
    </figure>
  );
}

/** 過去3案件の単価と今回の単価を1本の軸に並べる。 */
function PriceStrip({ line: l }: { line: Line }) {
  if (!l.pastPrices.length) return null;
  const all = l.unitPrice === null ? l.pastPrices : [...l.pastPrices, l.unitPrice];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const x = (v: number) => (hi === lo ? 150 : 20 + ((v - lo) / (hi - lo)) * 260);
  const now = l.unitPrice;
  const over = now !== null && now > Math.max(...l.pastPrices);
  const cx = now === null ? 0 : x(now);
  return (
    <div className="mt-2">
      <svg viewBox="0 0 300 58" role="img" aria-label="過去単価との比較" className="w-full rounded border bg-white">
        <path d="M20 32h260" stroke="#CBD5E1" />
        {l.pastPrices.map((p, i) => (
          <circle key={i} cx={x(p)} cy="32" r="4" fill="#1D9A73" fillOpacity=".6" />
        ))}
        {now !== null && (
          <>
            <path d={`M${cx} 22v20`} stroke={over ? "#94570A" : "#0066CC"} strokeWidth="2.5" />
            <text
              x={cx}
              y="15"
              textAnchor={cx < 60 ? "start" : cx > 240 ? "end" : "middle"}
              fontSize="11"
              fill={over ? "#94570A" : "#0066CC"}
            >
              今回 {yen(now)}
            </text>
          </>
        )}
        <text x="20" y="53" fontSize="10" fill="#526077">
          {yen(lo)}
        </text>
        <text x="280" y="53" fontSize="10" textAnchor="end" fill="#526077">
          {yen(hi)}
        </text>
      </svg>
      <p className="mt-1 text-slate-600">
        緑の点が過去3案件の単価です（平均 {yen(pastAverageOf(l)!)}円）。
        {over && <span className="font-semibold text-warn">過去最高単価を超えています。</span>}
      </p>
    </div>
  );
}
