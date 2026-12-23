package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"estimateflow/internal/service"
	"estimateflow/internal/store"
)

const origin = "http://localhost:3000"

func newServer(t *testing.T) http.Handler {
	t.Helper()
	return New(service.New(store.NewMemory(time.Now), time.Now), slog.New(slog.NewTextHandler(io.Discard, nil)), []string{origin})
}

func do(t *testing.T, h http.Handler, method, path, body string, header ...string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var out map[string]any
	if rec.Body.Len() > 0 {
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("%s %s: JSONではない応答: %q", method, path, rec.Body.String())
		}
	}
	return rec, out
}

func TestStatusCodes(t *testing.T) {
	h := newServer(t)
	tests := []struct {
		name, method, path, body string
		status                   int
		code                     string // エラーのとき error.code
	}{
		{"health", "GET", "/api/health", "", 200, ""},
		{"masters", "GET", "/api/masters", "", 200, ""},
		{"一覧", "GET", "/api/estimates?q=%E4%BB%80%E5%99%A8&status=ai_draft", "", 200, ""},
		{"一覧の不正なステータス", "GET", "/api/estimates?status=x", "", 422, "validation_failed"},
		{"詳細", "GET", "/api/estimates/EST-2026-0418", "", 200, ""},
		{"存在しない見積", "GET", "/api/estimates/none", "", 404, "not_found"},
		{"一覧の詳細条件", "GET", "/api/estimates?page=2&perPage=5&minAmount=1000000&maxAmount=5000000&assignee=U01&sort=-subtotal", "", 200, ""},
		{"数値でないページ", "GET", "/api/estimates?page=x", "", 422, "validation_failed"},
		{"0件ずつ", "GET", "/api/estimates?perPage=0", "", 422, "validation_failed"},
		{"ダッシュボード", "GET", "/api/dashboard", "", 200, ""},
		{"ルートの事前確認", "POST", "/api/estimates/EST-2026-0418/approval-preview", `{"lines":[]}`, 200, ""},
		{"承認", "POST", "/api/estimates/EST-2026-0408/approve", `{"version":1}`, 200, ""},
		{"古い版での承認", "POST", "/api/estimates/EST-2026-0408/approve", `{"version":1}`, 409, "version_conflict"},
		{"コメントなしの差戻し", "POST", "/api/estimates/EST-2026-0403/reject", `{"version":1}`, 422, "validation_failed"},
		{"差戻し", "POST", "/api/estimates/EST-2026-0403/reject", `{"version":1,"comment":"要再検討"}`, 200, ""},
		{"承認前の顧客提出", "POST", "/api/estimates/EST-2026-0396/mark-sent", `{"version":1}`, 409, "invalid_state"},
		{"顧客提出", "POST", "/api/estimates/EST-2026-0415/mark-sent", `{"version":1}`, 200, ""},
		{"存在しないAPI", "GET", "/api/unknown", "", 404, "not_found"},
		{"メソッド違い", "DELETE", "/api/estimates/EST-2026-0418", "", 405, "method_not_allowed"},
		{"新規作成", "POST", "/api/estimates", `{"title":"新規","customerId":"C001","assigneeId":"U01","kind":"office","issueDate":"2026-04-01","validUntil":"2026-04-30"}`, 201, ""},
		{"新規作成の入力不足", "POST", "/api/estimates", `{}`, 422, "validation_failed"},
		{"壊れたJSON", "PUT", "/api/estimates/EST-2026-0418", `{`, 400, "invalid_json"},
		{"未知の項目", "POST", "/api/estimates", `{"amount":1}`, 400, "invalid_json"},
		{"余分なデータ", "POST", "/api/estimates", `{}{}`, 400, "invalid_json"},
		{"古い版での保存", "PUT", "/api/estimates/EST-2026-0418", `{"version":99}`, 409, "version_conflict"},
		{"AI提案", "POST", "/api/estimates/EST-2026-0418/ai-suggest", `{"action":"adjust_margin","targetMargin":0.3}`, 200, ""},
		{"AIの不正なaction", "POST", "/api/estimates/EST-2026-0418/ai-suggest", `{"action":"x"}`, 422, "validation_failed"},
		{"承認待ちへのAI提案", "POST", "/api/estimates/EST-2026-0417/ai-suggest", `{"action":"extract_pdf"}`, 409, "invalid_state"},
		{"取り下げ", "POST", "/api/estimates/EST-2026-0417/withdraw", `{"version":1}`, 200, ""},
		{"古い版での取り下げ", "POST", "/api/estimates/EST-2026-0408/withdraw", `{"version":1}`, 409, "version_conflict"},
		{"本文のない取り下げ", "POST", "/api/estimates/EST-2026-0396/withdraw", "", 415, "unsupported_media_type"},
		{"取引先の一覧", "GET", "/api/masters/clients?q=%E3%81%82%E3%81%8A%E3%81%B0", "", 200, ""},
		{"取引先の登録", "POST", "/api/masters/clients", `{"name":"株式会社ミホン","kana":"みほん"}`, 201, ""},
		{"取引先の登録の入力不足", "POST", "/api/masters/clients", `{"name":" "}`, 422, "validation_failed"},
		{"取引先1件", "GET", "/api/masters/clients/C009", "", 200, ""},
		{"取引先の変更", "PUT", "/api/masters/clients/C009", `{"version":1,"name":"株式会社ミホン商会","kana":"みほんしょうかい"}`, 200, ""},
		{"古い版での取引先の変更", "PUT", "/api/masters/clients/C009", `{"version":1,"name":"x","kana":""}`, 409, "version_conflict"},
		{"存在しない取引先の変更", "PUT", "/api/masters/clients/C999", `{"version":1,"name":"x","kana":""}`, 404, "not_found"},
		{"使用中の取引先の削除", "DELETE", "/api/masters/clients/C001?version=1", "", 409, "in_use"},
		{"古い版での取引先の削除", "DELETE", "/api/masters/clients/C009?version=1", "", 409, "version_conflict"},
		{"版のない取引先の削除", "DELETE", "/api/masters/clients/C009", "", 409, "version_conflict"},
		{"数値でない版での削除", "DELETE", "/api/masters/clients/C009?version=x", "", 422, "validation_failed"},
		{"取引先の削除", "DELETE", "/api/masters/clients/C009?version=2", "", 200, ""},
		{"削除済みの取引先", "GET", "/api/masters/clients/C009", "", 404, "not_found"},
		{"商品の一覧", "GET", "/api/masters/items?kind=office", "", 200, ""},
		{"商品の一覧の不正な種別", "GET", "/api/masters/items?kind=x", "", 422, "validation_failed"},
		{"商品の登録", "POST", "/api/masters/items", `{"kind":"office","category":0,"name":"集音パネル","spec":"","unit":"枚","unitCost":0,"unitPrice":9800}`, 201, ""},
		{"商品の登録の入力不足", "POST", "/api/masters/items", `{}`, 422, "validation_failed"},
		{"商品1件", "GET", "/api/masters/items/P050", "", 200, ""},
		{"商品の変更", "PUT", "/api/masters/items/P050", `{"version":1,"kind":"shop","category":1,"name":"集音パネル","spec":"白","unit":"枚","unitCost":5000,"unitPrice":9800}`, 200, ""},
		{"古い版での商品の変更", "PUT", "/api/masters/items/P050", `{"version":1}`, 409, "version_conflict"},
		{"使用中の商品の削除", "DELETE", "/api/masters/items/office-01?version=1", "", 409, "in_use"},
		{"商品の削除", "DELETE", "/api/masters/items/P050?version=2", "", 200, ""},
		{"存在しない商品の削除", "DELETE", "/api/masters/items/P050?version=2", "", 404, "not_found"},
		{"初期化", "POST", "/api/demo/reset", "", 200, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec, body := do(t, h, tt.method, tt.path, tt.body)
			if rec.Code != tt.status {
				t.Fatalf("status = %d, want %d: %s", rec.Code, tt.status, rec.Body)
			}
			if tt.code != "" {
				if got := body["error"].(map[string]any)["code"]; got != tt.code {
					t.Errorf("code = %v, want %s", got, tt.code)
				}
			}
			if !strings.HasPrefix(rec.Header().Get("Server-Timing"), "app;dur=") {
				t.Error("Server-Timing がない")
			}
		})
	}
}

func TestSubmitRequiresExceptionReason(t *testing.T) {
	h := newServer(t)
	const path = "/api/estimates/EST-2026-0398/submit" // 粗利率23.7%
	rec, body := do(t, h, "POST", path, `{"version":1}`)
	if rec.Code != 422 {
		t.Fatalf("status = %d", rec.Code)
	}
	e := body["error"].(map[string]any)
	v := e["violations"].([]any)[0].(map[string]any)
	f := e["fields"].([]any)[0].(map[string]any)
	if e["code"] != "exception_reason_required" || v["rule"] != "margin_below_threshold" || f["field"] != "exceptionReason" {
		t.Errorf("error = %v", e)
	}
	rec, body = do(t, h, "POST", path, `{"version":1,"exceptionReason":"継続取引のため"}`)
	if rec.Code != 200 || body["status"] != "pending_approval" || body["exceptionReason"] != "継続取引のため" {
		t.Errorf("申請結果 = %d %v", rec.Code, body["status"])
	}
}

func TestContentTypeAndSize(t *testing.T) {
	h := newServer(t)
	rec, _ := do(t, h, "POST", "/api/estimates", `{}`, "Content-Type", "text/plain")
	if rec.Code != http.StatusUnsupportedMediaType {
		t.Errorf("status = %d", rec.Code)
	}
	rec, _ = do(t, h, "POST", "/api/estimates", `{"title":"`+strings.Repeat("a", maxBody)+`"}`)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("status = %d", rec.Code)
	}
}

func TestCORS(t *testing.T) {
	h := newServer(t)
	rec, _ := do(t, h, "OPTIONS", "/api/estimates/EST-2026-0418", "", "Origin", origin, "Access-Control-Request-Method", "PUT")
	if rec.Code != http.StatusNoContent || rec.Header().Get("Access-Control-Allow-Origin") != origin || !strings.Contains(rec.Header().Get("Access-Control-Allow-Methods"), "PUT, DELETE") {
		t.Errorf("preflight = %d %v", rec.Code, rec.Header())
	}
	rec, _ = do(t, h, "GET", "/api/health", "", "Origin", origin)
	if rec.Header().Get("Access-Control-Allow-Origin") != origin {
		t.Error("許可したオリジンに応答ヘッダーがない")
	}
	rec, _ = do(t, h, "GET", "/api/health", "", "Origin", "https://evil.example")
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("許可していないオリジンに応答ヘッダーを付けている")
	}
}

// 公開デモの上限は、画面にそのまま出せる文言つきの4xxで返す。
func TestDemoLimits(t *testing.T) {
	h := newServer(t)
	const body = `{"title":"新規","customerId":"C001","assigneeId":"U01","kind":"office","issueDate":"2026-04-01","validUntil":"2026-04-30"}`
	rec, out := do(t, h, "POST", "/api/estimates", body)
	for rec.Code == http.StatusCreated {
		rec, out = do(t, h, "POST", "/api/estimates", body)
	}
	e := out["error"].(map[string]any)
	if rec.Code != http.StatusConflict || e["code"] != "limit_reached" || !strings.Contains(e["message"].(string), "50件まで") {
		t.Errorf("件数の上限 = %d %v", rec.Code, e)
	}

	lines := func(n int) string {
		out := make([]string, n)
		for i := range out {
			out[i] = fmt.Sprintf(`{"id":"n%d","name":"品目","quantity":1,"unit":"式","unitCost":50,"unitPrice":100,"source":{"kind":"manual"}}`, i)
		}
		return strings.Join(out, ",")
	}
	const save = `{"version":1,"title":"件名","customerId":"C001","assigneeId":"U01","status":"draft","issueDate":"2026-04-01","validUntil":"2026-04-30","lines":[%s]}`
	rec, out = do(t, h, "PUT", "/api/estimates/EST-2026-0418", fmt.Sprintf(save, lines(101)))
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), "明細は100行まで") {
		t.Errorf("101行の保存 = %d %v", rec.Code, out)
	}
	if rec, _ = do(t, h, "PUT", "/api/estimates/EST-2026-0418", fmt.Sprintf(save, lines(100))); rec.Code != http.StatusOK {
		t.Errorf("100行の保存 = %d %s", rec.Code, rec.Body)
	}
}
