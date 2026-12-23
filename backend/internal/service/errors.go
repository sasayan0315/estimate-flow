package service

import (
	"errors"
	"fmt"

	"estimateflow/internal/domain"
	"estimateflow/internal/store"
)

// handler がHTTPステータスへ対応付ける、想定内の失敗。文言はそのまま画面に出る。
var (
	ErrNotFound        = errors.New("見積が見つかりません")
	ErrVersionConflict = errors.New("ほかの操作で見積が更新されています。読み込み直してください")
	ErrInvalidState    = errors.New("この操作は、いまのステータスでは実行できません")
	ErrLimitReached    = fmt.Errorf("見積は%d件までです。「デモ初期化」で初期状態に戻すと、また作成できます", store.MaxEstimates)
)

// ValidationError は入力検証エラー。画面が該当セルへ移動できるよう欄ごとに返す。
type ValidationError struct{ Fields []domain.FieldError }

func (e *ValidationError) Error() string { return "入力内容に誤りがあります" }

// ExceptionReasonRequiredError は例外承認の理由が必要なのに空だったことを表す。
type ExceptionReasonRequiredError struct{ Violations []domain.Violation }

func (e *ExceptionReasonRequiredError) Error() string {
	return "例外承認の理由を入力してください"
}

func invalid(field, code, msg string) error {
	return &ValidationError{Fields: []domain.FieldError{{Field: field, Code: code, Message: msg}}}
}
