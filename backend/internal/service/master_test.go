package service

import (
	"errors"
	"slices"
	"strings"
	"sync"
	"testing"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

func newProduct(name string) domain.ProductInput {
	return domain.ProductInput{Kind: "office", Name: name, Unit: "台", UnitCost: ptr(int64(700)), UnitPrice: ptr(int64(1000))}
}

func TestCustomerLifecycle(t *testing.T) {
	s := newService(t)
	c, err := s.CreateCustomer(CustomerInput{Name: " 株式会社ミホン ", Kana: "みほん"})
	if err != nil || c.ID != "C009" || c.Name != "株式会社ミホン" || c.Version != 1 {
		t.Fatalf("登録 = %+v %v", c, err)
	}
	if !slices.ContainsFunc(s.Masters().Customers, func(v domain.Customer) bool { return v.ID == c.ID }) {
		t.Error("登録した取引先が選択肢に出ない")
	}
	c, err = s.UpdateCustomer(c.ID, CustomerUpdate{Version: 1, CustomerInput: CustomerInput{Name: "ミホン商会"}})
	if err != nil || c.Name != "ミホン商会" || c.Kana != "" || c.Version != 2 {
		t.Errorf("変更 = %+v %v", c, err)
	}
	if err := s.DeleteCustomer(c.ID, 2); err != nil {
		t.Errorf("削除 = %v", err)
	}
	if _, err := s.Customer(c.ID); !errors.Is(err, ErrNotFound) || !strings.Contains(err.Error(), "取引先") {
		t.Errorf("削除後の取得 = %v", err)
	}
	// 削除した番号は使い回さない。古い画面からの操作が、別の取引先に当たるのを防ぐ。
	if c, _ = s.CreateCustomer(CustomerInput{Name: "次の会社"}); c.ID != "C010" {
		t.Errorf("次の番号 = %s", c.ID)
	}
}

func TestMasterListFiltersAndCountsUsage(t *testing.T) {
	s := newService(t)
	res := s.Customers("ＡＯＢＡ")
	if len(res.Items) != 0 || res.Total != 8 || res.Limit != store.MaxCustomers {
		t.Errorf("該当なし = %+v", res)
	}
	if res = s.Customers("あおば c002"); len(res.Items) != 1 || res.Items[0].ID != "C002" {
		t.Errorf("よみがなと番号 = %+v", res.Items)
	}
	used := 0
	for _, n := range res.Usage {
		used += n
	}
	if used != 28 {
		t.Errorf("使用件数の合計 = %d, want 28", used)
	}
	p, err := s.Products("ロゴ", "office")
	if err != nil || len(p.Items) != 1 || p.Items[0].ID != "office-07" || p.Usage["office-07"] == 0 {
		t.Errorf("商品の絞り込み = %+v %v", p.Items, err)
	}
	if _, err := s.Products("", "x"); !slices.Equal(fieldCodes(t, err), []string{":kind:invalid"}) {
		t.Errorf("不正な種別 = %v", err)
	}
}

// どの更新も、版が古ければ内容や使用状況にかかわらず競合を返し、何も変えない。
func TestEveryMasterMutationChecksVersionFirst(t *testing.T) {
	const stale = 99
	for name, op := range map[string]func(*Service) error{
		"取引先の変更": func(s *Service) error { _, err := s.UpdateCustomer("C001", CustomerUpdate{Version: stale}); return err },
		"取引先の削除": func(s *Service) error { return s.DeleteCustomer("C001", stale) },
		"商品の変更": func(s *Service) error {
			_, err := s.UpdateProduct("office-01", ProductUpdate{Version: stale})
			return err
		},
		"商品の削除": func(s *Service) error { return s.DeleteProduct("office-01", stale) },
	} {
		s := newService(t)
		if err := op(s); !errors.Is(err, ErrVersionConflict) {
			t.Errorf("%s = %v, want ErrVersionConflict", name, err)
		}
		c, err1 := s.Customer("C001")
		p, err2 := s.Product("office-01")
		if err1 != nil || err2 != nil || c.Version != 1 || p.Version != 1 {
			t.Errorf("%s で値が変わった", name)
		}
	}
}

func TestDeleteRejectsMastersInUse(t *testing.T) {
	s := newService(t)
	var iu *InUseError
	if err := s.DeleteCustomer("C001", 1); !errors.As(err, &iu) || !strings.Contains(err.Error(), "この取引先は見積3件（EST-2026-0418など）") {
		t.Errorf("使用中の取引先 = %v", err)
	}
	if err := s.DeleteProduct("office-01", 1); !errors.As(err, &iu) || iu.Label != "商品" {
		t.Errorf("使用中の商品 = %v", err)
	}
	// 初期の明細に入っていない商品は消せる。AIはPDF資料から読み取るので、提案と過去単価の比較は変わらない。
	if err := s.DeleteProduct("office-11", 1); err != nil {
		t.Fatalf("未使用の商品 = %v", err)
	}
	r, err := s.Suggest(mainID, AIInput{Action: ActionExtractPDF})
	if err != nil || len(r.Changes) != 2 {
		t.Fatalf("削除後の読み取り = %+v %v", r.Changes, err)
	}
	in := saveInput(get(t, s, mainID))
	in.Lines = inputs(r.Lines)
	e, err := s.Save(mainID, in)
	if err != nil {
		t.Fatal(err)
	}
	if i := slices.IndexFunc(e.Lines, func(l domain.Line) bool { return l.CatalogKey == "office-11" }); i < 0 || len(e.Lines[i].PastPrices) != 3 {
		t.Error("削除した商品の過去単価を失っている")
	}
}

func TestMasterLimits(t *testing.T) {
	s := newService(t)
	var err error
	for err == nil {
		_, err = s.CreateCustomer(CustomerInput{Name: "追加"})
	}
	if !errors.Is(err, ErrLimitReached) || !strings.Contains(err.Error(), "取引先は50件まで") || s.Customers("").Total != store.MaxCustomers {
		t.Errorf("取引先の上限 = %v（%d件）", err, s.Customers("").Total)
	}
	err = nil
	for err == nil {
		_, err = s.CreateProduct(newProduct("追加"))
	}
	if !errors.Is(err, ErrLimitReached) || !strings.Contains(err.Error(), "商品は100件まで") || len(s.Masters().Products) != store.MaxProducts {
		t.Errorf("商品の上限 = %v", err)
	}
	s.Reset()
	if m := s.Masters(); len(m.Customers) != 8 || len(m.Products) != 49 {
		t.Errorf("初期化後 = %d件・%d件", len(m.Customers), len(m.Products))
	}
	if c, err := s.CreateCustomer(CustomerInput{Name: "追加"}); err != nil || c.ID != "C009" {
		t.Errorf("初期化後の登録 = %+v %v", c, err)
	}
}

func TestResetRestoresEditedMasters(t *testing.T) {
	s := newService(t)
	if _, err := s.UpdateCustomer("C001", CustomerUpdate{Version: 1, CustomerInput: CustomerInput{Name: "変更後"}}); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct("office-11", 1); err != nil {
		t.Fatal(err)
	}
	s.Reset()
	if c, err := s.Customer("C001"); err != nil || c.Name != "サンプルワークス株式会社" || c.Version != 1 {
		t.Errorf("取引先 = %+v %v", c, err)
	}
	if _, err := s.Product("office-11"); err != nil {
		t.Errorf("商品 = %v", err)
	}
}

// 商品を編集しても、保存済みの明細の金額・参照・過去最高単価の判定は変わらない。
func TestProductEditKeepsEstimateLines(t *testing.T) {
	s := newService(t)
	before := get(t, s, mainID)
	i := slices.IndexFunc(before.Lines, func(l domain.Line) bool { return l.CatalogKey == "office-08" }) // 一式もの
	if _, err := s.UpdateProduct("office-08", ProductUpdate{Version: 1, ProductInput: newProduct("別の商品")}); err != nil {
		t.Fatal(err)
	}
	after, err := s.Save(mainID, saveInput(before))
	if err != nil {
		t.Fatal(err)
	}
	if a, b := after.Lines[i], before.Lines[i]; a.Name != b.Name || *a.UnitPrice != *b.UnitPrice || a.CatalogKey != b.CatalogKey || !slices.Equal(a.PastPrices, b.PastPrices) {
		t.Errorf("明細 = %+v, want %+v", a, b)
	}
}

// 登録した商品は明細で使え、使った時点から削除できなくなる。
func TestNewProductIsUsableInEstimate(t *testing.T) {
	s := newService(t)
	p, err := s.CreateProduct(newProduct("集音パネル"))
	if err != nil {
		t.Fatal(err)
	}
	in := saveInput(get(t, s, mainID))
	in.Lines = append(in.Lines, LineInput{ID: "n1", CatalogKey: p.ID, Name: p.Name, Quantity: 1, Unit: p.Unit, UnitCost: &p.UnitCost, UnitPrice: &p.UnitPrice, Source: domain.Source{Kind: domain.SourceManual}})
	e, err := s.Save(mainID, in)
	if err != nil || e.Lines[len(e.Lines)-1].CatalogKey != p.ID {
		t.Fatalf("保存 = %v", err)
	}
	var iu *InUseError
	if err := s.DeleteProduct(p.ID, 1); !errors.As(err, &iu) || !slices.Equal(iu.UsedBy, []string{mainID}) {
		t.Errorf("使い始めた商品の削除 = %v", err)
	}
}

// 取引先名の変更は、編集中の見積には申請で反映し、申請済みの見積には及ばない。
func TestCustomerNameIsFixedOnSubmit(t *testing.T) {
	s := newService(t)
	rename := func(version int, name string) {
		t.Helper()
		if _, err := s.UpdateCustomer("C001", CustomerUpdate{Version: version, CustomerInput: CustomerInput{Name: name}}); err != nil {
			t.Fatal(err)
		}
	}
	rename(1, "新社名")
	e, err := s.Submit(mainID, SubmitInput{Version: 1, ExceptionReason: "x"})
	if err != nil || e.CustomerName != "新社名" {
		t.Fatalf("申請 = %q %v", e.CustomerName, err)
	}
	rename(2, "さらに新しい社名")
	if e, err = s.Approve(mainID, ReviewInput{Version: e.Version}); err != nil || e.CustomerName != "新社名" {
		t.Errorf("承認後 = %q %v", e.CustomerName, err)
	}
}

// 削除と見積の作成・保存が同時に起きても、存在しない取引先を参照する見積はできない。
func TestDeleteNeverLeavesDanglingReference(t *testing.T) {
	for range 30 {
		s := newService(t)
		c, err := s.CreateCustomer(CustomerInput{Name: "競合"})
		if err != nil {
			t.Fatal(err)
		}
		save := saveInput(get(t, s, mainID))
		save.CustomerID = c.ID
		var wg sync.WaitGroup
		wg.Go(func() { _ = s.DeleteCustomer(c.ID, 1) })
		wg.Go(func() {
			_, _ = s.Create(CreateInput{Title: "新規", CustomerID: c.ID, AssigneeID: "U01", Kind: "office", IssueDate: "2026-04-01", ValidUntil: "2026-04-30"})
		})
		wg.Go(func() { _, _ = s.Save(mainID, save) })
		wg.Go(func() { _ = s.Customers("") })
		wg.Wait()
		_, err = s.Customer(c.ID)
		if used := s.Customers("").Usage[c.ID]; err != nil && used > 0 {
			t.Fatalf("削除した取引先を見積%d件が参照している", used)
		}
	}
}
