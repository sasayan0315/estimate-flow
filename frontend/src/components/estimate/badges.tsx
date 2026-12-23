import { ArrowUpRight, CircleAlert, FileText, History, PencilLine } from "lucide-react";
import { SOURCE_LABEL, STATUS_LABEL } from "@/lib/estimate";
import type { SourceKind, Status } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_COLOR: Record<Status, string> = {
  draft: "bg-slate-100 text-slate-600",
  ai_draft: "bg-ai-soft text-ai",
  pending_approval: "bg-warn-soft text-warn",
  approved: "bg-accent text-primary-strong",
  sent_to_customer: "bg-good-soft text-good",
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-px text-(length:--t-s) whitespace-nowrap",
        STATUS_COLOR[status],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {STATUS_LABEL[status]}
    </span>
  );
}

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
