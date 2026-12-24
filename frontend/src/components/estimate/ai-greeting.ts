import type { ChatMessage } from "@/components/estimate/ai-panel";
import type { AIChange, Estimate } from "@/lib/types";

/** 見積を開いたときの最初のメッセージ。次に見るべき行だけを伝える。件数や粗利率は画面のほかの場所にある。 */
export function greeting(e: Estimate): ChatMessage {
  if (!e.lines.length)
    return {
      id: 0,
      role: "ai",
      text: "明細はまだありません。PDF資料を読み込むと、品目を明細に入れます。",
    };
  const checks = e.lines.filter((l) => l.source.kind === "check");
  const text = checks.length
    ? "確認が必要な明細です。押すと根拠を開きます。"
    : "粗利の調整や単価の提案を、下のボタンか文章で指示できます。";
  return {
    id: 0,
    role: "ai",
    text,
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
