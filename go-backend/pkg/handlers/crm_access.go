package handlers

import (
	"net/http"
	"strings"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Доступ к сделкам CRM:
//   - без входа — только отправить новую заявку (форма на сайте), читать и менять нельзя;
//   - admin, manager — видят и меняют все сделки, могут удалять;
//   - engineer, executor, company (рабочие приложения) — видят и меняют все сделки, удаляют только свои;
//   - customer — видит и меняет только свои заявки: созданные им, а с его телефоном — только если номер
//     подтвердил администратор (при регистрации можно вписать чужой номер);
//   - analyst — видит все сделки и один закрывает их: статус «Закрыта» ставит и снимает только
//     аналитик (или администратор), закрытую заявку остальные уже не меняют.

func crmSeesAll(role string) bool {
	switch role {
	case "admin", "manager", "tester", "engineer", "executor", "company", "analyst":
		return true
	}
	return false
}

// canCloseDeal — кто ставит и снимает статус «Закрыта»
func canCloseDeal(role string) bool { return role == "analyst" || role == "admin" }

// isClosedDeal — заявка закрыта аналитиком (после проверки учёта)
func isClosedDeal(status string) bool {
	return strings.Contains(strings.ToLower(status), "закрыт")
}

func isRefusedDeal(status string) bool { return strings.Contains(strings.ToLower(status), "отказ") }

func phoneTail(s string) string {
	var b strings.Builder
	for _, c := range s {
		if c >= '0' && c <= '9' {
			b.WriteRune(c)
		}
	}
	d := b.String()
	if len(d) > 10 {
		d = d[len(d)-10:]
	}
	return d
}

func samePhone(a, b string) bool {
	ta, tb := phoneTail(a), phoneTail(b)
	return len(ta) >= 7 && ta == tb
}

// crmViewer describes the caller once per request
type crmViewer struct {
	uid, role, phone string
}

func newCRMViewer(r *http.Request) crmViewer {
	uid, role := currentUser(r)
	v := crmViewer{uid: uid, role: role}
	if uid != "" && !crmSeesAll(role) {
		if u, err := database.GetUserByID(uid); err == nil && u != nil && database.IsUserVerified(uid) {
			v.phone = u.Phone
		}
	}
	return v
}

func (v crmViewer) owns(createdBy, phone string) bool {
	if v.uid == "" {
		return false
	}
	return createdBy == v.uid || (v.phone != "" && samePhone(phone, v.phone))
}

func (v crmViewer) canSee(e *models.CRMEvent) bool {
	return crmSeesAll(v.role) || v.owns(string(e.CreatedBy), string(e.Phone))
}

// checkWrite decides whether the caller may save this deal. Returns 0 when allowed.
func (v crmViewer) checkWrite(e *models.CRMEvent) (int, string) {
	id := strings.TrimSpace(string(e.ID))
	if id != "" {
		createdBy, phone, found, err := database.GetCRMEventOwner(id)
		if err != nil {
			return http.StatusInternalServerError, "Ошибка проверки заявки"
		}
		if found {
			if v.uid == "" {
				return http.StatusUnauthorized, "Войдите, чтобы изменить заявку"
			}
			if !crmSeesAll(v.role) && !v.owns(createdBy, phone) {
				return http.StatusForbidden, "Это не ваша заявка"
			}
			if !canCloseDeal(v.role) {
				old, _, err := database.GetCRMEventStatus(id)
				if err != nil {
					return http.StatusInternalServerError, "Ошибка проверки заявки"
				}
				if isClosedDeal(old) {
					return http.StatusForbidden, "Заявка закрыта аналитиком — изменить её может только аналитик"
				}
				if isClosedDeal(string(e.Status)) {
					return http.StatusForbidden, "Закрыть заявку может только аналитик"
				}
			}
			if !crmSeesAll(v.role) { // клиент меняет описание, но не ход сделки; отказаться может сам
				if old, _, err := database.GetCRMEventStatus(id); err == nil && !isRefusedDeal(string(e.Status)) {
					e.Status = models.FlexString(old)
				}
			}
			return 0, ""
		}
	}
	if isClosedDeal(string(e.Status)) && !canCloseDeal(v.role) {
		return http.StatusForbidden, "Закрыть заявку может только аналитик"
	}
	// New deal: anyone may send it, but only staff may set the author on someone else's behalf
	if !crmSeesAll(v.role) {
		e.CreatedBy = models.FlexString(v.uid)
		// статус новой заявки: «Успешно» от гостя попадало в отчёт как выручка
		if v.uid == "" || !strings.Contains(strings.ToLower(string(e.Status)), "работе") {
			e.Status = "Новые"
		}
	}
	return 0, ""
}

func (v crmViewer) canDelete(createdBy string) bool {
	if v.uid == "" {
		return false
	}
	return isStaff(v.role) || createdBy == v.uid
}
