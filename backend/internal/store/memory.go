package store

import (
	"errors"
	"fmt"
	"slices"
	"sync"
	"time"

	"estimateflow/internal/domain"
)

// ErrNotFound は該当する見積がないこと。
var ErrNotFound = errors.New("estimate not found")

// ErrFull は保管できる件数の上限に達していること。
var ErrFull = errors.New("estimate limit reached")

// MaxEstimates は保管できる見積の件数。認証のない公開デモで、メモリを使い切られないようにする。
// 1件あたりの大きさは domain.MaxLines が抑える。
const MaxEstimates = 50

// Memory は見積のインメモリ保管。再起動または Reset で初期データに戻る。
// 出し入れのたびに複製するため、呼び出し側が戻り値を書き換えても保管中の値は変わらない。
type Memory struct {
	*Catalog
	mu      sync.RWMutex
	now     func() time.Time
	items   []domain.Estimate // 新しい番号が先頭
	counter int
}

// NewMemory は初期データ入りの保管先を作る。
func NewMemory(now func() time.Time) *Memory {
	m := &Memory{Catalog: NewCatalog(), now: now}
	m.Reset()
	return m
}

// Reset は初期データに戻し、件数を返す。
func (m *Memory) Reset() int {
	items := seedEstimates(m.Catalog, m.now())
	m.mu.Lock()
	defer m.mu.Unlock()
	m.items, m.counter = items, lastSeedNumber
	return len(items)
}

// List は新しい番号順に全件を返す。
func (m *Memory) List() []domain.Estimate {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.Estimate, len(m.items))
	for i, e := range m.items {
		out[i] = e.Clone()
	}
	return out
}

// Get は見積1件を返す。なければ ErrNotFound。
func (m *Memory) Get(id string) (domain.Estimate, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	i := m.index(id)
	if i < 0 {
		return domain.Estimate{}, ErrNotFound
	}
	return m.items[i].Clone(), nil
}

// Create は見積番号を採番して先頭に追加する。上限に達していれば ErrFull。
func (m *Memory) Create(e domain.Estimate) (domain.Estimate, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.items) >= MaxEstimates {
		return domain.Estimate{}, ErrFull
	}
	m.counter++
	e.ID = fmt.Sprintf("EST-%d-%04d", m.now().Year(), m.counter)
	m.items = slices.Insert(m.items, 0, e.Clone())
	return e.Clone(), nil // 分類などはマスタと共有しているため、複製して返す
}

// Update は読み取りから書き込みまでを1つのロックで行う。fn がエラーを返せば何も変えない。
func (m *Memory) Update(id string, fn func(*domain.Estimate) error) (domain.Estimate, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	i := m.index(id)
	if i < 0 {
		return domain.Estimate{}, ErrNotFound
	}
	work := m.items[i].Clone()
	if err := fn(&work); err != nil {
		return domain.Estimate{}, err
	}
	m.items[i] = work.Clone()
	return work, nil
}

func (m *Memory) index(id string) int {
	return slices.IndexFunc(m.items, func(e domain.Estimate) bool { return e.ID == id })
}
