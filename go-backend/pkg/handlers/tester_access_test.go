package handlers

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Тестировщик видит все заявки и заказы, а меняет и удаляет только свои.
func TestTesterChangesOnlyOwn(t *testing.T) {
	h, oh := NewCRMHandler(), NewOrdersHandler()
	uid, email := addTestUser(t, "tester")
	t.Cleanup(func() {
		_, _ = database.DB.Exec(`DELETE FROM crm_events WHERE id LIKE 'tst_%'`)
		_, _ = database.DB.Exec(`DELETE FROM orders WHERE title LIKE 'tst %'`)
	})
	save := func(id, title, createdBy, user, role string) int {
		w := httptest.NewRecorder()
		h.CreateOrUpdateCRMEvent(w, asUser(jsonReq("POST", "/", map[string]interface{}{"id": id, "title": title, "date": "2026-12-27", "createdBy": createdBy}), user, role))
		return w.Code
	}
	del := func(id, user, role string) int {
		w := httptest.NewRecorder()
		h.DeleteCRMEvent(w, asUser(httptest.NewRequest("DELETE", "/?id="+id, nil), user, role))
		return w.Code
	}
	want := func(what string, got, code int) {
		t.Helper()
		if got != code {
			t.Errorf("%s: %d, нужно %d", what, got, code)
		}
	}
	want("менеджер создал", save("tst_real", "Клиент", "", "u_mgr_t", "manager"), 200)
	w := httptest.NewRecorder()
	h.GetCRMEvents(w, asUser(httptest.NewRequest("GET", "/", nil), uid, "tester"))
	if !strings.Contains(w.Body.String(), "tst_real") {
		t.Error("тестировщик должен видеть чужие сделки")
	}
	want("правка чужой", save("tst_real", "испорчено", "", uid, "tester"), http.StatusForbidden)
	want("удаление чужой", del("tst_real", uid, "tester"), http.StatusForbidden)
	w = httptest.NewRecorder()
	h.BulkSyncCRMEvents(w, asUser(jsonReq("POST", "/", map[string]interface{}{"items": []map[string]interface{}{{"id": "tst_real", "title": "испорчено", "date": "2026-12-27", "updatedAt": "2099-01-01T00:00:00Z"}}}), uid, "tester"))
	var title string
	_ = database.DB.QueryRow(`SELECT title FROM crm_events WHERE id='tst_real'`).Scan(&title)
	if title != "Клиент" {
		t.Errorf("общая синхронизация изменила чужую сделку: %q", title)
	}
	want("своя из приложения", save("tst_own", "ТЕСТ", "Тестировщик", uid, "tester"), 200)
	want("правка своей", save("tst_own", "ТЕСТ 2", "Тестировщик", uid, "tester"), 200)
	want("удаление своей", del("tst_own", uid, "tester"), 200)
	_, _ = database.DB.Exec(`INSERT INTO crm_events (id,title,date,created_by) VALUES ('tst_mail','ТЕСТ','2026-12-27',$1)`, email)
	want("своя с сайта, автор — почта", save("tst_mail", "ТЕСТ 3", "", uid, "tester"), 200)
	want("менеджер правит чужую", save("tst_real", "Клиент 2", "", "u_mgr_2", "manager"), 200)

	order := func(user string) int64 {
		o := models.Order{Title: "tst заказ", CreatedBy: user, Status: "Новые"}
		if err := database.CreateOrder(&o); err != nil {
			t.Fatal(err)
		}
		return o.ID
	}
	call := func(method string, id int64) int {
		w := httptest.NewRecorder()
		r := asUser(jsonReq(method, fmt.Sprintf("/api/v1/orders/%d", id), map[string]interface{}{"status": "Отменено"}), uid, "tester")
		if method == "DELETE" {
			oh.DeleteOrder(w, r)
		} else {
			oh.UpdateOrder(w, r)
		}
		return w.Code
	}
	foreign, own := order("u_someone"), order(uid)
	want("статус чужого заказа", call("PATCH", foreign), http.StatusForbidden)
	want("удаление чужого заказа", call("DELETE", foreign), http.StatusForbidden)
	want("статус своего заказа", call("PATCH", own), 200)
	want("удаление своего заказа", call("DELETE", own), 200)
}

// «Застройщик»: настоящие проекты (ИИН, реквизиты) тестировщику не видны, свои — полностью в работе.
func TestTesterSeesOnlyOwnProjects(t *testing.T) {
	h := NewVipHandler(nil)
	real := &database.VipProject{Name: "tstvip завод", Data: []byte(`{"works":[]}`), CreatedBy: "u_admin_x"}
	own := &database.VipProject{Name: "tstvip ТЕСТ", Data: []byte(`{"works":[]}`), CreatedBy: "u_tst_vip"}
	for _, p := range []*database.VipProject{real, own} {
		if err := database.CreateVipProject(p); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { _, _ = database.DB.Exec(`DELETE FROM vip_projects WHERE name LIKE 'tstvip%'`) })
	call := func(method, id, role string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		h.Projects(w, asUser(httptest.NewRequest(method, "/api/v1/vip/projects"+id, nil), "u_tst_vip", role))
		return w
	}
	if b := call("GET", "", "tester").Body.String(); strings.Contains(b, "tstvip завод") || !strings.Contains(b, "tstvip ТЕСТ") {
		t.Errorf("список тестировщика: %s", b)
	}
	if b := call("GET", "", "manager").Body.String(); !strings.Contains(b, "tstvip завод") {
		t.Error("менеджер видит все проекты")
	}
	for _, m := range []string{"GET", "PUT", "DELETE"} {
		if c := call(m, "/"+real.ID, "tester").Code; c != http.StatusNotFound {
			t.Errorf("%s чужого проекта: %d", m, c)
		}
	}
	if c := call("GET", "/"+own.ID, "tester").Code; c != 200 {
		t.Errorf("свой проект: %d", c)
	}
	if c := call("DELETE", "/"+own.ID, "tester").Code; c != 200 {
		t.Errorf("удаление своего: %d", c)
	}
}
