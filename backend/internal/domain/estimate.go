// Package domain は見積の型と、外部に依存しない業務計算・業務ルールを持つ。
package domain

import (
	"math"
	"slices"
	"time"
)

// Status は見積の状態。
type Status string

const (
	StatusDraft    Status = "draft"            // 作成中
	StatusAIDraft  Status = "ai_draft"         // AI下書き
	StatusPending  Status = "pending_approval" // 承認待ち
	StatusApproved Status = "approved"         // 承認済
	StatusSent     Status = "sent_to_customer" // 顧客提出済
)

// Statuses は全ステータス。業務が進む順に並べ、一覧とダッシュボードの表示順に使う。
var Statuses = []Status{StatusDraft, StatusAIDraft, StatusPending, StatusApproved, StatusSent}

// EditableStatuses は明細を編集できる状態。
var EditableStatuses = []Status{StatusDraft, StatusAIDraft}

// Valid は定義済みの状態かどうか。APIから届いた文字列の検査に使う。
func (s Status) Valid() bool { return slices.Contains(Statuses, s) }

// Label は画面と同じ日本語名。CSVのように、人がそのまま読む出力で使う。
func (s Status) Label() string {
	switch s {
	case StatusDraft:
		return "作成中"
	case StatusAIDraft:
		return "AI下書き"
	case StatusPending:
		return "承認待ち"
	case StatusApproved:
		return "承認済"
	case StatusSent:
		return "顧客提出済"
	}
	return string(s)
}

// Locked は明細を編集できない状態かどうか。
// 承認者が見ている金額と保存内容がずれないよう、申請した時点で編集を止める。
func (s Status) Locked() bool { return !slices.Contains(EditableStatuses, s) }

// SourceKind は明細の根拠の種類。
type SourceKind string

const (
	SourceAI     SourceKind = "ai"     // PDF資料
	SourcePast   SourceKind = "past"   // 過去案件引用
	SourceCheck  SourceKind = "check"  // 要確認
	SourceManual SourceKind = "manual" // 手入力
)

// Valid は定義済みの根拠の種類かどうか。
func (k SourceKind) Valid() bool {
	return k == SourceAI || k == SourcePast || k == SourceCheck || k == SourceManual
}

// Source は明細の根拠。Document 以下はPDF資料から読み取った行だけが持つ。
type Source struct {
	Kind     SourceKind `json:"kind"`
	Note     string     `json:"note"`
	Document string     `json:"document,omitempty"`
	Page     int        `json:"page,omitempty"`
	Excerpt  string     `json:"excerpt,omitempty"`
}

// Line は見積明細。UnitCost / UnitPrice は「未入力」と「0円」を区別するためポインタで持つ。
type Line struct {
	ID         string  `json:"id"`
	CatalogKey string  `json:"catalogKey,omitempty"` // 商品マスタ・過去単価の参照キー
	Category   int     `json:"category"`
	Name       string  `json:"name"`
	Spec       string  `json:"spec"`
	Quantity   float64 `json:"quantity"`
	Unit       string  `json:"unit"`
	UnitCost   *int64  `json:"unitCost"`
	UnitPrice  *int64  `json:"unitPrice"`
	Source     Source  `json:"source"`

	// 以下はサーバーが計算する。クライアントの値は受け取らない。
	PastPrices  []int64  `json:"pastPrices"`
	Amount      int64    `json:"amount"`
	CostAmount  int64    `json:"costAmount"`
	Margin      *float64 `json:"margin"`
	BelowCost   bool     `json:"belowCost"`
	OverPastMax bool     `json:"overPastMax"`
}

// PastMax は過去最高単価。過去実績がなければ false を返す。
// 0 を返すと「過去最高は0円」と読めて全行が超過扱いになるため、有無を分けて返す。
func (l Line) PastMax() (int64, bool) {
	if len(l.PastPrices) == 0 {
		return 0, false
	}
	return slices.Max(l.PastPrices), true
}

// PastAverage は過去単価の平均。
func (l Line) PastAverage() (int64, bool) {
	if len(l.PastPrices) == 0 {
		return 0, false
	}
	var sum int64
	for _, p := range l.PastPrices {
		sum += p
	}
	return RoundPrice(float64(sum) / float64(len(l.PastPrices))), true
}

// Recalc は金額・粗利率・警告フラグを計算し直す。
func (l *Line) Recalc() {
	price, cost := deref(l.UnitPrice), deref(l.UnitCost)
	l.Amount = lineAmount(l.Quantity, l.UnitPrice)
	l.CostAmount = lineAmount(l.Quantity, l.UnitCost)
	l.Margin = nil
	if price > 0 && l.UnitCost != nil {
		m := float64(price-cost) / float64(price)
		l.Margin = &m
	}
	l.BelowCost = l.UnitPrice != nil && l.UnitCost != nil && price < cost
	pastMax, ok := l.PastMax()
	l.OverPastMax = ok && price > pastMax
	if l.PastPrices == nil {
		l.PastPrices = []int64{}
	}
}

// lineAmount は数量×単価。数量は小数を取りうるので、行ごとに1円未満を四捨五入する。
// 未入力の単価は0円として扱う。
func lineAmount(quantity float64, unit *int64) int64 {
	return int64(math.Round(quantity * float64(deref(unit))))
}

// Totals は見積の合計。Margin は売上が0のとき nil。
type Totals struct {
	Subtotal int64    `json:"subtotal"`
	Cost     int64    `json:"cost"`
	Profit   int64    `json:"profit"`
	Margin   *float64 `json:"margin"`
	Tax      int64    `json:"tax"`
	Total    int64    `json:"total"`
}

// Sum は明細から合計を求める。消費税は10%、1円未満切り捨て。
//
// 画面の lib/estimate.ts の sum と同じ規則にそろえる。testdata/totals.json を両方のテストが読み、
// 1円でもずれたら落ちる。
func Sum(lines []Line) Totals {
	var t Totals
	for _, l := range lines {
		t.Subtotal += l.Amount
		t.Cost += l.CostAmount
	}
	t.Profit = t.Subtotal - t.Cost
	if t.Subtotal > 0 {
		m := float64(t.Profit) / float64(t.Subtotal)
		t.Margin = &m
		t.Tax = t.Subtotal / 10
	}
	t.Total = t.Subtotal + t.Tax
	return t
}

// SimilarCase は参照した過去の類似案件。
type SimilarCase struct {
	Title      string  `json:"title"`
	Similarity int     `json:"similarity"`
	MonthsAgo  int     `json:"monthsAgo"`
	Amount     int64   `json:"amount"`
	Margin     float64 `json:"margin"`
}

// Estimate は見積1件。
type Estimate struct {
	ID              string        `json:"id"`
	Title           string        `json:"title"`
	CustomerID      string        `json:"customerId"`
	CustomerName    string        `json:"customerName"`
	AssigneeID      string        `json:"assigneeId"`
	AssigneeName    string        `json:"assigneeName"`
	Kind            string        `json:"kind"`
	Status          Status        `json:"status"`
	IssueDate       string        `json:"issueDate"`  // YYYY-MM-DD
	ValidUntil      string        `json:"validUntil"` // YYYY-MM-DD
	Categories      []string      `json:"categories"`
	SpecDocument    string        `json:"specDocument"`
	SimilarCases    []SimilarCase `json:"similarCases"`
	Lines           []Line        `json:"lines"`
	Totals          Totals        `json:"totals"`
	Approval        Approval      `json:"approval"`
	Route           Route         `json:"route"`
	Rejection       *Rejection    `json:"rejection"` // 直近の差戻し。申請し直すと消える
	SentAt          *time.Time    `json:"sentAt"`
	ExceptionReason string        `json:"exceptionReason"`
	Version         int           `json:"version"` // 楽観ロック用
	UpdatedAt       time.Time     `json:"updatedAt"`

	// Scale は案件規模（標準=1）。一式ものの過去単価を規模に合わせて換算するために使う。
	Scale float64 `json:"scale"`
}

// Recalc は明細・合計・承認条件・承認ルートをまとめて計算し直す。
// 申請後のルートは承認の記録なので、作り直さない。
func (e *Estimate) Recalc() {
	for i := range e.Lines {
		e.Lines[i].Recalc()
	}
	e.Totals = Sum(e.Lines)
	e.Approval = EvaluateApproval(e.Lines, e.Totals)
	if !e.Status.Locked() {
		e.Route = NewRoute(e.Approval, e.AssigneeName)
	}
}

// ProductIDs は明細が参照している商品の番号。同じ商品を何行で使っていても1つにまとめる。
func (e Estimate) ProductIDs() []string {
	var out []string
	for _, l := range e.Lines {
		if l.CatalogKey != "" && !slices.Contains(out, l.CatalogKey) {
			out = append(out, l.CatalogKey)
		}
	}
	return out
}

// Clone は、ポインタとスライスの先まで複製した別の値を返す。
//
// 構造体の代入は浅いコピーで、ポインタとスライスの中身は元と共有される。共有したまま外へ渡すと、
// 呼び出し側の書き換えが、ロックを通らずに保管中の見積へ届いてしまう。
// ポインタやスライスの項目を足したら、ここにも足す。忘れると TestCloneSharesNothing が落ちる。
func (e Estimate) Clone() Estimate {
	e.Categories = slices.Clone(e.Categories)
	e.SimilarCases = slices.Clone(e.SimilarCases)
	e.Lines = CloneLines(e.Lines)
	e.Totals.Margin = clonePtr(e.Totals.Margin)
	e.Approval.Violations = slices.Clone(e.Approval.Violations)
	for i := range e.Approval.Violations {
		v := &e.Approval.Violations[i]
		v.LineIDs = slices.Clone(v.LineIDs)
	}
	e.Route.Steps = slices.Clone(e.Route.Steps)
	for i := range e.Route.Steps {
		s := &e.Route.Steps[i]
		s.At = clonePtr(s.At)
	}
	e.Rejection = clonePtr(e.Rejection)
	e.SentAt = clonePtr(e.SentAt)
	return e
}

// CloneLines は明細をポインタの先まで複製する。
func CloneLines(lines []Line) []Line {
	out := make([]Line, len(lines))
	for i, l := range lines {
		l.UnitCost = clonePtr(l.UnitCost)
		l.UnitPrice = clonePtr(l.UnitPrice)
		l.Margin = clonePtr(l.Margin)
		l.PastPrices = slices.Clone(l.PastPrices)
		out[i] = l
	}
	return out
}

// RoundPrice は単価を実務で使う桁に丸める（1,000円以上は10円単位）。
func RoundPrice(v float64) int64 {
	if v >= 1000 {
		return int64(math.Round(v/10)) * 10
	}
	return int64(math.Round(v))
}

func clonePtr[T any](p *T) *T {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func deref(p *int64) int64 {
	if p == nil {
		return 0
	}
	return *p
}
