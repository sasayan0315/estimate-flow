"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Combobox } from "@/components/form/combobox";
import { DatePicker } from "@/components/form/date-picker";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError, withMinDuration, type NewEstimate } from "@/lib/api";
import { addDays, today } from "@/lib/dates";
import { validateHeader } from "@/lib/estimate";
import { useMasters } from "@/lib/masters";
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
  const [busy, setBusy] = useState(false);
  const errors = tried ? [...validateHeader(form), ...serverErrors] : [];
  const err = (f: string) => errors.find((e) => e.field === f)?.message;
  const set = (p: Partial<NewEstimate>) => {
    setForm((f) => ({ ...f, ...p }));
    setServerErrors([]);
  };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (validateHeader(form).length) return;
    setBusy(true);
    try {
      const res = await withMinDuration(api.create(form), 400);
      toast.success(`${res.id} を作成しました`, {
        description: "サンプルPDF資料の読み込みか、明細行の追加で入力できます",
      });
      router.push(`/estimates/${res.id}`);
      onClose();
    } catch (e) {
      setServerErrors((e as ApiError).fields ?? []);
      toast.error((e as ApiError).message);
      setBusy(false);
    }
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
              className="rounded-(--r-c) md:text-[13px]"
            />
          </Row>
          <Row label="取引先" id="new-customer" error={err("customerId")} wide>
            <Combobox
              id="new-customer"
              value={form.customerId}
              onChange={(customerId) => set({ customerId })}
              options={(masters?.customers ?? []).map((c) => ({
                value: c.id,
                label: c.name,
                keywords: `${c.kana} ${c.id}`,
              }))}
              placeholder="取引先を選択"
              searchPlaceholder="会社名・よみがなで検索"
              aria-invalid={!!err("customerId")}
              className="h-8! w-full"
            />
          </Row>
          <Row label="案件種別" id="new-kind" error={err("kind")}>
            <Select value={form.kind} onValueChange={(kind) => set({ kind })}>
              <SelectTrigger asUnstyled id="new-kind" className="field h-8! w-full justify-between">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {masters?.kinds.map((k) => (
                  <SelectItem key={k.id} value={k.id}>
                    {k.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label="担当者" id="new-assignee" error={err("assigneeId")}>
            <Select value={form.assigneeId} onValueChange={(assigneeId) => set({ assigneeId })}>
              <SelectTrigger asUnstyled id="new-assignee" className="field h-8! w-full justify-between">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {masters?.assignees.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
