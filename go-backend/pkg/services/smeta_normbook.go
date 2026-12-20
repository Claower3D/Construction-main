package services

import (
	"fmt"
	"math"
	"sort"
	"strings"
)

// Книга сметчика: все расценки справочника и нормы расхода по техкартам в одном ответе.
// Нормы в техкартах заданы формулами от геометрии, поэтому показываются на эталонном
// объекте (NormRefGeo): объём на эталон, удельный расход на 1 м² и формула словами.

// NormRefGeo — эталонный объект: комната 4 × 5 м, высота 2,7 м, одна дверь и одно окно.
var NormRefGeo = SmetaGeo{Area: 20, Perimeter: 18, Height: 2.7, Doors: 1, Windows: 1}

type NormRate struct {
	SmetaRate
	Tier string `json:"tier,omitempty"` // в каких сценариях позиция подставляется: «эконом, стандарт»
}

type NormLine struct {
	Stage     string   `json:"stage"`
	Key       string   `json:"key"`
	Name      string   `json:"name"`
	Unit      string   `json:"unit"`
	Kind      string   `json:"kind"`
	Qty       float64  `json:"qty"`   // объём на эталонный объект
	PerM2     float64  `json:"perM2"` // удельный расход на 1 м² площади контура
	Price     float64  `json:"price"`
	Why       string   `json:"why"`
	Scenarios []string `json:"scenarios"`           // в каких сценариях строка есть
	Condition string   `json:"condition,omitempty"` // при каком значении параметра появляется
}

type NormStage struct {
	Name string  `json:"name"`
	Wait float64 `json:"wait,omitempty"` // технологический перерыв после этапа, дней
	Why  string  `json:"why,omitempty"`
}

type NormMap struct {
	ID          string       `json:"id"`
	Title       string       `json:"title"`
	Group       string       `json:"group"`
	Base        string       `json:"base"`
	Params      []SmetaParam `json:"params"`
	Stages      []NormStage  `json:"stages"`
	Scenarios   [3]string    `json:"scenarios"`   // состав «эконом / стандарт / премиум»
	Assumptions []string     `json:"assumptions"` // допущения расчёта на эталоне
	Lines       []NormLine   `json:"lines"`
}

type NormComplex struct {
	ID     string   `json:"id"`
	Title  string   `json:"title"`
	Parts  []string `json:"parts"`  // названия видов работ
	Preset []string `json:"preset"` // «Полы: Покрытие = 1» — параметры, которые комплекс задаёт сам
}

type NormBook struct {
	PriceDate string             `json:"priceDate"`
	BaseCity  string             `json:"baseCity"`
	Ref       SmetaGeo           `json:"ref"`
	Rates     []NormRate         `json:"rates"`
	Maps      []NormMap          `json:"maps"`
	Complexes []NormComplex      `json:"complexes"`
	Method    string             `json:"method"`
	Regions   map[string]float64 `json:"regions"`
	BaseItems int                `json:"baseItems"` // позиций в большой базе цен
}

var normTierNames = [3]string{"эконом", "стандарт", "премиум"}

// SmetaNormBook собирает книгу сметчика из справочника расценок и техкарт.
func SmetaNormBook(db *PriceDBService) NormBook {
	book := NormBook{PriceDate: SmetaPriceDate, BaseCity: "Алматы", Ref: NormRefGeo, Regions: SmetaRegions(db)}
	if db != nil {
		book.BaseItems = db.ExportCount()
	}

	tierOf := map[string]string{}
	for _, keys := range smetaTiers {
		for i, k := range keys {
			if prev, ok := tierOf[k]; !ok {
				tierOf[k] = normTierNames[i]
			} else if !strings.Contains(prev, normTierNames[i]) {
				tierOf[k] = prev + ", " + normTierNames[i]
			}
		}
	}
	for _, r := range smetaRateList {
		cur := smetaRates[r.Key] // с примечаниями о диапазоне цен
		book.Rates = append(book.Rates, NormRate{SmetaRate: cur, Tier: tierOf[r.Key]})
	}

	for _, id := range smetaOrder {
		tm := smetaTechMaps[id]
		if tm == nil {
			continue
		}
		nm := NormMap{ID: tm.ID, Title: tm.Title, Group: tm.Group, Base: tm.BaseLabel, Params: tm.Params, Scenarios: tm.Scenario, Stages: []NormStage{}, Assumptions: []string{}}
		for _, st := range tm.Stages {
			nm.Stages = append(nm.Stages, NormStage{Name: st.Name, Wait: st.Wait, Why: st.Why})
		}
		if nm.Params == nil {
			nm.Params = []SmetaParam{}
		}
		stageNo := map[string]int{}
		for i, s := range tm.Stages {
			stageNo[s.Name] = i
		}
		seen := map[string]int{}
		add := func(params map[string]float64, cond string) {
			res, err := CalcSmeta(SmetaRequest{Category: id, Geometry: NormRefGeo, Params: params, City: book.BaseCity, Mode: "fast"}, db)
			if err != nil {
				return
			}
			if cond == "" {
				nm.Assumptions = append(nm.Assumptions, res.Assumptions...)
				if book.Method == "" {
					book.Method = res.Method
				}
				for i := range res.Scenarios { // состав с учётом параметров по умолчанию
					if i < 3 && res.Scenarios[i].Note != "" {
						nm.Scenarios[i] = res.Scenarios[i].Note
					}
				}
			}
			for _, tier := range []int{1, 0, 2} { // сначала «Стандарт» — он задаёт порядок строк
				if tier >= len(res.Scenarios) {
					continue
				}
				for _, it := range res.Scenarios[tier].Items {
					sig := fmt.Sprintf("%s|%s|%.4f", it.Stage, it.Key, it.Qty)
					if i, ok := seen[sig]; ok {
						l := &nm.Lines[i]
						if l.Condition == cond && !hasString(l.Scenarios, normTierNames[tier]) {
							l.Scenarios = append(l.Scenarios, normTierNames[tier])
						}
						continue
					}
					seen[sig] = len(nm.Lines)
					nm.Lines = append(nm.Lines, NormLine{Stage: it.Stage, Key: it.Key, Name: it.Name, Unit: it.Unit, Kind: it.Kind, Qty: it.Qty,
						PerM2: math.Round(it.Qty/NormRefGeo.Area*10000) / 10000, Price: it.Price, Why: it.Why,
						Scenarios: []string{normTierNames[tier]}, Condition: cond})
				}
			}
		}
		add(nil, "")
		// строки, которые включаются выбором в параметрах (тип покрытия, «да/нет» и т. п.)
		for _, p := range tm.Params {
			for _, o := range p.Options {
				if o.Value == p.Default {
					continue
				}
				add(map[string]float64{p.Key: o.Value}, fmt.Sprintf("%s: %s", p.Label, o.Label))
			}
		}
		sort.SliceStable(nm.Lines, func(a, b int) bool {
			sa, oka := stageNo[nm.Lines[a].Stage]
			sb, okb := stageNo[nm.Lines[b].Stage]
			if !oka {
				sa = len(stageNo)
			}
			if !okb {
				sb = len(stageNo)
			}
			return sa < sb
		})
		book.Maps = append(book.Maps, nm)
	}
	for _, id := range smetaComplexOrder {
		c := smetaComplexes[id]
		nc := NormComplex{ID: id, Title: c.Title, Parts: []string{}, Preset: []string{}}
		for _, p := range c.Parts {
			title := p.Category
			tm := smetaTechMaps[p.Category]
			if tm != nil {
				title = tm.Title
			}
			nc.Parts = append(nc.Parts, title)
			keys := make([]string, 0, len(p.Params))
			for k := range p.Params {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			for _, k := range keys {
				label, val := k, f(p.Params[k])
				if tm != nil {
					for _, sp := range tm.Params {
						if sp.Key != k {
							continue
						}
						label = sp.Label
						for _, o := range sp.Options {
							if o.Value == p.Params[k] {
								val = o.Label
							}
						}
					}
				}
				nc.Preset = append(nc.Preset, fmt.Sprintf("%s — %s: %s", title, label, val))
			}
		}
		book.Complexes = append(book.Complexes, nc)
	}
	return book
}

func hasString(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

// ExportCount — сколько позиций большой базы уходит в выгрузку (без дублей).
func (s *PriceDBService) ExportCount() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for i := range s.items {
		if !s.items[i].dup {
			n++
		}
	}
	return n
}

// ExportEach отдаёт позиции большой базы по одной (без дублей), в порядке загрузки.
func (s *PriceDBService) ExportEach(fn func(PriceItem)) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.items {
		if !s.items[i].dup {
			fn(s.items[i])
		}
	}
}
