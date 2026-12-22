package handlers

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"qazgost-ai/backend/pkg/config"
)

func TestHasAnyMatchesWordPrefixes(t *testing.T) {
	if hasAny("сколько стоит штукатурка", "сколы", "трещин") {
		t.Fatal("«сколько» не должно считаться дефектом")
	}
	if !hasAny("на стене трещина", "трещин") {
		t.Fatal("ожидали совпадение по «трещина»")
	}
	if !hasAny("нормы сп рк для фасада", "сп рк") {
		t.Fatal("фраза с пробелом должна искаться вхождением")
	}
}

func TestAssistantKnowledgeFallbackStreams(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "")
	h := &AiHandler{Config: &config.Config{}}
	body := `{"messages":[{"role":"user","content":"Нужна бригада на ремонт"}]}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/assistant", bytes.NewBufferString(body))
	rec := httptest.NewRecorder()
	h.Assistant(rec, req)
	out := rec.Body.String()
	if !strings.Contains(out, `"done":true`) || !strings.Contains(out, "/catalog") {
		t.Fatalf("неожиданный ответ: %s", out)
	}
}

func TestAssistantRejectsEmptyQuestion(t *testing.T) {
	h := &AiHandler{Config: &config.Config{}}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/assistant", bytes.NewBufferString(`{"messages":[]}`))
	rec := httptest.NewRecorder()
	h.Assistant(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("ожидали 400, получили %d", rec.Code)
	}
}

func TestQuantityAndPhrases(t *testing.T) {
	if q, u := quantity("стяжка пола 50 м2"); q != 50 || u != "м²" {
		t.Fatalf("got %v %q", q, u)
	}
	if got := qtyPhrase(3, "смена"); got != "на 3 смены" {
		t.Fatalf("got %q", got)
	}
	if got := qtyPhrase(21, "мешок"); got != "на 21 мешок" {
		t.Fatalf("got %q", got)
	}
}

func TestKnowledgeAnswersHowItWorksWithoutPrices(t *testing.T) {
	q := "Смета по фото — как это работает?"
	if len(findPricesForQuestion(q, 8)) != 0 {
		t.Fatal("вопрос о работе сервиса не должен искать цены (фотообои, фотореле)")
	}
	if !strings.Contains(knowledgeAnswer(q, nil), "три варианта цены") {
		t.Fatal("ожидали объяснение сметы по фото")
	}
}

func TestAssistantLangHint(t *testing.T) {
	if assistantLangHint("ru") != "" || assistantLangHint("") != "" {
		t.Fatal("для русского подсказка не нужна")
	}
	if !strings.Contains(assistantLangHint("kk"), "казахском") {
		t.Fatal("kk: нет просьбы отвечать по-казахски")
	}
	if !strings.Contains(assistantLangHint("en"), "English") {
		t.Fatal("en: нет просьбы отвечать по-английски")
	}
}

func TestAssistantDetectCityAndEstimate(t *testing.T) {
	if got := detectCity("посчитай ремонт 60 м2 в Астане", "Алматы"); got != "Астана" {
		t.Fatalf("ожидали Астана, получили %q", got)
	}
	if got := detectCity("доставка в Караганду", ""); got != "Караганда" {
		t.Fatalf("ожидали Караганда, получили %q", got)
	}
	est := buildQuickEstimateContext("Посчитай ремонт квартиры 60 м² в Алматы", "Алматы")
	if !strings.Contains(est, "Эконом") || !strings.Contains(est, "Стандарт") || !strings.Contains(est, "Премиум") {
		t.Fatalf("ожидали 3 варианта сметы, получили: %s", est)
	}
}

func TestAssistantMarketplaceLinksAndDelivery(t *testing.T) {
	mkt := buildMarketplaceContext("Где купить дверную ручку в Караганде?", "Караганда")
	if !strings.Contains(mkt, "kaspi.kz") || !strings.Contains(mkt, "aliexpress.com") || !strings.Contains(mkt, "temu.com") {
		t.Fatalf("ожидали прямые ссылки на Kaspi/AliExpress/Temu, получили: %s", mkt)
	}
	if !strings.Contains(mkt, "Караганда") || !strings.Contains(mkt, "дн.") {
		t.Fatalf("ожидали город и сроки доставки, получили: %s", mkt)
	}
}
