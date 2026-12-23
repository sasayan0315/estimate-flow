package store

import (
	"errors"
	"sync"
	"testing"
	"time"

	"estimateflow/internal/domain"
)

func empty() (domain.Estimate, error) { return domain.Estimate{}, nil }

func TestCreateStopsAtLimit(t *testing.T) {
	m := NewMemory(time.Now)
	for len(m.List()) < MaxEstimates {
		if _, err := m.Create(empty); err != nil {
			t.Fatalf("%d件目で失敗: %v", len(m.List())+1, err)
		}
	}
	if _, err := m.Create(empty); !errors.Is(err, ErrFull) {
		t.Errorf("上限を超えた作成 = %v, want ErrFull", err)
	}
	if n := len(m.List()); n != MaxEstimates {
		t.Errorf("件数 = %d, want %d", n, MaxEstimates)
	}
	m.Reset()
	if _, err := m.Create(empty); err != nil {
		t.Errorf("初期化後は作成できる: %v", err)
	}
}

// 取り出した見積を各自が書き換えても、保管中の値やほかの利用者に影響しない。
// 複製が浅いと、go test -race がここで競合を報告する。
func TestReturnedEstimatesAreIndependent(t *testing.T) {
	m := NewMemory(time.Now)
	const id = "EST-2026-0414" // 例外ルートの途中。合計・違反の行・承認日時がすべて入っている
	want, err := m.Get(id)
	if err != nil || want.Totals.Margin == nil || want.Route.Steps[1].At == nil || len(want.Approval.Violations[0].LineIDs) == 0 {
		t.Fatalf("前提の値がない: %+v %v", want, err)
	}
	margin, at, lineID := *want.Totals.Margin, *want.Route.Steps[1].At, want.Approval.Violations[0].LineIDs[0]

	scribble := func(e domain.Estimate) {
		*e.Totals.Margin = -1
		*e.Route.Steps[1].At = time.Time{}
		e.Approval.Violations[0].LineIDs[0] = "x"
		*e.Lines[0].UnitPrice = -1
	}
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			for range 50 {
				if e, err := m.Get(id); err == nil {
					scribble(e)
				}
				for _, e := range m.List() {
					if e.ID == id {
						scribble(e)
					}
				}
				if e, err := m.Update(id, func(e *domain.Estimate) error { e.Version++; return nil }); err == nil {
					scribble(e)
				}
			}
		})
	}
	wg.Wait()

	got, err := m.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	if *got.Totals.Margin != margin || !got.Route.Steps[1].At.Equal(at) || got.Approval.Violations[0].LineIDs[0] != lineID || *got.Lines[0].UnitPrice < 0 {
		t.Error("取り出した側の書き換えが、保管中の見積に届いている")
	}
	if got.Version != want.Version+8*50 {
		t.Errorf("Version = %d, want %d（更新が失われている）", got.Version, want.Version+8*50)
	}
}
