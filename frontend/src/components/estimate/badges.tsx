import { StatusBadge } from "@/components/patterns/status-badge";
import type { Tone } from "@/components/patterns/tone";
import { SOURCE_LABEL, STATUS_LABEL } from "@/lib/estimate";
import type { SourceKind, Status } from "@/lib/types";

/** 見積のステータスの配色。人の対応を待つ「承認待ち」だけに色を付ける。ダッシュボードの棒グラフも同じ。 */
export const STATUS_TONE: Record<Status, Tone> = {
  draft: "neutral",
  ai_draft: "neutral",
  pending_approval: "warn",
  approved: "neutral",
  sent_to_customer: "neutral",
};

export const EstimateStatusBadge = ({ status }: { status: Status }) => (
  <StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusBadge>
);

/** 明細の根拠。「要確認」だけを色つきのバッジにし、ほかは控えめなリンクにする。 */
export function SourceBadge({
  kind,
  onClick,
  ...props
}: {
  kind: SourceKind;
  onClick?: () => void;
  "data-tour"?: string;
}) {
  const label = SOURCE_LABEL[kind];
  const check = kind === "check";
  if (!onClick)
    return <span className={check ? "bd" : "text-(length:--text-caption) text-muted-foreground"}>{label}</span>;
  return (
    <button
      type="button"
      className={check ? "bd" : "source-link"}
      onClick={onClick}
      title={`${label}：根拠を見る`}
      aria-label={`${label}：根拠を見る`}
      {...props}
    >
      {label}
    </button>
  );
}
