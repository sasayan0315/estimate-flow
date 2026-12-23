"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { dirtyStore, guardedMove } from "@/lib/app-state";

/** 画面を移るリンク。未保存の変更があれば移動を止め、確認ダイアログを挟む。編集画面から見えるリンクに使う。 */
export function GuardedLink({ href, ...props }: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(e) => {
        if (!dirtyStore.get()) return;
        e.preventDefault();
        guardedMove(() => router.push(href));
      }}
    />
  );
}
