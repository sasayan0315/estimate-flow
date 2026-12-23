// backend/internal/domain・service の JSON と対応する型。

export type Status = "draft" | "ai_draft" | "pending_approval" | "approved" | "sent_to_customer";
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

export interface RouteStep {
  key: "request" | "manager" | "exception";
  label: string;
  role: string;
  person: string;
  state: "done" | "current" | "waiting";
  at: string | null;
  comment: string;
}

/** 承認ルート。決め方は Go 側にだけ持つ。 */
export interface ApprovalRoute {
  exception: boolean;
  steps: RouteStep[];
}

export interface Rejection {
  role: string;
  person: string;
  at: string;
  comment: string;
}

export interface RoutePreview {
  approval: { requiresReason: boolean; violations: Violation[] };
  route: ApprovalRoute;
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
  route: ApprovalRoute;
  rejection: Rejection | null;
  sentAt: string | null;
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
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  statusCounts: Record<"all" | Status, number>;
  subtotalSum: number;
}

export interface WaitingItem {
  id: string;
  title: string;
  customerName: string;
  subtotal: number;
  stepLabel: string;
  role: string;
  person: string;
  stepNo: number;
  stepCount: number;
  since: string;
}

export interface AttentionItem {
  id: string;
  title: string;
  customerName: string;
  assigneeName: string;
  status: Status;
  checkCount: number;
  validUntil: string;
  /** 負なら期限切れ */
  daysLeft: number;
  expiring: boolean;
}

export interface Dashboard {
  /** YYYY-MM */
  month: string;
  monthCount: number;
  monthTotal: number;
  monthMargin: number | null;
  expiringDays: number;
  pipeline: { status: Status; count: number; subtotal: number }[];
  waiting: WaitingItem[];
  attention: AttentionItem[];
}

/** 取引先マスタの入力欄 */
export interface CustomerInput {
  name: string;
  kana: string;
}

export interface Customer extends CustomerInput {
  id: string;
  version: number;
  updatedAt: string;
}

/** 商品マスタの入力欄。単価の null は未入力 */
export interface ProductInput {
  kind: string;
  category: number;
  name: string;
  spec: string;
  unit: string;
  unitCost: number | null;
  unitPrice: number | null;
}

export interface Product extends ProductInput {
  id: string;
  unitCost: number;
  unitPrice: number;
  pastPrices: number[];
  version: number;
  updatedAt: string;
}

export interface MasterList<T> {
  items: T[];
  /** 番号ごとの、使っている見積の件数。使われていない番号は含まない */
  usage: Record<string, number>;
  /** 絞り込む前の全件数 */
  total: number;
  /** 登録できる件数 */
  limit: number;
}

export interface Masters {
  customers: Customer[];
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
