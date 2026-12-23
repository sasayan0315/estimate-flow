"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, RotateCcw, Save, Send, ShieldAlert } from "lucide-react";
import { StatusBadge } from "@/components/estimate/badges";
import { CellTip } from "@/components/form/cell-tip";
import { Combobox } from "@/components/form/combobox";
import { DatePicker } from "@/components/form/date-picker";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EstimateDraft } from "@/lib/api";
import { dirtyStore, guardedMove } from "@/lib/app-state";
import { showDateTime } from "@/lib/dates";
import { isLocked, STATUS_LABEL } from "@/lib/estimate";
import type { Estimate, FieldError, Status } from "@/lib/types";

/** 編集画面の上部。パンくず、案件名と基本情報の入力、保存・申請のボタン。状態は持たず、親へ伝えるだけ。 */
export function EstimateHeader({
  saved,
  draft,
  errors,
  dirty,
  saving,
  withdrawing,
  customers,
  assignees,
  onChange,
  onPdf,
  onSave,
  onSubmit,
  onWithdraw,
}: {
  saved: Estimate;
  draft: EstimateDraft;
  errors: FieldError[];
  dirty: boolean;
  saving: boolean;
  withdrawing: boolean;
  customers: React.ComponentProps<typeof Combobox>["options"];
  assignees: { id: string; name: string }[];
  onChange: (patch: Partial<EstimateDraft>) => void;
  onPdf: () => void;
  onSave: () => void;
  onSubmit: () => void;
  onWithdraw: () => void;
}) {
  const router = useRouter();
  const locked = isLocked(saved.status);
  const headerError = (f: string) => (locked ? undefined : errors.find((e) => e.field === f)?.message);

  return (
    <div className="flex-none border-b bg-card">
      <div className="page px-(--gut) pt-1.5 pb-2">
        <nav aria-label="パンくず" className="flex items-center gap-1.5 pl-1.5 text-(length:--t-b)">
          <Link
            href="/estimates"
            prefetch={false}
            onNavigate={(e) => {
              if (!dirtyStore.get()) return;
              e.preventDefault();
              guardedMove(() => router.push("/estimates"));
            }}
            className="text-primary hover:underline"
          >
            見積一覧
          </Link>
          <span aria-hidden="true" className="text-slate-400">
            /
          </span>
          <span aria-current="page" className="font-semibold">
            {saved.id}
          </span>
        </nav>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <CellTip message={headerError("title")} className="block min-w-0 flex-1 basis-60">
            <input
              value={draft.title}
              onChange={(e) => onChange({ title: e.target.value })}
              disabled={locked}
              title={draft.title}
              aria-label="案件名"
              aria-invalid={!!headerError("title") || undefined}
              data-cell=":title"
              placeholder="案件名を入力"
              className="h-8 w-full min-w-0 rounded border border-transparent bg-transparent px-1.5 text-(length:--t-h) font-semibold text-ellipsis transition hover:not-disabled:border-input focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/20 focus:outline-none aria-invalid:border-destructive aria-invalid:bg-red-50"
            />
          </CellTip>
          <div className="flex flex-none items-center gap-2 max-sm:w-full">
            <Button variant="outline" data-tour="pdf" onClick={onPdf} className="max-sm:flex-1">
              <FileText />
              PDFプレビュー
            </Button>
            {saved.status !== "submitted" && !locked && (
              <Button variant="outline" onClick={onSave} loading={saving} disabled={!dirty} className="max-sm:flex-1">
                {!saving && <Save />}
                {saving ? "保存中" : "保存"}
              </Button>
            )}
            {saved.status === "pending" ? (
              <Button variant="outline" onClick={onWithdraw} loading={withdrawing} className="max-sm:flex-1">
                {!withdrawing && <RotateCcw />}申請を取り下げ
              </Button>
            ) : (
              <Button onClick={onSubmit} disabled={locked || saving} className="max-sm:flex-1">
                <Send />
                {locked ? STATUS_LABEL[saved.status] : "承認申請"}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-1.5 text-(length:--t-b)">
          {locked ? (
            <StatusBadge status={saved.status} />
          ) : (
            <Select value={draft.status} onValueChange={(v) => onChange({ status: v as Status })}>
              <SelectTrigger
                asUnstyled
                aria-label="ステータス"
                className="inline-flex items-center gap-1 rounded-full pr-1 hover:bg-slate-100"
              >
                <StatusBadge status={draft.status} />
              </SelectTrigger>
              <SelectContent position="popper" className="min-w-52">
                {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                  <SelectItem key={s} value={s} disabled={isLocked(s)}>
                    {STATUS_LABEL[s]}
                    {s === "pending" && "（承認申請で変わります）"}
                    {s === "submitted" && "（承認後に変わります）"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Labeled label="取引先">
            <CellTip message={headerError("customerId")}>
              <Combobox
                value={draft.customerId}
                options={customers}
                onChange={(v) => onChange({ customerId: v })}
                disabled={locked}
                placeholder="取引先を選択"
                searchPlaceholder="会社名・よみがなで検索"
                className="w-52"
                aria-label="取引先"
                aria-invalid={!!headerError("customerId")}
                data-cell=":customerId"
              />
            </CellTip>
          </Labeled>
          <Labeled label="担当">
            <Select value={draft.assigneeId} onValueChange={(v) => onChange({ assigneeId: v })} disabled={locked}>
              <SelectTrigger
                asUnstyled
                className="field w-28 justify-between"
                aria-label="担当者"
                data-cell=":assigneeId"
              >
                <SelectValue placeholder="選択" />
              </SelectTrigger>
              <SelectContent position="popper">
                {assignees.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Labeled>
          <Labeled label="見積日">
            <CellTip message={headerError("issueDate")}>
              <DatePicker
                value={draft.issueDate}
                onChange={(v) => onChange({ issueDate: v })}
                disabled={locked}
                aria-label="見積日"
                aria-invalid={!!headerError("issueDate")}
                data-cell=":issueDate"
              />
            </CellTip>
          </Labeled>
          <Labeled label="有効期限">
            <CellTip message={headerError("validUntil")}>
              <DatePicker
                value={draft.validUntil}
                base={draft.issueDate}
                baseLabel="見積日"
                min={draft.issueDate}
                onChange={(v) => onChange({ validUntil: v })}
                disabled={locked}
                aria-label="有効期限"
                aria-invalid={!!headerError("validUntil")}
                data-cell=":validUntil"
              />
            </CellTip>
          </Labeled>
          <span className="ml-auto text-(length:--t-s) whitespace-nowrap text-muted-foreground">
            {dirty ? (
              <span className="font-semibold text-warn">未保存の変更あり</span>
            ) : (
              `保存済み ${showDateTime(saved.updatedAt)}`
            )}
          </span>
        </div>
        {locked && saved.exceptionReason && (
          <p className="mt-1.5 flex items-start gap-1.5 rounded bg-warn-soft px-2 py-1 text-(length:--t-b) text-warn">
            <ShieldAlert className="mt-0.5 size-3.5 flex-none" />
            <span>
              <b>例外承認の理由：</b>
              {saved.exceptionReason}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="flex-none text-(length:--t-s) text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
