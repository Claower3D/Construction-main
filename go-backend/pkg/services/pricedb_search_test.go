package services

import "testing"

func TestPriceDBSearchVariants(t *testing.T) {
	svc := &PriceDBService{
		itemByCode:   map[string]PriceItem{},
		categories:   map[string]int{},
		coefficients: map[string]float64{"default": 1.0},
		items: []PriceItem{
			{Code: "ks_15_9", Name: "Кольцо КС 15.9 (Ø1.5м)", Category: "jbi_blocks", Type: "material", Price: 28000, Unit: "шт"},
			{Code: "cement_m400_25", Name: "Цемент М400 (25кг)", Category: "brick_catalog", Type: "material", Price: 1600, Unit: "мешок"},
			{Code: "brick_m150", Name: "Кирпич керамический М150", Category: "brick_catalog", Type: "material", Price: 95, Unit: "шт"},
			{Code: "rebar_12", Name: "Арматура А500С d12", Category: "rebar_catalog", Type: "material", Price: 320000, Unit: "т"},
		},
	}
	svc.finalize()

	cases := []struct {
		name     string
		params   SearchParams
		wantCode string
	}{
		{"hyphenated KS-15", SearchParams{Type: "material", Query: "КС-15"}, "ks_15_9"},
		{"plural kirpichi", SearchParams{Type: "material", Query: "кирпичи"}, "brick_m150"},
		{"inflected cementa in mix cat", SearchParams{Type: "material", Query: "цемента", Category: "mix"}, "cement_m400_25"},
		{"inflected armatury in metal cat", SearchParams{Type: "material", Query: "арматуры", Category: "metal"}, "rebar_12"},
	}

	for _, tc := range cases {
		res := svc.Search(tc.params)
		if res.Filtered == 0 || res.Items[0].Code != tc.wantCode {
			t.Fatalf("%s: got filtered=%d items=%+v, want %s", tc.name, res.Filtered, res.Items, tc.wantCode)
		}
	}
}
