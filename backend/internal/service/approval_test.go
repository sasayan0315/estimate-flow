package service

import (
	"errors"
	"slices"
	"testing"

	"estimateflow/internal/domain"
)

func states(r domain.Route) []domain.StepState {
	out := make([]domain.StepState, len(r.Steps))
	for i, s := range r.Steps {
		out[i] = s.State
	}
	return out
}

const (
	normalID    = "EST-2026-0408" // 承認待ち・通常ルート・一次承認で停止
	exceptionID = "EST-2026-0403" // 承認待ち・例外ルート・一次承認で停止
	done        = domain.StepDone
	current     = domain.StepCurrent
	waiting     = domain.StepWaiting
)

func TestApproveNormalRouteThenSend(t *testing.T) {
	s := newService(t)
	e, err := s.Approve(normalID, ReviewInput{Version: 1, Comment: "問題ありません"})
	if err != nil {
		t.Fatal(err)
	}
	if e.Status != domain.StatusApproved || !slices.Equal(states(e.Route), []domain.StepState{done, done}) {
		t.Errorf("一次承認の後 = %s %v", e.Status, states(e.Route))
	}
	if last := e.Route.Steps[1]; last.Comment != "問題ありません" || last.At == nil {
		t.Errorf("承認の記録 = %+v", last)
	}
	if e, err = s.MarkSent(normalID, ReviewInput{Version: e.Version}); err != nil || e.Status != domain.StatusSent || e.SentAt == nil {
		t.Errorf("顧客提出 = %s %v %v", e.Status, e.SentAt, err)
	}
	if _, err = s.MarkSent(normalID, ReviewInput{Version: e.Version}); !errors.Is(err, ErrInvalidState) {
		t.Errorf("二重の提出 = %v", err)
	}
}

func TestApproveExceptionRouteNeedsDirector(t *testing.T) {
	s := newService(t)
	e, err := s.Approve(exceptionID, ReviewInput{Version: 1})
	if err != nil || e.Status != domain.StatusPending || !slices.Equal(states(e.Route), []domain.StepState{done, done, current}) {
		t.Fatalf("一次承認の後 = %s %v %v", e.Status, states(e.Route), err)
	}
	// 同じ画面で2回押しても、次の承認者の分まで進まない。
	if _, err := s.Approve(exceptionID, ReviewInput{Version: 1}); !errors.Is(err, ErrVersionConflict) {
		t.Errorf("古い版での承認 = %v", err)
	}
	if e, err = s.Approve(exceptionID, ReviewInput{Version: e.Version}); err != nil || e.Status != domain.StatusApproved {
		t.Errorf("例外承認の後 = %s %v", e.Status, err)
	}
}

func TestRejectReturnsToDraft(t *testing.T) {
	s := newService(t)
	if _, err := s.Reject(exceptionID, ReviewInput{Version: 1, Comment: " 　"}); !slices.Equal(fieldCodes(t, err), []string{":comment:required"}) {
		t.Errorf("空のコメント = %v", err)
	}
	e, err := s.Reject(exceptionID, ReviewInput{Version: 1, Comment: "原価を見直してください"})
	if err != nil {
		t.Fatal(err)
	}
	if e.Status != domain.StatusDraft || e.ExceptionReason != "" || !slices.Equal(states(e.Route), []domain.StepState{waiting, waiting, waiting}) {
		t.Errorf("差戻しの後 = %s %q %v", e.Status, e.ExceptionReason, states(e.Route))
	}
	if r := e.Rejection; r == nil || r.Person != "佐藤 健一" || r.Comment != "原価を見直してください" {
		t.Errorf("差戻しの記録 = %+v", r)
	}
	// 保存しても差戻しの内容は残り、申請し直すと消える。
	if e, err = s.Save(exceptionID, saveInput(e)); err != nil || e.Rejection == nil {
		t.Fatalf("保存の後 = %v %v", e.Rejection, err)
	}
	if e, err = s.Submit(exceptionID, SubmitInput{Version: e.Version, ExceptionReason: "見直し済み"}); err != nil || e.Rejection != nil {
		t.Errorf("再申請の後 = %v %v", e.Rejection, err)
	}
}

func TestWithdrawDiscardsPartialApproval(t *testing.T) {
	s := newService(t)
	e, err := s.Withdraw("EST-2026-0414", ReviewInput{Version: 1}) // 一次承認まで済み
	if err != nil || e.Status != domain.StatusDraft || e.ExceptionReason != "" || e.Route.CurrentIndex() != -1 || e.Route.Steps[1].At != nil {
		t.Errorf("取り下げ = %s %q %+v %v", e.Status, e.ExceptionReason, e.Route, err)
	}
	if _, err := s.Withdraw(mainID, ReviewInput{Version: 1}); !errors.Is(err, ErrInvalidState) {
		t.Errorf("承認待ち以外の取り下げ = %v", err)
	}
}

// 一次承認の後に、申請直後の画面から取り下げても、承認の記録を消さない。
func TestWithdrawFromStaleScreen(t *testing.T) {
	s := newService(t)
	if _, err := s.Approve(exceptionID, ReviewInput{Version: 1}); err != nil {
		t.Fatal(err)
	}
	for _, v := range []int{1, 0} { // 0 は version の送り忘れ
		if _, err := s.Withdraw(exceptionID, ReviewInput{Version: v}); !errors.Is(err, ErrVersionConflict) {
			t.Errorf("version=%d の取り下げ = %v, want ErrVersionConflict", v, err)
		}
	}
	e := get(t, s, exceptionID)
	if e.Status != domain.StatusPending || !slices.Equal(states(e.Route), []domain.StepState{done, done, current}) {
		t.Errorf("弾いた後の状態 = %s %v", e.Status, states(e.Route))
	}
	if _, err := s.Withdraw(exceptionID, ReviewInput{Version: e.Version}); err != nil {
		t.Errorf("最新の版での取り下げ = %v", err)
	}
}

// どの更新も、版が古ければ状態にかかわらず競合を返し、何も変えない。
func TestEveryMutationChecksVersionFirst(t *testing.T) {
	const stale = 99
	for name, op := range map[string]func(*Service, string) error{
		"保存":   func(s *Service, id string) error { _, err := s.Save(id, SaveInput{Version: stale}); return err },
		"申請":   func(s *Service, id string) error { _, err := s.Submit(id, SubmitInput{Version: stale}); return err },
		"承認":   func(s *Service, id string) error { _, err := s.Approve(id, ReviewInput{Version: stale}); return err },
		"差戻し":  func(s *Service, id string) error { _, err := s.Reject(id, ReviewInput{Version: stale}); return err },
		"取り下げ": func(s *Service, id string) error { _, err := s.Withdraw(id, ReviewInput{Version: stale}); return err },
		"顧客提出": func(s *Service, id string) error { _, err := s.MarkSent(id, ReviewInput{Version: stale}); return err },
	} {
		s := newService(t)
		for _, id := range []string{mainID, normalID} {
			if err := op(s, id); !errors.Is(err, ErrVersionConflict) {
				t.Errorf("%s（%s）= %v, want ErrVersionConflict", name, id, err)
			}
			if get(t, s, id).Version != 1 {
				t.Errorf("%s（%s）で版が進んだ", name, id)
			}
		}
	}
}

func TestPreviewRouteMatchesSubmit(t *testing.T) {
	s := newService(t)
	e := get(t, s, mainID)
	in := saveInput(e)
	p, err := s.PreviewRoute(mainID, PreviewInput{Lines: in.Lines})
	if err != nil || p.Route.Exception || len(p.Route.Steps) != 2 {
		t.Errorf("通常ルート = %+v %v", p.Route, err)
	}
	in.Lines[0].UnitPrice = ptr(int64(67201)) // 過去最高単価を1円超える
	p, err = s.PreviewRoute(mainID, PreviewInput{Lines: in.Lines})
	if err != nil || !p.Route.Exception || len(p.Route.Steps) != 3 || p.Route.Steps[2].Person != "高橋 誠" {
		t.Errorf("例外ルート = %+v %v", p.Route, err)
	}
	if got := get(t, s, mainID); got.Version != 1 || got.Route.Exception {
		t.Error("事前確認で保存内容を変えている")
	}
	if e, err = s.Save(mainID, in); err != nil {
		t.Fatal(err)
	}
	if e, err = s.Submit(mainID, SubmitInput{Version: e.Version, ExceptionReason: "特急対応"}); err != nil || len(e.Route.Steps) != 3 || e.Route.Steps[0].Comment != "特急対応" {
		t.Errorf("申請後のルート = %+v %v", e.Route, err)
	}
}
