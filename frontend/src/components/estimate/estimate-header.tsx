"use client";

import { FileText, Save, Send, Undo2 } from "lucide-react";
import { EstimateStatusBadge } from "@/components/estimate/badges";
import { CellTip } from "@/components/form/cell-tip";
import { Combobox } from "@/components/form/combobox";
import { DatePicker } from "@/components/form/date-picker";
import { SelectField } from "@/components/form/select-field";
import { PageHeader } from "@/components/patterns/page-header";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { EstimateDraft } from "@/lib/api";
import { fieldMessage } from "@/lib/api-client";
import { showDateTime } from "@/lib/dates";
import { isLocked, STATUS_LABEL, STATUSES } from "@/lib/estimate";
import type { Estimate, FieldError, Status } from "@/lib/types";

/** 編集画面の上部。パンくず、案件名と基本情報の入力、保存・申請のボタン。状態は持たず、親へ伝えるだけ。 */
export function EstimateHeader({
  saved,
  draft,
  errors,
  dirty,
  saving,
  customers,
  assignees,
  onChange,
  onPdf,
  onSave,
  onSubmit,
}: {
  saved: Estimate;
  draft: EstimateDraft;
  errors: FieldError[];
  dirty: boolean;
  saving: boolean;
  customers: React.ComponentProps<typeof Combobox>["options"];
  assignees: React.ComponentProps<typeof SelectField>["options"];
  onChange: (patch: Partial<EstimateDraft>) => void;
  onPdf: () => void;
  onSave: () => void;
  onSubmit: () => void;
}) {
  const locked = isLocked(saved.status);
  const headerError = (f: string) => (locked ? undefined : fieldMessage(errors, f));

  return (
    <PageHeader
      title={`見積 ${saved.id}`}
      parent={{ href: "/estimates", label: "見積一覧" }}
      current={saved.id}
      className="pt-1.5"
    >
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
            className="h-8 w-full min-w-0 rounded border border-transparent bg-transparent px-1.5 text-(length:--text-title) font-semibold text-ellipsis transition hover:not-disabled:border-input focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/20 focus:outline-none aria-invalid:border-destructive aria-invalid:bg-red-50"
          />
        </CellTip>
        <div className="flex flex-none items-center gap-2 max-sm:w-full">
          <Button variant="outline" data-tour="pdf" onClick={onPdf} className="max-sm:flex-1">
            <FileText />
            PDFプレビュー
          </Button>
          {!locked && (
            <>
              <Button variant="outline" onClick={onSave} loading={saving} disabled={!dirty} className="max-sm:flex-1">
                {!saving && <Save />}
                {saving ? "保存中" : "保存"}
              </Button>
              <Button onClick={onSubmit} disabled={saving} className="max-sm:flex-1">
                <Send />
                承認申請
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-1.5 text-(length:--text-body)">
        {locked ? (
          <EstimateStatusBadge status={saved.status} />
        ) : (
          <Select value={draft.status} onValueChange={(v) => onChange({ status: v as Status })}>
            <SelectTrigger
              asUnstyled
              aria-label="ステータス"
              className="inline-flex items-center gap-1 rounded-full pr-1 hover:bg-slate-100"
            >
              <EstimateStatusBadge status={draft.status} />
            </SelectTrigger>
            <SelectContent position="popper" className="min-w-52">
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s} disabled={isLocked(s)}>
                  {STATUS_LABEL[s]}
                  {s === "pending_approval" && "（承認申請で変わります）"}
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
          <SelectField
            value={draft.assigneeId}
            onChange={(assigneeId) => onChange({ assigneeId })}
            options={assignees}
            disabled={locked}
            className="w-28"
            aria-label="担当者"
            data-cell=":assigneeId"
          />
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
        <span className="ml-auto text-(length:--text-note) whitespace-nowrap text-muted-foreground">
          {dirty ? (
            <span className="font-semibold text-warn">未保存の変更あり</span>
          ) : (
            `保存済み ${showDateTime(saved.updatedAt)}`
          )}
        </span>
      </div>
      {!locked && saved.rejection && (
        <p className="mt-1.5 flex items-start gap-1.5 rounded bg-warn-soft px-2 py-1 text-(length:--text-body) text-warn">
          <Undo2 className="mt-0.5 size-3.5 flex-none" />
          <span className="min-w-0 wrap-anywhere">
            <b>
              {saved.rejection.role} {saved.rejection.person}から差戻し（{showDateTime(saved.rejection.at)}）：
            </b>
            {saved.rejection.comment}
          </span>
        </p>
      )}
    </PageHeader>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="flex-none text-(length:--text-note) text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
