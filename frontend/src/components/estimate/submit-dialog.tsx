"use client";

import { useEffect, useState } from "react";
import { CircleCheck, ShieldAlert, TriangleAlert } from "lucide-react";
import { RouteStepper } from "@/components/estimate/route-stepper";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { pct, yen } from "@/lib/format";
import type { ApprovalRoute, Line, Totals, Violation } from "@/lib/types";

/** 承認申請。業務ルールに触れるときだけ、例外承認の理由を必須にする。 */
export function SubmitDialog({
  estimateId,
  lines,
  totals,
  violations,
  warnings,
  dirty,
  onClose,
  onSubmit,
}: {
  estimateId: string;
  /** 未保存の変更を含む、これから申請する明細 */
  lines: Line[];
  totals: Totals;
  violations: Violation[];
  warnings: string[];
  dirty: boolean;
  onClose: () => void;
  /** 申請する。例外承認の理由がサーバーで不足と判定されたら、そのメッセージを返す */
  onSubmit: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const required = violations.length > 0;
  const [route, setRoute] = useState<ApprovalRoute | string | null>(null);

  // ルートの決め方はサーバーだけが持つ。開いたときの明細で計算してもらう。
  useEffect(() => {
    let alive = true;
    api.previewRoute(estimateId, lines).then(
      (r) => alive && setRoute(r.route),
      (e) => alive && setRoute((e as ApiError).message),
    );
    return () => {
      alive = false;
    };
  }, [estimateId, lines]);

  async function submit() {
    if (required && !reason.trim()) {
      setError("例外承認の理由を入力してください");
      document.getElementById("exception-reason")?.focus();
      return;
    }
    setBusy(true);
    setError(await onSubmit(reason.trim()));
    setBusy(false);
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-24px)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>承認申請</DialogTitle>
          <DialogDescription>
            申請中は編集できません。{dirty && "未保存の変更は、申請と同時に保存します。"}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-3 divide-x rounded-lg border bg-slate-50 py-2 text-center">
          {[
            ["見積金額（税抜）", `¥${yen(totals.subtotal)}`],
            ["粗利額", `¥${yen(totals.profit)}`],
            ["粗利率", pct(totals.margin)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] text-muted-foreground">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>

        {required ? (
          <div className="rounded-lg border border-[#ddb066] bg-warn-soft p-3">
            <p className="flex items-center gap-1.5 font-semibold text-warn">
              <ShieldAlert className="size-4" />
              例外承認が必要です
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-6 text-[12.5px]">
              {violations.map((v) => (
                <li key={v.rule}>{v.message}</li>
              ))}
            </ul>
            <label
              htmlFor="exception-reason"
              className="mt-3 mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold"
            >
              例外承認の理由<span className="rounded bg-destructive px-1 text-[10px] leading-4 text-white">必須</span>
            </label>
            <Textarea
              id="exception-reason"
              value={reason}
              maxLength={500}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              aria-invalid={!!error}
              aria-describedby={error ? "exception-error" : undefined}
              placeholder="例：継続取引の初回案件のため、次回以降の受注を見込んで単価を調整"
              className="bg-white md:text-[13px]"
            />
            {error && (
              <p id="exception-error" role="alert" className="mt-1 text-xs font-semibold text-destructive">
                {error}
              </p>
            )}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 rounded-lg border border-[#a5d8c6] bg-good-soft px-3 py-2 text-good">
            <CircleCheck className="size-4 flex-none" />
            業務ルールの確認が済みました。このまま申請できます。
          </p>
        )}
        <section aria-label="この見積の承認ルート" className="rounded-lg border bg-slate-50 p-3">
          <h3 className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 font-semibold">
            この見積の承認ルート
            {required && <span className="text-xs text-warn">例外ルール該当のため、事業部長の承認が追加されます</span>}
          </h3>
          {route === null ? (
            <p role="status" className="py-3 text-center text-xs text-muted-foreground">
              ルートを確認しています
            </p>
          ) : typeof route === "string" ? (
            <p className="text-xs text-destructive">承認ルートを表示できません。{route}</p>
          ) : (
            <RouteStepper route={route} />
          )}
        </section>
        {warnings.map((w) => (
          <p key={w} className="-mt-1 flex items-center gap-1.5 text-[12.5px] text-warn">
            <TriangleAlert className="size-3.5 flex-none" />
            {w}
          </p>
        ))}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            編集に戻る
          </Button>
          <Button onClick={submit} loading={busy}>
            {busy ? "申請しています" : required ? "例外承認で申請する" : "申請する"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
