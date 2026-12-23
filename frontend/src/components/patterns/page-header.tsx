"use client";

import { GuardedLink } from "@/components/patterns/guarded-link";
import { cn } from "@/lib/utils";

/**
 * 画面上部の白い帯。検索条件や基本情報、主要なボタンを置く。
 * 現在地はメニューとパンくずで分かるので、h1 は読み上げ用にだけ出す。
 */
export function PageHeader({
  title,
  parent,
  current,
  className,
  children,
  below,
}: {
  title: string;
  /** 詳細画面のとき、パンくずに出す一覧 */
  parent?: { href: string; label: string };
  /** パンくずの末尾（見積番号など） */
  current?: string;
  className?: string;
  children: React.ReactNode;
  /** 帯の下に開く詳細条件など */
  below?: React.ReactNode;
}) {
  return (
    <div className="flex-none border-b bg-card">
      <h1 className="sr-only">{title}</h1>
      <div className={cn("page px-(--space-page) py-2", className)}>
        {parent && (
          <nav aria-label="パンくず" className="flex items-center gap-1.5 pl-1.5 text-(length:--text-body)">
            <GuardedLink href={parent.href} className="text-primary hover:underline">
              {parent.label}
            </GuardedLink>
            <span aria-hidden="true" className="text-slate-400">
              /
            </span>
            <span aria-current="page" className="font-semibold">
              {current}
            </span>
          </nav>
        )}
        {children}
      </div>
      {below}
    </div>
  );
}
