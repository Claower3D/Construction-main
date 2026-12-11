package database

import (
	"strings"
	"time"

	"github.com/lib/pq"

	"qazgost-ai/backend/pkg/models"
)

// Перенос наших работ из графика VIP-объекта в календарь CRM.
// Владелец попросил 11.12.2026: все работы QazGost по заводу — в CRM по датам.
// Проекты, отмеченные в vip_crm_sync, после каждого сохранения графика обновляют свои
// карточки в CRM (id карточки: vip-<проект>-<работа>), удалённые из графика работы убираются.

func runVipCRMSyncMigrations() error {
	_, err := DB.Exec(`CREATE TABLE IF NOT EXISTS vip_crm_sync (project_id TEXT PRIMARY KEY, enabled_at BIGINT NOT NULL DEFAULT 0)`)
	return err
}

// EnableVipCRMSync — включить перенос работ проекта в CRM
func EnableVipCRMSync(projectID string) error {
	_, err := DB.Exec(`INSERT INTO vip_crm_sync (project_id, enabled_at) VALUES ($1,$2) ON CONFLICT (project_id) DO NOTHING`, projectID, time.Now().Unix())
	return err
}

// IsVipCRMSync — переносятся ли работы проекта в CRM
func IsVipCRMSync(projectID string) bool {
	var ok bool
	_ = DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM vip_crm_sync WHERE project_id=$1)`, projectID).Scan(&ok)
	return ok
}

// VipCRMPrefix — начало id карточек CRM, перенесённых из графика проекта
func VipCRMPrefix(projectID string) string { return "vip-" + projectID + "-" }

// IsVipCRMEvent — карточка перенесена из графика VIP-объекта (это не лид)
func IsVipCRMEvent(id string) bool { return strings.HasPrefix(id, "vip-") }

// closeChain — карточка уже в цепочке закрытия (учёт, аналитик, закрыта): статус не трогаем
func closeChain(status string) bool {
	s := strings.ToLower(status)
	return strings.Contains(s, "закрыт") || strings.Contains(s, "аналитик") || strings.Contains(s, "отчёт") || strings.Contains(s, "отчет")
}

// SyncVipCRMEvents записывает карточки работ проекта и убирает карточки работ,
// которых в графике больше нет. Возвращает число записанных и удалённых.
func SyncVipCRMEvents(projectID string, evts []*models.CRMEvent) (saved, removed int, err error) {
	keep := make([]string, 0, len(evts))
	for _, e := range evts {
		if old, found, _ := GetCRMEventStatus(string(e.ID)); found && closeChain(old) {
			e.Status = models.FlexString(old)
		}
		if err := SaveCRMEvent(e); err != nil {
			return saved, 0, err
		}
		keep = append(keep, string(e.ID))
		saved++
	}
	res, err := DB.Exec(`DELETE FROM crm_events WHERE id LIKE $1 AND NOT (id = ANY($2))`,
		strings.NewReplacer("%", `\%`, "_", `\_`).Replace(VipCRMPrefix(projectID))+"%", pq.Array(keep))
	if err != nil {
		return saved, 0, err
	}
	n, _ := res.RowsAffected()
	return saved, int(n), nil
}

// FindVipProjectByName — последний сохранённый проект, в названии которого есть строка
func FindVipProjectByName(part string) (*VipProject, error) {
	p := &VipProject{}
	err := DB.QueryRow(`SELECT id, name, data FROM vip_projects WHERE name ILIKE '%' || $1 || '%' ORDER BY updated_at DESC LIMIT 1`, part).
		Scan(&p.ID, &p.Name, &p.Data)
	if err != nil {
		return nil, err
	}
	return p, nil
}

// FixApplied / MarkFixApplied — разовые правки, которые выполняются вне пакета database
func FixApplied(name string) bool {
	if _, err := DB.Exec(`CREATE TABLE IF NOT EXISTS applied_fixes (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL DEFAULT 0)`); err != nil {
		return true // не можем проверить — не трогаем
	}
	var done bool
	if err := DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM applied_fixes WHERE name=$1)`, name).Scan(&done); err != nil {
		return true
	}
	return done
}

func MarkFixApplied(name string) {
	_, _ = DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING`, name, time.Now().Unix())
}
