package domain

import (
	"slices"
	"time"
)

// StepState は承認ルートの1段階の状態。
type StepState string

const (
	StepDone    StepState = "done"    // 完了
	StepCurrent StepState = "current" // いまここで止まっている
	StepWaiting StepState = "waiting" // 未着手
)

// 承認ルートの段階。
const (
	StepRequest   = "request"   // 申請
	StepManager   = "manager"   // 一次承認
	StepException = "exception" // 例外承認
)

// Step は承認ルートの1段階。At と Comment は完了した段階だけが持つ。
type Step struct {
	Key     string     `json:"key"`
	Label   string     `json:"label"`
	Role    string     `json:"role"`
	Person  string     `json:"person"`
	State   StepState  `json:"state"`
	At      *time.Time `json:"at"`
	Comment string     `json:"comment"`
}

// Route は承認ルート。申請前は「いま申請したらこうなる」という予定を表す。
type Route struct {
	Exception bool   `json:"exception"` // 例外承認の段階を含むか
	Steps     []Step `json:"steps"`
}

// Rejection は差戻しの記録。申請した人が、誰に何を言われたかを見て直せるように残す。
type Rejection struct {
	Role    string    `json:"role"`
	Person  string    `json:"person"`
	At      time.Time `json:"at"`
	Comment string    `json:"comment"`
}

// NewRoute は承認条件からルートを決める。
//
// 通常は営業課長までの2段階。粗利率か過去最高単価のルールに触れるときだけ事業部長を加える。
// 全件を部長まで上げると承認が滞り、課長だけにすると採算の例外を部門として判断できないため。
func NewRoute(a Approval, requester string) Route {
	r := Route{Exception: a.RequiresReason, Steps: []Step{
		{Key: StepRequest, Label: "申請", Role: "営業担当", Person: requester, State: StepWaiting},
		{Key: StepManager, Label: "一次承認", Role: "営業課長", Person: "佐藤 健一", State: StepWaiting},
	}}
	if r.Exception {
		r.Steps = append(r.Steps, Step{Key: StepException, Label: "例外承認", Role: "事業部長", Person: "高橋 誠", State: StepWaiting})
	}
	return r
}

// CurrentIndex は止まっている段階の位置。申請前と承認完了後は -1。
func (r Route) CurrentIndex() int {
	return slices.IndexFunc(r.Steps, func(s Step) bool { return s.State == StepCurrent })
}

// Submit は申請を記録し、最初の承認者へ回す。
func (r *Route) Submit(at time.Time, comment string) {
	r.Steps[0].State = StepCurrent
	r.Advance(at, comment)
}

// Advance はいまの段階を完了にして次へ回す。最後の段階を終えたら true を返す。
func (r *Route) Advance(at time.Time, comment string) (finished bool) {
	i := r.CurrentIndex()
	if i < 0 {
		return false
	}
	s := &r.Steps[i]
	s.State, s.At, s.Comment = StepDone, &at, comment
	if i+1 == len(r.Steps) {
		return true
	}
	r.Steps[i+1].State = StepCurrent
	return false
}
