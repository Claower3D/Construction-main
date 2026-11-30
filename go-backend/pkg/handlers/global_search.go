package handlers

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// GlobalProduct — живая карточка товара с внешней открытой площадки для глобального поиска
type GlobalProduct struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Description    string `json:"description"`
	Image          string `json:"image"`
	PriceKZT       int    `json:"priceKzt"`
	PriceOriginal  string `json:"priceOriginal,omitempty"`
	URL            string `json:"url"`
	Store          string `json:"store"`
	Flag           string `json:"flag"`
	Region         string `json:"region"`
	DeliveryMin    int    `json:"deliveryMin"`
	DeliveryMax    int    `json:"deliveryMax"`
	DeliveryMethod string `json:"deliveryMethod"`
}

type globalCacheEntry struct {
	items     []GlobalProduct
	expiresAt time.Time
}

type GlobalSearchHandler struct {
	client *http.Client
	mu     sync.RWMutex
	cache  map[string]globalCacheEntry
}

func NewGlobalSearchHandler() *GlobalSearchHandler {
	return &GlobalSearchHandler{
		client: &http.Client{Timeout: 4500 * time.Millisecond},
		cache:  make(map[string]globalCacheEntry),
	}
}

// Search — GET /api/v1/marketplace/global-search?q=...&limit=12
// Ищет реальные товары с открытых торговых каталогов с фото, ценой и прямой ссылкой «Заказать».
func (h *GlobalSearchHandler) Search(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if len([]rune(q)) < 2 {
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"query": q,
			"items": []GlobalProduct{},
		})
		return
	}
	limit := 12
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n >= 1 && n <= 24 {
			limit = n
		}
	}

	key := strings.ToLower(q) + ":" + strconv.Itoa(limit)
	h.mu.RLock()
	if entry, ok := h.cache[key]; ok && time.Now().Before(entry.expiresAt) {
		h.mu.RUnlock()
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"query":  q,
			"items":  entry.items,
			"cached": true,
		})
		return
	}
	h.mu.RUnlock()

	items := h.fetchOnliner(q, limit)

	h.mu.Lock()
	if len(h.cache) > 250 {
		h.cache = make(map[string]globalCacheEntry)
	}
	h.cache[key] = globalCacheEntry{
		items:     items,
		expiresAt: time.Now().Add(10 * time.Minute),
	}
	h.mu.Unlock()

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"query": q,
		"items": items,
	})
}

func (h *GlobalSearchHandler) fetchOnliner(query string, limit int) []GlobalProduct {
	u := "https://catalog.onliner.by/sdapi/catalog.api/search/products?query=" + url.QueryEscape(query)
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return []GlobalProduct{}
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; QazGostSearch/1.0)")
	req.Header.Set("Accept", "application/json")

	resp, err := h.client.Do(req)
	if err != nil || resp == nil {
		return []GlobalProduct{}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return []GlobalProduct{}
	}

	var payload struct {
		Products []struct {
			ID          int    `json:"id"`
			FullName    string `json:"full_name"`
			Name        string `json:"name"`
			Description string `json:"description"`
			HTMLURL     string `json:"html_url"`
			Images      struct {
				Header string `json:"header"`
			} `json:"images"`
			Prices *struct {
				PriceMin *struct {
					Amount   string `json:"amount"`
					Currency string `json:"currency"`
				} `json:"price_min"`
			} `json:"prices"`
		} `json:"products"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return []GlobalProduct{}
	}

	out := make([]GlobalProduct, 0, limit)
	for _, p := range payload.Products {
		if len(out) >= limit {
			break
		}
		title := strings.TrimSpace(p.FullName)
		if title == "" {
			title = strings.TrimSpace(p.Name)
		}
		if title == "" || p.HTMLURL == "" {
			continue
		}
		img := strings.TrimSpace(p.Images.Header)
		if strings.HasPrefix(img, "//") {
			img = "https:" + img
		}
		priceKzt := 0
		priceOrig := ""
		if p.Prices != nil && p.Prices.PriceMin != nil && p.Prices.PriceMin.Amount != "" {
			if val, err := strconv.ParseFloat(p.Prices.PriceMin.Amount, 64); err == nil && val > 0 {
				// 1 BYN ≈ 155 KZT
				priceKzt = int(math.Round(val * 155))
				priceOrig = fmt.Sprintf("%.2f %s", val, p.Prices.PriceMin.Currency)
			}
		}
		out = append(out, GlobalProduct{
			ID:             fmt.Sprintf("onliner-%d", p.ID),
			Title:          title,
			Description:    strings.TrimSpace(p.Description),
			Image:          img,
			PriceKZT:       priceKzt,
			PriceOriginal:  priceOrig,
			URL:            p.HTMLURL,
			Store:          "Onliner",
			Flag:           "🇧🇾",
			Region:         "other",
			DeliveryMin:    6,
			DeliveryMax:    12,
			DeliveryMethod: "ТК из Беларуси в РК",
		})
	}
	return out
}
