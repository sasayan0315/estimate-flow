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

// InUseError は、見積で使われているマスタを削除しようとしたこと。
type InUseError struct {
	Label  string   // 取引先・商品
	UsedBy []string // 使っている見積の番号
}

func (e *InUseError) Error() string {
	example := e.UsedBy[0]
	if len(e.UsedBy) > 1 {
		example += "など"
	}
	return fmt.Sprintf("この%sは見積%d件（%s）で使われているため、削除できません", e.Label, len(e.UsedBy), example)
}

// notice は、種類（kind）は同じで文言だけが対象ごとに違うエラー。errors.Is には kind で一致する。
type notice struct {
	kind error
	msg  string
}

func (e *notice) Error() string { return e.msg }
func (e *notice) Unwrap() error { return e.kind }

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
