package handlers

import (
	"encoding/json"
	"log"
	"strconv"
	"strings"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Работы QazGost из графика VIP-объекта → карточки календаря CRM (по датам начала, с датой окончания).
// Наша компания в проекте — первая в списке компаний (или работы без компании).

var vipCRMStatus = map[string]string{
	"plan":     "Запланировано",
	"progress": "В работе",
	"done":     "Успешно",
	"hold":     "Приостановлено",
}

func ownCompanyID(p *vipProject) string {
	if len(p.Companies) > 0 {
		return p.Companies[0].ID
	}
	return ""
}

func rawJSON(v interface{}) json.RawMessage {
	b, _ := json.Marshal(v)
	return b
}

// vipWorksToCRM — карточки CRM для наших работ проекта, по порядку дат
func vipWorksToCRM(projectID string, p *vipProject) []*models.CRMEvent {
	own := ownCompanyID(p)
	ownName := "ИП QAZGOST"
	if len(p.Companies) > 0 && strings.TrimSpace(p.Companies[0].Name) != "" {
		ownName = p.Companies[0].Name
	}
	brigades := map[string]vipBrigade{}
	for _, b := range p.Brigades {
		brigades[b.ID] = b
	}
	object := strings.TrimSpace(p.Name)
	if object == "" {
		object = strings.TrimSpace(p.Object)
	}
	location := strings.TrimSpace(p.Address)
	if location == "" {
		location = strings.TrimSpace(p.Object)
	}
	client := strings.TrimSpace(p.Client.Name)
	if client == "" {
		client = object
	}
	out := []*models.CRMEvent{}
	for _, w := range p.Works {
		if w.Company != "" && w.Company != own {
			continue // работа другой компании на объекте
		}
		if !vipDateRe.MatchString(w.Start) || strings.TrimSpace(w.Title) == "" || w.ID == "" {
			continue
		}
		status := vipCRMStatus[w.Status]
		if status == "" {
			status = "Запланировано"
		}
		desc := []string{"Объект: " + object}
		if w.Place != "" {
			desc = append(desc, "Место: "+w.Place)
		}
		if w.Volume != "" {
			desc = append(desc, "Объём: "+w.Volume)
		}
		if w.Note != "" {
			desc = append(desc, w.Note)
		}
		extra := map[string]json.RawMessage{
			"source":       rawJSON("vip"),
			"vipProjectId": rawJSON(projectID),
			"vipWorkId":    rawJSON(w.ID),
			"company":      rawJSON(ownName),
		}
		if vipDateRe.MatchString(w.End) && w.End > w.Start {
			extra["dateEnd"] = rawJSON(w.End)
		}
		if b, ok := brigades[w.BrigadeID]; ok {
			extra["brigade"] = rawJSON(b.Name)
			extra["brigadeSize"] = rawJSON(len(b.Members))
		}
		if vipDateRe.MatchString(w.FactStart) {
			extra["factStart"] = rawJSON(w.FactStart)
		}
		if vipDateRe.MatchString(w.FactEnd) {
			extra["factEnd"] = rawJSON(w.FactEnd)
		}
		budget := ""
		if w.Cost > 0 {
			budget = strconv.FormatFloat(w.Cost, 'f', 0, 64) + " ₸"
		}
		out = append(out, &models.CRMEvent{
			ID:          models.FlexString(database.VipCRMPrefix(projectID) + w.ID),
			Date:        models.FlexString(w.Start),
			Title:       models.FlexString(w.Title),
			Status:      models.FlexString(status),
			Type:        "Завод",
			Role:        "executor",
			Time:        "08:00",
			Contractor:  models.FlexString(client),
			Location:    models.FlexString(location),
			Budget:      models.FlexString(budget),
			Description: models.FlexString(strings.Join(desc, "\n")),
			CreatedBy:   "system",
			Extra:       extra,
		})
	}
	// по датам: начало, потом окончание
	sortCRMByDate(out)
	return out
}

func sortCRMByDate(evts []*models.CRMEvent) {
	end := func(e *models.CRMEvent) string {
		var s string
		_ = json.Unmarshal(e.Extra["dateEnd"], &s)
		return s
	}
	for i := 1; i < len(evts); i++ {
		for j := i; j > 0; j-- {
			a, b := evts[j-1], evts[j]
			if a.Date < b.Date || (a.Date == b.Date && end(a) <= end(b)) {
				break
			}
			evts[j-1], evts[j] = b, a
		}
	}
}

// syncVipProjectToCRM переносит наши работы проекта в CRM (для проектов с включённым переносом)
func syncVipProjectToCRM(projectID string, data []byte) (int, int, error) {
	var doc vipProject
	if err := json.Unmarshal(data, &doc); err != nil {
		return 0, 0, err
	}
	return database.SyncVipCRMEvents(projectID, vipWorksToCRM(projectID, &doc))
}

// EnsureFactoryCRMSync — разовая правка: включает перенос для завода Qaragandy Power Silicon
// и сразу переносит все наши работы в CRM. Если проекта ещё нет — повторится при следующем запуске.
func EnsureFactoryCRMSync() {
	const fix = "vip_factory_crm_sync_2026_12_11"
	if database.DB == nil || database.FixApplied(fix) {
		return
	}
	p, err := database.FindVipProjectByName("Qaragandy Power Silicon")
	if err != nil {
		return
	}
	if err := database.EnableVipCRMSync(p.ID); err != nil {
		log.Printf("[CRM] перенос работ завода: %v", err)
		return
	}
	saved, removed, err := syncVipProjectToCRM(p.ID, p.Data)
	if err != nil {
		log.Printf("[CRM] перенос работ завода: %v", err)
		return
	}
	database.MarkFixApplied(fix)
	database.AddAudit("system", "system", "vip_crm_sync", p.ID, "Завод: работы QazGost перенесены в календарь CRM ("+strconv.Itoa(saved)+" карточек)")
	log.Printf("✅ [CRM] Работы завода в календаре CRM: %d (убрано %d)", saved, removed)
}
