package database

import (
	"database/sql"
	"errors"
	"log"
	"time"
)

// ensureTesterStesha — разовая правка: аккаунт тестировщика Стеши (всё, кроме админки).
// Пароля в коде нет: он закрепляется при первом входе, как у работников, которых заводит администратор.
// Общий аккаунт tester.q7m4, заведённый перед этим, убирается, если в него ещё не входили.
func ensureTesterStesha() {
	const fix = "stesha_tester_2026_12_27"
	const id, email = "usr_tester_stesha", "stesha-aqa@qazgost.kz"
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, time.Now().Unix())
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return // уже выполнялась
	}
	fail := func(err error) {
		log.Printf("[PostgreSQL] tester Stesha: %v", err)
		_, _ = DB.Exec(`DELETE FROM applied_fixes WHERE name=$1`, fix) // повторить при следующем запуске
	}
	var have string
	err = DB.QueryRow(`SELECT id FROM users WHERE LOWER(email)=$1`, email).Scan(&have)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		if _, err = DB.Exec(`INSERT INTO users (id,email,name,password_hash,role,company,created_at,invited_at) VALUES ($1,$2,'Стеша','','tester','QazGost QA',$3,$4)`,
			id, email, time.Now(), time.Now().Unix()); err != nil {
			fail(err)
			return
		}
		AddAudit("system", "system", "create", id, email+": создан аккаунт тестировщика (без админки)")
	case err != nil:
		fail(err)
		return
	default: // уже зарегистрировалась сама — меняем только роль, пароль остаётся её
		if err = SetUserRole(have, "tester", time.Now().Unix()); err != nil {
			fail(err)
			return
		}
		AddAudit("system", "system", "role", have, email+": назначена роль tester")
	}
	if _, err = DB.Exec(`DELETE FROM users WHERE id='usr_tester_q7m4' AND COALESCE(password_hash,'')=''`); err != nil {
		log.Printf("[PostgreSQL] remove spare tester: %v", err)
	}
	log.Printf("✅ [PostgreSQL] Аккаунт тестировщика готов: %s", email)
}
