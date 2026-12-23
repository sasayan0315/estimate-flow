"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { AIRequest, ChatMessage } from "@/components/estimate/ai-panel";
import { greeting } from "@/components/estimate/ai-greeting";
import { api } from "@/lib/api";
import { toApiError, withMinDuration } from "@/lib/api-client";
import { applySuggestion, revertChanges } from "@/lib/estimate";
import type { AIAction, AIChange, Estimate, Line } from "@/lib/types";

/** AIの処理中に順に出す文言。動作を足したときの書き忘れは型で気づける。 */
const PHASES: Record<AIAction, [string, string]> = {
  extract_pdf: ["PDF資料を読み取っています", "品目と数量を明細に当てはめています"],
  adjust_margin: ["明細ごとの粗利率を確認しています", "売価単価を計算しています"],
  propose_prices: ["過去案件を検索しています", "単価を比較しています"],
  free_text: ["指示を読み取っています", "明細を確認しています"],
};

/**
 * AIアシスタントの会話と、提案の反映・取り消し。
 *
 * 応答を待つ間も編集や画面の移動ができるため、応答が届いた時点で前提が変わっていることがある。
 * 1回の依頼に1つの AbortController を持たせ、申請・画面の移動・読み込み直しで cancel する。
 * cancel した依頼の応答は、届いても明細・会話・トーストのどれにも触れない。
 */
export function useAIAssistant({
  initial,
  getLines,
  isEditable,
  onLines,
  onUndoable,
}: {
  initial: Estimate;
  /** いま画面にある明細。応答が届いた時点の値を読むため、値ではなく関数で受け取る */
  getLines: () => Line[];
  isEditable: () => boolean;
  /** 明細を差し替え、変わった行を光らせる */
  onLines: (lines: Line[], changedIds: string[]) => void;
  /** 「元に戻す」つきのトーストを出す */
  onUndoable: (text: string, undo: () => void) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [greeting(initial)]);
  const [phase, setPhase] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const messageId = useRef(1);
  const undoable = useRef(new Map<number, AIChange[]>());

  const say = (m: ChatMessage) => setMessages((ms) => [...ms, m]);

  /** 進行中の依頼をやめる。notice を渡すと、やめた理由を会話に残す。 */
  const cancel = useCallback((notice?: string) => {
    if (!running.current) return;
    running.current.abort();
    running.current = null;
    setPhase(null);
    if (notice) say({ id: messageId.current++, role: "ai", text: notice });
  }, []);
  useEffect(() => () => cancel(), [cancel]);

  async function run(r: AIRequest) {
    if (running.current || !isEditable()) return;
    const ctl = new AbortController();
    running.current = ctl;
    say({ id: messageId.current++, role: "user", text: r.label });
    const id = messageId.current++;
    const [first, second] = PHASES[r.action];
    setPhase(first);
    const timer = setTimeout(() => !ctl.signal.aborted && setPhase(second), 550);
    try {
      const { action, targetMargin, prompt } = r;
      const res = await withMinDuration(
        api.suggest(initial.id, { action, targetMargin, prompt, lines: getLines() }, ctl.signal),
        action === "extract_pdf" ? 1600 : 1100,
      );
      if (ctl.signal.aborted) return;
      const { lines, applied } = applySuggestion(getLines(), res);
      if (applied.length) {
        undoable.current.set(id, applied);
        onLines(
          lines,
          applied.map((c) => c.lineId),
        );
        onUndoable(
          applied[0].type === "add"
            ? `AIが${applied.length}行を追加しました`
            : `AIが${applied.length}行の売価を変更しました`,
          () => undo(id),
        );
      }
      const { message: text, notes, changes, before, after } = res;
      say({ id, role: "ai", text, notes, changes, before, after, state: applied.length ? "applied" : undefined });
    } catch (e) {
      if (!ctl.signal.aborted) say({ id, role: "ai", text: `処理できませんでした。${toApiError(e).message}` });
    } finally {
      clearTimeout(timer);
      if (running.current === ctl) {
        running.current = null;
        setPhase(null);
      }
    }
  }

  function undo(id: number) {
    const changes = undoable.current.get(id);
    if (!changes) return;
    if (!isEditable()) return void toast.error("申請中のため元に戻せません");
    undoable.current.delete(id);
    const { lines, kept } = revertChanges(getLines(), changes);
    onLines(
      lines,
      changes.filter((c) => c.type === "update").map((c) => c.lineId),
    );
    setMessages((ms) => ms.map((m) => (m.id === id && m.role === "ai" ? { ...m, state: "reverted" } : m)));
    toast.success(
      kept ? `AIの変更を元に戻しました（あとから直した${kept}行は残しました）` : "AIの変更を元に戻しました",
    );
  }

  return { messages, phase, run, undo, cancel };
}
