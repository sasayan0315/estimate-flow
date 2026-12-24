// Package handler はHTTPの入出力だけを受け持つ。業務判断は service に任せる。
package handler

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"estimateflow/internal/domain"
	"estimateflow/internal/service"
)

const maxBody = 1 << 20 // 1MiB

// Handler はAPIの各エンドポイントを持つ。
type Handler struct {
	svc     *service.Service
	started time.Time
}

// New はルーティングとミドルウェアを組み立てる。
// 外側から 計時 → CORS → panic回復 → 404/405のJSON化 の順。回復を CORS の内側に置くので、
// 500 でも CORS ヘッダーが付き、画面はエラーの中身を読める。
func New(svc *service.Service, log *slog.Logger, origins []string) http.Handler {
	h := &Handler{svc: svc, started: time.Now()}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", h.health)
	mux.HandleFunc("GET /api/masters", h.masters)
	mux.HandleFunc("GET /api/masters/clients", h.customers)
	mux.HandleFunc("POST /api/masters/clients", onCreate("/api/masters/clients/", svc.CreateCustomer, domain.Customer.Key))
	mux.HandleFunc("GET /api/masters/clients/{id}", onGet(svc.Customer))
	mux.HandleFunc("PUT /api/masters/clients/{id}", onResource(svc.UpdateCustomer))
	mux.HandleFunc("DELETE /api/masters/clients/{id}", onDelete(svc.DeleteCustomer))
	mux.HandleFunc("GET /api/masters/items", h.products)
	mux.HandleFunc("POST /api/masters/items", onCreate("/api/masters/items/", svc.CreateProduct, domain.Product.Key))
	mux.HandleFunc("GET /api/masters/items/{id}", onGet(svc.Product))
	mux.HandleFunc("PUT /api/masters/items/{id}", onResource(svc.UpdateProduct))
	mux.HandleFunc("DELETE /api/masters/items/{id}", onDelete(svc.DeleteProduct))
	mux.HandleFunc("GET /api/dashboard", h.dashboard)
	mux.HandleFunc("GET /api/estimates", h.list)
	mux.HandleFunc("POST /api/estimates", onCreate("/api/estimates/", svc.Create, func(e domain.Estimate) string { return e.ID }))
	mux.HandleFunc("GET /api/estimates/export.csv", h.exportCSV) // {id} より具体的なので、こちらが先に選ばれる
	mux.HandleFunc("GET /api/estimates/{id}", onGet(svc.Get))
	mux.HandleFunc("PUT /api/estimates/{id}", onResource(svc.Save))
	mux.HandleFunc("POST /api/estimates/{id}/ai-suggest", onResource(svc.Suggest))
	mux.HandleFunc("POST /api/estimates/{id}/submit", onResource(svc.Submit))
	mux.HandleFunc("POST /api/estimates/{id}/withdraw", onResource(svc.Withdraw))
	mux.HandleFunc("POST /api/estimates/{id}/approval-preview", onResource(svc.PreviewRoute))
	mux.HandleFunc("POST /api/estimates/{id}/approve", onResource(svc.Approve))
	mux.HandleFunc("POST /api/estimates/{id}/reject", onResource(svc.Reject))
	mux.HandleFunc("POST /api/estimates/{id}/mark-sent", onResource(svc.MarkSent))
	mux.HandleFunc("POST /api/demo/reset", h.reset)
	return timing(log, cors(origins, recoverer(log, jsonFallback(mux))))
}

func (h *Handler) health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "estimateflow", "uptimeSeconds": int(time.Since(h.started).Seconds())})
}

func (h *Handler) masters(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, h.svc.Masters())
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	q, err := listQuery(r.URL.Query())
	if err != nil {
		respond(w, 0, nil, err)
		return
	}
	res, err := h.svc.List(q)
	respond(w, http.StatusOK, res, err)
}

// listQuery はクエリ文字列を条件に変える。数値でない値は無視せず 422 にし、条件の打ち間違いに気づけるようにする。
func listQuery(v url.Values) (service.ListQuery, error) {
	q := service.ListQuery{Q: v.Get("q"), Status: domain.Status(v.Get("status")), Assignee: v.Get("assignee"), Sort: v.Get("sort")}
	var errs []domain.FieldError
	number := func(key string) *int64 {
		s := v.Get(key)
		if s == "" {
			return nil
		}
		n, err := strconv.ParseInt(s, 10, 64)
		// 0 は「指定なし」と区別がつかないため、件数とページでは 1 以上だけを受け付ける。
		if err != nil || n < 0 || (n == 0 && (key == "page" || key == "perPage")) {
			errs = append(errs, domain.FieldError{Field: key, Code: "invalid", Message: key + " は正の整数で指定してください"})
			return nil
		}
		return &n
	}
	q.MinAmount, q.MaxAmount = number("minAmount"), number("maxAmount")
	if n := number("page"); n != nil {
		q.Page = int(*n)
	}
	if n := number("perPage"); n != nil {
		q.PerPage = int(*n)
	}
	if len(errs) > 0 {
		return q, &service.ValidationError{Fields: errs}
	}
	return q, nil
}

func (h *Handler) dashboard(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, h.svc.Dashboard())
}

func (h *Handler) customers(w http.ResponseWriter, r *http.Request) {
	respond(w, http.StatusOK, h.svc.Customers(r.URL.Query().Get("q")), nil)
}

func (h *Handler) products(w http.ResponseWriter, r *http.Request) {
	res, err := h.svc.Products(r.URL.Query().Get("q"), r.URL.Query().Get("kind"))
	respond(w, http.StatusOK, res, err)
}

// onGet は1件を返すAPIに共通の入出力。
func onGet[Out any](op func(id string) (Out, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		res, err := op(r.PathValue("id"))
		respond(w, http.StatusOK, res, err)
	}
}

// onCreate は新しく1件を作るAPIに共通の入出力。base に番号を続けたものが、作ったデータの場所になる。
func onCreate[In, Out any](base string, op func(In) (Out, error), id func(Out) string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		in, ok := decode[In](w, r)
		if !ok {
			return
		}
		res, err := op(in)
		if err == nil {
			w.Header().Set("Location", base+id(res))
		}
		respond(w, http.StatusCreated, res, err)
	}
}

// onDelete は1件を削除するAPIに共通の入出力。
// 本文のある DELETE は途中のプロキシが本文を捨てることがあるため、版はクエリで受け取る。
func onDelete(op func(id string, version int) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		version := 0 // 付け忘れは、ほかの更新と同じく版の競合になる
		if v := r.URL.Query().Get("version"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				respond(w, 0, nil, &service.ValidationError{Fields: []domain.FieldError{{Field: "version", Code: "invalid", Message: "version は整数で指定してください"}}})
				return
			}
			version = n
		}
		respond(w, http.StatusOK, map[string]string{"id": id}, op(id, version))
	}
}

// onResource は、本文を受け取って見積やマスタ1件に操作を行うAPIに共通の入出力。
// JSONを読み、パスの id を添えて service を呼び、結果を返す。違いは op だけなので、操作ごとの関数は書かない。
func onResource[In, Out any](op func(id string, in In) (Out, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if in, ok := decode[In](w, r); ok {
			res, err := op(r.PathValue("id"), in)
			respond(w, http.StatusOK, res, err)
		}
	}
}

func (h *Handler) reset(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, h.svc.Reset())
}

// errorBody は全エラー共通の形。
type errorBody struct {
	Code       string              `json:"code"`
	Message    string              `json:"message"`
	Fields     []domain.FieldError `json:"fields,omitempty"`
	Violations []domain.Violation  `json:"violations,omitempty"`
}

// respond は service のエラーをHTTPステータスへ対応付ける唯一の場所。
//
//   - 422：内容の問題。入力を直すか、例外承認の理由を添えれば通る。
//   - 409：状態の問題。版の競合、申請済み、使用中、件数の上限など。
func respond(w http.ResponseWriter, status int, body any, err error) {
	if err == nil {
		writeJSON(w, status, body)
		return
	}
	var ve *service.ValidationError
	var re *service.ExceptionReasonRequiredError
	var ue *service.InUseError
	switch {
	case errors.As(err, &ve):
		writeError(w, http.StatusUnprocessableEntity, errorBody{Code: "validation_failed", Message: err.Error(), Fields: ve.Fields})
	case errors.As(err, &re):
		writeError(w, http.StatusUnprocessableEntity, errorBody{
			Code: "exception_reason_required", Message: err.Error(), Violations: re.Violations,
			Fields: []domain.FieldError{{Field: "exceptionReason", Code: "required", Message: err.Error()}},
		})
	case errors.As(err, &ue):
		writeError(w, http.StatusConflict, errorBody{Code: "in_use", Message: err.Error()})
	case errors.Is(err, service.ErrNotFound):
		writeError(w, http.StatusNotFound, errorBody{Code: "not_found", Message: err.Error()})
	case errors.Is(err, service.ErrVersionConflict):
		writeError(w, http.StatusConflict, errorBody{Code: "version_conflict", Message: err.Error()})
	case errors.Is(err, service.ErrLimitReached):
		writeError(w, http.StatusConflict, errorBody{Code: "limit_reached", Message: err.Error()})
	case errors.Is(err, service.ErrInvalidState):
		writeError(w, http.StatusConflict, errorBody{Code: "invalid_state", Message: err.Error()})
	default:
		slog.Error("unexpected error", "err", err)
		writeError(w, http.StatusInternalServerError, errorBody{Code: "internal", Message: "サーバーでエラーが発生しました"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Error("encode response", "err", err)
	}
}

func writeError(w http.ResponseWriter, status int, e errorBody) {
	writeJSON(w, status, map[string]errorBody{"error": e})
}

// decode はJSONを読み取る。未知の項目や余分なデータは400にする。
// 項目名の打ち間違いを黙って無視すると、保存できたように見えて値が消えるため。
func decode[T any](w http.ResponseWriter, r *http.Request) (T, bool) {
	var v T
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		writeError(w, http.StatusUnsupportedMediaType, errorBody{Code: "unsupported_media_type", Message: "Content-Typeはapplication/jsonで送ってください"})
		return v, false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
	dec.DisallowUnknownFields()
	err := dec.Decode(&v)
	if err == nil {
		if _, extra := dec.Token(); extra != io.EOF {
			err = errors.New("JSONの後ろに余分なデータがあります")
		}
	}
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, errorBody{Code: "too_large", Message: "リクエストが大きすぎます"})
			return v, false
		}
		writeError(w, http.StatusBadRequest, errorBody{Code: "invalid_json", Message: "JSONを読み取れません: " + err.Error()})
		return v, false
	}
	return v, true
}
