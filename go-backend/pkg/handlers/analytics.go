package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/middleware"
)

type AnalyticsHandler struct {
	mu       sync.Mutex
	geoCache map[string]geoCacheEntry
	geoFetch func(ip string) ipGeoInfo
}

type ipGeoInfo struct {
	Country     string
	CountryCode string
	Region      string
	City        string
}

type geoCacheEntry struct {
	info      ipGeoInfo
	expiresAt time.Time
}

func NewAnalyticsHandler() *AnalyticsHandler {
	return &AnalyticsHandler{
		geoCache: map[string]geoCacheEntry{},
		geoFetch: fetchIPGeoHTTPS,
	}
}

var countryNamesRU = map[string]string{
	"KZ": "Казахстан",
	"RU": "Россия",
	"UZ": "Узбекистан",
	"KG": "Кыргызстан",
	"BY": "Беларусь",
	"UA": "Украина",
	"AZ": "Азербайджан",
	"AM": "Армения",
	"GE": "Грузия",
	"TJ": "Таджикистан",
	"TM": "Туркменистан",
	"TR": "Турция",
	"AE": "ОАЭ",
	"CN": "Китай",
	"US": "США",
	"DE": "Германия",
	"GB": "Великобритания",
	"FR": "Франция",
	"KR": "Южная Корея",
	"JP": "Япония",
	"PL": "Польша",
	"NL": "Нидерланды",
}

var kzCitiesSet = map[string]bool{
	"алматы": true, "астана": true, "шымкент": true, "караганда": true, "актау": true,
	"актобе": true, "атырау": true, "тараз": true, "павлодар": true, "усть-каменогорск": true,
	"семей": true, "костанай": true, "кызылорда": true, "петропавловск": true, "уральск": true,
	"талдыкорган": true, "кокшетау": true, "туркестан": true, "жезказган": true, "темиртау": true,
}

var kzTimezones = map[string]bool{
	"Asia/Almaty": true, "Asia/Qyzylorda": true, "Asia/Aqtobe": true, "Asia/Aqtau": true,
	"Asia/Atyrau": true, "Asia/Oral": true, "Asia/Qostanay": true,
}

func countryNameForCode(code, fallback string) string {
	c := strings.ToUpper(strings.TrimSpace(code))
	if ru, ok := countryNamesRU[c]; ok {
		return ru
	}
	if fb := strings.TrimSpace(fallback); fb != "" {
		return fb
	}
	if c != "" {
		return c
	}
	return "Не определена"
}

func isPublicIP(ipStr string) bool {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return false
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsMulticast() || ip.IsUnspecified() {
		return false
	}
	cgnat := &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}
	if ip4 := ip.To4(); ip4 != nil && cgnat.Contains(ip4) {
		return false
	}
	return true
}

func hashClientIP(ip string) string {
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return ""
	}
	sum := sha256.Sum256([]byte("qazgost_visit:" + ip))
	return hex.EncodeToString(sum[:12])
}

var geoHTTPClient = &http.Client{Timeout: 1500 * time.Millisecond}

func fetchIPGeoHTTPS(ip string) ipGeoInfo {
	if !isPublicIP(ip) {
		return ipGeoInfo{}
	}
	u := "https://ipwho.is/" + url.PathEscape(ip) + "?fields=success,country,country_code,region,city&lang=ru"
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return ipGeoInfo{}
	}
	req.Header.Set("User-Agent", "QazGost-Analytics/1.0")
	resp, err := geoHTTPClient.Do(req)
	if err != nil {
		return ipGeoInfo{}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return ipGeoInfo{}
	}
	var payload struct {
		Success     bool   `json:"success"`
		Country     string `json:"country"`
		CountryCode string `json:"country_code"`
		Region      string `json:"region"`
		City        string `json:"city"`
	}
	if json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 8<<10)).Decode(&payload) != nil || !payload.Success {
		return ipGeoInfo{}
	}
	return ipGeoInfo{
		Country:     countryNameForCode(payload.CountryCode, payload.Country),
		CountryCode: strings.ToUpper(strings.TrimSpace(payload.CountryCode)),
		Region:      strings.TrimSpace(payload.Region),
		City:        strings.TrimSpace(payload.City),
	}
}

func (h *AnalyticsHandler) lookupIPGeo(ip string) ipGeoInfo {
	if !isPublicIP(ip) {
		return ipGeoInfo{}
	}
	now := time.Now()
	h.mu.Lock()
	if entry, ok := h.geoCache[ip]; ok && entry.expiresAt.After(now) {
		h.mu.Unlock()
		return entry.info
	}
	h.mu.Unlock()

	info := ipGeoInfo{}
	if h.geoFetch != nil {
		info = h.geoFetch(ip)
	}

	h.mu.Lock()
	if len(h.geoCache) > 5000 {
		for k, v := range h.geoCache {
			if !v.expiresAt.After(now) || len(h.geoCache) > 4000 {
				delete(h.geoCache, k)
			}
		}
	}
	ttl := 24 * time.Hour
	if info.Country == "" && info.City == "" {
		ttl = 15 * time.Minute
	}
	h.geoCache[ip] = geoCacheEntry{info: info, expiresAt: now.Add(ttl)}
	h.mu.Unlock()
	return info
}

func parseUserAgent(ua string) (deviceType, browser, osName string) {
	u := strings.ToLower(ua)

	switch {
	case strings.Contains(u, "ipad") || strings.Contains(u, "tablet"):
		deviceType = "Tablet"
	case strings.Contains(u, "mobile") || strings.Contains(u, "iphone") || strings.Contains(u, "android"):
		deviceType = "Mobile"
	default:
		deviceType = "Desktop"
	}

	switch {
	case strings.Contains(u, "iphone") || strings.Contains(u, "ipad") || strings.Contains(u, "ipod"):
		osName = "iOS"
	case strings.Contains(u, "android"):
		osName = "Android"
	case strings.Contains(u, "windows"):
		osName = "Windows"
	case strings.Contains(u, "mac os x") || strings.Contains(u, "macintosh"):
		osName = "macOS"
	case strings.Contains(u, "linux"):
		osName = "Linux"
	default:
		osName = "Другая"
	}

	switch {
	case strings.Contains(u, "yabrowser"):
		browser = "Яндекс"
	case strings.Contains(u, "edg/"):
		browser = "Edge"
	case strings.Contains(u, "opr/") || strings.Contains(u, "opera"):
		browser = "Opera"
	case strings.Contains(u, "firefox"):
		browser = "Firefox"
	case strings.Contains(u, "chrome") || strings.Contains(u, "crios"):
		browser = "Chrome"
	case strings.Contains(u, "safari"):
		browser = "Safari"
	default:
		browser = "Другой"
	}
	return deviceType, browser, osName
}

func cleanReferrerHost(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "Прямой заход"
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return "Прямой заход"
	}
	host := strings.ToLower(strings.TrimPrefix(u.Hostname(), "www."))
	if host == "" || host == "qazgost.kz" || host == "qazgost.com" || host == "localhost" {
		return "Внутренний переход"
	}
	return host
}

// RecordVisit — POST /api/v1/analytics/visit (публичный приём событий посещения).
func (h *AnalyticsHandler) RecordVisit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
		return
	}
	var body struct {
		VisitorID  string `json:"visitorId"`
		SessionID  string `json:"sessionId"`
		Path       string `json:"path"`
		City       string `json:"city"`
		CitySource string `json:"citySource"`
		Referrer   string `json:"referrer"`
		Lang       string `json:"lang"`
		Timezone   string `json:"timezone"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные события")
		return
	}

	ip := middleware.ClientIP(r)
	uid, _ := currentUser(r)

	// 1. Заголовки edge-прокси (Cloudflare / Vercel / Nginx)
	headerCountryCode := strings.ToUpper(strings.TrimSpace(firstNonEmpty(
		r.Header.Get("CF-IPCountry"),
		r.Header.Get("X-Vercel-IP-Country"),
		r.Header.Get("X-Country-Code"),
	)))
	if headerCountryCode == "XX" || headerCountryCode == "T1" {
		headerCountryCode = ""
	}
	headerCity := strings.TrimSpace(firstNonEmpty(
		r.Header.Get("CF-IPCity"),
		r.Header.Get("X-Vercel-IP-City"),
		r.Header.Get("X-City"),
	))
	headerRegion := strings.TrimSpace(firstNonEmpty(
		r.Header.Get("X-Vercel-IP-Country-Region"),
		r.Header.Get("X-Region"),
	))

	var geo ipGeoInfo
	if headerCountryCode == "" || headerCity == "" {
		geo = h.lookupIPGeo(ip)
	}

	countryCode := firstNonEmpty(headerCountryCode, geo.CountryCode)
	country := countryNameForCode(countryCode, geo.Country)
	region := firstNonEmpty(headerRegion, geo.Region)

	city := strings.TrimSpace(body.City)
	citySource := strings.TrimSpace(body.CitySource)
	ipCity := firstNonEmpty(headerCity, geo.City)
	if ipCity != "" && (city == "" || citySource == "" || citySource == "auto") {
		if city == "" || (citySource == "auto" && ipCity != "") {
			city = ipCity
			citySource = "ip"
		}
	}
	if city == "" {
		city = "Не определён"
		citySource = "unknown"
	} else if citySource == "" {
		citySource = "client"
	}

	if (country == "Не определена" || countryCode == "") && (kzCitiesSet[strings.ToLower(city)] || kzTimezones[strings.TrimSpace(body.Timezone)]) {
		country = "Казахстан"
		countryCode = "KZ"
	}

	deviceType, browser, osName := parseUserAgent(r.UserAgent())
	path := strings.TrimSpace(body.Path)
	if path == "" || !strings.HasPrefix(path, "/") {
		path = "/"
	}

	err := database.RecordSiteVisit(database.SiteVisit{
		VisitorID:   body.VisitorID,
		SessionID:   body.SessionID,
		UserID:      uid,
		Country:     country,
		CountryCode: countryCode,
		City:        city,
		CitySource:  citySource,
		Region:      region,
		Path:        path,
		Referrer:    cleanReferrerHost(body.Referrer),
		DeviceType:  deviceType,
		Browser:     browser,
		OS:          osName,
		Lang:        body.Lang,
		Timezone:    body.Timezone,
		IPHash:      hashClientIP(ip),
	})
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]interface{}{"ok": false})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"country": country,
		"city":    city,
	})
}

// AdminVisits — GET /api/v1/admin/visits?days=30&country=&city=&limit=50
func (h *AnalyticsHandler) AdminVisits(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
		return
	}
	if _, _, ok := adminOnly(w, r); !ok {
		return
	}
	q := r.URL.Query()
	days := queryInt(r, "days", 30, 1, 90)
	limit := queryInt(r, "limit", 40, 1, 100)
	res := database.GetVisitAnalytics(days, q.Get("country"), q.Get("city"), limit)
	writeJSON(w, http.StatusOK, res)
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	}
	return ""
}
