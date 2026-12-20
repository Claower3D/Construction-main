package handlers

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"reflect"
	"strings"

	"bufio"
	"encoding/csv"
	"qazgost-ai/backend/pkg/services"
	"strconv"
	"sync"
)

// SmetaHandler — расчёт сметы по технологическим картам и реальным ценам.
type SmetaHandler struct {
	priceDB *services.PriceDBService
}

func NewSmetaHandler() *SmetaHandler {
	h := &SmetaHandler{priceDB: services.GetPriceDBService()}
	go services.WarmSmetaAudit(h.priceDB) // аналоги в базе для «Детального» режима — заранее, в фоне
	return h
}

// TechMaps — GET /api/v1/estimate/techmaps: категории, их параметры, комплексы и регионы.
func (h *SmetaHandler) TechMaps(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	maps, complexes := services.SmetaTechMapList()
	w.Header().Set("Cache-Control", "public, max-age=300")
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"techmaps":  maps,
		"complexes": complexes,
		"regions":   services.SmetaRegions(h.priceDB),
		"priceDate": services.SmetaPriceDate,
	})
}

// Calc — POST /api/v1/estimate/calc
func (h *SmetaHandler) Calc(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	var req services.SmetaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, decodeErrorText(err))
		return
	}
	res, err := services.CalcSmeta(req, h.priceDB)
	if err != nil {
		var se services.SmetaError
		if errors.As(err, &se) {
			writeError(w, http.StatusBadRequest, se.Msg)
			return
		}
		log.Printf("smeta: %v", err)
		writeError(w, http.StatusInternalServerError, "Не удалось рассчитать смету")
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// Названия полей запроса для сообщений об ошибках — без внутренних имён структур Go.
var smetaFieldNames = map[string]string{
	"area": "площадь", "perimeter": "периметр", "height": "высота стен", "doors": "число дверей",
	"windows": "число окон", "category": "вид работ", "complex": "комплекс работ", "mode": "режим",
	"city": "город", "params": "параметры", "geometry": "размеры",
}

// decodeErrorText — понятная причина, почему тело запроса не разобрано.
func decodeErrorText(err error) string {
	var typeErr *json.UnmarshalTypeError
	var syntaxErr *json.SyntaxError
	var tooBig *http.MaxBytesError
	switch {
	case errors.As(err, &tooBig):
		return "Запрос слишком большой (больше 64 КБ)"
	case errors.As(err, &typeErr):
		field := typeErr.Field
		if i := strings.LastIndex(field, "."); i >= 0 {
			field = field[i+1:]
		}
		name, ok := smetaFieldNames[field]
		if !ok {
			name = "«" + field + "»"
		}
		want := "числом"
		switch typeErr.Type.Kind() {
		case reflect.String:
			want = "строкой"
		case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
			want = "целым числом"
		case reflect.Map, reflect.Struct:
			want = "объектом"
		}
		return "Некорректный запрос: поле " + name + " должно быть " + want
	case errors.As(err, &syntaxErr), errors.Is(err, io.ErrUnexpectedEOF):
		return "Некорректный запрос: тело не является корректным JSON"
	case errors.Is(err, io.EOF):
		return "Некорректный запрос: пустое тело"
	}
	return "Некорректный запрос"
}

var (
	normBookOnce sync.Once
	normBookData services.NormBook
)

// NormBook — GET /api/v1/estimate/normbook: книга сметчика — все расценки и нормы расхода по техкартам.
func (h *SmetaHandler) NormBook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	normBookOnce.Do(func() { normBookData = services.SmetaNormBook(h.priceDB) }) // справочники меняются только с выкладкой
	w.Header().Set("Cache-Control", "private, max-age=300")
	writeJSON(w, http.StatusOK, normBookData)
}

// PriceBaseCSV — GET /api/v1/estimate/pricebase.csv[?type=work|material|equipment]:
// вся большая база цен одним файлом для Excel (UTF-8 с BOM, разделитель «;»).
func (h *SmetaHandler) PriceBaseCSV(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	only := r.URL.Query().Get("type")
	if only != "" && only != "work" && only != "material" && only != "equipment" {
		writeError(w, http.StatusBadRequest, "type: work, material или equipment")
		return
	}
	kinds := map[string]string{"work": "работа", "material": "материал", "equipment": "техника"}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="qazgost_price_base.csv"`)
	w.Header().Set("Cache-Control", "private, max-age=300")
	bw := bufio.NewWriterSize(w, 64<<10)
	bw.WriteString("\xEF\xBB\xBF")
	cw := csv.NewWriter(bw)
	cw.Comma = ';'
	cw.UseCRLF = true
	cw.Write([]string{"Код", "Наименование", "Ед.", "Цена, ₸ (Алматы)", "Вид", "Раздел", "Источник", "Отметка проверки", "Новая цена", "Комментарий сметчика"})
	qa := map[string]string{"corrected": "цена исправлена", "suspect": "вне коридора — проверить"}
	h.priceDB.ExportEach(func(it services.PriceItem) {
		if only != "" && it.Type != only {
			return
		}
		cw.Write([]string{csvSafe(it.Code), csvSafe(it.Name), csvSafe(it.Unit), strings.Replace(strconv.FormatFloat(it.Price, 'f', -1, 64), ".", ",", 1),
			kinds[it.Type], csvSafe(it.Category), csvSafe(it.Source), qa[it.QA], "", ""})
	})
	cw.Flush()
	bw.Flush()
}
