package handlers

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"qazgost-ai/backend/pkg/services"
)

// InteriorBodyLimit — предел тела запроса: одно фото комнаты, уже уменьшенное в браузере.
const InteriorBodyLimit = 6 << 20

// InteriorRedesign — /api/v1/interior/redesign.
// GET: подключена ли генерация по фото и сколько картинок осталось на сегодня.
// POST {image: "data:image/jpeg;base64,…", room, style}: комната с фото в выбранном стиле.
func InteriorRedesign(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, map[string]interface{}{"enabled": services.InteriorEnabled(), "left": services.InteriorLeft()})
	case http.MethodPost:
		var req struct {
			Image string `json:"image"`
			Room  string `json:"room"`
			Style string `json:"style"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, InteriorBodyLimit)).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "Фото слишком большое или запрос повреждён")
			return
		}
		i := strings.Index(req.Image, ";base64,")
		if !strings.HasPrefix(req.Image, "data:image/") || i < 0 {
			writeError(w, http.StatusBadRequest, "Нужно фото комнаты")
			return
		}
		photo, err := base64.StdEncoding.DecodeString(req.Image[i+8:])
		if err != nil {
			writeError(w, http.StatusBadRequest, "Фото не читается")
			return
		}
		img, mime, err := services.InteriorRedesign(r.Context(), photo, req.Room, req.Style)
		switch {
		case errors.Is(err, services.ErrInteriorOff):
			writeError(w, http.StatusServiceUnavailable, "Генерация по фото пока не подключена")
		case errors.Is(err, services.ErrInteriorLimit):
			writeError(w, http.StatusTooManyRequests, "Бесплатные картинки на сегодня закончились — запас обновится в 05:00 по Астане")
		case errors.Is(err, services.ErrInteriorPhoto):
			writeError(w, http.StatusBadRequest, "Фото не читается — попробуйте другой снимок (JPEG или PNG)")
		case err != nil:
			log.Printf("interior redesign: %v", err)
			writeError(w, http.StatusBadGateway, "Сервис картинок не ответил — попробуйте ещё раз через минуту")
		default:
			writeJSON(w, http.StatusOK, map[string]interface{}{"image": "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(img), "left": services.InteriorLeft()})
		}
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}
