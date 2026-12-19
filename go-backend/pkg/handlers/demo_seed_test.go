package handlers

import (
	"encoding/json"
	"testing"
)

func TestDemoStudio(t *testing.T) {
	out, added, err := demoStudio([]byte(`{"v":1,"people":[{"id":"p1","name":"Свой"}],"sessions":[{"id":"s1"}],"tasks":[{"id":"t1"}],"workLinks":{"fw:a":"fw:b"}}`), "2026-12-19")
	if err != nil || !added {
		t.Fatalf("added=%v err=%v", added, err)
	}
	var doc struct {
		People    []map[string]any  `json:"people"`
		Sessions  []map[string]any  `json:"sessions"`
		Tasks     []map[string]any  `json:"tasks"`
		WorkLinks map[string]string `json:"workLinks"`
	}
	if err := json.Unmarshal(out, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.People) != 4 || len(doc.Sessions) != 9 || len(doc.Tasks) != 1 || doc.WorkLinks["fw:a"] != "fw:b" {
		t.Fatalf("люди %d, сессии %d, задачи %d", len(doc.People), len(doc.Sessions), len(doc.Tasks))
	}
	if doc.People[3]["name"] != "Тест 3" || doc.Sessions[2]["follows"] != "demo-s1" || doc.Sessions[2]["date"] != "2026-12-19" || doc.Sessions[2]["dealId"] != demoDealID {
		t.Errorf("тестовые записи: %v %v", doc.People[3], doc.Sessions[2])
	}
	if _, again, _ := demoStudio(out, "2026-12-20"); again {
		t.Error("второй раз добавлять не должно")
	}
	if out, added, err := demoStudio(nil, "2026-12-19"); err != nil || !added || len(out) == 0 {
		t.Errorf("пустой документ: added=%v err=%v", added, err)
	}
}
