package database

import (
	"database/sql"
	"encoding/json"
	"log"
	"time"

	"qazgost-ai/backend/pkg/models"
)

// Роль «Аналитик»: видит всю аналитику компании, проверяет учёт по сданным заявкам и закрывает их.
// Аккаунт владелец попросил завести 11.12.2026 с известным ему паролем.

const analystEmail = "analytic@qazgost.kz"

// analystPasswordHash — отпечаток пароля аналитика (соль:хеш, как в базе).
// Сам пароль в коде не хранится: владелец передаёт его сотруднику лично.
const analystPasswordHash = "93a446b20a8ebb90c2dac11e0451a347:4e3079e617788bd02ccaa7fb23ba9e652e50e90bdd6a57384cda062b5cdfe801"

// ensureAnalystAccount — разовая правка: заводит аккаунт аналитика.
// Если человек с этой почтой уже есть, ему один раз ставится роль и пароль, которые задал владелец.
// Повторно не срабатывает: если пароль потом сменят, правка его не трогает.
func ensureAnalystAccount() {
	const fix = "analyst_account_2026_12_11"
	if _, err := DB.Exec(`CREATE TABLE IF NOT EXISTS applied_fixes (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL DEFAULT 0)`); err != nil {
		log.Printf("[PostgreSQL] applied_fixes: %v", err)
		return
	}
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, time.Now().Unix())
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return // уже выполнялась
	}
	undo := func() { DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix) } // повторим при следующем запуске

	var id string
	switch err := DB.QueryRow(`SELECT id FROM users WHERE LOWER(email) = $1`, analystEmail).Scan(&id); err {
	case nil:
		if _, err := DB.Exec(`UPDATE users SET role = 'analyst', password_hash = $1 WHERE id = $2`, analystPasswordHash, id); err != nil {
			log.Printf("[PostgreSQL] analyst account: %v", err)
			undo()
			return
		}
		AddAudit("system", "system", "role", id, analystEmail+": роль «Аналитик» и пароль заданы владельцем (разовая правка)")
	case sql.ErrNoRows:
		id = "usr_analyst_qazgost"
		_, err := DB.Exec(`INSERT INTO users (id, email, name, password_hash, role, phone, city, company, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			id, analystEmail, "Аналитик QazGost", analystPasswordHash, "analyst", "", "", "ИП QAZGOST", time.Now())
		if err != nil {
			log.Printf("[PostgreSQL] analyst account: %v", err)
			undo()
			return
		}
		AddAudit("system", "system", "create", id, analystEmail+": аккаунт аналитика (разовая правка)")
	default:
		log.Printf("[PostgreSQL] analyst account: %v", err)
		undo()
		return
	}
	log.Printf("✅ [PostgreSQL] Аккаунт аналитика готов: %s", analystEmail)
}

// AnalystOrder — заказ для аналитики: деньги и позиции сметы.
type AnalystOrder struct {
	ID            int64                 `json:"id"`
	Title         string                `json:"title"`
	Location      string                `json:"location"`
	Contractor    string                `json:"contractor"`
	Status        string                `json:"status"`
	ClientName    string                `json:"clientName"`
	TotalSum      float64               `json:"totalSum"`
	EstimateItems []models.EstimateItem `json:"-"`
	CreatedAt     time.Time             `json:"createdAt"`
}

// ListOrdersForAnalyst — все заказы с позициями сметы и отметкой проверки
func ListOrdersForAnalyst() ([]*AnalystOrder, error) {
	rows, err := DB.Query(`SELECT id, title, COALESCE(location,''), COALESCE(contractor,''), COALESCE(status,''), COALESCE(client_name,''),
		COALESCE(total_sum,0), COALESCE(estimate_items,'[]'), created_at
		FROM orders ORDER BY created_at DESC LIMIT 5000`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*AnalystOrder{}
	for rows.Next() {
		o := &AnalystOrder{}
		var items string
		if err := rows.Scan(&o.ID, &o.Title, &o.Location, &o.Contractor, &o.Status, &o.ClientName, &o.TotalSum, &items, &o.CreatedAt); err != nil {
			continue
		}
		_ = json.Unmarshal([]byte(items), &o.EstimateItems)
		out = append(out, o)
	}
	return out, nil
}

// ListAllTransactions — денежные операции всех пользователей (для аналитики)
func ListAllTransactions() ([]*models.Transaction, error) {
	rows, err := DB.Query(`SELECT id, user_id, amount, type, COALESCE(method,''), COALESCE(status,''), created_at
		FROM transactions ORDER BY created_at DESC LIMIT 20000`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*models.Transaction{}
	for rows.Next() {
		t := &models.Transaction{}
		if err := rows.Scan(&t.ID, &t.UserID, &t.Amount, &t.Type, &t.Method, &t.Status, &t.CreatedAt); err == nil {
			out = append(out, t)
		}
	}
	return out, nil
}

// CountVisitsSince — посещения сайта и уникальные посетители начиная с даты (пустая — за всё время)
func CountVisitsSince(from string) (visits, visitors int) {
	q := `SELECT COUNT(*), COUNT(DISTINCT visitor_id) FROM site_visits`
	args := []interface{}{}
	if from != "" {
		q += ` WHERE visited_at >= $1::date`
		args = append(args, from)
	}
	_ = DB.QueryRow(q, args...).Scan(&visits, &visitors)
	return
}

// UserNames — имя (или почта) каждого пользователя по id: подписать, кто вёл лид
func UserNames() map[string]string {
	out := map[string]string{}
	rows, err := DB.Query(`SELECT id, COALESCE(NULLIF(name,''), email) FROM users`)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var id, name string
		if rows.Scan(&id, &name) == nil {
			out[id] = name
		}
	}
	return out
}

// ListVipProjectsFull — VIP-объекты вместе с данными (графики работ, бригады, бюджет)
func ListVipProjectsFull() ([]*VipProject, error) {
	rows, err := DB.Query(`SELECT id, name, data FROM vip_projects ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*VipProject{}
	for rows.Next() {
		p := &VipProject{}
		if rows.Scan(&p.ID, &p.Name, &p.Data) == nil {
			out = append(out, p)
		}
	}
	return out, nil
}

// GetCRMEventStatus — текущий статус заявки (found=false — такой заявки нет)
func GetCRMEventStatus(id string) (status string, found bool, err error) {
	err = DB.QueryRow(`SELECT COALESCE(status,'') FROM crm_events WHERE id=$1`, id).Scan(&status)
	if err == sql.ErrNoRows {
		return "", false, nil
	}
	return status, err == nil, err
}
