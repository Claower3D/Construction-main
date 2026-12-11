package handlers

import (
	"encoding/json"
	"testing"
)

func TestVipWorksToCRMOnlyOursSortedByDate(t *testing.T) {
	p := &vipProject{
		Name: "Завод Qaragandy Power Silicon", Address: "г. Караганда",
		Companies: []vipCompany{{ID: "own", Name: "ИП QAZGOST"}, {ID: "dhhi", Name: "Китайцы"}},
		Brigades:  []vipBrigade{{ID: "b1", Name: "Сварщики", Members: []string{"a", "b"}}},
		Works: []vipWork{
			{ID: "w3", Title: "Монтаж ферм", Start: "2026-10-25", End: "2026-10-29", Status: "done", BrigadeID: "b1", Cost: 1500000},
			{ID: "w1", Title: "Подготовительные работы", Start: "2026-10-18", End: "2026-10-19", Status: "done", Company: "own"},
			{ID: "w2", Title: "Чужая работа", Start: "2026-10-01", End: "2026-10-02", Company: "dhhi"},
			{ID: "w4", Title: "Мобилизация", Start: "2026-10-18", End: "2026-10-18", Status: "plan"},
			{ID: "w5", Title: "Без даты"},
		},
	}
	evts := vipWorksToCRM("p1", p)
	if len(evts) != 3 {
		t.Fatalf("ждали 3 наши работы с датой, получили %d", len(evts))
	}
	ids := []string{string(evts[0].ID), string(evts[1].ID), string(evts[2].ID)}
	if ids[0] != "vip-p1-w4" || ids[1] != "vip-p1-w1" || ids[2] != "vip-p1-w3" {
		t.Fatalf("порядок по датам: %v", ids)
	}
	last := evts[2]
	var end, brigade string
	_ = json.Unmarshal(last.Extra["dateEnd"], &end)
	_ = json.Unmarshal(last.Extra["brigade"], &brigade)
	if last.Status != "Успешно" || end != "2026-10-29" || brigade != "Сварщики" || last.Budget != "1500000 ₸" || last.Location != "г. Караганда" {
		t.Fatalf("поля карточки: %+v end=%s brigade=%s", last, end, brigade)
	}
	if _, ok := evts[0].Extra["dateEnd"]; ok {
		t.Fatal("у однодневной работы не должно быть даты окончания")
	}
	if evts[0].Status != "Запланировано" {
		t.Fatalf("статус плана: %s", evts[0].Status)
	}
}
