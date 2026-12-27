package database

import (
	"log"
	"time"
)

// Инженером, исполнителем или компанией может зарегистрироваться кто угодно, поэтому сама по себе
// роль не открывает чужие заявки. Доступ даёт администратор: подтверждает человека или назначает роль.

// HasWorkAccess — этому работнику можно видеть заявки всех клиентов
func HasWorkAccess(id string) bool {
	var ok bool
	_ = DB.QueryRow(`SELECT verified_at IS NOT NULL OR works_access FROM users WHERE id=$1`, id).Scan(&ok)
	return ok
}

// GrantWorkAccess открывает доступ без отметки «подтверждён» (именные аккаунты команды)
func GrantWorkAccess(id string) error {
	_, err := DB.Exec(`UPDATE users SET works_access=TRUE WHERE id=$1`, id)
	return err
}

// keepExistingWorkersAccess — разовая правка: кто работал до появления подтверждения, работает как раньше
func keepExistingWorkersAccess() {
	const fix = "keep_workers_access_2026_12_27"
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, time.Now().Unix())
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return
	}
	upd, err := DB.Exec(`UPDATE users SET works_access=TRUE WHERE role IN ('engineer','executor','company')`)
	if err != nil {
		log.Printf("[PostgreSQL] works_access: %v", err)
		_, _ = DB.Exec(`DELETE FROM applied_fixes WHERE name=$1`, fix) // повторить при следующем запуске
		return
	}
	n, _ := upd.RowsAffected()
	log.Printf("✅ [PostgreSQL] Доступ к заявкам сохранён у действующих работников: %d", n)
}

// GetCRMEventBudget — бюджет сделки так, как он записан
func GetCRMEventBudget(id string) (budget string, err error) {
	err = DB.QueryRow(`SELECT COALESCE(budget,'') FROM crm_events WHERE id=$1`, id).Scan(&budget)
	return budget, err
}
