"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Combobox } from "@/components/form/combobox";
import { DatePicker } from "@/components/form/date-picker";
import { SelectField } from "@/components/form/select-field";
import { FailureNotice } from "@/components/patterns/failure-notice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { assigneeOptions, customerOptions, useMasters } from "@/hooks/use-masters";
import { useMutation } from "@/hooks/use-mutation";
import { api, type NewEstimate } from "@/lib/api";
import { fieldMessage } from "@/lib/api-client";
import { addDays, today } from "@/lib/dates";
import { validateHeader } from "@/lib/estimate";
import type { FieldError } from "@/lib/types";

export function NewEstimateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const masters = useMasters();
  const [form, setForm] = useState<NewEstimate>(() => ({
    title: "",
    customerId: "",
    assigneeId: "U01",
    kind: "office",
    issueDate: today(),
    validUntil: addDays(today(), 30),
  }));
  const [tried, setTried] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldError[]>([]);
  const { run, busy, failure } = useMutation();
  const errors = tried ? [...validateHeader(form), ...serverErrors] : [];
  const err = (f: string) => fieldMessage(errors, f);
  const set = (p: Partial<NewEstimate>) => {
    setForm((f) => ({ ...f, ...p }));
    setServerErrors([]);
  };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (validateHeader(form).length) return;
    const res = await run(() => api.create(form), {
      onError: (e) => {
        setServerErrors(e.fields);
        return e.fields.length > 0; // 欄の下に出せるなら、お知らせは出さない
      },
    });
    if (!res) return;
    toast.success(`${res.id} を作成しました`, {
      description: "サンプルPDF資料の読み込みか、明細行の追加で入力できます",
    });
    router.push(`/estimates/${res.id}`);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>新規見積</DialogTitle>
          <DialogDescription>基本情報を入力します。明細は次の画面で追加します。</DialogDescription>
        </DialogHeader>
        <form onSubmit={create} noValidate className="grid grid-cols-2 gap-x-3 gap-y-3">
          <Row label="案件名" id="new-title" error={err("title")} wide>
            <Input
              id="new-title"
              autoFocus
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              aria-invalid={!!err("title")}
              placeholder="例：新オフィス 什器一式"
              className="rounded-(--radius-control) md:text-[13px]"
            />
          </Row>
          <Row label="取引先" id="new-customer" error={err("customerId")} wide>
            <Combobox
              id="new-customer"
              value={form.customerId}
              onChange={(customerId) => set({ customerId })}
              options={customerOptions(masters?.customers ?? [])}
              placeholder="取引先を選択"
              searchPlaceholder="会社名・よみがなで検索"
              aria-invalid={!!err("customerId")}
              className="h-8! w-full"
            />
          </Row>
          <Row label="案件種別" id="new-kind" error={err("kind")}>
            <SelectField
              id="new-kind"
              value={form.kind}
              onChange={(kind) => set({ kind })}
              options={masters?.kinds.map((k) => ({ value: k.id, label: k.name })) ?? []}
              className="h-8! w-full"
            />
          </Row>
          <Row label="担当者" id="new-assignee" error={err("assigneeId")}>
            <SelectField
              id="new-assignee"
              value={form.assigneeId}
              onChange={(assigneeId) => set({ assigneeId })}
              options={assigneeOptions(masters?.assignees ?? [])}
              className="h-8! w-full"
            />
          </Row>
          <Row label="見積日" id="new-issue" error={err("issueDate")}>
            <DatePicker
              id="new-issue"
              value={form.issueDate}
              onChange={(issueDate) => set({ issueDate })}
              className="h-8! w-full"
              aria-invalid={!!err("issueDate")}
            />
          </Row>
          <Row label="有効期限" id="new-valid" error={err("validUntil")}>
            <DatePicker
              id="new-valid"
              value={form.validUntil}
              base={form.issueDate}
              baseLabel="見積日"
              min={form.issueDate}
              onChange={(validUntil) => set({ validUntil })}
              className="h-8! w-full"
              aria-invalid={!!err("validUntil")}
            />
          </Row>
          {failure && (
            <div className="col-span-2">
              <FailureNotice failure={failure} />
            </div>
          )}
          <DialogFooter className="col-span-2 mt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              キャンセル
            </Button>
            <Button type="submit" loading={busy}>
              作成して明細へ
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label,
  id,
  error,
  wide,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "col-span-2" : "min-w-0"}>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
