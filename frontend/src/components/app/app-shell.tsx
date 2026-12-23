"use client";

import { useEffect } from "react";
import { ApiLogDrawer } from "@/components/app/api-log-drawer";
import { AppHeader } from "@/components/app/app-header";
import { GuideTour } from "@/components/app/guide-tour";
import { NewEstimateDialog } from "@/components/app/new-estimate-dialog";
import { UnsavedGuard } from "@/components/app/unsaved-guard";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { logOpenStore, newEstimateStore } from "@/lib/app-state";
import { invalidateMasters } from "@/lib/masters";

export function AppShell({ children }: { children: React.ReactNode }) {
  const logOpen = logOpenStore.use();
  const creating = newEstimateStore.use();
  // 別のタブやほかの人がマスタを変えていることがあるので、この画面へ戻ってきたら選択肢を取り直す。
  useEffect(() => {
    window.addEventListener("focus", invalidateMasters);
    return () => window.removeEventListener("focus", invalidateMasters);
  }, []);
  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-dvh flex-col">
        <AppHeader />
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto" id="scroll-root">
          {children}
        </div>
        <ApiLogDrawer />
        <footer className="flex-none border-t bg-card py-0.5 text-center text-[11px] leading-4 text-muted-foreground">
          公開デモ環境（共有データ・実データ入力禁止）
        </footer>
      </div>
      <GuideTour />
      <UnsavedGuard />
      {creating && <NewEstimateDialog onClose={() => newEstimateStore.set(false)} />}
      <Toaster
        position="bottom-right"
        offset={{ bottom: logOpen ? 357 : 41, right: 20 }}
        mobileOffset={{ bottom: 37 }}
      />
    </TooltipProvider>
  );
}
