package database

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"qazgost-ai/backend/pkg/models"
)

func runCRMMigrations() error {
	migrations := []string{
		`CREATE TABLE IF NOT EXISTS companies (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			bin TEXT DEFAULT '',
			city TEXT DEFAULT '',
			address TEXT DEFAULT '',
			phone TEXT DEFAULT '',
			email TEXT DEFAULT '',
			director TEXT DEFAULT '',
			type TEXT DEFAULT '',
			status TEXT DEFAULT 'active',
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS brigades (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			company_id TEXT DEFAULT '',
			foreman TEXT DEFAULT '',
			size INTEGER DEFAULT 0,
			skills TEXT DEFAULT '',
			city TEXT DEFAULT '',
			status TEXT DEFAULT 'active',
			rating REAL DEFAULT 0,
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS clients (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			phone TEXT DEFAULT '',
			email TEXT DEFAULT '',
			city TEXT DEFAULT '',
			source TEXT DEFAULT '',
			status TEXT DEFAULT 'new',
			notes TEXT DEFAULT '',
			created_at TIMESTAMP DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS crm_events (
			id TEXT PRIMARY KEY,
			date TEXT NOT NULL,
			lead_num TEXT DEFAULT '',
			title TEXT NOT NULL,
			status TEXT NOT NULL,
			type TEXT DEFAULT '',
			role TEXT DEFAULT '',
			time TEXT DEFAULT '',
			phone TEXT DEFAULT '',
			contractor TEXT DEFAULT '',
			location TEXT DEFAULT '',
			budget TEXT DEFAULT '',
			description TEXT DEFAULT '',
			notes TEXT DEFAULT '',
			created_by TEXT DEFAULT '',
			created_at TIMESTAMP DEFAULT NOW(),
			updated_at TIMESTAMP DEFAULT NOW()
		)`,
		// удалённые сделки: приложение менеджера досылает всё, чего нет на сервере, и возвращало их обратно
		`CREATE TABLE IF NOT EXISTS crm_deleted (id TEXT PRIMARY KEY, deleted_at TIMESTAMP NOT NULL DEFAULT NOW())`,
	}

	for _, m := range migrations {
		if _, err := DB.Exec(m); err != nil {
			return fmt.Errorf("CRM migration error: %w", err)
		}
	}
	log.Println("✅ [PostgreSQL] CRM migrations complete (4 tables)")
	return nil
}

// ensureCRMExtraColumn добавляет колонку для дополнительных полей карточки сделки.
func ensureCRMExtraColumn() {
	if _, err := DB.Exec(`ALTER TABLE crm_events ADD COLUMN IF NOT EXISTS extra TEXT NOT NULL DEFAULT ''`); err != nil {
		log.Printf("[PostgreSQL] crm_events.extra: %v", err)
	}
}

// mergeCRMExtra: поля, которых нет в новой записи, сохраняют прежние значения. Так старое приложение,
// не знающее про даты работ или назначенных мастеров, не стирает их при сохранении сделки.
func mergeCRMExtra(stored string, incoming map[string]json.RawMessage) (map[string]json.RawMessage, string) {
	merged := map[string]json.RawMessage{}
	if strings.TrimSpace(stored) != "" {
		_ = json.Unmarshal([]byte(stored), &merged)
	}
	for k, v := range incoming {
		merged[k] = v
	}
	if len(merged) == 0 {
		return nil, ""
	}
	b, err := json.Marshal(merged)
	if err != nil {
		return nil, stored
	}
	return merged, string(b)
}

func seedCRMData() error {
	var count int
	DB.QueryRow("SELECT COUNT(*) FROM companies").Scan(&count)
	if count > 0 {
		return nil
	}

	log.Println("[PostgreSQL] Seeding CRM data...")

	// Engineers
	engineers := []struct {
		id, name, spec, city, exp, cert, status string
		rating                                  float64
		done                                    int
	}{
		{"eng_01", "Куаныш Жумагулов", "Геология и основания (СП РК)", "Астана", "14 лет", "ГСЛ №0049182 от 14.05.2018", "Доступен", 4.95, 48},
		{"eng_02", "Алексей Мельников", "Геодезия и 3D-сканирование", "Караганда", "11 лет", "ГСЛ №0081290 от 22.09.2020", "На выезде", 4.88, 36},
		{"eng_03", "Данияр Айтжанов", "Испытание свай & CPT зондирование", "Алматы", "9 лет", "ГСЛ №0093012 от 11.02.2021", "Доступен", 4.92, 29},
	}
	for _, e := range engineers {
		DB.Exec("INSERT INTO engineers (id,name,specialization,city,experience,rating,certificate,status,projects_done) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
			e.id, e.name, e.spec, e.city, e.exp, e.rating, e.cert, e.status, e.done)
	}

	// Equipment
	DB.Exec("INSERT INTO equipment (id,name,category,price_per_day,city,status,image) VALUES ($1,$2,$3,$4,$5,$6,$7)", "eq_1", "Экскаватор JCB 3CX Super", "Землеройная техника", 85000.0, "Караганда", "Доступен", "https://images.unsplash.com/photo-1578575437130-527eed3abbec?auto=format&fit=crop&w=400&q=80")
	DB.Exec("INSERT INTO equipment (id,name,category,price_per_day,city,status,image) VALUES ($1,$2,$3,$4,$5,$6,$7)", "eq_2", "Буровая установка УРБ-2А2", "Буровое оборудование", 140000.0, "Астана", "Доступен", "https://images.unsplash.com/photo-1541888087425-ce81dfc46928?auto=format&fit=crop&w=400&q=80")
	DB.Exec("INSERT INTO equipment (id,name,category,price_per_day,city,status,image) VALUES ($1,$2,$3,$4,$5,$6,$7)", "eq_3", "Автокран XCMG 25 тонн", "Грузоподъемная техника", 110000.0, "Алматы", "В аренде", "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=400&q=80")

	// Companies
	DB.Exec("INSERT INTO companies (id,name,bin,city,address,phone,email,director,type,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
		"comp_01", "ТОО «QazGost»", "120340005678", "Караганда", "ул. Ленина 42", "+7 721 234 5678", "info@qazgost.kz", "Арман Алиев", "Генподрядчик", "active", time.Now())
	DB.Exec("INSERT INTO companies (id,name,bin,city,address,phone,email,director,type,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
		"comp_02", "ИП «Мастер Сервис»", "890210034567", "Астана", "пос. Косшы, ул. Мира 15", "+7 777 333 9988", "master@service.kz", "Аскар Сериков", "Субподрядчик", "active", time.Now())
	DB.Exec("INSERT INTO companies (id,name,bin,city,address,phone,email,director,type,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
		"comp_03", "ТОО «Инжен-Строй»", "190520067890", "Астана", "пр. Республики 89", "+7 717 890 1234", "info@inzhenstroy.kz", "Берик Казыбеков", "Проектировщик", "active", time.Now())
	DB.Exec("INSERT INTO companies (id,name,bin,city,address,phone,email,director,type,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
		"comp_tabys", "ТОО «ТАБЫС - АСМ»", "131040012428", "Караганда", "пр. Сакена Сейфуллина, 105-К", "+7 702 364 08 71", "tabys-asm@mail.ru", "Пекушева Н.Р.", "Поставщик ЖБИ", "active", time.Now())

	// Brigades
	DB.Exec("INSERT INTO brigades (id,name,company_id,foreman,size,skills,city,status,rating,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
		"brig_01", "Бригада №1 — Фундаменты", "comp_01", "Ерлан Кусаинов", 8, "Бетон, арматура, опалубка", "Караганда", "active", 4.9, time.Now())
	DB.Exec("INSERT INTO brigades (id,name,company_id,foreman,size,skills,city,status,rating,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
		"brig_02", "Бригада №2 — Земляные работы", "comp_01", "Максат Толегенов", 6, "Котлованы, тренши, планировка", "Караганда", "active", 4.7, time.Now())
	DB.Exec("INSERT INTO brigades (id,name,company_id,foreman,size,skills,city,status,rating,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
		"brig_03", "Бригада №3 — Септики и канализация", "comp_02", "Серик Касымов", 5, "Монтаж септиков, трубопровод", "Астана", "active", 4.8, time.Now())
	DB.Exec("INSERT INTO brigades (id,name,company_id,foreman,size,skills,city,status,rating,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
		"brig_tabys", "Доставка и монтаж ЖБИ (Манипулятор)", "comp_tabys", "Наталья", 4, "Доставка манипулятором, монтаж колец, септиков и ФБС", "Караганда", "active", 5.0, time.Now())

	// Clients
	DB.Exec("INSERT INTO clients (id,name,phone,email,city,source,status,notes,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
		"cli_01", "Иван Петров", "+7 701 555 1234", "petrov@mail.kz", "Караганда", "Сайт", "active", "Геология под жилой дом", time.Now())
	DB.Exec("INSERT INTO clients (id,name,phone,email,city,source,status,notes,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
		"cli_02", "Аскар Сериков", "+7 777 333 9988", "serikov@mail.kz", "Астана", "Instagram", "active", "Септик 3-камерный", time.Now())

	log.Println("✅ [PostgreSQL] CRM seeded: 4 companies, 4 brigades, 2 clients, 3 engineers, 3 equipment")
	return nil
}

// ── CRM CRUD ──

func GetAllCompanies() ([]*models.Company, error) {
	rows, err := DB.Query("SELECT id,name,bin,city,address,phone,email,director,type,status,created_at FROM companies ORDER BY name")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []*models.Company
	for rows.Next() {
		c := &models.Company{}
		rows.Scan(&c.ID, &c.Name, &c.BIN, &c.City, &c.Address, &c.Phone, &c.Email, &c.Director, &c.Type, &c.Status, &c.CreatedAt)
		items = append(items, c)
	}
	return items, nil
}

func CreateCompany(c *models.Company) error {
	_, err := DB.Exec("INSERT INTO companies (id,name,bin,city,address,phone,email,director,type,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
		c.ID, c.Name, c.BIN, c.City, c.Address, c.Phone, c.Email, c.Director, c.Type, c.Status, c.CreatedAt)
	return err
}

func GetAllBrigades() ([]*models.Brigade, error) {
	rows, err := DB.Query("SELECT id,name,company_id,foreman,size,skills,city,status,rating,created_at FROM brigades ORDER BY name")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []*models.Brigade
	for rows.Next() {
		b := &models.Brigade{}
		rows.Scan(&b.ID, &b.Name, &b.CompanyID, &b.Foreman, &b.Size, &b.Skills, &b.City, &b.Status, &b.Rating, &b.CreatedAt)
		items = append(items, b)
	}
	return items, nil
}

func CreateBrigade(b *models.Brigade) error {
	_, err := DB.Exec("INSERT INTO brigades (id,name,company_id,foreman,size,skills,city,status,rating,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
		b.ID, b.Name, b.CompanyID, b.Foreman, b.Size, b.Skills, b.City, b.Status, b.Rating, b.CreatedAt)
	return err
}

func GetAllClients() ([]*models.Client, error) {
	rows, err := DB.Query("SELECT id,name,phone,email,city,source,status,notes,created_at FROM clients ORDER BY created_at DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []*models.Client
	for rows.Next() {
		c := &models.Client{}
		rows.Scan(&c.ID, &c.Name, &c.Phone, &c.Email, &c.City, &c.Source, &c.Status, &c.Notes, &c.CreatedAt)
		items = append(items, c)
	}
	return items, nil
}

func CreateClient(c *models.Client) error {
	_, err := DB.Exec("INSERT INTO clients (id,name,phone,email,city,source,status,notes,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
		c.ID, c.Name, c.Phone, c.Email, c.City, c.Source, c.Status, c.Notes, c.CreatedAt)
	return err
}

func GetAllEngineers() ([]*models.Engineer, error) {
	rows, err := DB.Query("SELECT id,name,specialization,city,experience,rating,certificate,status,projects_done FROM engineers ORDER BY rating DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []*models.Engineer
	for rows.Next() {
		e := &models.Engineer{}
		rows.Scan(&e.ID, &e.Name, &e.Specialization, &e.City, &e.Experience, &e.Rating, &e.Certificate, &e.Status, &e.ProjectsDone)
		items = append(items, e)
	}
	return items, nil
}

func GetAllEquipment() ([]*models.Equipment, error) {
	rows, err := DB.Query(`SELECT ` + equipmentCols + ` FROM equipment ORDER BY created_at DESC NULLS LAST, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []*models.Equipment{}
	for rows.Next() {
		e, err := scanEquipment(rows)
		if err != nil {
			continue
		}
		items = append(items, e)
	}
	return items, nil
}

func AddEquipment(e *models.Equipment) error {
	if e.ID == "" {
		e.ID = fmt.Sprintf("eq_%d", time.Now().UnixNano())
	}
	if e.Status == "" {
		e.Status = "Доступен"
	}
	_, err := DB.Exec(`INSERT INTO equipment (id,name,category,price_per_day,price_per_hour,city,status,image,owner_id,owner_name,owner_phone,
		plate_number,capacity,rating,reviews_count,description,with_operator,delivery)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
		e.ID, e.Name, e.Category, e.PricePerDay, e.PricePerHour, e.City, e.Status, e.Image,
		e.OwnerID, e.OwnerName, e.OwnerPhone, e.PlateNumber, e.Capacity, e.Rating, e.ReviewsCount,
		e.Description, e.WithOperator, e.Delivery)
	return err
}

func GetAllDisputes() ([]*models.Dispute, error) {
	rows, err := DB.Query("SELECT id,order_id,claimant,reason,status,created_at FROM disputes ORDER BY created_at DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []*models.Dispute
	for rows.Next() {
		d := &models.Dispute{}
		rows.Scan(&d.ID, &d.OrderID, &d.Claimant, &d.Reason, &d.Status, &d.CreatedAt)
		items = append(items, d)
	}
	return items, nil
}

// ── CRM Events Multi-Device Synchronization ──

func GetAllCRMEvents() ([]*models.CRMEvent, error) {
	rows, err := DB.Query("SELECT id, date, lead_num, title, status, type, role, time, phone, contractor, location, budget, description, notes, created_by, created_at, updated_at, COALESCE(extra,'') FROM crm_events ORDER BY date ASC, time ASC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []*models.CRMEvent{}
	for rows.Next() {
		evt := &models.CRMEvent{}
		var extra string
		if err := rows.Scan(&evt.ID, &evt.Date, &evt.LeadNum, &evt.Title, &evt.Status, &evt.Type, &evt.Role, &evt.Time, &evt.Phone, &evt.Contractor, &evt.Location, &evt.Budget, &evt.Description, &evt.Notes, &evt.CreatedBy, &evt.CreatedAt, &evt.UpdatedAt, &extra); err == nil {
			if strings.TrimSpace(extra) != "" {
				_ = json.Unmarshal([]byte(extra), &evt.Extra)
			}
			items = append(items, evt)
		}
	}
	return items, nil
}

func SaveCRMEvent(evt *models.CRMEvent) error {
	if evt.ID == "" {
		evt.ID = models.FlexString(fmt.Sprintf("evt_%d", time.Now().UnixNano()))
	}
	if evt.Status == "" {
		evt.Status = "Новые"
	}
	now := time.Now()

	var storedExtra string
	_ = DB.QueryRow(`SELECT COALESCE(extra,'') FROM crm_events WHERE id = $1`, string(evt.ID)).Scan(&storedExtra)
	merged, extraJSON := mergeCRMExtra(storedExtra, evt.Extra)
	evt.Extra = merged

	query := `INSERT INTO crm_events (id, date, lead_num, title, status, type, role, time, phone, contractor, location, budget, description, notes, created_by, created_at, updated_at, extra)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
		ON CONFLICT(id) DO UPDATE SET
			date=EXCLUDED.date,
			lead_num=EXCLUDED.lead_num,
			title=EXCLUDED.title,
			status=EXCLUDED.status,
			type=EXCLUDED.type,
			role=EXCLUDED.role,
			time=EXCLUDED.time,
			phone=EXCLUDED.phone,
			contractor=EXCLUDED.contractor,
			location=EXCLUDED.location,
			budget=EXCLUDED.budget,
			description=EXCLUDED.description,
			notes=EXCLUDED.notes,
			extra=EXCLUDED.extra,
			updated_at=EXCLUDED.updated_at`

	_, err := DB.Exec(query,
		evt.ID, evt.Date, evt.LeadNum, evt.Title, evt.Status, evt.Type, evt.Role, evt.Time,
		evt.Phone, evt.Contractor, evt.Location, evt.Budget, evt.Description, evt.Notes, evt.CreatedBy, now, now, extraJSON)
	return err
}

// crmEventByRef — одна сделка по номеру записи, а если такой нет — по номеру лида. Точный id всегда важнее:
// номер лида пишет клиент, и раньше чужой id, вписанный в номер своей заявки, давал доступ к чужой сделке.
const crmEventByRef = `SELECT id FROM crm_events WHERE id = $1 OR (lead_num <> '' AND lead_num = $1)
	ORDER BY (id = $1) DESC, created_at, id LIMIT 1`

// DeleteCRMEvent deletes one deal by exact id (or exact lead number). Returns the number of deleted rows.
// Previously used `id LIKE '%'||id||'%'`, which wiped unrelated deals (id=1 → every id containing "1",
// id=% → the whole table).
func DeleteCRMEvent(id string) (int64, error) {
	res, err := DB.Exec(`WITH gone AS (DELETE FROM crm_events WHERE id = (`+crmEventByRef+`) RETURNING id)
		INSERT INTO crm_deleted (id) SELECT id FROM gone ON CONFLICT (id) DO UPDATE SET deleted_at = NOW()`, id)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// CRMSyncStale — сделку из фоновой досылки приложения сохранять нельзя: её удалили или на сервере версия новее
func CRMSyncStale(id string, updatedAt time.Time) bool {
	var stale bool
	_ = DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM crm_deleted d WHERE d.id = $1 AND NOT EXISTS (SELECT 1 FROM crm_events e WHERE e.id = $1))`, id).Scan(&stale)
	if stale || updatedAt.IsZero() {
		return stale
	}
	var stored time.Time
	if err := DB.QueryRow(`SELECT updated_at FROM crm_events WHERE id = $1`, id).Scan(&stored); err != nil {
		return false
	}
	return stored.Sub(updatedAt) > time.Second
}

// BulkSyncCRMEvents upserts every event and returns how many were saved
func BulkSyncCRMEvents(evts []*models.CRMEvent) (int, error) {
	saved := 0
	var lastErr error
	for _, e := range evts {
		if err := SaveCRMEvent(e); err != nil {
			lastErr = err
			continue
		}
		saved++
	}
	return saved, lastErr
}

// Contractor is a public marketplace view of a brigade and its company
type Contractor struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	CompanyID    string   `json:"companyId"`
	CompanyName  string   `json:"companyName"`
	CompanyType  string   `json:"companyType"`
	CompanyPhone string   `json:"companyPhone"`
	CompanyEmail string   `json:"companyEmail"`
	Foreman      string   `json:"foreman"`
	Size         int      `json:"size"`
	Skills       []string `json:"skills"`
	City         string   `json:"city"`
	Rating       float64  `json:"rating"`
	Status       string   `json:"status"`
}

// GetContractors returns active brigades with company contacts for the public catalog
func GetContractors() ([]*Contractor, error) {
	rows, err := DB.Query(`SELECT b.id, b.name, b.company_id, COALESCE(c.name,''), COALESCE(c.type,''), COALESCE(c.phone,''), COALESCE(c.email,''),
		b.foreman, b.size, b.skills, b.city, b.rating, b.status
		FROM brigades b LEFT JOIN companies c ON c.id = b.company_id
		WHERE b.status = 'active' ORDER BY b.rating DESC, b.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []*Contractor{}
	for rows.Next() {
		c := &Contractor{}
		var skills string
		if err := rows.Scan(&c.ID, &c.Name, &c.CompanyID, &c.CompanyName, &c.CompanyType, &c.CompanyPhone, &c.CompanyEmail,
			&c.Foreman, &c.Size, &skills, &c.City, &c.Rating, &c.Status); err != nil {
			continue
		}
		c.Skills = []string{}
		for _, s := range strings.Split(skills, ",") {
			if s = strings.TrimSpace(s); s != "" {
				c.Skills = append(c.Skills, s)
			}
		}
		items = append(items, c)
	}
	return items, nil
}

// GetCRMEventOwner returns who created a deal and its phone; found=false when there is no such deal
func GetCRMEventOwner(id string) (createdBy, phone string, found bool, err error) {
	err = DB.QueryRow(`SELECT COALESCE(created_by,''), COALESCE(phone,'') FROM crm_events WHERE id = (`+crmEventByRef+`)`, id).Scan(&createdBy, &phone)
	if err == sql.ErrNoRows {
		return "", "", false, nil
	}
	if err != nil {
		return "", "", false, err
	}
	return createdBy, phone, true, nil
}
