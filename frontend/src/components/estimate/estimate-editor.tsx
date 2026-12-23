"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AIPanel, type AIRequest } from "@/components/estimate/ai-panel";
import { ApprovalPanel, type ReviewAction } from "@/components/estimate/approval-panel";
import { EstimateHeader } from "@/components/estimate/estimate-header";
import { spotEvidence } from "@/components/estimate/evidence-pane";
import { jumpToField, toSummaryItems } from "@/components/estimate/jump-to-field";
import { KpiBar } from "@/components/estimate/kpi-bar";
import { LinesTable, type Flash } from "@/components/estimate/lines-table";
import { PdfDialog } from "@/components/estimate/pdf-dialog";
import { ProductPicker, type LineChoice } from "@/components/estimate/product-picker";
import type { SideTab } from "@/components/estimate/side-panel";
import { SubmitDialog } from "@/components/estimate/submit-dialog";
import { useAIAssistant } from "@/components/estimate/use-ai-assistant";
import { ErrorSummaryBanner } from "@/components/patterns/error-summary-banner";
import { FailureNotice } from "@/components/patterns/failure-notice";
import { SectionCard } from "@/components/patterns/section-card";
import { assigneeOptions, customerOptions, useMasters } from "@/hooks/use-masters";
import { useMutation } from "@/hooks/use-mutation";
import { api, toPayload, type EstimateDraft } from "@/lib/api";
import { fieldMessage, type ApiError } from "@/lib/api-client";
import { dirtyStore, editorStore } from "@/lib/app-state";
import {
  approvalViolations,
  blankLine,
  insertLine,
  isLocked,
  moveLine,
  productLine,
  STATUS_LABEL,
  sum,
  validateHeader,
  validateLine,
} from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import { invalidateMasters } from "@/lib/masters";
import type { Estimate, FieldError, Line, Violation } from "@/lib/types";

const FLASH_MS = 2800;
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
export function EstimateEditor({
  initial,
  onReloaded,
  onGone,
}: {
  initial: Estimate;
  /** 最新を読み込み直した。親が編集状態ごと作り直す */
  onReloaded: (latest: Estimate) => void;
  /** 読み込み直したら、見積がなくなっていた */
  onGone: (e: ApiError) => void;
}) {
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
  const { run, busy, failure, dismiss } = useMutation();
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
  const ai = useAIAssistant({
    initial,
    getLines: () => latest.current.draft.lines,
    isEditable: () => !isLocked(latest.current.saved.status),
    onLines: (next, changed) => {
      editLines(() => next);
      highlight(changed);
    },
    onUndoable: undoToast,
  });
  function runAI(r: AIRequest) {
    if (locked) return;
    setTab("main");
    void ai.run(r);
  }

  /* ---- 保存・申請 ---- */
  function revealErrors() {
    setShowErrors(true);
    toast.error("入力エラーを直してください");
  }

  /** 検証エラーなら該当セルを示して true。ほかの失敗は useMutation に任せ、FailureNotice に出す。 */
  function showFieldErrors(e: ApiError): boolean {
    if (e.code !== "validation_failed" || !e.fields.length) return false;
    setServerErrors(e.fields);
    if (fieldMessage(e.fields, "customerId")) invalidateMasters(); // 選んだ取引先が、編集中に削除されていた
    setShowErrors(true);
    toast.error(e.message);
    return true;
  }

  /** 保存してサーバーの計算結果を取り込む。失敗したら null。編集中の内容には触れない。 */
  async function persist(onError = showFieldErrors): Promise<Estimate | null> {
    const { draft: sent, saved: base, clientErrors: errs } = latest.current;
    if (errs.length) {
      revealErrors();
      return null;
    }
    const res = await run(() => api.save(base.id, base.version, sent), { retry: () => void save(), onError });
    if (!res) return null;
    setSaved(res);
    setDraft((cur) => (cur === sent ? toDraft(res) : cur)); // 保存中に編集していたら、その内容を残す
    setShowErrors(false);
    return res;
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

  /** 競合したとき、利用者が選んでから呼ぶ。取得に失敗したら、いまの画面をそのまま残す。 */
  async function reload() {
    const res = await run(() => api.get(initial.id), {
      retry: () => void reload(),
      onError: (e) => {
        if (e.code !== "not_found") return false;
        onGone(e);
        return true;
      },
    });
    if (!res) return;
    toast.success("最新の内容を読み込みました");
    onReloaded(res);
  }

  function openSubmit() {
    if (clientErrors.length) return revealErrors();
    if (!lines.length) return void toast.error("明細を1行以上入力してください");
    // 確認している金額が、遅れて届いた提案で変わらないようにする。
    ai.cancel("承認申請を始めたため、処理を中止しました。明細は変わっていません。");
    dismiss();
    setDialog("submit");
  }

  /**
   * 未保存の変更があれば保存してから申請する。
   * 理由の不足と通信の失敗は、入力した理由を残したままダイアログで直せるよう、エラーを返して開いたままにする。
   * 画面が古いときと明細のエラーは、ダイアログの中では直せないため閉じて画面側で知らせる。
   */
  async function submit(reason: string): Promise<ApiError | null> {
    let inDialog: ApiError | null = null;
    const onError = (e: ApiError) => {
      if (e.code === "exception_reason_required") setServerViolations(e.violations);
      else if (e.recovery !== "retry") {
        setDialog(null);
        return showFieldErrors(e);
      }
      inDialog = e;
      return true;
    };
    const base = latest.current.dirty ? await persist(onError) : latest.current.saved;
    const res = base && (await run(() => api.submit(base.id, base.version, reason), { onError }));
    if (!res) return inDialog;
    setSaved(res);
    setDraft(toDraft(res));
    setDialog(null);
    setTab("main");
    toast.success("承認申請しました", { description: "承認待ちの間は編集できません" });
    return null;
  }

  /** 申請後の操作。どれも画面が見ている版を送り、ほかの人が先に進めていたら競合として知らせる。 */
  async function review(action: ReviewAction, comment: string) {
    const { id, version } = latest.current.saved;
    const calls = {
      approve: () => api.approve(id, version, comment),
      reject: () => api.reject(id, version, comment),
      withdraw: () => api.withdraw(id, version),
      markSent: () => api.markSent(id, version),
    };
    const res = await run(calls[action], { retry: () => void review(action, comment) });
    if (!res) return;
    setSaved(res);
    setDraft(toDraft(res));
    setTab("main");
    const next = res.route.steps.find((s) => s.state === "current");
    const after: Record<ReviewAction, string | undefined> = {
      approve: next ? `次は${next.role} ${next.person}の承認です` : "顧客へ提出できます",
      reject: "作成中に戻り、編集できます",
      withdraw: "作成中に戻り、編集できます",
      markSent: undefined,
    };
    toast.success(REVIEWED[action], { description: after[action] });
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
      extract: () => handlers.current.runAI({ action: "extract_pdf", label: "サンプルPDF資料を読み込んで見積作成" }),
      adjustMargin: () =>
        handlers.current.runAI({ action: "adjust_margin", label: "粗利率30%へ自動調整", targetMargin: 0.3 }),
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

  // マスタが届くまでは、保存済みの名前だけを選択肢にして表示を埋める。
  // 申請後もマスタは見ない。あとから社名を変えても、承認・提出した見積の宛名は変わらないため。
  const customers = useMemo(
    () =>
      customerOptions(
        (!locked && masters?.customers) || [{ id: saved.customerId, name: saved.customerName, kana: "" }],
      ),
    [masters, locked, saved.customerId, saved.customerName],
  );
  const assignees = useMemo(
    () => assigneeOptions(masters?.assignees ?? [{ id: initial.assigneeId, name: initial.assigneeName }]),
    [masters, initial.assigneeId, initial.assigneeName],
  );
  const customerName = customers.find((c) => c.value === draft.customerId)?.label ?? saved.customerName;
  const assigneeName = assignees.find((a) => a.value === draft.assigneeId)?.label ?? saved.assigneeName;

  return (
    <main className="flex flex-col pb-(--space-page) lg:h-full lg:min-h-[640px] lg:in-data-[density=relaxed]:min-h-[900px]">
      <EstimateHeader
        saved={saved}
        draft={draft}
        errors={headerErrors}
        dirty={dirty}
        saving={saving}
        customers={customers}
        assignees={assignees}
        onChange={(patch) => edit((d) => ({ ...d, ...patch }))}
        onPdf={() => setDialog("pdf")}
        onSave={save}
        onSubmit={openSubmit}
      />

      <div className="page flex min-h-0 flex-1 flex-col">
        {failure && (
          <div className="mx-(--space-page) mt-(--space-gap)">
            <FailureNotice failure={failure} dirty={dirty} busy={busy} onReload={reload} onDismiss={dismiss} />
          </div>
        )}
        {showErrors && errors.length > 0 && (
          <ErrorSummaryBanner items={toSummaryItems(errors, lines)} onClose={() => setShowErrors(false)} />
        )}
        <KpiBar totals={totals} saved={savedTotals} />

        <div className="estimate-work mt-(--space-gap) grid min-h-0 flex-1 gap-(--space-gap) px-(--space-page) lg:grid-cols-(--work-columns) lg:grid-rows-[minmax(0,1fr)]">
          <SectionCard
            title="明細"
            label="見積明細"
            plain
            meta={
              <>
                <span>{lines.length}行</span>
                {checkCount > 0 && (
                  <button
                    type="button"
                    onClick={nextCheck}
                    className="rounded border border-warn-border bg-warn-soft px-2 text-(length:--text-note) leading-5 text-warn shadow-btn transition hover:border-warn hover:bg-[#fbe8c4] active:scale-[0.98]"
                  >
                    要確認 {checkCount}件を見る
                  </button>
                )}
                {!locked && clientErrors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => jumpToField(clientErrors[0])}
                    className="rounded border border-red-300 bg-bad-soft px-2 text-(length:--text-note) leading-5 text-destructive shadow-btn transition hover:border-destructive active:scale-[0.98]"
                  >
                    入力エラー {clientErrors.length}件
                  </button>
                )}
                {locked ? (
                  <span className="ml-auto">{STATUS_LABEL[saved.status]}のため編集できません</span>
                ) : (
                  <span className="ml-auto hidden items-center gap-1.5 text-(length:--text-note) xl:flex">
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
              </>
            }
          >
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
            <div className="flex flex-none flex-wrap items-baseline justify-end gap-x-5 border-t-2 bg-muted px-(--space-card-x) py-(--space-section-y) text-(length:--text-body) text-muted-foreground">
              <span>
                小計<span className="ml-1.5 text-(length:--text-heading) text-foreground">{yen(totals.subtotal)}</span>
              </span>
              <span>
                消費税（10%）
                <span className="ml-1.5 text-(length:--text-heading) text-foreground">{yen(totals.tax)}</span>
              </span>
              <span>
                税込合計<b className="ml-1.5 text-[15px] text-foreground">¥{yen(totals.total)}</b>
              </span>
            </div>
          </SectionCard>

          {locked ? (
            <ApprovalPanel
              key={saved.version}
              estimate={saved}
              tab={tab}
              onTab={setTab}
              selected={selected}
              onAction={review}
            />
          ) : (
            <AIPanel
              estimate={saved}
              lines={lines}
              tab={tab}
              onTab={setTab}
              messages={ai.messages}
              busy={ai.phase}
              selected={selected}
              onRequest={runAI}
              onUndo={ai.undo}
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
