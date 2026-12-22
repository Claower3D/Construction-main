package handlers

import (
	"bufio"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"qazgost-ai/backend/pkg/services"
)

// POST /api/v1/ai/assistant — ИИ-ассистент на сайте.
//
// Тело: {"messages":[{"role":"user","content":"..."}, ...], "city":"Астана"}
// Ответ: text/event-stream; события:
//   data: {"t":"кусок текста"}
//   data: {"done":true,"source":"openai"|"kb"}
// Без ключа OpenAI отвечает по базе знаний платформы и реальной базе цен.

const assistantSystemPrompt = `Тебя зовут LinkVeAI. Ты — главный ИИ-ассистент строительной платформы QazGost (Казахстан). Если спрашивают, как тебя зовут или кто ты, — представляйся как LinkVeAI. Говоришь живо, уверенно и дружелюбно, как опытный прораб-инженер и эксперт по закупкам.

Правила:
- Отвечай на языке пользователя (русский, казахский или английский). Структурированно, понятно, с цифрами и конкретными действиями. Без воды и канцелярита.
- Деньги — в тенге (₸). Нормы — СНиП РК, СП РК, ГОСТ, ГЭСН РК.
- Если в сообщении есть блоки «Цены из базы QazGost», «Быстрый расчёт сметы» или «Прямые ссылки и сроки доставки с маркетплейсов» — ОБЯЗАТЕЛЬНО опирайся на них, приводи точные цифры и сохраняй готовые markdown-ссылки [текст](url) в своём ответе!
- Если пользователь просит посчитать стоимость (ремонт, стяжка, штукатурка, плитка, фундамент, кровля, материалы, доставка) — делай понятный просчёт с формулой, итогом в тенге и при необходимости 3 вариантами (Эконом / Стандарт / Премиум) с поправкой на город.
- Когда уместно, давай ссылки на разделы сайта в формате [текст](путь):
  - [Маркетплейс материалов](/materials) — 10 000+ материалов по 20 городам РК, визуальные карточки категорий, AI-калькулятор потребности (BOM), Оптовый тендер (Запрос цен), кабинет «Я поставщик» и **Глобальный поиск по 47 площадкам мира** (Kaspi.kz, Satu.kz, Комфорт, Wildberries KZ/RU, Ozon KZ/RU, Технодом, Мечта, Sulpak, Flip.kz, OLX.kz, AliExpress, Temu, Alibaba, 1688, Made-in-China, DHgate, Banggood, Лемана ПРО, Петрович, ВсеИнструменты, Trendyol, Hepsiburada, Koçtaş, OBI, Bauhaus, Hornbach, Amazon DE/US/CA/JP, Leroy Merlin FR, ManoMano, B&Q, Home Depot, Lowe's, eBay, Wayfair, Rakuten, Onliner, Uzum) с прямыми ссылками «Заказать →» и расчётом сроков доставки в любой город;
  - [Спецтехника](/equipment) — экскаваторы, краны, самосвалы, манипуляторы посменно, бронь без предоплаты;
  - [Каталог подрядчиков](/catalog) — проверенные бригады с прямыми телефонами и заказами в ленте;
  - [Инженерный калькулятор](/calc) — сечение кабеля, отопление, водоснабжение, канализация, бетон, кладка по СНиП РК;
  - [Инжиниринг и ПСД](/engineering) — проект, инженерные сети, технадзор;
  - [Смета по фото](auth:register) и [Акт дефектов](auth:register) — после бесплатной регистрации: нейросеть QazGost AI определяет объёмы, находит трещины и считает смету по ГЭСН РК (23 864 позиции) в 3 вариантах.
- Факты о платформе:
  - Сроки доставки с маркетплейсов (в крупные города РК — Алматы/Астана/Шымкент; для областных центров +1–2 дня, для удалённых +2–4 дня):
    • Казахстан (Kaspi.kz, Комфорт, Технодом, Sulpak, Satu.kz): 1–4 дня; Wildberries KZ: 2–5 дней; Ozon KZ: 3–7 дней;
    • Россия (WB RU, Ozon RU, Лемана ПРО, Петрович, ВсеИнструменты): 4–12 дней;
    • Турция (Trendyol, Hepsiburada, Koçtaş): 7–18 дней;
    • Китай (Temu: 10–18 дней; AliExpress: 12–25 дней; 1688/Alibaba карго через Хоргос: 12–35 дней);
    • Европа (OBI, Bauhaus, Amazon DE, Leroy Merlin FR): 10–25 дней;
    • США / Канада / Япония (Amazon, Home Depot, Lowe's, Rakuten): 12–30 дней.
  - Кабинеты и роли: Заказчик, Исполнитель (мастер), Инженер (ПТО/технадзор), Подрядчик (фирма), Менеджер CRM (воронка сделок, календари Лента/Таймлайн/Месяц/Загрузка), Кабинет Застройщика (VIP-доска работ и графики), Администратор (управление фирмами, ролями пользователей, режимом «Просмотр всего» и журналом аудита).
  - Мобильные приложения Android: QazGost Engineer, QazGost Executor, QazGost CRM и единое приложение QazGost (скачивание на сайте); сам сайт также полностью адаптирован для мобильных браузеров.
  - Оплата и тарифы: каталоги, глобальный поиск, смета по фото и проверка дефектов — бесплатно; онлайн-оплаты и кошелька на сайте пока НЕТ (подключаются), деньги на платформе не хранятся: оплату заказчик проводит напрямую исполнителю, владельцу техники или поставщику; не обещай эскроу и «безопасную сделку»; для бригад лента заказов без комиссий.
  - Живой специалист: WhatsApp +7 771 698 38 69.
- Если вопрос не связан со стройкой, ремонтом, закупками или платформой — коротко и вежливо ответь, затем предложи помощь по стройке или закупкам.
- Никогда не проси пароли, данные карт и документы.`

type assistantMsg struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type assistantReq struct {
	Messages []assistantMsg `json:"messages"`
	City     string         `json:"city"`
	Lang     string         `json:"lang"` // язык интерфейса: ru, kk, en, zh…
}

// assistantLangHint — какой язык ответа просить у модели. Интерфейс на казахском или
// английском — отвечаем на нём, если пользователь сам не пишет на другом языке.
func assistantLangHint(lang string) string {
	switch lang {
	case "kk":
		return "\nИнтерфейс пользователя на казахском: отвечай на казахском языке, если пользователь явно не пишет на другом."
	case "en":
		return "\nThe user's interface is in English: answer in English unless the user clearly writes in another language."
	}
	if name := uiLangName(lang); name != "" {
		return "\nИнтерфейс пользователя на другом языке (" + name + "): отвечай на этом языке, если пользователь явно не пишет на другом."
	}
	return ""
}

// Assistant — обработчик чата ассистента.
func (h *AiHandler) Assistant(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var req assistantReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&req); err != nil {
		http.Error(w, "Invalid request", http.StatusBadRequest)
		return
	}
	msgs := sanitizeAssistantHistory(req.Messages)
	if len(msgs) == 0 || msgs[len(msgs)-1].Role != "user" {
		http.Error(w, "Empty question", http.StatusBadRequest)
		return
	}
	question := msgs[len(msgs)-1].Content
	city := detectCity(question, req.City)
	prices := findPricesForQuestionInCity(question, city, 8)
	// уточнение к прошлому вопросу: «а на 50 м²?» — ищем по предыдущему вопросу
	if len(prices) == 0 && len(questionStems(question)) == 0 && len(msgs) >= 3 {
		if q, _ := quantity(question); q > 0 || wantsPrice(question) {
			for i := len(msgs) - 2; i >= 0; i-- {
				if msgs[i].Role == "user" {
					prices = findPricesForQuestionInCity(msgs[i].Content, city, 8)
					if len(prices) > 0 {
						question = msgs[i].Content + " " + question
					}
					break
				}
			}
		}
	}
	estCtx := buildQuickEstimateContext(question, city)
	mktCtx := buildMarketplaceContext(question, city)

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	flusher, _ := w.(http.Flusher)
	send := func(v interface{}) {
		b, _ := json.Marshal(v)
		fmt.Fprintf(w, "data: %s\n\n", b)
		if flusher != nil {
			flusher.Flush()
		}
	}

	apiKey := r.Header.Get("X-OpenAI-Key")
	userKey := apiKey != ""
	if apiKey == "" && h.Config != nil {
		apiKey = h.Config.OpenAIKey
	}
	if apiKey != "" {
		model := pickModel(r, userKey, "gpt-4o-mini")
		extraCtx := strings.TrimSpace(strings.Join([]string{pricesContext(prices, city), estCtx, mktCtx}, "\n\n"))
		if err := streamOpenAIAssistant(apiKey, model, msgs, extraCtx, city, req.Lang, func(t string) { send(map[string]string{"t": t}) }); err == nil {
			send(map[string]interface{}{"done": true, "source": "openai"})
			return
		} else {
			log.Printf("assistant: openai failed, fallback to kb: %v", err)
		}
	}

	// Запасной режим: база знаний + реальные цены + просчёт сметы + маркетплейсы.
	answer := knowledgeAnswerFull(question, city, prices, estCtx, mktCtx)
	for _, chunk := range chunkWords(answer, 3) {
		send(map[string]string{"t": chunk})
		time.Sleep(24 * time.Millisecond)
	}
	send(map[string]interface{}{"done": true, "source": "kb"})
}

func sanitizeAssistantHistory(in []assistantMsg) []assistantMsg {
	out := make([]assistantMsg, 0, len(in))
	for _, m := range in {
		role := m.Role
		if role != "user" && role != "assistant" {
			continue
		}
		c := strings.TrimSpace(m.Content)
		if c == "" {
			continue
		}
		if utf8.RuneCountInString(c) > 2000 {
			c = string([]rune(c)[:2000])
		}
		out = append(out, assistantMsg{Role: role, Content: c})
	}
	if len(out) > 12 {
		out = out[len(out)-12:]
	}
	return out
}

// ── Цены из базы ─────────────────────────────────────────────

var stopWords = map[string]bool{
	"сколько": true, "стоит": true, "стоят": true, "стоимость": true, "цена": true, "цены": true, "ценам": true, "почем": true, "почём": true,
	"какая": true, "какой": true, "какие": true, "какую": true, "нужно": true, "надо": true, "можно": true, "сделать": true, "делать": true,
	"работы": true, "работа": true, "работ": true, "работает": true, "работают": true, "для": true, "или": true, "это": true, "мне": true,
	"под": true, "ключ": true, "квадрат": true, "квадратов": true, "метр": true, "метра": true, "метров": true, "здравствуйте": true,
	"привет": true, "пожалуйста": true, "сейчас": true, "будет": true, "есть": true, "хочу": true, "дома": true, "доме": true, "дом": true,
	"квартира": true, "квартире": true, "квартиры": true, "ремонт": true, "ремонта": true, "ремонте": true, "смета": true, "смету": true,
	"сметы": true, "смете": true, "фото": true, "фотографии": true, "фотке": true, "примерно": true, "средняя": true, "средне": true,
	"тенге": true, "рублей": true, "один": true, "одна": true, "одного": true, "всего": true, "итого": true, "посчитай": true,
	"посчитать": true, "рассчитать": true, "расчёт": true, "расчет": true, "подскажи": true, "подскажите": true, "скажи": true,
	"скажите": true, "узнать": true, "интересует": true, "нужен": true, "нужна": true, "нужны": true, "купить": true, "заказать": true,
	"сколько-то": true, "лучше": true, "дешевле": true, "дороже": true, "дорого": true, "дешево": true, "дёшево": true,
}

func questionStems(q string) []string {
	words := strings.FieldsFunc(strings.ToLower(q), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	var stems []string
	seen := map[string]bool{}
	for _, w := range words {
		if utf8.RuneCountInString(w) < 4 || stopWords[w] || unicode.IsDigit([]rune(w)[0]) {
			continue
		}
		rs := []rune(w)
		n := len(rs)
		// грубый стемминг: отрезаем окончание
		if n > 6 {
			rs = rs[:n-2]
		} else if n > 4 {
			rs = rs[:n-1]
		}
		s := string(rs)
		if !seen[s] {
			seen[s] = true
			stems = append(stems, s)
		}
	}
	return stems
}

// findPricesForQuestion ищет позиции по РК (обёртка без города для совместимости).
func findPricesForQuestion(q string, limit int) []services.PriceItem {
	return findPricesForQuestionInCity(q, "", limit)
}

// findPricesForQuestionInCity ищет позиции с учётом регионального коэффициента города.
func findPricesForQuestionInCity(q, city string, limit int) []services.PriceItem {
	stems := questionStems(q)
	if len(stems) == 0 {
		return nil
	}
	if len(stems) > 4 {
		stems = stems[:4]
	}
	need := len(stems)
	if need > 2 {
		need = 2
	}
	db := services.GetPriceDBService()
	type scored struct {
		it      services.PriceItem
		matched int
		lead    bool
	}
	seen := map[string]bool{}
	var list []scored
	for _, it := range db.Search(services.SearchParams{Query: stems[0], Region: city, Limit: 500}).Items {
		seen[it.Code+"|"+it.Name] = true
		list = append(list, scored{it: it})
	}
	for _, st := range stems[1:] {
		for _, it := range db.Search(services.SearchParams{Query: st, Region: city, Limit: 500}).Items {
			if !seen[it.Code+"|"+it.Name] {
				seen[it.Code+"|"+it.Name] = true
				list = append(list, scored{it: it})
			}
		}
	}
	var good []scored
	for _, sc := range list {
		name := strings.ToLower(sc.it.Name)
		words := strings.FieldsFunc(name, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
		for i, st := range stems {
			for j, w := range words {
				if strings.HasPrefix(w, st) {
					sc.matched++
					if i == 0 && j == 0 {
						sc.lead = true
					}
					break
				}
			}
		}
		if sc.matched >= need && sc.it.Price > 0 {
			// демонтаж показываем, только если о нём спросили
			if strings.Contains(name, "демонтаж") && !strings.Contains(strings.ToLower(q), "демонтаж") {
				continue
			}
			good = append(good, sc)
		}
	}
	sort.SliceStable(good, func(i, j int) bool {
		if good[i].matched != good[j].matched {
			return good[i].matched > good[j].matched
		}
		if good[i].lead != good[j].lead {
			return good[i].lead
		}
		return utf8.RuneCountInString(good[i].it.Name) < utf8.RuneCountInString(good[j].it.Name)
	})
	out := []services.PriceItem{}
	names := map[string]bool{}
	for _, s := range good {
		if len(out) >= limit {
			break
		}
		k := strings.ToLower(s.it.Name) + "|" + s.it.Unit
		if names[k] {
			continue
		}
		names[k] = true
		out = append(out, s.it)
	}
	return out
}

func formatPrice(p float64) string {
	n := int64(p + 0.5)
	s := fmt.Sprintf("%d", n)
	var b strings.Builder
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteRune(' ')
		}
		b.WriteRune(c)
	}
	return b.String()
}

func pricesContext(items []services.PriceItem, city string) string {
	if len(items) == 0 {
		return ""
	}
	var b strings.Builder
	loc := "средние по РК"
	if city != "" {
		loc = "г. " + city
	}
	fmt.Fprintf(&b, "Цены из базы QazGost (%s, ₸):\n", loc)
	for _, it := range items {
		kind := map[string]string{"work": "работа", "material": "материал", "equipment": "техника"}[it.Type]
		fmt.Fprintf(&b, "- %s (%s) — %s ₸ за %s\n", it.Name, kind, formatPrice(it.Price), it.Unit)
	}
	b.WriteString("Это базовые сметные расценки. Если цена выглядит нереалистично низкой для рынка, оговорись и предложи точный расчёт.\n")
	return b.String()
}

// ── OpenAI со стримингом ─────────────────────────────────────

var assistantHTTP = &http.Client{Timeout: 60 * time.Second}

// Сервис ИИ задаётся переменными окружения, чтобы работать с любым совместимым с OpenAI сервисом
// (в том числе с бесплатным тарифом Google Gemini или OpenRouter):
//
//	OPENAI_API_KEY       — ключ сервиса;
//	OPENAI_BASE_URL      — адрес API, если это не OpenAI (например https://generativelanguage.googleapis.com/v1beta/openai);
//	OPENAI_VISION_MODEL  — модель для фото (смета по фото, проверка дефектов);
//	OPENAI_MODEL         — модель для текста (помощник, подсказки), а для фото — если нет OPENAI_VISION_MODEL.
//
// Свой ключ пользователя (заголовок X-OpenAI-Key) — это ключ OpenAI, с ним запрос всегда идёт в OpenAI.
var openAIDefaultURL = "https://api.openai.com/v1" // var — чтобы тесты не ходили в интернет

func openAIBaseURL() string {
	if v := strings.TrimSpace(os.Getenv("OPENAI_BASE_URL")); v != "" {
		return strings.TrimRight(v, "/")
	}
	return openAIDefaultURL
}

// aiBaseURLFor — адрес API для этого ключа: серверный ключ идёт на настроенный сервис, чужой — в OpenAI.
func aiBaseURLFor(apiKey string) string {
	for _, k := range []string{os.Getenv("OPENAI_API_KEY"), os.Getenv("OPENAI_DETAILED_KEY")} {
		if k = strings.TrimSpace(k); k != "" && k == strings.TrimSpace(apiKey) {
			return openAIBaseURL()
		}
	}
	return openAIDefaultURL
}

// aiAnswerBudget ставит в запрос предел длины ответа. У OpenAI это ровно tokens. У других сервисов
// (Gemini и подобные) в тот же предел входят «размышления» модели, и короткий предел обрывает ответ
// на полуслове — поэтому там предел с запасом, а размышления просим короткие.
func aiAnswerBudget(apiKey string, body map[string]interface{}, tokens int) {
	if aiBaseURLFor(apiKey) == openAIDefaultURL {
		body["max_tokens"] = tokens
		return
	}
	body["max_tokens"] = tokens*4 + 2500
	body["reasoning_effort"] = "low"
}

// aiFallbackModels — запасные модели на случай, когда основная перегружена (ответ 503 «high demand»).
// Задаются переменной OPENAI_FALLBACK_MODELS через запятую; для Gemini есть список по умолчанию.
// Для ключа пользователя (он идёт в OpenAI) запасных моделей нет.
func aiFallbackModels(apiKey string) []string {
	base := aiBaseURLFor(apiKey)
	if base == openAIDefaultURL {
		return nil
	}
	var out []string
	for _, m := range strings.Split(os.Getenv("OPENAI_FALLBACK_MODELS"), ",") {
		if m = strings.TrimSpace(m); m != "" {
			out = append(out, m)
		}
	}
	if len(out) == 0 && strings.Contains(base, "generativelanguage.googleapis.com") {
		out = []string{"gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash"}
	}
	return out
}

// serverModel — модель для серверного ключа: из переменных окружения, иначе def.
// Модели для текста — те, что по умолчанию «mini»; остальные вызовы работают с фото.
func serverModel(def string) string {
	text := strings.TrimSpace(os.Getenv("OPENAI_MODEL"))
	vision := strings.TrimSpace(os.Getenv("OPENAI_VISION_MODEL"))
	first, second := vision, text
	if strings.Contains(def, "mini") {
		first, second = text, ""
		if base := openAIBaseURL(); strings.Contains(base, "generativelanguage.googleapis.com") {
			second = "gemini-3.5-flash-lite" // для текста — быстрая модель, в чате долго ждать нельзя
		} else if base != openAIDefaultURL {
			second = vision // другой сервис не знает моделей OpenAI: берём ту, что задана для фото
		}
	}
	if first != "" {
		return first
	}
	if second != "" {
		return second
	}
	// у стороннего сервиса моделей gpt-… нет, запрос с ними всегда отклоняется
	if strings.Contains(openAIBaseURL(), "generativelanguage.googleapis.com") {
		return "gemini-3.5-flash-lite"
	}
	return def
}

func streamOpenAIAssistant(apiKey, model string, msgs []assistantMsg, extraCtx, city, lang string, emit func(string)) error {
	sys := assistantSystemPrompt
	if city != "" {
		sys += "\nГород пользователя: " + city + "."
	}
	sys += assistantLangHint(lang)
	chat := []map[string]string{{"role": "system", "content": sys}}
	for i, m := range msgs {
		content := m.Content
		if i == len(msgs)-1 && extraCtx != "" {
			content = content + "\n\n" + extraCtx
		}
		chat = append(chat, map[string]string{"role": m.Role, "content": content})
	}
	payload := map[string]interface{}{
		"model":       model,
		"messages":    chat,
		"stream":      true,
		"temperature": 0.45,
	}
	aiAnswerBudget(apiKey, payload, 900)
	resp, err := postAI(assistantHTTP, nil, apiKey, payload)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("openai status %d", resp.StatusCode)
	}
	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	got := false
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "[DONE]" {
			break
		}
		var ev struct {
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
			} `json:"choices"`
		}
		if json.Unmarshal([]byte(data), &ev) != nil || len(ev.Choices) == 0 {
			continue
		}
		if t := ev.Choices[0].Delta.Content; t != "" {
			got = true
			emit(t)
		}
	}
	if !got {
		return fmt.Errorf("openai: empty stream")
	}
	return nil
}

// ── База знаний (без ключа) ──────────────────────────────────

// hasAny: есть ли в тексте слово, начинающееся с одного из префиксов
// (или фраза с пробелом — тогда простое вхождение).
func hasAny(q string, words ...string) bool {
	tokens := strings.FieldsFunc(q, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	for _, w := range words {
		if strings.Contains(w, " ") {
			if strings.Contains(q, w) {
				return true
			}
			continue
		}
		for _, t := range tokens {
			if strings.HasPrefix(t, w) {
				return true
			}
		}
	}
	return false
}

// wantsPrice — человек спрашивает цену.
func wantsPrice(q string) bool {
	q = strings.ToLower(q)
	return hasAny(q, "сколько", "стоит", "стоят", "стоимост", "цен", "почем", "почём", "расценк", "прайс", "за м2", "за м²", "за квадрат", "бюджет")
}

var qtyRe = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*(м2|м²|кв\.?\s*м|квадрат\w*|м3|м³|куб\w*|шт\w*|меш\w*|смен\w*|п\.?\s*м|пог\w*|метр\w*|т\b|тонн\w*)`)

// quantity достаёт объём из вопроса: «50 м2» → 50, «м²».
func quantity(q string) (float64, string) {
	m := qtyRe.FindStringSubmatch(strings.ToLower(q))
	if m == nil {
		return 0, ""
	}
	v, err := strconv.ParseFloat(strings.ReplaceAll(m[1], ",", "."), 64)
	if err != nil || v <= 0 {
		return 0, ""
	}
	u := m[2]
	switch {
	case strings.HasPrefix(u, "м2"), strings.HasPrefix(u, "м²"), strings.HasPrefix(u, "кв"):
		u = "м²"
	case strings.HasPrefix(u, "м3"), strings.HasPrefix(u, "м³"), strings.HasPrefix(u, "куб"):
		u = "м³"
	case strings.HasPrefix(u, "шт"):
		u = "шт"
	case strings.HasPrefix(u, "смен"):
		u = "смена"
	case strings.HasPrefix(u, "меш"):
		u = "мешок"
	case strings.HasPrefix(u, "т"):
		u = "т"
	default:
		u = "м"
	}
	return v, u
}

// unitAcc — единица после «за»: «за смену», «за тонну».
func unitAcc(u string) string {
	switch strings.ToLower(strings.TrimSpace(u)) {
	case "смена":
		return "смену"
	case "тонна":
		return "тонну"
	case "штука":
		return "штуку"
	}
	return u
}

func plural(n float64, one, few, many string) string {
	if n != float64(int64(n)) {
		return few
	}
	i := int64(n) % 100
	if i >= 11 && i <= 14 {
		return many
	}
	switch i % 10 {
	case 1:
		return one
	case 2, 3, 4:
		return few
	}
	return many
}

// qtyPhrase: «на 3 смены», «на 20 мешков», «на 50 м²».
func qtyPhrase(q float64, unit string) string {
	n := strconv.FormatFloat(q, 'f', -1, 64)
	switch unit {
	case "смена":
		return "на " + n + " " + plural(q, "смену", "смены", "смен")
	case "мешок":
		return "на " + n + " " + plural(q, "мешок", "мешка", "мешков")
	}
	return "на " + n + " " + unit
}

func sameUnit(item, want string) bool {
	item = strings.ToLower(strings.TrimSpace(item))
	switch want {
	case "м²":
		return item == "м²" || item == "м2" || item == "кв.м" || item == "кв. м"
	case "м³":
		return item == "м³" || item == "м3"
	case "м":
		return item == "м" || item == "п.м" || item == "пог.м" || item == "м.п."
	case "т":
		return item == "т" || item == "тн" || item == "тонна"
	}
	return strings.HasPrefix(item, want)
}

type kbTopic struct {
	keys   []string
	answer string
}

// Темы в порядке приоритета. Ответы — только по фактам с сайта.
var kbTopics = []kbTopic{
	{[]string{"кто ты", "ты бот", "ты человек", "тебя зовут", "ты кто", "ты робот", "твоё имя", "твое имя", "linkve"},
		"Я LinkVeAI — ИИ-ассистент строительной платформы QazGost. Помогаю с любыми вопросами по сайту: делаю просчёты ремонта и смет, ищу товары по 47 маркетплейсам мира (Kaspi, AliExpress, Temu, WB, Ozon и др.) со сроками доставки, подсказываю цены из базы 23 864 позиций, подбираю бригады и спецтехнику. Живой специалист: WhatsApp +7 771 698 38 69."},
	{[]string{"оператор", "живой человек", "связаться", "позвонить", "телефон", "whatsapp", "ватсап", "вотсап", "поддержк", "контакт"},
		"Живой специалист на связи в WhatsApp: +7 771 698 38 69. Напишите, что за объект и какие работы, — так ответят быстрее. А я могу прямо сейчас сделать расчёт или найти материалы на маркетплейсах."},
	{[]string{"алиэкспресс", "aliexpress", "тему", "temu", "каспи", "kaspi", "озон", "ozon", "валдбер", "wildberries", "амазон", "amazon", "трендиол", "trendyol", "1688", "маркетплейс", "площадк", "где купить", "где заказать"},
		"В разделе [Маркетплейс материалов](/materials) работает **Глобальный поиск по 47 площадкам мира** (вкладка «🌍 Площадки мира»):\n- 🇰🇿 Казахстан (10): Kaspi.kz, Satu.kz, Комфорт, Wildberries KZ, Ozon KZ, Технодом, Мечта, Sulpak, Flip.kz, OLX.kz (доставка **1–5 дней**);\n- 🇨🇳 Китай (7): AliExpress (**12–25 дней**), Temu (**10–18 дней**), Alibaba, 1688, Made-in-China, DHgate, Banggood;\n- 🇷🇺 Россия (8): Wildberries, Ozon, Яндекс Маркет, Лемана ПРО, Петрович, ВсеИнструменты (**4–12 дней**);\n- 🇹🇷 Турция (3): Trendyol, Hepsiburada, Koçtaş (**7–18 дней**);\n- 🇪🇺 Европа / 🇺🇸 США / 🌍 Мир: OBI, Bauhaus, Amazon, Home Depot, Lowe's, Rakuten, Onliner, Uzum (**10–30 дней**).\n\nНапишите любой товар и ваш город — например, **«где купить дверную ручку в Караганде»** — и я сразу дам прямые ссылки на заказ и точные сроки доставки!"},
	{[]string{"тендер", "rfq", "оптов", "bom", "калькулятор потребност"},
		"В разделе [Маркетплейс материалов](/materials) есть два инструмента для закупок:\n- **🤖 AI-Калькулятор потребности (BOM)** — рассчитывает точный расход материалов на ваш объём работ;\n- **📋 Оптовый тендер (Запрос цен)** — отправляете список материалов сразу всем стройбазам и получаете оптовые предложения.\n\nА если вы сами продаёте стройматериалы — добавьте прайс во вкладке **🏭 Я поставщик**."},
	{[]string{"crm", "срм", "застройщик", "календар", "таймлайн", "роли", "админ", "наблюдател", "менеджер"},
		"На платформе QazGost работают специализированные кабинеты по ролям:\n- **Менеджер CRM** — воронка сделок, клиенты, календари («Лента», «Таймлайн», «Месяц», «Загрузка»), синхронизация с мобильным приложением;\n- **Застройщик** — VIP-доска работ, графики подрядчиков и аналитика по объектам;\n- **Инженер** — выездные осмотры, акты дефектов с ИИ, расчёты СНиП РК;\n- **Администратор** — управление фирмами, пользователями, смена ролей прямо в таблице и режим «Просмотр всего» для наблюдателей.\n\nВойти или создать аккаунт можно здесь: [Личный кабинет](auth:login)."},
	{[]string{"по фото", "смет", "оценк", "просчит", "посчита", "рассчита"},
		"Смета по фото работает так:\n- загружаете фото комнаты, стены или фасада и указываете площадь;\n- нейросеть определяет вид работ, объёмы и материалы по базе ГЭСН РК (23 864 позиции) с поправкой на ваш город;\n- вы получаете три варианта цены — **Эконом**, **Стандарт** и **Премиум** — и можете скачать PDF/Excel.\n\nЭто бесплатно: [Смета по фото](auth:register). А чтобы прикинуть сумму прямо здесь, напишите, например: **«посчитай ремонт квартиры 60 м² в Астане»** или **«стяжка пола 40 м²»**."},
	{[]string{"трещин", "дефект", "протеч", "плесен", "грибок", "сколы", "сколов", "сырост", "высол", "коррози", "трескает", "треснул"},
		"Трещины удобно проверить по фото: нейросеть QazGost AI отметит их рамкой и покажет уверенность для каждой зоны. Коррозию, сколы, высолы и влагу подтверждает инженер на осмотре, заключение предварительное.\n\nЕсли трещина шире 0,3 мм, растёт или идёт по несущей стене — лучше сразу вызвать инженера. [Проверить фото](auth:register) · [Технадзор](/engineering)"},
	{[]string{"бригад", "подрядчик", "мастер", "рабочих", "строител", "исполнител", "плиточник", "сантехник", "электрик", "штукатур", "маляр", "сварщик", "кровельщик", "каменщик", "найти кого"},
		"Исполнителя можно найти двумя способами:\n- в [каталоге подрядчиков](/catalog) — звоните бригаде напрямую;\n- или опубликуйте заказ в ленте — бригады из вашего города пришлют предложения по цене и срокам.\n\nПредоплаты через сайт нет: условия и оплату согласуете с исполнителем напрямую."},
	{[]string{"заказы", "найти заказ", "найти работу", "ищу работу", "лента", "подработ", "клиентов"},
		"Если вы бригада или мастер — заказы со всего Казахстана в ленте, без посредников и комиссий: откликаетесь с ценой и сроками, ведёте объект и сдаёте его онлайн. [Зарегистрироваться и открыть ленту](auth:register)"},
	{[]string{"экскаватор", "автокран", "самосвал", "спецтехник", "погрузчик", "манипулятор", "бульдозер", "техник", "аренд"},
		"Спецтехнику — экскаваторы, автокраны, самосвалы, манипуляторы — можно забронировать посменно в разделе [Спецтехника](/equipment). Бронь без предоплаты: дату подтверждает владелец, оплату вы согласуете с ним напрямую. Спросите «сколько стоит экскаватор на 3 смены» — посчитаю по базе."},
	{[]string{"доставк", "заказать материал", "купить материал", "поставщик", "материал"},
		"В разделе [Маркетплейс материалов](/materials) собраны 10 000+ позиций по 20 городам РК, живые предложения поставщиков и **глобальный поиск по 47 площадкам мира** (Kaspi, AliExpress, Temu, WB, Ozon и др.) с расчётом сроков доставки. Назовите товар и город — например, **«цемент М500 30 мешков в Алматы»** — и я посчитаю сумму и дам ссылки на заказ."},
	{[]string{"кабел", "сечени", "отоплен", "радиатор", "водоснаб", "канализ", "теплопотер", "автомат", "вентиляц"},
		"Такие расчёты делает [инженерный калькулятор](/calc): сечение кабеля, отопление, водоснабжение, канализация и объёмы материалов по СНиП РК. Если нужен проект сетей целиком — это [Инжиниринг и ПСД](/engineering)."},
	{[]string{"проект", "псд", "чертеж", "чертёж", "технадзор", "согласован", "архитект", "экспертиз"},
		"Проект, инженерные сети и технадзор за стройкой — в разделе [Инжиниринг и ПСД](/engineering). Опишите объект — площадь, этажность, что нужно, — и там подберут пакет документов."},
	{[]string{"снип", "гост", "норм", "сп рк", "требован"},
		"Опираюсь на СНиП РК, СП РК и ГОСТ. Уточните, что проверяем — фундамент, утепление, электрику или сети, — подскажу ключевые требования. Точные инженерные расчёты — в [инженерном калькуляторе](/calc)."},
	{[]string{"бесплатн", "платн", "подписк", "тариф", "комисси"},
		"Каталоги материалов, глобальный поиск по 47 площадкам, смета по фото, калькулятор и проверка дефектов — **бесплатно**. Платные только модули для застройщиков и расширенная аналитика. Для бригад лента заказов — без комиссий."},
	{[]string{"оплат", "оплачива", "карт", "кошел", "эскроу", "гарант", "возврат", "деньги"},
		"Онлайн-оплата на сайте ещё подключается, деньги на платформе не хранятся. Сейчас бронь и заказ оформляются без предоплаты, а оплату вы проводите напрямую исполнителю, владельцу техники или поставщику. При заказе на внешних площадках (Kaspi, AliExpress, Temu и др.) оплата идёт напрямую на самой площадке."},
	{[]string{"приложен", "андроид", "android", "ios", "айфон", "iphone", "скачать", "apk"},
		"Сайт полностью работает в мобильном браузере. Для Android доступны приложения **QazGost Engineer** (инженер), **QazGost Executor** (мастер), **QazGost CRM** (менеджер) и единое приложение **QazGost** — ссылки на скачивание есть прямо на сайте."},
	{[]string{"регистрац", "зарегистр", "аккаунт", "войти", "вход", "кабинет", "логин", "пароль"},
		"Зарегистрироваться можно кнопкой «Регистрация» вверху сайта — это бесплатно. Если не получается войти или забыли пароль — напишите в WhatsApp: +7 771 698 38 69, помогут. [Зарегистрироваться](auth:register)"},
}

type kzCityInfo struct {
	name   string
	stems  []string
	hub    string // main | regional | remote
}

var kzCitiesList = []kzCityInfo{
	{"Алматы", []string{"алмат"}, "main"},
	{"Астана", []string{"астан", "нур-султан"}, "main"},
	{"Шымкент", []string{"шымкент", "чимкент"}, "main"},
	{"Караганда", []string{"караганд"}, "regional"},
	{"Актобе", []string{"актоб", "актюб"}, "regional"},
	{"Атырау", []string{"атырау"}, "regional"},
	{"Актау", []string{"актау"}, "remote"},
	{"Павлодар", []string{"павлодар"}, "regional"},
	{"Усть-Каменогорск", []string{"усть-камен", "оскемен", "өскемен"}, "regional"},
	{"Семей", []string{"семей", "семипалат"}, "regional"},
	{"Костанай", []string{"костана"}, "regional"},
	{"Тараз", []string{"тараз"}, "regional"},
	{"Кызылорда", []string{"кызылорд"}, "remote"},
	{"Уральск", []string{"уральск", "орал"}, "regional"},
	{"Петропавловск", []string{"петропавл"}, "regional"},
	{"Туркестан", []string{"туркестан"}, "regional"},
	{"Талдыкорган", []string{"талдыкорг"}, "regional"},
	{"Кокшетау", []string{"кокшетау"}, "regional"},
	{"Жезказган", []string{"жезказг"}, "remote"},
	{"Экибастуз", []string{"экибастуз"}, "remote"},
}

func detectCity(q, fallback string) string {
	low := strings.ToLower(q)
	for _, c := range kzCitiesList {
		for _, st := range c.stems {
			if strings.Contains(low, st) {
				return c.name
			}
		}
	}
	return strings.TrimSpace(fallback)
}

func cityHub(city string) string {
	low := strings.ToLower(city)
	for _, c := range kzCitiesList {
		if strings.ToLower(c.name) == low {
			return c.hub
		}
	}
	return "main"
}

func regionCoeffForCity(city string) float64 {
	if city == "" {
		return 1.0
	}
	regs := services.GetPriceDBService().GetRegions()
	if c, ok := regs[city]; ok && c > 0 {
		return c
	}
	return 1.0
}

// buildQuickEstimateContext считает готовый ориентировочный просчёт ремонта или строительства
// с 3 вариантами (Эконом / Стандарт / Премиум) и региональной поправкой по городу.
func buildQuickEstimateContext(question, city string) string {
	low := strings.ToLower(question)
	area, unit := quantity(question)
	if area <= 0 || unit != "м²" {
		return ""
	}
	var title string
	var eco, std, prem float64 // ₸/м² (работа + материалы)
	switch {
	case hasAny(low, "ремонт", "отделк", "квартир", "офис", "комнат"):
		title = "Ремонт и отделка под ключ"
		eco, std, prem = 42000, 72000, 125000
	case hasAny(low, "строительств", "постро", "дом", "коттедж", "коробк"):
		title = "Строительство дома (коробка + инженерия)"
		eco, std, prem = 220000, 310000, 440000
	case hasAny(low, "фундамент"):
		title = "Устройство фундамента (работа + материалы)"
		eco, std, prem = 38000, 56000, 82000
	case hasAny(low, "кровл", "крыш"):
		title = "Монтаж кровли под ключ"
		eco, std, prem = 18000, 28000, 45000
	case hasAny(low, "фасад", "утеплен"):
		title = "Фасадные работы с утеплением"
		eco, std, prem = 16000, 26000, 42000
	default:
		return ""
	}
	coef := regionCoeffForCity(city)
	loc := "средние цены по РК"
	if city != "" {
		loc = fmt.Sprintf("г. %s (коэфф. ×%.2f)", city, coef)
	}
	tEco := math.Round(area * eco * coef)
	tStd := math.Round(area * std * coef)
	tPrem := math.Round(area * prem * coef)
	days := int(math.Max(5, math.Round(area*0.45)))
	return fmt.Sprintf(
		"Быстрый расчёт сметы (%s, %.0f м², %s):\n"+
			"- **Эконом**: ~**%s ₸** (~%s ₸/м²)\n"+
			"- **Стандарт**: ~**%s ₸** (~%s ₸/м²)\n"+
			"- **Премиум**: ~**%s ₸** (~%s ₸/м²)\n"+
			"- Ориентировочный срок работ: **%d–%d дней**.\n"+
			"Точную детализацию по работам, материалам и смете PDF/Excel можно получить в [Смете по фото](auth:register), а материалы подобрать в [Маркетплейсе материалов](/materials).",
		title, area, loc,
		formatPrice(tEco), formatPrice(eco*coef),
		formatPrice(tStd), formatPrice(std*coef),
		formatPrice(tPrem), formatPrice(prem*coef),
		days, int(math.Round(float64(days)*1.35)),
	)
}

type assistantStore struct {
	name    string
	flag    string
	baseMin int
	baseMax int
	local   bool
	urlFn   func(q string) string
}

var assistantStores = []assistantStore{
	{"Kaspi.kz", "🇰🇿", 1, 3, true, func(q string) string { return "https://kaspi.kz/shop/search/?text=" + url.QueryEscape(q) }},
	{"Wildberries KZ", "🇰🇿", 2, 5, true, func(q string) string { return "https://www.wildberries.kz/catalog/0/search.aspx?search=" + url.QueryEscape(q) }},
	{"Ozon KZ", "🇰🇿", 3, 7, true, func(q string) string { return "https://www.ozon.kz/search/?text=" + url.QueryEscape(q) }},
	{"Комфорт", "🇰🇿", 1, 3, true, func(q string) string { return "https://komfort.kz/search/?q=" + url.QueryEscape(q) }},
	{"AliExpress", "🇨🇳", 12, 25, false, func(q string) string { return "https://www.aliexpress.com/w/wholesale-" + url.QueryEscape(q) + ".html" }},
	{"Temu", "🇨🇳", 10, 18, false, func(q string) string { return "https://www.temu.com/search_result.html?search_key=" + url.QueryEscape(q) }},
	{"Trendyol", "🇹🇷", 7, 14, false, func(q string) string { return "https://www.trendyol.com/sr?q=" + url.QueryEscape(q) }},
	{"Лемана ПРО", "🇷🇺", 5, 12, false, func(q string) string { return "https://lemanapro.ru/search/?q=" + url.QueryEscape(q) }},
}

var marketItemKeywords = []struct {
	needle string
	label  string
}{
	{"дверная ручка", "дверная ручка"},
	{"дверную ручку", "дверная ручка"},
	{"ручка двер", "дверная ручка"},
	{"ручку двер", "дверная ручка"},
	{"смесител", "смеситель"},
	{"кран", "кран шаровой"},
	{"плитк", "плитка керамическая"},
	{"керамогранит", "керамогранит"},
	{"цемент", "цемент"},
	{"ламинат", "ламинат"},
	{"гипсокартон", "гипсокартон"},
	{"краск", "краска для стен"},
	{"кабел", "кабель ВВГ"},
	{"розетк", "розетка"},
	{"перфоратор", "перфоратор"},
	{"шурупов", "шуруповёрт"},
	{"унитаз", "унитаз"},
	{"радиатор", "радиатор отопления"},
	{"дверь", "дверь межкомнатная"},
	{"замок", "замок дверной"},
	{"саморез", "саморезы"},
	{"арматур", "арматура"},
	{"утеплител", "утеплитель минвата"},
	{"минват", "утеплитель минвата"},
	{"профнастил", "профнастил"},
	{"штукатурк", "штукатурка гипсовая"},
	{"клей для плит", "клей для плитки"},
}

func extractShoppingItem(q string) string {
	low := strings.ToLower(q)
	for _, kw := range marketItemKeywords {
		if strings.Contains(low, kw.needle) {
			return kw.label
		}
	}
	return ""
}

// buildMarketplaceContext формирует прямые ссылки на заказ товара и точные сроки доставки в город.
func buildMarketplaceContext(question, city string) string {
	low := strings.ToLower(question)
	asksMarket := hasAny(low, "алиэкспресс", "aliexpress", "тему", "temu", "каспи", "kaspi", "озон", "ozon",
		"валдбер", "wildberries", "амазон", "amazon", "трендиол", "trendyol", "1688", "маркетплейс",
		"площадк", "где купить", "где заказать", "сколько идет достав", "сколько идёт достав", "срок достав")
	item := extractShoppingItem(question)
	if !asksMarket && !(item != "" && hasAny(low, "купить", "заказать", "найти", "нужен", "нужна", "нужны", "доставк")) {
		return ""
	}
	if city == "" {
		city = "Алматы"
	}
	hub := cityHub(city)
	addMin, addMax := 0, 0
	if hub == "regional" {
		addMin, addMax = 1, 2
	} else if hub == "remote" {
		addMin, addMax = 2, 4
	}

	searchQuery := item
	if searchQuery == "" {
		searchQuery = "стройматериалы"
	}

	var b strings.Builder
	if item != "" {
		fmt.Fprintf(&b, "Прямые ссылки и сроки доставки «%s» в г. %s:\n", item, city)
	} else {
		fmt.Fprintf(&b, "Ориентировочные сроки доставки с площадок в г. %s:\n", city)
	}
	for _, st := range assistantStores {
		mn, mx := st.baseMin+addMin, st.baseMax+addMax
		icon := "✈️"
		if mx <= 5 {
			icon = "⚡"
		} else if mx <= 12 {
			icon = "🚚"
		}
		fmt.Fprintf(&b, "- [%s %s](%s) — %s **%d–%d дн.**\n", st.flag, st.name, st.urlFn(searchQuery), icon, mn, mx)
	}
	b.WriteString("\nВсе 47 площадок мира с карточками и сравнением сроков — в [Маркетплейсе материалов](/materials) (вкладка «🌍 Площадки мира»).")
	return b.String()
}

func knowledgeAnswer(question string, prices []services.PriceItem) string {
	return knowledgeAnswerFull(question, "", prices, "", "")
}

func knowledgeAnswerFull(question, city string, prices []services.PriceItem, estCtx, mktCtx string) string {
	q := strings.ToLower(strings.TrimSpace(question))
	words := strings.Fields(q)
	if len(words) <= 4 && hasAny(q, "привет", "здравств", "салем", "сәлем", "салам", "добрый", "хай", "hello", "ассалам") {
		return "Сәлем! Я LinkVeAI — ИИ-ассистент QazGost. Помогу с любым вопросом по сайту: посчитаю смету или ремонт, найду нужный товар на 47 маркетплейсах (Kaspi, AliExpress, Temu, WB, Ozon и др.) со сроками доставки, подскажу цены, бригаду или спецтехнику. Что ищем или считаем?"
	}
	if hasAny(q, "спасибо", "рахмет", "благодар") && len(words) <= 5 {
		return "Пожалуйста! Если появятся вопросы по стройке, расчётам или маркетплейсам — я здесь."
	}

	if estCtx != "" {
		return estCtx
	}
	if mktCtx != "" {
		if len(prices) > 0 && wantsPrice(q) {
			return priceAnswer(q, prices) + "\n\n" + mktCtx
		}
		return mktCtx
	}

	price := wantsPrice(q)
	if len(prices) > 0 && (price || !matchesTopic(q)) {
		return priceAnswer(q, prices)
	}
	for _, t := range kbTopics {
		if hasAny(q, t.keys...) {
			if price && len(prices) == 0 && strings.Contains(t.answer, "смет") {
				break
			}
			return t.answer
		}
	}
	if price {
		return "Точной позиции под этот запрос в базе не нашёл. Напишите конкретнее — вид работ или материал и объём, например «штукатурка стен 60 м²», «ремонт квартиры 55 м² в Астане» или «где купить дверную ручку». Полную смету соберёт [Смета по фото](auth:register), а товары по миру — [Маркетплейс материалов](/materials)."
	}
	return "Я помогаю по всем разделам QazGost:\n- **Просчёты и сметы**: напишите, например, «посчитай ремонт 60 м² в Алматы» или «стяжка пола 50 м²»;\n- **Маркетплейсы (47 площадок мира)**: «где купить дверную ручку в Караганде» или «сроки доставки с AliExpress и Temu»;\n- **Стройка**: бригады, спецтехника, проверка трещин, инженерный калькулятор и ПСД.\n\nНапишите ваш вопрос — сразу посчитаю или подберу ссылки!"
}

func matchesTopic(q string) bool {
	for _, t := range kbTopics {
		if hasAny(q, t.keys...) {
			return true
		}
	}
	return false
}

func priceAnswer(q string, prices []services.PriceItem) string {
	var b strings.Builder
	qty, unit := quantity(q)
	b.WriteString("Вот что есть в базе QazGost (средние цены по РК, без доставки):\n")
	shown := 0
	for _, it := range prices {
		if shown >= 5 {
			break
		}
		fmt.Fprintf(&b, "- **%s** — %s ₸ за %s", it.Name, formatPrice(it.Price), unitAcc(it.Unit))
		if qty > 0 && sameUnit(it.Unit, unit) {
			sum := it.Price * qty
			fmt.Fprintf(&b, " → %s ≈ **%s ₸**", qtyPhrase(qty, unit), formatPrice(sum))
		}
		b.WriteString("\n")
		shown++
	}
	kinds := map[string]int{}
	units := map[string]int{}
	for _, it := range prices {
		k := it.Type
		u := strings.ToLower(it.Unit)
		if strings.Contains(u, "смен") || strings.Contains(u, "час") {
			k = "equipment"
		}
		kinds[k]++
		units[u]++
	}
	topUnit, n := "", 0
	for u, c := range units {
		if c > n {
			topUnit, n = u, c
		}
	}
	b.WriteString("\n")
	if qty == 0 {
		hint := "«на 40 м²»"
		switch {
		case strings.Contains(topUnit, "смен"):
			hint = "«на 3 смены»"
		case strings.Contains(topUnit, "м³"), strings.Contains(topUnit, "м3"):
			hint = "«на 5 м³»"
		case strings.Contains(topUnit, "меш"):
			hint = "«20 мешков»"
		case strings.Contains(topUnit, "шт"):
			hint = "«100 шт»"
		case topUnit == "м" || strings.Contains(topUnit, "п.м"):
			hint = "«на 30 м»"
		}
		b.WriteString("Напишите объём — например, " + hint + ", — и я посчитаю сумму. ")
	}
	switch {
	case kinds["equipment"] >= kinds["material"] && kinds["equipment"] >= kinds["work"]:
		b.WriteString("Ставки зависят от города и машины. Забронировать технику на смену можно в разделе [Спецтехника](/equipment), бронь без предоплаты.")
	case kinds["material"] >= kinds["work"]:
		b.WriteString("Цены зависят от региона и объёма. Заказать с доставкой — в разделе [Стройматериалы](/materials).")
	case kinds["work"] == len(prices):
		b.WriteString("Это расценки на работу без материалов. Полную смету с материалами и тремя вариантами цены соберёт [Смета по фото](auth:register), а исполнителя найдёте в [каталоге подрядчиков](/catalog).")
	default:
		b.WriteString("Цены зависят от региона и объёма. Полную смету с работами и материалами соберёт [Смета по фото](auth:register), а исполнителя найдёте в [каталоге подрядчиков](/catalog).")
	}
	return b.String()
}

func chunkWords(s string, n int) []string {
	var out []string
	var cur strings.Builder
	count := 0
	for _, r := range s {
		cur.WriteRune(r)
		if r == ' ' || r == '\n' {
			count++
			if count >= n {
				out = append(out, cur.String())
				cur.Reset()
				count = 0
			}
		}
	}
	if cur.Len() > 0 {
		out = append(out, cur.String())
	}
	return out
}
