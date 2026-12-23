"use client";

import { toast } from "sonner";
import type { MasterDefinition, MasterRow } from "@/components/masters/definition";
import { FailureNotice } from "@/components/patterns/failure-notice";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useMutation } from "@/hooks/use-mutation";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { invalidateMasters } from "@/lib/masters";

/**
 * 削除の確認。使用中と分かっていれば、押せる前に理由を伝える。
 * 開いたあとに使われ始めることもあるので、最終的な判断はサーバーの 409（in_use）に任せる。
 */
export function DeleteDialog<T extends MasterRow, Input extends object>({
  def,
  row,
  usedBy,
  onClose,
}: {
  def: MasterDefinition<T, Input>;
  row: T;
  /** 使っている見積の件数 */
  usedBy: number;
  onClose: () => void;
}) {
  const { run, busy, failure, dismiss } = useMutation();
  const returnFocus = useReturnFocus();

  async function remove() {
    const res = await run(() => def.api.remove(row.id, row.version), { retry: () => void remove() });
    if (!res) return;
    invalidateMasters();
    toast.success(`「${row.name}」を削除しました`);
    onClose();
  }

  return (
    <AlertDialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md" {...returnFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {usedBy ? `この${def.label}は削除できません` : `${def.label}を削除しますか？`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {usedBy
              ? `「${row.name}」は見積${usedBy}件で使われています。使っている見積がなくなると削除できます。`
              : `「${row.name}」を削除すると、元に戻せません。`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure && (
          <FailureNotice
            failure={failure}
            busy={busy}
            onDismiss={dismiss}
            // 内容が変わっているので、一覧で確かめてから、もう一度選んでもらう
            onReload={() => {
              invalidateMasters();
              onClose();
            }}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{usedBy ? "閉じる" : "キャンセル"}</AlertDialogCancel>
          {!usedBy && (
            <Button variant="destructive" loading={busy} onClick={remove}>
              削除する
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
