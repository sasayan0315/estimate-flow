"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Compass,
  Database,
  Ellipsis,
  LayoutDashboard,
  List,
  Plus,
  RotateCcw,
  Rows2,
  Rows4,
  SquareTerminal,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FailureNotice } from "@/components/patterns/failure-notice";
import { GuardedLink } from "@/components/patterns/guarded-link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMutation } from "@/hooks/use-mutation";
import { api } from "@/lib/api";
import { apiLog } from "@/lib/api-log";
import {
  densityStore,
  dirtyStore,
  guardedMove,
  logOpenStore,
  newEstimateStore,
  resetStore,
  setDensity,
  startTour,
} from "@/lib/app-state";
import { invalidateMasters } from "@/lib/masters";
import { cn } from "@/lib/utils";

/** rest は、幅の足りない画面では読み上げにだけ残す文字 */
const NAV = [
  { href: "/dashboard", label: "ダッシュボード", rest: "", icon: LayoutDashboard },
  { href: "/estimates", label: "見積一覧", rest: "", icon: List },
  { href: "/masters", label: "マスタ", rest: "管理", icon: Database },
];

const headerButton =
  "inline-flex h-7 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-xs text-slate-700 shadow-btn transition hover:border-primary hover:bg-accent hover:text-primary-strong active:scale-[0.98]";

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const dirty = dirtyStore.use();
  const logOpen = logOpenStore.use();
  const logCount = apiLog.use().length;
  const [resetOpen, setResetOpen] = useState(false);

  const guide = () => startTour(router.push);
  const toggleLog = () => logOpenStore.set((v) => !v);
  function createNew() {
    if (!dirtyStore.get()) return newEstimateStore.set(true);
    // 編集中の内容の扱いを決めてもらい、一覧へ移ってから入力欄を開く。
    guardedMove(() => {
      router.push("/estimates");
      newEstimateStore.set(true);
    });
  }

  return (
    <header className="flex-none border-t-[3px] border-b border-t-primary border-b-[#cbd5e1] bg-white">
      <div className="relative mx-auto flex h-(--header-height) max-w-[1440px] items-stretch gap-1 px-(--space-page)">
        <GuardedLink
          href="/dashboard"
          aria-label="EstimateFlow ダッシュボードへ"
          className="flex items-center gap-2 md:mr-1 lg:mr-5"
        >
          <svg viewBox="0 0 20 20" className="size-6 flex-none" aria-hidden="true">
            <rect width="20" height="20" rx="4.5" fill="#0066CC" />
            <path
              d="M5 6.5h10M5 10h6M5 13.5h3.5M12 13.5l1.5 1.5 2.5-3.5"
              stroke="#fff"
              strokeWidth="1.6"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="hidden text-sm font-bold tracking-wide md:inline">EstimateFlow</span>
          <span className="hidden rounded border border-input px-1 text-[10px] leading-4 text-muted-foreground xl:inline">
            DEMO
          </span>
        </GuardedLink>

        <nav aria-label="メイン" className="flex items-stretch gap-1 md:gap-2">
          {NAV.map(({ href, label, rest, icon: Icon }) => (
            <GuardedLink
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className="relative flex items-center gap-1.5 px-0.5 text-xs whitespace-nowrap text-slate-700 transition-colors hover:bg-accent hover:text-primary-strong focus-visible:-outline-offset-2 aria-[current=page]:font-semibold aria-[current=page]:text-primary-strong aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-0 aria-[current=page]:after:h-[3px] aria-[current=page]:after:bg-primary md:px-3 md:text-[13px]"
            >
              <Icon className="hidden size-4 lg:block" />
              <span>
                {label}
                {rest && <span className="max-md:sr-only">{rest}</span>}
              </span>
            </GuardedLink>
          ))}
          <button
            type="button"
            onClick={createNew}
            className="flex h-7 items-center gap-1 self-center rounded-md border border-primary bg-accent px-1.5 text-[13px] font-semibold whitespace-nowrap text-primary-strong transition hover:bg-primary hover:text-white active:scale-[0.98] md:px-3"
          >
            <Plus className="size-3.5" />
            <span className="max-md:sr-only">新規見積</span>
          </button>
        </nav>

        {/* 幅の狭い画面では場所を取らないよう、ロゴの角に点だけを重ねる */}
        {dirty && (
          <span
            data-testid="dirty-badge"
            className="ml-2 flex items-center gap-1.5 self-center rounded-full border border-amber-400 bg-amber-100 px-2 py-1 text-[11px] leading-none font-semibold text-amber-900 max-md:absolute max-md:top-1 max-md:left-7 max-md:ml-0 max-md:p-1"
            title="未保存の変更があります"
          >
            <span className="size-1.5 rounded-full bg-amber-600" />
            <span className="max-lg:sr-only">未保存</span>
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5 md:gap-2">
          <DensitySwitch />
          <button
            type="button"
            onClick={guide}
            className={cn(headerButton, "hidden border-primary/50 text-primary-strong lg:inline-flex")}
          >
            <Compass className="size-3.5" />
            30秒ガイド
          </button>
          <button
            type="button"
            onClick={toggleLog}
            aria-pressed={logOpen}
            className={cn(
              headerButton,
              "hidden lg:inline-flex aria-pressed:border-good aria-pressed:bg-good-soft aria-pressed:text-good",
            )}
          >
            <SquareTerminal className="size-3.5" />
            API Log
            <span className="rounded bg-slate-200 px-1 font-mono text-[10px] text-slate-700">{logCount}</span>
          </button>
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className={cn(headerButton, "hidden lg:inline-flex")}
          >
            <RotateCcw className="size-3.5" />
            デモ初期化
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className={cn(headerButton, "px-1.5 lg:hidden")} aria-label="メニュー">
              <Ellipsis className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={guide}>
                <Compass />
                30秒ガイド
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={toggleLog}>
                <SquareTerminal />
                API Log
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setResetOpen(true)}>
                <RotateCcw />
                デモ初期化
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <span
            className="hidden size-7 place-items-center rounded-full bg-slate-700 text-[11px] font-semibold text-white xl:grid"
            title="青木 はな（デモユーザー）"
          >
            青
          </span>
        </div>
      </div>
      <ResetDialog open={resetOpen} onOpenChange={setResetOpen} />
    </header>
  );
}

function DensitySwitch() {
  const density = densityStore.use();
  return (
    <div
      role="group"
      aria-label="表示密度"
      data-tour="density"
      className="relative grid flex-none grid-cols-2 rounded-lg bg-[#e2e8f0] p-[3px] ring-1 ring-[#cbd5e1]"
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-md bg-white shadow transition-transform duration-200",
          density === "relaxed" && "translate-x-full",
        )}
      />
      {(
        [
          ["dense", "高密度", "（実務）", Rows4],
          ["relaxed", "ゆったり", "（閲覧）", Rows2],
        ] as const
      ).map(([v, label, note, Icon]) => (
        <button
          key={v}
          type="button"
          aria-pressed={density === v}
          onClick={() => setDensity(v)}
          className="relative flex h-6 items-center justify-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap text-slate-600 md:px-2 transition-colors hover:text-slate-900 aria-pressed:font-semibold aria-pressed:text-primary-strong"
        >
          <Icon className="size-3.5" />
          <span className="max-lg:sr-only">{label}</span>
          <span className="hidden min-[1400px]:inline">{note}</span>
        </button>
      ))}
    </div>
  );
}

function ResetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { run, busy, failure, dismiss } = useMutation();
  const dirty = dirtyStore.use();
  const pathname = usePathname();
  const router = useRouter();

  async function reset() {
    const r = await run(api.reset);
    if (!r) return;
    dirtyStore.set(false);
    invalidateMasters();
    onOpenChange(false);
    const id = /^\/estimates\/([^/]+)/.exec(pathname)?.[1];
    if (id && !r.ids.includes(decodeURIComponent(id))) {
      // 新しく作った見積は初期化で消える。同じ画面で読み直すと404になるため、一覧へ移る。
      router.replace("/estimates");
      toast.success(`${r.restored}案件を初期状態に戻しました`, {
        description: "表示していた見積は初期化で消えたため、一覧へ移動しました",
      });
      return;
    }
    resetStore.set((n) => n + 1);
    toast.success(`${r.restored}案件を初期状態に戻しました`);
  }

  return (
    <AlertDialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>デモデータを初期化しますか？</AlertDialogTitle>
          <AlertDialogDescription>
            保存・申請した内容と、新しく作った見積は消え、最初の28案件に戻ります。取引先と商品のマスタも元に戻ります。
            {dirty && "編集中の未保存の変更も失われます。"}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure && <FailureNotice failure={failure} onDismiss={dismiss} />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>キャンセル</AlertDialogCancel>
          <Button variant="destructive" loading={busy} onClick={reset}>
            初期化する
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
