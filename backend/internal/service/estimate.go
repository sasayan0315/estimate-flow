// Package service は見積のユースケースを実装する。HTTPのことは知らない。
package service

import (
	"errors"
	"slices"
	"strings"
	"time"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

// Repository はサービスが必要とする保管先。DBへ差し替えるときはここを実装する。
type Repository interface {
	List() []domain.Estimate
	Get(id string) (domain.Estimate, error)
	Create(build func() (domain.Estimate, error)) (domain.Estimate, error)
	Update(id string, fn func(*domain.Estimate) error) (domain.Estimate, error)
	Reset() int

	Item(key string) (store.Item, bool)
	Template(kind string) (store.Template, bool)
	Assignee(id string) (domain.Assignee, bool)
	Units() []string
	MasterRepository
}

// Service は見積とマスタの業務操作をまとめる。時刻を外から渡すのは、テストで固定するため。
type Service struct {
	repo Repository
	now  func() time.Time
}

// New は保管先と時計を受け取って Service を作る。
func New(repo Repository, now func() time.Time) *Service { return &Service{repo: repo, now: now} }

// Masters は画面の選択肢（取引先・商品・担当者など）を返す。
func (s *Service) Masters() domain.Masters { return s.repo.Masters() }

// ResetResult はデモ初期化の結果。
type ResetResult struct {
	Restored int       `json:"restored"`
	IDs      []string  `json:"ids"` // 画面が、表示中の見積が残っているかを判断するため
	ResetAt  time.Time `json:"resetAt"`
}

// Reset は全案件とマスタを初期データへ戻す。
func (s *Service) Reset() ResetResult {
	r := ResetResult{Restored: s.repo.Reset(), IDs: []string{}, ResetAt: s.now()}
	for _, e := range s.repo.List() {
		r.IDs = append(r.IDs, e.ID)
	}
	return r
}

// Get は見積1件を返す。
func (s *Service) Get(id string) (domain.Estimate, error) {
	e, err := s.repo.Get(id)
	return e, mapErr(err)
}

// CreateInput は新規見積の入力。
type CreateInput struct {
	Title      string `json:"title"`
	CustomerID string `json:"customerId"`
	AssigneeID string `json:"assigneeId"`
	Kind       string `json:"kind"`
	IssueDate  string `json:"issueDate"`
	ValidUntil string `json:"validUntil"`
}

// Create は明細が空の見積を作る。明細は手入力かAIのPDF読み取りで追加する。
func (s *Service) Create(in CreateInput) (domain.Estimate, error) {
	in.Title = strings.TrimSpace(in.Title)
	e, err := s.repo.Create(func() (domain.Estimate, error) {
		errs := domain.ValidateHeader(in.Title, in.IssueDate, in.ValidUntil)
		cust, who, refErrs := s.resolveRefs(in.CustomerID, in.AssigneeID)
		errs = append(errs, refErrs...)
		t, ok := s.repo.Template(in.Kind)
		if !ok {
			errs = append(errs, domain.FieldError{Field: "kind", Code: "invalid", Message: "案件種別を選択してください"})
		}
		if len(errs) > 0 {
			return domain.Estimate{}, &ValidationError{Fields: errs}
		}
		e := domain.Estimate{
			Title: in.Title, CustomerID: cust.ID, CustomerName: cust.Name, AssigneeID: who.ID, AssigneeName: who.Name,
			Kind: t.ID, Status: domain.StatusDraft, IssueDate: in.IssueDate, ValidUntil: in.ValidUntil,
			Categories: t.Categories, SpecDocument: t.Document, SimilarCases: t.Cases,
			Lines: []domain.Line{}, Version: 1, UpdatedAt: s.now(), Scale: 1,
		}
		e.Recalc()
		return e, nil
	})
	return e, mapErr(err)
}

// LineInput は画面から受け取る明細。金額・粗利・過去単価は受け取らず、サーバーで計算する。
type LineInput struct {
	ID         string        `json:"id"`
	CatalogKey string        `json:"catalogKey"`
	Category   int           `json:"category"`
	Name       string        `json:"name"`
	Spec       string        `json:"spec"`
	Quantity   float64       `json:"quantity"`
	Unit       string        `json:"unit"`
	UnitCost   *int64        `json:"unitCost"`
	UnitPrice  *int64        `json:"unitPrice"`
	Source     domain.Source `json:"source"`
}

// SaveInput は見積の保存内容。Version が古ければ保存しない。
type SaveInput struct {
	Version    int           `json:"version"`
	Title      string        `json:"title"`
	CustomerID string        `json:"customerId"`
	AssigneeID string        `json:"assigneeId"`
	Status     domain.Status `json:"status"`
	IssueDate  string        `json:"issueDate"`
	ValidUntil string        `json:"validUntil"`
	Lines      []LineInput   `json:"lines"`
}

// Save は検証と再計算をしてから保存する。
func (s *Service) Save(id string, in SaveInput) (domain.Estimate, error) {
	in.Title = strings.TrimSpace(in.Title)
	return s.mutate(id, in.Version, domain.EditableStatuses, func(e *domain.Estimate) error {
		errs := domain.ValidateHeader(in.Title, in.IssueDate, in.ValidUntil)
		cust, who, refErrs := s.resolveRefs(in.CustomerID, in.AssigneeID)
		errs = append(errs, refErrs...)
		if !in.Status.Valid() || in.Status.Locked() {
			errs = append(errs, domain.FieldError{Field: "status", Code: "invalid", Message: "承認待ち以降のステータスへは、承認申請から進めてください"})
		}
		lines := s.resolveLines(*e, in.Lines)
		errs = append(errs, domain.ValidateLines(lines, len(e.Categories))...)
		if len(errs) > 0 {
			return &ValidationError{Fields: errs}
		}
		e.Title, e.Status, e.IssueDate, e.ValidUntil = in.Title, in.Status, in.IssueDate, in.ValidUntil
		e.CustomerID, e.CustomerName = cust.ID, cust.Name
		e.AssigneeID, e.AssigneeName = who.ID, who.Name
		e.Lines = lines
		e.Recalc()
		return nil
	})
}

// mutate は保存済みの見積を変える唯一の入口。版と状態を確かめ、fn で変更し、版と更新日時を進める。
//
// 確認から書き込みまでを repo.Update の1回で行うので、確認した直後に別の人が書き換えることはない。
// 版の確認を先にするのは、「この状態ではできない」よりも「ほかの人が先に操作した」のほうが、
// 古い画面を見ている人に次の行動（読み込み直す）を伝えられるため。
// version を送り忘れた呼び出しは 0 になり、必ず競合になる。
func (s *Service) mutate(id string, version int, allowed []domain.Status, fn func(*domain.Estimate) error) (domain.Estimate, error) {
	e, err := s.repo.Update(id, func(e *domain.Estimate) error {
		return revise(&e.Version, &e.UpdatedAt, version, s.now, ErrVersionConflict, func() error {
			if !slices.Contains(allowed, e.Status) {
				return ErrInvalidState
			}
			return fn(e)
		})
	})
	return e, mapErr(err)
}

// revise は、版を確かめてから fn で変更し、版と更新日時を進める。見積とマスタの更新が共通で通る。
// 保管先のロックの中で呼ぶこと。
func revise(version *int, updatedAt *time.Time, want int, now func() time.Time, conflict error, fn func() error) error {
	if *version != want {
		return conflict
	}
	if err := fn(); err != nil {
		return err
	}
	*version++
	*updatedAt = now()
	return nil
}

func (s *Service) resolveRefs(customerID, assigneeID string) (domain.Customer, domain.Assignee, []domain.FieldError) {
	var errs []domain.FieldError
	c, ok := s.repo.Customer(customerID)
	if !ok {
		errs = append(errs, domain.FieldError{Field: "customerId", Code: "required", Message: "取引先を選択してください"})
	}
	a, ok := s.repo.Assignee(assigneeID)
	if !ok {
		errs = append(errs, domain.FieldError{Field: "assigneeId", Code: "required", Message: "担当者を選択してください"})
	}
	return c, a, errs
}

// resolveLines は入力に過去単価を結び付けて再計算する。
//
// 保存済みの行は、保存したときの参照キーと過去単価を引き継ぐ。画面側でキーを外しても過去最高単価の判定を
// 逃れられず、あとから商品マスタを変えても、すでに作った見積の判定は変わらない。
func (s *Service) resolveLines(e domain.Estimate, in []LineInput) []domain.Line {
	stored := make(map[string]domain.Line, len(e.Lines))
	for _, l := range e.Lines {
		stored[l.ID] = l
	}
	out := make([]domain.Line, len(in))
	for i, v := range in {
		l := domain.Line{
			ID: v.ID, Category: v.Category, Name: strings.TrimSpace(v.Name), Spec: strings.TrimSpace(v.Spec),
			Quantity: v.Quantity, Unit: v.Unit, UnitCost: v.UnitCost, UnitPrice: v.UnitPrice, Source: v.Source,
		}
		if old, ok := stored[v.ID]; ok {
			l.CatalogKey, l.PastPrices = old.CatalogKey, slices.Clone(old.PastPrices)
		} else if p, ok := s.repo.Product(v.CatalogKey); ok {
			l.CatalogKey, l.PastPrices = p.ID, p.PastPricesAt(e.Scale)
		} else if it, ok := s.repo.Item(v.CatalogKey); ok {
			// AIがPDF資料から読み取った品目は、商品マスタから消えていても過去の実績と比べる。
			l.CatalogKey, l.PastPrices = it.Key, it.PastPrices(e.Scale)
		}
		l.Recalc()
		out[i] = l
	}
	return out
}

// mapErr は保管先のエラーを、handler が知っている service のエラーへ置き換える。
func mapErr(err error) error {
	if errors.Is(err, store.ErrNotFound) {
		return ErrNotFound
	}
	if errors.Is(err, store.ErrFull) {
		return ErrLimitReached
	}
	return err
}

// normalize は全角英数字・全角空白を半角にし、小文字へそろえる。
func normalize(s string) string {
	return strings.ToLower(strings.Map(func(r rune) rune {
		switch {
		case r >= '！' && r <= '～':
			return r - 0xFEE0
		case r == '　':
			return ' '
		}
		return r
	}, s))
}
