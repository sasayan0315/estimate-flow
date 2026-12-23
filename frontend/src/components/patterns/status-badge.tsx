import { TONE_SOFT, TONE_TEXT, type Tone } from "@/components/patterns/tone";
import { cn } from "@/lib/utils";

/**
 * 状態を表す丸いバッジ。業務のステータスは知らない。
 * 業務ごとに「ステータス → 表示名と tone」の対応を1か所に作って渡す（例：estimate/badges.tsx）。
 */
export function StatusBadge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-px text-(length:--text-note) whitespace-nowrap",
        TONE_SOFT[tone],
        TONE_TEXT[tone],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}
