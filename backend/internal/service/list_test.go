package service

import (
	"testing"

	"estimateflow/internal/domain"
)

func TestListFilters(t *testing.T) {
	s := newService(t)
	tests := []struct {
		name  string
		q     ListQuery
		total int
		all   int // ステータス以外の条件に合う件数
	}{
		{"全件", ListQuery{}, 28, 28},
		{"ステータス", ListQuery{Status: domain.StatusApproved}, 5, 28},
		{"全角数字と全角空白のAND検索", ListQuery{Q: "０４１８　サンプル"}, 1, 1},
		{"担当者名は空白なしでも一致", ListQuery{Q: "青木はな"}, 9, 9},
		{"担当者ID", ListQuery{Assignee: "U01"}, 9, 9},
		{"検索とステータスの併用", ListQuery{Q: "モックストア", Status: domain.StatusDraft}, 1, 5},
		{"金額の両端を含む", ListQuery{MinAmount: ptr(int64(4143200)), MaxAmount: ptr(int64(4987160))}, 2, 2},
		{"該当なし", ListQuery{Q: "存在しない案件"}, 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r, err := s.List(tt.q)
			if err != nil {
				t.Fatal(err)
			}
			if r.Total != tt.total || r.StatusCounts["all"] != tt.all {
				t.Errorf("件数 = %d（全体 %d）, want %d（%d）", r.Total, r.StatusCounts["all"], tt.total, tt.all)
			}
		})
	}
	for _, q := range []ListQuery{{Status: "unknown"}, {Sort: "name"}, {Page: -1}, {PerPage: 101}, {MinAmount: ptr(int64(2)), MaxAmount: ptr(int64(1))}} {
		if _, err := s.List(q); err == nil {
			t.Errorf("%+v はエラーにする", q)
		}
	}
}

func TestListPagingCoversEveryItemOnce(t *testing.T) {
	s := newService(t)
	for _, sort := range []string{"", "id", "-subtotal", "margin"} {
		seen := map[string]bool{}
		var prev *Summary
		for page := 1; page <= 3; page++ {
			r, err := s.List(ListQuery{Page: page, Sort: sort})
			if err != nil || r.TotalPages != 3 || r.Page != page || len(r.Items) != []int{10, 10, 8}[page-1] {
				t.Fatalf("%q %dページ目 = %d件 / 全%dページ %v", sort, page, len(r.Items), r.TotalPages, err)
			}
			for _, it := range r.Items {
				seen[it.ID] = true
				if prev != nil && sort == "-subtotal" && prev.Subtotal < it.Subtotal {
					t.Errorf("金額の降順が崩れている: %s", it.ID)
				}
				prev = &it
			}
		}
		if len(seen) != 28 {
			t.Errorf("%q: 重複か抜けがある（%d件）", sort, len(seen))
		}
	}
	if r, _ := s.List(ListQuery{Page: 99, PerPage: 20}); r.Page != 2 || len(r.Items) != 8 {
		t.Errorf("範囲外のページ = %d（%d件）", r.Page, len(r.Items))
	}
}
