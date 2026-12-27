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
//     новый работник до подтверждения администратором видит только свои (роль при регистрации выбирают сами);
//   - tester — видит все сделки, а меняет и удаляет только созданные им: проверка идёт на настоящей базе;
//   - customer — видит и меняет только свои заявки: созданные им, а с его телефоном — только если номер
//     подтвердил администратор (при регистрации можно вписать чужой номер);
//   - analyst — видит все сделки и один закрывает их: статус «Закрыта» ставит и снимает только
//     аналитик (или администратор), закрытую заявку остальные уже не меняют.

func crmSeesAll(uid, role string) bool {
	switch role {
	case "admin", "manager", "tester", "analyst":
		return true
	}
	return isWorker(role) && database.HasWorkAccess(uid)
}

// testerOwns — запись создал сам тестировщик (сайт записывает автором почту, приложения — его id)
func testerOwns(uid, createdBy string) bool {
	createdBy = strings.TrimSpace(createdBy)
	if uid == "" || createdBy == "" {
		return false
	}
	if createdBy == uid {
		return true
	}
	u, err := database.GetUserByID(uid)
	return err == nil && u != nil && u.Email != "" && strings.EqualFold(createdBy, u.Email)
}

const testerReadOnly = "Тестировщик меняет и удаляет только свои заявки. Создайте свою с пометкой «ТЕСТ»"

func isWorker(role string) bool {
	return role == "engineer" || role == "executor" || role == "company"
}

// awaitsApproval — работник зарегистрировался сам и ещё не подтверждён администратором
func awaitsApproval(uid, role string) bool { return isWorker(role) && !database.HasWorkAccess(uid) }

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
	seesAll          bool
}

func newCRMViewer(r *http.Request) crmViewer {
	uid, role := currentUser(r)
	v := crmViewer{uid: uid, role: role, seesAll: uid != "" && crmSeesAll(uid, role)}
	if uid != "" && !v.seesAll {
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
	return v.seesAll || v.owns(string(e.CreatedBy), string(e.Phone))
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
			if !v.seesAll && !v.owns(createdBy, phone) {
				return http.StatusForbidden, "Это не ваша заявка"
			}
			if v.role == "tester" && !testerOwns(v.uid, createdBy) {
				return http.StatusForbidden, testerReadOnly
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
			if !v.seesAll { // клиент меняет описание, но не ход сделки; отказаться может сам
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
	if v.role == "tester" { // приложение присылает автором имя — тогда свою же сделку потом не изменить
		e.CreatedBy = models.FlexString(v.uid)
	}
	// New deal: anyone may send it, but only staff may set the author on someone else's behalf
	if !v.seesAll {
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
	if v.role == "tester" {
		return testerOwns(v.uid, createdBy)
	}
	return isStaff(v.role) || createdBy == v.uid
}
