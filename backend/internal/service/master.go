package service

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

// MasterRepository は、画面から編集できるマスタの保管先。
// Update と Delete に渡す関数はロックの中で呼ばれるので、その中で見積（List や Update）を触らない。
type MasterRepository interface {
	Masters() domain.Masters

	Customer(id string) (domain.Customer, bool)
	CreateCustomer(build func(id string) domain.Customer) (domain.Customer, error)
	UpdateCustomer(id string, fn func(*domain.Customer) error) (domain.Customer, error)
	DeleteCustomer(id string, check func(c domain.Customer, usedBy []string) error) error

	Product(id string) (domain.Product, bool)
	CreateProduct(build func(id string) domain.Product) (domain.Product, error)
	UpdateProduct(id string, fn func(*domain.Product) error) (domain.Product, error)
	DeleteProduct(id string, check func(p domain.Product, usedBy []string) error) error
}

// MasterList はマスタの一覧。上限が小さいので、ページには分けない。
type MasterList[T any] struct {
	Items []T `json:"items"`
	// Usage は、使っている見積の件数。使われていない番号は含めない。
	Usage map[string]int `json:"usage"`
	Total int            `json:"total"` // 絞り込む前の全件数
	Limit int            `json:"limit"` // 登録できる件数
}

// Customers は取引先の一覧。q は番号・取引先名・よみがなに対する、空白区切りのAND検索。
func (s *Service) Customers(q string) MasterList[domain.Customer] {
	rows := s.repo.Masters().Customers
	return masterList(rows, store.MaxCustomers, s.usage(func(e domain.Estimate) []string { return []string{e.CustomerID} }),
		func(c domain.Customer) time.Time { return c.UpdatedAt },
		func(c domain.Customer) bool { return containsTerms(q, c.ID, c.Name, c.Kana) })
}

// Products は商品の一覧。kind を渡すと、その案件種別だけに絞る。
func (s *Service) Products(q, kind string) (MasterList[domain.Product], error) {
	if _, ok := s.repo.Template(kind); kind != "" && !ok {
		return MasterList[domain.Product]{}, invalid("kind", "invalid", "案件種別の指定が正しくありません")
	}
	rows := s.repo.Masters().Products
	return masterList(rows, store.MaxProducts, s.usage(domain.Estimate.ProductIDs),
		func(p domain.Product) time.Time { return p.UpdatedAt },
		func(p domain.Product) bool {
			return (kind == "" || p.Kind == kind) && containsTerms(q, p.ID, p.Name, p.Spec)
		}), nil
}

// masterList は条件に合うものだけを、更新が新しい順に返す。登録や編集をした直後に、探さなくても先頭で確かめられる。
func masterList[T any](rows []T, limit int, usage map[string]int, updated func(T) time.Time, match func(T) bool) MasterList[T] {
	res := MasterList[T]{Items: []T{}, Usage: usage, Total: len(rows), Limit: limit}
	for _, r := range rows {
		if match(r) {
			res.Items = append(res.Items, r)
		}
	}
	slices.SortStableFunc(res.Items, func(a, b T) int { return updated(b).Compare(updated(a)) })
	return res
}

// usage は、refs が返す番号ごとに、参照している見積の件数を数える。
func (s *Service) usage(refs func(domain.Estimate) []string) map[string]int {
	out := map[string]int{}
	for _, e := range s.repo.List() {
		for _, id := range refs(e) {
			out[id]++
		}
	}
	return out
}

func containsTerms(q string, texts ...string) bool {
	text := normalize(strings.Join(texts, " "))
	return !slices.ContainsFunc(strings.Fields(normalize(q)), func(t string) bool { return !strings.Contains(text, t) })
}

const (
	customerLabel = "取引先"
	productLabel  = "商品"
)

// Customer は取引先1件を返す。
func (s *Service) Customer(id string) (domain.Customer, error) {
	if c, ok := s.repo.Customer(id); ok {
		return c, nil
	}
	return domain.Customer{}, masterErr(store.ErrNotFound, customerLabel, 0)
}

// CustomerInput は取引先の入力。
type CustomerInput struct {
	Name string `json:"name"`
	Kana string `json:"kana"`
}

// CustomerUpdate は取引先の変更内容。Version が古ければ保存しない。
type CustomerUpdate struct {
	Version int `json:"version"`
	CustomerInput
}

func (in *CustomerInput) clean() []domain.FieldError {
	in.Name, in.Kana = strings.TrimSpace(in.Name), strings.TrimSpace(in.Kana)
	return domain.ValidateCustomer(in.Name, in.Kana)
}

// CreateCustomer は取引先を登録する。
func (s *Service) CreateCustomer(in CustomerInput) (domain.Customer, error) {
	if errs := in.clean(); len(errs) > 0 {
		return domain.Customer{}, &ValidationError{Fields: errs}
	}
	c, err := s.repo.CreateCustomer(func(id string) domain.Customer {
		return domain.Customer{ID: id, Name: in.Name, Kana: in.Kana, Version: 1, UpdatedAt: s.now()}
	})
	return c, masterErr(err, customerLabel, store.MaxCustomers)
}

// UpdateCustomer は取引先を変更する。編集中の見積には次の保存か申請で反映され、申請済みの見積の宛名は変わらない。
func (s *Service) UpdateCustomer(id string, in CustomerUpdate) (domain.Customer, error) {
	c, err := s.repo.UpdateCustomer(id, func(c *domain.Customer) error {
		return revise(&c.Version, &c.UpdatedAt, in.Version, s.now, ErrVersionConflict, func() error {
			if errs := in.clean(); len(errs) > 0 {
				return &ValidationError{Fields: errs}
			}
			c.Name, c.Kana = in.Name, in.Kana
			return nil
		})
	})
	return c, masterErr(err, customerLabel, store.MaxCustomers)
}

// DeleteCustomer は取引先を削除する。見積で使われていれば InUseError を返す。
func (s *Service) DeleteCustomer(id string, version int) error {
	err := s.repo.DeleteCustomer(id, func(c domain.Customer, usedBy []string) error {
		return deletable(c.Version, version, customerLabel, usedBy)
	})
	return masterErr(err, customerLabel, store.MaxCustomers)
}

// Product は商品1件を返す。
func (s *Service) Product(id string) (domain.Product, error) {
	if p, ok := s.repo.Product(id); ok {
		return p, nil
	}
	return domain.Product{}, masterErr(store.ErrNotFound, productLabel, 0)
}

// ProductUpdate は商品の変更内容。Version が古ければ保存しない。
type ProductUpdate struct {
	Version int `json:"version"`
	domain.ProductInput
}

// cleanProduct は前後の空白を除いて検証する。
func (s *Service) cleanProduct(in *domain.ProductInput) error {
	in.Name, in.Spec = strings.TrimSpace(in.Name), strings.TrimSpace(in.Spec)
	t, ok := s.repo.Template(in.Kind)
	if errs := domain.ValidateProduct(*in, t.EstimateKind, ok, s.repo.Units()); len(errs) > 0 {
		return &ValidationError{Fields: errs}
	}
	return nil
}

func applyProduct(p *domain.Product, in domain.ProductInput) {
	p.Kind, p.Category, p.Name, p.Spec, p.Unit = in.Kind, in.Category, in.Name, in.Spec, in.Unit
	p.UnitCost, p.UnitPrice = *in.UnitCost, *in.UnitPrice
}

// CreateProduct は商品を登録する。過去の実績がないので、過去最高単価との比較は行われない。
func (s *Service) CreateProduct(in domain.ProductInput) (domain.Product, error) {
	if err := s.cleanProduct(&in); err != nil {
		return domain.Product{}, err
	}
	p, err := s.repo.CreateProduct(func(id string) domain.Product {
		p := domain.Product{ID: id, Past: []int64{}, Version: 1, UpdatedAt: s.now()}
		applyProduct(&p, in)
		return p
	})
	return p, masterErr(err, productLabel, store.MaxProducts)
}

// UpdateProduct は商品を変更する。明細は追加したときの値を持つので、既存の見積の金額は変わらない。
func (s *Service) UpdateProduct(id string, in ProductUpdate) (domain.Product, error) {
	p, err := s.repo.UpdateProduct(id, func(p *domain.Product) error {
		return revise(&p.Version, &p.UpdatedAt, in.Version, s.now, ErrVersionConflict, func() error {
			if err := s.cleanProduct(&in.ProductInput); err != nil {
				return err
			}
			applyProduct(p, in.ProductInput)
			return nil
		})
	})
	return p, masterErr(err, productLabel, store.MaxProducts)
}

// DeleteProduct は商品を削除する。見積の明細で使われていれば InUseError を返す。
func (s *Service) DeleteProduct(id string, version int) error {
	err := s.repo.DeleteProduct(id, func(p domain.Product, usedBy []string) error {
		return deletable(p.Version, version, productLabel, usedBy)
	})
	return masterErr(err, productLabel, store.MaxProducts)
}

// deletable は、版 → 使用状況の順に確かめる。
func deletable(current, version int, label string, usedBy []string) error {
	if current != version {
		return ErrVersionConflict
	}
	if len(usedBy) > 0 {
		return &InUseError{Label: label, UsedBy: usedBy}
	}
	return nil
}

// masterErr は保管先のエラーを、対象の名前を入れた service のエラーへ置き換える。
func masterErr(err error, label string, limit int) error {
	switch {
	case errors.Is(err, store.ErrNotFound):
		return &notice{ErrNotFound, "この" + label + "は見つかりません。ほかの操作で削除された可能性があります"}
	case errors.Is(err, ErrVersionConflict):
		return &notice{ErrVersionConflict, "ほかの操作でこの" + label + "が更新されています。読み込み直してください"}
	case errors.Is(err, store.ErrFull):
		return &notice{ErrLimitReached, fmt.Sprintf("%sは%d件までです。使っていない%sを削除すると、また登録できます", label, limit, label)}
	}
	return err
}
