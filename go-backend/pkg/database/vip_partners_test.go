package database

import (
	"encoding/json"
	"testing"
)

func TestMergePartnerWorksKeepsOwnAndAddsOnce(t *testing.T) {
	src := []byte(`{"name":"Завод","contractor":{"name":"ИП QAZGOST"},"budget":5,
	  "works":[{"id":"w1","title":"Своя","start":"2026-11-01","end":"2026-11-02","status":"done"},{"id":"dhhi1","title":"Совпал номер"}]}`)
	out, added, err := mergePartnerWorks(src, seedQaragandyDHHI, seedQaragandySvar4)
	if err != nil {
		t.Fatal(err)
	}
	if added != 68 {
		t.Fatalf("ожидали 68 работ подрядчиков, добавлено %d", added)
	}
	var doc struct {
		Budget    int              `json:"budget"`
		Companies []map[string]any `json:"companies"`
		Works     []map[string]any `json:"works"`
	}
	if err := json.Unmarshal(out, &doc); err != nil {
		t.Fatal(err)
	}
	if doc.Budget != 5 {
		t.Fatal("прочие поля проекта должны сохраняться")
	}
	if len(doc.Works) != 70 || doc.Works[0]["title"] != "Своя" {
		t.Fatalf("свои работы должны остаться на месте, всего работ %d", len(doc.Works))
	}
	if len(doc.Companies) != 3 || doc.Companies[0]["name"] != "ИП QAZGOST" || doc.Companies[1]["name"] != "Китайцы" || doc.Companies[2]["name"] != "4 Сварщика" {
		t.Fatalf("компании: %v", doc.Companies)
	}
	ids := map[string]bool{}
	for _, w := range doc.Works {
		id, _ := w["id"].(string)
		if ids[id] {
			t.Fatalf("номер работы повторился: %s", id)
		}
		ids[id] = true
	}
	// повторный запуск ничего не добавляет
	_, again, err := mergePartnerWorks(out, seedQaragandyDHHI, seedQaragandySvar4)
	if err != nil || again != 0 {
		t.Fatalf("повторно добавлено %d, ошибка %v", again, err)
	}
}
