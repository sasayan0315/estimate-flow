"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  CircleCheck,
  ClipboardList,
  FileText,
  SendHorizontal,
  Sparkles,
  TrendingUp,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { EvidencePane } from "@/components/estimate/evidence-pane";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STATUS_LABEL } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import type { AIAction, AIChange, Estimate, Line, Totals } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ChatMessage =
  | { id: number; role: "user"; text: string }
  | {
      id: number;
      role: "ai";
      text: string;
      notes?: string[];
      changes?: AIChange[];
      before?: Totals;
      after?: Totals;
      state?: "applied" | "reverted";
    };

export type AITab = "chat" | "evidence";
export interface AIRequest {
  action: AIAction;
  label: string;
  targetMargin?: number;
  prompt?: string;
}

const READ_PDF: AIRequest = { action: "extract_pdf", label: "サンプルPDF資料を読み込んで見積作成" };
const QUICK: (AIRequest & { icon: typeof FileText; tour?: string })[] = [
  { action: "adjust_margin", label: "粗利率30%へ自動調整", targetMargin: 0.3, icon: TrendingUp, tour: "margin" },
  { action: "propose_prices", label: "過去の類似案件から単価を提案", icon: ClipboardList },
];

export function AIPanel({
  estimate,
  lines,
  tab,
  onTab,
  messages,
  busy,
  locked,
  selected,
  onRequest,
  onUndo,
  onEvidence,
  onConfirm,
}: {
  estimate: Estimate;
  lines: Line[];
  tab: AITab;
  onTab: (t: AITab) => void;
  messages: ChatMessage[];
  /** 処理中の表示文。null なら待機中 */
  busy: string | null;
  locked: boolean;
  selected: Line | null;
  onRequest: (r: AIRequest) => void;
  onUndo: (messageId: number) => void;
  onEvidence: (lineId: string) => void;
  onConfirm: (lineId: string) => void;
}) {
  const [text, setText] = useState("");
  // 読み込んだかどうかは明細から求める。元に戻したり保存後に開き直したりしても、表示が食い違わない。
  const pdfLines = lines.filter((l) => l.id.startsWith("ai-") && l.source.document).length;
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, tab]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const prompt = text.trim();
    if (!prompt || busy) return;
    setText("");
    onRequest({ action: "free_text", label: prompt, prompt });
  }

  return (
    <aside
      id="ai-panel"
      aria-label="AI見積アシスタント"
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-(--r-card) border border-[#b4c8e8] bg-[#f6f9ff] shadow-card max-lg:h-[600px]"
    >
      <div className="flex h-[calc(var(--h-bar)+4px)] flex-none items-center gap-2 border-b border-[#b4c8e8] bg-[#e3ecfb] px-3.5 font-semibold whitespace-nowrap">
        <span className="grid size-[22px] place-items-center rounded-md bg-ai text-white">
          <Sparkles className="size-3.5" />
        </span>
        AIアシスタント
        <span
          className={cn(
            "ml-auto flex items-center gap-1.5 text-(length:--t-s) font-normal",
            busy ? "text-ai" : locked ? "text-muted-foreground" : "text-good",
          )}
        >
          <span className={cn("size-[7px] rounded-full bg-current", busy && "animate-pulse")} />
          {busy ? "処理中" : locked ? "停止中" : "待機中"}
        </span>
      </div>

      <Tabs value={tab} onValueChange={(v) => onTab(v as AITab)} className="min-h-0 flex-1 gap-0">
        <TabsList
          variant="line"
          className="h-(--h-bar)! w-full flex-none justify-start gap-4 border-b border-[#c9d7ec] p-0 px-3.5"
        >
          {(
            [
              ["chat", "AIチャット"],
              ["evidence", `根拠・過去類似案件（${estimate.similarCases.length}件）`],
            ] as const
          ).map(([v, label]) => (
            <TabsTrigger
              key={v}
              value={v}
              className="h-full flex-none rounded-none px-0 text-(length:--t-m) font-normal text-muted-foreground after:bottom-[-1px]! after:bg-primary! data-active:font-semibold data-active:text-primary"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="chat" className="flex min-h-0 flex-col">
          <div data-tour="extract" className="flex-none border-b border-[#dae4f3] px-3.5 py-2.5">
            {pdfLines > 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-[#a5d8c6] bg-good-soft px-2.5 py-1.5 text-(length:--t-s)">
                <CircleCheck className="size-4 flex-none text-good" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold" title={estimate.specDocument}>
                    {estimate.specDocument}
                  </span>
                  <span className="text-good">読み込み済み・{pdfLines}行を明細に追加</span>
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={!!busy || locked}
                onClick={() => onRequest(READ_PDF)}
                className="group flex w-full items-center gap-2.5 rounded-lg border border-primary-strong bg-primary px-3 py-2 text-left text-white shadow-[inset_0_-2px_0_rgb(0_0_0/.18),0_1px_3px_rgb(0_60_130/.35)] transition hover:bg-primary-strong active:scale-[0.98] disabled:pointer-events-none disabled:border-input disabled:bg-muted disabled:text-slate-500 disabled:shadow-none"
              >
                <FileText className="size-5 flex-none" />
                <span className="min-w-0 flex-1">
                  <span className="block text-(length:--t-m) leading-snug font-bold">{READ_PDF.label}</span>
                  <span className="block truncate text-(length:--t-xs) opacity-90">
                    PDF資料から明細を作成します（{estimate.specDocument}）
                  </span>
                </span>
                <ChevronRight className="size-4 flex-none transition-transform group-hover:translate-x-0.5" />
              </button>
            )}
          </div>
          <div
            ref={log}
            aria-live="polite"
            data-testid="chat-log"
            className="flex min-h-0 flex-1 flex-col gap-(--gap-m) overflow-y-auto px-3.5 py-3 text-(length:--t-m) leading-(--lh)"
          >
            {messages.map((m) =>
              m.role === "user" ? (
                <div
                  key={m.id}
                  className="max-w-[88%] flex-none self-end rounded-lg rounded-br-xs bg-[#d9e8fb] px-2.5 py-1.5 wrap-anywhere text-[#0d2f5c]"
                >
                  {m.text}
                </div>
              ) : (
                <AIMessage
                  key={m.id}
                  message={m}
                  locked={locked}
                  busy={!!busy}
                  onUndo={() => onUndo(m.id)}
                  onEvidence={onEvidence}
                />
              ),
            )}
            {busy && (
              <div className="flex flex-none items-center gap-2 text-muted-foreground">
                <span className="size-3 animate-spin rounded-full border-2 border-[#cdd3f2] border-t-ai" />
                {busy}
              </div>
            )}
          </div>
          <div className="flex-none border-t border-[#c9d7ec] bg-[#edf3fd] px-3.5 pt-(--py-sec) pb-3">
            <div className="grid gap-1.5">
              {QUICK.map(({ icon: Icon, tour, ...r }) => (
                <button
                  key={r.action}
                  type="button"
                  data-tour={tour}
                  disabled={!!busy || locked}
                  onClick={() => onRequest(r)}
                  className="group flex h-(--h-btn) items-center gap-2 rounded-(--r-c) border border-input bg-card px-2.5 text-left text-(length:--t-b) font-semibold shadow-btn transition hover:-translate-y-px hover:border-primary hover:bg-accent hover:shadow-md active:translate-y-0 active:scale-[0.98] active:shadow-none disabled:pointer-events-none disabled:bg-muted disabled:text-slate-500 disabled:shadow-none"
                >
                  <Icon className="size-3.5 text-primary" />
                  <span className="flex-1 truncate">{r.label}</span>
                  <ChevronRight className="size-3 text-slate-500 group-hover:text-primary" />
                </button>
              ))}
            </div>
            <form
              onSubmit={send}
              className="mt-2 flex rounded-(--r-c) border border-input bg-card shadow-[inset_0_1px_2px_rgb(15_23_42/.08)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 hover:border-primary"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                // 日本語変換の確定Enterでは送信しない
                onKeyDown={(e) => e.key === "Enter" && e.nativeEvent.isComposing && e.preventDefault()}
                disabled={!!busy || locked}
                aria-label="AIへの指示"
                placeholder={locked ? `${STATUS_LABEL[estimate.status]}のため指示できません` : "例：粗利率を35%にして"}
                className="h-(--h-btn) min-w-0 flex-1 bg-transparent px-2.5 text-(length:--t-m) outline-none placeholder:text-[#6b7a8f]"
              />
              <button
                type="submit"
                disabled={!!busy || locked || !text.trim()}
                aria-label="送信"
                className="m-[3px] grid w-8 place-items-center rounded bg-primary text-white transition hover:bg-primary-strong active:scale-95 disabled:bg-slate-300"
              >
                <SendHorizontal className="size-3.5" />
              </button>
            </form>
          </div>
        </TabsContent>

        <TabsContent value="evidence" className="min-h-0 overflow-y-auto">
          <EvidencePane estimate={estimate} lines={lines} selected={selected} locked={locked} onConfirm={onConfirm} />
        </TabsContent>
      </Tabs>
    </aside>
  );
}

const VISIBLE = 4;

function AIMessage({
  message: m,
  locked,
  busy,
  onUndo,
  onEvidence,
}: {
  message: Extract<ChatMessage, { role: "ai" }>;
  locked: boolean;
  busy: boolean;
  onUndo: () => void;
  onEvidence: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const changes = m.changes ?? [];
  const shown = all ? changes : changes.slice(0, VISIBLE);
  const showTotal = m.state && m.before && m.after;
  return (
    <div className="flex-none rounded-lg rounded-tl-xs border border-[#ccd8ea] bg-card px-2.5 py-2 shadow-card">
      <p>{m.text}</p>
      {shown.length > 0 && (
        <div className="my-1.5 overflow-hidden rounded-md border text-(length:--t-s)">
          {shown.map((c) => (
            <button
              key={c.lineId}
              type="button"
              onClick={() => onEvidence(c.lineId)}
              title="根拠を見る"
              className="flex w-full items-center gap-2 border-b border-line px-2 py-1 text-left leading-normal last:border-b-0 hover:bg-accent focus-visible:-outline-offset-2"
            >
              {c.type === "info" ? (
                <span className="min-w-0 flex-1">
                  <span className="block text-primary">{c.lineName || "（品名未入力）"}</span>
                  {c.evidence.note}
                </span>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate">{c.lineName || "（品名未入力）"}</span>
                  {c.overPastMax && (
                    <span
                      title={c.pastMax === null ? undefined : `過去最高単価 ${yen(c.pastMax)}円を超過`}
                      className="flex-none text-warn"
                    >
                      <TriangleAlert className="size-3" />
                    </span>
                  )}
                  <span className="flex-none">
                    {c.type === "add" ? (
                      <span className="font-semibold text-ai">＋{yen(c.amountDelta)}</span>
                    ) : (
                      <>
                        <span className="text-muted-foreground">{c.before === null ? "未入力" : yen(c.before)} → </span>
                        <b className="font-semibold">{yen(c.after ?? 0)}</b>
                      </>
                    )}
                  </span>
                </>
              )}
              <ChevronRight className="size-3 flex-none text-primary" />
            </button>
          ))}
          {changes.length > VISIBLE && (
            <button
              type="button"
              onClick={() => setAll(!all)}
              className="w-full border-b border-line px-2 py-1 text-left text-primary last:border-b-0 hover:bg-accent"
            >
              {all ? "折りたたむ" : `ほか${changes.length - VISIBLE}行を表示`}
            </button>
          )}
          {showTotal && (
            <div className="flex justify-between border-t bg-slate-50 px-2 py-1 font-semibold">
              <span>粗利率</span>
              <span>
                <span className="font-normal text-muted-foreground">{pct(m.before!.margin)} → </span>
                {pct(m.after!.margin)}
              </span>
            </div>
          )}
        </div>
      )}
      {m.notes?.map((n) => (
        <p key={n} className="text-(length:--t-b) text-warn">
          {n}
        </p>
      ))}
      {m.state && (
        <Button
          variant="outline"
          size="sm"
          className="mt-1.5"
          onClick={onUndo}
          disabled={m.state === "reverted" || locked || busy}
        >
          <Undo2 />
          {m.state === "reverted" ? "元に戻しました" : "この変更を元に戻す"}
        </Button>
      )}
    </div>
  );
}
