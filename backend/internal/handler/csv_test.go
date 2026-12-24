package handler

import (
	"bytes"
	"encoding/csv"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"estimateflow/internal/domain"
)

// readCSV は BOM と CRLF を確かめてから、見出しを除いた行を返す。
func readCSV(t *testing.T, body []byte) [][]string {
	t.Helper()
	rest, ok := bytes.CutPrefix(body, []byte{0xEF, 0xBB, 0xBF})
	if !ok {
		t.Fatalf("先頭に BOM がない: % x", body[:min(3, len(body))])
	}
	if n := bytes.Count(rest, []byte("\n")); n == 0 || n != bytes.Count(rest, []byte("\r\n")) || !bytes.HasSuffix(rest, []byte("\r\n")) {
		t.Error("改行が CRLF にそろっていない")
	}
	rows, err := csv.NewReader(bytes.NewReader(rest)).ReadAll() // 列数の不ぞろいもここで見つかる
	if err != nil {
		t.Fatal(err)
	}
	if rows[0][0] != "見積番号" || len(rows[0]) != len(csvHeader) {
		t.Errorf("見出し = %v", rows[0])
	}
	return rows[1:]
}

func TestExportCSV(t *testing.T) {
	h := newServer(t)
	get := func(query string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/estimates/export.csv"+query, nil))
		return rec
	}

	rec := get("")
	if ct := rec.Header().Get("Content-Type"); rec.Code != 200 || ct != "text/csv; charset=utf-8" {
		t.Fatalf("応答 = %d %s", rec.Code, ct)
	}
	name := url.PathEscape("見積一覧_" + time.Now().In(jst).Format("20060102") + ".csv")
	if cd := rec.Header().Get("Content-Disposition"); !strings.HasPrefix(cd, "attachment; ") || !strings.HasSuffix(cd, "filename*=UTF-8''"+name) {
		t.Errorf("Content-Disposition = %s", cd)
	}
	if !strings.HasPrefix(rec.Header().Get("Server-Timing"), "app;dur=") {
		t.Error("Server-Timing がない")
	}

	// 一覧を全件取ったときと、同じ見積が同じ順に並ぶ。ページの指定は結果を変えない。
	for _, q := range []string{
		"", "status=approved", "assignee=U01&sort=-subtotal", "q=%E4%BB%80%E5%99%A8&sort=margin",
		"minAmount=1000000&maxAmount=5000000&sort=id", "q=none",
	} {
		_, list := do(t, h, "GET", "/api/estimates?perPage=100&"+q, "")
		var want, got []string
		for _, it := range list["items"].([]any) {
			want = append(want, it.(map[string]any)["id"].(string))
		}
		for _, row := range readCSV(t, get("?page=2&perPage=5&"+q).Body.Bytes()) {
			got = append(got, row[0])
		}
		if strings.Join(got, ",") != strings.Join(want, ",") {
			t.Errorf("%q: CSV %v, 一覧 %v", q, got, want)
		}
	}

	for _, q := range []string{"?status=x", "?sort=name", "?minAmount=x", "?minAmount=2&maxAmount=1"} {
		if rec, body := do(t, h, "GET", "/api/estimates/export.csv"+q, ""); rec.Code != 422 || body["error"].(map[string]any)["code"] != "validation_failed" {
			t.Errorf("%s = %d %v", q, rec.Code, body)
		}
	}
}

func TestEstimatesCSVRow(t *testing.T) {
	margin := -0.05
	body, err := estimatesCSV([]domain.Estimate{{
		ID: "EST-1", Title: "=HYPERLINK(\"https://example.com\",\"a\")", CustomerName: "A, \"B\" 商会", AssigneeName: "青木 はな",
		Status: domain.StatusSent, IssueDate: "2026-04-01", ValidUntil: "2026-04-30",
		Totals:    domain.Totals{Subtotal: 1000, Tax: 100, Total: 1100, Margin: &margin},
		Lines:     make([]domain.Line, 2),
		UpdatedAt: time.Date(2026, 4, 1, 15, 30, 0, 0, time.UTC),
	}, {ID: "EST-2", Status: domain.StatusDraft}})
	if err != nil {
		t.Fatal(err)
	}
	rows := readCSV(t, body)
	want := "EST-1|'=HYPERLINK(\"https://example.com\",\"a\")|A, \"B\" 商会|青木 はな|顧客提出済|2026-04-01|2026-04-30|1000|100|1100|-5.0%|2|2026-04-02 00:30"
	if got := strings.Join(rows[0], "|"); got != want {
		t.Errorf("行 = %s\nwant %s", got, want)
	}
	if rows[1][10] != "" {
		t.Errorf("粗利率を計算できない見積 = %q", rows[1][10])
	}
}

func TestCSVTextNeutralizesFormulas(t *testing.T) {
	for _, s := range []string{"=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1", "\n=1", "\tabc", " =1", "　=1", "＝1", "＋1", "－1", "＠A"} {
		if got := csvText(s); got != "'"+s {
			t.Errorf("csvText(%q) = %q", s, got)
		}
	}
	for _, s := range []string{"", " ", "什器一式", "A=B", "5-3階", "EST-2026-0418", "2026-04-01"} {
		if got := csvText(s); got != s {
			t.Errorf("csvText(%q) = %q", s, got)
		}
	}
}
