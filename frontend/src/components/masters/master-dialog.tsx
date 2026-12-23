"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { MasterDefinition, MasterRow } from "@/components/masters/definition";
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
import { useMutation } from "@/hooks/use-mutation";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { fieldMessage } from "@/lib/api-client";
import { invalidateMasters } from "@/lib/masters";
import type { FieldError } from "@/lib/types";

/** マスタの登録と編集。欄が数個なので ErrorSummaryBanner は使わず、エラーは欄の下に出す。 */
export function MasterDialog<T extends MasterRow, Input extends object>({
  def,
  row,
  onClose,
  onCreated,
}: {
  def: MasterDefinition<T, Input>;
  /** 編集する1件。null なら新規登録 */
  row: T | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [base, setBase] = useState(row);
  const [form, setForm] = useState<Input>(() => (row ? def.toInput(row) : def.blank));
  const [tried, setTried] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldError[]>([]);
  const { run, busy, failure, dismiss } = useMutation();
  const returnFocus = useReturnFocus();

  const clientErrors = def.validate(form);
  const errors = tried ? [...clientErrors, ...serverErrors] : [];
  const dirty = JSON.stringify(form) !== JSON.stringify(base ? def.toInput(base) : def.blank);

  async function save() {
    setTried(true);
    if (clientErrors.length) return;
    const res = await run(() => (base ? def.api.update(base.id, base.version, form) : def.api.create(form)), {
      retry: () => void save(),
      onError: (e) => {
        setServerErrors(e.fields);
        return e.fields.length > 0; // 欄の下に出せるなら、お知らせは出さない
      },
    });
    if (!res) return;
    invalidateMasters();
    toast.success(base ? `「${res.name}」を保存しました` : `「${res.name}」を登録しました`);
    if (!base) onCreated();
    onClose();
  }

  /** 競合したとき、利用者が選んでから呼ぶ。入力中の内容は最新の内容に置き換わる。 */
  async function reload() {
    if (!base) return;
    const res = await run(() => def.api.get(base.id), {
      retry: () => void reload(),
      onError: (e) => {
        if (e.code !== "not_found") return false;
        toast.error(e.message);
        invalidateMasters();
        onClose();
        return true;
      },
    });
    if (!res) return;
    invalidateMasters();
    setBase(res);
    setForm(def.toInput(res));
    setTried(false);
    setServerErrors([]);
    toast.success("最新の内容を読み込みました");
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg" {...returnFocus}>
        <DialogHeader>
          <DialogTitle>{base ? `${def.label}の編集` : `${def.label}の登録`}</DialogTitle>
          <DialogDescription>
            {base ? `${base.id}　${def.editNote}` : "登録すると、見積の編集画面ですぐに選べます。"}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid grid-cols-2 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <def.Fields
            value={form}
            onChange={(patch) => {
              setForm((f) => ({ ...f, ...patch }));
              setServerErrors([]);
            }}
            error={(field) => fieldMessage(errors, field)}
          />
          {failure && (
            <div className="col-span-2">
              <FailureNotice failure={failure} dirty={dirty} busy={busy} onReload={reload} onDismiss={dismiss} />
            </div>
          )}
          <DialogFooter className="col-span-2 mt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              キャンセル
            </Button>
            <Button type="submit" loading={busy} disabled={!!base && !dirty}>
              {base ? "保存する" : "登録する"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
