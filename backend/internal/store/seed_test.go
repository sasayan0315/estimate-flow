package store

import (
	"testing"
	"time"

	"estimateflow/internal/domain"
)

// 初期データは画面の見本でもある。ステータスと承認の記録が食い違っていないことを確かめる。
func TestSeedIsConsistent(t *testing.T) {
	items := NewMemory(time.Now).List()
	if len(items) != 28 {
		t.Errorf("件数 = %d", len(items))
	}
	byStatus := map[domain.Status]int{}
	routes := map[bool]int{}
	for _, e := range items {
		byStatus[e.Status]++
		current := e.Route.CurrentIndex()
		switch {
		case (e.Status == domain.StatusPending) != (current > 0):
			t.Errorf("%s: %s なのに現在の段階が %d", e.ID, e.Status, current)
		case e.Status == domain.StatusPending:
			routes[e.Route.Exception]++
		case (e.Status == domain.StatusSent) != (e.SentAt != nil):
			t.Errorf("%s: 提出日時がステータスと合わない", e.ID)
		}
		if e.Route.Exception != e.Approval.RequiresReason || (e.Status.Locked() && e.Route.Exception != (e.ExceptionReason != "")) {
			t.Errorf("%s: 例外ルートと承認条件が合わない", e.ID)
		}
	}
	for _, s := range domain.Statuses {
		if byStatus[s] < 5 {
			t.Errorf("%s が %d件しかない", s, byStatus[s])
		}
	}
	if routes[true] == 0 || routes[false] == 0 {
		t.Errorf("承認待ちに通常・例外の両方が要る: %v", routes)
	}
}
