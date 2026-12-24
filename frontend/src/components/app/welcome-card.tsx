"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { newEstimateStore, startTour } from "@/lib/app-state";
import { createStore } from "@/lib/store";

const VISITED = "estimateflow:visited";
const FIRST_SESSION = "estimateflow:first-session";
const visible = createStore(false);
/** ガイドのボタンの合図。初回に一度だけ動かし、別の画面でこのカードが出ても繰り返さない。 */
const hintStore = createStore(false);

/** 初回訪問（同じタブで見ている間）だけ true。閉じたら以後は出さない。 */
function isFirstVisit() {
  try {
    if (!localStorage.getItem(VISITED)) {
      localStorage.setItem(VISITED, "1");
      sessionStorage.setItem(FIRST_SESSION, "1");
      hintStore.set(true);
    }
    return sessionStorage.getItem(FIRST_SESSION) === "1";
  } catch {
    return false;
  }
}

function dismiss() {
  visible.set(false);
  try {
    sessionStorage.removeItem(FIRST_SESSION);
  } catch {
    // 保存できない環境でも、この画面では閉じる
  }
}

export function WelcomeCard() {
  const router = useRouter();
  const show = visible.use();
  const hint = hintStore.use();
  useEffect(() => visible.set(isFirstVisit()), []);
  if (!show) return null;
  return (
    <section
      aria-label="はじめての方へ"
      className="relative mx-(--space-page) mt-(--space-gap) flex flex-none animate-in flex-wrap items-center gap-x-5 gap-y-2.5 rounded-(--radius-card) border bg-card py-2.5 pr-11 pl-4 duration-200 fade-in"
    >
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-sm font-bold">はじめての方へ</h2>
        <p className="text-(length:--text-data) text-slate-700">
          PDF資料と過去案件から、AIが見積を下書きするデモです。データはすべて架空なので、自由に触れます。
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="recommended"
          data-hint={hint || undefined}
          onAnimationEnd={() => hintStore.set(false)}
          onClick={() => {
            dismiss();
            startTour(router.push);
          }}
        >
          30秒ガイドで体験する
          <ArrowRight className="transition-transform motion-safe:group-hover/button:translate-x-0.5" />
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            dismiss();
            newEstimateStore.set(true);
          }}
        >
          新規見積を作ってみる
        </Button>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="案内を閉じる"
        className="absolute top-2 right-2 grid size-7 place-items-center rounded text-slate-600 hover:bg-secondary hover:text-slate-900"
      >
        <X className="size-4" />
      </button>
    </section>
  );
}
