package handler

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"estimateflow/internal/domain"
)

// utf8BOM がないと、日本語版の Excel は CSV を Shift_JIS として開き、文字化けする。
const utf8BOM = "\xEF\xBB\xBF"

// jst は CSV に書く日時の時差。配備先のコンテナは UTC で動くため、サーバーの設定に頼らない。
var jst = time.FixedZone("JST", 9*60*60)

var csvHeader = []string{
	"見積番号", "案件名", "取引先", "担当者", "ステータス", "見積日", "有効期限",
	"見積金額（税抜）", "消費税", "見積金額（税込）", "粗利率", "明細数", "更新日時",
}

// exportCSV は一覧の条件に合う見積を、ページに分けず全件CSVで返す。
func (h *Handler) exportCSV(w http.ResponseWriter, r *http.Request) {
	v := r.URL.Query()
	// 一覧のURLをそのまま使えるよう、ページの指定は受け取っても無視する。
	v.Del("page")
	v.Del("perPage")
	q, err := listQuery(v)
	if err != nil {
		respond(w, 0, nil, err)
		return
	}
	estimates, err := h.svc.Export(q)
	if err != nil {
		respond(w, 0, nil, err)
		return
	}
	// 途中で失敗したとき、欠けたファイルを 200 で渡さないよう、書き終えてから送る。
	body, err := estimatesCSV(estimates)
	if err != nil {
		respond(w, 0, nil, err)
		return
	}
	day := time.Now().In(jst).Format("20060102")
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="estimates_%s.csv"; filename*=UTF-8''%s`,
		day, url.PathEscape("見積一覧_"+day+".csv")))
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if _, err := w.Write(body); err != nil {
		slog.Error("write csv", "err", err)
	}
}

// estimatesCSV は日本語版の Excel でそのまま開ける形（BOM付きUTF-8、改行はCRLF）にする。
func estimatesCSV(estimates []domain.Estimate) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(utf8BOM)
	cw := csv.NewWriter(&buf)
	cw.UseCRLF = true
	rows := [][]string{csvHeader}
	for _, e := range estimates {
		margin := ""
		if e.Totals.Margin != nil {
			margin = strconv.FormatFloat(*e.Totals.Margin*100, 'f', 1, 64) + "%"
		}
		rows = append(rows, []string{
			csvText(e.ID), csvText(e.Title), csvText(e.CustomerName), csvText(e.AssigneeName), e.Status.Label(),
			csvText(e.IssueDate), csvText(e.ValidUntil),
			// 数値の列には csvText を通さない。マイナスの粗利率まで文字列になり、集計できなくなる。
			strconv.FormatInt(e.Totals.Subtotal, 10), strconv.FormatInt(e.Totals.Tax, 10), strconv.FormatInt(e.Totals.Total, 10),
			margin, strconv.Itoa(len(e.Lines)), e.UpdatedAt.In(jst).Format("2006-01-02 15:04"),
		})
	}
	if err := cw.WriteAll(rows); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// csvText は利用者が入力した文字を、表計算ソフトに数式として実行させない（CSVインジェクション対策）。
//
// 先頭が = + - @ のセルは、開いただけで数式になり、外部への送信などに悪用できる。先頭に ' を付けると文字として扱われる。
// 全角の記号も、日本語版の Excel では数式とみなされることがある。タブと改行は、読み込むときに
// 取り除かれて次の文字が先頭になることがあるので、同じ扱いにする。先頭の空白も読み飛ばして判定する。
func csvText(s string) string {
	if t := strings.TrimLeft(s, " \u3000"); strings.IndexAny(t, "=+-@＝＋－＠\t\r\n") == 0 {
		return "'" + s
	}
	return s
}
