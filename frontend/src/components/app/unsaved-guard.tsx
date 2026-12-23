"use client";

import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { dirtyStore, editorStore, guardedMove, pendingMoveStore } from "@/lib/app-state";

// 型定義がまだ標準の lib.dom にない環境でも動くよう、使う部分だけ宣言する。
interface TraverseEvent extends Event {
  navigationType: string;
  destination: { key: string };
}
interface NavigationLike extends EventTarget {
  traverseTo(key: string): unknown;
}

/** 未保存のまま離れようとしたときの確認。リンク・ブラウザの戻る・タブを閉じる操作を受け持つ。 */
export function UnsavedGuard() {
  const dirty = dirtyStore.use();
  const move = pendingMoveStore.use();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const nav = (window as unknown as { navigation?: NavigationLike }).navigation;
    const onNavigate = (ev: Event) => {
      const e = ev as TraverseEvent;
      if (e.navigationType !== "traverse" || !e.cancelable || !dirtyStore.get()) return;
      e.preventDefault();
      const key = e.destination.key;
      guardedMove(() => nav?.traverseTo(key));
    };
    window.addEventListener("beforeunload", beforeUnload);
    nav?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      nav?.removeEventListener("navigate", onNavigate);
    };
  }, [dirty]);

  const cancel = () => pendingMoveStore.set(null);
  const leave = () => {
    dirtyStore.set(false);
    pendingMoveStore.set(null);
    move?.();
  };
  async function saveAndLeave() {
    setSaving(true);
    const ok = await editorStore.get()?.save();
    setSaving(false);
    if (ok) leave();
    else cancel(); // 入力エラーの一覧を見せる
  }

  return (
    <AlertDialog open={move !== null} onOpenChange={(v) => !v && !saving && cancel()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>未保存の変更があります</AlertDialogTitle>
          <AlertDialogDescription>このまま移動すると、編集中の内容は失われます。</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={cancel} disabled={saving}>
            編集に戻る
          </Button>
          <Button
            variant="outline"
            className="text-destructive hover:border-destructive hover:bg-bad-soft hover:text-destructive"
            onClick={leave}
            disabled={saving}
          >
            破棄して移動
          </Button>
          <Button onClick={saveAndLeave} loading={saving}>
            保存して移動
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
