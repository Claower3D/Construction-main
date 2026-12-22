package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"qazgost-ai/backend/pkg/config"
)

// Основная модель перегружена — помощник, предложения и проверка дефектов переходят на запасную.
func TestAIFallbackModelEverywhere(t *testing.T) {
	var models []string
	content := "ответ ИИ"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var m map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&m)
		models = append(models, m["model"].(string))
		if m["model"] != "spare" {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		if m["stream"] == true {
			b, _ := json.Marshal(content)
			_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":" + string(b) + "}}]}\n\ndata: [DONE]\n\n"))
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"choices": []map[string]interface{}{{"message": map[string]string{"content": content}}}})
	}))
	defer srv.Close()
	t.Setenv("OPENAI_BASE_URL", srv.URL)
	t.Setenv("OPENAI_API_KEY", "srv-key")
	t.Setenv("OPENAI_MODEL", "main")
	t.Setenv("OPENAI_FALLBACK_MODELS", "spare")
	h := NewAiHandler(&config.Config{OpenAIKey: "srv-key"})

	got := ""
	if err := streamOpenAIAssistant("srv-key", "main", []assistantMsg{{Role: "user", Content: "привет"}}, "", "", "ru", func(s string) { got += s }); err != nil || got != content {
		t.Fatalf("помощник: %q %v", got, err)
	}
	content = "```json\n{\"category\":\"кровля\",\"dimensions\":{\"area\":300},\"people\":6,\"days\":10}\n```"
	if f := h.llmProposalFacts("крыша 300", "Другое"); f == nil || f.Category != "кровля" {
		t.Fatalf("предложение: %+v", f)
	}
	content = `{"defects":[],"overall":{"severity":"low"},"photo_quality":"ok"}`
	w := httptest.NewRecorder()
	h.DefectVisionProxy(w, jsonReq("POST", "/", map[string]interface{}{"photo": "data:image/png;base64,AA", "cols": 4, "rows": 4}))
	if w.Code != http.StatusOK {
		t.Fatalf("дефекты: %d %s", w.Code, w.Body.String())
	}
	if len(models) != 6 {
		t.Fatalf("ожидали 3 пары запросов, было %v", models)
	}
	// все модели заняты — отдаём последний ответ, а не зависаем
	t.Setenv("OPENAI_FALLBACK_MODELS", "busy")
	resp, err := postAI(&http.Client{Timeout: time.Second}, nil, "srv-key", map[string]interface{}{"model": "main"})
	if err != nil || resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("все заняты: %v %v", resp, err)
	}
	resp.Body.Close()
}

// Gemini не знает gpt-…: без OPENAI_MODEL помощник должен просить модель Gemini.
func TestServerModelForGemini(t *testing.T) {
	t.Setenv("OPENAI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai")
	t.Setenv("OPENAI_MODEL", "")
	for _, v := range []string{"", "gemini-3.5-flash"} {
		t.Setenv("OPENAI_VISION_MODEL", v)
		for _, def := range []string{"gpt-4o-mini", "gpt-4o"} {
			if m := serverModel(def); !strings.HasPrefix(m, "gemini-") {
				t.Fatalf("%s → %s", def, m)
			}
		}
	}
	t.Setenv("OPENAI_BASE_URL", "")
	t.Setenv("OPENAI_VISION_MODEL", "")
	if m := serverModel("gpt-4o-mini"); m != "gpt-4o-mini" {
		t.Fatalf("OpenAI: %s", m)
	}
}
