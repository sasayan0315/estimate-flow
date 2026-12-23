package service

import (
	"fmt"
	"strings"
	"unicode/utf8"

	"estimateflow/internal/domain"
)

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
	return s.mutate(id, in.Version, domain.EditableStatuses, func(e *domain.Estimate) error {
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
		if err := checkComment("exceptionReason", "理由", reason); err != nil {
			return err
		}
		e.ExceptionReason = ""
		if e.Approval.RequiresReason {
			e.ExceptionReason = reason
		}
		// 取引先名は申請した時点のもので固定する。以後マスタを変えても、承認・提出した見積の宛名は変わらない。
		if c, ok := s.repo.Customer(e.CustomerID); ok {
			e.CustomerName = c.Name
		}
		e.Route.Submit(s.now(), e.ExceptionReason)
		e.Status, e.Rejection = domain.StatusPending, nil
		return nil
	})
}

// ReviewInput は申請後の操作（承認・差戻し・取り下げ・顧客提出）の入力。
// Version は、操作する人が見ている内容と段階が最新であることを確かめるために使う。
type ReviewInput struct {
	Version int    `json:"version"`
	Comment string `json:"comment"` // 承認と差戻しで使う
}

// Approve はいまの段階を承認する。次の承認者がいればそこへ回し、最後なら承認済にする。
// 認証のないデモなので、誰が押してもその段階の承認者として扱う。
func (s *Service) Approve(id string, in ReviewInput) (domain.Estimate, error) {
	comment := strings.TrimSpace(in.Comment)
	return s.mutate(id, in.Version, []domain.Status{domain.StatusPending}, func(e *domain.Estimate) error {
		if err := checkComment("comment", "コメント", comment); err != nil {
			return err
		}
		if e.Route.Advance(s.now(), comment) {
			e.Status = domain.StatusApproved
		}
		return nil
	})
}

// Reject は申請を差し戻す。何を直せばよいか分からない差戻しを防ぐため、コメントを必須にする。
func (s *Service) Reject(id string, in ReviewInput) (domain.Estimate, error) {
	comment := strings.TrimSpace(in.Comment)
	return s.mutate(id, in.Version, []domain.Status{domain.StatusPending}, func(e *domain.Estimate) error {
		if comment == "" {
			return invalid("comment", "required", "差戻しの理由をコメントに入力してください")
		}
		if err := checkComment("comment", "コメント", comment); err != nil {
			return err
		}
		by := e.Route.Steps[e.Route.CurrentIndex()]
		reopen(e)
		e.Rejection = &domain.Rejection{Role: by.Role, Person: by.Person, At: s.now(), Comment: comment}
		return nil
	})
}

// Withdraw は承認待ちの申請を取り下げ、編集できる状態に戻す。
// 途中までの承認が消えるため、承認が進んだことを知らない古い画面からの取り下げは、版の確認で止まる。
func (s *Service) Withdraw(id string, in ReviewInput) (domain.Estimate, error) {
	return s.mutate(id, in.Version, []domain.Status{domain.StatusPending}, func(e *domain.Estimate) error {
		reopen(e)
		return nil
	})
}

// MarkSent は承認済の見積を顧客提出済にする。承認前の見積は提出できない。
func (s *Service) MarkSent(id string, in ReviewInput) (domain.Estimate, error) {
	return s.mutate(id, in.Version, []domain.Status{domain.StatusApproved}, func(e *domain.Estimate) error {
		at := s.now()
		e.Status, e.SentAt = domain.StatusSent, &at
		return nil
	})
}

// reopen は申請を取り消して編集できる状態に戻す。途中までの承認は無効になり、次の申請で最初から回す。
func reopen(e *domain.Estimate) {
	e.Status, e.ExceptionReason = domain.StatusDraft, ""
	e.Recalc()
}

// PreviewInput はルートを確かめたい明細。未保存の内容でよい。
type PreviewInput struct {
	Lines []LineInput `json:"lines"`
}

// PreviewResult は、その明細で申請した場合の承認条件とルート。
type PreviewResult struct {
	Approval domain.Approval `json:"approval"`
	Route    domain.Route    `json:"route"`
}

// PreviewRoute は、保存も申請もせずに承認ルートを計算する。
// ルートの決め方を画面に持たせず、申請前の表示と実際の申請を必ず一致させる。
func (s *Service) PreviewRoute(id string, in PreviewInput) (PreviewResult, error) {
	e, err := s.Get(id)
	if err != nil {
		return PreviewResult{}, err
	}
	if e.Status.Locked() {
		return PreviewResult{}, ErrInvalidState
	}
	e.Lines = s.resolveLines(e, in.Lines)
	if errs := domain.ValidateLines(e.Lines, len(e.Categories)); len(errs) > 0 {
		return PreviewResult{}, &ValidationError{Fields: errs}
	}
	e.Recalc()
	return PreviewResult{Approval: e.Approval, Route: e.Route}, nil
}

func checkComment(field, label, text string) error {
	if utf8.RuneCountInString(text) > domain.MaxReason {
		return invalid(field, "too_long", fmt.Sprintf("%sは%d文字以内で入力してください", label, domain.MaxReason))
	}
	return nil
}
