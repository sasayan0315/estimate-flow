package store

import (
	"errors"
	"testing"
	"time"

	"estimateflow/internal/domain"
)

func TestCreateStopsAtLimit(t *testing.T) {
	m := NewMemory(time.Now)
	for len(m.List()) < MaxEstimates {
		if _, err := m.Create(domain.Estimate{}); err != nil {
			t.Fatalf("%d件目で失敗: %v", len(m.List())+1, err)
		}
	}
	if _, err := m.Create(domain.Estimate{}); !errors.Is(err, ErrFull) {
		t.Errorf("上限を超えた作成 = %v, want ErrFull", err)
	}
	if n := len(m.List()); n != MaxEstimates {
		t.Errorf("件数 = %d, want %d", n, MaxEstimates)
	}
	m.Reset()
	if _, err := m.Create(domain.Estimate{}); err != nil {
		t.Errorf("初期化後は作成できる: %v", err)
	}
}
