package domain

import (
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"
)

// 粗利率の業務ルール。
//
// 目標と下限を分けているのは、「目標には届かないが通常の範囲」と「理由の説明が要る水準」を
// 区別するため。目標未達は画面で知らせるだけにし、下限を割ったときだけ例外承認を求める。
const (
	MarginTarget    = 0.30 // 目標粗利率。AIの自動調整が既定で目指す値
	MarginThreshold = 0.25 // 下限。これを下回ると例外承認（ちょうど25%は通常承認）
)

// 入力の上限。桁の打ち間違いを保存前に止める。画面の lib/estimate.ts にも同じ値がある。
const (
	MaxLines    = 100
	MaxQuantity = 999_999
	MaxPrice    = 99_999_999
	// MaxLineAmount は1行の金額（数量×単価）の上限。
	// 数量と単価の上限だけでは100行の合計が 2^53 を超え、JavaScript の数値で正確に表せなくなって、
	// 画面とサーバーの税込金額がずれる。この上限なら、100行の税込合計でも十分に収まる。
	MaxLineAmount = 999_999_999_999
	MaxText       = 120
	MaxReason     = 500
)

// 例外承認が必要になる理由。
const (
	RuleLowMargin   = "margin_below_threshold"
	RuleOverPastMax = "over_past_max"
)

// Violation は例外承認が必要になった理由1件。
type Violation struct {
	Rule    string   `json:"rule"`
	Message string   `json:"message"`
	LineIDs []string `json:"lineIds,omitempty"`
}

// Approval は承認申請の条件判定。
type Approval struct {
	RequiresReason bool        `json:"requiresReason"`
	Violations     []Violation `json:"violations"`
}

// EvaluateApproval は、通常の承認で進めてよいか、例外承認の理由が要るかを判定する。
//
//   - 粗利率25%未満：値引きや原価の見落としを、担当者だけの判断で通さないため。
//     行ごとではなく合計で見る。戦略的に安くした行を、ほかの行で補うことは認める。
//   - 過去最高単価超え：高すぎる単価は粗利率では見つからず、むしろ良く見えてしまうため、
//     行ごとに過去実績と比べる。
//
// どちらも禁止ではない。事情があって外れることはあるので、理由を残せば申請できる。
func EvaluateApproval(lines []Line, t Totals) Approval {
	a := Approval{Violations: []Violation{}}
	if t.Margin != nil && *t.Margin < MarginThreshold {
		// 24.96% を「25.0%」と表示すると判定と矛盾して見えるため切り捨てる。
		shown := math.Floor(*t.Margin*1000) / 10
		a.Violations = append(a.Violations, Violation{
			Rule:    RuleLowMargin,
			Message: fmt.Sprintf("粗利率が%.1f%%で、基準の25%%を下回っています", shown),
		})
	}
	var over []string
	for _, l := range lines {
		if l.OverPastMax {
			over = append(over, l.ID)
		}
	}
	if len(over) > 0 {
		a.Violations = append(a.Violations, Violation{
			Rule:    RuleOverPastMax,
			Message: fmt.Sprintf("過去最高単価を超えている明細が%d行あります", len(over)),
			LineIDs: over,
		})
	}
	a.RequiresReason = len(a.Violations) > 0
	return a
}

// FieldError は入力欄1つに対応する検証エラー。
type FieldError struct {
	Field   string `json:"field"`            // 例: title, quantity
	LineID  string `json:"lineId,omitempty"` // 明細のエラーのときだけ入る
	Code    string `json:"code"`
	Message string `json:"message"`
}

// ValidateLines は明細の入力検証。
// 画面でも同じ規則で確かめるが、APIを直接呼べば迂回できるため、サーバーの判定を正とする。
// 最初の1件で止めず全件を返すのは、画面が誤りのあるセルをまとめて示せるようにするため。
func ValidateLines(lines []Line, categories int) []FieldError {
	var errs []FieldError
	if len(lines) > MaxLines {
		return []FieldError{{Field: "lines", Code: "too_many", Message: fmt.Sprintf("明細は%d行までです", MaxLines)}}
	}
	seen := make(map[string]bool, len(lines))
	for _, l := range lines {
		add := func(field, code, msg string) {
			errs = append(errs, FieldError{Field: field, LineID: l.ID, Code: code, Message: msg})
		}
		if l.ID == "" || len(l.ID) > 64 || seen[l.ID] {
			add("id", "invalid", "明細IDが空、または重複しています")
		}
		seen[l.ID] = true
		if l.Category < 0 || l.Category >= categories {
			add("category", "invalid", "分類が正しくありません")
		}
		if strings.TrimSpace(l.Name) == "" {
			add("name", "required", "品名を入力してください")
		} else if utf8.RuneCountInString(l.Name) > MaxText {
			add("name", "too_long", fmt.Sprintf("品名は%d文字以内で入力してください", MaxText))
		}
		if utf8.RuneCountInString(l.Spec) > MaxText {
			add("spec", "too_long", fmt.Sprintf("詳細は%d文字以内で入力してください", MaxText))
		}
		if utf8.RuneCountInString(l.Unit) > 10 || strings.TrimSpace(l.Unit) == "" {
			add("unit", "invalid", "単位を選択してください")
		}
		if !(l.Quantity > 0) {
			add("quantity", "not_positive", "数量は0より大きい値を入力してください")
		} else if l.Quantity > MaxQuantity {
			add("quantity", "too_large", "数量が大きすぎます")
		}
		if amount := max(lineAmount(l.Quantity, l.UnitPrice), lineAmount(l.Quantity, l.UnitCost)); amount > MaxLineAmount && l.Quantity <= MaxQuantity {
			add("quantity", "amount_too_large", "金額が1兆円以上になります。数量か単価を確認してください")
		}
		validatePrice(l.UnitCost, "unitCost", "原価単価", add)
		validatePrice(l.UnitPrice, "unitPrice", "売価単価", add)
		if !l.Source.Kind.Valid() {
			add("source", "invalid", "根拠の種類が正しくありません")
		}
	}
	return errs
}

func validatePrice(v *int64, field, label string, add func(field, code, msg string)) {
	switch {
	case v == nil:
		add(field, "required", label+"を入力してください")
	case *v < 0:
		add(field, "negative", label+"にマイナスは入力できません")
	case *v > MaxPrice:
		add(field, "too_large", label+"が大きすぎます")
	}
}

// ValidateHeader は案件名と日付の検証。有効期限が見積日より前だと、提出時点で失効した見積になる。
func ValidateHeader(title, issueDate, validUntil string) []FieldError {
	var errs []FieldError
	if strings.TrimSpace(title) == "" {
		errs = append(errs, FieldError{Field: "title", Code: "required", Message: "案件名を入力してください"})
	} else if utf8.RuneCountInString(title) > MaxText {
		errs = append(errs, FieldError{Field: "title", Code: "too_long", Message: fmt.Sprintf("案件名は%d文字以内で入力してください", MaxText)})
	}
	issue, err1 := time.Parse(time.DateOnly, issueDate)
	if err1 != nil {
		errs = append(errs, FieldError{Field: "issueDate", Code: "invalid", Message: "見積日を選択してください"})
	}
	valid, err2 := time.Parse(time.DateOnly, validUntil)
	if err2 != nil {
		errs = append(errs, FieldError{Field: "validUntil", Code: "invalid", Message: "有効期限を選択してください"})
	}
	if err1 == nil && err2 == nil && valid.Before(issue) {
		errs = append(errs, FieldError{Field: "validUntil", Code: "before_issue_date", Message: "有効期限は見積日以降の日付にしてください"})
	}
	return errs
}
