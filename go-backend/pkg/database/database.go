package database

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"

	"qazgost-ai/backend/pkg/middleware"
	"qazgost-ai/backend/pkg/models"
)

var DB *sql.DB

// InitDB opens PostgreSQL (via DATABASE_URL) and runs migrations
func InitDB(dbURL string) error {
	var err error

	// Determine if we're using Postgres or SQLite
	if dbURL == "" {
		dbURL = os.Getenv("DATABASE_URL")
	}
	if dbURL == "" {
		return fmt.Errorf("DATABASE_URL is not set")
	}

	// Railway internal connections don't support SSL
	if strings.Contains(dbURL, ".railway.internal") && !strings.Contains(dbURL, "sslmode=") {
		if strings.Contains(dbURL, "?") {
			dbURL += "&sslmode=disable"
		} else {
			dbURL += "?sslmode=disable"
		}
	}

	DB, err = sql.Open("postgres", dbURL)
	if err != nil {
		return fmt.Errorf("failed to open database: %w", err)
	}
	DB.SetMaxOpenConns(10)
	DB.SetMaxIdleConns(5)

	// Test connection
	if err := DB.Ping(); err != nil {
		return fmt.Errorf("failed to ping database: %w", err)
	}

	if err := runMigrations(); err != nil {
		return fmt.Errorf("migrations failed: %w", err)
	}

	if err := runCRMMigrations(); err != nil {
		return fmt.Errorf("CRM migrations failed: %w", err)
	}
	ensureCRMExtraColumn()
	ensureTeamColumns()

	if err := runMarketplaceMigrations(); err != nil {
		return fmt.Errorf("marketplace migrations failed: %w", err)
	}

	if err := runPlanModelMigrations(); err != nil {
		return fmt.Errorf("plan model migrations failed: %w", err)
	}
	if err := runVipMigrations(); err != nil {
		return fmt.Errorf("vip migrations failed: %w", err)
	}
	if err := runStudioMigrations(); err != nil {
		return fmt.Errorf("studio migrations failed: %w", err)
	}
	if err := runUploadedFilesMigrations(); err != nil {
		return fmt.Errorf("uploaded files migrations failed: %w", err)
	}
	if err := runUserDataMigrations(); err != nil {
		return fmt.Errorf("user data migrations failed: %w", err)
	}
	if err := runVipCRMSyncMigrations(); err != nil {
		return fmt.Errorf("vip crm sync migrations failed: %w", err)
	}
	if err := runDefectSampleMigrations(); err != nil {
		return fmt.Errorf("defect sample migrations failed: %w", err)
	}

	if err := seedData(); err != nil {
		return fmt.Errorf("seed data failed: %w", err)
	}

	if err := seedCRMData(); err != nil {
		return fmt.Errorf("CRM seed failed: %w", err)
	}

	restoreTeamManagerRole()
	ensureTeamEngineerSaken()
	ensureSakenPassword()
	ensureQaragandyPartners()
	ensureAnalystAccount()
	ensureObserverSaken()
	ensureTesterViktoria()
	ensureEngineerSvyatoslav()
	keepExistingWorkersAccess()
	ensureTesterStesha()

	// Seed inserts orders 101/102 with explicit ids; keep SERIAL ahead of MAX(id),
	// otherwise the 101st order fails with a duplicate key.
	if _, err := DB.Exec(`SELECT setval(pg_get_serial_sequence('orders','id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM orders), 1))`); err != nil {
		log.Printf("[PostgreSQL] orders sequence repair failed: %v", err)
	}

	log.Printf("✅ [PostgreSQL] Database ready")
	return nil
}

func runMigrations() error {
	migrations := []string{
		`CREATE TABLE IF NOT EXISTS users (
			id TEXT PRIMARY KEY,
			email TEXT UNIQUE NOT NULL,
			name TEXT NOT NULL DEFAULT '',
			password_hash TEXT NOT NULL DEFAULT '',
			role TEXT NOT NULL DEFAULT 'customer',
			phone TEXT DEFAULT '',
			city TEXT DEFAULT '',
			company TEXT DEFAULT '',
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS orders (
			id SERIAL PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			location TEXT DEFAULT '',
			time_range TEXT DEFAULT '',
			type TEXT DEFAULT 'object',
			contractor TEXT DEFAULT '',
			status TEXT DEFAULT 'Запланировано',
			deadline TEXT DEFAULT '',
			job_type TEXT DEFAULT '',
			client_name TEXT DEFAULT '',
			client_phone TEXT DEFAULT '',
			estimate_items TEXT DEFAULT '[]',
			total_sum REAL DEFAULT 0,
			stages TEXT DEFAULT '[]',
			created_by TEXT DEFAULT '',
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS transactions (
			id TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			amount NUMERIC(16,2) NOT NULL,
			type TEXT NOT NULL,
			method TEXT DEFAULT '',
			status TEXT DEFAULT '',
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS balances (
			user_id TEXT PRIMARY KEY,
			balance NUMERIC(16,2) DEFAULT 0,
			escrow_locked NUMERIC(16,2) DEFAULT 0
		)`,
		`CREATE TABLE IF NOT EXISTS app_flags (
			name TEXT PRIMARY KEY,
			applied_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS chat_messages (
			id TEXT PRIMARY KEY,
			order_id TEXT DEFAULT '',
			sender_id TEXT DEFAULT '',
			sender_name TEXT DEFAULT '',
			sender_role TEXT DEFAULT '',
			text TEXT NOT NULL,
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS engineers (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			specialization TEXT DEFAULT '',
			city TEXT DEFAULT '',
			experience TEXT DEFAULT '',
			rating REAL DEFAULT 0,
			certificate TEXT DEFAULT '',
			status TEXT DEFAULT 'Доступен',
			projects_done INTEGER DEFAULT 0
		)`,
		`CREATE TABLE IF NOT EXISTS equipment (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			category TEXT DEFAULT '',
			price_per_day REAL DEFAULT 0,
			city TEXT DEFAULT '',
			status TEXT DEFAULT 'Доступен',
			image TEXT DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS disputes (
			id TEXT PRIMARY KEY,
			order_id TEXT DEFAULT '',
			claimant TEXT DEFAULT '',
			reason TEXT DEFAULT '',
			status TEXT DEFAULT 'Открыт',
			created_at TIMESTAMP DEFAULT NOW()
		)`,
	}

	// Idempotent column additions for existing databases (Railway prod)
	migrations = append(migrations,
		`ALTER TABLE orders ADD COLUMN IF NOT EXISTS engineer_id TEXT DEFAULT ''`,
		`ALTER TABLE orders ADD COLUMN IF NOT EXISTS description TEXT DEFAULT ''`,
		`ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_ref TEXT DEFAULT ''`,
		`CREATE UNIQUE INDEX IF NOT EXISTS orders_client_ref_uq ON orders (created_by, client_ref) WHERE client_ref <> ''`,
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS works_access BOOLEAN NOT NULL DEFAULT FALSE`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS price_per_hour REAL DEFAULT 0`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS owner_id TEXT DEFAULT ''`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS owner_name TEXT DEFAULT ''`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS owner_phone TEXT DEFAULT ''`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS plate_number TEXT DEFAULT ''`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS capacity TEXT DEFAULT ''`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS rating REAL DEFAULT 0`,
		`ALTER TABLE equipment ADD COLUMN IF NOT EXISTS reviews_count INTEGER DEFAULT 0`,
		// согласия при регистрации: версия документов и время согласия
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_version TEXT DEFAULT ''`,
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP NULL`,
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_accepted_at TIMESTAMP NULL`,
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN DEFAULT FALSE`,
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMP NULL`,
		// время последней смены пароля (unix): токены, выданные раньше, не принимаются
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_unix BIGINT NOT NULL DEFAULT 0`,
		// админка: подтверждение специалиста, принудительный выход после смены роли, журнал
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP NULL`,
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_revoked_unix BIGINT NOT NULL DEFAULT 0`,
		// наблюдатель: просмотр «Застройщика» и панели администратора без права менять
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS observer BOOLEAN NOT NULL DEFAULT FALSE`,
		// одноразовые коды передачи входа между доменами сайта (qazgost.kz ↔ qazgost.com); хранится только хеш кода
		`CREATE TABLE IF NOT EXISTS sso_codes (
			code_hash TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			target TEXT NOT NULL,
			expires_unix BIGINT NOT NULL,
			session_exp BIGINT NOT NULL DEFAULT 0
		)`,
		`CREATE TABLE IF NOT EXISTS admin_audit (
			id BIGSERIAL PRIMARY KEY,
			at TIMESTAMP NOT NULL DEFAULT NOW(),
			actor_id TEXT NOT NULL DEFAULT '',
			actor_email TEXT NOT NULL DEFAULT '',
			action TEXT NOT NULL,
			target TEXT NOT NULL DEFAULT '',
			details TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS site_visits (
			id BIGSERIAL PRIMARY KEY,
			visited_at TIMESTAMP NOT NULL DEFAULT NOW(),
			visitor_id TEXT NOT NULL DEFAULT '',
			session_id TEXT NOT NULL DEFAULT '',
			user_id TEXT NOT NULL DEFAULT '',
			country TEXT NOT NULL DEFAULT '',
			country_code TEXT NOT NULL DEFAULT '',
			city TEXT NOT NULL DEFAULT '',
			city_source TEXT NOT NULL DEFAULT '',
			region TEXT NOT NULL DEFAULT '',
			path TEXT NOT NULL DEFAULT '/',
			referrer TEXT NOT NULL DEFAULT '',
			device_type TEXT NOT NULL DEFAULT '',
			browser TEXT NOT NULL DEFAULT '',
			os TEXT NOT NULL DEFAULT '',
			lang TEXT NOT NULL DEFAULT '',
			timezone TEXT NOT NULL DEFAULT '',
			ip_hash TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE INDEX IF NOT EXISTS idx_site_visits_at ON site_visits (visited_at DESC)`,
		`CREATE INDEX IF NOT EXISTS idx_site_visits_country ON site_visits (country)`,
		`CREATE INDEX IF NOT EXISTS idx_site_visits_city ON site_visits (city)`,
	)

	for _, m := range migrations {
		if _, err := DB.Exec(m); err != nil {
			return fmt.Errorf("migration error: %w\nSQL: %s", err, m)
		}
	}
	if err := widenMoneyColumns(); err != nil {
		return fmt.Errorf("money columns: %w", err)
	}
	if err := resetDemoWallets(); err != nil {
		return fmt.Errorf("wallet reset: %w", err)
	}
	log.Println("✅ [PostgreSQL] Migrations complete (8 tables)")
	return nil
}

// widenMoneyColumns — суммы заказов и цены техники хранились в REAL (4 байта): он держит около 7 цифр,
// и 123 456 789 ₸ превращались в 123 456 790 ₸. Переводим в DOUBLE PRECISION один раз.
func widenMoneyColumns() error {
	for _, c := range [][2]string{{"orders", "total_sum"}, {"equipment", "price_per_day"}, {"equipment", "price_per_hour"}} {
		var kind string
		if err := DB.QueryRow(`SELECT data_type FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`, c[0], c[1]).Scan(&kind); err != nil {
			return err
		}
		if kind != "real" {
			continue
		}
		if _, err := DB.Exec(fmt.Sprintf(`ALTER TABLE %s ALTER COLUMN %s TYPE DOUBLE PRECISION USING ROUND((%s::double precision)::numeric, 2)::double precision`, c[0], c[1], c[1])); err != nil {
			return err
		}
	}
	return nil
}

// resetDemoWallets — один раз переводит кошельки в честный режим (2026-11).
// Онлайн-оплаты ещё не было, поэтому все балансы и операции в базе — демо: стартовые 100 000 ₸,
// «пополнения» без оплаты и тестовые записи. Обнуляем их и переводим суммы из REAL (4-байтное число
// с плавающей точкой — теряло точность на суммах больше ~16,7 млн ₸) в NUMERIC(16,2).
func resetDemoWallets() error {
	const flag = "wallet_demo_reset_2026_11"
	var done bool
	if err := DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM app_flags WHERE name=$1)`, flag).Scan(&done); err != nil {
		return err
	}
	if done {
		return nil
	}
	tx, err := DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, q := range []string{
		`ALTER TABLE balances ALTER COLUMN balance TYPE NUMERIC(16,2) USING ROUND(balance::numeric, 2)`,
		`ALTER TABLE balances ALTER COLUMN escrow_locked TYPE NUMERIC(16,2) USING ROUND(escrow_locked::numeric, 2)`,
		`ALTER TABLE transactions ALTER COLUMN amount TYPE NUMERIC(16,2) USING ROUND(amount::numeric, 2)`,
		`UPDATE balances SET balance = 0, escrow_locked = 0`,
		`DELETE FROM transactions`,
	} {
		if _, err := tx.Exec(q); err != nil {
			return fmt.Errorf("%w\nSQL: %s", err, q)
		}
	}
	if _, err := tx.Exec(`INSERT INTO app_flags (name) VALUES ($1)`, flag); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	log.Println("✅ [PostgreSQL] Демо-балансы обнулены: кошелёк в честном режиме до подключения онлайн-оплаты")
	return nil
}

func seedData() error {
	// Seed users only if empty
	var count int
	DB.QueryRow("SELECT COUNT(*) FROM users").Scan(&count)
	if count > 0 {
		return nil // Already seeded
	}

	log.Println("[PostgreSQL] Seeding initial data...")

	// Users
	seedUsers := []models.User{
		{ID: "u_admin_1", Email: "admin@qazgost.kz", Name: "Администратор QAZGOST AI", PasswordHash: middleware.HashPassword("admin123"), Role: "admin", City: "Караганда", Company: "ТОО «QazGost»"},
		{ID: "u_eng_1", Email: "engineer@qazgost.kz", Name: "Инженер-эксперт", PasswordHash: middleware.HashPassword("engineer123"), Role: "engineer", City: "Астана", Company: "ТОО «Инжен-Строй»"},
		{ID: "u_customer_1", Email: "customer@test.kz", Name: "Заказчик ТОО Алатау", PasswordHash: middleware.HashPassword("customer123"), Role: "customer", City: "Алматы", Company: "ТОО «Алатау»"},
		{ID: "u_exec_1", Email: "executor@test.kz", Name: "Подрядчик ИП Мастер", PasswordHash: middleware.HashPassword("executor123"), Role: "executor", City: "Караганда", Company: "ИП «Мастер Сервис»"},
		{ID: "u_manager_1", Email: "manager@qazgost.kz", Name: "Менеджер CRM", PasswordHash: middleware.HashPassword("manager123"), Role: "manager", City: "Караганда", Company: "ТОО «QazGost»"},
	}
	for _, u := range seedUsers {
		_, err := DB.Exec(`INSERT INTO users (id, email, name, password_hash, role, phone, city, company, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			u.ID, u.Email, u.Name, u.PasswordHash, u.Role, u.Phone, u.City, u.Company, time.Now())
		if err != nil {
			return err
		}
	}

	// Orders
	items1, _ := json.Marshal([]models.EstimateItem{
		{ID: 1, Name: "Бурение изыскательских скважин (до 15 м)", Unit: "пог.м", Qty: 30, Price: 8500, Sum: 255000},
		{ID: 2, Name: "Отбор монолитов и проб воды", Unit: "проба", Qty: 8, Price: 4500, Sum: 36000},
		{ID: 3, Name: "Лабораторные испытания грунтов по СП РК", Unit: "компл.", Qty: 1, Price: 84000, Sum: 84000},
	})
	stages1, _ := json.Marshal([]models.Stage{
		{ID: "s1", Title: "1. Полевое бурение и отбор проб", Deadline: "12 Авг", Status: "Завершено"},
		{ID: "s2", Title: "2. Лабораторный анализ грунтов", Deadline: "18 Авг", Status: "В работе"},
	})
	DB.Exec(`INSERT INTO orders (id,title,location,time_range,type,contractor,status,deadline,job_type,client_name,client_phone,estimate_items,total_sum,stages,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
		101, "Инженерно-геологические изыскания - ТОО «QazGost»", "Караганда, ул. Ленина 42", "09:00 - 18:00", "object", "ТОО «QazGost»", "В работе", "До 18:00 (15 Август)", "Инженерно-геологические изыскания", "Иван Петров", "+7 701 555 1234", string(items1), 375000, string(stages1), "admin", time.Now())

	items2, _ := json.Marshal([]models.EstimateItem{
		{ID: 1, Name: "Разработка котлована под септик", Unit: "м³", Qty: 12, Price: 4000, Sum: 48000},
		{ID: 2, Name: "Септик 3-камерный (3.5 м³)", Unit: "шт", Qty: 1, Price: 280000, Sum: 280000},
		{ID: 3, Name: "Песчано-гравийная подушка", Unit: "м³", Qty: 6, Price: 8500, Sum: 51000},
		{ID: 4, Name: "Монтаж и подключение септика", Unit: "усл.", Qty: 1, Price: 34000, Sum: 34000},
	})
	stages2, _ := json.Marshal([]models.Stage{
		{ID: "s1", Title: "1. Земляные работы и котлован", Deadline: "20 Авг", Status: "Запланировано"},
		{ID: "s2", Title: "2. Установка емкости и подключение", Deadline: "22 Авг", Status: "Запланировано"},
	})
	DB.Exec(`INSERT INTO orders (id,title,location,time_range,type,contractor,status,deadline,job_type,client_name,client_phone,estimate_items,total_sum,stages,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
		102, "Септик 3-камерный - Аскар Сериков", "Астана, пос. Косшы, ул. Мира 15", "10:00 - 17:00", "object", "ИП «Мастер Сервис»", "Запланировано", "До 18:00 (20 Август)", "Септик", "Аскар Сериков", "+7 777 333 9988", string(items2), 413000, string(stages2), "admin", time.Now())

	// Chat
	DB.Exec(`INSERT INTO chat_messages (id,order_id,sender_id,sender_name,sender_role,text,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		"msg_01", "101", "u_customer_1", "Заказчик (ТОО Алатау)", "customer", "Здравствуйте! Заливка фундамента запланирована на четверг?", time.Now().Add(-2*time.Hour))
	DB.Exec(`INSERT INTO chat_messages (id,order_id,sender_id,sender_name,sender_role,text,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		"msg_02", "101", "u_eng_1", "Инженер технадзора Куаныш", "engineer", "Добрый день! Армирование принято без замечаний. Бетононасос заказан на 09:30.", time.Now().Add(-1*time.Hour))

	log.Println("✅ [PostgreSQL] Seeded 5 users, 2 orders, 2 messages")
	return nil
}

// ── CRUD helpers ──

// GetUserByEmail finds a user by email
func GetUserByEmail(email string) (*models.User, error) {
	u := &models.User{}
	err := DB.QueryRow(`SELECT id,email,name,password_hash,role,phone,city,company,created_at FROM users WHERE email=$1`, email).
		Scan(&u.ID, &u.Email, &u.Name, &u.PasswordHash, &u.Role, &u.Phone, &u.City, &u.Company, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	return u, nil
}

// GetUserByID finds user by ID
func GetUserByID(id string) (*models.User, error) {
	u := &models.User{}
	err := DB.QueryRow(`SELECT id,email,name,password_hash,role,phone,city,company,created_at FROM users WHERE id=$1`, id).
		Scan(&u.ID, &u.Email, &u.Name, &u.PasswordHash, &u.Role, &u.Phone, &u.City, &u.Company, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	return u, nil
}

// UpdateUserPassword сохраняет новый хеш пароля и момент смены
func UpdateUserPassword(id, passwordHash string, changedUnix int64) error {
	res, err := DB.Exec(`UPDATE users SET password_hash=$1, password_changed_unix=$2 WHERE id=$3`, passwordHash, changedUnix, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// UpgradePasswordHash переписывает тот же пароль в более стойком виде. Сессии при этом не закрываются,
// а если пароль успели сменить, новая запись не затирается.
func UpgradePasswordHash(id, oldHash, newHash string) {
	if newHash == "" {
		return
	}
	if _, err := DB.Exec(`UPDATE users SET password_hash=$1 WHERE id=$2 AND password_hash=$3`, newHash, id, oldHash); err != nil {
		log.Printf("[auth] обновление записи пароля: %v", err)
	}
}

// PasswordChangeTimes возвращает id пользователей, менявших пароль, и время смены (unix)
func PasswordChangeTimes() (map[string]int64, error) {
	// после смены пароля или смены роли администратором старые токены не принимаются
	rows, err := DB.Query(`SELECT id, GREATEST(password_changed_unix, sessions_revoked_unix) FROM users
		WHERE password_changed_unix > 0 OR sessions_revoked_unix > 0`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var id string
		var at int64
		if err := rows.Scan(&id, &at); err != nil {
			return nil, err
		}
		out[id] = at
	}
	return out, rows.Err()
}

// CreateUser inserts a new user
func CreateUser(u *models.User) error {
	_, err := DB.Exec(`INSERT INTO users (id,email,name,password_hash,role,phone,city,company,created_at,consent_version,terms_accepted_at,privacy_accepted_at,marketing_opt_in,marketing_opt_in_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
		u.ID, u.Email, u.Name, u.PasswordHash, u.Role, u.Phone, u.City, u.Company, u.CreatedAt,
		u.ConsentVersion, u.TermsAcceptedAt, u.PrivacyAcceptedAt, u.MarketingOptIn, u.MarketingOptInAt)
	return err
}

const orderColumns = `id,title,location,time_range,type,contractor,status,deadline,job_type,client_name,client_phone,estimate_items,total_sum,stages,COALESCE(engineer_id,''),created_by,created_at,COALESCE(description,''),COALESCE(client_ref,'')`

type rowScanner interface {
	Scan(dest ...interface{}) error
}

func scanOrder(sc rowScanner) (*models.Order, error) {
	o := &models.Order{}
	var itemsJSON, stagesJSON string
	if err := sc.Scan(&o.ID, &o.Title, &o.Location, &o.Time, &o.Type, &o.Contractor, &o.Status, &o.Deadline, &o.JobType, &o.ClientName, &o.ClientPhone, &itemsJSON, &o.TotalSum, &stagesJSON, &o.EngineerID, &o.CreatedBy, &o.CreatedAt, &o.Description, &o.ClientRef); err != nil {
		return nil, err
	}
	_ = json.Unmarshal([]byte(itemsJSON), &o.EstimateItems)
	_ = json.Unmarshal([]byte(stagesJSON), &o.Stages)
	if o.EstimateItems == nil {
		o.EstimateItems = []models.EstimateItem{}
	}
	if o.Stages == nil {
		o.Stages = []models.Stage{}
	}
	return o, nil
}

// GetAllOrders returns all orders (never nil — an empty DB returns [])
func GetAllOrders() ([]*models.Order, error) {
	rows, err := DB.Query(`SELECT ` + orderColumns + ` FROM orders ORDER BY created_at DESC`)
	if err != nil {
		return []*models.Order{}, err
	}
	defer rows.Close()
	orders := []*models.Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			continue
		}
		orders = append(orders, o)
	}
	return orders, nil
}

// GetOrderByID returns one order or sql.ErrNoRows
func GetOrderByID(id int64) (*models.Order, error) {
	return scanOrder(DB.QueryRow(`SELECT `+orderColumns+` FROM orders WHERE id=$1`, id))
}

// CreateOrder inserts a new order and sets o.ID to the id assigned by the database
func CreateOrder(o *models.Order) error {
	itemsJSON, _ := json.Marshal(o.EstimateItems)
	stagesJSON, _ := json.Marshal(o.Stages)
	return DB.QueryRow(`INSERT INTO orders (title,location,time_range,type,contractor,status,deadline,job_type,client_name,client_phone,estimate_items,total_sum,stages,created_by,created_at,description,client_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
		o.Title, o.Location, o.Time, o.Type, o.Contractor, o.Status, o.Deadline, o.JobType, o.ClientName, o.ClientPhone, string(itemsJSON), o.TotalSum, string(stagesJSON), o.CreatedBy, o.CreatedAt, o.Description, o.ClientRef).Scan(&o.ID)
}

// GetOrderByClientRef находит заказ, который этот же человек уже отправил с тем же ключом
func GetOrderByClientRef(uid, ref string) (*models.Order, error) {
	return scanOrder(DB.QueryRow(`SELECT `+orderColumns+` FROM orders WHERE created_by=$1 AND client_ref=$2`, uid, ref))
}

// OrderPatchColumns maps JSON field names accepted by PATCH/PUT to DB columns
var OrderPatchColumns = map[string]string{
	"title": "title", "location": "location", "time": "time_range", "type": "type",
	"contractor": "contractor", "status": "status", "deadline": "deadline", "jobType": "job_type",
	"clientName": "client_name", "clientPhone": "client_phone", "estimateItems": "estimate_items",
	"totalSum": "total_sum", "stages": "stages", "description": "description",
}

// PatchOrder updates only the provided columns. Returns sql.ErrNoRows if the order does not exist.
func PatchOrder(id int64, fields map[string]interface{}) error {
	if len(fields) == 0 {
		if _, err := GetOrderByID(id); err != nil {
			return err
		}
		return nil
	}
	sets := make([]string, 0, len(fields))
	args := make([]interface{}, 0, len(fields)+1)
	for col, val := range fields {
		args = append(args, val)
		sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
	}
	args = append(args, id)
	res, err := DB.Exec(fmt.Sprintf(`UPDATE orders SET %s WHERE id=$%d`, strings.Join(sets, ","), len(args)), args...)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// AssignEngineer links an engineer to an order
func AssignEngineer(orderID int64, engineerID string) error {
	var exists bool
	if err := DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM engineers WHERE id=$1)`, engineerID).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("engineer not found")
	}
	res, err := DB.Exec(`UPDATE orders SET engineer_id=$1 WHERE id=$2`, engineerID, orderID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// DeleteOrder removes an order
func DeleteOrder(id int64) error {
	res, err := DB.Exec(`DELETE FROM orders WHERE id=$1`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return fmt.Errorf("order not found")
	}
	return nil
}

// GetBalance returns user balance
func GetBalance(userID string) (balance, escrow float64) {
	err := DB.QueryRow(`SELECT balance, escrow_locked FROM balances WHERE user_id=$1`, userID).Scan(&balance, &escrow)
	if err != nil {
		// Новый кошелёк — с нуля: денег «из воздуха» больше нет
		DB.Exec(`INSERT INTO balances (user_id, balance, escrow_locked) VALUES ($1,0,0) ON CONFLICT (user_id) DO NOTHING`, userID)
		return 0, 0
	}
	return
}

// UpdateBalance atomically updates balance
func UpdateBalance(userID string, delta float64) error {
	_, err := DB.Exec(`INSERT INTO balances (user_id, balance, escrow_locked) VALUES ($1, $2::double precision, 0)
		ON CONFLICT(user_id) DO UPDATE SET balance = balances.balance + $2::double precision`, userID, delta)
	return err
}

// UpdateEscrow atomically updates escrow
func UpdateEscrow(userID string, delta float64) error {
	_, err := DB.Exec(`INSERT INTO balances (user_id, balance, escrow_locked) VALUES ($1, 0, GREATEST($2::double precision, 0))
		ON CONFLICT(user_id) DO UPDATE SET escrow_locked = GREATEST(balances.escrow_locked + $2::double precision, 0)`,
		userID, delta)
	return err
}

// LockEscrowAtomic reserves amount only if available (balance - escrow) covers it.
// Single UPDATE — concurrent requests cannot double-spend.
func LockEscrowAtomic(userID string, amount float64) (bool, error) {
	GetBalance(userID) // ensure row exists
	res, err := DB.Exec(`UPDATE balances SET escrow_locked = escrow_locked + $2::double precision
		WHERE user_id=$1 AND balance - escrow_locked >= $2::double precision`, userID, amount)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n == 1, nil
}

// ReleaseEscrowAtomic moves amount from the payer's escrow to the payee's balance in one transaction.
// Fails (false) if the payer's escrow is smaller than amount.
func ReleaseEscrowAtomic(fromUserID, toUserID string, amount float64) (bool, error) {
	tx, err := DB.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`UPDATE balances SET balance = balance - $2::double precision, escrow_locked = escrow_locked - $2::double precision
		WHERE user_id=$1 AND escrow_locked >= $2::double precision`, fromUserID, amount)
	if err != nil {
		return false, err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return false, nil
	}
	if _, err := tx.Exec(`INSERT INTO balances (user_id, balance, escrow_locked) VALUES ($1, $2::double precision, 0)
		ON CONFLICT(user_id) DO UPDATE SET balance = balances.balance + $2::double precision`, toUserID, amount); err != nil {
		return false, err
	}
	return true, tx.Commit()
}

// UserExists reports whether a user id is registered
func UserExists(id string) bool {
	var ok bool
	_ = DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)`, id).Scan(&ok)
	return ok
}

// CountTables returns the number of tables in the public schema
func CountTables() int {
	n := 0
	_ = DB.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'`).Scan(&n)
	return n
}

// AddTransaction records a financial transaction
func AddTransaction(tx *models.Transaction) error {
	_, err := DB.Exec(`INSERT INTO transactions (id,user_id,amount,type,method,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		tx.ID, tx.UserID, tx.Amount, tx.Type, tx.Method, tx.Status, tx.CreatedAt)
	return err
}

// GetTransactions returns transactions; userID != "" limits them to one user
func GetTransactions(userID string) ([]*models.Transaction, error) {
	var rows *sql.Rows
	var err error
	if userID != "" {
		rows, err = DB.Query(`SELECT id,user_id,amount,type,method,status,created_at FROM transactions WHERE user_id=$1 ORDER BY created_at DESC`, userID)
	} else {
		rows, err = DB.Query(`SELECT id,user_id,amount,type,method,status,created_at FROM transactions ORDER BY created_at DESC`)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	txs := []*models.Transaction{}
	for rows.Next() {
		t := &models.Transaction{}
		rows.Scan(&t.ID, &t.UserID, &t.Amount, &t.Type, &t.Method, &t.Status, &t.CreatedAt)
		txs = append(txs, t)
	}
	return txs, nil
}

// AddChatMessage stores a message
func AddChatMessage(m *models.ChatMessage) error {
	_, err := DB.Exec(`INSERT INTO chat_messages (id,order_id,sender_id,sender_name,sender_role,text,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		m.ID, m.OrderID, m.SenderID, m.SenderName, m.SenderRole, m.Text, m.CreatedAt)
	return err
}

// GetChatMessages returns messages, optionally filtered by order
func GetChatMessages(orderID string) ([]*models.ChatMessage, error) {
	var rows *sql.Rows
	var err error
	if orderID != "" {
		rows, err = DB.Query(`SELECT id,order_id,sender_id,sender_name,sender_role,text,created_at FROM chat_messages WHERE order_id=$1 ORDER BY created_at`, orderID)
	} else {
		rows, err = DB.Query(`SELECT id,order_id,sender_id,sender_name,sender_role,text,created_at FROM chat_messages ORDER BY created_at`)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	msgs := []*models.ChatMessage{}
	for rows.Next() {
		m := &models.ChatMessage{}
		rows.Scan(&m.ID, &m.OrderID, &m.SenderID, &m.SenderName, &m.SenderRole, &m.Text, &m.CreatedAt)
		msgs = append(msgs, m)
	}
	return msgs, nil
}

// restoreTeamManagerRole — разовая правка: аккаунт менеджера команды (Саша) при регистрации получил
// роль «заказчик», потому что регистрация не выдаёт роль менеджера. Возвращаем ему роль менеджера.
// Выполняется один раз: если администратор потом сам сменит роль, она останется такой, как он выбрал.
func restoreTeamManagerRole() {
	const fix = "sasha_manager_role"
	if _, err := DB.Exec(`CREATE TABLE IF NOT EXISTS applied_fixes (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL DEFAULT 0)`); err != nil {
		log.Printf("[PostgreSQL] applied_fixes: %v", err)
		return
	}
	now := time.Now().Unix()
	// Отметку ставим только если аккаунт уже есть: иначе правка сработает при первом запуске после его появления
	var id, email string
	err := DB.QueryRow(`SELECT id, email FROM users WHERE LOWER(email) = 'sasha.manager@qazgost.kz'`).Scan(&id, &email)
	if err != nil {
		return
	}
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, now)
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return // уже выполнялась
	}
	// в выданных токенах записана старая роль — они перестают действовать, нужно войти заново
	upd, err := DB.Exec(`UPDATE users SET role = 'manager', sessions_revoked_unix = GREATEST(sessions_revoked_unix, $1)
		WHERE id = $2 AND role = 'customer'`, now, id)
	if err != nil {
		log.Printf("[PostgreSQL] restore manager role: %v", err)
		return
	}
	if n, _ := upd.RowsAffected(); n > 0 {
		AddAudit("system", "system", "role", id, email+": customer → manager (разовая правка)")
		log.Printf("✅ [PostgreSQL] Роль менеджера возвращена: %s", email)
	}
}

// ensureTeamEngineerSaken — разовая правка: заводит именной аккаунт инженера команды Сакена
// (менеджер — Саша, ТОО «GostBuild Инжиниринг»), чтобы он входил сразу, без регистрации.
// Выполняется один раз: если Сакен сменит пароль или администратор поменяет роль, правка их не трогает.
// Пароль в коде не хранится — только его отпечаток (соль:хеш), как в базе.
func ensureTeamEngineerSaken() {
	const fix = "saken_engineer_account"
	if _, err := DB.Exec(`CREATE TABLE IF NOT EXISTS applied_fixes (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL DEFAULT 0)`); err != nil {
		log.Printf("[PostgreSQL] applied_fixes: %v", err)
		return
	}
	now := time.Now().Unix()
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, now)
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return // уже выполнялась
	}
	var exists int
	DB.QueryRow(`SELECT COUNT(*) FROM users WHERE LOWER(email) = 'saken@qazgost.kz'`).Scan(&exists)
	if exists > 0 {
		return // уже зарегистрировался сам — ничего не трогаем
	}
	id := "usr_engineer_saken"
	_, err = DB.Exec(`INSERT INTO users (id, email, name, password_hash, role, phone, city, company, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		id, "saken@qazgost.kz", "Инженер Сакен", sakenPasswordHash, "engineer", "", "Караганда", "ТОО «GostBuild Инжиниринг»", time.Now())
	if err != nil {
		log.Printf("[PostgreSQL] team engineer Saken: %v", err)
		DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix) // повторим при следующем запуске
		return
	}
	AddAudit("system", "system", "create", id, "saken@qazgost.kz: аккаунт инженера команды (разовая правка)")
	log.Printf("✅ [PostgreSQL] Создан аккаунт инженера команды: saken@qazgost.kz")
}

// sakenPasswordHash — отпечаток пароля инженера Сакена (соль:хеш, как в базе).
// Сам пароль в коде не хранится: владелец передаёт его сотруднику лично.
const sakenPasswordHash = "d7833ba8ddde81977d260d070a963fc1:d50f31f07d524a028fe6c87984ad7527e0cfa4e7d5f65b5db6401029e173cca7"

// ensureSakenPassword — разовая правка: владелец задал инженеру Сакену известный ему пароль
// (решение от 28.11.2026), чтобы сотрудник вошёл на сайте и в приложении.
// Выполняется один раз. Если Сакен потом сменит пароль сам, правка его не трогает.
func ensureSakenPassword() {
	const fix = "saken_password_2026_11_28"
	if _, err := DB.Exec(`CREATE TABLE IF NOT EXISTS applied_fixes (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL DEFAULT 0)`); err != nil {
		log.Printf("[PostgreSQL] applied_fixes: %v", err)
		return
	}
	var id string
	if err := DB.QueryRow(`SELECT id FROM users WHERE LOWER(email) = 'saken@qazgost.kz'`).Scan(&id); err != nil {
		return // аккаунта ещё нет — попробуем при следующем запуске
	}
	res, err := DB.Exec(`INSERT INTO applied_fixes (name, applied_at) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, fix, time.Now().Unix())
	if err != nil {
		log.Printf("[PostgreSQL] applied_fixes insert: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return // уже выполнялась
	}
	if _, err := DB.Exec(`UPDATE users SET password_hash = $1 WHERE id = $2`, sakenPasswordHash, id); err != nil {
		log.Printf("[PostgreSQL] saken password: %v", err)
		DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix) // повторим при следующем запуске
		return
	}
	AddAudit("system", "system", "password", id, "saken@qazgost.kz: пароль задан владельцем (разовая правка)")
	log.Printf("✅ [PostgreSQL] Задан пароль для saken@qazgost.kz")
}

// viktoriaPasswordHash и svyatoslavPasswordHash — отпечатки паролей (соль:хеш).
// Сами пароли в коде не хранятся: владелец передаёт их сотрудникам лично.
const viktoriaPasswordHash = "4d010e74af3f90d68595283d51ea2a38:577abbb8555fdbba7fa147e896ed3f8e45aedbc4beeeb611f4e19af5475462d8"
const svyatoslavPasswordHash = "2e58a96564a179cb57d55164114347eb:1ea95ffece1eba89c729b8f0de1e3476800f3f6aa88992f1e0322dad805ecda0"

// ensureTesterViktoria — разовая правка: аккаунт «Тестировщик Виктория» с ролью tester
// (полный доступ ко всем разделам платформы кроме панели администратора).
func ensureTesterViktoria() {
	const fix = "viktoria_tester_2026_12_07"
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
	var existingID string
	err = DB.QueryRow(`SELECT id FROM users WHERE LOWER(email) = 'viktoria@qazgost.kz'`).Scan(&existingID)
	if err == nil && existingID != "" {
		if _, err := DB.Exec(`UPDATE users SET role = 'tester', name = 'Тестировщик Виктория', password_hash = $1 WHERE id = $2`, viktoriaPasswordHash, existingID); err != nil {
			log.Printf("[PostgreSQL] update tester Viktoria: %v", err)
			DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix)
			return
		}
		AddAudit("system", "system", "role", existingID, "viktoria@qazgost.kz: назначена роль tester (полный доступ без админки)")
		log.Printf("✅ [PostgreSQL] Обновлён аккаунт тестировщика: viktoria@qazgost.kz (role=tester)")
		return
	}
	id := "usr_tester_viktoria"
	_, err = DB.Exec(`INSERT INTO users (id, email, name, password_hash, role, phone, city, company, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		id, "viktoria@qazgost.kz", "Тестировщик Виктория", viktoriaPasswordHash, "tester", "", "Алматы", "QazGost QA", time.Now())
	if err != nil {
		log.Printf("[PostgreSQL] create tester Viktoria: %v", err)
		DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix)
		return
	}
	AddAudit("system", "system", "create", id, "viktoria@qazgost.kz: создан аккаунт тестировщика (полный доступ без админки)")
	log.Printf("✅ [PostgreSQL] Создан аккаунт тестировщика: viktoria@qazgost.kz (role=tester)")
}

// ensureEngineerSvyatoslav — разовая правка: назначает роль engineer существующему аккаунту
// «Святослав Инженер» (если он уже зарегистрирован), либо создаёт готовый аккаунт инженера.
func ensureEngineerSvyatoslav() {
	const fix = "svyatoslav_engineer_2026_12_07"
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
	// 1. Если Святослав уже есть в базе — назначаем ему роль engineer (пароль не трогаем)
	upd, err := DB.Exec(`UPDATE users SET role = 'engineer' WHERE LOWER(name) LIKE '%святослав%' OR LOWER(email) LIKE '%svyatoslav%'`)
	if err != nil {
		log.Printf("[PostgreSQL] update engineer Svyatoslav: %v", err)
		DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix)
		return
	}
	if affected, _ := upd.RowsAffected(); affected > 0 {
		AddAudit("system", "system", "role", "svyatoslav", "Святослав Инженер: назначена роль engineer (разовая правка)")
		log.Printf("✅ [PostgreSQL] Назначена роль engineer для Святослава (%d акк.)", affected)
		return
	}
	// 2. Если аккаунта ещё нет — создаём готовый аккаунт инженера
	id := "usr_engineer_svyatoslav"
	_, err = DB.Exec(`INSERT INTO users (id, email, name, password_hash, role, phone, city, company, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		id, "svyatoslav@qazgost.kz", "Святослав Инженер", svyatoslavPasswordHash, "engineer", "", "Алматы", "ТОО «GostBuild Инжиниринг»", time.Now())
	if err != nil {
		log.Printf("[PostgreSQL] create engineer Svyatoslav: %v", err)
		DB.Exec(`DELETE FROM applied_fixes WHERE name = $1`, fix)
		return
	}
	AddAudit("system", "system", "create", id, "svyatoslav@qazgost.kz: создан аккаунт «Святослав Инженер» (role=engineer)")
	log.Printf("✅ [PostgreSQL] Создан аккаунт инженера: svyatoslav@qazgost.kz (role=engineer)")
}
