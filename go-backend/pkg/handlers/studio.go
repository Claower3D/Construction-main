package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"qazgost-ai/backend/pkg/database"
)

// StudioHandler — хранилище кабинета аналитика «Студия» (планер, задачи, календарь, команда).
// GET  /api/v1/studio/doc → { version, data, updatedBy, updatedAt }; version 0 — документа ещё нет.
// PUT  /api/v1/studio/doc { version, data } → { version }; 409 — документ успели изменить, в ответе свежая копия.
type StudioHandler struct{}

func NewStudioHandler() *StudioHandler { return &StudioHandler{} }

const (
	studioDocID    = "main"
	studioMaxBytes = 1 << 20 // 1 МБ: тысячи сессий и задач
)

// studioPayloadError — понятная причина, почему документ нельзя сохранить; "" — можно
func studioPayloadError(data []byte) string {
	trimmed := bytes.TrimSpace(data)
	switch {
	case len(trimmed) == 0:
		return "Пустой документ"
	case len(trimmed) > studioMaxBytes:
		return "Документ больше 1 МБ: удалите старые сессии и задачи"
	case trimmed[0] != '{' || !json.Valid(trimmed):
		return "Документ должен быть объектом JSON"
	}
	return ""
}

func (h *StudioHandler) Doc(w http.ResponseWriter, r *http.Request) {
	docID := studioDocID
	if uid, role := currentUser(r); role == "tester" { // у тестировщика свой планер, общий он не трогает
		docID = "tester_" + uid
	}
	switch r.Method {
	case http.MethodGet:
		d, err := database.GetStudioDoc(docID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Не удалось прочитать данные кабинета")
			return
		}
		if d == nil {
			writeJSON(w, http.StatusOK, map[string]interface{}{"version": 0, "data": nil})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"version": d.Version, "data": json.RawMessage(d.Data), "updatedBy": d.UpdatedBy, "updatedAt": d.UpdatedAt})
	case http.MethodPut:
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, studioMaxBytes+4096))
		if err != nil {
			writeError(w, http.StatusRequestEntityTooLarge, "Документ больше 1 МБ: удалите старые сессии и задачи")
			return
		}
		var in struct {
			Version int             `json:"version"`
			Data    json.RawMessage `json:"data"`
		}
		if json.Unmarshal(raw, &in) != nil || in.Version < 0 {
			writeError(w, http.StatusBadRequest, "Неверный запрос")
			return
		}
		if msg := studioPayloadError(in.Data); msg != "" {
			writeError(w, http.StatusBadRequest, msg)
			return
		}
		userID, _ := currentUser(r)
		v, err := database.SaveStudioDoc(docID, bytes.TrimSpace(in.Data), in.Version, userID)
		if errors.Is(err, database.ErrVersionConflict) {
			out := map[string]interface{}{"error": "Данные успели изменить с другого устройства", "version": 0, "data": nil}
			if d, e := database.GetStudioDoc(docID); e == nil && d != nil {
				out["version"], out["data"] = d.Version, json.RawMessage(d.Data)
			}
			writeJSON(w, http.StatusConflict, out)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Не удалось сохранить данные кабинета")
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"version": v})
	default:
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
	}
}
