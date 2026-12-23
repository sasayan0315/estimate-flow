"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileText, RotateCcw, Save, Send, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { AIPanel, type AIRequest, type AITab, type ChatMessage } from "@/components/estimate/ai-panel";
import { StatusBadge } from "@/components/estimate/badges";
import { ErrorBanner, jumpToField } from "@/components/estimate/error-banner";
import { KpiBar } from "@/components/estimate/kpi-bar";
import { LinesTable, type Flash } from "@/components/estimate/lines-table";
import { ProductPicker, type LineChoice } from "@/components/estimate/product-picker";
import { PdfDialog } from "@/components/estimate/pdf-dialog";
import { SubmitDialog } from "@/components/estimate/submit-dialog";
import { CellTip } from "@/components/form/cell-tip";
import { Combobox } from "@/components/form/combobox";
import { DatePicker } from "@/components/form/date-picker";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError, toPayload, withMinDuration, type EstimateDraft } from "@/lib/api";
import { dirtyStore, editorStore, guardedMove, resetStore } from "@/lib/app-state";
import { showDateTime } from "@/lib/dates";
import {
  approvalViolations, blankLine, insertLine, isLocked, moveLine, productLine, revertChanges, STATUS_LABEL, sum, validateHeader, validateLine,
} from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import { useMasters } from "@/lib/masters";
import type { AIChange, Estimate, FieldError, Line, Status, Violation } from "@/lib/types";

const FLASH_MS = 2800;
const PHASES: Record<string, [string, string]> = {
  extract_pdf: ["PDF資料を読み取っています", "品目と数量を明細に当てはめています"],
  adjust_margin: ["明細ごとの粗利率を確認しています", "売価単価を計算しています"],
  propose_prices: ["過去案件を検索しています", "単価を比較しています"],
  free_text: ["指示を読み取っています", "明細を確認しています"],
};

const toDraft = (e: Estimate): EstimateDraft => ({
  title: e.title, customerId: e.customerId, assigneeId: e.assigneeId, status: e.status, issueDate: e.issueDate, validUntil: e.validUntil, lines: e.lines,
});
const fingerprint = (d: EstimateDraft) => JSON.stringify(toPayload(d));

function greeting(e: Estimate): ChatMessage {
  if (!e.lines.length) return { id: 0, role: "ai", text: "明細はまだありません。上の「サンプルPDF資料を読み込んで見積作成」を押すと、資料の品目を明細に入れます。" };
  const checks = e.lines.filter((l) => l.source.kind === "check");
  const ai = e.lines.some((l) => l.source.kind !== "manual");
  const { margin } = e.totals;
  const text = ai
    ? `この見積には、下書き済みの明細が${e.lines.length}行あります。${checks.length ? `確認が必要な行が${checks.length}件あります。` : ""}`
    : `この見積には、手入力の明細が${e.lines.length}行あります。PDF資料を読み込むと、足りない品目を追加できます。`;
  const gap = margin !== null && margin < 0.3 && !isLocked(e.status) ? `粗利率は${pct(margin)}で、目標の30%まであと${((0.3 - margin) * 100).toFixed(1)}ptです。` : "";
  return {
    id: 0, role: "ai", text: text + gap,
    changes: checks.map((l): AIChange => ({ type: "info", lineId: l.id, lineName: l.name, before: null, after: null, amountDelta: 0, pastMax: null, overPastMax: false, evidence: l.source })),
  };
}

export function EstimateEditor({ initial }: { initial: Estimate }) {
  const masters = useMasters();
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => toDraft(initial));
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldError[]>([]);
  const [serverViolations, setServerViolations] = useState<Violation[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [dialog, setDialog] = useState<"submit" | "pdf" | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [tab, setTab] = useState<AITab>("chat");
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
  const lineErrors = useMemo(() => new Map(lines.map((l) => [l.id, validateLine(l)] as const).filter(([, e]) => e.length)), [lines]);
  const headerErrors = useMemo(() => validateHeader(draft), [draft]);
  const clientErrors = useMemo(() => [...headerErrors, ...[...lineErrors.values()].flat()], [headerErrors, lineErrors]);
  const errors = clientErrors.length ? clientErrors : serverErrors;
  const checkCount = lines.filter((l) => l.source.kind === "check").length;
  const headerError = (f: string) => (locked ? undefined : headerErrors.find((e) => e.field === f)?.message);

  // 非同期処理やトーストのボタンから、常に最新の状態を読むための参照。
  const latest = useRef({ draft, saved, dirty, clientErrors });
  useLayoutEffect(() => {
    latest.current = { draft, saved, dirty, clientErrors };
  });

  /** 編集。サーバー由来のエラーは、内容が変わった時点で古くなるため消す。 */
  const edit = useCallback((fn: (d: EstimateDraft) => EstimateDraft) => {
    setDraft(fn);
    setServerErrors([]);
    setServerViolations(null);
  }, []);
  const editLines = useCallback((fn: (l: Line[]) => Line[]) => edit((d) => ({ ...d, lines: fn(d.lines) })), [edit]);

  const highlight = useCallback((ids: string[]) => setFlash((f) => (ids.length ? { ids: new Set(ids), phase: f?.phase === 1 ? 2 : 1 } : null)), []);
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
  const actions = useMemo(() => ({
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
      // 1列表示ではAIパネルが明細の下にあるため、見える位置まで動かす。
      if (!matchMedia("(min-width: 1160px)").matches) document.getElementById("ai-panel")?.scrollIntoView({ block: "start", behavior: "smooth" });
    },
  }), [editLines, highlight, undoToast, initial.categories.length]);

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
    setTab("chat");
    setMessages((ms) => [...ms, { id: messageId.current++, role: "user", text: r.label }]);
    const [first, second] = PHASES[r.action];
    setAiPhase(first);
    const timer = setTimeout(() => setAiPhase(second), 550);
    const id = messageId.current++;
    try {
      const res = await withMinDuration(
        api.suggest(saved.id, { action: r.action, targetMargin: r.targetMargin, prompt: r.prompt, lines: latest.current.draft.lines }), r.action === "extract_pdf" ? 1600 : 1100);
      // 待っている間の手入力を上書きしないよう、結果を丸ごと入れずに差分だけ反映する。
      let cur = latest.current.draft.lines;
      const applied: AIChange[] = [];
      for (const c of res.changes) {
        if (c.type === "add" && !cur.some((l) => l.id === c.lineId)) {
          const line = res.lines.find((l) => l.id === c.lineId);
          if (!line) continue;
          cur = insertLine(cur, line);
          applied.push(c);
        } else if (c.type === "update" && cur.some((l) => l.id === c.lineId && l.unitPrice === c.before)) {
          cur = cur.map((l) => (l.id === c.lineId ? { ...l, unitPrice: c.after } : l));
          applied.push(c);
        }
      }
      if (applied.length) {
        const next = cur;
        editLines(() => next);
        highlight(applied.map((c) => c.lineId));
        undoable.current.set(id, applied);
        undoToast(applied[0].type === "add" ? `AIが${applied.length}行を追加しました` : `AIが${applied.length}行の売価を変更しました`, () => undoAI(id));
      }
      say({ id, role: "ai", text: res.message, notes: res.notes, changes: res.changes, before: res.before, after: res.after, state: applied.length ? "applied" : undefined });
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
    toast.success(kept ? `AIの変更を元に戻しました（あとから直した${kept}行は残しました）` : "AIの変更を元に戻しました");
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
    toast.error(err.message, err.code === "version_conflict" ? { duration: 12000, action: { label: "最新を読み込む", onClick: () => resetStore.set((n) => n + 1) } } : undefined);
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
    if (res) toast.success("保存しました", { description: `見積金額 ¥${yen(res.totals.subtotal)}・粗利率 ${pct(res.totals.margin)}` });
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

  async function withdraw() {
    setWithdrawing(true);
    try {
      const res = await withMinDuration(api.withdraw(saved.id), 350);
      setSaved(res);
      setDraft(toDraft(res));
      toast.success("申請を取り下げました");
    } catch (e) {
      handleError(e);
    }
    setWithdrawing(false);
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
      showChat: () => setTab("chat"),
      extract: () => void handlers.current.runAI({ action: "extract_pdf", label: "サンプルPDF資料を読み込んで見積作成" }),
      adjustMargin: () => void handlers.current.runAI({ action: "adjust_margin", label: "粗利率30%へ自動調整", targetMargin: 0.3 }),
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
    document.querySelector(`[data-row="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  const customerOptions = useMemo(
    () => (masters?.customers ?? [{ id: initial.customerId, name: initial.customerName, kana: "" }]).map((c) => ({ value: c.id, label: c.name, keywords: `${c.kana} ${c.id}` })),
    [masters, initial.customerId, initial.customerName],
  );
  const assignees = masters?.assignees ?? [{ id: initial.assigneeId, name: initial.assigneeName }];
  const customerName = customerOptions.find((c) => c.value === draft.customerId)?.label ?? saved.customerName;
  const assigneeName = assignees.find((a) => a.id === draft.assigneeId)?.name ?? saved.assigneeName;
  const setField = <K extends keyof EstimateDraft>(k: K, v: EstimateDraft[K]) => edit((d) => ({ ...d, [k]: v }));

  return (
    <main className="flex flex-col pb-(--gut) lg:h-full lg:min-h-[640px] lg:in-data-[density=relaxed]:min-h-[900px]">
      <div className="flex-none border-b bg-card">
        <div className="page px-(--gut) pt-1.5 pb-2">
          <nav aria-label="パンくず" className="flex items-center gap-1.5 pl-1.5 text-(length:--t-b)">
            <Link
              href="/estimates"
              prefetch={false}
              onNavigate={(e) => {
                if (!dirtyStore.get()) return;
                e.preventDefault();
                guardedMove(() => router.push("/estimates"));
              }}
              className="text-primary hover:underline"
            >
              見積一覧
            </Link>
            <span aria-hidden="true" className="text-slate-400">/</span>
            <span aria-current="page" className="font-semibold">{saved.id}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <CellTip message={headerError("title")} className="block min-w-0 flex-1 basis-60">
              <input
                value={draft.title}
                onChange={(e) => setField("title", e.target.value)}
                disabled={locked}
                title={draft.title}
                aria-label="案件名"
                aria-invalid={!!headerError("title") || undefined}
                data-cell=":title"
                placeholder="案件名を入力"
                className="h-8 w-full min-w-0 rounded border border-transparent bg-transparent px-1.5 text-(length:--t-h) font-semibold text-ellipsis transition hover:not-disabled:border-input focus:border-primary focus:bg-white focus:ring-3 focus:ring-primary/20 focus:outline-none aria-invalid:border-destructive aria-invalid:bg-red-50"
              />
            </CellTip>
            <div className="flex flex-none items-center gap-2 max-sm:w-full">
              <Button variant="outline" data-tour="pdf" onClick={() => setDialog("pdf")} className="max-sm:flex-1"><FileText />PDFプレビュー</Button>
              {saved.status !== "submitted" && !locked && (
                <Button variant="outline" onClick={save} loading={saving} disabled={!dirty} className="max-sm:flex-1">{!saving && <Save />}{saving ? "保存中" : "保存"}</Button>
              )}
              {saved.status === "pending" ? (
                <Button variant="outline" onClick={withdraw} loading={withdrawing} className="max-sm:flex-1">{!withdrawing && <RotateCcw />}申請を取り下げ</Button>
              ) : (
                <Button onClick={openSubmit} disabled={locked || saving} className="max-sm:flex-1"><Send />{locked ? STATUS_LABEL[saved.status] : "承認申請"}</Button>
              )}
            </div>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-1.5 text-(length:--t-b)">
            {locked ? (
              <StatusBadge status={saved.status} />
            ) : (
              <Select value={draft.status} onValueChange={(v) => setField("status", v as Status)}>
                <SelectTrigger asUnstyled aria-label="ステータス" className="inline-flex items-center gap-1 rounded-full pr-1 hover:bg-slate-100"><StatusBadge status={draft.status} /></SelectTrigger>
                <SelectContent position="popper" className="min-w-52">
                  {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                    <SelectItem key={s} value={s} disabled={isLocked(s)}>{STATUS_LABEL[s]}{s === "pending" && "（承認申請で変わります）"}{s === "submitted" && "（承認後に変わります）"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Labeled label="取引先">
              <CellTip message={headerError("customerId")}>
                <Combobox value={draft.customerId} options={customerOptions} onChange={(v) => setField("customerId", v)} disabled={locked} placeholder="取引先を選択" searchPlaceholder="会社名・よみがなで検索" className="w-52" aria-label="取引先" aria-invalid={!!headerError("customerId")} data-cell=":customerId" />
              </CellTip>
            </Labeled>
            <Labeled label="担当">
              <Select value={draft.assigneeId} onValueChange={(v) => setField("assigneeId", v)} disabled={locked}>
                <SelectTrigger asUnstyled className="field w-28 justify-between" aria-label="担当者" data-cell=":assigneeId"><SelectValue placeholder="選択" /></SelectTrigger>
                <SelectContent position="popper">{assignees.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
            </Labeled>
            <Labeled label="見積日">
              <CellTip message={headerError("issueDate")}>
                <DatePicker value={draft.issueDate} onChange={(v) => setField("issueDate", v)} disabled={locked} aria-label="見積日" aria-invalid={!!headerError("issueDate")} data-cell=":issueDate" />
              </CellTip>
            </Labeled>
            <Labeled label="有効期限">
              <CellTip message={headerError("validUntil")}>
                <DatePicker value={draft.validUntil} base={draft.issueDate} baseLabel="見積日" min={draft.issueDate} onChange={(v) => setField("validUntil", v)} disabled={locked} aria-label="有効期限" aria-invalid={!!headerError("validUntil")} data-cell=":validUntil" />
              </CellTip>
            </Labeled>
            <span className="ml-auto text-(length:--t-s) whitespace-nowrap text-muted-foreground">{dirty ? <span className="font-semibold text-warn">未保存の変更あり</span> : `保存済み ${showDateTime(saved.updatedAt)}`}</span>
          </div>
          {locked && saved.exceptionReason && (
            <p className="mt-1.5 flex items-start gap-1.5 rounded bg-warn-soft px-2 py-1 text-(length:--t-b) text-warn"><ShieldAlert className="mt-0.5 size-3.5 flex-none" /><span><b>例外承認の理由：</b>{saved.exceptionReason}</span></p>
          )}
        </div>
      </div>

      <div className="page flex min-h-0 flex-1 flex-col">
        {showErrors && errors.length > 0 && <ErrorBanner errors={errors} lines={lines} onClose={() => setShowErrors(false)} />}
        <KpiBar totals={totals} saved={savedTotals} />

        <div className="mt-(--gap) grid min-h-0 flex-1 gap-(--gap) px-(--gut) lg:grid-cols-(--work-cols) lg:grid-rows-[minmax(0,1fr)]">
          <section aria-label="見積明細" className="panel flex min-h-0 min-w-0 flex-col overflow-hidden">
            <div className="flex min-h-(--h-bar) flex-none flex-wrap items-center gap-x-3 gap-y-1 px-(--px) py-1 text-(length:--t-b) whitespace-nowrap text-muted-foreground">
              <b className="text-(length:--t-l) text-foreground">明細</b>
              <span>{lines.length}行</span>
              {checkCount > 0 && (
                <button type="button" onClick={nextCheck} className="rounded border border-[#ddb066] bg-warn-soft px-2 text-(length:--t-s) leading-5 text-warn shadow-btn transition hover:border-warn hover:bg-[#fbe8c4] active:scale-[0.98]">要確認 {checkCount}件を見る</button>
              )}
              {!locked && clientErrors.length > 0 && (
                <button type="button" onClick={() => jumpToField(clientErrors[0])} className="rounded border border-red-300 bg-bad-soft px-2 text-(length:--t-s) leading-5 text-destructive shadow-btn transition hover:border-destructive active:scale-[0.98]">入力エラー {clientErrors.length}件</button>
              )}
              {locked ? (
                <span className="ml-auto">{STATUS_LABEL[saved.status]}のため編集できません</span>
              ) : (
                <span className="ml-auto hidden items-center gap-1.5 text-(length:--t-s) xl:flex"><i className="h-[13px] w-[22px] rounded-[3px] border border-slate-400 bg-white shadow-[inset_0_1px_2px_rgb(15_23_42/.1)]" />枠のある欄は入力、枠のない数字は自動計算</span>
              )}
              {!locked && (
                <div className="max-xl:ml-auto">
                  <ProductPicker look="toolbar" masters={masters} kind={saved.kind} categories={saved.categories} category={lines.at(-1)?.category ?? 0} onPick={addLine} />
                </div>
              )}
            </div>
            <LinesTable
              lines={lines} categories={saved.categories} kind={saved.kind} masters={masters} errors={lineErrors} locked={locked}
              selectedId={tab === "evidence" ? selectedId : null} flash={flash} actions={actions} onAdd={addLine}
            />
            <div className="flex flex-none flex-wrap items-baseline justify-end gap-x-5 border-t-2 bg-muted px-(--px) py-(--py-sec) text-(length:--t-b) text-muted-foreground">
              <span>小計<span className="ml-1.5 text-(length:--t-l) text-foreground">{yen(totals.subtotal)}</span></span>
              <span>消費税（10%）<span className="ml-1.5 text-(length:--t-l) text-foreground">{yen(totals.tax)}</span></span>
              <span>税込合計<b className="ml-1.5 text-[15px] text-foreground">¥{yen(totals.total)}</b></span>
            </div>
          </section>

          <AIPanel
            estimate={saved} lines={lines} tab={tab} onTab={setTab} messages={messages} busy={aiPhase} locked={locked}
            selected={lines.find((l) => l.id === selectedId) ?? null}
            onRequest={runAI} onUndo={undoAI} onConfirm={confirmLine}
            onEvidence={(id) => (lines.some((l) => l.id === id) ? actions.evidence(id) : toast.error("この明細は削除されています"))}
          />
        </div>
      </div>

      {dialog === "submit" && (
        <SubmitDialog
          totals={totals} violations={serverViolations ?? approvalViolations(lines)} dirty={dirty}
          warnings={checkCount ? [`要確認の明細が${checkCount}件残っています`] : []}
          onClose={() => setDialog(null)} onSubmit={submit}
        />
      )}
      {dialog === "pdf" && (
        <PdfDialog id={saved.id} title={draft.title} customer={customerName} assignee={assigneeName} issueDate={draft.issueDate} validUntil={draft.validUntil} categories={saved.categories} lines={lines} onClose={() => setDialog(null)} />
      )}
    </main>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex min-w-0 items-center gap-1.5"><span className="flex-none text-(length:--t-s) text-muted-foreground">{label}</span>{children}</div>;
}
