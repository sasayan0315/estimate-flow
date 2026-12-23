package domain

import (
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"
)

// 業務ルールの閾値。
const (
	MarginTarget    = 0.30 // 目標粗利率
	MarginThreshold = 0.25 // これを下回ると例外承認

	MaxLines    = 200
	MaxQuantity = 999_999
	MaxPrice    = 99_999_999
	MaxText     = 120
	MaxReason   = 500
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

// EvaluateApproval は「粗利率25%未満」「過去最高単価超え」を判定する。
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

// ValidateLines は明細の入力検証。画面側と同じ規則をサーバーでも必ず通す。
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
			add("spec", "too_long", fmt.Sprintf("仕様は%d文字以内で入力してください", MaxText))
		}
		if utf8.RuneCountInString(l.Unit) > 10 || strings.TrimSpace(l.Unit) == "" {
			add("unit", "invalid", "単位を選択してください")
		}
		if !(l.Quantity > 0) {
			add("quantity", "not_positive", "数量は0より大きい値を入力してください")
		} else if l.Quantity > MaxQuantity {
			add("quantity", "too_large", "数量が大きすぎます")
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

// ValidateHeader は案件名と日付の検証。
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
