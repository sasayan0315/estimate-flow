"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Compass, Ellipsis, List, PencilLine, RotateCcw, Rows2, Rows4, SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api, ApiError, withMinDuration } from "@/lib/api";
import { apiLog } from "@/lib/api-log";
import { densityStore, dirtyStore, editorStore, guardedMove, lastEstimateStore, logOpenStore, resetStore, setDensity, tourStore } from "@/lib/app-state";
import { cn } from "@/lib/utils";

const headerButton =
  "inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/60 px-2.5 text-xs text-slate-200 transition hover:border-slate-500 hover:bg-slate-700 hover:text-white active:scale-[0.98] focus-visible:outline-sky-400";

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const dirty = dirtyStore.use();
  const logOpen = logOpenStore.use();
  const logCount = apiLog.use().length;
  const last = lastEstimateStore.use();
  const [resetOpen, setResetOpen] = useState(false);
  const isList = pathname === "/estimates";

  function startTour() {
    const editor = editorStore.get();
    if (!editor || editor.locked) {
      // 編集できる案件でないと操作を試せないため、AI下書きの案件を開く。
      guardedMove(() => {
        router.push("/estimates/EST-2026-0418");
        tourStore.set(0);
      });
      return;
    }
    tourStore.set(0);
  }
  const toggleLog = () => logOpenStore.set((v) => !v);

  return (
    <header className="flex h-(--h-nav) flex-none items-stretch gap-1 border-b border-slate-950 bg-navy px-3 text-white shadow-[0_1px_4px_rgb(15_23_42/.35)] lg:px-4">
      <div className="mr-1 flex items-center gap-2 lg:mr-5">
        <svg viewBox="0 0 20 20" className="size-6 flex-none" aria-hidden="true">
          <rect width="20" height="20" rx="4.5" fill="#1D7FE0" />
          <path d="M5 6.5h10M5 10h6M5 13.5h3.5M12 13.5l1.5 1.5 2.5-3.5" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="hidden text-sm font-semibold tracking-wide sm:inline">EstimateFlow</span>
        <span className="hidden rounded border border-slate-600 px-1 text-[10px] leading-4 text-slate-300 xl:inline">DEMO</span>
      </div>

      <nav aria-label="メイン" className="flex items-stretch">
        {[
          { href: "/estimates", label: "見積一覧", short: "一覧", icon: List, active: isList },
          { href: `/estimates/${last}`, label: "見積編集", short: "編集", icon: PencilLine, active: !isList },
        ].map((n) => (
          <Link
            key={n.label}
            href={n.href}
            prefetch={false}
            aria-current={n.active ? "page" : undefined}
            onNavigate={(e) => {
              if (n.active || !dirtyStore.get()) return;
              e.preventDefault();
              guardedMove(() => router.push(n.href));
            }}
            className={cn(
              "relative flex items-center gap-1.5 px-2.5 text-[13px] whitespace-nowrap text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:-outline-offset-2 focus-visible:outline-sky-400 sm:px-3.5",
              n.active && "bg-slate-800/80 font-semibold text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-sky-400",
            )}
          >
            <n.icon className="hidden size-4 sm:block" />
            <span className="sm:hidden">{n.short}</span>
            <span className="hidden sm:inline">{n.label}</span>
          </Link>
        ))}
      </nav>

      {dirty && (
        <span data-testid="dirty-badge" className="ml-1 flex items-center gap-1.5 self-center rounded-full bg-amber-400 px-1.5 py-1.5 text-[11px] leading-none font-semibold text-amber-950 sm:ml-2 sm:px-2 sm:py-1" title="未保存の変更があります">
          <span className="size-1.5 rounded-full bg-amber-800" />
          <span className="sr-only sm:not-sr-only">未保存</span>
        </span>
      )}

      <div className="ml-auto flex items-center gap-2">
        <DensitySwitch />
        <button type="button" onClick={startTour} className={cn(headerButton, "hidden border-sky-700 bg-sky-900/50 text-sky-100 lg:inline-flex")}>
          <Compass className="size-3.5" />
          30秒ガイド
        </button>
        <button type="button" onClick={toggleLog} aria-pressed={logOpen} className={cn(headerButton, "hidden lg:inline-flex aria-pressed:border-emerald-500 aria-pressed:bg-emerald-900/60 aria-pressed:text-emerald-100")}>
          <SquareTerminal className="size-3.5" />
          API Log
          <span className="rounded bg-slate-950/60 px-1 font-mono text-[10px]">{logCount}</span>
        </button>
        <button type="button" onClick={() => setResetOpen(true)} className={cn(headerButton, "hidden lg:inline-flex")}>
          <RotateCcw className="size-3.5" />
          デモ初期化
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className={cn(headerButton, "px-1.5 lg:hidden")} aria-label="メニュー">
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={startTour}><Compass />30秒ガイド</DropdownMenuItem>
            <DropdownMenuItem onSelect={toggleLog}><SquareTerminal />API Log</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setResetOpen(true)}><RotateCcw />デモ初期化</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="hidden size-7 place-items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-900 xl:grid" title="青木 はな（デモユーザー）">青</span>
      </div>
      <ResetDialog open={resetOpen} onOpenChange={setResetOpen} />
    </header>
  );
}

function DensitySwitch() {
  const density = densityStore.use();
  return (
    <div role="group" aria-label="表示密度" data-tour="density" className="relative grid grid-cols-2 rounded-lg bg-slate-950/70 p-[3px] ring-1 ring-slate-700">
      <span aria-hidden className={cn("absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-md bg-white shadow transition-transform duration-200", density === "relaxed" && "translate-x-full")} />
      {([["dense", "高密度", "（実務）", Rows4], ["relaxed", "ゆったり", "（閲覧）", Rows2]] as const).map(([v, label, note, Icon]) => (
        <button
          key={v}
          type="button"
          aria-pressed={density === v}
          onClick={() => setDensity(v)}
          className="relative flex h-6 items-center justify-center gap-1 rounded-md px-2 text-xs whitespace-nowrap text-slate-300 transition-colors hover:text-white focus-visible:outline-sky-400 aria-pressed:font-semibold aria-pressed:text-primary-strong"
        >
          <Icon className="hidden size-3.5 sm:block" />
          {label}
          <span className="hidden xl:inline">{note}</span>
        </button>
      ))}
    </div>
  );
}

function ResetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const dirty = dirtyStore.use();

  async function reset() {
    setBusy(true);
    try {
      const r = await withMinDuration(api.reset(), 400);
      dirtyStore.set(false);
      resetStore.set((n) => n + 1);
      onOpenChange(false);
      toast.success(`${r.restored}案件を初期状態に戻しました`);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>デモデータを初期化しますか？</AlertDialogTitle>
          <AlertDialogDescription>
            保存・申請した内容と、新しく作った見積は消え、最初の12案件に戻ります。
            {dirty && "編集中の未保存の変更も失われます。"}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>キャンセル</AlertDialogCancel>
          <Button variant="destructive" loading={busy} onClick={reset}>初期化する</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
