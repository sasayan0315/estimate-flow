"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ApprovalPanel, type ReviewAction } from "@/components/estimate/approval-panel";
import { greeting } from "@/components/estimate/ai-greeting";
import { AIPanel, type AIRequest, type ChatMessage } from "@/components/estimate/ai-panel";
import { spotEvidence } from "@/components/estimate/evidence-pane";
import { ErrorBanner, jumpToField } from "@/components/estimate/error-banner";
import { EstimateHeader } from "@/components/estimate/estimate-header";
import { KpiBar } from "@/components/estimate/kpi-bar";
import { LinesTable, type Flash } from "@/components/estimate/lines-table";
import { ProductPicker, type LineChoice } from "@/components/estimate/product-picker";
import { PdfDialog } from "@/components/estimate/pdf-dialog";
import type { SideTab } from "@/components/estimate/side-tabs";
import { SubmitDialog } from "@/components/estimate/submit-dialog";
import { api, ApiError, toPayload, withMinDuration, type EstimateDraft } from "@/lib/api";
import { dirtyStore, editorStore, resetStore } from "@/lib/app-state";
import {
  applySuggestion,
  approvalViolations,
  blankLine,
  insertLine,
  isLocked,
  moveLine,
  productLine,
  revertChanges,
  STATUS_LABEL,
  sum,
  validateHeader,
  validateLine,
} from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import { useMasters } from "@/lib/masters";
import type { AIAction, AIChange, Estimate, FieldError, Line, Violation } from "@/lib/types";

const FLASH_MS = 2800;
/** AIの処理中に順に出す文言。動作を足したときの書き忘れは型で気づける。 */
const PHASES: Record<AIAction, [string, string]> = {
  extract_pdf: ["PDF資料を読み取っています", "品目と数量を明細に当てはめています"],
  adjust_margin: ["明細ごとの粗利率を確認しています", "売価単価を計算しています"],
  propose_prices: ["過去案件を検索しています", "単価を比較しています"],
  free_text: ["指示を読み取っています", "明細を確認しています"],
};

const REVIEWED: Record<ReviewAction, string> = {
  approve: "承認しました",
  reject: "差し戻しました",
  withdraw: "申請を取り下げました",
  markSent: "顧客へ提出済みにしました",
};

const toDraft = (e: Estimate): EstimateDraft => ({
  title: e.title,
  customerId: e.customerId,
  assigneeId: e.assigneeId,
  status: e.status,
  issueDate: e.issueDate,
  validUntil: e.validUntil,
  lines: e.lines,
});
const fingerprint = (d: EstimateDraft) => JSON.stringify(toPayload(d));

/**
 * 見積の編集画面。最後に保存した内容（saved）と編集中の内容（draft）を分けて持ち、
 * 未保存の判定・KPIの増減・取り消しをすべてこの差から求める。
 */
export function EstimateEditor({ initial }: { initial: Estimate }) {
  const masters = useMasters();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => toDraft(initial));
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldError[]>([]);
  const [serverViolations, setServerViolations] = useState<Violation[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<"submit" | "pdf" | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [tab, setTab] = useState<SideTab>("main");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [greeting(initial)]);
  const [aiPhase, setAiPhase] = useState<string | null>(null);

  const messageId = useRef(1);
  const undoable = useRef(new Map<number, AIChange[]>());
  const undoToasts = useRef(new Set<string | number>());

  const { lines } = draft;
  const locked = isLocked(saved.status);
  const dirty = useMemo(() => fingerprint(draft) !== fingerprint(toDraft(saved)), [draft, saved]);
  const totals = useMemo(() => sum(lines), [lines]);
  const savedTotals = useMemo(() => sum(saved.lines), [saved]);
  const lineErrors = useMemo(
    () => new Map(lines.map((l) => [l.id, validateLine(l)] as const).filter(([, e]) => e.length)),
    [lines],
  );
  const headerErrors = useMemo(() => validateHeader(draft), [draft]);
  const clientErrors = useMemo(() => [...headerErrors, ...[...lineErrors.values()].flat()], [headerErrors, lineErrors]);
  const errors = clientErrors.length ? clientErrors : serverErrors;
  const selected = lines.find((l) => l.id === selectedId) ?? null;
  const checkCount = lines.filter((l) => l.source.kind === "check").length;

  // 非同期処理やトーストのボタンから、常に最新の状態を読むための参照。
  const latest = useRef({ draft, saved, dirty, clientErrors });
  useLayoutEffect(() => {
    latest.current = { draft, saved, dirty, clientErrors };
  });

  /** 下書きを書き換える唯一の入口。サーバー由来のエラーは、内容が変わった時点で古くなるため消す。 */
  const edit = useCallback((fn: (d: EstimateDraft) => EstimateDraft) => {
    setDraft(fn);
    setServerErrors([]);
    setServerViolations(null);
  }, []);
  const editLines = useCallback((fn: (l: Line[]) => Line[]) => edit((d) => ({ ...d, lines: fn(d.lines) })), [edit]);

  const highlight = useCallback(
    (ids: string[]) => setFlash((f) => (ids.length ? { ids: new Set(ids), phase: f?.phase === 1 ? 2 : 1 } : null)),
    [],
  );
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  const undoToast = useCallback((text: string, undo: () => void) => {
    const id = toast.success(text, { duration: 8000, action: { label: "元に戻す", onClick: undo } });
    undoToasts.current.add(id);
  }, []);

  /* ---- 明細の操作 ---- */
  const actions = useMemo(
    () => ({
      patch: (id: string, p: Partial<Line>) => editLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...p } : l))),
      move: (id: string, dir: -1 | 1) => editLines((ls) => moveLine(ls, id, dir, initial.categories.length)),
      remove: (id: string) => {
        const ls = latest.current.draft.lines;
        const i = ls.findIndex((l) => l.id === id);
        if (i < 0) return;
        const line = ls[i];
        editLines((cur) => cur.filter((l) => l.id !== id));
        undoToast(`「${line.name || "品名未入力の行"}」を削除しました`, () => {
          if (isLocked(latest.current.saved.status)) return void toast.error("申請中のため元に戻せません");
          editLines((cur) => (cur.some((l) => l.id === id) ? cur : insertLine(cur, line, i)));
          highlight([id]);
        });
      },
      evidence: (id: string) => {
        setSelectedId(id);
        setTab("evidence");
        setTimeout(spotEvidence); // 切り替わったタブが描かれてから
        // 1列表示では右ペインが明細の下にあるため、見える位置まで動かす。
        if (!matchMedia("(min-width: 1160px)").matches)
          document.getElementById("side-panel")?.scrollIntoView({ block: "start", behavior: "smooth" });
      },
    }),
    [editLines, highlight, undoToast, initial.categories.length],
  );

  function addLine(category: number, choice: LineChoice) {
    const p = "productId" in choice ? masters?.products.find((x) => x.id === choice.productId) : undefined;
    const line = p ? productLine(p, category, saved.scale) : blankLine(category, "name" in choice ? choice.name : "");
    editLines((ls) => insertLine(ls, line));
    highlight([line.id]);
    // 次に入力する欄へ移す。商品を選んだら数量、手入力なら品名か原価。
    const field = p ? "quantity" : line.name ? "unitCost" : "name";
    setTimeout(() => document.querySelector<HTMLElement>(`[data-cell="${line.id}:${field}"]`)?.focus(), 60);
  }

  function confirmLine(id: string) {
    actions.patch(id, { source: { kind: "manual", note: "担当者が内容を確認済み" } });
    toast.success("確認済みにしました");
  }

  /* ---- AI ---- */
  const say = (m: Extract<ChatMessage, { role: "ai" }>) => setMessages((ms) => [...ms, m]);

  async function runAI(r: AIRequest) {
    if (aiPhase || locked) return;
    setTab("main");
    // updater は再実行されうるので、採番は外で済ませて純粋に保つ。
    const requestId = messageId.current++;
    const id = messageId.current++;
    setMessages((ms) => [...ms, { id: requestId, role: "user", text: r.label }]);
    const [first, second] = PHASES[r.action];
    setAiPhase(first);
    const timer = setTimeout(() => setAiPhase(second), 550);
    try {
      const res = await withMinDuration(
        api.suggest(saved.id, {
          action: r.action,
          targetMargin: r.targetMargin,
          prompt: r.prompt,
          lines: latest.current.draft.lines,
        }),
        r.action === "extract_pdf" ? 1600 : 1100,
      );
      const { lines: next, applied } = applySuggestion(latest.current.draft.lines, res);
      if (applied.length) {
        editLines(() => next);
        highlight(applied.map((c) => c.lineId));
        undoable.current.set(id, applied);
        undoToast(
          applied[0].type === "add"
            ? `AIが${applied.length}行を追加しました`
            : `AIが${applied.length}行の売価を変更しました`,
          () => undoAI(id),
        );
      }
      say({
        id,
        role: "ai",
        text: res.message,
        notes: res.notes,
        changes: res.changes,
        before: res.before,
        after: res.after,
        state: applied.length ? "applied" : undefined,
      });
    } catch (e) {
      say({ id, role: "ai", text: `処理できませんでした。${(e as Error).message}` });
    } finally {
      clearTimeout(timer);
      setAiPhase(null);
    }
  }

  function undoAI(id: number) {
    const changes = undoable.current.get(id);
    if (!changes) return;
    if (isLocked(latest.current.saved.status)) return void toast.error("申請中のため元に戻せません");
    undoable.current.delete(id);
    const { lines: next, kept } = revertChanges(latest.current.draft.lines, changes);
    editLines(() => next);
    highlight(changes.filter((c) => c.type === "update").map((c) => c.lineId));
    setMessages((ms) => ms.map((m) => (m.id === id && m.role === "ai" ? { ...m, state: "reverted" } : m)));
    toast.success(
      kept ? `AIの変更を元に戻しました（あとから直した${kept}行は残しました）` : "AIの変更を元に戻しました",
    );
  }

  /* ---- 保存・申請 ---- */
  function revealErrors() {
    setShowErrors(true);
    toast.error("入力エラーを直してください");
  }

  function handleError(e: unknown) {
    const err = e as ApiError;
    if (err.code === "validation_failed" && err.fields.length) {
      setServerErrors(err.fields);
      setShowErrors(true);
    }
    toast.error(
      err.message,
      err.code === "version_conflict"
        ? { duration: 12000, action: { label: "最新を読み込む", onClick: () => resetStore.set((n) => n + 1) } }
        : undefined,
    );
  }

  /** 保存してサーバーの計算結果を取り込む。入力エラーや通信エラーなら null。 */
  async function persist(): Promise<Estimate | null> {
    const { draft: sent, saved: base, clientErrors: errs } = latest.current;
    if (errs.length) {
      revealErrors();
      return null;
    }
    try {
      const res = await withMinDuration(api.save(base.id, base.version, sent), 450);
      setSaved(res);
      setDraft((cur) => (cur === sent ? toDraft(res) : cur)); // 保存中に編集していたら、その内容を残す
      setShowErrors(false);
      return res;
    } catch (e) {
      handleError(e);
      return null;
    }
  }

  async function save(): Promise<boolean> {
    if (saving || locked) return false;
    if (!latest.current.dirty) return true;
    setSaving(true);
    const res = await persist();
    setSaving(false);
    if (res)
      toast.success("保存しました", {
        description: `見積金額 ¥${yen(res.totals.subtotal)}・粗利率 ${pct(res.totals.margin)}`,
      });
    return res !== null;
  }

  function openSubmit() {
    if (clientErrors.length) return revealErrors();
    if (!lines.length) return void toast.error("明細を1行以上入力してください");
    setDialog("submit");
  }

  async function submit(reason: string): Promise<string | null> {
    const base = latest.current.dirty ? await persist() : latest.current.saved;
    if (!base) {
      setDialog(null);
      return null;
    }
    try {
      const res = await withMinDuration(api.submit(base.id, base.version, reason), 450);
      setSaved(res);
      setDraft(toDraft(res));
      setDialog(null);
      setTab("main");
      toast.success("承認申請しました", { description: "承認待ちの間は編集できません" });
      return null;
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "exception_reason_required") {
        setServerViolations(err.violations);
        return err.message;
      }
      setDialog(null);
      handleError(e);
      return null;
    }
  }

  /** 申請後の操作。どれも版を送り、ほかの人が先に進めていたら競合として知らせる。 */
  async function review(action: ReviewAction, comment: string): Promise<boolean> {
    const { id, version } = latest.current.saved;
    const calls = {
      approve: () => api.approve(id, version, comment),
      reject: () => api.reject(id, version, comment),
      withdraw: () => api.withdraw(id),
      markSent: () => api.markSent(id, version),
    };
    try {
      const res = await withMinDuration(calls[action](), 350);
      setSaved(res);
      setDraft(toDraft(res));
      setTab("main");
      const next = res.route.steps.find((s) => s.state === "current");
      toast.success(REVIEWED[action], {
        description:
          action === "approve"
            ? next
              ? `次は${next.role} ${next.person}の承認です`
              : "顧客へ提出できます"
            : action === "markSent"
              ? undefined
              : "作成中に戻り、編集できます",
      });
      return true;
    } catch (e) {
      handleError(e);
      return false;
    }
  }

  /* ---- 画面全体との連携 ---- */
  const handlers = useRef({ save, runAI });
  useLayoutEffect(() => {
    handlers.current = { save, runAI };
  });

  useEffect(() => dirtyStore.set(dirty), [dirty]);
  useEffect(() => {
    const toasts = undoToasts.current;
    return () => {
      dirtyStore.set(false);
      toasts.forEach((id) => toast.dismiss(id)); // 別の案件へ移ったら、戻せないトーストは消す
    };
  }, []);

  useEffect(() => {
    editorStore.set({
      estimateId: initial.id,
      locked,
      save: () => handlers.current.save(),
      showChat: () => setTab("main"),
      extract: () =>
        void handlers.current.runAI({ action: "extract_pdf", label: "サンプルPDF資料を読み込んで見積作成" }),
      adjustMargin: () =>
        void handlers.current.runAI({ action: "adjust_margin", label: "粗利率30%へ自動調整", targetMargin: 0.3 }),
      openEvidence: () => {
        const ls = latest.current.draft.lines;
        const l = ls.find((x) => x.source.kind !== "manual") ?? ls[0];
        if (l) actions.evidence(l.id);
      },
      openPdf: () => setDialog("pdf"),
    });
    return () => editorStore.set(null);
  }, [initial.id, locked, actions]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handlers.current.save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function nextCheck() {
    const checks = lines.filter((l) => l.source.kind === "check");
    const next = checks[(checks.findIndex((l) => l.id === selectedId) + 1) % checks.length];
    actions.evidence(next.id);
    document
      .querySelector(`[data-row="${CSS.escape(next.id)}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  const customerOptions = useMemo(
    () =>
      (masters?.customers ?? [{ id: initial.customerId, name: initial.customerName, kana: "" }]).map((c) => ({
        value: c.id,
        label: c.name,
        keywords: `${c.kana} ${c.id}`,
      })),
    [masters, initial.customerId, initial.customerName],
  );
  const assignees = masters?.assignees ?? [{ id: initial.assigneeId, name: initial.assigneeName }];
  const customerName = customerOptions.find((c) => c.value === draft.customerId)?.label ?? saved.customerName;
  const assigneeName = assignees.find((a) => a.id === draft.assigneeId)?.name ?? saved.assigneeName;

  return (
    <main className="flex flex-col pb-(--gut) lg:h-full lg:min-h-[640px] lg:in-data-[density=relaxed]:min-h-[900px]">
      <EstimateHeader
        saved={saved}
        draft={draft}
        errors={headerErrors}
        dirty={dirty}
        saving={saving}
        customers={customerOptions}
        assignees={assignees}
        onChange={(patch) => edit((d) => ({ ...d, ...patch }))}
        onPdf={() => setDialog("pdf")}
        onSave={save}
        onSubmit={openSubmit}
      />

      <div className="page flex min-h-0 flex-1 flex-col">
        {showErrors && errors.length > 0 && (
          <ErrorBanner errors={errors} lines={lines} onClose={() => setShowErrors(false)} />
        )}
        <KpiBar totals={totals} saved={savedTotals} />

        <div className="mt-(--gap) grid min-h-0 flex-1 gap-(--gap) px-(--gut) lg:grid-cols-(--work-cols) lg:grid-rows-[minmax(0,1fr)]">
          <section aria-label="見積明細" className="panel flex min-h-0 min-w-0 flex-col overflow-hidden">
            <div className="flex min-h-(--h-bar) flex-none flex-wrap items-center gap-x-3 gap-y-1 px-(--px) py-1 text-(length:--t-b) whitespace-nowrap text-muted-foreground">
              <b className="text-(length:--t-l) text-foreground">明細</b>
              <span>{lines.length}行</span>
              {checkCount > 0 && (
                <button
                  type="button"
                  onClick={nextCheck}
                  className="rounded border border-[#ddb066] bg-warn-soft px-2 text-(length:--t-s) leading-5 text-warn shadow-btn transition hover:border-warn hover:bg-[#fbe8c4] active:scale-[0.98]"
                >
                  要確認 {checkCount}件を見る
                </button>
              )}
              {!locked && clientErrors.length > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToField(clientErrors[0])}
                  className="rounded border border-red-300 bg-bad-soft px-2 text-(length:--t-s) leading-5 text-destructive shadow-btn transition hover:border-destructive active:scale-[0.98]"
                >
                  入力エラー {clientErrors.length}件
                </button>
              )}
              {locked ? (
                <span className="ml-auto">{STATUS_LABEL[saved.status]}のため編集できません</span>
              ) : (
                <span className="ml-auto hidden items-center gap-1.5 text-(length:--t-s) xl:flex">
                  <i className="h-[13px] w-[22px] rounded-[3px] border border-slate-400 bg-white shadow-[inset_0_1px_2px_rgb(15_23_42/.1)]" />
                  枠のある欄は入力、枠のない数字は自動計算
                </span>
              )}
              {!locked && (
                <div className="max-xl:ml-auto">
                  <ProductPicker
                    look="toolbar"
                    masters={masters}
                    kind={saved.kind}
                    categories={saved.categories}
                    category={lines.at(-1)?.category ?? 0}
                    onPick={addLine}
                  />
                </div>
              )}
            </div>
            <LinesTable
              lines={lines}
              categories={saved.categories}
              kind={saved.kind}
              masters={masters}
              errors={lineErrors}
              locked={locked}
              selectedId={tab === "evidence" ? selectedId : null}
              flash={flash}
              actions={actions}
              onAdd={addLine}
            />
            <div className="flex flex-none flex-wrap items-baseline justify-end gap-x-5 border-t-2 bg-muted px-(--px) py-(--py-sec) text-(length:--t-b) text-muted-foreground">
              <span>
                小計<span className="ml-1.5 text-(length:--t-l) text-foreground">{yen(totals.subtotal)}</span>
              </span>
              <span>
                消費税（10%）<span className="ml-1.5 text-(length:--t-l) text-foreground">{yen(totals.tax)}</span>
              </span>
              <span>
                税込合計<b className="ml-1.5 text-[15px] text-foreground">¥{yen(totals.total)}</b>
              </span>
            </div>
          </section>

          {locked ? (
            <ApprovalPanel estimate={saved} tab={tab} onTab={setTab} selected={selected} onAction={review} />
          ) : (
            <AIPanel
              estimate={saved}
              lines={lines}
              tab={tab}
              onTab={setTab}
              messages={messages}
              busy={aiPhase}
              selected={selected}
              onRequest={runAI}
              onUndo={undoAI}
              onConfirm={confirmLine}
              onEvidence={(id) =>
                lines.some((l) => l.id === id) ? actions.evidence(id) : toast.error("この明細は削除されています")
              }
            />
          )}
        </div>
      </div>

      {dialog === "submit" && (
        <SubmitDialog
          estimateId={saved.id}
          lines={lines}
          totals={totals}
          violations={serverViolations ?? approvalViolations(lines)}
          dirty={dirty}
          warnings={checkCount ? [`要確認の明細が${checkCount}件残っています`] : []}
          onClose={() => setDialog(null)}
          onSubmit={submit}
        />
      )}
      {dialog === "pdf" && (
        <PdfDialog
          id={saved.id}
          title={draft.title}
          customer={customerName}
          assignee={assigneeName}
          issueDate={draft.issueDate}
          validUntil={draft.validUntil}
          categories={saved.categories}
          lines={lines}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  );
}
