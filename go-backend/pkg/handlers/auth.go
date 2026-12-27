package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"qazgost-ai/backend/pkg/config"
	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/middleware"
	"qazgost-ai/backend/pkg/models"
)

type AuthHandler struct {
	cfg *config.Config
}

func NewAuthHandler(cfg *config.Config) *AuthHandler {
	return &AuthHandler{cfg: cfg}
}

// loginFailures: не больше 10 неверных паролей на один email за 10 минут с одного адреса. Раньше счёт шёл
// только по email, и кто угодно мог десятью попытками закрыть вход хозяину аккаунта.
// loginFailuresAll — общий предел на email со всех адресов: он останавливает подбор с многих устройств,
// а хозяина не задевает, пока не набралось 100 неверных попыток.
var (
	loginFailures    = middleware.NewAttemptLimiter(10, 10*time.Minute)
	loginFailuresAll = middleware.NewAttemptLimiter(100, 10*time.Minute)
)

func loginKey(r *http.Request, email string) string { return email + "|" + middleware.ClientIP(r) }

func loginBlocked(r *http.Request, email string) (bool, time.Duration) {
	if blocked, wait := loginFailures.Blocked(loginKey(r, email)); blocked {
		return true, wait
	}
	return loginFailuresAll.Blocked(email)
}

func loginFailed(r *http.Request, email string) {
	loginFailures.Fail(loginKey(r, email))
	loginFailuresAll.Fail(email)
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Email == "" {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Неверный формат запроса"})
		return
	}

	if req.Password == "" {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Пароль обязателен"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if len(email) > 254 || len(req.Password) > 1024 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Неверный формат запроса"})
		return
	}

	if blocked, wait := loginBlocked(r, email); blocked {
		minutes := int(wait.Minutes()) + 1
		w.Header().Set("Retry-After", fmt.Sprintf("%d", int(wait.Seconds())+1))
		w.WriteHeader(http.StatusTooManyRequests)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": fmt.Sprintf("Слишком много неверных попыток входа. Попробуйте через %d мин.", minutes)})
		return
	}

	user, err := database.GetUserByEmail(email)
	if err != nil {
		loginFailed(r, email)
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Неверный email или пароль"})
		return
	}

	if user.PasswordHash == "" && database.IsInvitedWithoutPassword(user.ID) {
		// Аккаунт завёл администратор: пароля ещё нет, его задаёт сам человек при первом входе
		if msg := h.claimInvited(user, req.Password); msg != "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": msg, "code": "first_sign_in"})
			return
		}
	} else if !middleware.CheckPassword(req.Password, user.PasswordHash) {
		loginFailed(r, email)
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Неверный email или пароль"})
		return
	}
	loginFailures.Reset(loginKey(r, email))
	if user.PasswordHash != "" && middleware.PasswordNeedsRehash(user.PasswordHash) {
		database.UpgradePasswordHash(user.ID, user.PasswordHash, middleware.HashPassword(req.Password))
	}

	// Один аккаунт может быть открыт на нескольких устройствах и доменах сразу: новый вход прежние сессии
	// не закрывает. Сессии закрываются только при смене пароля или роли. Входы администратора пишем в журнал.
	if user.Role == "admin" {
		database.AddAudit(user.ID, user.Email, "admin_sign_in", user.ID, "вход администратора")
	}

	token, err := middleware.GenerateJWT(user.ID, user.Email, user.Role, h.cfg.JwtSecret)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Ошибка генерации токена"})
		return
	}

	user.Token = token
	user.Observer = database.IsObserver(user.ID)
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"message": "Успешный вход",
		"token":   token,
		"user":    user,
	})
}

// teamAccounts — именные логины сотрудников. Роли здесь только те, что доступны при обычной
// регистрации (не менеджер и не администратор): запись закрепляет имя и роль, но не даёт лишних прав.
var teamAccounts = map[string]struct{ Name, Role string }{
	"askhat.engineer@qazgost.kz":    {Name: "Асхат (ПТО)", Role: "engineer"},
	"saken@qazgost.kz":              {Name: "Сакен", Role: "engineer"},
	"maxim.engineer@qazgost.kz":     {Name: "Инженер Максим", Role: "engineer"},
	"vladimir.master@qazgost.kz":    {Name: "Мастер Владимир", Role: "executor"},
	"danil.master@qazgost.kz":       {Name: "Мастер Данил", Role: "executor"},
	"radion.manipulator@qazgost.kz": {Name: "Радион (Манипулятор)", Role: "executor"},
}

func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	var req struct {
		Email             string  `json:"email"`
		Password          string  `json:"password"`
		Name              string  `json:"name"`
		FullName          string  `json:"fullName"`
		Role              string  `json:"role"`
		Phone             string  `json:"phone"`
		City              string  `json:"city"`
		Company           string  `json:"company"`
		HasEquipment      bool    `json:"hasEquipment"`
		EquipmentName     string  `json:"equipmentName"`
		EquipmentCategory string  `json:"equipmentCategory"`
		PricePerDay       float64 `json:"pricePerDay"`
		PricePerHour      float64 `json:"pricePerHour"`
		PlateNumber       string  `json:"plateNumber"`
		Capacity          string  `json:"capacity"`
		EquipmentImage    string  `json:"equipmentImage"`
		// Согласия из формы регистрации
		AcceptTerms    bool   `json:"acceptTerms"`
		AcceptPrivacy  bool   `json:"acceptPrivacy"`
		MarketingOptIn bool   `json:"marketingOptIn"`
		ConsentVersion string `json:"consentVersion"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Email == "" {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Неверные данные регистрации"})
		return
	}

	if req.Password == "" || len(req.Password) < 6 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Пароль должен быть не менее 6 символов"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	// Мобильные приложения дописывают к логину «@qazgost.kz», поэтому проверка мягкая:
	// нужен знак «@» с непустыми частями по обе стороны. Строгая проверка адреса — на форме сайта.
	if at := strings.LastIndex(email, "@"); at <= 0 || at == len(email)-1 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Укажите email в формате name@example.kz"})
		return
	}
	if len(req.Password) > 1024 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Слишком длинный пароль"})
		return
	}

	if existing, err := database.GetUserByEmail(email); err == nil {
		if existing.PasswordHash == "" && database.IsInvitedWithoutPassword(existing.ID) {
			// Работника завёл администратор — регистрация с этим логином просто задаёт ему пароль
			if msg := h.claimInvited(existing, req.Password); msg != "" {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": msg, "code": "first_sign_in"})
				return
			}
			token, err := middleware.GenerateJWT(existing.ID, existing.Email, existing.Role, h.cfg.JwtSecret)
			if err != nil {
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "Ошибка генерации токена"})
				return
			}
			existing.Token = token
			w.WriteHeader(http.StatusOK)
			existing.Observer = database.IsObserver(existing.ID)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"message": "Пароль задан, вход выполнен", "token": token, "user": existing})
			return
		}
		w.WriteHeader(http.StatusConflict)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Пользователь с таким email уже существует"})
		return
	}

	// The web form sends "fullName", the API used to read only "name" → names were saved empty
	if strings.TrimSpace(req.Name) == "" {
		req.Name = req.FullName
	}
	req.Name = strings.TrimSpace(req.Name)
	if len([]rune(req.Name)) > 200 || len(req.Phone) > 50 || len(req.City) > 100 || len(req.Company) > 300 || len(email) > 254 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Слишком длинные поля регистрации"})
		return
	}

	// Телефон: храним в едином виде +7XXXXXXXXXX
	if strings.TrimSpace(req.Phone) != "" {
		phone, ok := NormalizeKzPhone(req.Phone)
		if !ok {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Неверный номер телефона: нужен формат +7 и 10 цифр"})
			return
		}
		req.Phone = phone
	}

	// Новая форма регистрации передаёт версию документов — тогда согласия обязательны.
	// Старые мобильные приложения версию не передают: регистрируем, но без отметки согласия.
	req.ConsentVersion = strings.TrimSpace(req.ConsentVersion)
	if len(req.ConsentVersion) > 32 {
		req.ConsentVersion = req.ConsentVersion[:32]
	}
	if req.ConsentVersion != "" {
		if !req.AcceptTerms || !req.AcceptPrivacy {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Чтобы зарегистрироваться, примите пользовательское соглашение и дайте согласие на обработку персональных данных"})
			return
		}
		if req.Phone == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Укажите номер телефона"})
			return
		}
	}

	// Only known self-service roles; admin/manager (and anything unknown) become customer
	role := req.Role
	switch role {
	case "customer", "executor", "engineer", "company":
	default:
		role = "customer"
	}

	// Именные аккаунты команды: имя и роль задаются логином, пароль человек выбирает сам при первом входе
	if t, ok := teamAccounts[email]; ok {
		req.Name = t.Name
		role = t.Role
	}

	user := &models.User{
		ID:           fmt.Sprintf("u_%d", time.Now().UnixNano()),
		Email:        email,
		Name:         req.Name,
		PasswordHash: middleware.HashPassword(req.Password),
		Role:         role,
		Phone:        req.Phone,
		City:         req.City,
		Company:      req.Company,
		CreatedAt:    time.Now(),
	}
	if req.ConsentVersion != "" {
		now := user.CreatedAt
		user.ConsentVersion = req.ConsentVersion
		user.TermsAcceptedAt = &now
		user.PrivacyAcceptedAt = &now
		if req.MarketingOptIn {
			user.MarketingOptIn = true
			user.MarketingOptInAt = &now
		}
	}

	if err := database.CreateUser(user); err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Ошибка создания пользователя"})
		return
	}
	if _, ok := teamAccounts[email]; ok { // своих сотрудников подтверждать не нужно
		_ = database.GrantWorkAccess(user.ID)
	}

	// If executor registered with equipment, automatically add equipment to marketplace
	if req.HasEquipment || req.EquipmentName != "" || (req.Role == "executor" && req.EquipmentCategory != "") {
		eqName := req.EquipmentName
		if eqName == "" {
			eqName = fmt.Sprintf("Спецтехника (%s)", req.Name)
		}
		eqCategory := req.EquipmentCategory
		if eqCategory == "" {
			eqCategory = "Землеройная техника"
		}
		priceDay := req.PricePerDay
		if priceDay <= 0 {
			priceDay = 95000
		}
		priceHour := req.PricePerHour
		if priceHour <= 0 {
			priceHour = 12000
		}
		img := strings.TrimSpace(req.EquipmentImage)
		if !strings.HasPrefix(img, "/uploads/") && !strings.HasPrefix(img, "https://") {
			img = "" // the marketplace shows a placeholder by category
		}
		city := req.City
		if city == "" {
			city = "Алматы"
		}

		eq := &models.Equipment{
			ID:           fmt.Sprintf("eq_%d", time.Now().UnixNano()),
			Name:         eqName,
			Category:     eqCategory,
			PricePerDay:  priceDay,
			PricePerHour: priceHour,
			City:         city,
			Status:       "Доступен",
			Image:        img,
			OwnerID:      user.ID,
			OwnerName:    user.Name,
			OwnerPhone:   user.Phone,
			PlateNumber:  req.PlateNumber,
			Capacity:     req.Capacity,
			WithOperator: true,
			Delivery:     true,
		}
		_ = database.AddEquipment(eq)
	}

	token, _ := middleware.GenerateJWT(user.ID, user.Email, user.Role, h.cfg.JwtSecret)
	user.Token = token

	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"message": "Регистрация завершена",
		"token":   token,
		"user":    user,
	})
}

// weakPasswords — пароли, которые нельзя поставить: служебные пароли по умолчанию (они записаны
// в открытом коде проекта) и самые частые сочетания.
var weakPasswords = map[string]bool{
	"admin123": true, "manager123": true, "engineer123": true, "customer123": true, "executor123": true,
	"12345678": true, "123456789": true, "1234567890": true, "87654321": true, "11111111": true, "00000000": true,
	"password": true, "password1": true, "password123": true, "qwerty123": true, "qwertyui": true, "qwerty12345": true,
	"qazgost123": true, "qazgost2026": true, "пароль123": true,
}

// passwordProblem — почему пароль не годится ("" — годится)
func passwordProblem(pass, email string) string {
	switch {
	case len([]rune(pass)) < 8:
		return "пароль должен быть не короче 8 символов"
	case len(pass) > 1024:
		return "слишком длинный пароль"
	case weakPasswords[strings.ToLower(pass)] || strings.EqualFold(pass, email) || strings.EqualFold(pass, strings.SplitN(email, "@", 2)[0]):
		return "этот пароль слишком простой или общеизвестный"
	}
	return ""
}

// claimInvited задаёт пароль аккаунту, который завёл администратор. Возвращает текст ошибки или "".
func (h *AuthHandler) claimInvited(user *models.User, password string) string {
	if msg := passwordProblem(password, strings.ToLower(user.Email)); msg != "" {
		return "Это ваш первый вход: придумайте свой пароль и введите его — " + msg + "."
	}
	hash := middleware.HashPassword(password)
	if err := database.UpdateUserPassword(user.ID, hash, time.Now().Unix()-1); err != nil {
		return "Не удалось сохранить пароль, попробуйте ещё раз."
	}
	user.PasswordHash = hash
	database.AddAudit(user.ID, user.Email, "first_sign_in", user.ID, "пароль задан при первом входе")
	return ""
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

// ChangePassword меняет пароль вошедшего пользователя. Нужен текущий пароль; после смены все
// прежние сессии отзываются, а в ответе приходит новый токен для этого устройства.
func (h *AuthHandler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
		return
	}
	uid, _ := currentUser(r)
	user, err := database.GetUserByID(uid)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "Пользователь не найден")
		return
	}
	var req ChangePasswordRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Неверный формат запроса")
		return
	}
	email := strings.ToLower(strings.TrimSpace(user.Email))
	if blocked, wait := loginBlocked(r, email); blocked {
		w.Header().Set("Retry-After", fmt.Sprintf("%d", int(wait.Seconds())+1))
		writeError(w, http.StatusTooManyRequests, fmt.Sprintf("Слишком много неверных попыток. Попробуйте через %d мин.", int(wait.Minutes())+1))
		return
	}

	newPass := req.NewPassword
	switch {
	case len([]rune(newPass)) < 8:
		writeError(w, http.StatusBadRequest, "Новый пароль должен быть не короче 8 символов")
		return
	case len(newPass) > 1024:
		writeError(w, http.StatusBadRequest, "Слишком длинный пароль")
		return
	case weakPasswords[strings.ToLower(newPass)] || strings.EqualFold(newPass, email) || strings.EqualFold(newPass, strings.SplitN(email, "@", 2)[0]):
		writeError(w, http.StatusBadRequest, "Этот пароль слишком простой или общеизвестный. Придумайте другой")
		return
	}
	if !middleware.CheckPassword(req.CurrentPassword, user.PasswordHash) {
		loginFailed(r, email)
		writeError(w, http.StatusUnauthorized, "Текущий пароль указан неверно")
		return
	}
	if newPass == req.CurrentPassword {
		writeError(w, http.StatusBadRequest, "Новый пароль совпадает с текущим")
		return
	}

	// Отзываем токены, выданные раньше этой секунды. Новый токен выдаётся в ту же секунду
	// или позже — под отзыв он не попадает (отзываются только выданные строго раньше).
	changedAt := time.Now().Unix()
	if err := database.UpdateUserPassword(user.ID, middleware.HashPassword(newPass), changedAt); err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось сохранить пароль")
		return
	}
	middleware.RevokeTokensIssuedBefore(user.ID, changedAt)
	loginFailures.Reset(loginKey(r, email))
	token, err := middleware.GenerateJWT(user.ID, user.Email, user.Role, h.cfg.JwtSecret)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Пароль изменён, но выдать новую сессию не удалось — войдите с новым паролем")
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "token": token})
}

func (h *AuthHandler) GetMe(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	authHeader := r.Header.Get("Authorization")
	if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Необходима авторизация"})
		return
	}

	tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
	claims, err := middleware.ValidateJWT(tokenStr, h.cfg.JwtSecret)
	if err != nil {
		w.WriteHeader(http.StatusUnauthorized)
		body := map[string]string{"error": "Сессия истекла"}
		if strings.Contains(err.Error(), "revoked") {
			body = map[string]string{"error": "Сессия закрыта: пароль или права аккаунта изменились", "code": "session_revoked"}
		}
		_ = json.NewEncoder(w).Encode(body)
		return
	}

	currentUser, err := database.GetUserByID(claims.UserID)
	if err != nil {
		// A validly signed token for a user that does not exist (deleted, or forged) is not a session
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Пользователь не найден"})
		return
	}

	currentUser.Observer = database.IsObserver(currentUser.ID)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"user": currentUser,
	})
}

// NormalizeKzPhone приводит номер к виду +7XXXXXXXXXX. Принимает «8 701…», «+7 (701) …», «7701…».
func NormalizeKzPhone(raw string) (string, bool) {
	digits := make([]byte, 0, 16)
	for i := 0; i < len(raw); i++ {
		if c := raw[i]; c >= '0' && c <= '9' {
			digits = append(digits, c)
		}
	}
	if len(digits) == 11 && digits[0] == '8' {
		digits[0] = '7'
	}
	if len(digits) == 10 {
		digits = append([]byte{'7'}, digits...)
	}
	if len(digits) != 11 || digits[0] != '7' {
		return "", false
	}
	return "+" + string(digits), true
}
