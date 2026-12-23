package domain

import (
	"slices"
	"testing"
)

func line(id string, qty float64, cost, price int64, past ...int64) Line {
	l := Line{ID: id, Name: "品目", Unit: "台", Quantity: qty, UnitCost: &cost, UnitPrice: &price, Source: Source{Kind: SourceManual}, PastPrices: past}
	l.Recalc()
	return l
}

// 閾値の境目は「ちょうど」を通す。1円の差で例外承認になるかが変わるため、ここで固定する。
func TestEvaluateApprovalBoundaries(t *testing.T) {
	tests := []struct {
		name  string
		lines []Line
		want  []string
	}{
		{"粗利率ちょうど25%", []Line{line("a", 1, 7500, 10000)}, nil},
		{"粗利率24.99%", []Line{line("a", 1, 7501, 10000)}, []string{RuleLowMargin}},
		{"低い行をほかの行で補う", []Line{line("a", 1, 9000, 10000), line("b", 1, 5000, 10000)}, nil},
		{"過去最高と同額", []Line{line("a", 1, 5000, 10000, 9000, 10000)}, nil},
		{"過去最高を1円超える", []Line{line("a", 1, 5000, 10001, 9000, 10000)}, []string{RuleOverPastMax}},
		{"過去実績なし", []Line{line("a", 1, 5000, 99999)}, nil},
		{"両方に触れる", []Line{line("a", 1, 9500, 10001, 10000)}, []string{RuleLowMargin, RuleOverPastMax}},
		{"明細なし", nil, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a := EvaluateApproval(tt.lines, Sum(tt.lines))
			var got []string
			for _, v := range a.Violations {
				got = append(got, v.Rule)
			}
			if !slices.Equal(got, tt.want) || a.RequiresReason != (len(tt.want) > 0) {
				t.Errorf("got %v (requiresReason=%v), want %v", got, a.RequiresReason, tt.want)
			}
		})
	}
}

func TestSumTaxRoundsDown(t *testing.T) {
	got := Sum([]Line{line("a", 1, 50, 109)})
	if got.Tax != 10 || got.Total != 119 {
		t.Errorf("tax = %d, total = %d", got.Tax, got.Total)
	}
}
