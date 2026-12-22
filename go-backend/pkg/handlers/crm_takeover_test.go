package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"qazgost-ai/backend/pkg/database"
)

// Чужую сделку нельзя изменить, удалить или увидеть через номер лида и вписанный чужой телефон,
// а гость и клиент не могут поставить своей заявке «Успешно».
func TestCRMEvent_NoTakeover(t *testing.T) {
	h := NewCRMHandler()
	clean := func() {
		_, _ = database.DB.Exec(`DELETE FROM crm_events WHERE id LIKE 'tko_%'`)
		_, _ = database.DB.Exec(`DELETE FROM users WHERE id = 'u_tko_thief'`)
	}
	clean()
	t.Cleanup(clean)
	if _, err := database.DB.Exec(`INSERT INTO users (id,email,name,role,phone) VALUES ('u_tko_thief','tko@test.kz','x','customer','+77027771122')`); err != nil {
		t.Fatal(err)
	}
	save := func(uid, role string, body map[string]interface{}) int {
		body["date"] = "2026-12-22"
		r := jsonReq("POST", "/api/v1/crm/events", body)
		if uid != "" {
			r = asUser(r, uid, role)
		}
		w := httptest.NewRecorder()
		h.CreateOrUpdateCRMEvent(w, r)
		return w.Code
	}
	list := func(uid, role string) string {
		w := httptest.NewRecorder()
		h.GetCRMEvents(w, asUser(httptest.NewRequest("GET", "/api/v1/crm/events", nil), uid, role))
		return w.Body.String()
	}
	status := func(id string) string { s, _, _ := database.GetCRMEventStatus(id); return s }

	save("u_tko_victim", "customer", map[string]interface{}{"id": "tko_v", "title": "Жертва"})
	save("u_tko_att", "customer", map[string]interface{}{"id": "tko_a", "title": "моя", "leadNum": "tko_v"})
	save("u_mgr_t", "manager", map[string]interface{}{"id": "tko_v", "title": "Жертва", "status": "В работе"})
	if c := save("u_tko_att", "customer", map[string]interface{}{"id": "tko_v", "title": "взлом"}); c != http.StatusForbidden {
		t.Errorf("перезапись через номер лида: %d", c)
	}
	w := httptest.NewRecorder()
	h.DeleteCRMEvent(w, asUser(httptest.NewRequest("DELETE", "/api/v1/crm/events?id=tko_v", nil), "u_tko_att", "customer"))
	if w.Code != http.StatusForbidden {
		t.Errorf("удаление через номер лида: %d", w.Code)
	}
	w = httptest.NewRecorder()
	h.DeleteCRMEvent(w, asUser(httptest.NewRequest("DELETE", "/api/v1/crm/events?id=tko_v", nil), "u_mgr_t", "manager"))
	if _, found, _ := database.GetCRMEventStatus("tko_a"); w.Code != http.StatusOK || !found {
		t.Errorf("удаление по id задело сделку с таким же номером лида: %d %v", w.Code, found)
	}

	save("", "", map[string]interface{}{"id": "tko_g", "title": "Гость", "phone": "8 702 777 11 22", "status": "Успешно", "budget": "999999999"})
	if s := status("tko_g"); s != "Новые" {
		t.Errorf("гость поставил статус %q", s)
	}
	if strings.Contains(list("u_tko_thief", "customer"), "tko_g") {
		t.Error("заявка видна по неподтверждённому телефону")
	}
	if err := database.SetUserVerified("u_tko_thief", true); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(list("u_tko_thief", "customer"), "tko_g") {
		t.Error("подтверждённый клиент должен видеть заявку со своим телефоном")
	}
	save("u_tko_att", "customer", map[string]interface{}{"id": "tko_a", "title": "моя", "status": "Успешно"})
	if s := status("tko_a"); s != "Новые" {
		t.Errorf("клиент поставил статус %q", s)
	}
	save("u_tko_att", "customer", map[string]interface{}{"id": "tko_a", "title": "моя", "status": "Отказ"})
	if s := status("tko_a"); s != "Отказ" {
		t.Errorf("клиент должен иметь право отказаться: %q", s)
	}
}

// Сумма заказа не теряет цифры
func TestOrderSumExact(t *testing.T) {
	var id int64
	if err := database.DB.QueryRow(`INSERT INTO orders (title,total_sum) VALUES ('sum',1827406123) RETURNING id`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	defer database.DeleteOrder(id)
	if o, err := database.GetOrderByID(id); err != nil || o.TotalSum != 1827406123 {
		t.Errorf("сумма %v %v", o, err)
	}
}
