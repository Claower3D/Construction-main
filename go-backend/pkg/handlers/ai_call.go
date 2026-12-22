package handlers

import (
	"bytes"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"
)

// aiOverloaded — ответы, при которых есть смысл спросить другую модель того же сервиса:
// модель перегружена, временно сломана или её у сервиса нет.
func aiOverloaded(status int) bool {
	switch status {
	case http.StatusInternalServerError, http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusNotFound, 529:
		return true
	}
	return false
}

// postAI отправляет запрос chat/completions; если модель перегружена или недоступна, пробует запасные.
// Возвращает первый успешный ответ, иначе — ответ последней попытки. Тело ответа закрывает вызывающий.
func postAI(client *http.Client, base *http.Request, apiKey string, payload map[string]interface{}) (*http.Response, error) {
	send := func(model interface{}) (*http.Response, error) {
		p := make(map[string]interface{}, len(payload))
		for k, v := range payload {
			p[k] = v
		}
		p["model"] = model
		body, err := json.Marshal(p)
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequest(http.MethodPost, aiBaseURLFor(apiKey)+"/chat/completions", bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		if base != nil {
			req = req.WithContext(base.Context())
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+apiKey)
		return client.Do(req)
	}
	resp, err := send(payload["model"])
	if err != nil || !aiOverloaded(resp.StatusCode) {
		return resp, err
	}
	for _, model := range aiFallbackModels(apiKey) {
		if model == payload["model"] {
			continue
		}
		log.Printf("ai: модель %v ответила %d, пробуем %s", payload["model"], resp.StatusCode, model)
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		resp.Body.Close()
		resp, err = send(model)
		if err != nil || !aiOverloaded(resp.StatusCode) {
			return resp, err
		}
	}
	return resp, err
}

// aiJSONObject вырезает JSON-объект из ответа модели: многие заворачивают его в ```json … ```.
func aiJSONObject(s string) string {
	a, b := strings.Index(s, "{"), strings.LastIndex(s, "}")
	if a < 0 || b <= a {
		return ""
	}
	return s[a : b+1]
}
