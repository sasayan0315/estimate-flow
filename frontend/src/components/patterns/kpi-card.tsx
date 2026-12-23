import { TONE_TEXT, type Tone } from "@/components/patterns/tone";
import { cn } from "@/lib/utils";

/** 指標を横一列に並べる枠。狭い画面では2列に折り返す。列の比率を変えるときだけ className を渡す。 */
export function KpiStrip({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "panel mx-(--space-page) mt-(--space-gap) grid flex-none grid-cols-2 lg:grid-cols-4",
        "max-lg:[&>*:nth-child(even)]:border-l max-lg:[&>*:nth-child(n+3)]:border-t lg:[&>*+*]:border-l",
        className,
      )}
    >
      {children}
    </section>
  );
}

/** 指標1つ。note には目標や内訳など、数字の読み方を助ける短い補足を入れる。 */
export function KpiCard({
  label,
  note,
  tone,
  lead,
  children,
  ...props
}: {
  label: string;
  note?: React.ReactNode;
  /** 良し悪しを色で示すとき */
  tone?: Tone;
  /** 並びの中で最も見てほしい指標。文字を一回り大きくする */
  lead?: boolean;
  children: React.ReactNode;
  "data-tour"?: string;
}) {
  return (
    <div className="min-w-0 px-(--space-card-x) py-(--space-kpi-y)" {...props}>
      <div className="flex flex-wrap justify-between gap-x-2 text-(length:--text-note) text-muted-foreground">
        <span>{label}</span>
        {note && <span>{note}</span>}
      </div>
      <div
        className={cn(
          "font-semibold whitespace-nowrap",
          lead ? "text-(length:--text-kpi-lead) leading-[1.16]" : "text-(length:--text-kpi) leading-[1.35]",
          tone && TONE_TEXT[tone],
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** 数字の前後に添える小さい単位（¥、件）。 */
export function Unit({ children }: { children: React.ReactNode }) {
  return <small className="mx-0.5 text-(length:--text-body) font-normal text-muted-foreground">{children}</small>;
}
