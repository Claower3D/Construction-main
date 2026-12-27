package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// grantAccess заводит работника с доступом к заявкам (как действующего сотрудника)
func grantAccess(t *testing.T, id, role string) {
	t.Helper()
	_, _ = database.DB.Exec(`DELETE FROM users WHERE id=$1`, id)
	if _, err := database.DB.Exec(`INSERT INTO users (id,email,name,role,works_access) VALUES ($1,$2,'x',$3,TRUE)`, id, id+"@test.kz", role); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = database.DB.Exec(`DELETE FROM users WHERE id=$1`, id) })
}

// Самостоятельно зарегистрированный работник не видит чужих сделок и контактов, пока его не подтвердят.
func TestWorkerWaitsForApproval(t *testing.T) {
	h, oh := NewCRMHandler(), NewOrdersHandler()
	t.Cleanup(func() {
		_, _ = database.DB.Exec(`DELETE FROM crm_events WHERE id LIKE 'wfa_%'`)
		_, _ = database.DB.Exec(`DELETE FROM orders WHERE title LIKE 'wfa %'`)
	})
	h.CreateOrUpdateCRMEvent(httptest.NewRecorder(), asUser(jsonReq("POST", "/", map[string]interface{}{"id": "wfa_1", "title": "Чужая", "date": "2026-12-27", "phone": "+77011112233"}), "u_mgr_t", "manager"))
	oh.CreateOrder(httptest.NewRecorder(), asUser(jsonReq("POST", "/", map[string]interface{}{"title": "wfa заказ", "clientPhone": "+77015554433", "clientName": "Секретный Клиент"}), "u_wfa_c", "customer"))
	for _, role := range []string{"engineer", "executor", "company"} {
		id, _ := addTestUser(t, role)
		see := func() (string, string) {
			a, b := httptest.NewRecorder(), httptest.NewRecorder()
			h.GetCRMEvents(a, asUser(httptest.NewRequest("GET", "/", nil), id, role))
			oh.GetOrders(b, asUser(httptest.NewRequest("GET", "/", nil), id, role))
			return a.Body.String(), b.Body.String()
		}
		crm, orders := see()
		if strings.Contains(crm, "wfa_1") || !strings.Contains(crm, `"pendingApproval":true`) {
			t.Errorf("%s до подтверждения видит чужую сделку", role)
		}
		if !strings.Contains(orders, "wfa заказ") || strings.Contains(orders, "+77015554433") || strings.Contains(orders, "Секретный Клиент") {
			t.Errorf("%s: лента заказов должна быть без контактов", role)
		}
		w := httptest.NewRecorder()
		h.CreateOrUpdateCRMEvent(w, asUser(jsonReq("POST", "/", map[string]interface{}{"id": "wfa_1", "title": "взлом", "date": "2026-12-27"}), id, role))
		if w.Code != http.StatusForbidden {
			t.Errorf("%s правит чужую сделку: %d", role, w.Code)
		}
		_ = database.SetUserVerified(id, true)
		if crm, orders = see(); !strings.Contains(crm, "wfa_1") || !strings.Contains(orders, "+77015554433") {
			t.Errorf("%s после подтверждения должен видеть всё", role)
		}
		_ = database.SetUserVerified(id, false)
		if crm, _ = see(); strings.Contains(crm, "wfa_1") {
			t.Errorf("%s: снятое подтверждение закрывает доступ", role)
		}
	}
	id, _ := addTestUser(t, "customer")
	if err := database.SetUserRole(id, "engineer", 0); err != nil || !database.HasWorkAccess(id) {
		t.Errorf("роль, назначенная администратором, открывает доступ")
	}
}

// Заказ из приложения: описание, количество и суммы сохраняются, повторная отправка не создаёт второй.
func TestMobileOrderKeepsDetailsAndIsNotDoubled(t *testing.T) {
	h := NewOrdersHandler()
	t.Cleanup(func() { _, _ = database.DB.Exec(`DELETE FROM orders WHERE title LIKE 'mob %'`) })
	body := map[string]interface{}{"title": "mob ремонт", "description": "Снять обои", "clientRef": "ref-1", "totalSum": 1030,
		"estimateItems": []map[string]interface{}{{"name": "Обои", "unit": "м²", "quantity": 2, "price": 515, "total": 1030}, {"name": "Сайт", "qty": 3, "price": 10, "sum": 30}, {"name": "Без суммы", "volume": 4, "unit_price": 5}}}
	send := func(uid string) (int, models.Order) {
		w := httptest.NewRecorder()
		h.CreateOrder(w, asUser(jsonReq("POST", "/", body), uid, "customer"))
		var o models.Order
		_ = json.Unmarshal(w.Body.Bytes(), &o)
		return w.Code, o
	}
	c1, first := send("u_mob_1")
	c2, second := send("u_mob_1")
	_, other := send("u_mob_2")
	if c1 != http.StatusCreated || c2 != http.StatusOK || first.ID != second.ID || other.ID == first.ID {
		t.Fatalf("повтор: %d/%d id %d/%d/%d", c1, c2, first.ID, second.ID, other.ID)
	}
	saved, err := database.GetOrderByID(first.ID)
	if err != nil || saved.Description != "Снять обои" || len(saved.EstimateItems) != 3 {
		t.Fatalf("заказ: %+v %v", saved, err)
	}
	for i, want := range [][2]float64{{2, 1030}, {3, 30}, {4, 20}} {
		if it := saved.EstimateItems[i]; it.Qty != want[0] || it.Sum != want[1] {
			t.Errorf("позиция %d: %+v", i, it)
		}
	}
	body["clientRef"] = ""
	_, a := send("u_mob_1")
	_, b := send("u_mob_1")
	if a.ID == b.ID {
		t.Error("без ключа одинаковые заказы — разные заказы")
	}
}

// Старые приложения возвращали испорченный бюджет — запись остаётся прежней, настоящая правка проходит.
func TestOldAppDoesNotSpoilBudget(t *testing.T) {
	h := NewCRMHandler()
	t.Cleanup(func() { _, _ = database.DB.Exec(`DELETE FROM crm_events WHERE id='bud_1'`) })
	save := func(b string) string {
		w := httptest.NewRecorder()
		h.CreateOrUpdateCRMEvent(w, asUser(jsonReq("POST", "/", map[string]interface{}{"id": "bud_1", "title": "x", "date": "2026-12-27", "budget": b}), "u_mgr_t", "manager"))
		got, _ := database.GetCRMEventBudget("bud_1")
		return got
	}
	for _, c := range [][2]string{{"По смете", "0 ₸"}, {"1,5 млн ₸", "2 ₸"}, {"от 500 000 до 700 000 ₸", "500 000 700 000 ₸"}} {
		_, _ = database.DB.Exec(`DELETE FROM crm_events WHERE id='bud_1'`)
		save(c[0])
		if got := save(c[1]); got != c[0] {
			t.Errorf("%q испорчен: %q", c[0], got)
		}
		if got := save("750 000 ₸"); got != "750 000 ₸" {
			t.Errorf("настоящая правка не прошла: %q", got)
		}
	}
}
