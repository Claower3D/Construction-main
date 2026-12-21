package handlers

import (
	"encoding/json"
	"testing"
)

func TestPlanProjectStairsAndBasement(t *testing.T) {
	raw := `{"name":"Дом","floorHeight":3,"slab":0.2,"floors":[
	 {"id":"b","name":"Подвал","kind":"basement","height":2.6,"walls":[],"openings":[],
	  "stairs":[{"id":"s1","type":"l","x":1,"y":2,"angle":90,"width":1,"tread":0.28,"turn":"left","gap":0.1}],
	  "voids":[{"id":"v1","x0":0,"y0":0,"x1":1,"y1":1}],"junk":1},
	 {"id":"f","name":"1 этаж","walls":[],"openings":[]}]}`
	var p planProject
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		t.Fatal(err)
	}
	if msg := p.validate(); msg != "" {
		t.Fatalf("valid project rejected: %s", msg)
	}
	out, _ := json.Marshal(p)
	var back planProject
	_ = json.Unmarshal(out, &back)
	b := back.Floors[0]
	if b.Kind != "basement" || b.Height == nil || *b.Height != 2.6 || len(b.Stairs) != 1 || b.Stairs[0].Type != "l" || len(b.Voids) != 1 {
		t.Fatalf("stairs/basement lost on save: %s", out)
	}
	if back.Floors[1].Kind != "floor" || back.Floors[1].Height != nil || back.Floors[1].Stairs == nil {
		t.Fatalf("defaults wrong: %s", out)
	}

	bad := []string{
		`{"name":"x","floorHeight":3,"slab":0.2,"floors":[{"id":"a","kind":"floor"},{"id":"b","kind":"basement"}]}`,
		`{"name":"x","floorHeight":3,"slab":0.2,"floors":[{"id":"a","height":40}]}`,
		`{"name":"x","floorHeight":3,"slab":0.2,"floors":[{"id":"a","stairs":[{"id":"s","type":"rocket","turn":"left","width":1,"tread":0.28}]}]}`,
		`{"name":"x","floorHeight":3,"slab":0.2,"floors":[{"id":"a","stairs":[{"id":"s","type":"spiral","turn":"left","width":2,"tread":0.28}]}]}`,
		`{"name":"x","floorHeight":3,"slab":0.2,"floors":[{"id":"a","voids":[{"id":"v","x0":0,"y0":0,"x1":0.05,"y1":1}]}]}`,
	}
	for i, r := range bad {
		var q planProject
		_ = json.Unmarshal([]byte(r), &q)
		if q.validate() == "" {
			t.Errorf("case %d accepted: %s", i, r)
		}
	}
}
