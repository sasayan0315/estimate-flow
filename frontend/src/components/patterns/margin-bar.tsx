import { TONE_FILL } from "@/components/patterns/tone";
import { MARGIN_TARGET, marginTone } from "@/lib/estimate";
import { cn } from "@/lib/utils";

/** 棒の右端が表す粗利率。目標の30%が中央より少し右に来て、差が見やすい。 */
const FULL = 0.5;
const width = (r: number) => `${Math.max(0, Math.min(1, r / FULL)) * 100}%`;

/** 粗利率の棒。色は目標と下限で自動的に決まる。数字は必ず別に添え、色だけで伝えない。 */
export function MarginBar({
  margin,
  showTarget,
  className,
}: {
  margin: number | null;
  /** 目標の位置に印を付ける */
  showTarget?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn("relative inline-block rounded-full bg-track", className)}>
      <span
        className={cn(
          "absolute inset-y-0 left-0 rounded-full transition-[width,background-color] duration-300",
          TONE_FILL[marginTone(margin)],
        )}
        style={{ width: width(margin ?? 0) }}
      />
      {showTarget && (
        <span className="absolute -inset-y-[3px] w-0.5 bg-foreground" style={{ left: width(MARGIN_TARGET) }} />
      )}
    </span>
  );
}
