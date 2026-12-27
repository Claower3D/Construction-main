package handlers

import (
	"math"
	"regexp"
	"strconv"
	"strings"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Приложения до версии 2.5 переводили бюджет в число и при любой правке сделки отправляли его обратно:
// «По смете» становилось «0 ₸», «1,5 млн» — «2 ₸», «от 500 000 до 700 000» — 500 миллиардов.
// Такие телефоны ещё работают, поэтому узнаём этот испорченный вариант и оставляем то, что было записано.

var (
	oldAppDrop    = regexp.MustCompile(`[^\d.,-]`)
	oldAppDecimal = regexp.MustCompile(`^(-?\d+)[.,](\d{1,2})$`)
	oldAppInt     = regexp.MustCompile(`^-?\d+`)
	budgetSpaces  = strings.NewReplacer(" ", "", "\u00a0", "", "\u202f", "", "₸", "")
)

// oldAppBudget повторяет разбор суммы в старых приложениях
func oldAppBudget(s string) string {
	s = oldAppDrop.ReplaceAllString(s, "")
	if m := oldAppDecimal.FindStringSubmatch(s); m != nil {
		f, _ := strconv.ParseFloat(m[1]+"."+m[2], 64)
		return strconv.FormatFloat(math.Floor(f+0.5), 'f', 0, 64)
	}
	s = oldAppInt.FindString(strings.NewReplacer(".", "", ",", "").Replace(s))
	if f, err := strconv.ParseFloat(s, 64); err == nil {
		return strconv.FormatFloat(f, 'f', 0, 64)
	}
	return "0"
}

func keepWrittenBudget(e *models.CRMEvent) {
	id := strings.TrimSpace(string(e.ID))
	if id == "" {
		return
	}
	was, err := database.GetCRMEventBudget(id)
	if err != nil || strings.TrimSpace(was) == "" || string(e.Budget) == was {
		return
	}
	if budgetSpaces.Replace(string(e.Budget)) == oldAppBudget(was) {
		e.Budget = models.FlexString(was)
	}
}
