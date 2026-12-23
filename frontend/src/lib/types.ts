// backend/internal/domain・service の JSON と対応する型。

export type Status = "draft" | "ai_draft" | "pending" | "submitted";
export type SourceKind = "ai" | "past" | "check" | "manual";

export interface Source {
  kind: SourceKind;
  note: string;
  document?: string;
  page?: number;
  excerpt?: string;
}

export interface Line {
  id: string;
  catalogKey?: string;
  category: number;
  name: string;
  spec: string;
  /** null は未入力 */
  quantity: number | null;
  unit: string;
  unitCost: number | null;
  unitPrice: number | null;
  source: Source;
  pastPrices: number[];
}

export interface Totals {
  subtotal: number;
  cost: number;
  profit: number;
  margin: number | null;
  tax: number;
  total: number;
}

export interface Violation {
  rule: "margin_below_threshold" | "over_past_max";
  message: string;
  lineIds?: string[];
}

export interface SimilarCase {
  title: string;
  similarity: number;
  monthsAgo: number;
  amount: number;
  margin: number;
}

export interface Estimate {
  id: string;
  title: string;
  customerId: string;
  customerName: string;
  assigneeId: string;
  assigneeName: string;
  kind: string;
  status: Status;
  issueDate: string;
  validUntil: string;
  categories: string[];
  specDocument: string;
  similarCases: SimilarCase[];
  lines: Line[];
  totals: Totals;
  approval: { requiresReason: boolean; violations: Violation[] };
  exceptionReason: string;
  version: number;
  updatedAt: string;
  scale: number;
}

export interface EstimateSummary {
  id: string;
  title: string;
  customerName: string;
  assigneeName: string;
  kind: string;
  status: Status;
  subtotal: number;
  margin: number | null;
  lineCount: number;
  aiLineCount: number;
  checkCount: number;
  issueDate: string;
  updatedAt: string;
}

export interface EstimateList {
  items: EstimateSummary[];
  counts: Record<"all" | Status, number>;
  subtotalSum: number;
}

export interface Product {
  id: string;
  kind: string;
  category: number;
  name: string;
  spec: string;
  unit: string;
  unitCost: number;
  unitPrice: number;
  pastPrices: number[];
}

export interface Masters {
  customers: { id: string; name: string; kana: string }[];
  assignees: { id: string; name: string }[];
  products: Product[];
  kinds: { id: string; name: string; categories: string[] }[];
  units: string[];
}

export type AIAction = "extract_pdf" | "propose_prices" | "adjust_margin" | "free_text";

export interface AIChange {
  type: "add" | "update" | "info";
  lineId: string;
  lineName: string;
  before: number | null;
  after: number | null;
  amountDelta: number;
  pastMax: number | null;
  overPastMax: boolean;
  evidence: Source;
}

export interface AIResult {
  action: AIAction;
  resolvedAction: string;
  message: string;
  notes: string[];
  changes: AIChange[];
  lines: Line[];
  before: Totals;
  after: Totals;
  overPastMaxCount: number;
}

export interface FieldError {
  field: string;
  lineId?: string;
  code: string;
  message: string;
}
