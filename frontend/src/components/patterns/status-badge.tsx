import { TONE_SOFT, TONE_TEXT, type Tone } from "@/components/patterns/tone";
import { cn } from "@/lib/utils";

/**
 * 状態の表示。neutral は文字だけ、注意を引きたい tone だけ色つきの背景にする。業務のステータスは知らない。
 * 業務ごとに「ステータス → 表示名と tone」の対応を1か所に作って渡す（例：estimate/badges.tsx）。
 */
export function StatusBadge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center text-(length:--text-note) whitespace-nowrap",
        tone !== "neutral" && ["rounded px-1.5 py-px font-semibold", TONE_SOFT[tone]],
        TONE_TEXT[tone],
      )}
    >
      {children}
    </span>
  );
}
