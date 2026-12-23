package domain

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"testing"
)

type totalsFixture struct {
	Cases []struct {
		Name  string        `json:"name"`
		Lines []fixtureLine `json:"lines"`
		Want  struct {
			Subtotal, Cost, Profit, Tax, Total int64
		} `json:"want"`
	} `json:"cases"`
	OverLimit fixtureLine `json:"overLimit"`
}

type fixtureLine struct {
	Repeat    int     `json:"repeat"`
	Quantity  float64 `json:"quantity"`
	UnitCost  int64   `json:"unitCost"`
	UnitPrice int64   `json:"unitPrice"`
}

func loadTotals(t *testing.T) totalsFixture {
	t.Helper()
	b, err := os.ReadFile("testdata/totals.json")
	if err != nil {
		t.Fatal(err)
	}
	var f totalsFixture
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	return f
}

// 画面（frontend/src/lib/estimate.test.ts）と同じ testdata/totals.json を使い、両者の金額が一致することを保証する。
func TestSumMatchesSharedFixture(t *testing.T) {
	const maxSafeInteger = 1<<53 - 1 // JavaScript が正確に表せる整数の上限
	f := loadTotals(t)
	if len(f.Cases) == 0 {
		t.Fatal("testdata/totals.json に例がない")
	}
	for _, tt := range f.Cases {
		t.Run(tt.Name, func(t *testing.T) {
			var lines []Line
			for _, g := range tt.Lines {
				for range g.Repeat {
					lines = append(lines, line(fmt.Sprintf("L%d", len(lines)), g.Quantity, g.UnitCost, g.UnitPrice))
				}
			}
			if errs := ValidateLines(lines, 1); len(errs) > 0 {
				t.Fatalf("検証で弾かれた: %+v", errs[0])
			}
			got, w := Sum(lines), tt.Want
			if got.Subtotal != w.Subtotal || got.Cost != w.Cost || got.Profit != w.Profit || got.Tax != w.Tax || got.Total != w.Total {
				t.Errorf("Sum = %+v\nwant %+v", got, w)
			}
			if got.Total > maxSafeInteger {
				t.Errorf("税込合計 %d は画面で正確に表せない", got.Total)
			}
		})
	}
}

func TestLineAmountLimit(t *testing.T) {
	o := loadTotals(t).OverLimit
	for name, l := range map[string]Line{
		"売価": line("a", o.Quantity, o.UnitCost, o.UnitPrice),
		"原価": line("a", o.Quantity, o.UnitPrice, o.UnitCost),
	} {
		errs := ValidateLines([]Line{l}, 1)
		if !slices.ContainsFunc(errs, func(e FieldError) bool { return e.Field == "quantity" && e.Code == "amount_too_large" }) {
			t.Errorf("%sの金額が上限を超えても通る: %+v", name, errs)
		}
	}
}
