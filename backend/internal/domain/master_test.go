package domain

import (
	"slices"
	"strings"
	"testing"
)

func codes(errs []FieldError) []string {
	out := make([]string, len(errs))
	for i, e := range errs {
		out[i] = e.Field + ":" + e.Code
	}
	return out
}

func TestValidateCustomer(t *testing.T) {
	long := strings.Repeat("あ", MaxText)
	for _, tt := range []struct {
		name, kana string
		want       []string
	}{
		{"株式会社ミホン", "みほん ー・ABC　1", nil},
		{"よみがなは空でもよい", "", nil},
		{long, long, nil}, // 上限ちょうど
		{" ", "", []string{"name:required"}},
		{long + "あ", long + "あ", []string{"name:too_long", "kana:too_long"}},
		{"カタカナのよみ", "ミホン", []string{"kana:invalid"}},
	} {
		if got := codes(ValidateCustomer(tt.name, tt.kana)); !slices.Equal(got, tt.want) {
			t.Errorf("ValidateCustomer(%.12q, %.12q) = %v, want %v", tt.name, tt.kana, got, tt.want)
		}
	}
}

func TestValidateProduct(t *testing.T) {
	kind := EstimateKind{ID: "office", Categories: []string{"什器", "造作"}}
	price := func(v int64) *int64 { return &v }
	valid := ProductInput{Kind: "office", Category: 1, Name: "机", Unit: "台", UnitCost: price(0), UnitPrice: price(MaxPrice)}
	for name, tt := range map[string]struct {
		edit func(*ProductInput)
		want []string
	}{
		"境目の値":     {func(*ProductInput) {}, nil},
		"分類の範囲外":   {func(in *ProductInput) { in.Category = 2 }, []string{"category:invalid"}},
		"負の分類":     {func(in *ProductInput) { in.Category = -1 }, []string{"category:invalid"}},
		"一覧にない単位":  {func(in *ProductInput) { in.Unit = "ダース" }, []string{"unit:invalid"}},
		"単価の未入力":   {func(in *ProductInput) { in.UnitCost = nil }, []string{"unitCost:required"}},
		"単価がマイナス":  {func(in *ProductInput) { in.UnitCost = price(-1) }, []string{"unitCost:negative"}},
		"単価が上限超え":  {func(in *ProductInput) { in.UnitPrice = price(MaxPrice + 1) }, []string{"unitPrice:too_large"}},
		"商品名が空白だけ": {func(in *ProductInput) { in.Name = "　" }, []string{"name:required"}},
	} {
		in := valid
		tt.edit(&in)
		if got := codes(ValidateProduct(in, kind, true, []string{"台"})); !slices.Equal(got, tt.want) {
			t.Errorf("%s = %v, want %v", name, got, tt.want)
		}
	}
	if got := codes(ValidateProduct(valid, EstimateKind{}, false, []string{"台"})); !slices.Equal(got, []string{"kind:invalid"}) {
		t.Errorf("存在しない種別 = %v", got)
	}
}
