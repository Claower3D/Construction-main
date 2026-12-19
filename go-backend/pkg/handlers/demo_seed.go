package handlers

import (
	"encoding/json"
	"log"
	"time"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Разовая правка по просьбе владельца (19.12.2026): тестовая заявка «Установка септика» в CRM и тестовый день
// в планере кабинета аналитика — исполнители «Тест 1–3» и связанные сессии. Те же сессии добавляет кнопка
// «Тестовый день» (frontend/src/analyst/planner.js, demoDay); убираются кнопкой «Убрать тестовые».

const demoDealID = "test-septic-1"

// demoStudio добавляет в документ кабинета тестовых исполнителей и сессии на дату day; false — они там уже есть
func demoStudio(data []byte, day string) ([]byte, bool, error) {
	doc := map[string]any{}
	if len(data) > 0 {
		if err := json.Unmarshal(data, &doc); err != nil {
			return nil, false, err
		}
	}
	people, _ := doc["people"].([]any)
	for _, p := range people {
		if m, ok := p.(map[string]any); ok && m["id"] == "demo-p1" {
			return nil, false, nil
		}
	}
	sessions, _ := doc["sessions"].([]any)
	for i, role := range []string{"бригада монтажа, 3 чел.", "экскаватор-погрузчик", "манипулятор 5 т"} {
		n := string(rune('1' + i))
		people = append(people, map[string]any{"id": "demo-p" + n, "name": "Тест " + n, "role": role, "group": "Тест"})
	}
	add := func(n, who, start, end, title, kind, state, follows string) {
		sessions = append(sessions, map[string]any{
			"id": "demo-s" + n, "title": title, "who": "demo-p" + who, "date": day, "dateEnd": "", "start": start, "end": end,
			"kind": kind, "state": state, "follows": follows, "dealId": demoDealID, "note": "Тестовая сессия: установка септика",
		})
	}
	add("1", "1", "08:30", "09:30", "Разметка площадки", "work", "done", "")
	add("2", "2", "09:30", "12:00", "Копка котлована", "work", "booked", "demo-s1")
	add("3", "3", "10:00", "11:30", "Доставка колец ЖБ", "site", "booked", "")
	add("4", "3", "12:00", "14:00", "Подача колец в котлован", "work", "booked", "demo-s2")
	add("5", "1", "12:00", "14:30", "Монтаж колец и днища", "work", "booked", "demo-s2")
	add("6", "1", "15:00", "16:30", "Обвязка и подключение труб", "work", "booked", "demo-s5")
	add("7", "2", "16:30", "18:00", "Обратная засыпка", "work", "booked", "demo-s6")
	add("8", "1", "18:00", "18:45", "Приёмка инженером", "review", "pencilled", "demo-s7")
	doc["v"], doc["people"], doc["sessions"] = 1, people, sessions
	out, err := json.Marshal(doc)
	return out, true, err
}

// EnsureTestSeptic — выполняется один раз при запуске сервера
func EnsureTestSeptic() {
	const fix = "test_septic_demo_2026_12_19"
	if database.DB == nil || database.FixApplied(fix) {
		return
	}
	local := time.Now().UTC().Add(5 * time.Hour) // время Казахстана
	day := local.Format("2006-01-02")
	raw := func(v any) json.RawMessage { b, _ := json.Marshal(v); return b }
	deal := &models.CRMEvent{
		ID: demoDealID, Date: models.FlexString(day), Title: "ТЕСТ: установка септика, 3 кольца КС 15-9", Status: "В работе", Time: "08:30",
		Contractor: "Тестовый заказчик", Location: "Караганда, тестовый адрес", Budget: "480000",
		Description: "Тестовая заявка для проверки планера: бригада монтажа, экскаватор-погрузчик и манипулятор. Можно удалить.",
		Extra:       map[string]json.RawMessage{"dateEnd": raw(local.AddDate(0, 0, 1).Format("2006-01-02")), "clientName": raw("Тестовый заказчик"), "isTest": raw(true)},
	}
	if err := database.SaveCRMEvent(deal); err != nil {
		log.Printf("[CRM] тестовая заявка: %v", err)
		return
	}
	cur, err := database.GetStudioDoc(studioDocID)
	if err != nil {
		log.Printf("[Студия] тестовый день: %v", err)
		return
	}
	var data []byte
	version := 0
	if cur != nil {
		data, version = cur.Data, cur.Version
	}
	out, added, err := demoStudio(data, day)
	if err != nil {
		log.Printf("[Студия] тестовый день: %v", err)
		return
	}
	if added {
		if _, err := database.SaveStudioDoc(studioDocID, out, version, "system"); err != nil {
			log.Printf("[Студия] тестовый день: %v", err)
			return // повторится при следующем запуске
		}
	}
	database.MarkFixApplied(fix)
	database.AddAudit("system", "system", "test_septic", demoDealID, "Добавлены тестовая заявка «Установка септика» и тестовый день в планере аналитика на "+day)
	log.Printf("✅ Тестовая заявка и тестовый день планера добавлены на %s", day)
}
