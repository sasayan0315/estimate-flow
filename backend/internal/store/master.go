package store

import (
	"fmt"
	"slices"
	"sync"

	"estimateflow/internal/domain"
)

// row はマスタ1件に求めること。
type row[T any] interface {
	Key() string
	Clone() T
}

// table はマスタ1種類分の保管。出し入れのたびに複製する。
// 取引先と商品で同じ排他・採番・上限の規則を使うため、型だけを変えて共有する。
type table[T row[T]] struct {
	mu       sync.RWMutex
	rows     []T
	counter  int // 採番済みの番号。削除しても戻さず、番号を使い回さない
	idFormat string
	limit    int
}

func (t *table[T]) reset(rows []T) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.rows, t.counter = rows, len(rows)
}

func (t *table[T]) list() []T {
	t.mu.RLock()
	defer t.mu.RUnlock()
	out := make([]T, len(t.rows))
	for i, r := range t.rows {
		out[i] = r.Clone()
	}
	return out
}

func (t *table[T]) get(id string) (T, bool) {
	t.mu.RLock()
	defer t.mu.RUnlock()
	if i := t.index(id); i >= 0 {
		return t.rows[i].Clone(), true
	}
	var none T
	return none, false
}

// create は採番した番号を build に渡し、できた1件を末尾に加える。上限に達していれば ErrFull。
func (t *table[T]) create(build func(id string) T) (T, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if len(t.rows) >= t.limit {
		var none T
		return none, ErrFull
	}
	t.counter++
	r := build(fmt.Sprintf(t.idFormat, t.counter))
	t.rows = append(t.rows, r.Clone())
	return r, nil
}

// update は読み取りから書き込みまでを1つのロックで行う。fn がエラーを返せば何も変えない。
func (t *table[T]) update(id string, fn func(*T) error) (T, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	var none T
	i := t.index(id)
	if i < 0 {
		return none, ErrNotFound
	}
	work := t.rows[i].Clone()
	if err := fn(&work); err != nil {
		return none, err
	}
	t.rows[i] = work.Clone()
	return work, nil
}

func (t *table[T]) remove(id string, check func(T) error) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	i := t.index(id)
	if i < 0 {
		return ErrNotFound
	}
	if err := check(t.rows[i].Clone()); err != nil {
		return err
	}
	t.rows = slices.Delete(t.rows, i, i+1)
	return nil
}

func (t *table[T]) index(id string) int {
	return slices.IndexFunc(t.rows, func(r T) bool { return r.Key() == id })
}

// removeUnlessUsed は、見積での使用状況を check に渡し、エラーがなければ削除する。
// 見積のロックも持つので、使われていないことを確かめてから削除するまでの間に、見積から参照されることはない。
func removeUnlessUsed[T row[T]](m *Memory, t *table[T], id string, uses func(domain.Estimate) bool, check func(r T, usedBy []string) error) error {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var usedBy []string
	for _, e := range m.items {
		if uses(e) {
			usedBy = append(usedBy, e.ID)
		}
	}
	return t.remove(id, func(r T) error { return check(r, usedBy) })
}

// Masters は画面に渡す選択肢を組み立てる。
func (m *Memory) Masters() domain.Masters {
	return domain.Masters{
		Customers: m.customers.list(), Assignees: slices.Clone(assignees), Products: m.products.list(),
		Kinds: m.kinds(), Units: m.Units(),
	}
}

// Customer は取引先を返す。
func (m *Memory) Customer(id string) (domain.Customer, bool) { return m.customers.get(id) }

// CreateCustomer は取引先を追加する。
func (m *Memory) CreateCustomer(build func(id string) domain.Customer) (domain.Customer, error) {
	return m.customers.create(build)
}

// UpdateCustomer は取引先を1つのロックの中で更新する。
func (m *Memory) UpdateCustomer(id string, fn func(*domain.Customer) error) (domain.Customer, error) {
	return m.customers.update(id, fn)
}

// DeleteCustomer は、check がエラーを返さなければ取引先を削除する。usedBy は使用中の見積番号。
func (m *Memory) DeleteCustomer(id string, check func(c domain.Customer, usedBy []string) error) error {
	return removeUnlessUsed(m, &m.customers, id, func(e domain.Estimate) bool { return e.CustomerID == id }, check)
}

// Product は商品を返す。
func (m *Memory) Product(id string) (domain.Product, bool) { return m.products.get(id) }

// CreateProduct は商品を追加する。
func (m *Memory) CreateProduct(build func(id string) domain.Product) (domain.Product, error) {
	return m.products.create(build)
}

// UpdateProduct は商品を1つのロックの中で更新する。
func (m *Memory) UpdateProduct(id string, fn func(*domain.Product) error) (domain.Product, error) {
	return m.products.update(id, fn)
}

// DeleteProduct は、check がエラーを返さなければ商品を削除する。usedBy は使用中の見積番号。
func (m *Memory) DeleteProduct(id string, check func(p domain.Product, usedBy []string) error) error {
	return removeUnlessUsed(m, &m.products, id, func(e domain.Estimate) bool { return slices.Contains(e.ProductIDs(), id) }, check)
}
