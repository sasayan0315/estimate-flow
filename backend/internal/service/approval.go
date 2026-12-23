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
		if err := checkComment("exceptionReason", "理由", reason); err != nil {
			return err
		}
		e.ExceptionReason = ""
		if e.Approval.RequiresReason {
			e.ExceptionReason = reason
		}
		e.Route.Submit(s.now(), e.ExceptionReason)
		e.Status, e.Rejection = domain.StatusPending, nil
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
		s.reopen(e)
		return nil
	})
	return e, mapErr(err)
}

// ReviewInput は承認・差戻し・顧客提出の入力。
// Version は、承認者が見ている内容と段階が最新であることを確かめるために使う。
type ReviewInput struct {
	Version int    `json:"version"`
	Comment string `json:"comment"`
}

// Approve はいまの段階を承認する。次の承認者がいればそこへ回し、最後なら承認済にする。
// 認証のないデモなので、誰が押してもその段階の承認者として扱う。
func (s *Service) Approve(id string, in ReviewInput) (domain.Estimate, error) {
	return s.transition(id, in, domain.StatusPending, func(e *domain.Estimate, comment string) error {
		if e.Route.Advance(s.now(), comment) {
			e.Status = domain.StatusApproved
		}
		s.touch(e)
		return nil
	})
}

// Reject は申請を差し戻す。何を直せばよいか分からない差戻しを防ぐため、コメントを必須にする。
func (s *Service) Reject(id string, in ReviewInput) (domain.Estimate, error) {
	return s.transition(id, in, domain.StatusPending, func(e *domain.Estimate, comment string) error {
		if comment == "" {
			return invalid("comment", "required", "差戻しの理由をコメントに入力してください")
		}
		by := e.Route.Steps[e.Route.CurrentIndex()]
		s.reopen(e)
		e.Rejection = &domain.Rejection{Role: by.Role, Person: by.Person, At: e.UpdatedAt, Comment: comment}
		return nil
	})
}

// MarkSent は承認済の見積を顧客提出済にする。承認前の見積は提出できない。
func (s *Service) MarkSent(id string, in ReviewInput) (domain.Estimate, error) {
	return s.transition(id, in, domain.StatusApproved, func(e *domain.Estimate, _ string) error {
		at := s.now()
		e.Status, e.SentAt = domain.StatusSent, &at
		s.touch(e)
		return nil
	})
}

// transition は、状態・版・コメントを確かめてから fn で次の状態へ進める。
func (s *Service) transition(id string, in ReviewInput, from domain.Status, fn func(e *domain.Estimate, comment string) error) (domain.Estimate, error) {
	comment := strings.TrimSpace(in.Comment)
	e, err := s.repo.Update(id, func(e *domain.Estimate) error {
		// 版が古いときは、状態の違いより「ほかの人が先に操作した」ことを伝える。
		if e.Version != in.Version {
			return ErrVersionConflict
		}
		if e.Status != from {
			return ErrInvalidState
		}
		if err := checkComment("comment", "コメント", comment); err != nil {
			return err
		}
		return fn(e, comment)
	})
	return e, mapErr(err)
}

// reopen は申請を取り消して編集できる状態に戻す。途中までの承認は無効になり、次の申請で最初から回す。
func (s *Service) reopen(e *domain.Estimate) {
	e.Status, e.ExceptionReason = domain.StatusDraft, ""
	e.Recalc()
	s.touch(e)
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
