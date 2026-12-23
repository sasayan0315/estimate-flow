"use client";

import { useState } from "react";
import { Check, CircleCheck, Route, Send, Stamp, Undo2 } from "lucide-react";
import { EvidencePane } from "@/components/estimate/evidence-pane";
import { RouteStepper } from "@/components/estimate/route-stepper";
import { SidePanel, type SideTab } from "@/components/estimate/side-panel";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Estimate, Line } from "@/lib/types";

export type ReviewAction = "approve" | "reject" | "withdraw" | "markSent";

/** 申請後の右ペイン。承認ルートの進み具合と、次に進める操作を示す。 */
export function ApprovalPanel({
  estimate: e,
  tab,
  onTab,
  selected,
  onAction,
}: {
  estimate: Estimate;
  tab: SideTab;
  onTab: (t: SideTab) => void;
  selected: Line | null;
  /** 成功すると見積の version が変わり、このパネルは作り直される（入力したコメントも消える） */
  onAction: (action: ReviewAction, comment: string) => Promise<unknown>;
}) {
  const [comment, setComment] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<ReviewAction | null>(null);
  const current = e.route.steps.find((s) => s.state === "current");

  async function run(action: ReviewAction) {
    if (action === "reject" && !comment.trim()) {
      setError(true);
      document.getElementById("review-comment")?.focus();
      return;
    }
    setBusy(action);
    await onAction(action, comment.trim());
    setBusy(null);
  }

  return (
    <SidePanel
      label="承認・提出ルート"
      title="承認・提出"
      icon={Stamp}
      iconClass="bg-primary"
      status={
        <span className="text-muted-foreground">
          {e.route.exception ? "例外ルート（3段階）" : "通常ルート（2段階）"}
        </span>
      }
      className="max-lg:min-h-[420px]"
      data-tour="extract margin"
      tab={tab}
      onTab={onTab}
      main={{ label: "承認・提出ルート", icon: Route }}
      evidenceCount={e.similarCases.length}
    >
      <TabsContent value="main" className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
          {e.route.exception && (
            <ul className="mb-3 rounded-md border border-warn-border bg-warn-soft px-2.5 py-1.5 text-(length:--text-body) text-warn">
              {e.approval.violations.map((v) => (
                <li key={v.rule}>{v.message}</li>
              ))}
            </ul>
          )}
          <RouteStepper route={e.route} progress={e} />
        </div>

        {/* ルートが長くても操作が隠れないよう、下端に固定する */}
        {current && (
          <section aria-label="承認者の操作" className="flex-none border-t border-assist-border bg-white px-3.5 py-2.5">
            <h3 className="text-(length:--text-data) font-semibold">
              {current.role} {current.person}として操作
              <span className="ml-1.5 rounded border border-input px-1 text-[10px] font-normal text-muted-foreground">
                デモ
              </span>
            </h3>
            <label htmlFor="review-comment" className="mt-1 mb-1 block text-(length:--text-note) text-muted-foreground">
              コメント（差戻しでは必須）
            </label>
            <Textarea
              id="review-comment"
              value={comment}
              maxLength={500}
              disabled={!!busy}
              onChange={(ev) => {
                setComment(ev.target.value);
                setError(false);
              }}
              aria-invalid={error}
              aria-describedby={error ? "review-error" : undefined}
              placeholder="例：搬入費の内訳を追記してください"
              className="min-h-9 py-1.5 md:text-[13px]"
            />
            {error && (
              <p id="review-error" role="alert" className="mt-1 text-xs font-semibold text-destructive">
                差戻しの理由を入力してください
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button onClick={() => run("approve")} loading={busy === "approve"} disabled={!!busy} className="flex-1">
                {busy !== "approve" && <Check />}
                承認者として承認する
              </Button>
              <Button
                variant="outline"
                onClick={() => run("reject")}
                loading={busy === "reject"}
                disabled={!!busy}
                className="text-destructive hover:border-destructive hover:bg-bad-soft hover:text-destructive"
              >
                {busy !== "reject" && <Undo2 />}
                差戻す
              </Button>
            </div>
            <p className="mt-2 flex items-center justify-between gap-2 text-(length:--text-note) text-muted-foreground">
              申請した担当者の操作
              <Button
                variant="outline"
                size="sm"
                onClick={() => run("withdraw")}
                loading={busy === "withdraw"}
                disabled={!!busy}
              >
                申請を取り下げる
              </Button>
            </p>
          </section>
        )}

        {e.status === "approved" && (
          <section aria-label="顧客への提出" className="flex-none border-t border-good-border bg-good-soft px-3.5 py-3">
            <p className="flex items-center gap-1.5 text-(length:--text-data) font-semibold text-good">
              <CircleCheck className="size-4 flex-none" />
              承認が完了しました
            </p>
            <p className="mt-0.5 text-(length:--text-body) text-slate-700">
              PDFを顧客へ送ったら、提出済みとして記録します。
            </p>
            <Button onClick={() => run("markSent")} loading={busy === "markSent"} className="mt-2 w-full">
              {!busy && <Send />}
              顧客へ提出済みにする
            </Button>
          </section>
        )}
      </TabsContent>
      <TabsContent value="evidence" className="min-h-0 overflow-y-auto">
        <EvidencePane estimate={e} lines={e.lines} selected={selected} />
      </TabsContent>
    </SidePanel>
  );
}
