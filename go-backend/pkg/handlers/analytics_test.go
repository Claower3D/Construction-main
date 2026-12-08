package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"qazgost-ai/backend/pkg/database"
)

func TestAnalyticsHelpers(t *testing.T) {
	dev, br, osName := parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1")
	if dev != "Mobile" || br != "Chrome" || osName != "iOS" {
		t.Fatalf("unexpected mobile UA parse: dev=%s br=%s os=%s", dev, br, osName)
	}

	dev, br, osName = parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 YaBrowser/24.7.0.0 Safari/537.36")
	if dev != "Desktop" || br != "Яндекс" || osName != "Windows" {
		t.Fatalf("unexpected desktop UA parse: dev=%s br=%s os=%s", dev, br, osName)
	}

	if got := cleanReferrerHost("https://www.google.com/search?q=qazgost"); got != "google.com" {
		t.Fatalf("expected google.com, got %q", got)
	}
	if got := cleanReferrerHost("https://qazgost.kz/?Karaganda/"); got != "Внутренний переход" {
		t.Fatalf("expected internal referrer, got %q", got)
	}
	if got := countryNameForCode("kz", "Kazakhstan"); got != "Казахстан" {
		t.Fatalf("expected Казахстан, got %q", got)
	}
	if h1, h2 := hashClientIP("8.8.8.8"), hashClientIP("8.8.8.8"); h1 == "" || h1 == "8.8.8.8" || h1 != h2 {
		t.Fatalf("invalid IP hash: %q", h1)
	}
}

func TestRecordVisitAndAdminAccess(t *testing.T) {
	h := NewAnalyticsHandler()
	h.geoFetch = func(ip string) ipGeoInfo {
		return ipGeoInfo{Country: "Казахстан", CountryCode: "KZ", City: "Караганда"}
	}

	// Non-admin / guest cannot read /api/v1/admin/visits
	for _, role := range []string{"", "customer", "manager", "engineer"} {
		rec := adminCall(h.AdminVisits, http.MethodGet, "/api/v1/admin/visits?days=30", nil, "user1", role)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("role %q expected 403, got %d", role, rec.Code)
		}
	}

	// Public POST records or responds cleanly with resolved country & city
	body := `{"visitorId":"v_test_1","sessionId":"s_test_1","path":"/materials","city":"Караганда","citySource":"url","timezone":"Asia/Almaty"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/analytics/visit", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("CF-IPCountry", "KZ")
	req.RemoteAddr = "203.0.113.10:50000"
	rec := httptest.NewRecorder()
	h.RecordVisit(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("RecordVisit expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var postResp struct {
		OK      bool   `json:"ok"`
		Country string `json:"country"`
		City    string `json:"city"`
	}
	_ = json.NewDecoder(rec.Body).Decode(&postResp)
	if postResp.Country != "Казахстан" || postResp.City != "Караганда" {
		t.Fatalf("unexpected resolved geo: %+v", postResp)
	}

	// Admin read works cleanly even when DB is nil (and aggregates when DB is connected)
	admRec := adminCall(h.AdminVisits, http.MethodGet, "/api/v1/admin/visits?days=7", nil, "admin1", "admin")
	if admRec.Code != http.StatusOK {
		t.Fatalf("AdminVisits expected 200, got %d", admRec.Code)
	}
	var stats database.VisitAnalytics
	if err := json.NewDecoder(admRec.Body).Decode(&stats); err != nil {
		t.Fatalf("decode AdminVisits response: %v", err)
	}
	if len(stats.PerDay) != 7 {
		t.Fatalf("expected 7 days padded in PerDay, got %d", len(stats.PerDay))
	}
}
