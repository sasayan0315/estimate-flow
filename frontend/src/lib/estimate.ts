import type { EstimateDraft } from "@/lib/api";
import type { AIChange, AIResult, FieldError, Line, Product, SourceKind, Status, Totals, Violation } from "@/lib/types";

// 見積の計算と検証。React にも通信にも依存しない純粋関数だけを置く。
//
// Go 側（backend/internal/domain）と同じ規則をあえて二重に持つ。1文字ごとに往復せず
// 金額と警告を出すためで、正はサーバー。保存時に計算し直した結果で画面を置き換えるので、
// 規則を変えるときは両方を直す。

/** 目標粗利率。届かなくても申請でき、画面で知らせるだけ。 */
export const MARGIN_TARGET = 0.3;
/** 粗利率の下限。下回ると例外承認の理由が必須になる。 */
export const MARGIN_THRESHOLD = 0.25;
const MAX_QUANTITY = 999_999;
const MAX_PRICE = 99_999_999;
/** 1行の金額の上限。これを超えると合計が Number で正確に表せず、サーバーの税込金額とずれる。 */
const MAX_LINE_AMOUNT = 999_999_999_999;
const MAX_TEXT = 120;

export const STATUS_LABEL: Record<Status, string> = {
  draft: "作成中",
  ai_draft: "AI下書き",
  pending_approval: "承認待ち",
  approved: "承認済",
  sent_to_customer: "顧客提出済",
};
export const SOURCE_LABEL: Record<SourceKind, string> = {
  ai: "PDF資料",
  past: "過去案件",
  check: "要確認",
  manual: "手入力",
};

/** 業務が進む順。一覧のタブと選択肢の並びに使う。 */
export const STATUSES = Object.keys(STATUS_LABEL) as Status[];

export const isLocked = (s: Status) => s !== "draft" && s !== "ai_draft";

type Priced = Pick<Line, "quantity" | "unitPrice" | "unitCost">;
/** 数量×単価。数量は小数を取りうるので、行ごとに1円未満を四捨五入する（Go の lineAmount と同じ）。 */
const lineAmount = (l: Priced, unit: "unitPrice" | "unitCost") => Math.round((l.quantity ?? 0) * (l[unit] ?? 0));
export const amountOf = (l: Line) => lineAmount(l, "unitPrice");
/** 粗利率。原価が未入力なら null（0円とみなすと100%に見えてしまうため）。 */
export const marginOf = (l: Pick<Line, "unitPrice" | "unitCost">) =>
  l.unitPrice !== null && l.unitPrice > 0 && l.unitCost !== null ? (l.unitPrice - l.unitCost) / l.unitPrice : null;
export const isBelowCost = (l: Line) => l.unitPrice !== null && l.unitCost !== null && l.unitPrice < l.unitCost;
export const pastMaxOf = (l: Line) => (l.pastPrices.length ? Math.max(...l.pastPrices) : null);
export const isOverPastMax = (l: Line) => {
  const max = pastMaxOf(l);
  return max !== null && l.unitPrice !== null && l.unitPrice > max;
};
/** 単価を実務で使う桁に丸める（1,000円以上は10円単位）。 */
const roundPrice = (v: number) => (v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v));
export const pastAverageOf = (l: Line) =>
  l.pastPrices.length ? roundPrice(l.pastPrices.reduce((a, b) => a + b, 0) / l.pastPrices.length) : null;

/**
 * 合計。消費税は10%で1円未満切り捨て。
 * Go の domain.Sum と必ず同じ金額になるよう、両方のテストが同じ例（testdata/totals.json）を読む。
 */
export function sum(lines: Priced[]): Totals {
  let subtotal = 0;
  let cost = 0;
  for (const l of lines) {
    subtotal += lineAmount(l, "unitPrice");
    cost += lineAmount(l, "unitCost");
  }
  const profit = subtotal - cost;
  // 0.1 を掛けると誤差が出る。Go の整数除算と同じく、余りを引いてから割る。
  const tax = subtotal > 0 ? (subtotal - (subtotal % 10)) / 10 : 0;
  return { subtotal, cost, profit, margin: subtotal > 0 ? profit / subtotal : null, tax, total: subtotal + tax };
}

/** 粗利率の評価。色の出し分けは、しきい値を画面ごとに書かずにこれを使う。 */
export const marginTone = (margin: number | null): "neutral" | "good" | "warn" | "bad" =>
  margin === null ? "neutral" : margin >= MARGIN_TARGET ? "good" : margin < MARGIN_THRESHOLD ? "bad" : "warn";

/** 例外承認が必要な理由。粗利率は25.0%と表示されて矛盾しないよう切り捨てる。 */
export function approvalViolations(lines: Line[]): Violation[] {
  const out: Violation[] = [];
  const { margin } = sum(lines);
  if (margin !== null && margin < MARGIN_THRESHOLD) {
    out.push({
      rule: "margin_below_threshold",
      message: `粗利率が${(Math.floor(margin * 1000) / 10).toFixed(1)}%で、基準の25%を下回っています`,
    });
  }
  const over = lines.filter(isOverPastMax);
  if (over.length)
    out.push({
      rule: "over_past_max",
      message: `過去最高単価を超えている明細が${over.length}行あります`,
      lineIds: over.map((l) => l.id),
    });
  return out;
}

/** 文字の入力欄1つの検証。長さは前後の空白を除いて数える（サーバーも除いて保存する）。 */
export function validateText(value: string, field: string, label: string, { required = false } = {}): FieldError[] {
  const text = value.trim();
  if (required && !text) return [{ field, code: "required", message: `${label}を入力してください` }];
  if ([...text].length > MAX_TEXT)
    return [{ field, code: "too_long", message: `${label}は${MAX_TEXT}文字以内で入力してください` }];
  return [];
}

/** 単価の入力欄1つの検証。 */
export function validatePrice(v: number | null, field: string, label: string): FieldError[] {
  if (v === null) return [{ field, code: "required", message: `${label}を入力してください` }];
  if (v < 0) return [{ field, code: "negative", message: `${label}にマイナスは入力できません` }];
  if (v > MAX_PRICE) return [{ field, code: "too_large", message: `${label}が大きすぎます` }];
  return [];
}

export function validateHeader(
  d: Pick<EstimateDraft, "title" | "customerId" | "assigneeId" | "issueDate" | "validUntil">,
): FieldError[] {
  const errs = validateText(d.title, "title", "案件名", { required: true });
  if (!d.customerId) errs.push({ field: "customerId", code: "required", message: "取引先を選択してください" });
  if (!d.assigneeId) errs.push({ field: "assigneeId", code: "required", message: "担当者を選択してください" });
  if (!d.issueDate) errs.push({ field: "issueDate", code: "invalid", message: "見積日を選択してください" });
  if (!d.validUntil) errs.push({ field: "validUntil", code: "invalid", message: "有効期限を選択してください" });
  else if (d.issueDate && d.validUntil < d.issueDate)
    errs.push({ field: "validUntil", code: "before_issue_date", message: "有効期限は見積日以降の日付にしてください" });
  return errs;
}

/** 明細1行の検証。code は Go 側の FieldError と同じ値にそろえる。 */
export function validateLine(l: Line): FieldError[] {
  const errs: FieldError[] = [];
  const add = (field: string, code: string, message: string) => errs.push({ field, lineId: l.id, code, message });
  const own = (list: FieldError[]) => errs.push(...list.map((e) => ({ ...e, lineId: l.id })));
  own(validateText(l.name, "name", "品名", { required: true }));
  own(validateText(l.spec, "spec", "詳細"));
  if (l.quantity === null || l.quantity <= 0) add("quantity", "not_positive", "数量は0より大きい値を入力してください");
  else if (l.quantity > MAX_QUANTITY) add("quantity", "too_large", "数量が大きすぎます");
  else if (Math.max(lineAmount(l, "unitPrice"), lineAmount(l, "unitCost")) > MAX_LINE_AMOUNT)
    add("quantity", "amount_too_large", "金額が1兆円以上になります。数量か単価を確認してください");
  own(validatePrice(l.unitCost, "unitCost", "原価単価"));
  own(validatePrice(l.unitPrice, "unitPrice", "売価単価"));
  return errs;
}

let seq = 0;
const newLineId = () => `new-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function blankLine(category: number, name = ""): Line {
  return {
    id: newLineId(),
    category,
    name,
    spec: "",
    quantity: 1,
    unit: "式",
    unitCost: null,
    unitPrice: null,
    source: { kind: "manual", note: "手入力で追加した行です。" },
    pastPrices: [],
  };
}

/** 商品マスタから行を作る。一式の単価は Go 側と同じく案件規模に合わせて換算する。 */
export function productLine(p: Product, category: number, scale: number): Line {
  const scaled = (v: number) => (p.unit === "式" && scale !== 1 ? Math.round((v * scale) / 1000) * 1000 : v);
  const past = p.pastPrices.length ? scaled(p.pastPrices[1]) : 0;
  return {
    id: newLineId(),
    catalogKey: p.id,
    category,
    name: p.name,
    spec: p.spec,
    quantity: 1,
    unit: p.unit,
    unitCost: scaled(p.unitCost),
    unitPrice: scaled(p.unitPrice),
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

/**
 * AIの提案を明細へ反映し、実際に反映できた変更だけを返す。
 * 応答を待つ間に人が直した行を上書きしないよう、結果を丸ごと入れずに差分で当てる。
 * 依頼時の単価（before）から動いている行は、人の判断を優先して見送る。
 */
export function applySuggestion(
  lines: Line[],
  { changes, lines: suggested }: Pick<AIResult, "changes" | "lines">,
): { lines: Line[]; applied: AIChange[] } {
  let next = lines;
  const applied: AIChange[] = [];
  for (const c of changes) {
    if (c.type === "add" && !next.some((l) => l.id === c.lineId)) {
      const line = suggested.find((l) => l.id === c.lineId);
      if (!line) continue;
      next = insertLine(next, line);
      applied.push(c);
    } else if (c.type === "update" && next.some((l) => l.id === c.lineId && l.unitPrice === c.before)) {
      next = next.map((l) => (l.id === c.lineId ? { ...l, unitPrice: c.after } : l));
      applied.push(c);
    }
  }
  return { lines: next, applied };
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
