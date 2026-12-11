package handlers

import (
	"encoding/json"
	"math"
	"sort"
	"strings"

	"qazgost-ai/backend/pkg/models"
)

// Учёт по сданной заявке (closeReport в карточке сделки).
// Исполнитель сдал работу → менеджер и инженер вносят материалы, технику и людей →
// инженер передаёт аналитику → аналитик дозаполняет пробелы и закрывает заявку.
// Те же правила проверки — в frontend/src/services/closeReport.js (reportGaps).

type crMaterial struct {
	Name  string  `json:"name"`
	Unit  string  `json:"unit"`
	Qty   float64 `json:"qty"`
	Price float64 `json:"price"`
}

type crMachine struct {
	Name   string  `json:"name"`
	Plate  string  `json:"plate"` // госномер
	Hours  float64 `json:"hours"`
	Driver string  `json:"driver"`
}

type crPerson struct {
	Name  string  `json:"name"`
	Role  string  `json:"role"`
	Hours float64 `json:"hours"`
}

type closeReport struct {
	Materials []crMaterial `json:"materials"`
	Equipment []crMachine  `json:"equipment"`
	People    []crPerson   `json:"people"`
	WorkDays  float64      `json:"workDays"`
	Note      string       `json:"note"`
	FilledBy  string       `json:"filledBy"`
	SentBy    string       `json:"sentBy"`
	ClosedBy  string       `json:"closedBy"`
	ClosedAt  string       `json:"closedAt"`
	Number    string       `json:"number"`
}

// dealStage — где заявка в цепочке закрытия: report | analyst | closed | ""
func dealStage(status string) string {
	s := strings.ToLower(status)
	switch {
	case strings.Contains(s, "закрыт"):
		return "closed"
	case strings.Contains(s, "аналитик"):
		return "analyst"
	case strings.Contains(s, "отчёт") || strings.Contains(s, "отчет"):
		return "report"
	}
	return ""
}

func blank(s string) bool { return strings.TrimSpace(s) == "" }

// reportGaps — чего не хватает в учёте, простыми словами
func reportGaps(r *closeReport) []string {
	gaps := []string{}
	if r == nil {
		return []string{"Учёт не заполнен"}
	}
	mats := 0
	for _, m := range r.Materials {
		if blank(m.Name) {
			continue
		}
		mats++
		if m.Qty <= 0 {
			gaps = append(gaps, "Материал «"+strings.TrimSpace(m.Name)+"»: нет количества")
		}
	}
	if mats == 0 {
		gaps = append(gaps, "Не указаны материалы")
	}
	for _, e := range r.Equipment {
		if blank(e.Name) && blank(e.Plate) {
			continue
		}
		name := strings.TrimSpace(e.Name)
		if name == "" {
			name = strings.TrimSpace(e.Plate)
		}
		if blank(e.Plate) {
			gaps = append(gaps, "Техника «"+name+"»: нет госномера")
		}
		if e.Hours <= 0 {
			gaps = append(gaps, "Техника «"+name+"»: нет часов")
		}
	}
	people := 0
	for _, p := range r.People {
		if blank(p.Name) && p.Hours <= 0 {
			continue
		}
		people++
		if blank(p.Name) {
			gaps = append(gaps, "Работник без имени")
		} else if p.Hours <= 0 {
			gaps = append(gaps, "«"+strings.TrimSpace(p.Name)+"»: нет часов")
		}
	}
	if people == 0 {
		gaps = append(gaps, "Не указано, кто работал")
	}
	return gaps
}

func extraReport(e *models.CRMEvent) *closeReport {
	raw, ok := e.Extra["closeReport"]
	if !ok || len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	r := &closeReport{}
	if json.Unmarshal(raw, r) != nil {
		return nil
	}
	return r
}

type closeDeal struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Status    string   `json:"status"`
	Stage     string   `json:"stage"`
	Location  string   `json:"location"`
	Date      string   `json:"date"`
	Budget    float64  `json:"budget"`
	Materials float64  `json:"materialsSum"`
	MachHours float64  `json:"equipmentHours"`
	Machines  int      `json:"equipment"`
	People    int      `json:"people"`
	ManHours  float64  `json:"manHours"`
	Gaps      []string `json:"gaps"`
	HasReport bool     `json:"hasReport"`
	ClosedBy  string   `json:"closedBy,omitempty"`
	ClosedAt  string   `json:"closedAt,omitempty"`
	Number    string   `json:"number,omitempty"`
}

type closeMachine struct {
	Plate string  `json:"plate"`
	Name  string  `json:"name"`
	Hours float64 `json:"hours"`
	Deals int     `json:"deals"`
}

type closePerson struct {
	Name  string  `json:"name"`
	Role  string  `json:"role"`
	Hours float64 `json:"hours"`
	Deals int     `json:"deals"`
}

type closeoutsBlock struct {
	Stages    map[string]int `json:"stages"` // report, analyst, closed
	Deals     []closeDeal    `json:"deals"`
	Materials []materialRow  `json:"materials"`
	Equipment []closeMachine `json:"equipment"`
	People    []closePerson  `json:"people"`
	MatSum    float64        `json:"materialsSum"`
	MachHours float64        `json:"equipmentHours"`
	ManHours  float64        `json:"manHours"`
}

func round2(v float64) float64 { return math.Round(v*100) / 100 }

func buildCloseouts(evts []*models.CRMEvent) closeoutsBlock {
	b := closeoutsBlock{Stages: map[string]int{"report": 0, "analyst": 0, "closed": 0}, Deals: []closeDeal{}}
	mats := map[string]*materialRow{}
	machs := map[string]*closeMachine{}
	people := map[string]*closePerson{}
	for _, e := range evts {
		stage := dealStage(string(e.Status))
		r := extraReport(e)
		if stage == "" && r == nil {
			continue
		}
		d := closeDeal{ID: string(e.ID), Title: string(e.Title), Status: string(e.Status), Stage: stage,
			Location: string(e.Location), Date: string(e.Date), Budget: parseMoney(string(e.Budget)), HasReport: r != nil}
		if stage != "" {
			b.Stages[stage]++
		}
		d.Gaps = reportGaps(r)
		if r != nil {
			d.ClosedBy, d.ClosedAt, d.Number = r.ClosedBy, r.ClosedAt, r.Number
			seenM := map[string]bool{}
			for _, m := range r.Materials {
				if blank(m.Name) {
					continue
				}
				sum := m.Qty * m.Price
				d.Materials += sum
				key := normName(m.Name) + "|" + normName(m.Unit)
				row := mats[key]
				if row == nil {
					row = &materialRow{Name: strings.TrimSpace(m.Name), Unit: strings.TrimSpace(m.Unit)}
					mats[key] = row
				}
				row.Qty += m.Qty
				row.Sum += sum
				if !seenM[key] {
					row.Orders++
					seenM[key] = true
				}
			}
			seenE := map[string]bool{}
			for _, m := range r.Equipment {
				if blank(m.Name) && blank(m.Plate) {
					continue
				}
				d.Machines++
				d.MachHours += m.Hours
				key := strings.ToUpper(strings.Join(strings.Fields(m.Plate), ""))
				if key == "" {
					key = "без номера: " + normName(m.Name)
				}
				row := machs[key]
				if row == nil {
					row = &closeMachine{Plate: strings.TrimSpace(m.Plate), Name: strings.TrimSpace(m.Name)}
					machs[key] = row
				}
				row.Hours += m.Hours
				if !seenE[key] {
					row.Deals++
					seenE[key] = true
				}
			}
			seenP := map[string]bool{}
			for _, p := range r.People {
				if blank(p.Name) && p.Hours <= 0 {
					continue
				}
				d.People++
				d.ManHours += p.Hours
				key := normName(p.Name)
				if key == "" {
					continue
				}
				row := people[key]
				if row == nil {
					row = &closePerson{Name: strings.TrimSpace(p.Name), Role: strings.TrimSpace(p.Role)}
					people[key] = row
				}
				row.Hours += p.Hours
				if !seenP[key] {
					row.Deals++
					seenP[key] = true
				}
			}
		}
		d.Materials, d.MachHours, d.ManHours = math.Round(d.Materials), round2(d.MachHours), round2(d.ManHours)
		b.MatSum += d.Materials
		b.MachHours += d.MachHours
		b.ManHours += d.ManHours
		b.Deals = append(b.Deals, d)
	}
	order := map[string]int{"analyst": 0, "report": 1, "closed": 2, "": 3}
	sort.SliceStable(b.Deals, func(i, j int) bool {
		if order[b.Deals[i].Stage] != order[b.Deals[j].Stage] {
			return order[b.Deals[i].Stage] < order[b.Deals[j].Stage]
		}
		return b.Deals[i].Date > b.Deals[j].Date
	})
	b.Materials = []materialRow{}
	for _, r := range mats {
		if r.Qty > 0 {
			r.Price = math.Round(r.Sum / r.Qty)
		}
		r.Qty = round2(r.Qty)
		b.Materials = append(b.Materials, *r)
	}
	sort.Slice(b.Materials, func(i, j int) bool { return b.Materials[i].Sum > b.Materials[j].Sum })
	b.Equipment = []closeMachine{}
	for _, r := range machs {
		r.Hours = round2(r.Hours)
		b.Equipment = append(b.Equipment, *r)
	}
	sort.Slice(b.Equipment, func(i, j int) bool { return b.Equipment[i].Hours > b.Equipment[j].Hours })
	b.People = []closePerson{}
	for _, r := range people {
		r.Hours = round2(r.Hours)
		b.People = append(b.People, *r)
	}
	sort.Slice(b.People, func(i, j int) bool { return b.People[i].Hours > b.People[j].Hours })
	b.MachHours, b.ManHours = round2(b.MachHours), round2(b.ManHours)
	return b
}
