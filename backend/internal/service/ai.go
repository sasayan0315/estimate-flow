package service

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

// AIAction はAIへの依頼の種類。
type AIAction string

// 画面から指定できる動作。
const (
	ActionExtractPDF    AIAction = "extract_pdf"
	ActionProposePrices AIAction = "propose_prices"
	ActionAdjustMargin  AIAction = "adjust_margin"
	ActionFreeText      AIAction = "free_text"

	// free_text から振り分けられる動作。
	actionQuoteFees   AIAction = "quote_fees"
	actionListLow     AIAction = "list_low_margin"
	actionListChecks  AIAction = "list_checks"
	actionUnsupported AIAction = "unsupported"
)

// AIInput は依頼内容。Lines を渡すと、未保存の編集中データに対して提案する。
type AIInput struct {
	Action       AIAction    `json:"action"`
	TargetMargin *float64    `json:"targetMargin"`
	Prompt       string      `json:"prompt"`
	Lines        []LineInput `json:"lines"`
}

// ChangeType は差分の種類。
type ChangeType string

const (
	ChangeAdd    ChangeType = "add"
	ChangeUpdate ChangeType = "update"
	ChangeInfo   ChangeType = "info" // 該当行の提示だけで、値は変えない
)

// Change は提案1行分の差分と根拠。
type Change struct {
	Type        ChangeType    `json:"type"`
	LineID      string        `json:"lineId"`
	LineName    string        `json:"lineName"`
	Field       string        `json:"field,omitempty"`
	Before      *int64        `json:"before"`
	After       *int64        `json:"after"`
	AmountDelta int64         `json:"amountDelta"`
	PastMax     *int64        `json:"pastMax"`
	OverPastMax bool          `json:"overPastMax"`
	Evidence    domain.Source `json:"evidence"`
}

// AIResult は提案。保存はしない。画面が反映し、人が確認してから保存する。
type AIResult struct {
	Action           AIAction        `json:"action"`
	ResolvedAction   AIAction        `json:"resolvedAction"`
	Message          string          `json:"message"`
	Notes            []string        `json:"notes"`
	Changes          []Change        `json:"changes"`
	Lines            []domain.Line   `json:"lines"`
	Before           domain.Totals   `json:"before"`
	After            domain.Totals   `json:"after"`
	Approval         domain.Approval `json:"approval"`
	OverPastMaxCount int             `json:"overPastMaxCount"`
}

const (
	// 受け付ける目標粗利率の範囲。売価は原価÷(1−粗利率)なので、100%に近いと単価が跳ね上がる。
	minTarget = 0.05
	maxTarget = 0.60
	// 過去平均をこの割合より下回る単価だけを引き上げ対象にする。
	proposeTolerance = 0.97
)

// Suggest は決定論的なAIデモ。同じ入力には必ず同じ提案を返す。
// 提案を返すだけで保存はしない。採用するかどうかは、根拠を見た人が決める。
func (s *Service) Suggest(id string, in AIInput) (AIResult, error) {
	e, err := s.Get(id)
	if err != nil {
		return AIResult{}, err
	}
	if e.Status.Locked() {
		return AIResult{}, ErrInvalidState
	}
	if in.Lines != nil {
		e.Lines = s.resolveLines(e, in.Lines)
		if errs := structuralErrors(domain.ValidateLines(e.Lines, len(e.Categories))); len(errs) > 0 {
			return AIResult{}, &ValidationError{Fields: errs}
		}
	}

	action, target := in.Action, domain.MarginTarget
	if in.TargetMargin != nil {
		target = *in.TargetMargin
	}
	if action == ActionFreeText {
		if strings.TrimSpace(in.Prompt) == "" {
			return AIResult{}, invalid("prompt", "required", "指示を入力してください")
		}
		var t *float64
		action, t = interpret(in.Prompt)
		if t != nil {
			target = *t
		}
	}
	if action == ActionAdjustMargin && !(target >= minTarget && target <= maxTarget) {
		if in.Action != ActionFreeText {
			return AIResult{}, invalid("targetMargin", "out_of_range", "目標粗利率は5%〜60%で指定してください")
		}
		action = actionUnsupported
	}

	r := AIResult{Action: in.Action, ResolvedAction: action, Notes: []string{}, Changes: []Change{}, Before: domain.Sum(e.Lines)}
	switch action {
	case ActionExtractPDF:
		s.extract(&e, &r)
	case actionQuoteFees:
		s.quoteFees(&e, &r)
	case ActionProposePrices:
		proposePrices(&e, &r)
	case ActionAdjustMargin:
		adjustMargin(&e, &r, target)
	case actionListLow:
		listLowMargin(&e, &r)
	case actionListChecks:
		listChecks(&e, &r)
	case actionUnsupported:
		r.Message = "このデモで対応できるのは、PDF資料からの明細作成、粗利率の調整（5〜60%）、過去案件からの単価提案、諸経費の引用、粗利率の低い行と要確認の一覧です。「粗利率を35%にして」のように入力してください。"
	default:
		return AIResult{}, invalid("action", "invalid", "actionの指定が正しくありません")
	}

	e.Recalc()
	r.Lines, r.After, r.Approval = e.Lines, e.Totals, e.Approval
	for _, c := range r.Changes {
		if c.OverPastMax && c.Type != ChangeInfo {
			r.OverPastMaxCount++
		}
	}
	if r.OverPastMaxCount > 0 {
		r.Notes = append(r.Notes, fmt.Sprintf("このうち%d行は過去案件の最高単価を超えています。申請には例外承認の理由が必要です。", r.OverPastMaxCount))
	}
	return r, nil
}

// structuralErrors は計算できない入力だけを残す。未入力のセルがあってもAIには依頼できる。
func structuralErrors(errs []domain.FieldError) []domain.FieldError {
	return slices.DeleteFunc(errs, func(f domain.FieldError) bool {
		return f.Code == "required" || f.Code == "not_positive" || f.Field == "unit"
	})
}

var percentPattern = regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:%|パーセント)`)

func containsAny(s string, words ...string) bool {
	return slices.ContainsFunc(words, func(w string) bool { return strings.Contains(s, w) })
}

// interpret は自由入力をキーワードで動作に振り分ける。
// 「粗利率を確認して」のように語が重なるため、粗利 → 諸経費 → 単価 → 確認 → 資料の順に調べる。
func interpret(prompt string) (AIAction, *float64) {
	p := normalize(prompt)
	if containsAny(p, "粗利", "利益") {
		if m := percentPattern.FindStringSubmatch(p); m != nil {
			if v, err := strconv.ParseFloat(m[1], 64); err == nil {
				v /= 100
				return ActionAdjustMargin, &v
			}
		}
		if containsAny(p, "調整", "上げ", "改善") {
			return ActionAdjustMargin, nil
		}
		return actionListLow, nil
	}
	switch {
	case containsAny(p, "養生", "回収", "保管", "諸経費"):
		return actionQuoteFees, nil
	case containsAny(p, "単価", "価格", "相場", "類似", "過去"):
		return ActionProposePrices, nil
	case containsAny(p, "確認"):
		return actionListChecks, nil
	case containsAny(p, "仕様", "資料", "拾い", "抽出", "読み取", "pdf"):
		return ActionExtractPDF, nil
	}
	return actionUnsupported, nil
}

// extract はPDF資料の品目のうち、まだ明細にないものを追加する。
func (s *Service) extract(e *domain.Estimate, r *AIResult) {
	// 明細が空ならPDF資料の全品目を、あれば未計上の品目だけを拾う。
	empty := len(e.Lines) == 0
	n := s.addItems(e, r, func(it store.Item) bool {
		return it.Origin == store.OriginSpec || (empty && it.Origin == store.OriginTemplate && it.Kind != domain.SourceManual)
	}, "")
	if n == 0 {
		r.Message = "PDF資料の品目は、すべて明細に入っています。二重計上になるため追加していません。"
		return
	}
	r.Message = fmt.Sprintf("「%s」から未計上の%d行を読み取り、明細に追加しました。", e.SpecDocument, n)
}

// quoteFees は最も似た過去案件から諸経費を引用する。
func (s *Service) quoteFees(e *domain.Estimate, r *AIResult) {
	c := e.SimilarCases[0]
	n := s.addItems(e, r, func(it store.Item) bool { return it.Origin == store.OriginFee }, "「"+c.Title+"」の")
	if n == 0 {
		r.Message = "同じ諸経費がすでに入っています。二重計上になるため追加していません。"
		return
	}
	r.Message = fmt.Sprintf("類似度%d%%の「%s」から%d行を引用しました。条件が違う場合は金額を見直してください。", c.Similarity, c.Title, n)
}

// addItems は条件に合う品目を分類ごとの末尾へ加え、加えた行数を返す。計上済みの品目は飛ばす。
func (s *Service) addItems(e *domain.Estimate, r *AIResult, want func(store.Item) bool, notePrefix string) int {
	t, ok := s.repo.Template(e.Kind)
	if !ok {
		return 0
	}
	n := 0
	for _, it := range t.Items {
		if !want(it) || slices.ContainsFunc(e.Lines, func(l domain.Line) bool { return l.CatalogKey == it.Key }) {
			continue
		}
		l := it.Line("ai-"+it.Key, e.Scale, t.Document)
		l.Source.Note = notePrefix + l.Source.Note
		at := 0
		for i, x := range e.Lines {
			if x.Category <= l.Category {
				at = i + 1
			}
		}
		e.Lines = slices.Insert(e.Lines, at, l)
		r.Changes = append(r.Changes, newChange(ChangeAdd, l, nil, l.UnitPrice, l.Amount, l.Source))
		n++
	}
	return n
}

// proposePrices は過去平均より安すぎる単価を平均まで引き上げる。
// 過去最高を超えている行は下げない。値上げには事情があり得るため、人に知らせるだけにする。
func proposePrices(e *domain.Estimate, r *AIResult) {
	over := 0
	for i := range e.Lines {
		l := &e.Lines[i]
		avg, ok := l.PastAverage()
		if !ok {
			continue
		}
		if l.OverPastMax {
			over++
		}
		if l.UnitPrice != nil && float64(*l.UnitPrice) >= float64(avg)*proposeTolerance {
			continue
		}
		setPrice(l, avg, r, domain.Source{Kind: domain.SourcePast, Note: "過去3案件の単価 " + joinPrices(l.PastPrices) + " の平均"})
	}
	if over > 0 {
		r.Notes = append(r.Notes, fmt.Sprintf("過去最高単価を超えている%d行は変更していません。", over))
	}
	if len(r.Changes) == 0 {
		r.Message = "過去平均を3%以上下回る明細はないため、変更していません。"
		return
	}
	r.Message = fmt.Sprintf("過去の類似3案件と比べ、平均より3%%以上安い%d行を平均単価に合わせました。", len(r.Changes))
}

// adjustMargin は粗利率の低い行から順に、目標に届く最小限の幅で売価を引き上げる。
// 「各行の粗利率の下限」を二分探索し、下限に満たない行だけを動かす。
func adjustMargin(e *domain.Estimate, r *AIResult, target float64) {
	if r.Before.Margin != nil && *r.Before.Margin >= target {
		r.Message = fmt.Sprintf("粗利率はすでに%sです。目標の%s以上のため、変更していません。", percent(*r.Before.Margin), percent(target))
		return
	}
	marginAt := func(floor float64) float64 {
		var price, cost int64
		for _, l := range e.Lines {
			price += int64(math.Round(l.Quantity * float64(raisedPrice(l, floor))))
			cost += l.CostAmount
		}
		if price <= 0 {
			return 0
		}
		return float64(price-cost) / float64(price)
	}
	lo, hi := 0.0, target
	for range 30 {
		mid := (lo + hi) / 2
		if marginAt(mid) >= target {
			hi = mid
		} else {
			lo = mid
		}
	}
	for i := range e.Lines {
		l := &e.Lines[i]
		p := raisedPrice(*l, hi)
		if l.UnitCost == nil || (l.UnitPrice != nil && *l.UnitPrice == p) || (l.UnitPrice == nil && p == 0) {
			continue
		}
		setPrice(l, p, r, domain.Source{Kind: domain.SourcePast, Note: fmt.Sprintf("原価から粗利率%sを確保する単価を計算", percent(hi))})
	}
	if len(r.Changes) == 0 {
		r.Message = "調整できる明細がありません。原価単価と数量を入力してください。"
		return
	}
	sort.SliceStable(r.Changes, func(i, j int) bool { return r.Changes[i].AmountDelta > r.Changes[j].AmountDelta })
	r.Message = fmt.Sprintf("粗利率の低い%d行の売価単価を引き上げました。見積金額は%s円増えます。", len(r.Changes), comma(domain.Sum(e.Lines).Subtotal-r.Before.Subtotal))
}

// raisedPrice は粗利率 floor を確保する売価。桁に応じて切り上げ、いまの売価は下げない。
func raisedPrice(l domain.Line, floor float64) int64 {
	var cur int64
	if l.UnitPrice != nil {
		cur = *l.UnitPrice
	}
	if l.UnitCost == nil || *l.UnitCost <= 0 || l.Quantity <= 0 {
		return cur
	}
	x := float64(*l.UnitCost) / (1 - floor)
	step := 1.0
	switch {
	case x >= 100000:
		step = 1000
	case x >= 10000:
		step = 100
	case x >= 1000:
		step = 10
	}
	return max(cur, int64(math.Ceil(x/step)*step))
}

// listLowMargin は粗利率の低い3行を挙げる。
func listLowMargin(e *domain.Estimate, r *AIResult) {
	lines := slices.DeleteFunc(slices.Clone(e.Lines), func(l domain.Line) bool { return l.Margin == nil })
	if len(lines) == 0 {
		r.Message = "粗利率を計算できる明細がありません。"
		return
	}
	sort.SliceStable(lines, func(i, j int) bool { return *lines[i].Margin < *lines[j].Margin })
	for _, l := range lines[:min(3, len(lines))] {
		r.Changes = append(r.Changes, newChange(ChangeInfo, l, nil, nil, 0, domain.Source{Kind: l.Source.Kind, Note: "粗利率 " + percent(*l.Margin)}))
	}
	msg := "粗利率の低い順に挙げます。"
	if r.Before.Margin != nil {
		msg = fmt.Sprintf("現在の粗利率は%sです。", percent(*r.Before.Margin)) + msg
	}
	r.Message = msg
}

// listChecks は人の確認が必要な行を挙げる。
func listChecks(e *domain.Estimate, r *AIResult) {
	for _, l := range e.Lines {
		if l.Source.Kind == domain.SourceCheck {
			r.Changes = append(r.Changes, newChange(ChangeInfo, l, nil, nil, 0, l.Source))
		}
	}
	if len(r.Changes) == 0 {
		r.Message = "要確認の明細はありません。"
		return
	}
	r.Message = fmt.Sprintf("要確認は%d件です。", len(r.Changes))
}

func setPrice(l *domain.Line, price int64, r *AIResult, ev domain.Source) {
	before, amount := l.UnitPrice, l.Amount
	l.UnitPrice = &price
	l.Recalc()
	c := newChange(ChangeUpdate, *l, before, &price, l.Amount-amount, ev)
	c.Field = "unitPrice"
	r.Changes = append(r.Changes, c)
}

func newChange(t ChangeType, l domain.Line, before, after *int64, delta int64, ev domain.Source) Change {
	c := Change{Type: t, LineID: l.ID, LineName: l.Name, Before: before, After: after, AmountDelta: delta, OverPastMax: l.OverPastMax, Evidence: ev}
	if m, ok := l.PastMax(); ok {
		c.PastMax = &m
	}
	return c
}

func percent(v float64) string { return strconv.FormatFloat(v*100, 'f', 1, 64) + "%" }

func joinPrices(ps []int64) string {
	out := make([]string, len(ps))
	for i, p := range ps {
		out[i] = comma(p)
	}
	return strings.Join(out, " / ")
}

func comma(v int64) string {
	s := strconv.FormatInt(v, 10)
	sign := ""
	if v < 0 {
		sign, s = "-", s[1:]
	}
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return sign + s
}
