import type { ChatMessage } from "@/components/estimate/ai-panel";
import { isLocked, MARGIN_TARGET } from "@/lib/estimate";
import { pct } from "@/lib/format";
import type { AIChange, Estimate } from "@/lib/types";

/** 見積を開いたときの最初のメッセージ。いまの状態と、次に見るべき行を伝える。 */
export function greeting(e: Estimate): ChatMessage {
  if (!e.lines.length)
    return {
      id: 0,
      role: "ai",
      text: "明細はまだありません。上の「サンプルPDF資料を読み込んで見積作成」を押すと、資料の品目を明細に入れます。",
    };
  const checks = e.lines.filter((l) => l.source.kind === "check");
  const ai = e.lines.some((l) => l.source.kind !== "manual");
  const { margin } = e.totals;
  const text = ai
    ? `この見積には、下書き済みの明細が${e.lines.length}行あります。${checks.length ? `確認が必要な行が${checks.length}件あります。` : ""}`
    : `この見積には、手入力の明細が${e.lines.length}行あります。PDF資料を読み込むと、足りない品目を追加できます。`;
  const gap =
    margin !== null && margin < MARGIN_TARGET && !isLocked(e.status)
      ? `粗利率は${pct(margin)}で、目標の${MARGIN_TARGET * 100}%まであと${((MARGIN_TARGET - margin) * 100).toFixed(1)}ptです。`
      : "";
  return {
    id: 0,
    role: "ai",
    text: text + gap,
    changes: checks.map((l): AIChange => ({
      type: "info",
      lineId: l.id,
      lineName: l.name,
      before: null,
      after: null,
      amountDelta: 0,
      pastMax: null,
      overPastMax: false,
      evidence: l.source,
    })),
  };
}
