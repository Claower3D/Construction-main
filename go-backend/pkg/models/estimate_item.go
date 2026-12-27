package models

import (
	"encoding/json"
	"math"
)

// UnmarshalJSON принимает позицию сметы и в именах сайта (qty, price, sum), и в именах мобильных
// приложений (quantity/volume, unit_price, total): раньше количество и сумма из приложения терялись.
func (it *EstimateItem) UnmarshalJSON(b []byte) error {
	type plain EstimateItem
	aux := struct {
		*plain
		Quantity  float64 `json:"quantity"`
		Volume    float64 `json:"volume"`
		UnitPrice float64 `json:"unit_price"`
		Total     float64 `json:"total"`
	}{plain: (*plain)(it)}
	if err := json.Unmarshal(b, &aux); err != nil {
		return err
	}
	first := func(cur, a, b float64) float64 {
		for _, v := range []float64{cur, a, b} {
			if v != 0 {
				return v
			}
		}
		return 0
	}
	it.Qty = first(it.Qty, aux.Quantity, aux.Volume)
	it.Price = first(it.Price, aux.UnitPrice, 0)
	it.Sum = first(it.Sum, aux.Total, math.Round(it.Qty*it.Price*100)/100)
	return nil
}
