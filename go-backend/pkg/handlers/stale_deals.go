package handlers

import (
	"encoding/json"
	"log"
	"strconv"
	"strings"
	"time"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Разовая правка по просьбе владельца (19.12.2026): заявки, у которых срок прошёл больше 90 дней назад,
// переводятся в «Успешно». Не трогаем работы завода из графика, «Новые» без инженера, отказы и всё,
// что уже дошло до «Успешно» и дальше. Прежний статус сохраняется в карточке (prevStatus) — правку можно откатить.

const (
	staleDealDays   = 90
	staleDealStatus = "Успешно"
)

func extraText(e *models.CRMEvent, key string) string {
	raw, ok := e.Extra[key]
	if !ok {
		return ""
	}
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return strings.TrimSpace(s)
	}
	t := strings.TrimSpace(string(raw))
	if t == "null" || t == "{}" || t == "[]" || t == `""` {
		return ""
	}
	return t
}

// staleDealDue — срок заявки: дата окончания, а если её нет — дата заявки
func staleDealDue(e *models.CRMEvent) (time.Time, bool) {
	for _, s := range []string{extraText(e, "dateEnd"), string(e.Date)} {
		if len(s) >= 10 {
			if t, ok := parseDay(s[:10]); ok {
				return t, true
			}
		}
	}
	return time.Time{}, false
}

// staleDeals выбирает заявки, которые правка переведёт в «Успешно»
// (withNew — вместе с «Новыми» без инженера)
func staleDeals(evts []*models.CRMEvent, today time.Time, withNew bool) []*models.CRMEvent {
	out := []*models.CRMEvent{}
	day := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	for _, e := range evts {
		if e == nil || database.IsVipCRMEvent(string(e.ID)) {
			continue
		}
		status := string(e.Status)
		bucket := leadBucket(status)
		if bucket == "lost" || bucket == "won" || dealStage(status) != "" {
			continue // отказ или уже «Успешно» и дальше
		}
		if !withNew && bucket == "new" && extraText(e, "assignedEngineer") == "" {
			continue // «Новые» без инженера — работу никто не начинал
		}
		due, ok := staleDealDue(e)
		if !ok || int(day.Sub(due).Hours()/24) <= staleDealDays {
			continue
		}
		out = append(out, e)
	}
	return out
}

// EnsureStaleDealsClosed — выполняется один раз при запуске сервера
func EnsureStaleDealsClosed() {
	closeStaleDeals("crm_stale_deals_success_2026_12_19", false)
	// вторая просьба владельца в тот же день: закрыть и просроченные «Новые», по которым инженера не назначали
	closeStaleDeals("crm_stale_new_deals_success_2026_12_19", true)
}

func closeStaleDeals(fix string, withNew bool) {
	if database.DB == nil || database.FixApplied(fix) {
		return
	}
	evts, err := database.GetAllCRMEvents()
	if err != nil {
		log.Printf("[CRM] старые заявки: %v", err)
		return
	}
	now := time.Now()
	done := 0
	for _, e := range staleDeals(evts, now, withNew) {
		prev, _ := json.Marshal(string(e.Status))
		at, _ := json.Marshal(now.Format("2006-01-02"))
		if e.Extra == nil {
			e.Extra = map[string]json.RawMessage{}
		}
		e.Extra["prevStatus"] = prev
		e.Extra["autoClosedAt"] = at
		e.Status = staleDealStatus
		if err := database.SaveCRMEvent(e); err != nil {
			log.Printf("[CRM] старые заявки: %s: %v", e.ID, err)
			return // не отмечаем правку выполненной — повторится при следующем запуске
		}
		done++
	}
	database.MarkFixApplied(fix)
	database.AddAudit("system", "system", "crm_stale_deals", "", "Заявки со сроком старше 90 дней переведены в «Успешно»: "+strconv.Itoa(done)+" (прежний статус сохранён в карточке)")
	log.Printf("✅ [CRM] Старые заявки переведены в «Успешно»: %d", done)
}
