package service

import (
	"cmp"
	"slices"
	"strings"
	"time"

	"estimateflow/internal/domain"
)

const (
	defaultPerPage = 10
	maxPerPage     = 100
	defaultSort    = "-updatedAt"
)

// ListQuery は一覧の条件。ゼロ値の項目は絞り込まない。
type ListQuery struct {
	Q         string
	Status    domain.Status
	Assignee  string // 担当者ID
	MinAmount *int64 // 税抜の見積金額
	MaxAmount *int64
	Sort      string // updatedAt / subtotal / margin / id。先頭の - は降順
	Page      int    // 1始まり
	PerPage   int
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

// ListResult は一覧の1ページ分。
type ListResult struct {
	Items      []Summary `json:"items"`
	Total      int       `json:"total"` // 条件に合う全件数
	Page       int       `json:"page"`
	PerPage    int       `json:"perPage"`
	TotalPages int       `json:"totalPages"`
	// StatusCounts はステータス以外の条件で絞った件数。どのタブに何件あるかを、選ぶ前に示す。
	StatusCounts map[string]int `json:"statusCounts"`
	SubtotalSum  int64          `json:"subtotalSum"` // 条件に合う全件の合計
}

// sortKeys は並べ替えの比較関数。粗利率を計算できない見積は最も低いものとして扱う。
var sortKeys = map[string]func(a, b domain.Estimate) int{
	"id":        func(a, b domain.Estimate) int { return cmp.Compare(a.ID, b.ID) },
	"updatedAt": func(a, b domain.Estimate) int { return a.UpdatedAt.Compare(b.UpdatedAt) },
	"subtotal":  func(a, b domain.Estimate) int { return cmp.Compare(a.Totals.Subtotal, b.Totals.Subtotal) },
	"margin":    func(a, b domain.Estimate) int { return cmp.Compare(marginOrLowest(a), marginOrLowest(b)) },
}

func marginOrLowest(e domain.Estimate) float64 {
	if e.Totals.Margin == nil {
		return -1e9
	}
	return *e.Totals.Margin
}

// List は絞り込み、並べ替えたうえで1ページ分を返す。
// 絞り込みで件数が減ったときに空のページを見せないよう、範囲外のページは最後のページに寄せる。
func (s *Service) List(q ListQuery) (ListResult, error) {
	if q.Page == 0 {
		q.Page = 1
	}
	if q.PerPage == 0 {
		q.PerPage = defaultPerPage
	}
	errs := q.checkConditions()
	if q.Page < 1 {
		errs = append(errs, badCondition("page", "ページは1以上で指定してください"))
	}
	if q.PerPage < 1 || q.PerPage > maxPerPage {
		errs = append(errs, badCondition("perPage", "1ページの件数は1〜100で指定してください"))
	}
	if len(errs) > 0 {
		return ListResult{}, &ValidationError{Fields: errs}
	}

	matched, counts := s.search(q)
	res := ListResult{Items: []Summary{}, Total: len(matched), PerPage: q.PerPage, StatusCounts: counts}
	for _, e := range matched {
		res.SubtotalSum += e.Totals.Subtotal
	}
	res.TotalPages = max(1, (res.Total+q.PerPage-1)/q.PerPage)
	res.Page = min(q.Page, res.TotalPages)
	from := (res.Page - 1) * q.PerPage
	for _, e := range matched[from:min(from+q.PerPage, res.Total)] {
		res.Items = append(res.Items, summarize(e))
	}
	return res, nil
}

// Export は一覧と同じ条件に合う見積を、同じ並び順で全件返す。Page と PerPage は使わない。
func (s *Service) Export(q ListQuery) ([]domain.Estimate, error) {
	if errs := q.checkConditions(); len(errs) > 0 {
		return nil, &ValidationError{Fields: errs}
	}
	matched, _ := s.search(q)
	return matched, nil
}

func badCondition(field, msg string) domain.FieldError {
	return domain.FieldError{Field: field, Code: "invalid", Message: msg}
}

// checkConditions は、絞り込みと並べ替えの指定を確かめる。
func (q ListQuery) checkConditions() []domain.FieldError {
	var errs []domain.FieldError
	if q.Status != "" && !q.Status.Valid() {
		errs = append(errs, badCondition("status", "ステータスの指定が正しくありません"))
	}
	if _, ok := sortKeys[strings.TrimPrefix(q.Sort, "-")]; q.Sort != "" && !ok {
		errs = append(errs, badCondition("sort", "並び替えの指定が正しくありません"))
	}
	if q.MinAmount != nil && q.MaxAmount != nil && *q.MinAmount > *q.MaxAmount {
		errs = append(errs, badCondition("minAmount", "金額の最小は最大以下にしてください"))
	}
	return errs
}

// search は条件に合う全件を並べ替えて返す。検索語は空白区切りのAND。
// 一覧とCSVで結果がずれないよう、どちらもここを通す。条件は checkConditions で確かめておくこと。
// counts はステータス以外の条件に合う件数（ステータスごとと all）。
func (s *Service) search(q ListQuery) (matched []domain.Estimate, counts map[string]int) {
	counts = map[string]int{"all": 0}
	for _, st := range domain.Statuses {
		counts[string(st)] = 0
	}
	terms := strings.Fields(normalize(q.Q))
	for _, e := range s.repo.List() {
		if !matchesQuery(e, terms, q) {
			continue
		}
		counts["all"]++
		counts[string(e.Status)]++
		if q.Status == "" || e.Status == q.Status {
			matched = append(matched, e)
		}
	}

	sort := cmp.Or(q.Sort, defaultSort)
	compare, desc := sortKeys[strings.TrimPrefix(sort, "-")], strings.HasPrefix(sort, "-")
	slices.SortFunc(matched, func(a, b domain.Estimate) int {
		c := compare(a, b)
		if desc {
			c = -c
		}
		// 同じ値の順番が揺れると、ページをまたいで重複や抜けが出る。番号で必ず決める。
		return cmp.Or(c, cmp.Compare(b.ID, a.ID))
	})
	return matched, counts
}

func matchesQuery(e domain.Estimate, terms []string, q ListQuery) bool {
	if q.Assignee != "" && e.AssigneeID != q.Assignee {
		return false
	}
	if q.MinAmount != nil && e.Totals.Subtotal < *q.MinAmount {
		return false
	}
	if q.MaxAmount != nil && e.Totals.Subtotal > *q.MaxAmount {
		return false
	}
	text := normalize(strings.Join([]string{e.ID, e.Title, e.CustomerName, e.AssigneeName, strings.ReplaceAll(e.AssigneeName, " ", "")}, " "))
	return !slices.ContainsFunc(terms, func(t string) bool { return !strings.Contains(text, t) })
}

func summarize(e domain.Estimate) Summary {
	sum := Summary{
		ID: e.ID, Title: e.Title, CustomerName: e.CustomerName, AssigneeName: e.AssigneeName, Kind: e.Kind,
		Status: e.Status, Subtotal: e.Totals.Subtotal, Margin: e.Totals.Margin, LineCount: len(e.Lines),
		CheckCount: countChecks(e), IssueDate: e.IssueDate, UpdatedAt: e.UpdatedAt,
	}
	for _, l := range e.Lines {
		if l.Source.Kind == domain.SourceAI || l.Source.Kind == domain.SourcePast {
			sum.AILineCount++
		}
	}
	return sum
}

func countChecks(e domain.Estimate) int {
	n := 0
	for _, l := range e.Lines {
		if l.Source.Kind == domain.SourceCheck {
			n++
		}
	}
	return n
}
