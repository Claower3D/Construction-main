package handlers

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"sort"
	"strings"

	"qazgost-ai/backend/pkg/database"
)

// Завод в кабинете аналитика: GET /api/v1/analytics/factory
//
// Это тот же проект, что ведут в модуле «Строительство зданий и сооружений», но в урезанном виде:
// график работ, компании, бригады и файлы. ИИН и телефоны работников, реквизиты заказчика и
// подрядчика, счёт — сюда не попадают: полный проект по-прежнему открыт только администратору и менеджеру.

const factoryProjectName = "Qaragandy Power Silicon"

type factoryBrigade struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	People    int      `json:"people"`
	Members   []string `json:"members"`   // «ФИО — должность», без ИИН и телефона
	Equipment []string `json:"equipment"` // «название · госномер»
}

type factoryWork struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Place     string  `json:"place"`
	Volume    string  `json:"volume"`
	Start     string  `json:"start"`
	End       string  `json:"end"`
	Status    string  `json:"status"`
	BrigadeID string  `json:"brigadeId"`
	Company   string  `json:"company"`
	Note      string  `json:"note"`
	Check     string  `json:"check"`
	FactStart string  `json:"factStart"`
	FactEnd   string  `json:"factEnd"`
	Kind      string  `json:"kind"`
	Cost      float64 `json:"cost"`
	Paid      float64 `json:"paid"`
	Photos    int     `json:"photos"`
	Videos    int     `json:"videos"`
}

type factoryFile struct {
	Type    string `json:"type"` // doc | photo | video
	Title   string `json:"title"`
	Kind    string `json:"kind"` // для документа: смета, акт, договор…
	URL     string `json:"url"`
	Name    string `json:"name"`
	Size    int64  `json:"size"`
	Date    string `json:"date"`
	AddedAt string `json:"addedAt"`
	AddedBy string `json:"addedBy"`
	Work    string `json:"work"` // к какой работе приложено фото или видео
	WorkID  string `json:"workId"`
}

type factoryView struct {
	ID        string           `json:"id"`
	Name      string           `json:"name"`
	Object    string           `json:"object"`
	Address   string           `json:"address"`
	StartDate string           `json:"startDate"`
	EndDate   string           `json:"endDate"`
	UpdatedAt string           `json:"updatedAt"`
	Version   int              `json:"version"`
	Budget    float64          `json:"budget"`
	RestDay   int              `json:"restDay"`
	Staff     int              `json:"staff"`
	Machines  int              `json:"machines"`
	Companies []vipCompany     `json:"companies"`
	Brigades  []factoryBrigade `json:"brigades"`
	Works     []factoryWork    `json:"works"`
	Files     []factoryFile    `json:"files"`
	FilesAll  int              `json:"filesAll"`
}

const factoryFilesLimit = 80

// buildFactory собирает вид проекта для аналитика. Берём только перечисленные поля —
// всё остальное (ИИН, телефоны, банк, счёт) в ответ не попадает по построению.
func buildFactory(id, name, updatedAt string, p vipProject) factoryView {
	v := factoryView{
		ID: id, Name: name, Object: p.Object, Address: p.Address, StartDate: p.StartDate, EndDate: p.EndDate,
		UpdatedAt: updatedAt, Budget: p.Budget, RestDay: p.RestDay, Staff: len(p.Staff), Machines: len(p.Equipment),
		Companies: p.Companies, Brigades: []factoryBrigade{}, Works: []factoryWork{}, Files: []factoryFile{},
	}
	if v.Name == "" {
		v.Name = p.Name
	}
	if v.Companies == nil {
		v.Companies = []vipCompany{}
	}

	person := map[string]string{}
	for _, s := range p.Staff {
		label := strings.TrimSpace(s.Name)
		if label == "" {
			continue
		}
		if role := strings.TrimSpace(s.Role); role != "" {
			label += " — " + role
		}
		person[s.ID] = label
	}
	machine := map[string]string{}
	for _, m := range p.Equipment {
		label := strings.TrimSpace(m.Name)
		if label == "" {
			continue
		}
		if plate := strings.TrimSpace(m.Plate); plate != "" {
			label += " · " + plate
		}
		machine[m.ID] = label
	}
	for _, b := range p.Brigades {
		fb := factoryBrigade{ID: b.ID, Name: b.Name, People: len(b.Members), Members: []string{}, Equipment: []string{}}
		for _, m := range b.Members {
			if label, ok := person[m]; ok {
				fb.Members = append(fb.Members, label)
			}
		}
		for _, e := range b.Equipment {
			if label, ok := machine[e]; ok {
				fb.Equipment = append(fb.Equipment, label)
			}
		}
		v.Brigades = append(v.Brigades, fb)
	}

	for _, d := range p.Docs {
		v.Files = append(v.Files, factoryFile{Type: "doc", Title: d.Title, Kind: d.Kind, URL: d.URL, Name: d.Name, Size: d.Size, Date: d.Date, AddedAt: d.AddedAt, AddedBy: d.AddedBy})
	}
	for _, w := range p.Works {
		fw := factoryWork{
			ID: w.ID, Title: w.Title, Place: w.Place, Volume: w.Volume, Start: w.Start, End: w.End, Status: w.Status,
			BrigadeID: w.BrigadeID, Company: w.Company, Note: w.Note, Check: w.Check, FactStart: w.FactStart, FactEnd: w.FactEnd,
			Kind: w.Kind, Cost: w.Cost, Paid: w.Paid,
		}
		for _, m := range w.Media {
			kind := "photo"
			if m.Kind == "video" {
				kind = "video"
				fw.Videos++
			} else {
				fw.Photos++
			}
			v.Files = append(v.Files, factoryFile{Type: kind, Title: m.Caption, URL: m.URL, Name: m.Name, Size: m.Size, Date: m.Date, AddedAt: m.AddedAt, AddedBy: m.AddedBy, Work: w.Title, WorkID: w.ID})
		}
		v.Works = append(v.Works, fw)
	}

	// свежие файлы первыми: по времени загрузки, а где его нет — по дате съёмки
	when := func(f factoryFile) string {
		if f.AddedAt != "" {
			return f.AddedAt
		}
		return f.Date
	}
	sort.SliceStable(v.Files, func(i, j int) bool { return when(v.Files[i]) > when(v.Files[j]) })
	v.FilesAll = len(v.Files)
	if len(v.Files) > factoryFilesLimit {
		v.Files = v.Files[:factoryFilesLimit]
	}
	return v
}

// Factory — GET /api/v1/analytics/factory[?id=…] (аналитик и администратор; наблюдатель — чтение).
// Без id отдаёт завод Qaragandy Power Silicon.
func (h *AnalystHandler) Factory(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPatch {
		h.moveFactoryWorks(w, r)
		return
	}
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
		return
	}
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	if id == "" {
		found, err := database.FindVipProjectByName(factoryProjectName)
		if err != nil {
			writeError(w, http.StatusNotFound, "Проект завода не найден")
			return
		}
		id = found.ID
	} else if !vipIDRe.MatchString(id) {
		writeError(w, http.StatusBadRequest, "Некорректный номер проекта")
		return
	}
	p, err := database.GetVipProject(id)
	if errors.Is(err, database.ErrNotFound) {
		writeError(w, http.StatusNotFound, "Проект не найден")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось прочитать проект")
		return
	}
	var doc vipProject
	if len(p.Data) > 0 {
		if err := json.Unmarshal(p.Data, &doc); err != nil {
			writeError(w, http.StatusInternalServerError, "Проект повреждён")
			return
		}
	}
	v := buildFactory(p.ID, p.Name, p.UpdatedAt, doc)
	v.Version = p.Version
	writeJSON(w, http.StatusOK, v)
}

// factoryMove — новые плановые даты одной работы
type factoryMove struct {
	ID    string `json:"id"`
	Start string `json:"start"`
	End   string `json:"end"`
}

// applyFactoryMoves меняет в документе проекта только плановые даты названных работ; остальное остаётся как было.
// Возвращает новый документ и список «работа: было → стало» для журнала.
func applyFactoryMoves(data []byte, moves []factoryMove) ([]byte, []string, string) {
	if len(moves) == 0 || len(moves) > 200 {
		return nil, nil, "Нужно от 1 до 200 работ"
	}
	want := map[string]factoryMove{}
	for _, m := range moves {
		if !vipIDRe.MatchString(m.ID) || !vipDateRe.MatchString(m.Start) || !vipDateRe.MatchString(m.End) || m.End < m.Start {
			return nil, nil, "Некорректные даты работы"
		}
		if _, ok := parseDay(m.Start); !ok {
			return nil, nil, "Некорректные даты работы"
		}
		if _, ok := parseDay(m.End); !ok {
			return nil, nil, "Некорректные даты работы"
		}
		want[m.ID] = m
	}
	var doc map[string]any
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, nil, "Проект повреждён"
	}
	works, _ := doc["works"].([]any)
	changed := []string{}
	for _, raw := range works {
		w, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		id, _ := w["id"].(string)
		m, ok := want[id]
		if !ok {
			continue
		}
		delete(want, id)
		oldStart, _ := w["start"].(string)
		oldEnd, _ := w["end"].(string)
		if oldStart == m.Start && oldEnd == m.End {
			continue
		}
		title, _ := w["title"].(string)
		w["start"], w["end"] = m.Start, m.End
		changed = append(changed, title+": "+oldStart+"–"+oldEnd+" → "+m.Start+"–"+m.End)
	}
	if len(want) > 0 {
		return nil, nil, "Работа не найдена: возможно, её удалили из графика"
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return nil, nil, "Не удалось сохранить проект"
	}
	return out, changed, ""
}

// moveFactoryWorks — PATCH /api/v1/analytics/factory {id, works:[{id,start,end}]}: перенос работ на шкале кабинета.
// Меняются только плановые даты; правка попадает в журнал действий. Наблюдателю запись закрыта.
func (h *AnalystHandler) moveFactoryWorks(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID    string        `json:"id"`
		Works []factoryMove `json:"works"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10)).Decode(&body); err != nil || !vipIDRe.MatchString(body.ID) {
		writeError(w, http.StatusBadRequest, "Некорректный запрос")
		return
	}
	uid, _ := currentUser(r)
	for attempt := 0; attempt < 3; attempt++ { // проект могли сохранить между чтением и записью — повторяем на свежей версии
		p, err := database.GetVipProject(body.ID)
		if errors.Is(err, database.ErrNotFound) {
			writeError(w, http.StatusNotFound, "Проект не найден")
			return
		}
		if err != nil {
			writeError(w, http.StatusServiceUnavailable, "Проект временно недоступен")
			return
		}
		out, changed, msg := applyFactoryMoves(p.Data, body.Works)
		if msg != "" {
			writeError(w, http.StatusBadRequest, msg)
			return
		}
		if len(changed) > 0 {
			version := p.Version
			p.Data = out
			err = database.UpdateVipProject(p, version)
			if errors.Is(err, database.ErrVersionConflict) {
				continue
			}
			if err != nil {
				writeError(w, http.StatusServiceUnavailable, "Не удалось сохранить график, попробуйте позже")
				return
			}
			if database.IsVipCRMSync(p.ID) {
				if _, _, err := syncVipProjectToCRM(p.ID, p.Data); err != nil {
					log.Printf("[CRM] перенос работ проекта %s: %v", p.ID, err)
				}
			}
			note := strings.Join(changed, "; ")
			if len([]rune(note)) > 900 {
				note = string([]rune(note)[:900]) + "…"
			}
			database.AddAudit(uid, "", "vip_works_move", p.ID, "Кабинет аналитика, перенос работ: "+note)
		}
		var doc vipProject
		if err := json.Unmarshal(p.Data, &doc); err != nil {
			writeError(w, http.StatusInternalServerError, "Проект повреждён")
			return
		}
		v := buildFactory(p.ID, p.Name, p.UpdatedAt, doc)
		v.Version = p.Version
		writeJSON(w, http.StatusOK, v)
		return
	}
	writeError(w, http.StatusConflict, "График сейчас правят с другого устройства — повторите перенос")
}
