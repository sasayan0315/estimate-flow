// Package service は見積のユースケースを実装する。HTTPのことは知らない。
package service

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

// Repository はサービスが必要とする保管先。DBへ差し替えるときはここを実装する。
type Repository interface {
	List() []domain.Estimate
	Get(id string) (domain.Estimate, error)
	Create(domain.Estimate) (domain.Estimate, error)
	Update(id string, fn func(*domain.Estimate) error) (domain.Estimate, error)
	Reset() int

	Masters() domain.Masters
	Item(key string) (store.Item, bool)
	Template(kind string) (store.Template, bool)
	Customer(id string) (domain.Customer, bool)
	Assignee(id string) (domain.Assignee, bool)
}

// Service は見積の業務操作をまとめる。時刻を外から渡すのは、テストで固定するため。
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

// Reset は全案件を初期データへ戻す。
func (s *Service) Reset() ResetResult {
	r := ResetResult{Restored: s.repo.Reset(), IDs: []string{}, ResetAt: s.now()}
	for _, e := range s.repo.List() {
		r.IDs = append(r.IDs, e.ID)
	}
	return r
}

// Summary は一覧1行分。明細は含めない。
type Summary struct {
	ID           string        `json:"id"`
	Title        string        `json:"title"`
	CustomerName string        `json:"customerName"`
	AssigneeName string        `json:"assigneeName"`
	Kind         string        `json:"kind"`
	Status       domain.Status `json:"status"`
	Subtotal     int64         `json:"subtotal"`
	Margin       *float64      `json:"margin"`
	LineCount    int           `json:"lineCount"`
	AILineCount  int           `json:"aiLineCount"`
	CheckCount   int           `json:"checkCount"`
	IssueDate    string        `json:"issueDate"`
	UpdatedAt    time.Time     `json:"updatedAt"`
}

// ListResult は一覧の結果。Counts はステータス絞り込み前の件数。
type ListResult struct {
	Items       []Summary      `json:"items"`
	Counts      map[string]int `json:"counts"`
	SubtotalSum int64          `json:"subtotalSum"`
}

// List は空白区切りのAND検索とステータスで絞り込む。
func (s *Service) List(q string, status domain.Status) (ListResult, error) {
	if status != "" && !status.Valid() {
		return ListResult{}, invalid("status", "invalid", "ステータスの指定が正しくありません")
	}
	terms := strings.Fields(normalize(q))
	res := ListResult{Items: []Summary{}, Counts: map[string]int{"all": 0}}
	for _, st := range domain.Statuses {
		res.Counts[string(st)] = 0
	}
	for _, e := range s.repo.List() {
		text := normalize(strings.Join([]string{e.ID, e.Title, e.CustomerName, e.AssigneeName, strings.ReplaceAll(e.AssigneeName, " ", "")}, " "))
		if slices.ContainsFunc(terms, func(t string) bool { return !strings.Contains(text, t) }) {
			continue
		}
		res.Counts["all"]++
		res.Counts[string(e.Status)]++
		if status != "" && e.Status != status {
			continue
		}
		sum := Summary{
			ID: e.ID, Title: e.Title, CustomerName: e.CustomerName, AssigneeName: e.AssigneeName, Kind: e.Kind,
			Status: e.Status, Subtotal: e.Totals.Subtotal, Margin: e.Totals.Margin, LineCount: len(e.Lines),
			IssueDate: e.IssueDate, UpdatedAt: e.UpdatedAt,
		}
		for _, l := range e.Lines {
			switch l.Source.Kind {
			case domain.SourceAI, domain.SourcePast:
				sum.AILineCount++
			case domain.SourceCheck:
				sum.CheckCount++
			}
		}
		res.Items = append(res.Items, sum)
		res.SubtotalSum += e.Totals.Subtotal
	}
	return res, nil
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
	e, err := s.repo.Create(e)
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
// 版の確認から書き込みまでを Update の1ロックで行い、同時に保存されても片方を黙って失わない。
func (s *Service) Save(id string, in SaveInput) (domain.Estimate, error) {
	in.Title = strings.TrimSpace(in.Title)
	e, err := s.repo.Update(id, func(e *domain.Estimate) error {
		if err := editable(e, in.Version); err != nil {
			return err
		}
		errs := domain.ValidateHeader(in.Title, in.IssueDate, in.ValidUntil)
		cust, who, refErrs := s.resolveRefs(in.CustomerID, in.AssigneeID)
		errs = append(errs, refErrs...)
		if !in.Status.Valid() || in.Status.Locked() {
			errs = append(errs, domain.FieldError{Field: "status", Code: "invalid", Message: "承認待ち・提出済へは、承認申請から進めてください"})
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
		s.touch(e)
		return nil
	})
	return e, mapErr(err)
}

// SubmitInput は承認申請の入力。
type SubmitInput struct {
	Version         int    `json:"version"`
	ExceptionReason string `json:"exceptionReason"`
}

// Submit は保存済みの内容で承認を申請する。
// 業務ルールに触れるのに理由がなければ ExceptionReasonRequiredError を返す。
// 判定は画面から届いた値ではなく、保存済みの明細を計算し直した結果で行う。
func (s *Service) Submit(id string, in SubmitInput) (domain.Estimate, error) {
	reason := strings.TrimSpace(in.ExceptionReason)
	e, err := s.repo.Update(id, func(e *domain.Estimate) error {
		if err := editable(e, in.Version); err != nil {
			return err
		}
		if len(e.Lines) == 0 {
			return invalid("lines", "required", "明細を1行以上入力してください")
		}
		e.Recalc()
		if errs := domain.ValidateLines(e.Lines, len(e.Categories)); len(errs) > 0 {
			return &ValidationError{Fields: errs}
		}
		if e.Approval.RequiresReason && reason == "" {
			return &ExceptionReasonRequiredError{Violations: e.Approval.Violations}
		}
		if utf8.RuneCountInString(reason) > domain.MaxReason {
			return invalid("exceptionReason", "too_long", fmt.Sprintf("理由は%d文字以内で入力してください", domain.MaxReason))
		}
		e.ExceptionReason = ""
		if e.Approval.RequiresReason {
			e.ExceptionReason = reason
		}
		e.Status = domain.StatusPending
		s.touch(e)
		return nil
	})
	return e, mapErr(err)
}

// Withdraw は承認待ちの申請を取り下げ、編集できる状態に戻す。
func (s *Service) Withdraw(id string) (domain.Estimate, error) {
	e, err := s.repo.Update(id, func(e *domain.Estimate) error {
		if e.Status != domain.StatusPending {
			return ErrInvalidState
		}
		e.Status = domain.StatusDraft
		e.ExceptionReason = ""
		s.touch(e)
		return nil
	})
	return e, mapErr(err)
}

// touch は版と更新日時を進める。金額は変えないので、明細を変えた側が先に Recalc する。
func (s *Service) touch(e *domain.Estimate) {
	e.Version++
	e.UpdatedAt = s.now()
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
// 保存済みの行は保存時の参照キーを優先し、画面側で外しても過去最高単価の判定を逃れられないようにする。
func (s *Service) resolveLines(e domain.Estimate, in []LineInput) []domain.Line {
	stored := make(map[string]string, len(e.Lines))
	for _, l := range e.Lines {
		stored[l.ID] = l.CatalogKey
	}
	out := make([]domain.Line, len(in))
	for i, v := range in {
		key := v.CatalogKey
		if k, ok := stored[v.ID]; ok {
			key = k
		}
		l := domain.Line{
			ID: v.ID, Category: v.Category, Name: strings.TrimSpace(v.Name), Spec: strings.TrimSpace(v.Spec),
			Quantity: v.Quantity, Unit: v.Unit, UnitCost: v.UnitCost, UnitPrice: v.UnitPrice, Source: v.Source,
		}
		if it, ok := s.repo.Item(key); ok {
			l.CatalogKey, l.PastPrices = key, it.PastPrices(e.Scale)
		}
		l.Recalc()
		out[i] = l
	}
	return out
}

func editable(e *domain.Estimate, version int) error {
	if e.Status.Locked() {
		return ErrInvalidState
	}
	if e.Version != version {
		return ErrVersionConflict
	}
	return nil
}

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
