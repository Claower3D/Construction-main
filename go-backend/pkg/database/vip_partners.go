package database

import (
	_ "embed"
	"encoding/json"
	"log"
	"strings"
	"time"
)

// Работы подрядчиков на заводе Qaragandy Power Silicon, которые владелец передал
// списками 29.11.2026: отчёт китайской стороны (55 работ) и записка бригады
// «4 Сварщика» (13 работ). Те же файлы можно загрузить кнопкой «Работы из файла».

//go:embed seed/qaragandy_dhhi.json
var seedQaragandyDHHI []byte

//go:embed seed/qaragandy_svar4.json
var seedQaragandySvar4 []byte

type partnerSeed struct {
	Companies []map[string]any `json:"companies"`
	Works     []map[string]any `json:"works"`
}

// mergePartnerWorks добавляет в документ проекта компании и работы подрядчиков,
// не трогая то, что в нём уже есть. Возвращает новый документ и число добавленных
// работ; 0 — добавлять нечего (эти компании или их работы уже в проекте).
func mergePartnerWorks(data []byte, seeds ...[]byte) ([]byte, int, error) {
	var doc map[string]any
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, 0, err
	}
	companies, _ := doc["companies"].([]any)
	works, _ := doc["works"].([]any)

	hasCompany := map[string]bool{}
	for _, c := range companies {
		if m, ok := c.(map[string]any); ok {
			id, _ := m["id"].(string)
			hasCompany[id] = true
		}
	}
	usedID := map[string]bool{}
	workCompany := map[string]bool{}
	for _, w := range works {
		if m, ok := w.(map[string]any); ok {
			id, _ := m["id"].(string)
			usedID[id] = true
			co, _ := m["company"].(string)
			workCompany[co] = true
		}
	}

	added := 0
	for _, raw := range seeds {
		var seed partnerSeed
		if err := json.Unmarshal(raw, &seed); err != nil {
			return nil, 0, err
		}
		// работы каждой компании добавляем один раз: если владелец уже загрузил
		// этот список сам, второй раз его не кладём
		skip := map[string]bool{}
		for _, c := range seed.Companies {
			id, _ := c["id"].(string)
			if workCompany[id] {
				skip[id] = true
			}
		}
		for _, c := range seed.Companies {
			id, _ := c["id"].(string)
			if id == "" || hasCompany[id] {
				continue
			}
			if len(companies) == 0 {
				// прежние работы должны остаться за своей компанией — заводим её первой
				own := "Наша компания"
				if ct, ok := doc["contractor"].(map[string]any); ok {
					if n, _ := ct["name"].(string); strings.TrimSpace(n) != "" {
						own = strings.TrimSpace(n)
					}
				}
				companies = append(companies, map[string]any{"id": "own", "name": own, "color": "#f6c667"})
				hasCompany["own"] = true
			}
			companies = append(companies, c)
			hasCompany[id] = true
		}
		for _, w := range seed.Works {
			co, _ := w["company"].(string)
			if skip[co] {
				continue
			}
			id, _ := w["id"].(string)
			for usedID[id] {
				id += "x"
			}
			w["id"] = id
			usedID[id] = true
			works = append(works, w)
			added++
		}
	}
	doc["companies"] = companies
	doc["works"] = works
	out, err := json.Marshal(doc)
	return out, added, err
}

// ensureQaragandyPartners — разовая правка: кладёт работы подрядчиков в проект
// завода. Владелец просил, чтобы они были в графике рядом с нашими; без этого
// переключателя компаний в проекте нет, потому что компания в нём одна.
// Если проекта ещё нет, правка повторится при следующем запуске.
func ensureQaragandyPartners() {
	const fix = "vip_qaragandy_partners_2026_11_29"
	if _, err := DB.Exec(`CREATE TABLE IF NOT EXISTS applied_fixes (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL DEFAULT 0)`); err != nil {
		log.Printf("[PostgreSQL] applied_fixes: %v", err)
		return
	}
	var done bool
	if err := DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM applied_fixes WHERE name=$1)`, fix).Scan(&done); err != nil || done {
		return
	}
	var id string
	var data []byte
	err := DB.QueryRow(`SELECT id, data FROM vip_projects WHERE name ILIKE '%Qaragandy Power Silicon%' ORDER BY updated_at DESC LIMIT 1`).Scan(&id, &data)
	if err != nil {
		return // проекта нет — попробуем при следующем запуске
	}
	out, added, err := mergePartnerWorks(data, seedQaragandyDHHI, seedQaragandySvar4)
	if err != nil {
		log.Printf("[PostgreSQL] работы подрядчиков: %v", err)
		return
	}
	if _, err := DB.Exec(`UPDATE vip_projects SET data=$2, version=version+1, updated_at=now() WHERE id=$1`, id, out); err != nil {
		log.Printf("[PostgreSQL] работы подрядчиков: %v", err)
		return
	}
	if _, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING`, fix, time.Now().Unix()); err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
	}
	AddAudit("system", "system", "vip_import", id, "Завод Qaragandy Power Silicon: добавлены компании «Китайцы» и «4 Сварщика» и их работы (разовая правка)")
	log.Printf("✅ [PostgreSQL] В проект завода добавлено работ подрядчиков: %d", added)
}
