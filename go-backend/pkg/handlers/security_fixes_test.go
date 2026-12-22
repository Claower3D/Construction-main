package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"qazgost-ai/backend/pkg/config"
	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/middleware"
)

func legacyHash(saltHex, password string) string {
	salt, _ := hex.DecodeString(saltHex)
	sum := sha256.Sum256(append(salt, []byte(password)...))
	return saltHex + ":" + hex.EncodeToString(sum[:])
}

// Старая запись пароля принимается и после входа переписывается; чужие неверные попытки не закрывают вход хозяину.
func TestLogin_UpgradeAndNoForeignLockout(t *testing.T) {
	h := NewAuthHandler(&config.Config{JwtSecret: "test-secret-security-fixes-1"})
	clean := func() { _, _ = database.DB.Exec(`DELETE FROM users WHERE id='u_sec_fix'`) }
	clean()
	t.Cleanup(clean)
	legacy := legacyHash("4d010e74af3f90d68595283d51ea2a38", "moy-parol-55")
	if _, err := database.DB.Exec(`INSERT INTO users (id,email,name,role,password_hash) VALUES ('u_sec_fix','secfix@test.kz','x','customer',$1)`, legacy); err != nil {
		t.Fatal(err)
	}
	login := func(ip, pass string) int {
		r := jsonReq("POST", "/api/v1/auth/login", map[string]string{"email": "secfix@test.kz", "password": pass})
		r.RemoteAddr = ip + ":1234"
		w := httptest.NewRecorder()
		h.Login(w, r)
		return w.Code
	}
	for i := 0; i < 12; i++ {
		login("203.0.113.9", "x")
	}
	if c := login("203.0.113.9", "moy-parol-55"); c != http.StatusTooManyRequests {
		t.Errorf("подбор с одного адреса должен блокироваться: %d", c)
	}
	if c := login("198.51.100.7", "moy-parol-55"); c != http.StatusOK {
		t.Fatalf("хозяин не вошёл со своего адреса: %d", c)
	}
	u, _ := database.GetUserByEmail("secfix@test.kz")
	if !strings.HasPrefix(u.PasswordHash, "pbkdf2$") || !middleware.CheckPassword("moy-parol-55", u.PasswordHash) || middleware.CheckPassword("drugoy", u.PasswordHash) {
		t.Errorf("запись пароля не обновлена: %.20s", u.PasswordHash)
	}
	if c := login("198.51.100.7", "moy-parol-55"); c != http.StatusOK {
		t.Errorf("вход по новой записи: %d", c)
	}
}

// Фоновая досылка приложения не возвращает удалённую сделку и не затирает свежую старой копией.
func TestCRMSync_DeletedAndStale(t *testing.T) {
	h := NewCRMHandler()
	clean := func() {
		_, _ = database.DB.Exec(`DELETE FROM crm_events WHERE id LIKE 'syn_%'`)
		_, _ = database.DB.Exec(`DELETE FROM crm_deleted WHERE id LIKE 'syn_%'`)
	}
	clean()
	t.Cleanup(clean)
	item := func(id, status, upd string) map[string]interface{} {
		m := map[string]interface{}{"id": id, "title": "Сделка", "date": "2026-12-22", "status": status}
		if upd != "" {
			m["updatedAt"] = upd
		}
		return m
	}
	sync := func(m map[string]interface{}) {
		h.BulkSyncCRMEvents(httptest.NewRecorder(), asUser(jsonReq("POST", "/x", map[string]interface{}{"items": []interface{}{m}}), "u_mgr_t", "manager"))
	}
	status := func(id string) string { s, _, _ := database.GetCRMEventStatus(id); return s }
	sync(item("syn_1", "Новые", ""))
	h.CreateOrUpdateCRMEvent(httptest.NewRecorder(), asUser(jsonReq("POST", "/x", item("syn_1", "Успешно", "")), "u_mgr_t", "manager"))
	sync(item("syn_1", "Новые", "2026-01-01T00:00:00Z"))
	if s := status("syn_1"); s != "Успешно" {
		t.Errorf("старая копия затёрла свежую: %q", s)
	}
	h.DeleteCRMEvent(httptest.NewRecorder(), asUser(httptest.NewRequest("DELETE", "/x?id=syn_1", nil), "u_mgr_t", "manager"))
	sync(item("syn_1", "Новые", ""))
	if s := status("syn_1"); s != "" {
		t.Errorf("удалённая сделка вернулась: %q", s)
	}
	sync(item("syn_2", "Новые", ""))
	if s := status("syn_2"); s != "Новые" {
		t.Errorf("новая сделка с телефона не сохранилась: %q", s)
	}
}
