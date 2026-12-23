package service

import (
	"testing"

	"estimateflow/internal/domain"
)

func TestDashboard(t *testing.T) {
	s := newService(t) // 2026-04-10 固定
	d := s.Dashboard()

	var count int
	var pipeline, listed int64
	for _, p := range d.Pipeline {
		count += p.Count
		pipeline += p.Subtotal
	}
	r, _ := s.List(ListQuery{})
	listed = r.SubtotalSum
	if count != 28 || pipeline != listed {
		t.Errorf("パイプライン = %d件 %d円, 一覧は %d円", count, pipeline, listed)
	}
	// 4月分は4/1以降に作った行だけ。3月分を混ぜない。
	if d.Month != "2026-04" || d.MonthCount == 0 || d.MonthCount >= 28 || d.MonthMargin == nil {
		t.Errorf("今月 = %s %d件 %v", d.Month, d.MonthCount, d.MonthMargin)
	}

	if len(d.Waiting) != 6 {
		t.Fatalf("承認待ち = %d件", len(d.Waiting))
	}
	for i, w := range d.Waiting {
		if i > 0 && w.Since.Before(d.Waiting[i-1].Since) {
			t.Error("長く待っている順に並んでいない")
		}
		if w.ID == "EST-2026-0414" && (w.Person != "高橋 誠" || w.StepNo != 3 || w.StepCount != 3) {
			t.Errorf("事業部長で止まっている見積 = %+v", w)
		}
	}
	for _, a := range d.Attention {
		if a.CheckCount == 0 && !a.Expiring {
			t.Errorf("対応の要らない見積が入っている: %+v", a)
		}
	}
}

func TestAttentionByDeadline(t *testing.T) {
	const today = "2026-04-10"
	tests := []struct {
		name, until string
		status      domain.Status
		want        bool
	}{
		{"ちょうど7日後", "2026-04-17", domain.StatusApproved, true},
		{"8日後", "2026-04-18", domain.StatusApproved, false},
		{"期限切れの未提出", "2026-04-09", domain.StatusApproved, true},
		{"期限が近い提出済", "2026-04-10", domain.StatusSent, true},
		{"期限切れの提出済", "2026-04-09", domain.StatusSent, false},
	}
	for _, tt := range tests {
		if _, got := attentionItem(domain.Estimate{ValidUntil: tt.until, Status: tt.status}, today); got != tt.want {
			t.Errorf("%s = %v", tt.name, got)
		}
	}
}
