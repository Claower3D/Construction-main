package services

import "testing"

func TestSmetaNormBook(t *testing.T) {
	book := SmetaNormBook(nil)
	if len(book.Rates) != len(smetaRateList) || len(book.Rates) < 100 {
		t.Fatalf("в книге должны быть все расценки: %d из %d", len(book.Rates), len(smetaRateList))
	}
	if len(book.Maps) != len(smetaOrder) {
		t.Fatalf("техкарт %d, ожидалось %d", len(book.Maps), len(smetaOrder))
	}
	tiered := 0
	for _, r := range book.Rates {
		if r.Key == "" || r.Name == "" || r.Unit == "" || r.Price <= 0 {
			t.Fatalf("пустая расценка: %+v", r)
		}
		if r.Tier != "" {
			tiered++
		}
	}
	if tiered == 0 {
		t.Fatal("позиции уровней «эконом/стандарт/премиум» должны быть подписаны")
	}
	if len(book.Complexes) != len(smetaComplexOrder) || book.Method == "" {
		t.Fatalf("в книге должны быть все комплексы и методика: %d", len(book.Complexes))
	}
	for _, c := range book.Complexes {
		if c.Title == "" || len(c.Parts) == 0 {
			t.Fatalf("пустой комплекс: %+v", c)
		}
	}
	for _, m := range book.Maps {
		if len(m.Stages) == 0 {
			t.Fatalf("%s: нет этапов", m.ID)
		}
	}
	var floors *NormMap
	empty := 0
	for i := range book.Maps {
		m := &book.Maps[i]
		if m.ID == "floors" {
			floors = m
		}
		if len(m.Lines) == 0 {
			empty++
		}
		for _, l := range m.Lines {
			if l.Qty <= 0 || l.Why == "" || len(l.Scenarios) == 0 {
				t.Fatalf("%s: строка без объёма, пояснения или сценария: %+v", m.ID, l)
			}
			if _, ok := smetaRates[l.Key]; !ok {
				t.Fatalf("%s: строка ссылается на неизвестную расценку %q", m.ID, l.Key)
			}
		}
	}
	if empty > 0 {
		t.Fatalf("техкарт без единой нормы: %d", empty)
	}
	if floors == nil {
		t.Fatal("нет техкарты «Полы»")
	}
	all3, cond := false, false
	for _, l := range floors.Lines {
		if len(l.Scenarios) == 3 {
			all3 = true
		}
		if l.Condition != "" {
			cond = true
		}
	}
	if !all3 {
		t.Fatal("общие строки должны быть отмечены во всех трёх сценариях")
	}
	hasOptions := false
	for _, p := range floors.Params {
		if len(p.Options) > 1 {
			hasOptions = true
		}
	}
	if hasOptions && !cond {
		t.Fatal("строки, которые включаются параметром, должны иметь условие")
	}
}
