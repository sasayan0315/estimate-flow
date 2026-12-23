package domain

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// Customer は取引先マスタ。
type Customer struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Kana      string    `json:"kana"`    // 検索用。ひらがな
	Version   int       `json:"version"` // 楽観ロック用
	UpdatedAt time.Time `json:"updatedAt"`
}

// Key は保管するときの番号。
func (c Customer) Key() string { return c.ID }

// Clone は複製を返す。ポインタやスライスの項目を足したら、ここで複製する。
func (c Customer) Clone() Customer { return c }

// Assignee は担当者マスタ。
type Assignee struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Product は商品マスタ。ID は Line.CatalogKey と対応する。
type Product struct {
	ID        string    `json:"id"`
	Kind      string    `json:"kind"`     // 案件種別
	Category  int       `json:"category"` // 案件種別の中の分類（0始まり）
	Name      string    `json:"name"`
	Spec      string    `json:"spec"`
	Unit      string    `json:"unit"`
	UnitCost  int64     `json:"unitCost"`
	UnitPrice int64     `json:"unitPrice"`
	Past      []int64   `json:"pastPrices"` // 過去案件の実績（安い順に3件）。マスタの編集では変えられない
	Version   int       `json:"version"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// Key は保管するときの番号。
func (p Product) Key() string { return p.ID }

// Clone はスライスの先まで複製した別の値を返す。
func (p Product) Clone() Product {
	p.Past = slices.Clone(p.Past)
	return p
}

// PastPricesAt は案件規模に合わせた過去単価。画面の productLine と同じく、3件の真ん中を基準にする。
func (p Product) PastPricesAt(scale float64) []int64 {
	if len(p.Past) == 0 {
		return []int64{}
	}
	return PastPrices(p.Past[len(p.Past)/2], p.Unit, scale)
}

const lumpSum = "式"

// IsLumpSum は一式ものの単位かどうか。一式は、案件の規模で数量ではなく金額が変わる。
func IsLumpSum(unit string) bool { return unit == lumpSum }

// ScalePrice は案件規模に合わせた単価。
func ScalePrice(v int64, unit string, scale float64) int64 {
	if !IsLumpSum(unit) || scale == 1 {
		return v
	}
	return int64(math.Round(float64(v)*scale/1000)) * 1000
}

// PastPrices は平均単価 base から、過去3案件の単価を作る。
func PastPrices(base int64, unit string, scale float64) []int64 {
	if base == 0 {
		return []int64{}
	}
	b := float64(ScalePrice(base, unit, scale))
	return []int64{RoundPrice(b * 0.95), RoundPrice(b), RoundPrice(b * 1.05)}
}

// EstimateKind は案件種別（明細の分類とPDF資料のひな形を決める）。
type EstimateKind struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Categories []string `json:"categories"`
}

// Masters は画面の選択肢一式。
type Masters struct {
	Customers []Customer     `json:"customers"`
	Assignees []Assignee     `json:"assignees"`
	Products  []Product      `json:"products"`
	Kinds     []EstimateKind `json:"kinds"`
	Units     []string       `json:"units"`
}

// ValidateCustomer は取引先の入力検証。画面の lib/master-rules.ts と同じ規則にそろえる。
func ValidateCustomer(name, kana string) []FieldError {
	var errs []FieldError
	add := fieldAdder(&errs)
	validateText(name, "name", "取引先名", true, add)
	validateText(kana, "kana", "よみがな", false, add)
	// カタカナや漢字のまま登録すると、よみがなで検索しても見つからない取引先ができてしまう。
	if strings.ContainsFunc(kana, func(r rune) bool { return !isKana(r) }) {
		add("kana", "invalid", "よみがなはひらがなで入力してください")
	}
	return errs
}

// isKana は、ひらがなと、よみがなに使う記号・英数字かどうか。
func isKana(r rune) bool {
	return r >= 'ぁ' && r <= 'ゖ' || r == 'ー' || r == '・' || r == ' ' || r == '　' || r >= '0' && r <= '9' || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z'
}

// ProductInput は商品の入力。単価は「未入力」と「0円」を区別するためポインタで受け取る。
type ProductInput struct {
	Kind      string `json:"kind"`
	Category  int    `json:"category"`
	Name      string `json:"name"`
	Spec      string `json:"spec"`
	Unit      string `json:"unit"`
	UnitCost  *int64 `json:"unitCost"`
	UnitPrice *int64 `json:"unitPrice"`
}

// ValidateProduct は商品の入力検証。kind が見つからないときは ok を false にして渡す。
func ValidateProduct(in ProductInput, kind EstimateKind, ok bool, units []string) []FieldError {
	var errs []FieldError
	add := fieldAdder(&errs)
	if !ok {
		add("kind", "invalid", "案件種別を選択してください")
	} else if in.Category < 0 || in.Category >= len(kind.Categories) {
		add("category", "invalid", "分類を選択してください")
	}
	validateText(in.Name, "name", "商品名", true, add)
	validateText(in.Spec, "spec", "詳細", false, add)
	if !slices.Contains(units, in.Unit) {
		add("unit", "invalid", "単位を選択してください")
	}
	validatePrice(in.UnitCost, "unitCost", "原価単価", add)
	validatePrice(in.UnitPrice, "unitPrice", "売価単価", add)
	return errs
}

func fieldAdder(errs *[]FieldError) func(field, code, msg string) {
	return func(field, code, msg string) {
		*errs = append(*errs, FieldError{Field: field, Code: code, Message: msg})
	}
}

func validateText(v, field, label string, required bool, add func(field, code, msg string)) {
	switch {
	case required && strings.TrimSpace(v) == "":
		add(field, "required", label+"を入力してください")
	case utf8.RuneCountInString(v) > MaxText:
		add(field, "too_long", fmt.Sprintf("%sは%d文字以内で入力してください", label, MaxText))
	}
}
