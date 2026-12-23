import type { EstimateDraft } from "@/lib/api";
import type { AIChange, FieldError, Line, Product, SourceKind, Status, Totals, Violation } from "@/lib/types";

// 入力中に即座に反映するための計算。保存時は Go 側（internal/domain）が同じ規則で計算し直す。

export const MARGIN_TARGET = 0.3;
export const MARGIN_THRESHOLD = 0.25;
const MAX_QUANTITY = 999_999;
const MAX_PRICE = 99_999_999;
const MAX_TEXT = 120;

export const STATUS_LABEL: Record<Status, string> = { draft: "作成中", ai_draft: "AI下書き", pending: "承認待ち", submitted: "提出済" };
export const SOURCE_LABEL: Record<SourceKind, { long: string; short: string }> = {
  ai: { long: "仕様書抽出", short: "仕様" },
  past: { long: "過去案件引用", short: "過去" },
  check: { long: "要確認", short: "確認" },
  manual: { long: "手入力", short: "入力" },
};

export const isLocked = (s: Status) => s === "pending" || s === "submitted";

export const amountOf = (l: Line) => Math.round((l.quantity ?? 0) * (l.unitPrice ?? 0));
export const marginOf = (l: Line) => (l.unitPrice !== null && l.unitPrice > 0 && l.unitCost !== null ? (l.unitPrice - l.unitCost) / l.unitPrice : null);
export const isBelowCost = (l: Line) => l.unitPrice !== null && l.unitCost !== null && l.unitPrice < l.unitCost;
export const pastMaxOf = (l: Line) => (l.pastPrices.length ? Math.max(...l.pastPrices) : null);
export const isOverPastMax = (l: Line) => {
  const max = pastMaxOf(l);
  return max !== null && l.unitPrice !== null && l.unitPrice > max;
};
export const roundPrice = (v: number) => (v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v));
export const pastAverageOf = (l: Line) => (l.pastPrices.length ? roundPrice(l.pastPrices.reduce((a, b) => a + b, 0) / l.pastPrices.length) : null);

export function sum(lines: Line[]): Totals {
  let subtotal = 0;
  let cost = 0;
  for (const l of lines) {
    subtotal += amountOf(l);
    cost += Math.round((l.quantity ?? 0) * (l.unitCost ?? 0));
  }
  const profit = subtotal - cost;
  const tax = subtotal > 0 ? Math.floor(subtotal / 10) : 0;
  return { subtotal, cost, profit, margin: subtotal > 0 ? profit / subtotal : null, tax, total: subtotal + tax };
}

/** 例外承認が必要な理由。粗利率は25.0%と表示されて矛盾しないよう切り捨てる。 */
export function approvalViolations(lines: Line[]): Violation[] {
  const out: Violation[] = [];
  const { margin } = sum(lines);
  if (margin !== null && margin < MARGIN_THRESHOLD) {
    out.push({ rule: "margin_below_threshold", message: `粗利率が${(Math.floor(margin * 1000) / 10).toFixed(1)}%で、基準の25%を下回っています` });
  }
  const over = lines.filter(isOverPastMax);
  if (over.length) out.push({ rule: "over_past_max", message: `過去最高単価を超えている明細が${over.length}行あります`, lineIds: over.map((l) => l.id) });
  return out;
}

export function validateHeader(d: Pick<EstimateDraft, "title" | "customerId" | "assigneeId" | "issueDate" | "validUntil">): FieldError[] {
  const errs: FieldError[] = [];
  if (!d.title.trim()) errs.push({ field: "title", code: "required", message: "案件名を入力してください" });
  else if ([...d.title.trim()].length > MAX_TEXT) errs.push({ field: "title", code: "too_long", message: `案件名は${MAX_TEXT}文字以内で入力してください` });
  if (!d.customerId) errs.push({ field: "customerId", code: "required", message: "取引先を選択してください" });
  if (!d.assigneeId) errs.push({ field: "assigneeId", code: "required", message: "担当者を選択してください" });
  if (!d.issueDate) errs.push({ field: "issueDate", code: "invalid", message: "見積日を選択してください" });
  if (!d.validUntil) errs.push({ field: "validUntil", code: "invalid", message: "有効期限を選択してください" });
  else if (d.issueDate && d.validUntil < d.issueDate) errs.push({ field: "validUntil", code: "before_issue_date", message: "有効期限は見積日以降の日付にしてください" });
  return errs;
}

export function validateLine(l: Line): FieldError[] {
  const errs: FieldError[] = [];
  const add = (field: string, code: string, message: string) => errs.push({ field, lineId: l.id, code, message });
  if (!l.name.trim()) add("name", "required", "品名を入力してください");
  else if ([...l.name.trim()].length > MAX_TEXT) add("name", "too_long", `品名は${MAX_TEXT}文字以内で入力してください`);
  if ([...l.spec.trim()].length > MAX_TEXT) add("spec", "too_long", `仕様は${MAX_TEXT}文字以内で入力してください`);
  if (l.quantity === null || l.quantity <= 0) add("quantity", "not_positive", "数量は0より大きい値を入力してください");
  else if (l.quantity > MAX_QUANTITY) add("quantity", "too_large", "数量が大きすぎます");
  for (const [field, label] of [["unitCost", "原価単価"], ["unitPrice", "売価単価"]] as const) {
    const v = l[field];
    if (v === null) add(field, "required", `${label}を入力してください`);
    else if (v < 0) add(field, "negative", `${label}にマイナスは入力できません`);
    else if (v > MAX_PRICE) add(field, "too_large", `${label}が大きすぎます`);
  }
  return errs;
}

let seq = 0;
export const newLineId = () => `new-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function blankLine(category: number, name = ""): Line {
  return { id: newLineId(), category, name, spec: "", quantity: 1, unit: "式", unitCost: null, unitPrice: null, source: { kind: "manual", note: "手入力で追加した行です。" }, pastPrices: [] };
}

/** 商品マスタから行を作る。一式の単価は Go 側と同じく案件規模に合わせて換算する。 */
export function productLine(p: Product, category: number, scale: number): Line {
  const scaled = (v: number) => (p.unit === "式" && scale !== 1 ? Math.round((v * scale) / 1000) * 1000 : v);
  const past = p.pastPrices.length ? scaled(p.pastPrices[1]) : 0;
  return {
    id: newLineId(), catalogKey: p.id, category, name: p.name, spec: p.spec, quantity: 1, unit: p.unit,
    unitCost: scaled(p.unitCost), unitPrice: scaled(p.unitPrice),
    source: { kind: "manual", note: "商品マスタから追加した行です。" },
    pastPrices: past ? [roundPrice(past * 0.95), roundPrice(past), roundPrice(past * 1.05)] : [],
  };
}

/** 分類の並びを保ったまま行を差し込む。 */
export function insertLine(lines: Line[], line: Line, index = lines.length): Line[] {
  const next = lines.toSpliced(Math.min(index, lines.length), 0, line);
  return next.toSorted((a, b) => a.category - b.category);
}

/** 上下移動。分類の端では隣の分類へ移る。 */
export function moveLine(lines: Line[], id: string, dir: -1 | 1, categories: number): Line[] {
  const i = lines.findIndex((l) => l.id === id);
  const line = lines[i];
  const other = lines[i + dir];
  if (other?.category === line.category) return lines.with(i, other).with(i + dir, line);
  const category = line.category + dir;
  if (category < 0 || category >= categories) return lines;
  return lines.with(i, { ...line, category });
}

/** AIの変更だけを戻す。あとから人が直した単価は残し、その行数を返す。 */
export function revertChanges(lines: Line[], changes: AIChange[]): { lines: Line[]; kept: number } {
  const added = new Set(changes.filter((c) => c.type === "add").map((c) => c.lineId));
  const updates = new Map(changes.filter((c) => c.type === "update").map((c) => [c.lineId, c]));
  let kept = 0;
  const next = lines
    .filter((l) => !added.has(l.id))
    .map((l) => {
      const c = updates.get(l.id);
      if (!c) return l;
      if (l.unitPrice !== c.after) {
        kept++;
        return l;
      }
      return { ...l, unitPrice: c.before };
    });
  return { lines: next, kept };
}
