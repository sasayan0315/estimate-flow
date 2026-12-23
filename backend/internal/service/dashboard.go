package service

import (
	"cmp"
	"slices"
	"time"

	"estimateflow/internal/domain"
)

// expiringDays は、有効期限がこの日数以内になったら知らせる目安。
// 顧客への確認や出し直しを、期限が切れる前に済ませられる長さにしている。
const expiringDays = 7

// Dashboard は全案件の状況。
type Dashboard struct {
	Month        string          `json:"month"` // 集計対象の月（YYYY-MM）。見積日で数える
	MonthCount   int             `json:"monthCount"`
	MonthTotal   int64           `json:"monthTotal"`
	MonthMargin  *float64        `json:"monthMargin"` // 金額の合計から求めた粗利率
	ExpiringDays int             `json:"expiringDays"`
	Pipeline     []PipelineStage `json:"pipeline"`
	Waiting      []WaitingItem   `json:"waiting"`
	Attention    []AttentionItem `json:"attention"`
}

// PipelineStage は1ステータス分の件数と金額。
type PipelineStage struct {
	Status   domain.Status `json:"status"`
	Count    int           `json:"count"`
	Subtotal int64         `json:"subtotal"`
}

// WaitingItem は承認待ちの見積と、いま止まっている段階。
type WaitingItem struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	CustomerName string    `json:"customerName"`
	Subtotal     int64     `json:"subtotal"`
	StepLabel    string    `json:"stepLabel"`
	Role         string    `json:"role"`
	Person       string    `json:"person"`
	StepNo       int       `json:"stepNo"`
	StepCount    int       `json:"stepCount"`
	Since        time.Time `json:"since"` // この段階へ回ってきた日時
}

// AttentionItem は担当者の対応が要る見積。
type AttentionItem struct {
	ID           string        `json:"id"`
	Title        string        `json:"title"`
	CustomerName string        `json:"customerName"`
	AssigneeName string        `json:"assigneeName"`
	Status       domain.Status `json:"status"`
	CheckCount   int           `json:"checkCount"`
	ValidUntil   string        `json:"validUntil"`
	DaysLeft     int           `json:"daysLeft"` // 有効期限までの日数。負なら期限切れ
	Expiring     bool          `json:"expiring"`
}

// Dashboard は全案件を集計する。
func (s *Service) Dashboard() Dashboard {
	today := s.now().Format(time.DateOnly)
	d := Dashboard{Month: today[:7], ExpiringDays: expiringDays, Waiting: []WaitingItem{}, Attention: []AttentionItem{}}
	stages := make(map[domain.Status]*PipelineStage, len(domain.Statuses))
	d.Pipeline = make([]PipelineStage, len(domain.Statuses))
	for i, st := range domain.Statuses {
		d.Pipeline[i].Status = st
		stages[st] = &d.Pipeline[i]
	}

	var monthProfit int64
	for _, e := range s.repo.List() {
		stages[e.Status].Count++
		stages[e.Status].Subtotal += e.Totals.Subtotal
		if e.IssueDate[:7] == d.Month {
			d.MonthCount++
			d.MonthTotal += e.Totals.Subtotal
			monthProfit += e.Totals.Profit
		}
		if e.Status == domain.StatusPending {
			d.Waiting = append(d.Waiting, waitingItem(e))
		}
		if a, ok := attentionItem(e, today); ok {
			d.Attention = append(d.Attention, a)
		}
	}
	if d.MonthTotal > 0 {
		m := float64(monthProfit) / float64(d.MonthTotal)
		d.MonthMargin = &m
	}
	// 長く止まっているもの、期限の近いものから対応できるように並べる。
	slices.SortFunc(d.Waiting, func(a, b WaitingItem) int { return cmp.Or(a.Since.Compare(b.Since), cmp.Compare(a.ID, b.ID)) })
	slices.SortFunc(d.Attention, func(a, b AttentionItem) int {
		return cmp.Or(cmp.Compare(a.DaysLeft, b.DaysLeft), cmp.Compare(a.ID, b.ID))
	})
	return d
}

func waitingItem(e domain.Estimate) WaitingItem {
	i := e.Route.CurrentIndex()
	step := e.Route.Steps[i]
	return WaitingItem{
		ID: e.ID, Title: e.Title, CustomerName: e.CustomerName, Subtotal: e.Totals.Subtotal,
		StepLabel: step.Label, Role: step.Role, Person: step.Person,
		StepNo: i + 1, StepCount: len(e.Route.Steps), Since: *e.Route.Steps[i-1].At,
	}
}

// attentionItem は要確認の明細か、期限の近さで対応が要るかを判断する。
// 提出後に期限が切れた見積は商談が終わったものとみなし、いつまでも残さない。
func attentionItem(e domain.Estimate, today string) (AttentionItem, bool) {
	a := AttentionItem{
		ID: e.ID, Title: e.Title, CustomerName: e.CustomerName, AssigneeName: e.AssigneeName,
		Status: e.Status, ValidUntil: e.ValidUntil, DaysLeft: daysBetween(today, e.ValidUntil),
	}
	if !e.Status.Locked() {
		a.CheckCount = countChecks(e)
	}
	a.Expiring = a.DaysLeft <= expiringDays && (a.DaysLeft >= 0 || e.Status != domain.StatusSent)
	return a, a.CheckCount > 0 || a.Expiring
}

// daysBetween は日付どうしの差。どちらも検証済みの YYYY-MM-DD なので、解析の失敗は起きない。
func daysBetween(from, to string) int {
	a, _ := time.Parse(time.DateOnly, from)
	b, _ := time.Parse(time.DateOnly, to)
	return int(b.Sub(a).Hours() / 24)
}
