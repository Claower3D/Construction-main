package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

// Свой сервис ИИ: серверный ключ идёт на OPENAI_BASE_URL с моделью из окружения, ключ пользователя — в OpenAI.
func TestAIProviderFromEnv(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "srv-key")
	t.Setenv("OPENAI_BASE_URL", "https://example.test/v1beta/openai/")
	t.Setenv("OPENAI_VISION_MODEL", "vision-x")
	t.Setenv("OPENAI_MODEL", "text-x")
	if got := aiBaseURLFor("srv-key"); got != "https://example.test/v1beta/openai" {
		t.Fatalf("серверный ключ: %s", got)
	}
	if got := aiBaseURLFor("user-key"); got != openAIDefaultURL {
		t.Fatalf("ключ пользователя должен идти в OpenAI: %s", got)
	}
	r := httptest.NewRequest("POST", "/", nil)
	r.Header.Set("X-OpenAI-Model", "gpt-4o")
	if got := pickModel(r, false, "gpt-4o"); got != "vision-x" {
		t.Fatalf("фото, серверный ключ: %s", got)
	}
	if got := pickModel(r, false, "gpt-4o-mini"); got != "text-x" {
		t.Fatalf("текст, серверный ключ: %s", got)
	}
	if got := pickModel(r, true, "gpt-4o-mini"); got != "gpt-4o" {
		t.Fatalf("ключ пользователя — его модель: %s", got)
	}
	t.Setenv("OPENAI_BASE_URL", "")
	t.Setenv("OPENAI_VISION_MODEL", "")
	t.Setenv("OPENAI_MODEL", "")
	if got := pickModel(r, false, "gpt-4o-mini"); got != "gpt-4o" {
		t.Fatalf("OpenAI по умолчанию: разрешённая модель из запроса: %s", got)
	}
	if got := aiBaseURLFor("srv-key"); got != openAIDefaultURL {
		t.Fatalf("без OPENAI_BASE_URL — OpenAI: %s", got)
	}
}

// Совместимый сервис, который не знает response_format: первый запрос отклонён (400), простой повтор проходит.
func TestSmetaPhotoPlainRetry(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		var m map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&m)
		if r.Header.Get("Authorization") != "Bearer srv-key" || r.URL.Path != "/chat/completions" {
			t.Errorf("запрос: %s %s", r.URL.Path, r.Header.Get("Authorization"))
		}
		if _, has := m["response_format"]; has {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if m["model"] != "vision-x" {
			t.Errorf("модель: %v", m["model"])
		}
		_, _ = w.Write([]byte("{\"choices\":[{\"message\":{\"content\":\"```json\\n{\\\"detected_type\\\":\\\"комната\\\"}\\n```\"}}]}"))
	}))
	defer srv.Close()
	t.Setenv("OPENAI_API_KEY", "srv-key")
	t.Setenv("OPENAI_BASE_URL", srv.URL)
	body, _ := json.Marshal(map[string]interface{}{"model": "vision-x", "response_format": map[string]string{"type": "json_object"}, "messages": []string{}})
	raw, reason, _ := callSmetaPhotoAI(context.Background(), "srv-key", body)
	if reason != "" || raw != `{"detected_type":"комната"}` || calls != 2 {
		t.Fatalf("raw=%q reason=%q calls=%d", raw, reason, calls)
	}
}
