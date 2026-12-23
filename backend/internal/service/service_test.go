package service

import (
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

const mainID = "EST-2026-0418" // AI下書き・粗利率26.9%

func newService(t *testing.T) *Service {
	t.Helper()
	now := func() time.Time { return time.Date(2026, 4, 10, 9, 0, 0, 0, time.UTC) }
	return New(store.NewMemory(now), now)
}

func get(t *testing.T, s *Service, id string) domain.Estimate {
	t.Helper()
	e, err := s.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	return e
}

func inputs(lines []domain.Line) []LineInput {
	out := make([]LineInput, len(lines))
	for i, l := range lines {
		out[i] = LineInput{ID: l.ID, CatalogKey: l.CatalogKey, Category: l.Category, Name: l.Name, Spec: l.Spec, Quantity: l.Quantity, Unit: l.Unit, UnitCost: l.UnitCost, UnitPrice: l.UnitPrice, Source: l.Source}
	}
	return out
}

func saveInput(e domain.Estimate) SaveInput {
	return SaveInput{Version: e.Version, Title: e.Title, CustomerID: e.CustomerID, AssigneeID: e.AssigneeID, Status: e.Status, IssueDate: e.IssueDate, ValidUntil: e.ValidUntil, Lines: inputs(e.Lines)}
}

func ptr[T any](v T) *T { return &v }

func fieldCodes(t *testing.T, err error) []string {
	t.Helper()
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("ValidationError を期待したが %v", err)
	}
	var out []string
	for _, f := range ve.Fields {
		out = append(out, f.LineID+":"+f.Field+":"+f.Code)
	}
	return out
}

func TestListFilters(t *testing.T) {
	s := newService(t)
	tests := []struct {
		name, q string
		status  domain.Status
		want    int
		all     int
	}{
		{"全件", "", "", 12, 12},
		{"ステータス", "", domain.StatusSubmitted, 5, 12},
		{"全角数字と全角空白のAND検索", "０４１８　サンプル", "", 1, 1},
		{"担当者は空白なしでも一致", "青木はな", "", 4, 4},
		{"検索とステータスの併用", "モックストア", domain.StatusDraft, 1, 2},
		{"該当なし", "存在しない案件", "", 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r, err := s.List(tt.q, tt.status)
			if err != nil {
				t.Fatal(err)
			}
			if len(r.Items) != tt.want || r.Counts["all"] != tt.all {
				t.Errorf("件数 = %d（全体 %d）, want %d（%d）", len(r.Items), r.Counts["all"], tt.want, tt.all)
			}
		})
	}
	if _, err := s.List("", "unknown"); err == nil {
		t.Error("不正なステータスはエラーにする")
	}
}

func TestSaveRecalculates(t *testing.T) {
	s := newService(t)
	e := get(t, s, mainID)
	in := saveInput(e)
	in.Lines = in.Lines[:1]
	in.Lines[0].Quantity = 2.5
	in.Lines[0].UnitCost, in.Lines[0].UnitPrice = ptr(int64(700)), ptr(int64(1001))
	got, err := s.Save(mainID, in)
	if err != nil {
		t.Fatal(err)
	}
	// 2.5 × 1001 = 2502.5 → 2503
	want := domain.Totals{Subtotal: 2503, Cost: 1750, Profit: 753, Margin: ptr(753.0 / 2503.0), Tax: 250, Total: 2753}
	if !reflect.DeepEqual(got.Totals, want) {
		t.Errorf("Totals = %+v", got.Totals)
	}
	if got.Version != e.Version+1 {
		t.Errorf("Version = %d", got.Version)
	}
}

func TestSaveRejectsInvalidLines(t *testing.T) {
	s := newService(t)
	in := saveInput(get(t, s, mainID))
	in.Lines[0].Quantity = 0
	in.Lines[1].UnitPrice = nil
	in.Lines[2].UnitCost = ptr(int64(-1))
	in.Lines[3].Name = " 　"
	in.ValidUntil = "2020-01-01"
	_, err := s.Save(mainID, in)
	want := []string{":validUntil:before_issue_date", "L01:quantity:not_positive", "L02:unitPrice:required", "L03:unitCost:negative", "L04:name:required"}
	if got := fieldCodes(t, err); !slices.Equal(got, want) {
		t.Errorf("fields = %v\nwant %v", got, want)
	}
	if e := get(t, s, mainID); e.Version != 1 {
		t.Error("検証エラーのときは保存しない")
	}
}

func TestSaveVersionAndState(t *testing.T) {
	s := newService(t)
	in := saveInput(get(t, s, mainID))
	if _, err := s.Save(mainID, in); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Save(mainID, in); !errors.Is(err, ErrVersionConflict) {
		t.Errorf("古い版の保存 = %v", err)
	}
	locked := saveInput(get(t, s, "EST-2026-0417"))
	if _, err := s.Save("EST-2026-0417", locked); !errors.Is(err, ErrInvalidState) {
		t.Errorf("承認待ちの保存 = %v", err)
	}
	if _, err := s.Save("none", in); !errors.Is(err, ErrNotFound) {
		t.Errorf("存在しない見積の保存 = %v", err)
	}
	in.Version, in.Status = 2, domain.StatusSubmitted
	if _, err := s.Save(mainID, in); err == nil {
		t.Error("保存で提出済にはできない")
	}
}

func TestSubmitRules(t *testing.T) {
	setPrices := func(factor float64) func(*SaveInput) {
		return func(in *SaveInput) {
			for i := range in.Lines {
				in.Lines[i].UnitPrice = ptr(int64(float64(*in.Lines[i].UnitCost) * factor))
			}
		}
	}
	tests := []struct {
		name   string
		edit   func(*SaveInput)
		reason string
		rules  []string // 空なら申請できる
	}{
		{"25%以上は理由なしで申請できる", func(*SaveInput) {}, "", nil},
		{"25%未満は理由が必須", setPrices(1.2), "", []string{domain.RuleLowMargin}},
		{"空白だけの理由は認めない", setPrices(1.2), " 　\n", []string{domain.RuleLowMargin}},
		{"理由があれば申請できる", setPrices(1.2), "継続取引のため", nil},
		{"過去最高単価超えは理由が必須", func(in *SaveInput) { in.Lines[0].UnitPrice = ptr(int64(67201)) }, "", []string{domain.RuleOverPastMax}},
		{"過去最高単価と同額は対象外", func(in *SaveInput) { in.Lines[0].UnitPrice = ptr(int64(67200)) }, "", nil},
		{"参照キーを外しても判定される", func(in *SaveInput) { in.Lines[0].UnitPrice, in.Lines[0].CatalogKey = ptr(int64(90000)), "" }, "", []string{domain.RuleOverPastMax}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newService(t)
			in := saveInput(get(t, s, mainID))
			tt.edit(&in)
			e, err := s.Save(mainID, in)
			if err != nil {
				t.Fatal(err)
			}
			got, err := s.Submit(mainID, SubmitInput{Version: e.Version, ExceptionReason: tt.reason})
			if tt.rules == nil {
				if err != nil || got.Status != domain.StatusPending {
					t.Fatalf("申請できるはず: status=%s err=%v", got.Status, err)
				}
				return
			}
			var re *ExceptionReasonRequiredError
			if !errors.As(err, &re) {
				t.Fatalf("err = %v", err)
			}
			var rules []string
			for _, v := range re.Violations {
				rules = append(rules, v.Rule)
			}
			if !slices.Equal(rules, tt.rules) {
				t.Errorf("rules = %v, want %v", rules, tt.rules)
			}
			if get(t, s, mainID).Status != domain.StatusAIDraft {
				t.Error("失敗時にステータスを変えない")
			}
		})
	}
}

func TestWithdraw(t *testing.T) {
	s := newService(t)
	e, err := s.Withdraw("EST-2026-0414")
	if err != nil || e.Status != domain.StatusDraft || e.ExceptionReason != "" {
		t.Errorf("取り下げ = %s %q %v", e.Status, e.ExceptionReason, err)
	}
	if _, err := s.Withdraw(mainID); !errors.Is(err, ErrInvalidState) {
		t.Errorf("承認待ち以外の取り下げ = %v", err)
	}
}

func TestSuggestExtract(t *testing.T) {
	s := newService(t)
	r, err := s.Suggest(mainID, AIInput{Action: ActionExtractPDF})
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Changes) != 2 || len(r.Lines) != 12 {
		t.Fatalf("changes=%d lines=%d", len(r.Changes), len(r.Lines))
	}
	for _, c := range r.Changes {
		if c.Type != ChangeAdd || c.Evidence.Document == "" || c.Evidence.Page == 0 || c.Evidence.Excerpt == "" {
			t.Errorf("根拠が不足: %+v", c)
		}
	}
	if !slices.IsSortedFunc(r.Lines, func(a, b domain.Line) int { return a.Category - b.Category }) {
		t.Error("追加行は分類の中に入れる")
	}
	if len(get(t, s, mainID).Lines) != 10 {
		t.Error("提案だけでは保存しない")
	}
	again, err := s.Suggest(mainID, AIInput{Action: ActionExtractPDF, Lines: inputs(r.Lines)})
	if err != nil || len(again.Changes) != 0 {
		t.Errorf("2回目は二重計上しない: %d %v", len(again.Changes), err)
	}
}

func TestSuggestAdjustMargin(t *testing.T) {
	s := newService(t)
	for _, target := range []float64{0.3, 0.35, 0.6} {
		r, err := s.Suggest(mainID, AIInput{Action: ActionAdjustMargin, TargetMargin: &target})
		if err != nil {
			t.Fatal(err)
		}
		if *r.After.Margin < target || *r.After.Margin > target+0.005 {
			t.Errorf("target %.2f → %.4f（目標以上、かつ上げすぎない）", target, *r.After.Margin)
		}
		over := 0
		for _, c := range r.Changes {
			if *c.After <= *c.Before {
				t.Errorf("売価は下げない: %+v", c)
			}
			if c.OverPastMax != (c.PastMax != nil && *c.After > *c.PastMax) {
				t.Errorf("過去最高単価フラグが不正: %+v", c)
			}
			if c.OverPastMax {
				over++
			}
		}
		if r.OverPastMaxCount != over || (over > 0 && !r.Approval.RequiresReason) {
			t.Errorf("超過件数 = %d, want %d", r.OverPastMaxCount, over)
		}
		again, _ := s.Suggest(mainID, AIInput{Action: ActionAdjustMargin, TargetMargin: &target})
		if !reflect.DeepEqual(r, again) {
			t.Error("同じ入力には同じ提案を返す")
		}
	}
	if _, err := s.Suggest(mainID, AIInput{Action: ActionAdjustMargin, TargetMargin: ptr(0.99)}); err == nil {
		t.Error("範囲外の目標はエラーにする")
	}
}

func TestSuggestProposePrices(t *testing.T) {
	s := newService(t)
	in := inputs(get(t, s, mainID).Lines)
	in[1].UnitPrice = nil // 未入力でも過去平均を提案する
	r, err := s.Suggest(mainID, AIInput{Action: ActionProposePrices, Lines: in})
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, c := range r.Changes {
		if c.LineID == "L02" {
			found = c.Before == nil && *c.After == 29500
		}
	}
	if !found {
		t.Errorf("未入力行への提案がない: %+v", r.Changes)
	}
}

func TestSuggestFreeText(t *testing.T) {
	s := newService(t)
	tests := map[string]AIAction{
		"粗利率を３５％にして":    ActionAdjustMargin,
		"粗利率を改善して":      ActionAdjustMargin,
		"粗利率の低い行は？":     actionListLow,
		"養生費を入れて":       actionQuoteFees,
		"過去の相場に合わせて":    ActionProposePrices,
		"要確認を教えて":       actionListChecks,
		"PDFから拾って":      ActionExtractPDF,
		"資料を読み込んで":      ActionExtractPDF,
		"粗利率を95%にして":    actionUnsupported,
		"今日の天気を教えてください": actionUnsupported,
	}
	for prompt, want := range tests {
		r, err := s.Suggest(mainID, AIInput{Action: ActionFreeText, Prompt: prompt})
		if err != nil || r.ResolvedAction != want {
			t.Errorf("%s → %s (%v), want %s", prompt, r.ResolvedAction, err, want)
		}
	}
	if _, err := s.Suggest("EST-2026-0417", AIInput{Action: ActionExtractPDF}); !errors.Is(err, ErrInvalidState) {
		t.Errorf("承認待ちへの提案 = %v", err)
	}
}

func TestCreateThenExtract(t *testing.T) {
	s := newService(t)
	if _, err := s.Create(CreateInput{}); err == nil {
		t.Error("空の入力はエラーにする")
	}
	e, err := s.Create(CreateInput{Title: "新店舗の備品", CustomerID: "C007", AssigneeID: "U02", Kind: "shop", IssueDate: "2026-04-10", ValidUntil: "2026-05-31"})
	if err != nil {
		t.Fatal(err)
	}
	if e.ID != "EST-2026-0419" || e.Status != domain.StatusDraft || len(e.Lines) != 0 {
		t.Errorf("作成結果 = %s %s %d行", e.ID, e.Status, len(e.Lines))
	}
	if _, err := s.Submit(e.ID, SubmitInput{Version: 1}); err == nil {
		t.Error("明細なしでは申請できない")
	}
	r, err := s.Suggest(e.ID, AIInput{Action: ActionExtractPDF})
	if err != nil || len(r.Lines) != 8 {
		t.Errorf("空の見積でのPDF読み取り = %d行 %v", len(r.Lines), err)
	}
	in := saveInput(e)
	in.Lines = inputs(r.Lines)
	if _, err := s.Save(e.ID, in); err != nil {
		t.Errorf("提案はそのまま保存できる: %v", err)
	}
}

func TestReset(t *testing.T) {
	s := newService(t)
	before := get(t, s, mainID)
	in := saveInput(before)
	in.Title = "変更後"
	if _, err := s.Save(mainID, in); err != nil {
		t.Fatal(err)
	}
	if r := s.Reset(); r.Restored != 12 || len(r.IDs) != 12 || !slices.Contains(r.IDs, mainID) {
		t.Errorf("Reset = %+v", r)
	}
	if !reflect.DeepEqual(before, get(t, s, mainID)) {
		t.Error("初期状態に戻っていない")
	}
}
