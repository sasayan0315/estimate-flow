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
	approvals                           int    // 承認待ちのうち、すでに終わった承認の数
	rejected                            string // 差戻しのコメント
}

const (
	draft    = domain.StatusDraft
	aiDraft  = domain.StatusAIDraft
	pending  = domain.StatusPending
	approved = domain.StatusApproved
	sent     = domain.StatusSent
)

// 28案件すべて架空。日付は起動日からの相対で作る。有効期限は30日なので、古い行ほど期限が近い。
var seedRows = []seedRow{
	{no: "0418", title: "オフィス移転 5F 什器・特注カウンター導入見積", customer: "C001", assignee: "U01", kind: "office", scale: 1, priceFactor: 1, status: aiDraft, daysAgo: 0, ai: true},
	{no: "0417", title: "新商品ギフトボックス 特注パッケージ製作", customer: "C002", assignee: "U02", kind: "pack", scale: 1.4, priceFactor: 1.03, status: pending, daysAgo: 0, ai: true},
	{no: "0416", title: "春季展示会 出展ブース製作・施工", customer: "C003", assignee: "U01", kind: "booth", scale: 1, priceFactor: 1.05, status: draft, daysAgo: 1, ai: true},
	{no: "0415", title: "営業所リフレッシュスペース 什器導入", customer: "C007", assignee: "U02", kind: "office", scale: .4, priceFactor: 1.02, status: approved, daysAgo: 1, ai: true},
	{no: "0414", title: "サテライトオフィス開設 什器一式", customer: "C004", assignee: "U03", kind: "office", scale: 1.8, priceFactor: 1.04, status: pending, daysAgo: 1, ai: true, approvals: 1},
	{no: "0413", title: "店頭キャンペーン 陳列台・販促物", customer: "C005", assignee: "U01", kind: "shop", scale: .5, priceFactor: 1.01, status: aiDraft, daysAgo: 2, ai: true},
	{no: "0412", title: "直営店オープン 店舗備品・販促物", customer: "C005", assignee: "U02", kind: "shop", scale: 1, priceFactor: 1.06, status: sent, daysAgo: 2},
	{no: "0411", title: "会議室リニューアル 什器入替", customer: "C003", assignee: "U03", kind: "office", scale: .5, priceFactor: .99, status: aiDraft, daysAgo: 3, ai: true},
	{no: "0410", title: "秋季商談会 共同出展ブース", customer: "C008", assignee: "U02", kind: "booth", scale: 1.3, priceFactor: .91, status: pending, daysAgo: 3, ai: true, approvals: 1},
	{no: "0409", title: "周年記念品 特注パッケージ製作", customer: "C006", assignee: "U01", kind: "pack", scale: .6, priceFactor: 1.07, status: sent, daysAgo: 4, ai: true},
	{no: "0408", title: "研修センター デスク・椅子更新", customer: "C008", assignee: "U03", kind: "office", scale: 1.2, priceFactor: 1.01, status: pending, daysAgo: 5, ai: true},
	{no: "0407", title: "新製品発表会 展示コーナー製作", customer: "C002", assignee: "U03", kind: "booth", scale: .7, priceFactor: 1.03, status: sent, daysAgo: 6},
	{no: "0406", title: "受付ロビー改装 カウンター・サイン", customer: "C006", assignee: "U01", kind: "office", scale: .6, priceFactor: .95, status: draft, daysAgo: 6, ai: true, rejected: "搬入費が前回案件より高く見えます。作業人数の内訳を確認し、詳細欄に記載してください。"},
	{no: "0405", title: "ポップアップストア 什器・サイン一式", customer: "C005", assignee: "U02", kind: "shop", scale: .6, priceFactor: 1.02, status: draft, daysAgo: 7},
	{no: "0404", title: "季節限定スリーブ箱 追加製作", customer: "C004", assignee: "U01", kind: "pack", scale: 1.8, priceFactor: 1.02, status: approved, daysAgo: 8, ai: true},
	{no: "0403", title: "ショールーム新設 展示什器", customer: "C007", assignee: "U03", kind: "shop", scale: 2, priceFactor: .92, status: pending, daysAgo: 9, ai: true},
	{no: "0402", title: "本社フロア増床 デスク・収納導入", customer: "C001", assignee: "U01", kind: "office", scale: 2.4, priceFactor: 1.06, status: sent, daysAgo: 9, ai: true},
	{no: "0401", title: "物流拠点 事務所什器一式", customer: "C007", assignee: "U02", kind: "office", scale: .8, priceFactor: 1, status: draft, daysAgo: 10},
	{no: "0400", title: "技術セミナー 会場ブース設営", customer: "C003", assignee: "U03", kind: "booth", scale: .6, priceFactor: 1.02, status: approved, daysAgo: 11, ai: true},
	{no: "0399", title: "リブランディング 紙袋・化粧箱", customer: "C002", assignee: "U02", kind: "pack", scale: 2.6, priceFactor: 1.01, status: aiDraft, daysAgo: 11, ai: true},
	{no: "0398", title: "定期便用 配送箱リニューアル", customer: "C004", assignee: "U02", kind: "pack", scale: 2.2, priceFactor: .92, status: aiDraft, daysAgo: 12, ai: true},
	{no: "0397", title: "郊外店 レジカウンター・棚入替", customer: "C005", assignee: "U03", kind: "shop", scale: 1.2, priceFactor: 1.02, status: approved, daysAgo: 14, ai: true},
	{no: "0396", title: "コワーキングスペース 什器計画", customer: "C008", assignee: "U01", kind: "office", scale: 1.5, priceFactor: 1.02, status: pending, daysAgo: 16, ai: true},
	{no: "0395", title: "既存店改装 陳列棚・カウンター入替", customer: "C006", assignee: "U03", kind: "shop", scale: 1.6, priceFactor: 1.05, status: sent, daysAgo: 18, ai: true},
	{no: "0394", title: "採用説明会 移動式ブース製作", customer: "C001", assignee: "U02", kind: "booth", scale: .5, priceFactor: 1.01, status: aiDraft, daysAgo: 21, ai: true},
	{no: "0393", title: "会員向けノベルティ 化粧箱製作", customer: "C002", assignee: "U01", kind: "pack", scale: 1, priceFactor: 1.04, status: approved, daysAgo: 24, ai: true},
	{no: "0392", title: "新棟会議室 テーブル・収納導入", customer: "C003", assignee: "U03", kind: "office", scale: .7, priceFactor: 1.01, status: draft, daysAgo: 25, ai: true},
	{no: "0391", title: "催事用 組立式陳列什器", customer: "C005", assignee: "U02", kind: "shop", scale: .8, priceFactor: 1.03, status: sent, daysAgo: 27, ai: true},
}

const lastSeedNumber = 418

func seedEstimates(c *Catalog, now time.Time) []domain.Estimate {
	names := make(map[string]string, len(customers))
	for _, v := range customers {
		names[v.ID] = v.Name
	}
	out := make([]domain.Estimate, 0, len(seedRows))
	for i, r := range seedRows {
		t, _ := c.Template(r.kind)
		who, _ := c.Assignee(r.assignee)
		family, _, _ := strings.Cut(who.Name, " ")
		// 時刻も少しずつずらし、更新日時の並びが番号順だけで決まらないようにする。
		updated := now.AddDate(0, 0, -r.daysAgo).Add(-time.Duration(i*37%300) * time.Minute)

		e := domain.Estimate{
			ID: "EST-2026-" + r.no, Title: r.title,
			CustomerID: r.customer, CustomerName: names[r.customer], AssigneeID: who.ID, AssigneeName: who.Name,
			Kind: r.kind, Status: r.status,
			IssueDate: updated.Format(time.DateOnly), ValidUntil: updated.AddDate(0, 0, 30).Format(time.DateOnly),
			Categories: t.Categories, SpecDocument: t.Document, SimilarCases: t.Cases,
			Version: 1, UpdatedAt: updated, Scale: r.scale,
		}
		for n, it := range t.Items {
			if it.Origin != OriginTemplate {
				continue
			}
			l := it.Line(fmt.Sprintf("L%02d", n+1), r.scale, t.Document)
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
		if r.status.Locked() {
			seedApprovals(&e, r)
		}
		if r.rejected != "" {
			by := e.Route.Steps[1]
			e.Rejection = &domain.Rejection{Role: by.Role, Person: by.Person, At: updated, Comment: r.rejected}
		}
		out = append(out, e.Clone())
	}
	return out
}

// seedApprovals は、いまのステータスに至るまでの申請・承認・提出の記録を作る。
func seedApprovals(e *domain.Estimate, r seedRow) {
	// Recalc は申請後のルートを作らないので、ここで組み立てる。
	e.Route = domain.NewRoute(e.Approval, e.AssigneeName)
	approvals := r.approvals
	if r.status != pending {
		approvals = len(e.Route.Steps) - 1
	}
	if e.Approval.RequiresReason {
		e.ExceptionReason = "短納期対応と資材価格の改定分を踏まえた単価のため。"
	}
	// 最後の出来事が更新日時になるよう、3時間おきにさかのぼって並べる。
	events := approvals
	if r.status == sent {
		events++
	}
	at := func(n int) time.Time { return e.UpdatedAt.Add(-time.Duration(events-n) * 3 * time.Hour) }
	e.Route.Submit(at(0), e.ExceptionReason)
	comments := []string{"明細と根拠を確認しました。", "条件を了承します。次回は早めに相談してください。"}
	for n := range approvals {
		e.Route.Advance(at(n+1), comments[n])
	}
	if r.status == sent {
		e.SentAt = &e.UpdatedAt
	}
}
