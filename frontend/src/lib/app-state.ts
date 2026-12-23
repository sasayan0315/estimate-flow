import { createStore } from "@/lib/store";

export type Density = "dense" | "relaxed";
/** app/layout.tsx の復元スクリプトと同じキー */
const DENSITY_KEY = "estimateflow:density";

// 初回描画の前に layout のスクリプトが data-density を付けるため、その値を正とする。
const initialDensity: Density =
  typeof document !== "undefined" && document.documentElement.dataset.density === "relaxed" ? "relaxed" : "dense";

export const densityStore = createStore<Density>(initialDensity, "dense");

export function setDensity(d: Density) {
  densityStore.set(d);
  document.documentElement.dataset.density = d;
  try {
    localStorage.setItem(DENSITY_KEY, d);
  } catch {
    // 保存できない環境でも切り替え自体は動かす
  }
}

/** ヘッダーやガイドから呼ぶ、編集画面側の操作。 */
export interface EditorHandle {
  estimateId: string;
  /** 申請後。AIパネルが承認ルートに替わり、ガイドの操作はできない */
  locked: boolean;
  save: () => Promise<boolean>;
  showChat: () => void;
  extract: () => void;
  adjustMargin: () => void;
  openEvidence: () => void;
  openPdf: () => void;
}

export const editorStore = createStore<EditorHandle | null>(null);
export const dirtyStore = createStore(false);
export const newEstimateStore = createStore(false);
export const logOpenStore = createStore(false);
/** デモ初期化のたびに増やす。useApiQuery と見積の編集画面が、これを見て読み込み直す。 */
export const resetStore = createStore(0);
/** ガイドと案内で使う代表案件 */
export const SAMPLE_ID = "EST-2026-0418";
/** null はガイド非表示 */
export const tourStore = createStore<number | null>(null);
/** 未保存の確認待ちになっている移動 */
export const pendingMoveStore = createStore<(() => void) | null>(null);

/** 未保存の変更があれば確認ダイアログを挟み、なければすぐに移動する。 */
export function guardedMove(move: () => void) {
  if (dirtyStore.get()) pendingMoveStore.set(() => move);
  else move();
}

/** ガイドを始める。編集できる案件を開いていなければ、代表案件へ移ってから始める。 */
export function startTour(push: (href: string) => void) {
  const editor = editorStore.get();
  if (editor && !editor.locked) return tourStore.set(0);
  guardedMove(() => {
    push(`/estimates/${SAMPLE_ID}`);
    tourStore.set(0);
  });
}
