package database

import (
	"database/sql"
	"errors"
	"log"
	"time"
)

// ensureTestAccount — разовая правка: аккаунт тестировщика для проверки сайта и приложений.
// Пароля в коде нет: его задаёт сам тестировщик при первом входе (как у работников, которых заводит
// администратор). Логин с кодом, чтобы первым не вошёл посторонний.
func ensureTestAccount() {
	const fix = "test_account_2026_12_27"
	const id, email = "usr_tester_q7m4", "tester.q7m4@qazgost.kz"
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, time.Now().Unix())
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return // уже выполнялась
	}
	var have string
	if err := DB.QueryRow(`SELECT id FROM users WHERE LOWER(email)=$1`, email).Scan(&have); !errors.Is(err, sql.ErrNoRows) {
		return
	}
	if _, err := DB.Exec(`INSERT INTO users (id,email,name,password_hash,role,company,created_at,invited_at) VALUES ($1,$2,'Тестировщик','','tester','QazGost QA',$3,$4)`,
		id, email, time.Now(), time.Now().Unix()); err != nil {
		log.Printf("[PostgreSQL] test account: %v", err)
		_, _ = DB.Exec(`DELETE FROM applied_fixes WHERE name=$1`, fix)
		return
	}
	AddAudit("system", "system", "create", id, email+": создан аккаунт тестировщика (без админки), пароль задаёт сам при первом входе")
	log.Printf("✅ [PostgreSQL] Создан аккаунт тестировщика: %s", email)
}
