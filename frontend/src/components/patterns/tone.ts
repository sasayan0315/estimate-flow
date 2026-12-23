/**
 * 意味で選ぶ配色。部品には色ではなく tone を渡し、色の対応はここだけで決める。
 * neutral：対象外・下書き、info：完了や選択、ai：AIが作ったもの、good / warn / bad：良い・注意・問題。
 */
export type Tone = "neutral" | "info" | "ai" | "good" | "warn" | "bad";

export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-slate-600",
  info: "text-primary-strong",
  ai: "text-ai",
  good: "text-good",
  warn: "text-warn",
  bad: "text-destructive",
};
export const TONE_SOFT: Record<Tone, string> = {
  neutral: "bg-slate-100",
  info: "bg-accent",
  ai: "bg-ai-soft",
  good: "bg-good-soft",
  warn: "bg-warn-soft",
  bad: "bg-bad-soft",
};
/** 棒グラフなどの塗り */
export const TONE_FILL: Record<Tone, string> = {
  neutral: "bg-slate-400",
  info: "bg-primary",
  ai: "bg-ai",
  good: "bg-good-fill",
  warn: "bg-warn-fill",
  bad: "bg-destructive",
};
