package database

import (
	"fmt"
	"strings"
	"time"
)

// SiteVisit — событие захода пользователя на сайт (без хранения открытого IP).
type SiteVisit struct {
	VisitorID   string
	SessionID   string
	UserID      string
	Country     string
	CountryCode string
	City        string
	CitySource  string
	Region      string
	Path        string
	Referrer    string
	DeviceType  string
	Browser     string
	OS          string
	Lang        string
	Timezone    string
	IPHash      string
}

type CountryStat struct {
	Name    string  `json:"name"`
	Code    string  `json:"code"`
	Count   int     `json:"count"`
	Unique  int     `json:"unique"`
	Percent float64 `json:"percent"`
}

type CityStat struct {
	Name    string  `json:"name"`
	Country string  `json:"country"`
	Count   int     `json:"count"`
	Unique  int     `json:"unique"`
	Percent float64 `json:"percent"`
}

type LabelCountStat struct {
	Name    string  `json:"name"`
	Count   int     `json:"count"`
	Percent float64 `json:"percent"`
}

type DayVisitCount struct {
	Date   string `json:"date"`
	Count  int    `json:"count"`
	Unique int    `json:"unique"`
}

type RecentVisit struct {
	ID          int64  `json:"id"`
	VisitedAt   string `json:"visitedAt"`
	Country     string `json:"country"`
	CountryCode string `json:"countryCode"`
	City        string `json:"city"`
	CitySource  string `json:"citySource"`
	Path        string `json:"path"`
	Referrer    string `json:"referrer"`
	DeviceType  string `json:"deviceType"`
	Browser     string `json:"browser"`
	OS          string `json:"os"`
	Lang        string `json:"lang"`
}

type VisitAnalytics struct {
	GeneratedAt    string           `json:"generatedAt"`
	Days           int              `json:"days"`
	FilterCountry  string           `json:"filterCountry,omitempty"`
	FilterCity     string           `json:"filterCity,omitempty"`
	TotalVisits    int              `json:"totalVisits"`
	UniqueVisitors int              `json:"uniqueVisitors"`
	TodayVisits    int              `json:"todayVisits"`
	CountriesCount int              `json:"countriesCount"`
	CitiesCount    int              `json:"citiesCount"`
	ByCountry      []CountryStat    `json:"byCountry"`
	ByCity         []CityStat       `json:"byCity"`
	ByPath         []LabelCountStat `json:"byPath"`
	ByDevice       []LabelCountStat `json:"byDevice"`
	ByBrowser      []LabelCountStat `json:"byBrowser"`
	ByOS           []LabelCountStat `json:"byOs"`
	BySource       []LabelCountStat `json:"bySource"`
	PerDay         []DayVisitCount  `json:"perDay"`
	Recent         []RecentVisit    `json:"recent"`
}

func trunc(s string, max int) string {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) > max {
		return string(r[:max])
	}
	return s
}

// RecordSiteVisit сохраняет событие посещения сайта в PostgreSQL.
func RecordSiteVisit(v SiteVisit) error {
	if DB == nil {
		return nil
	}
	country := trunc(v.Country, 80)
	if country == "" {
		country = "Не определена"
	}
	city := trunc(v.City, 80)
	if city == "" {
		city = "Не определён"
	}
	path := trunc(v.Path, 200)
	if path == "" {
		path = "/"
	}
	_, err := DB.Exec(`
		INSERT INTO site_visits (
			visitor_id, session_id, user_id, country, country_code, city, city_source,
			region, path, referrer, device_type, browser, os, lang, timezone, ip_hash
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
		trunc(v.VisitorID, 64),
		trunc(v.SessionID, 64),
		trunc(v.UserID, 64),
		country,
		strings.ToUpper(trunc(v.CountryCode, 8)),
		city,
		trunc(v.CitySource, 24),
		trunc(v.Region, 80),
		path,
		trunc(v.Referrer, 160),
		trunc(v.DeviceType, 32),
		trunc(v.Browser, 40),
		trunc(v.OS, 40),
		trunc(v.Lang, 24),
		trunc(v.Timezone, 64),
		trunc(v.IPHash, 32),
	)
	return err
}

func roundPct(part, total int) float64 {
	if total <= 0 {
		return 0
	}
	return float64(int(float64(part)*1000.0/float64(total)+0.5)) / 10.0
}

// GetVisitAnalytics возвращает агрегированную статистику заходов по странам, городам, устройствам и страницам.
func GetVisitAnalytics(days int, filterCountry, filterCity string, recentLimit int) VisitAnalytics {
	if days < 1 {
		days = 30
	}
	if days > 90 {
		days = 90
	}
	if recentLimit < 1 {
		recentLimit = 30
	}
	if recentLimit > 100 {
		recentLimit = 100
	}

	since := time.Now().AddDate(0, 0, -(days - 1))
	start := time.Date(since.Year(), since.Month(), since.Day(), 0, 0, 0, 0, time.Local)

	out := VisitAnalytics{
		GeneratedAt:   time.Now().UTC().Format(time.RFC3339),
		Days:          days,
		FilterCountry: strings.TrimSpace(filterCountry),
		FilterCity:    strings.TrimSpace(filterCity),
		ByCountry:     []CountryStat{},
		ByCity:        []CityStat{},
		ByPath:        []LabelCountStat{},
		ByDevice:      []LabelCountStat{},
		ByBrowser:     []LabelCountStat{},
		ByOS:          []LabelCountStat{},
		BySource:      []LabelCountStat{},
		PerDay:        make([]DayVisitCount, 0, days),
		Recent:        []RecentVisit{},
	}

	dayMap := map[string]DayVisitCount{}
	for i := 0; i < days; i++ {
		d := start.AddDate(0, 0, i).Format("2006-01-02")
		dayMap[d] = DayVisitCount{Date: d}
	}

	if DB == nil {
		for i := 0; i < days; i++ {
			d := start.AddDate(0, 0, i).Format("2006-01-02")
			out.PerDay = append(out.PerDay, dayMap[d])
		}
		return out
	}

	whereParts := []string{"visited_at >= $1"}
	args := []interface{}{start}
	if out.FilterCountry != "" {
		args = append(args, out.FilterCountry)
		whereParts = append(whereParts, fmt.Sprintf("LOWER(country) = LOWER($%d)", len(args)))
	}
	if out.FilterCity != "" {
		args = append(args, out.FilterCity)
		whereParts = append(whereParts, fmt.Sprintf("LOWER(city) = LOWER($%d)", len(args)))
	}
	whereSQL := strings.Join(whereParts, " AND ")

	_ = DB.QueryRow(fmt.Sprintf(`
		SELECT
			COUNT(*),
			COUNT(DISTINCT NULLIF(visitor_id, '')),
			COUNT(DISTINCT CASE WHEN country NOT IN ('', 'Не определена') THEN country END),
			COUNT(DISTINCT CASE WHEN city NOT IN ('', 'Не определён') THEN city END)
		FROM site_visits WHERE %s`, whereSQL), args...).
		Scan(&out.TotalVisits, &out.UniqueVisitors, &out.CountriesCount, &out.CitiesCount)

	todayStart := time.Date(time.Now().Year(), time.Now().Month(), time.Now().Day(), 0, 0, 0, 0, time.Local)
	todayArgs := append([]interface{}{todayStart}, args[1:]...)
	todayWhere := strings.Replace(whereSQL, "visited_at >= $1", "visited_at >= $1", 1)
	_ = DB.QueryRow(fmt.Sprintf(`SELECT COUNT(*) FROM site_visits WHERE %s`, todayWhere), todayArgs...).Scan(&out.TodayVisits)

	// По странам
	if rows, err := DB.Query(fmt.Sprintf(`
		SELECT COALESCE(NULLIF(country, ''), 'Не определена'),
		       MAX(country_code),
		       COUNT(*),
		       COUNT(DISTINCT NULLIF(visitor_id, ''))
		FROM site_visits WHERE %s
		GROUP BY 1 ORDER BY 3 DESC LIMIT 20`, whereSQL), args...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var c CountryStat
			if rows.Scan(&c.Name, &c.Code, &c.Count, &c.Unique) == nil {
				c.Percent = roundPct(c.Count, out.TotalVisits)
				out.ByCountry = append(out.ByCountry, c)
			}
		}
	}

	// По городам
	if rows, err := DB.Query(fmt.Sprintf(`
		SELECT COALESCE(NULLIF(city, ''), 'Не определён'),
		       MAX(COALESCE(NULLIF(country, ''), 'Не определена')),
		       COUNT(*),
		       COUNT(DISTINCT NULLIF(visitor_id, ''))
		FROM site_visits WHERE %s
		GROUP BY 1 ORDER BY 3 DESC LIMIT 30`, whereSQL), args...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var c CityStat
			if rows.Scan(&c.Name, &c.Country, &c.Count, &c.Unique) == nil {
				c.Percent = roundPct(c.Count, out.TotalVisits)
				out.ByCity = append(out.ByCity, c)
			}
		}
	}

	queryLabelGroup := func(expr string, limit int) []LabelCountStat {
		res := []LabelCountStat{}
		rows, err := DB.Query(fmt.Sprintf(`
			SELECT %s AS lbl, COUNT(*)
			FROM site_visits WHERE %s
			GROUP BY 1 ORDER BY 2 DESC LIMIT %d`, expr, whereSQL, limit), args...)
		if err != nil {
			return res
		}
		defer rows.Close()
		for rows.Next() {
			var item LabelCountStat
			if rows.Scan(&item.Name, &item.Count) == nil {
				item.Percent = roundPct(item.Count, out.TotalVisits)
				res = append(res, item)
			}
		}
		return res
	}

	out.ByPath = queryLabelGroup("COALESCE(NULLIF(path, ''), '/')", 15)
	out.ByDevice = queryLabelGroup("COALESCE(NULLIF(device_type, ''), 'Desktop')", 10)
	out.ByBrowser = queryLabelGroup("COALESCE(NULLIF(browser, ''), 'Другой')", 10)
	out.ByOS = queryLabelGroup("COALESCE(NULLIF(os, ''), 'Другая')", 10)
	out.BySource = queryLabelGroup("COALESCE(NULLIF(referrer, ''), 'Прямой заход')", 15)

	// По дням
	if rows, err := DB.Query(fmt.Sprintf(`
		SELECT to_char(visited_at, 'YYYY-MM-DD'),
		       COUNT(*),
		       COUNT(DISTINCT NULLIF(visitor_id, ''))
		FROM site_visits WHERE %s
		GROUP BY 1`, whereSQL), args...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var d string
			var cnt, uniq int
			if rows.Scan(&d, &cnt, &uniq) == nil {
				dayMap[d] = DayVisitCount{Date: d, Count: cnt, Unique: uniq}
			}
		}
	}
	for i := 0; i < days; i++ {
		d := start.AddDate(0, 0, i).Format("2006-01-02")
		out.PerDay = append(out.PerDay, dayMap[d])
	}

	// Журнал последних заходов
	recentArgs := append(append([]interface{}{}, args...), recentLimit)
	if rows, err := DB.Query(fmt.Sprintf(`
		SELECT id, to_char(visited_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
		       country, country_code, city, city_source, path, referrer, device_type, browser, os, lang
		FROM site_visits WHERE %s
		ORDER BY visited_at DESC, id DESC LIMIT $%d`, whereSQL, len(recentArgs)), recentArgs...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var rv RecentVisit
			if rows.Scan(&rv.ID, &rv.VisitedAt, &rv.Country, &rv.CountryCode, &rv.City, &rv.CitySource,
				&rv.Path, &rv.Referrer, &rv.DeviceType, &rv.Browser, &rv.OS, &rv.Lang) == nil {
				out.Recent = append(out.Recent, rv)
			}
		}
	}

	return out
}
