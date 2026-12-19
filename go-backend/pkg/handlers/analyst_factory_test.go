package handlers

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestBuildFactoryHidesPersonalData(t *testing.T) {
	p := vipProject{
		Name: "Завод", Address: "Караганда", Budget: 1000, RestDay: 0,
		Client:     vipParty{Name: "Заказчик", BIN: "111122223333", Account: "KZ00CLIENTACCOUNT", Phone: "+7 700 000 00 01", Signer: "Подписант Заказчика"},
		Contractor: vipParty{Name: "Подрядчик", IIN: "990101300123", Bank: "Банк Секрет", BIK: "SECRETBIK"},
		Invoice:    vipInvoice{Number: "INV-777", Amount: 55},
		Staff: []vipPerson{
			{ID: "p1", Name: "Иванов Иван", Role: "сварщик", IIN: "850505400555", Phone: "+7 701 111 22 33", Note: "личная заметка"},
			{ID: "p2", Name: "Петров Пётр", IIN: "860606500666"},
		},
		Equipment: []vipMachine{{ID: "m1", Name: "Автокран", Plate: "123ABC09", DriverID: "p2"}},
		Brigades:  []vipBrigade{{ID: "b1", Name: "Сварщики", Members: []string{"p1", "p2", "нет-такого"}, Equipment: []string{"m1"}}},
		Companies: []vipCompany{{ID: "own", Name: "ИП QAZGOST", Color: "#f6c667"}},
		Docs: []vipFile{
			{ID: "d1", Title: "Смета", Kind: "смета", URL: "/uploads/vip/aaaaaaaaaaaaaaaaaaaaaaaa.pdf", Name: "smeta.pdf", Size: 100, Date: "2026-12-01", AddedAt: "2026-12-01T10:00:00Z", AddedBy: "Админ"},
		},
		Works: []vipWork{
			{ID: "w1", Title: "Монтаж ферм", Place: "Раздел А", Start: "2026-12-10", End: "2026-12-20", Status: "progress", BrigadeID: "b1", Company: "own", Cost: 500, Paid: 200,
				Media: []vipMedia{
					{ID: "f1", Kind: "photo", URL: "/uploads/vip/bbbbbbbbbbbbbbbbbbbbbbbb.jpg", Name: "a.jpg", Size: 10, Date: "2026-12-15", AddedAt: "2026-12-15T09:00:00Z"},
					{ID: "f2", Kind: "video", URL: "/uploads/vip/cccccccccccccccccccccccc.mp4", Name: "b.mp4", Size: 20, Date: "2026-12-16"},
				}},
			{ID: "w2", Title: "Покраска", Start: "2026-12-21", End: "2026-12-22", Status: "plan", Check: "уточнить цвет"},
		},
	}
	v := buildFactory("vip1", "Завод Qaragandy Power Silicon", "2026-12-19T00:00:00Z", p)

	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	out := string(raw)
	for _, secret := range []string{"850505400555", "860606500666", "990101300123", "111122223333", "KZ00CLIENTACCOUNT", "+7 701 111 22 33", "+7 700 000 00 01", "SECRETBIK", "Банк Секрет", "INV-777", "личная заметка", "Подписант Заказчика"} {
		if strings.Contains(out, secret) {
			t.Errorf("в ответ попало то, что аналитику видеть не положено: %q", secret)
		}
	}

	if len(v.Brigades) != 1 || v.Brigades[0].People != 3 {
		t.Fatalf("бригада: %+v", v.Brigades)
	}
	if got := strings.Join(v.Brigades[0].Members, "; "); got != "Иванов Иван — сварщик; Петров Пётр" {
		t.Errorf("состав бригады: %q", got)
	}
	if got := strings.Join(v.Brigades[0].Equipment, "; "); got != "Автокран · 123ABC09" {
		t.Errorf("техника бригады: %q", got)
	}
	if len(v.Works) != 2 || v.Works[0].Photos != 1 || v.Works[0].Videos != 1 || v.Works[1].Check != "уточнить цвет" {
		t.Errorf("работы: %+v", v.Works)
	}
	if v.Staff != 2 || v.Machines != 1 || v.FilesAll != 3 {
		t.Errorf("счётчики: люди %d, техника %d, файлы %d", v.Staff, v.Machines, v.FilesAll)
	}
	// свежие первыми: видео без времени загрузки встаёт по дате съёмки (16.12), затем фото (15.12), затем смета (01.12)
	order := []string{}
	for _, f := range v.Files {
		order = append(order, f.Name)
	}
	if got := strings.Join(order, ","); got != "b.mp4,a.jpg,smeta.pdf" {
		t.Errorf("порядок файлов: %s", got)
	}
	if v.Files[0].Work != "Монтаж ферм" || v.Files[2].Type != "doc" {
		t.Errorf("файлы: %+v", v.Files)
	}
}

func TestBuildFactoryEmptyProject(t *testing.T) {
	v := buildFactory("x", "", "", vipProject{Name: "Пустой"})
	raw, _ := json.Marshal(v)
	out := string(raw)
	if v.Name != "Пустой" {
		t.Errorf("имя берётся из документа: %q", v.Name)
	}
	for _, key := range []string{`"companies":[]`, `"brigades":[]`, `"works":[]`, `"files":[]`} {
		if !strings.Contains(out, key) {
			t.Errorf("ожидали %s в %s", key, out)
		}
	}
	// файлов больше предела — отдаём свежие, но говорим, сколько всего
	p := vipProject{}
	for i := 0; i < factoryFilesLimit+5; i++ {
		p.Docs = append(p.Docs, vipFile{Name: "f", Date: "2026-01-01"})
	}
	v = buildFactory("x", "y", "", p)
	if len(v.Files) != factoryFilesLimit || v.FilesAll != factoryFilesLimit+5 {
		t.Errorf("предел файлов: %d из %d", len(v.Files), v.FilesAll)
	}
}

func TestApplyFactoryMoves(t *testing.T) {
	src := []byte(`{"name":"Завод","secret":{"iin":"1"},"works":[{"id":"w1","title":"Фермы","start":"2026-12-10","end":"2026-12-20","status":"progress","custom":7},{"id":"w2","title":"Кровля","start":"2026-12-22","end":"2026-12-30"}]}`)
	out, changed, msg := applyFactoryMoves(src, []factoryMove{{ID: "w1", Start: "2026-12-12", End: "2026-12-22"}, {ID: "w2", Start: "2026-12-22", End: "2026-12-30"}})
	if msg != "" || len(changed) != 1 || changed[0] != "Фермы: 2026-12-10–2026-12-20 → 2026-12-12–2026-12-22" {
		t.Fatalf("msg=%q changed=%v", msg, changed)
	}
	var doc map[string]any
	if err := json.Unmarshal(out, &doc); err != nil {
		t.Fatal(err)
	}
	w1 := doc["works"].([]any)[0].(map[string]any)
	if w1["start"] != "2026-12-12" || w1["end"] != "2026-12-22" || w1["status"] != "progress" || w1["custom"].(float64) != 7 || doc["secret"] == nil {
		t.Errorf("остальные поля должны остаться: %v", doc)
	}
	for _, bad := range [][]factoryMove{
		{},
		{{ID: "w1", Start: "2026-12-22", End: "2026-12-12"}},
		{{ID: "w1", Start: "2026-13-40", End: "2026-13-41"}},
		{{ID: "нет", Start: "2026-12-01", End: "2026-12-02"}},
		{{ID: "w9", Start: "2026-12-01", End: "2026-12-02"}},
	} {
		if _, _, msg := applyFactoryMoves(src, bad); msg == "" {
			t.Errorf("должно быть отклонено: %+v", bad)
		}
	}
}
