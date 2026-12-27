package handlers

import (
	"encoding/json"
	"testing"
	"time"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

func TestParseMoney(t *testing.T) {
	cases := map[string]float64{
		"1 500 000 ₸":       1500000,
		"от 200 до 300 тыс": 200000,
		"2.5 млн":           2500000,
		"2,5 млн ₸":         2500000,
		"":                  0,
		"по договорённости": 0,
		"450000":            450000,
	}
	for in, want := range cases {
		if got := parseMoney(in); got != want {
			t.Errorf("parseMoney(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestLeadBucket(t *testing.T) {
	cases := map[string]string{
		"": "new", "Новые": "new", "Отказ": "lost", "Успешно": "won", "Закрыта": "won",
		"Дожим": "push", "pending_executor": "push", "В работе": "work",
		"Отчёт по объекту": "work", "У аналитика": "work",
	}
	for in, want := range cases {
		if got := leadBucket(in); got != want {
			t.Errorf("leadBucket(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestBuildLeadsConversion(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	ev := func(status, budget, by string, closeDays int) *models.CRMEvent {
		return &models.CRMEvent{Status: models.FlexString(status), Budget: models.FlexString(budget), Date: "2026-11-20",
			CreatedBy: models.FlexString(by), CreatedAt: now, UpdatedAt: now.AddDate(0, 0, closeDays)}
	}
	b := buildLeads([]*models.CRMEvent{
		ev("Закрыта", "1 000 000", "u1", 4),
		ev("Успешно", "500 000", "u1", 2),
		ev("Отказ", "300 000", "u2", 0),
		ev("В работе", "200 000", "u2", 0),
	}, map[string]string{"u1": "Айгерим"})
	if b.Total != 4 || b.Buckets["won"] != 2 || b.Conversion != 50 || b.WinRate != 66.7 {
		t.Fatalf("конверсия посчитана неверно: %+v", b)
	}
	if b.WonSum != 1500000 || b.PipelineSum != 200000 || b.AvgCloseDays != 3 {
		t.Fatalf("суммы/срок неверны: won=%v pipe=%v days=%v", b.WonSum, b.PipelineSum, b.AvgCloseDays)
	}
	if b.ByManager[0].Name != "Айгерим" || b.ByManager[0].Won != 2 {
		t.Fatalf("менеджер не подписан именем: %+v", b.ByManager)
	}
}

func TestBuildHoursUnionDaysAndRestDay(t *testing.T) {
	p := vipProject{RestDay: 0, Brigades: []vipBrigade{{ID: "b1", Name: "Монтажники", Members: []string{"a", "b", "c"}}},
		Works: []vipWork{
			// пн 7 — сб 12 декабря 2026: 6 рабочих дней (вс не входит)
			{ID: "w1", Start: "2026-12-07", End: "2026-12-12", Status: "done", BrigadeID: "b1", FactStart: "2026-12-07", FactEnd: "2026-12-09"},
			// пересекается с первой работой — дни бригады не удваиваются
			{ID: "w2", Start: "2026-12-10", End: "2026-12-14", Status: "progress", BrigadeID: "b1", FactStart: "2026-12-10"},
			{ID: "w3", Start: "2026-12-01", End: "2026-12-02", Status: "plan"},
		}}
	b := buildHours([]vipView{{ID: "p1", Name: "Завод", P: p}}, "2026-12-11")
	o := b.Objects[0]
	br := o.Brigades[0]
	// план: 7–12 и 14 декабря = 7 дней (13-е воскресенье); 7 × 3 × 8 = 168
	if br.PlanDays != 7 || br.PlanHours != 168 {
		t.Fatalf("план: дней %d часов %v", br.PlanDays, br.PlanHours)
	}
	// факт: 7–9 и 10–11 (сегодня) = 5 дней × 3 × 8 = 120
	if br.FactDays != 5 || br.FactHours != 120 {
		t.Fatalf("факт: дней %d часов %v", br.FactDays, br.FactHours)
	}
	if o.NoBrigade != 1 || o.Overdue != 1 || o.Done != 1 {
		t.Fatalf("счётчики объекта: %+v", o)
	}
}

func TestBuildMaterialsAggregates(t *testing.T) {
	orders := []*database.AnalystOrder{
		{ID: 1, Title: "Склад", EstimateItems: []models.EstimateItem{{Name: "Бетон М350", Unit: "м³", Qty: 10, Price: 25000}, {Name: "Арматура", Unit: "т", Qty: 1, Sum: 380000}}},
		{ID: 2, Title: "Цех", EstimateItems: []models.EstimateItem{{Name: "бетон  м350", Unit: "м³", Qty: 5, Price: 26000}}},
	}
	b := buildMaterials(orders)
	if b.Positions != 2 || b.Lines != 3 || b.Total != 250000+380000+130000 {
		t.Fatalf("материалы: %+v", b)
	}
	if b.Items[0].Name != "Арматура" || b.Items[1].Qty != 15 || b.Items[1].Orders != 2 {
		t.Fatalf("сводка по позициям: %+v", b.Items)
	}
}

func TestCloseoutsAndGaps(t *testing.T) {
	report := func(v interface{}) map[string]json.RawMessage {
		raw, _ := json.Marshal(v)
		return map[string]json.RawMessage{"closeReport": raw}
	}
	full := map[string]interface{}{
		"materials": []map[string]interface{}{{"name": "Бетон", "unit": "м³", "qty": 4, "price": 25000}},
		"equipment": []map[string]interface{}{{"name": "Автокран", "plate": "123 ABC 09", "hours": 6}},
		"people":    []map[string]interface{}{{"name": "Ержан", "role": "сварщик", "hours": 16}, {"name": "Данияр", "hours": 8}},
	}
	partial := map[string]interface{}{
		"materials": []map[string]interface{}{},
		"equipment": []map[string]interface{}{{"name": "Экскаватор", "hours": 0}},
		"people":    []map[string]interface{}{{"name": "Ержан", "hours": 0}},
	}
	b := buildCloseouts([]*models.CRMEvent{
		{ID: "d1", Title: "Монтаж", Status: "Закрыта", Extra: report(full)},
		{ID: "d2", Title: "Фасад", Status: "У аналитика", Extra: report(partial)},
		{ID: "d3", Title: "Кровля", Status: "Отчёт по объекту"},
		{ID: "d4", Title: "Обычная", Status: "В работе"},
	})
	if len(b.Deals) != 3 || b.Stages["closed"] != 1 || b.Stages["analyst"] != 1 || b.Stages["report"] != 1 {
		t.Fatalf("этапы: %+v", b.Stages)
	}
	if b.Deals[0].ID != "d2" || len(b.Deals[0].Gaps) != 4 {
		t.Fatalf("первой должна идти заявка у аналитика с 4 пробелами: %+v", b.Deals[0])
	}
	var closed closeDeal
	for _, d := range b.Deals {
		if d.ID == "d1" {
			closed = d
		}
	}
	if len(closed.Gaps) != 0 || closed.ManHours != 24 || closed.MachHours != 6 || closed.Materials != 100000 || closed.People != 2 {
		t.Fatalf("закрытая заявка: %+v", closed)
	}
	if b.People[0].Name != "Ержан" || b.People[0].Hours != 16 || b.People[0].Deals != 2 {
		t.Fatalf("люди: %+v", b.People)
	}
	if b.Equipment[0].Plate != "123 ABC 09" || b.Equipment[0].Hours != 6 {
		t.Fatalf("техника: %+v", b.Equipment)
	}
}

func TestDealCloseRights(t *testing.T) {
	for role, want := range map[string]bool{"analyst": true, "admin": true, "manager": false, "engineer": false, "executor": false} {
		if canCloseDeal(role) != want {
			t.Errorf("canCloseDeal(%s) != %v", role, want)
		}
	}
	if !isClosedDeal("Закрыта") || isClosedDeal("У аналитика") || isClosedDeal("Успешно") {
		t.Fatal("isClosedDeal")
	}
	if !crmSeesAll("u_x", "analyst") {
		t.Fatal("аналитик должен видеть все сделки")
	}
}
