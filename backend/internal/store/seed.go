package store

import (
	"fmt"
	"strings"
	"time"

	"estimateflow/internal/domain"
)

type seedRow struct {
	no, title, customer, assignee, kind string
	scale, priceFactor                  float64
	status                              domain.Status
	daysAgo                             int
	ai                                  bool
}

const (
	draft     = domain.StatusDraft
	aiDraft   = domain.StatusAIDraft
	pending   = domain.StatusPending
	submitted = domain.StatusSubmitted
)

// 12案件すべて架空。日付は起動日からの相対で作る。
var seedRows = []seedRow{
	{"0418", "オフィス移転 5F 什器・特注カウンター導入見積", "C001", "U01", "office", 1, 1, aiDraft, 0, true},
	{"0417", "新商品ギフトボックス 特注パッケージ製作", "C002", "U02", "pack", 1.4, 1.03, pending, 0, true},
	{"0416", "春季展示会 出展ブース製作・施工", "C003", "U01", "booth", 1, 1.05, draft, 1, true},
	{"0414", "サテライトオフィス開設 什器一式", "C004", "U03", "office", 1.8, 1.04, pending, 1, true},
	{"0412", "直営店オープン 店舗備品・販促物", "C005", "U02", "shop", 1, 1.06, submitted, 2, false},
	{"0411", "会議室リニューアル 什器入替", "C003", "U03", "office", .5, .99, aiDraft, 3, true},
	{"0409", "周年記念品 特注パッケージ製作", "C006", "U01", "pack", .6, 1.07, submitted, 4, true},
	{"0407", "新製品発表会 展示コーナー製作", "C002", "U03", "booth", .7, 1.03, submitted, 6, false},
	{"0405", "ポップアップストア 什器・サイン一式", "C005", "U02", "shop", .6, 1.02, draft, 7, false},
	{"0402", "本社フロア増床 デスク・収納導入", "C001", "U01", "office", 2.4, 1.06, submitted, 9, true},
	{"0398", "定期便用 配送箱リニューアル", "C004", "U02", "pack", 2.2, .92, aiDraft, 11, true},
	{"0395", "既存店改装 陳列棚・カウンター入替", "C006", "U03", "shop", 1.6, 1.05, submitted, 13, true},
}

const lastSeedNumber = 418

func seedEstimates(c *Catalog, now time.Time) []domain.Estimate {
	out := make([]domain.Estimate, 0, len(seedRows))
	for _, r := range seedRows {
		t, _ := c.Template(r.kind)
		cust, _ := c.Customer(r.customer)
		who, _ := c.Assignee(r.assignee)
		family, _, _ := strings.Cut(who.Name, " ")
		updated := now.AddDate(0, 0, -r.daysAgo)

		e := domain.Estimate{
			ID: "EST-2026-" + r.no, Title: r.title,
			CustomerID: cust.ID, CustomerName: cust.Name, AssigneeID: who.ID, AssigneeName: who.Name,
			Kind: r.kind, Status: r.status,
			IssueDate: updated.Format(time.DateOnly), ValidUntil: updated.AddDate(0, 0, 30).Format(time.DateOnly),
			Categories: t.Categories, SpecDocument: t.Document, SimilarCases: t.Cases,
			Version: 1, UpdatedAt: updated, Scale: r.scale,
		}
		for i, it := range t.Items {
			if it.Origin != OriginTemplate {
				continue
			}
			l := it.Line(fmt.Sprintf("L%02d", i+1), r.scale, t.Document)
			if r.priceFactor != 1 {
				p := domain.RoundPrice(float64(*l.UnitPrice) * r.priceFactor)
				l.UnitPrice = &p
			}
			switch {
			case !r.ai || l.Source.Kind == manual:
				l.Source = domain.Source{Kind: manual, Note: family + "が入力"}
			case r.status.Locked() && l.Source.Kind == check:
				l.Source = domain.Source{Kind: manual, Note: "担当者が内容を確認済み"}
			}
			e.Lines = append(e.Lines, l)
		}
		e.Recalc()
		if r.status.Locked() && e.Approval.RequiresReason {
			e.ExceptionReason = "短納期対応と資材価格の改定分を単価に反映したため。"
		}
		out = append(out, e.Clone())
	}
	return out
}
