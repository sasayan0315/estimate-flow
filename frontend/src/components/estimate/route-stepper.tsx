import { Check, Clock, Send } from "lucide-react";
import { showDateTime } from "@/lib/dates";
import type { ApprovalRoute, Status } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Node {
  key: string;
  title: string;
  who?: string;
  state: "done" | "current" | "waiting";
  note: string;
  comment?: string;
  /** 例外ルールで加わった段階 */
  added?: boolean;
}

/**
 * 承認ルートの縦型ステッパー。
 * estimate を渡すと進み具合を、渡さなければ申請前の予定を表す。
 */
export function RouteStepper({
  route,
  progress,
}: {
  route: ApprovalRoute;
  progress?: { status: Status; sentAt: string | null };
}) {
  const nodes: Node[] = route.steps.map((s) => ({
    key: s.key,
    title: s.label,
    who: `${s.role}：${s.person}`,
    state: s.state,
    note: !progress ? "" : s.at ? showDateTime(s.at) : s.state === "current" ? "承認待ち" : "未着手",
    comment: s.comment,
    added: s.key === "exception",
  }));
  if (progress) {
    const { status, sentAt } = progress;
    nodes.push({
      key: "send",
      title: "顧客へ提出",
      state: sentAt ? "done" : status === "approved" ? "current" : "waiting",
      note: sentAt ? showDateTime(sentAt) : status === "approved" ? "提出待ち" : "未着手",
    });
  }
  return (
    <ol aria-label="承認ルート" className="text-(length:--text-body)">
      {nodes.map((n, i) => (
        <li
          key={n.key}
          data-state={n.state}
          aria-current={n.state === "current" ? "step" : undefined}
          className="relative flex gap-3 pb-4 last:pb-0"
        >
          {i < nodes.length - 1 && (
            <span
              aria-hidden
              className={cn(
                "absolute top-[26px] bottom-0 left-[12px] w-0.5",
                n.state === "done" ? "bg-good-fill" : "bg-[#cbd5e1]",
              )}
            />
          )}
          <span
            aria-hidden
            className={cn(
              "z-1 grid size-[26px] flex-none place-items-center rounded-full border-2 text-(length:--text-body) font-bold",
              n.state === "done" && "border-good-fill bg-good-fill text-white",
              n.state === "current" && "border-primary bg-primary text-white ring-4 ring-primary/20",
              n.state === "waiting" && "border-[#b6c2d1] bg-white text-slate-600",
            )}
          >
            {n.state === "done" ? (
              <Check className="size-3.5" strokeWidth={3} />
            ) : n.key === "send" ? (
              <Send className="size-3" />
            ) : (
              i + 1
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2">
              <b className="text-(length:--text-data)">{n.title}</b>
              {n.added && (
                <span className="rounded border border-warn-border bg-warn-soft px-1.5 text-(length:--text-caption) font-semibold text-warn">
                  例外ルールで追加
                </span>
              )}
              <span
                className={cn(
                  "ml-auto inline-flex items-center gap-1 whitespace-nowrap",
                  n.state === "current" ? "font-semibold text-primary-strong" : "text-muted-foreground",
                )}
              >
                {n.state === "current" && <Clock className="size-3" />}
                {n.state === "current" && <span className="sr-only">現在ここ・</span>}
                {n.note}
              </span>
            </div>
            {n.who && <p className="text-slate-600">{n.who}</p>}
            {n.comment && (
              <p className="mt-1 rounded border border-assist-line bg-white px-2 py-1 wrap-anywhere text-slate-700">
                {n.comment}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
