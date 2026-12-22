package middleware

import (
	"context"
	"crypto/hmac"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ContextKey type for request context values
type ContextKey string

const (
	ContextUserID ContextKey = "userID"
	ContextEmail  ContextKey = "email"
	ContextRole   ContextKey = "role"
	// ContextObserver — запрос пропущен как просмотр наблюдателем (см. ObserverMiddleware)
	ContextObserver ContextKey = "observer"
)

// ── ПАРОЛИ (PBKDF2-SHA256) ──
//
// Раньше пароль хранился как один проход SHA-256 с солью: украденную базу видеокарта перебирает
// миллиардами вариантов в секунду. PBKDF2 делает каждую попытку в сотни тысяч раз дороже.
// Старые записи «соль:хеш» принимаются и при первом удачном входе переписываются в новом виде.

const passwordRounds = 300_000

// HashPassword — «pbkdf2$число проходов$соль$хеш»
func HashPassword(password string) string {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	key, err := pbkdf2.Key(sha256.New, password, salt, passwordRounds, 32)
	if err != nil {
		log.Printf("[auth] pbkdf2: %v", err)
		return "" // пустой хеш ни одному паролю не соответствует
	}
	return fmt.Sprintf("pbkdf2$%d$%s$%s", passwordRounds, hex.EncodeToString(salt), hex.EncodeToString(key))
}

// CheckPassword сверяет пароль с записью нового или старого вида
func CheckPassword(password, storedHash string) bool {
	if strings.HasPrefix(storedHash, "pbkdf2$") {
		parts := strings.Split(storedHash, "$")
		if len(parts) != 4 {
			return false
		}
		rounds, err := strconv.Atoi(parts[1])
		salt, err2 := hex.DecodeString(parts[2])
		want, err3 := hex.DecodeString(parts[3])
		if err != nil || err2 != nil || err3 != nil || rounds < 1 || rounds > 5_000_000 || len(want) != 32 {
			return false
		}
		key, err := pbkdf2.Key(sha256.New, password, salt, rounds, len(want))
		return err == nil && hmac.Equal(key, want)
	}
	parts := strings.SplitN(storedHash, ":", 2)
	if len(parts) != 2 {
		return false
	}
	salt, err := hex.DecodeString(parts[0])
	if err != nil {
		return false
	}
	h := sha256.New()
	h.Write(salt)
	h.Write([]byte(password))
	return hmac.Equal([]byte(hex.EncodeToString(h.Sum(nil))), []byte(parts[1]))
}

// PasswordNeedsRehash — запись старого вида, её пора переписать
func PasswordNeedsRehash(storedHash string) bool {
	return !strings.HasPrefix(storedHash, fmt.Sprintf("pbkdf2$%d$", passwordRounds))
}

// ── CORS MIDDLEWARE (allowlist, not wildcard) ──

// isLocalOrigin: exact host match. The old prefix check ("http://localhost") also
// trusted http://localhost.evil.com, and any *.railway.app site was trusted too.
func isLocalOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	switch u.Scheme {
	case "http", "https", "capacitor", "ionic":
	default:
		return false
	}
	h := u.Hostname()
	return h == "localhost" || h == "127.0.0.1"
}

// CorsMiddleware handles CORS with an exact origin allowlist (+ localhost / Capacitor WebViews).
// Extra production origins come from CORS_ORIGINS (comma-separated).
func CorsMiddleware(allowedOrigins []string) func(http.Handler) http.Handler {
	allowed := map[string]bool{}
	for _, o := range allowedOrigins {
		allowed[strings.TrimRight(o, "/")] = true
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if origin != "" && (allowed[origin] || isLocalOrigin(origin)) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Request-ID, X-CSRF-Token, X-OpenAI-Key, X-OpenAI-Model")
			}
			w.Header().Add("Vary", "Origin")
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusOK)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// ── SECURITY HEADERS ──

func SecurityHeadersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "SAMEORIGIN")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

// ── BODY SIZE LIMIT ──

// BodyLimitMiddleware caps every request body (JSON decoders read without limits otherwise)
func BodyLimitMiddleware(maxBytes int64) func(http.Handler) http.Handler {
	return BodyLimitMiddlewareWith(maxBytes, nil)
}

// BodyLimitMiddlewareWith — общий предел тела запроса и отдельные пределы для точных адресов
// (например, загрузка видео). Адрес сравнивается целиком, без учёта завершающей косой черты.
func BodyLimitMiddlewareWith(maxBytes int64, perPath map[string]int64) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Body != nil {
				limit := maxBytes
				if v, ok := perPath[strings.TrimRight(r.URL.Path, "/")]; ok {
					limit = v
				}
				r.Body = http.MaxBytesReader(w, r.Body, limit)
			}
			next.ServeHTTP(w, r)
		})
	}
}

// ── RATE LIMIT (per client IP, fixed window) ──

type rateWindow struct {
	start time.Time
	count int
}

// clientIP — адрес клиента для лимитов. Заголовкам прокси верим, только если запрос пришёл
// от самого прокси (внутренний адрес: частная сеть, loopback, 100.64.0.0/10 — так подключается
// edge-прокси Railway). Порядок:
//  1. X-Real-IP — его ставит edge-прокси (Railway, nginx), клиентская копия перезаписывается;
//  2. последний адрес X-Forwarded-For — его дописывает ближайший прокси (первые клиент может подделать);
//  3. адрес соединения.
func clientIP(r *http.Request) string {
	remote := r.RemoteAddr
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		remote = host
	}
	ip := net.ParseIP(remote)
	if !trustAllProxies && (ip == nil || !(ip.IsPrivate() || ip.IsLoopback() || cgnat.Contains(ip))) {
		return remote
	}
	if xr := strings.TrimSpace(r.Header.Get("X-Real-IP")); xr != "" && net.ParseIP(xr) != nil {
		return xr
	}
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		if last := strings.TrimSpace(parts[len(parts)-1]); net.ParseIP(last) != nil {
			return last
		}
	}
	return remote
}

var cgnat = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

// ClientIP — безопасное извлечение IP-адреса клиента за edge-прокси.
func ClientIP(r *http.Request) string { return clientIP(r) }

// TRUST_PROXY_HEADERS=1 — доверять заголовкам прокси, даже если он подключается с публичного адреса.
var trustAllProxies = os.Getenv("TRUST_PROXY_HEADERS") == "1"

// RateLimit allows `limit` requests per `window` per client IP.
func RateLimit(limit int, window time.Duration, next http.HandlerFunc) http.HandlerFunc {
	var mu sync.Mutex
	hits := map[string]*rateWindow{}
	return func(w http.ResponseWriter, r *http.Request) {
		ip := clientIP(r)
		now := time.Now()
		mu.Lock()
		if len(hits) > 10000 { // drop stale windows
			for k, v := range hits {
				if now.Sub(v.start) > window {
					delete(hits, k)
				}
			}
		}
		rw := hits[ip]
		if rw == nil || now.Sub(rw.start) > window {
			rw = &rateWindow{start: now}
			hits[ip] = rw
		}
		rw.count++
		over := rw.count > limit
		mu.Unlock()
		if over {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Retry-After", fmt.Sprintf("%d", int(window.Seconds())))
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Слишком много запросов, попробуйте через минуту"})
			return
		}
		next(w, r)
	}
}

// ── ЗАЩИТА ОТ ПОДБОРА ПАРОЛЯ ──

// AttemptLimiter считает неудачные попытки по ключу (например, по email). Окно времени начинается
// с первой неудачи; после `limit` неудач ключ блокируется до конца окна, успешный вход счётчик сбрасывает.
type AttemptLimiter struct {
	mu     sync.Mutex
	limit  int
	window time.Duration
	hits   map[string]*rateWindow
}

func NewAttemptLimiter(limit int, window time.Duration) *AttemptLimiter {
	return &AttemptLimiter{limit: limit, window: window, hits: map[string]*rateWindow{}}
}

// Blocked сообщает, исчерпаны ли попытки, и сколько ждать до следующей.
func (a *AttemptLimiter) Blocked(key string) (bool, time.Duration) {
	a.mu.Lock()
	defer a.mu.Unlock()
	rw := a.hits[key]
	if rw == nil {
		return false, 0
	}
	left := a.window - time.Since(rw.start)
	if left <= 0 {
		delete(a.hits, key)
		return false, 0
	}
	return rw.count >= a.limit, left
}

// Fail записывает неудачную попытку.
func (a *AttemptLimiter) Fail(key string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	if len(a.hits) > 10000 { // забытые окна не копятся
		for k, v := range a.hits {
			if now.Sub(v.start) > a.window {
				delete(a.hits, k)
			}
		}
	}
	rw := a.hits[key]
	if rw == nil || now.Sub(rw.start) > a.window {
		rw = &rateWindow{start: now}
		a.hits[key] = rw
	}
	rw.count++
}

// Reset снимает счётчик после успешного входа.
func (a *AttemptLimiter) Reset(key string) {
	a.mu.Lock()
	delete(a.hits, key)
	a.mu.Unlock()
}

// ── LOGGER MIDDLEWARE ──

func LoggerMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("[Go-Backend] %s %s %s (%v)", r.Method, r.URL.Path, r.RemoteAddr, time.Since(start))
	})
}

// ── RECOVERY MIDDLEWARE ──

func RecoveryMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if err := recover(); err != nil {
				log.Printf("[Go-Backend Panic] %v", err)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "Internal Server Error"})
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// ── AUTH MIDDLEWARE ──

// AuthMiddleware validates JWT Bearer token and injects claims into context
func AuthMiddleware(secret string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Необходима авторизация"})
			return
		}
		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
		claims, err := ValidateJWT(tokenStr, secret)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Недействительный или истёкший токен"})
			return
		}
		ctx := context.WithValue(r.Context(), ContextUserID, claims.UserID)
		ctx = context.WithValue(ctx, ContextEmail, claims.Email)
		ctx = context.WithValue(ctx, ContextRole, claims.Role)
		next.ServeHTTP(w, r.WithContext(ctx))
	}
}

// OptionalAuthMiddleware injects claims when a valid Bearer token is present,
// but lets anonymous requests through (used where clients do not send tokens yet).
func OptionalAuthMiddleware(secret string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			if claims, err := ValidateJWT(strings.TrimPrefix(authHeader, "Bearer "), secret); err == nil {
				ctx := context.WithValue(r.Context(), ContextUserID, claims.UserID)
				ctx = context.WithValue(ctx, ContextEmail, claims.Email)
				ctx = context.WithValue(ctx, ContextRole, claims.Role)
				r = r.WithContext(ctx)
			}
		}
		next(w, r)
	}
}

// RoleMiddleware restricts access to specific roles
func RoleMiddleware(secret string, allowedRoles []string, next http.HandlerFunc) http.HandlerFunc {
	return AuthMiddleware(secret, func(w http.ResponseWriter, r *http.Request) {
		role, _ := r.Context().Value(ContextRole).(string)
		for _, ar := range allowedRoles {
			if ar == role {
				next.ServeHTTP(w, r)
				return
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Недостаточно прав"})
	})
}

// ObserverMiddleware — как RoleMiddleware, но наблюдателя пускает на чтение (GET и HEAD).
// Наблюдателем пользователя делает администратор; проверка идёт по базе при каждом запросе,
// поэтому снятый доступ закрывается сразу, а не когда истечёт сессия. Любая запись — 403.
func ObserverMiddleware(secret string, allowedRoles []string, isObserver func(userID string) bool, next http.HandlerFunc) http.HandlerFunc {
	return AuthMiddleware(secret, func(w http.ResponseWriter, r *http.Request) {
		role, _ := r.Context().Value(ContextRole).(string)
		for _, ar := range allowedRoles {
			if ar == role {
				next.ServeHTTP(w, r)
				return
			}
		}
		uid, _ := r.Context().Value(ContextUserID).(string)
		reading := r.Method == http.MethodGet || r.Method == http.MethodHead
		if uid != "" && isObserver != nil && isObserver(uid) {
			if reading {
				next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ContextObserver, true)))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "У вас только просмотр — изменения вносит администратор", "code": "read_only"})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Недостаточно прав"})
	})
}

// IsObserverRead — запрос пропущен как просмотр наблюдателем (только чтение)
func IsObserverRead(r *http.Request) bool {
	on, _ := r.Context().Value(ContextObserver).(bool)
	return on && (r.Method == http.MethodGet || r.Method == http.MethodHead)
}

// ── JWT ──

type JWTClaims struct {
	UserID string `json:"sub"`
	Role   string `json:"role"`
	Email  string `json:"email"`
	Exp    int64  `json:"exp"`
	Iat    int64  `json:"iat,omitempty"` // время выдачи; у токенов, выданных до 11.2026, его нет
}

// tokenLifetime — срок жизни сессии
const tokenLifetime = 24 * time.Hour

// ── ОТЗЫВ СЕССИЙ ПОСЛЕ СМЕНЫ ПАРОЛЯ ──
// После смены пароля все токены, выданные раньше, перестают приниматься: иначе тот, кто успел
// войти со старым паролем, оставался бы в аккаунте ещё до суток.
var (
	revokedMu     sync.RWMutex
	revokedBefore = map[string]int64{} // id пользователя → время смены пароля (unix)
)

// RevokeTokensIssuedBefore отзывает токены пользователя, выданные раньше момента unixTime.
// Вызывается при смене пароля и при запуске сервера (значения хранятся в базе).
func RevokeTokensIssuedBefore(userID string, unixTime int64) {
	if userID == "" || unixTime <= 0 {
		return
	}
	revokedMu.Lock()
	if unixTime > revokedBefore[userID] {
		revokedBefore[userID] = unixTime
	}
	revokedMu.Unlock()
}

func tokenRevoked(c *JWTClaims) bool {
	issued := c.Iat
	if issued == 0 {
		issued = c.Exp - int64(tokenLifetime.Seconds())
	}
	revokedMu.RLock()
	cut, ok := revokedBefore[c.UserID]
	revokedMu.RUnlock()
	return ok && issued < cut
}

func GenerateJWT(userID, email, role, secret string) (string, error) {
	return GenerateJWTUntil(userID, email, role, secret, time.Now().Add(tokenLifetime).Unix())
}

// GenerateJWTUntil выдаёт сессию, которая заканчивается в момент exp (unix), но не позже обычного срока.
// Нужна при передаче входа между адресами сайта: новая сессия живёт не дольше той, от которой получена,
// поэтому передача не продлевает вход без пароля.
func GenerateJWTUntil(userID, email, role, secret string, exp int64) (string, error) {
	now := time.Now()
	if limit := now.Add(tokenLifetime).Unix(); exp > limit {
		exp = limit
	}
	if exp <= now.Unix() {
		return "", fmt.Errorf("session already expired")
	}
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
	claims := JWTClaims{
		UserID: userID,
		Role:   role,
		Email:  email,
		Exp:    exp,
		Iat:    now.Unix(),
	}
	claimsBytes, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	payload := base64.RawURLEncoding.EncodeToString(claimsBytes)
	unsignedToken := fmt.Sprintf("%s.%s", header, payload)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(unsignedToken))
	signature := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return fmt.Sprintf("%s.%s", unsignedToken, signature), nil
}

func ValidateJWT(tokenStr, secret string) (*JWTClaims, error) {
	parts := strings.Split(tokenStr, ".")
	if len(parts) != 3 {
		return nil, fmt.Errorf("invalid token structure")
	}
	unsignedToken := fmt.Sprintf("%s.%s", parts[0], parts[1])
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(unsignedToken))
	expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	// Сравнение за постоянное время: по времени ответа нельзя подобрать подпись по символу
	if !hmac.Equal([]byte(parts[2]), []byte(expectedSig)) {
		return nil, fmt.Errorf("invalid signature")
	}
	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, err
	}
	var claims JWTClaims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, err
	}
	if claims.Exp < time.Now().Unix() {
		return nil, fmt.Errorf("token expired")
	}
	if tokenRevoked(&claims) {
		return nil, fmt.Errorf("token revoked: password changed")
	}
	return &claims, nil
}
