import { ArrowUpRight, CircleAlert, FileText, History, PencilLine } from "lucide-react";
import { StatusBadge } from "@/components/patterns/status-badge";
import type { Tone } from "@/components/patterns/tone";
import { SOURCE_LABEL, STATUS_LABEL } from "@/lib/estimate";
import type { SourceKind, Status } from "@/lib/types";

/** 見積のステータスの配色。バッジとダッシュボードの棒グラフで同じ色を使う。 */
export const STATUS_TONE: Record<Status, Tone> = {
  draft: "neutral",
  ai_draft: "ai",
  pending_approval: "warn",
  approved: "info",
  sent_to_customer: "good",
};

export const EstimateStatusBadge = ({ status }: { status: Status }) => (
  <StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusBadge>
);

const SOURCE_ICON: Record<SourceKind, typeof FileText> = {
  ai: FileText,
  past: History,
  check: CircleAlert,
  manual: PencilLine,
};

export function SourceBadge({
  kind,
  onClick,
  ...props
}: {
  kind: SourceKind;
  onClick?: () => void;
  "data-tour"?: string;
}) {
  const Icon = SOURCE_ICON[kind];
  const label = SOURCE_LABEL[kind];
  const inner = (
    <>
      <Icon aria-hidden="true" />
      {label}
    </>
  );
  if (!onClick)
    return (
      <span className="bd" data-kind={kind}>
        {inner}
      </span>
    );
  return (
    <button
      type="button"
      className="bd"
      data-kind={kind}
      onClick={onClick}
      title={`${label}：根拠を見る`}
      aria-label={`${label}：根拠を見る`}
      {...props}
    >
      {inner}
      <ArrowUpRight aria-hidden="true" className="go" />
    </button>
  );
}
