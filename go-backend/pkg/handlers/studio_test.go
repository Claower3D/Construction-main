package handlers

import (
	"strings"
	"testing"
)

func TestStudioPayloadError(t *testing.T) {
	ok := []string{`{}`, ` {"v":1,"sessions":[{"id":"s1"}]} `}
	for _, s := range ok {
		if msg := studioPayloadError([]byte(s)); msg != "" {
			t.Errorf("%q: ожидали пусто, получили %q", s, msg)
		}
	}
	bad := []string{``, `   `, `[]`, `"строка"`, `{"v":`, `null`}
	for _, s := range bad {
		if studioPayloadError([]byte(s)) == "" {
			t.Errorf("%q: должно быть отклонено", s)
		}
	}
	big := `{"x":"` + strings.Repeat("a", studioMaxBytes) + `"}`
	if !strings.Contains(studioPayloadError([]byte(big)), "1 МБ") {
		t.Error("большой документ должен отклоняться с понятной причиной")
	}
}
