package handlers

import (
	"encoding/json"
	"testing"
	"time"

	"qazgost-ai/backend/pkg/models"
)

func TestStaleDeals(t *testing.T) {
	today := time.Date(2026, 12, 19, 15, 0, 0, 0, time.UTC) // 90 дней назад — 20 сентября
	ev := func(id, status, date string, extra map[string]string) *models.CRMEvent {
		e := &models.CRMEvent{ID: models.FlexString(id), Status: models.FlexString(status), Date: models.FlexString(date), Extra: map[string]json.RawMessage{}}
		for k, v := range extra {
			raw, _ := json.Marshal(v)
			e.Extra[k] = raw
		}
		return e
	}
	evts := []*models.CRMEvent{
		ev("work-old", "В работе", "2026-06-01", nil),
		ev("push-old", "Дожим", "2026-09-19", nil),                                            // 91 день
		ev("edge-90", "В работе", "2026-09-20", nil),                                          // ровно 90 — рано
		ev("end-fresh", "В работе", "2026-05-01", map[string]string{"dateEnd": "2026-12-01"}), // срок по дате окончания
		ev("end-old", "Смета готова", "2026-12-01", map[string]string{"dateEnd": "2026-08-01"}),
		ev("new-none", "Новые", "2026-01-01", nil), // без инженера
		ev("new-eng", "Новые", "2026-01-01", map[string]string{"assignedEngineer": "Ержан"}),
		ev("lost", "Отказ", "2026-01-01", nil),
		ev("won", "Успешно", "2026-01-01", nil),
		ev("report", "Отчёт по объекту", "2026-01-01", nil),
		ev("analyst", "У аналитика", "2026-01-01", nil),
		ev("closed", "Закрыта", "2026-01-01", nil),
		ev("vip-fac1-k1", "В работе", "2026-01-01", nil), // работа завода из графика
		ev("no-date", "В работе", "", nil),
		ev("eng-old", "Инженер назначен", "2026-03-10T00:00:00Z", nil),
	}
	check := func(withNew bool, want []string) {
		got := []string{}
		for _, e := range staleDeals(evts, today, withNew) {
			got = append(got, string(e.ID))
		}
		if len(got) != len(want) {
			t.Fatalf("withNew=%v: выбрано %v, ожидали %v", withNew, got, want)
		}
		for i := range want {
			if got[i] != want[i] {
				t.Fatalf("withNew=%v: выбрано %v, ожидали %v", withNew, got, want)
			}
		}
	}
	check(false, []string{"work-old", "push-old", "end-old", "new-eng", "eng-old"})
	check(true, []string{"work-old", "push-old", "end-old", "new-none", "new-eng", "eng-old"})
}
