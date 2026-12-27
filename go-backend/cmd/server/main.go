package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"qazgost-ai/backend/pkg/config"
	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/handlers"
	"qazgost-ai/backend/pkg/middleware"
)

func main() {
	cfg := config.LoadConfig()

	// Initialize PostgreSQL database (Railway provides DATABASE_URL)
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Println("[⚠️ WARNING] DATABASE_URL not set — running with offline/degraded database")
	}
	if err := database.InitDB(dbURL); err != nil {
		log.Printf("[⚠️ WARNING] Database connection not established: %v (server will continue running)", err)
	} else if database.DB != nil {
		defer database.DB.Close()
		handlers.EnsureFactoryCRMSync()   // работы QazGost по заводу → календарь CRM (разово)
		handlers.EnsureStaleDealsClosed() // заявки со сроком старше 90 дней → «Успешно» (разово)
		handlers.EnsureTestSeptic()       // тестовая заявка и тестовый день в планере (разово)
		// Аварийный вход администратора: ADMIN_RESET_PASSWORD (и при желании ADMIN_RESET_EMAIL)
		// в переменных Railway. После входа переменную нужно удалить. Пароль в журнал не пишется.
		if pw := os.Getenv("ADMIN_RESET_PASSWORD"); pw != "" {
			email := os.Getenv("ADMIN_RESET_EMAIL")
			if email == "" {
				email = "admin@qazgost.kz"
			}
			if len([]rune(pw)) < 8 || len(pw) > 1024 {
				log.Printf("[auth] ADMIN_RESET_PASSWORD не применён: нужен пароль от 8 символов")
			} else if res, err := database.RecoverAdmin(email, pw, middleware.CheckPassword, middleware.HashPassword); err != nil {
				log.Printf("[auth] ADMIN_RESET_PASSWORD: ошибка: %v", err)
			} else {
				log.Printf("[auth] ADMIN_RESET_PASSWORD: администратор %s — %s. Войдите и удалите переменную в Railway.", email, res)
			}
		}
		// Сессии, выданные до смены пароля, остаются отозванными и после перезапуска сервера
		if changed, err := database.PasswordChangeTimes(); err != nil {
			log.Printf("[auth] не удалось прочитать даты смены паролей: %v", err)
		} else {
			for id, at := range changed {
				middleware.RevokeTokensIssuedBefore(id, at)
			}
		}
	}
	auth := func(next http.HandlerFunc) http.HandlerFunc {
		return middleware.AuthMiddleware(cfg.JwtSecret, next)
	}
	roleAdmin := func(next http.HandlerFunc) http.HandlerFunc {
		return middleware.RoleMiddleware(cfg.JwtSecret, []string{"admin", "manager"}, next)
	}
	// CRM deals: reading needs a login; a guest may only send a new request (see handlers/crm_access.go).
	optAuth := func(next http.HandlerFunc) http.HandlerFunc {
		return middleware.OptionalAuthMiddleware(cfg.JwtSecret, next)
	}
	// Public AI endpoints spend the server's OpenAI key / CPU — limit per client IP
	aiLimit := func(next http.HandlerFunc) http.HandlerFunc {
		return middleware.RateLimit(30, time.Minute, next)
	}

	// Initialize handlers
	healthHnd := handlers.NewHealthHandler()
	authHnd := handlers.NewAuthHandler(cfg)
	ordersHnd := handlers.NewOrdersHandler()
	engineersHnd := handlers.NewEngineersHandler()
	financeHnd := handlers.NewFinanceHandler()
	pricesHnd := handlers.NewPricesHandler()
	smetaHnd := handlers.NewSmetaHandler()
	chatHnd := handlers.NewChatHandler()
	filesHnd := handlers.NewFilesHandler(cfg)
	equipmentHnd := handlers.NewEquipmentHandler()
	disputesHnd := handlers.NewDisputesHandler()
	aiHnd := handlers.NewAiHandler(cfg)
	exportHnd := handlers.NewExportHandler()
	crmHnd := handlers.NewCRMHandler()
	speechHnd := handlers.NewSpeechHandler()

	mux := http.NewServeMux()

	// ── PUBLIC ENDPOINTS (no auth required) ──
	mux.HandleFunc("/health", healthHnd.HealthCheck)
	mux.HandleFunc("/api", healthHnd.ApiStatus)
	mux.HandleFunc("/api/csrf-token", healthHnd.GetCsrfToken)
	// Вход и регистрация — с ограничением по адресу клиента: защита от перебора паролей и
	// массовых регистраций. Счётчик неверных паролей по email стоит в самом обработчике входа.
	mux.HandleFunc("/api/v1/auth/login", middleware.RateLimit(envInt("LOGIN_RATE_LIMIT", 30), time.Minute, authHnd.Login))
	mux.HandleFunc("/api/v1/auth/register", middleware.RateLimit(envInt("REGISTER_RATE_LIMIT", 15), time.Minute, authHnd.Register))
	mux.HandleFunc("/api/v1/auth/me", authHnd.GetMe) // self-validates token internally
	// вход передаётся между доменами сайта одноразовым кодом (см. handlers/sso.go)
	mux.HandleFunc("/api/v1/auth/sso/code", auth(middleware.RateLimit(30, time.Minute, authHnd.SsoCode)))
	mux.HandleFunc("/api/v1/auth/sso/exchange", middleware.RateLimit(30, time.Minute, authHnd.SsoExchange))
	// Смена пароля: нужен действующий вход и текущий пароль
	mux.HandleFunc("/api/v1/auth/password", auth(middleware.RateLimit(10, time.Minute, authHnd.ChangePassword)))

	// Prices catalog — public read access
	mux.HandleFunc("/api/v1/prices", pricesHnd.GetPrices)
	mux.HandleFunc("/api/v1/prices/stats", pricesHnd.GetStats)
	mux.HandleFunc("/api/v1/prices/regions", pricesHnd.GetRegions)

	// Глобальный поиск товаров по открытым площадкам (живые карточки с фото и прямой ссылкой «Заказать»)
	globalSearchHnd := handlers.NewGlobalSearchHandler()
	mux.HandleFunc("/api/v1/marketplace/global-search", middleware.RateLimit(60, time.Minute, globalSearchHnd.Search))

	// Смета по технологическим картам и реальным ценам — публичный расчёт без БД
	mux.HandleFunc("/api/v1/estimate/techmaps", smetaHnd.TechMaps)
	// редизайн комнаты по фото: бесплатный тариф Cloudflare — строгий предел на адрес и общий дневной запас
	mux.HandleFunc("/api/v1/interior/redesign", middleware.RateLimit(envInt("INTERIOR_RATE_LIMIT", 6), time.Minute, handlers.InteriorRedesign))
	// книга сметчика: нормы и цены — только сотрудникам
	estimatorRoles := []string{"admin", "manager", "engineer", "analyst", "tester"}
	mux.HandleFunc("/api/v1/estimate/normbook", middleware.RoleMiddleware(cfg.JwtSecret, estimatorRoles, smetaHnd.NormBook))
	mux.HandleFunc("/api/v1/estimate/pricebase.csv", middleware.RoleMiddleware(cfg.JwtSecret, estimatorRoles, smetaHnd.PriceBaseCSV))
	mux.HandleFunc("/api/v1/estimate/calc", middleware.RateLimit(envInt("ESTIMATE_RATE_LIMIT", 60), time.Minute, smetaHnd.Calc))

	// Equipment marketplace — public GET (token optional: owner=me, phones), writes require auth
	mux.HandleFunc("/api/v1/equipment", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			optAuth(equipmentHnd.GetEquipment)(w, r)
		case http.MethodPost:
			auth(equipmentHnd.CreateEquipment)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/v1/equipment/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			optAuth(equipmentHnd.EquipmentItem)(w, r)
			return
		}
		auth(equipmentHnd.EquipmentItem)(w, r)
	})
	mux.HandleFunc("/api/v1/equipment-bookings", auth(equipmentHnd.Bookings))
	mux.HandleFunc("/api/v1/equipment-bookings/", auth(equipmentHnd.Bookings))

	// Materials marketplace — supplier offers (reference prices stay in /api/v1/prices)
	materialsHnd := handlers.NewMaterialsHandler()
	materialsRoute := func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			optAuth(materialsHnd.Offers)(w, r)
			return
		}
		auth(materialsHnd.Offers)(w, r)
	}
	mux.HandleFunc("/api/v1/materials", materialsRoute)
	mux.HandleFunc("/api/v1/materials/", materialsRoute)
	mux.HandleFunc("/api/v1/disputes", auth(disputesHnd.GetDisputes))

	// Мобильная админка: только роль admin (проверяется и в обработчиках)
	adminHnd := handlers.NewAdminHandler()
	// просмотр панели администратора: администратор — полностью, наблюдатель — только чтение
	adminView := func(next http.HandlerFunc) http.HandlerFunc {
		return middleware.ObserverMiddleware(cfg.JwtSecret, []string{"admin"}, database.IsObserver, next)
	}
	mux.HandleFunc("/api/v1/admin/overview", adminView(middleware.RateLimit(60, time.Minute, adminHnd.Overview)))
	mux.HandleFunc("/api/v1/admin/users", adminView(adminHnd.Users))
	mux.HandleFunc("/api/v1/admin/users/", adminView(adminHnd.Users))
	mux.HandleFunc("/api/v1/admin/audit", adminView(adminHnd.Audit))
	mux.HandleFunc("/api/v1/admin/companies", adminView(adminHnd.Companies))
	mux.HandleFunc("/api/v1/admin/companies/", adminView(adminHnd.Companies))

	// Аналитика заходов (гео по странам и городам, устройства, страницы)
	analyticsHnd := handlers.NewAnalyticsHandler()
	mux.HandleFunc("/api/v1/analytics/visit", optAuth(middleware.RateLimit(60, time.Minute, analyticsHnd.RecordVisit)))
	mux.HandleFunc("/api/v1/admin/visits", adminView(middleware.RateLimit(60, time.Minute, analyticsHnd.AdminVisits)))
	// Кабинет аналитика: вся аналитика компании (наблюдатель — только чтение)
	analystHnd := handlers.NewAnalystHandler()
	// тестировщик смотрит сводки аналитика, но ничего в них не меняет
	analystViewer := func(uid string) bool { return database.IsObserver(uid) || database.IsTester(uid) }
	mux.HandleFunc("/api/v1/analytics/overview", middleware.ObserverMiddleware(cfg.JwtSecret, []string{"admin", "analyst"}, analystViewer,
		middleware.RateLimit(60, time.Minute, analystHnd.Overview)))
	// завод для кабинета аналитика: график, компании, бригады и файлы — без ИИН, телефонов и реквизитов
	mux.HandleFunc("/api/v1/analytics/factory", middleware.ObserverMiddleware(cfg.JwtSecret, []string{"admin", "analyst"}, analystViewer,
		middleware.RateLimit(120, time.Minute, analystHnd.Factory)))
	// кабинет аналитика «Студия»: общий документ с планером, задачами, календарём и командой
	studioHnd := handlers.NewStudioHandler()
	mux.HandleFunc("/api/v1/studio/doc", middleware.ObserverMiddleware(cfg.JwtSecret, []string{"admin", "analyst", "tester"}, database.IsObserver,
		middleware.RateLimit(240, time.Minute, studioHnd.Doc)))

	// Учебные примеры для своей модели дефектов
	sampleHnd := handlers.NewDefectSampleHandler()
	mux.HandleFunc("/api/v1/defect-samples", auth(middleware.RateLimit(40, time.Minute, sampleHnd.Save)))
	mux.HandleFunc("/api/v1/admin/defect-samples", adminView(sampleHnd.Admin))
	mux.HandleFunc("/api/v1/admin/defect-samples/", adminView(sampleHnd.Admin))

	// Contractors catalog — public read (brigades + company contacts)
	mux.HandleFunc("/api/v1/contractors", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		crmHnd.GetContractors(w, r)
	})

	// ── PROTECTED ENDPOINTS (auth required) ──

	// Orders — auth required
	mux.HandleFunc("/api/v1/orders", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			auth(ordersHnd.GetOrders)(w, r)
		case http.MethodPost:
			auth(ordersHnd.CreateOrder)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/v1/orders/", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPut, http.MethodPatch:
			auth(ordersHnd.UpdateOrder)(w, r)
		case http.MethodDelete:
			auth(ordersHnd.DeleteOrder)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	// AI & QTO — Public estimation & defect inspection (accessible to all users & guests)
	mux.HandleFunc("/api/v1/ai/estimate", aiLimit(aiHnd.EstimateCost))
	mux.HandleFunc("/api/v1/ai/defect", aiLimit(aiHnd.InspectDefect))
	mux.HandleFunc("/api/v1/ai/vision", aiLimit(aiHnd.VisionProxy))
	mux.HandleFunc("/api/v1/estimate/photo-hint", aiLimit(aiHnd.SmetaPhotoHint))
	mux.HandleFunc("/api/v1/ai/proposal", aiLimit(aiHnd.Proposal))
	mux.HandleFunc("/api/v1/ai/defect-vision", aiLimit(aiHnd.DefectVisionProxy))
	mux.HandleFunc("/api/v1/ai/validate-key", aiLimit(aiHnd.ValidateKey))
	mux.HandleFunc("/api/v1/ai/assistant", middleware.RateLimit(20, time.Minute, aiHnd.Assistant))

	// Phase 2: Engineering & LiDAR & defect detection — proxy to Python AI service
	// Инженерный калькулятор и анализ облака точек считает сам сервер (раньше — отдельный Python-сервис → 502)
	mux.HandleFunc("/api/v1/engineering/", aiLimit(handlers.Engineering))
	mux.HandleFunc("/api/v1/lidar/", aiLimit(handlers.Lidar))
	mux.HandleFunc("/api/v1/defect-scan", aiLimit(aiHnd.ProxyToAIService))
	mux.HandleFunc("/api/v1/analyze", aiLimit(aiHnd.ProxyToAIService))
	mux.HandleFunc("/api/v1/prices/", middleware.RateLimit(120, time.Minute, aiHnd.ProxyToAIService))

	// Speech Recognition — public (for CRM voice input). Лимит по адресу: без него сервер был
	// открытым бесплатным распознаванием речи для кого угодно.
	mux.HandleFunc("/api/v1/speech/recognize", middleware.RateLimit(60, time.Minute, speechHnd.Recognize))

	// Export — auth required
	mux.HandleFunc("/api/v1/export/estimate.csv", auth(exportHnd.ExportEstimateCSV))

	// Engineers — auth required, assign = admin only
	mux.HandleFunc("/api/v1/engineers", auth(engineersHnd.GetEngineers))
	mux.HandleFunc("/api/v1/engineers/assign", roleAdmin(engineersHnd.AssignEngineer))

	// Finance — auth required
	mux.HandleFunc("/api/v1/finance/config", financeHnd.Config)
	mux.HandleFunc("/api/v1/finance/balance", auth(financeHnd.GetBalance))
	mux.HandleFunc("/api/v1/finance/topup", auth(financeHnd.Topup))
	mux.HandleFunc("/api/v1/finance/escrow/lock", auth(financeHnd.LockEscrow))
	mux.HandleFunc("/api/v1/finance/escrow/release", auth(financeHnd.ReleaseEscrow))
	mux.HandleFunc("/api/v1/finance/transactions", auth(financeHnd.GetTransactions))

	// Chat — auth required
	mux.HandleFunc("/api/v1/chat", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			auth(chatHnd.GetMessages)(w, r)
		case http.MethodPost:
			auth(chatHnd.SendMessage)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/v1/chat/stream", auth(chatHnd.StreamMessages))

	// «План → 3D» — модели инженера, доступны только автору
	planHnd := handlers.NewPlanModelsHandler()
	mux.HandleFunc("/api/v1/plan-models", auth(planHnd.Models))
	mux.HandleFunc("/api/v1/plan-models/", auth(planHnd.Models))

	// Личные данные пользователя с сайта — одинаковые на всех устройствах
	userDataHnd := handlers.NewUserDataHandler()
	mux.HandleFunc("/api/v1/me/data", auth(userDataHnd.Serve))
	mux.HandleFunc("/api/v1/me/data/", auth(userDataHnd.Serve))

	// File Upload — auth required
	mux.HandleFunc("/api/v1/files/upload", auth(middleware.RateLimit(60, time.Minute, filesHnd.UploadFile)))

	// Модуль «Строительство зданий и сооружений»: рабочие проекты (график, штат, техника, фото и видео).
	// Только администратор и менеджер: в проекте лежат ИИН работников и реквизиты сторон.
	vipHnd := handlers.NewVipHandler(cfg)
	// проекты «Застройщика»: администратор и менеджер ведут, наблюдатель только смотрит
	vipView := func(next http.HandlerFunc) http.HandlerFunc {
		// тестировщик — только со своими проектами (проверка в самом обработчике)
		return middleware.ObserverMiddleware(cfg.JwtSecret, []string{"admin", "manager", "tester"}, database.IsObserver, next)
	}
	mux.HandleFunc("/api/v1/vip/projects", vipView(vipHnd.Projects))
	mux.HandleFunc("/api/v1/vip/projects/", vipView(vipHnd.Projects))
	// файл к заводу из кабинета аналитика (наблюдателю запись закрыта)
	mux.HandleFunc("/api/v1/analytics/factory/files", middleware.ObserverMiddleware(cfg.JwtSecret, []string{"admin", "analyst"}, database.IsObserver,
		middleware.RateLimit(60, time.Minute, vipHnd.AttachToFactory)))
	mux.HandleFunc("/api/v1/vip/media", middleware.RoleMiddleware(cfg.JwtSecret, []string{"admin", "manager", "tester"}, middleware.RateLimit(120, time.Minute, vipHnd.UploadMedia)))

	// ── CRM MODULE — auth required ──
	// Справочники CRM (клиенты с телефонами, компании, бригады) — только сотрудникам: раньше их получал
	// любой зарегистрированный пользователь
	crmStaff := func(next http.HandlerFunc) http.HandlerFunc {
		return middleware.RoleMiddleware(cfg.JwtSecret, []string{"admin", "manager", "tester", "analyst", "engineer"}, next)
	}
	mux.HandleFunc("/api/v1/crm/dashboard", crmStaff(crmHnd.GetDashboard))

	mux.HandleFunc("/api/v1/crm/team", auth(crmHnd.GetTeam))

	mux.HandleFunc("/api/v1/crm/companies", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			crmStaff(crmHnd.GetCompanies)(w, r)
		case http.MethodPost:
			crmStaff(crmHnd.CreateCompany)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	mux.HandleFunc("/api/v1/crm/brigades", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			crmStaff(crmHnd.GetBrigades)(w, r)
		case http.MethodPost:
			crmStaff(crmHnd.CreateBrigade)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	mux.HandleFunc("/api/v1/crm/clients", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			crmStaff(crmHnd.GetClients)(w, r)
		case http.MethodPost:
			crmStaff(crmHnd.CreateClient)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	// CRM Deals & Events Sync across all devices (both /api/v1 and /api aliases)
	// заявки с сайта без входа — с пределом по адресу: иначе CRM можно завалить тысячами пустых заявок
	guestDeal := middleware.RateLimit(envInt("GUEST_DEAL_RATE_LIMIT", 10), time.Minute, crmHnd.CreateOrUpdateCRMEvent)
	// просроченная сессия считается гостевой: заявка клиента всё равно должна дойти
	saveDeal := optAuth(func(w http.ResponseWriter, r *http.Request) {
		if uid, _ := r.Context().Value(middleware.ContextUserID).(string); uid == "" {
			guestDeal(w, r)
			return
		}
		crmHnd.CreateOrUpdateCRMEvent(w, r)
	})
	crmEventsHandler := func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			optAuth(crmHnd.GetCRMEvents)(w, r)
		case http.MethodPost, http.MethodPut:
			saveDeal(w, r)
		case http.MethodDelete:
			optAuth(crmHnd.DeleteCRMEvent)(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}
	mux.HandleFunc("/api/v1/crm/events", crmEventsHandler)
	mux.HandleFunc("/api/crm/events", crmEventsHandler)

	crmSyncHandler := func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			optAuth(crmHnd.BulkSyncCRMEvents)(w, r)
		} else {
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}
	mux.HandleFunc("/api/v1/crm/events/sync", crmSyncHandler)
	mux.HandleFunc("/api/crm/events/sync", crmSyncHandler)

	// Static Files (/uploads) — no directory listing, nosniff, sandbox CSP
	_ = os.MkdirAll(cfg.UploadDir, 0755)
	mux.Handle("/uploads/", handlers.UploadsServer(cfg.UploadDir))

	// Собранный сайт: кэш по типу файла, 404 для пропавших файлов сборки, без списков папок
	frontendDist, _ := filepath.Abs("./frontend/dist")
	if _, err := os.Stat(frontendDist); err == nil {
		mux.HandleFunc("/", handlers.SPAHandler(frontendDist))
	}

	// Chain Middleware: Recovery -> Logger -> Security headers -> Body limit -> CORS (allowlist) -> DB guard
	handler := middleware.RecoveryMiddleware(
		middleware.LoggerMiddleware(
			middleware.SecurityHeadersMiddleware(
				middleware.BodyLimitMiddlewareWith(55<<20, map[string]int64{"/api/v1/vip/media": handlers.VipMediaBodyLimit, "/api/v1/analytics/factory/files": handlers.VipMediaBodyLimit, "/api/v1/interior/redesign": handlers.InteriorBodyLimit})(
					middleware.CorsMiddleware(cfg.CorsOrigins)(requireDB(mux)),
				),
			),
		),
	)

	banner := `
============================================================
   ⚡ QAZGOST AI - Ultra-Fast Golang Engine 3.1.0
============================================================
   ► Status      : ONLINE & SECURED
   ► Port        : %s
   ► Auth        : JWT HMAC-SHA256 + Password Hash
   ► CORS        : Allowlist (no wildcard *)
   ► RBAC        : AuthMiddleware on all sensitive routes
   ► Health Check: http://localhost:%s/health
   ► REST API    : http://localhost:%s/api/v1/auth/login
   ► PriceDB     : http://localhost:%s/api/v1/prices?q=бетон
============================================================
`
	fmt.Printf(banner, cfg.Port, cfg.Port, cfg.Port, cfg.Port)

	// Таймауты на чтение заголовков и простой соединения: без них медленные «зависшие»
	// подключения копятся бесконечно. Таймаута на ответ нет намеренно — чат отдаётся потоком,
	// а разбор фото в AI-сервисе идёт до двух минут.
	srv := &http.Server{
		Addr:              fmt.Sprintf(":%s", cfg.Port),
		Handler:           handler,
		ReadHeaderTimeout: 15 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("Server failed to start: %v", err)
	}
}

// dbFreePrefixes: endpoints that work without PostgreSQL (price catalog, AI, health)
var dbFreePrefixes = []string{
	"/health", "/api/csrf-token", "/api/v1/prices", "/api/v1/marketplace/", "/api/v1/estimate/", "/api/v1/interior/", "/api/v1/ai/", "/api/v1/engineering/",
	"/api/v1/lidar/", "/api/v1/defect-scan", "/api/v1/analyze", "/api/v1/speech/", "/api/v1/analytics/visit", "/uploads/",
}

// requireDB answers 503 instead of panicking (nil *sql.DB) when the server runs without a database
// envInt — целое из переменной окружения (для нагрузочных тестов лимит сметы можно поднять)
func envInt(name string, def int) int {
	if v, err := strconv.Atoi(strings.TrimSpace(os.Getenv(name))); err == nil && v > 0 {
		return v
	}
	return def
}

func requireDB(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if database.DB == nil && strings.HasPrefix(r.URL.Path, "/api") && r.URL.Path != "/api" {
			free := false
			for _, p := range dbFreePrefixes {
				if strings.HasPrefix(r.URL.Path, p) {
					free = true
					break
				}
			}
			if !free {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusServiceUnavailable)
				_, _ = w.Write([]byte(`{"error":"База данных недоступна: задайте DATABASE_URL (PostgreSQL)"}`))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
