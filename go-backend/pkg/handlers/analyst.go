package handlers

import (
	"encoding/json"
	"math"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"qazgost-ai/backend/pkg/database"
	"qazgost-ai/backend/pkg/models"
)

// Кабинет аналитика: вся картина компании одним ответом —
// лиды и конверсия, деньги и траты, материалы, бригады и часы на объектах.
// Часы считаются по графику работ VIP-объектов (табеля пока нет):
// рабочие дни × люди в бригаде × 8 часов, план — по плановым датам, факт — по фактическим.

type AnalystHandler struct {
	now func() time.Time
}

func NewAnalystHandler() *AnalystHandler { return &AnalystHandler{now: time.Now} }

const shiftHours = 8 // часов в рабочем дне

// ── Лиды ──

// leadBucket — та же раскладка статусов, что в CRM (platformUtils.crmStatusBucket)
func leadBucket(status string) string {
	s := strings.ToLower(strings.TrimSpace(status))
	switch {
	case s == "" || strings.Contains(s, "нов"):
		return "new"
	case strings.Contains(s, "отказ"):
		return "lost"
	case strings.Contains(s, "успеш") || strings.Contains(s, "закрыт") || strings.Contains(s, "заверш") || strings.Contains(s, "сдан") || s == "completed":
		return "won"
	case strings.Contains(s, "дожим") || strings.Contains(s, "поиск") || s == "pending_executor":
		return "push"
	default:
		return "work"
	}
}

var moneyNumRe = regexp.MustCompile(`\d[\d\s\x{00a0}]*(?:[.,]\d+)?`)

// parseMoney — сумма из свободного текста бюджета: «1 500 000 ₸», «от 200 до 300 тыс», «2.5 млн».
// Диапазон — берётся нижняя граница; «тыс»/«млн» умножают число.
func parseMoney(text string) float64 {
	t := strings.ToLower(text)
	m := moneyNumRe.FindAllString(t, -1)
	if len(m) == 0 {
		return 0
	}
	vals := []float64{}
	for _, s := range m {
		s = strings.NewReplacer(" ", "", " ", "", ",", ".").Replace(strings.TrimSpace(s))
		if v, err := strconv.ParseFloat(s, 64); err == nil && v > 0 {
			vals = append(vals, v)
		}
	}
	if len(vals) == 0 {
		return 0
	}
	v := vals[0]
	for _, x := range vals[1:] {
		if x < v {
			v = x
		}
	}
	switch {
	case strings.Contains(t, "млрд"):
		v *= 1e9
	case strings.Contains(t, "млн"):
		v *= 1e6
	case strings.Contains(t, "тыс"):
		v *= 1e3
	}
	return math.Round(v)
}

type leadCount struct {
	Name  string  `json:"name"`
	Total int     `json:"total"`
	Won   int     `json:"won"`
	Lost  int     `json:"lost"`
	Sum   float64 `json:"sum"` // сумма успешных
}

type leadMonth struct {
	Month string `json:"month"` // YYYY-MM
	Total int    `json:"total"`
	Won   int    `json:"won"`
	Lost  int    `json:"lost"`
}

type leadsBlock struct {
	Total        int            `json:"total"`
	Buckets      map[string]int `json:"buckets"`      // new, work, push, won, lost
	Conversion   float64        `json:"conversion"`   // успешные от всех, %
	WinRate      float64        `json:"winRate"`      // успешные от закрытых (успешные + отказ), %
	WonSum       float64        `json:"wonSum"`       // бюджеты успешных
	PipelineSum  float64        `json:"pipelineSum"`  // бюджеты открытых
	AvgCloseDays float64        `json:"avgCloseDays"` // от заявки до успеха, дней
	NoBudget     int            `json:"noBudget"`     // лидов без суммы
	ByMonth      []leadMonth    `json:"byMonth"`
	ByType       []leadCount    `json:"byType"`
	ByManager    []leadCount    `json:"byManager"`
	ByContractor []leadCount    `json:"byContractor"`
}

func countAdd(m map[string]*leadCount, key, bucket string, sum float64) {
	if key == "" {
		key = "Не указано"
	}
	c := m[key]
	if c == nil {
		c = &leadCount{Name: key}
		m[key] = c
	}
	c.Total++
	switch bucket {
	case "won":
		c.Won++
		c.Sum += sum
	case "lost":
		c.Lost++
	}
}

func sortedCounts(m map[string]*leadCount, limit int) []leadCount {
	out := make([]leadCount, 0, len(m))
	for _, c := range m {
		out = append(out, *c)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Total != out[j].Total {
			return out[i].Total > out[j].Total
		}
		if out[i].Won != out[j].Won {
			return out[i].Won > out[j].Won
		}
		return out[i].Name < out[j].Name
	})
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	return out
}

func pct(a, b int) float64 {
	if b == 0 {
		return 0
	}
	return math.Round(float64(a)/float64(b)*1000) / 10
}

func buildLeads(evts []*models.CRMEvent, names map[string]string) leadsBlock {
	b := leadsBlock{Buckets: map[string]int{"new": 0, "work": 0, "push": 0, "won": 0, "lost": 0}}
	months := map[string]*leadMonth{}
	byType, byMgr, byCtr := map[string]*leadCount{}, map[string]*leadCount{}, map[string]*leadCount{}
	closeDays, closeN := 0.0, 0
	for _, e := range evts {
		if database.IsVipCRMEvent(string(e.ID)) {
			continue // работа из графика VIP-объекта — это не лид
		}
		bucket := leadBucket(string(e.Status))
		b.Total++
		b.Buckets[bucket]++
		sum := parseMoney(string(e.Budget))
		if sum == 0 {
			b.NoBudget++
		}
		switch bucket {
		case "won":
			b.WonSum += sum
			if !e.CreatedAt.IsZero() && e.UpdatedAt.After(e.CreatedAt) {
				closeDays += e.UpdatedAt.Sub(e.CreatedAt).Hours() / 24
				closeN++
			}
		case "lost":
		default:
			b.PipelineSum += sum
		}
		month := ""
		if d := string(e.Date); len(d) >= 7 && vipDateRe.MatchString(d) {
			month = d[:7]
		} else if !e.CreatedAt.IsZero() {
			month = e.CreatedAt.Format("2006-01")
		}
		if month != "" {
			m := months[month]
			if m == nil {
				m = &leadMonth{Month: month}
				months[month] = m
			}
			m.Total++
			if bucket == "won" {
				m.Won++
			} else if bucket == "lost" {
				m.Lost++
			}
		}
		countAdd(byType, strings.TrimSpace(string(e.Type)), bucket, sum)
		mgr := strings.TrimSpace(string(e.CreatedBy))
		if n, ok := names[mgr]; ok {
			mgr = n
		}
		countAdd(byMgr, mgr, bucket, sum)
		countAdd(byCtr, strings.TrimSpace(string(e.Contractor)), bucket, sum)
	}
	b.Conversion = pct(b.Buckets["won"], b.Total)
	b.WinRate = pct(b.Buckets["won"], b.Buckets["won"]+b.Buckets["lost"])
	if closeN > 0 {
		b.AvgCloseDays = math.Round(closeDays/float64(closeN)*10) / 10
	}
	keys := make([]string, 0, len(months))
	for k := range months {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	if len(keys) > 12 {
		keys = keys[len(keys)-12:]
	}
	for _, k := range keys {
		b.ByMonth = append(b.ByMonth, *months[k])
	}
	if b.ByMonth == nil {
		b.ByMonth = []leadMonth{}
	}
	b.ByType = sortedCounts(byType, 12)
	b.ByManager = sortedCounts(byMgr, 12)
	b.ByContractor = sortedCounts(byCtr, 12)
	return b
}

// ── Деньги ──

type sumRow struct {
	Name  string  `json:"name"`
	Count int     `json:"count"`
	Sum   float64 `json:"sum"`
}

type vipMoney struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Budget   float64 `json:"budget"`
	Planned  float64 `json:"planned"`  // стоимость всех работ по графику
	Paid     float64 `json:"paid"`     // оплачено по работам
	DoneCost float64 `json:"doneCost"` // стоимость выполненных работ
	Unpriced int     `json:"unpriced"` // работ без цены
}

type moneyBlock struct {
	OrdersSum      float64    `json:"ordersSum"`
	OrdersCount    int        `json:"ordersCount"`
	ClosedSum      float64    `json:"closedSum"`
	OrdersByStatus []sumRow   `json:"ordersByStatus"`
	Equipment      sumRow     `json:"equipment"` // аренда техники без отменённых
	EquipmentBy    []sumRow   `json:"equipmentByStatus"`
	Transactions   []sumRow   `json:"transactions"` // по типу операции
	Vip            []vipMoney `json:"vip"`
	VipBudget      float64    `json:"vipBudget"`
	VipPaid        float64    `json:"vipPaid"`
	VipPlanned     float64    `json:"vipPlanned"`
}

func isClosedOrder(status string) bool {
	s := strings.ToLower(strings.TrimSpace(status))
	for _, w := range []string{"заверш", "закрыт", "выполн", "сдан", "провер", "completed", "done"} {
		if strings.Contains(s, w) {
			return true
		}
	}
	return false
}

func addSum(m map[string]*sumRow, key string, v float64) {
	if key == "" {
		key = "Не указано"
	}
	r := m[key]
	if r == nil {
		r = &sumRow{Name: key}
		m[key] = r
	}
	r.Count++
	r.Sum += v
}

func sortedSums(m map[string]*sumRow) []sumRow {
	out := make([]sumRow, 0, len(m))
	for _, r := range m {
		out = append(out, *r)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Sum != out[j].Sum {
			return out[i].Sum > out[j].Sum
		}
		return out[i].Name < out[j].Name
	})
	return out
}

// orderSum — сумма заказа: итог, а если он пуст — сумма позиций сметы
func orderSum(o *database.AnalystOrder) float64 {
	if o.TotalSum > 0 {
		return o.TotalSum
	}
	s := 0.0
	for _, it := range o.EstimateItems {
		s += itemSum(it)
	}
	return s
}

func itemSum(it models.EstimateItem) float64 {
	if it.Sum > 0 {
		return it.Sum
	}
	return it.Qty * it.Price
}

var txNames = map[string]string{
	"deposit": "Пополнения", "escrow_lock": "В эскроу", "escrow_release": "Выплачено из эскроу",
	"payout": "Выплаты", "payout_received": "Получено исполнителями", "refund": "Возвраты", "withdraw": "Выводы",
}

func buildMoney(orders []*database.AnalystOrder, bookings []*models.EquipmentBooking, txs []*models.Transaction, vips []vipView) moneyBlock {
	m := moneyBlock{}
	byStatus := map[string]*sumRow{}
	for _, o := range orders {
		s := orderSum(o)
		m.OrdersSum += s
		m.OrdersCount++
		if isClosedOrder(o.Status) {
			m.ClosedSum += s
		}
		addSum(byStatus, strings.TrimSpace(o.Status), s)
	}
	m.OrdersByStatus = sortedSums(byStatus)

	eqBy := map[string]*sumRow{}
	for _, b := range bookings {
		addSum(eqBy, b.Status, b.Total)
		if b.Status != "cancelled" {
			m.Equipment.Count++
			m.Equipment.Sum += b.Total
		}
	}
	m.Equipment.Name = "Аренда техники"
	m.EquipmentBy = sortedSums(eqBy)

	txBy := map[string]*sumRow{}
	for _, t := range txs {
		if t.Status == "failed" || t.Status == "cancelled" {
			continue
		}
		name := txNames[t.Type]
		if name == "" {
			name = t.Type
		}
		addSum(txBy, name, math.Abs(t.Amount))
	}
	m.Transactions = sortedSums(txBy)

	m.Vip = []vipMoney{}
	for _, v := range vips {
		row := vipMoney{ID: v.ID, Name: v.Name}
		for _, w := range v.P.Works {
			if w.Cost > 0 {
				row.Planned += w.Cost
			} else {
				row.Unpriced++
			}
			if w.Paid > 0 {
				row.Paid += w.Paid
			}
			if w.Status == "done" && w.Cost > 0 {
				row.DoneCost += w.Cost
			}
		}
		row.Budget = v.P.Budget
		if row.Budget <= 0 {
			row.Budget = v.P.Invoice.Amount
		}
		if row.Budget <= 0 {
			row.Budget = row.Planned
		}
		m.VipBudget += row.Budget
		m.VipPaid += row.Paid
		m.VipPlanned += row.Planned
		m.Vip = append(m.Vip, row)
	}
	return m
}

// ── Материалы ──

type materialRow struct {
	Name   string  `json:"name"`
	Unit   string  `json:"unit"`
	Qty    float64 `json:"qty"`
	Sum    float64 `json:"sum"`
	Orders int     `json:"orders"` // в скольких заказах встречается
	Price  float64 `json:"avgPrice"`
}

type materialObject struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	Location string  `json:"location"`
	Items    int     `json:"items"`
	Sum      float64 `json:"sum"`
}

type materialsBlock struct {
	Total     float64          `json:"total"`
	Positions int              `json:"positions"` // разных позиций
	Lines     int              `json:"lines"`     // строк смет всего
	Items     []materialRow    `json:"items"`
	ByObject  []materialObject `json:"byObject"`
}

func normName(s string) string {
	return strings.Join(strings.Fields(strings.ToLower(s)), " ")
}

func buildMaterials(orders []*database.AnalystOrder) materialsBlock {
	b := materialsBlock{}
	rows := map[string]*materialRow{}
	b.ByObject = []materialObject{}
	for _, o := range orders {
		if len(o.EstimateItems) == 0 {
			continue
		}
		obj := materialObject{ID: o.ID, Title: o.Title, Location: o.Location}
		seen := map[string]bool{}
		for _, it := range o.EstimateItems {
			name := strings.TrimSpace(it.Name)
			if name == "" {
				continue
			}
			s := itemSum(it)
			key := normName(name) + "|" + normName(it.Unit)
			r := rows[key]
			if r == nil {
				r = &materialRow{Name: name, Unit: strings.TrimSpace(it.Unit)}
				rows[key] = r
			}
			r.Qty += it.Qty
			r.Sum += s
			if !seen[key] {
				r.Orders++
				seen[key] = true
			}
			b.Total += s
			b.Lines++
			obj.Items++
			obj.Sum += s
		}
		if obj.Items > 0 {
			b.ByObject = append(b.ByObject, obj)
		}
	}
	b.Items = make([]materialRow, 0, len(rows))
	for _, r := range rows {
		if r.Qty > 0 {
			r.Price = math.Round(r.Sum / r.Qty)
		}
		r.Qty = math.Round(r.Qty*100) / 100
		b.Items = append(b.Items, *r)
	}
	b.Positions = len(b.Items)
	sort.Slice(b.Items, func(i, j int) bool {
		if b.Items[i].Sum != b.Items[j].Sum {
			return b.Items[i].Sum > b.Items[j].Sum
		}
		return b.Items[i].Name < b.Items[j].Name
	})
	if len(b.Items) > 200 {
		b.Items = b.Items[:200]
	}
	sort.Slice(b.ByObject, func(i, j int) bool { return b.ByObject[i].Sum > b.ByObject[j].Sum })
	if len(b.ByObject) > 50 {
		b.ByObject = b.ByObject[:50]
	}
	return b
}

// ── Бригады и часы ──

type vipView struct {
	ID   string
	Name string
	P    vipProject
}

func parseDay(s string) (time.Time, bool) {
	if !vipDateRe.MatchString(s) {
		return time.Time{}, false
	}
	t, err := time.Parse("2006-01-02", s)
	return t, err == nil
}

// workDays — рабочие дни с from по to включительно, без выходного дня проекта (restDay: 0 — вс … 6 — сб)
func workDays(from, to time.Time, restDay int) []string {
	out := []string{}
	if to.Before(from) {
		return out
	}
	for d, n := from, 0; !d.After(to) && n < 3660; d, n = d.AddDate(0, 0, 1), n+1 {
		if restDay >= 0 && restDay <= 6 && int(d.Weekday()) == restDay {
			continue
		}
		out = append(out, d.Format("2006-01-02"))
	}
	return out
}

// factSpan — когда работа шла на самом деле (как factRange на графике в «Застройщике»).
// ok=false — работа ещё не начиналась.
func factSpan(w vipWork, today string) (from, to string, ok bool) {
	started := vipDateRe.MatchString(w.FactStart)
	if !started && w.Status != "progress" && w.Status != "done" {
		return "", "", false
	}
	from = w.Start
	if started {
		from = w.FactStart
	}
	if !vipDateRe.MatchString(from) {
		return "", "", false
	}
	if !started && from > today {
		from = today
	}
	switch {
	case vipDateRe.MatchString(w.FactEnd):
		to = w.FactEnd
	case w.Status != "done":
		to = today
	default:
		to = w.End
	}
	if !vipDateRe.MatchString(to) || to < from {
		to = from
	}
	return from, to, true
}

type brigadeHours struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	People    int     `json:"people"`
	Works     int     `json:"works"`
	Done      int     `json:"done"`
	Progress  int     `json:"progress"`
	Overdue   int     `json:"overdue"`
	PlanDays  int     `json:"planDays"`
	FactDays  int     `json:"factDays"`
	PlanHours float64 `json:"planHours"`
	FactHours float64 `json:"factHours"`
	Cost      float64 `json:"cost"`
}

type objectHours struct {
	ID        string         `json:"id"`
	Name      string         `json:"name"`
	Address   string         `json:"address"`
	Works     int            `json:"works"`
	Done      int            `json:"done"`
	Overdue   int            `json:"overdue"`
	NoBrigade int            `json:"noBrigade"` // работ без бригады — в часы не попали
	PlanHours float64        `json:"planHours"`
	FactHours float64        `json:"factHours"`
	People    int            `json:"people"`
	Brigades  []brigadeHours `json:"brigades"`
}

type brigadesBlock struct {
	Note      string            `json:"note"`
	Objects   []objectHours     `json:"objects"`
	PlanHours float64           `json:"planHours"`
	FactHours float64           `json:"factHours"`
	Works     int               `json:"works"`
	Done      int               `json:"done"`
	Overdue   int               `json:"overdue"`
	Crm       []*models.Brigade `json:"crm"` // бригады из справочника CRM
}

func buildHours(vips []vipView, today string) brigadesBlock {
	out := brigadesBlock{
		Note:    "VIP-объекты: часы по графику работ (рабочие дни × люди в бригаде × 8 ч). Заявки: часы из учёта, который заполняют при сдаче.",
		Objects: []objectHours{},
	}
	for _, v := range vips {
		p := v.P
		obj := objectHours{ID: v.ID, Name: v.Name, Address: p.Address, Brigades: []brigadeHours{}}
		if obj.Name == "" {
			obj.Name = p.Name
		}
		type acc struct {
			row        brigadeHours
			plan, fact map[string]bool
		}
		accs := map[string]*acc{}
		order := []string{}
		for _, b := range p.Brigades {
			people := len(b.Members)
			accs[b.ID] = &acc{row: brigadeHours{ID: b.ID, Name: b.Name, People: people}, plan: map[string]bool{}, fact: map[string]bool{}}
			order = append(order, b.ID)
			obj.People += people
		}
		for _, w := range p.Works {
			obj.Works++
			overdue := w.Status != "done" && vipDateRe.MatchString(w.End) && w.End < today
			if w.Status == "done" {
				obj.Done++
			}
			if overdue {
				obj.Overdue++
			}
			a := accs[w.BrigadeID]
			if a == nil {
				obj.NoBrigade++
				continue
			}
			a.row.Works++
			a.row.Cost += w.Cost
			switch w.Status {
			case "done":
				a.row.Done++
			case "progress":
				a.row.Progress++
			}
			if overdue {
				a.row.Overdue++
			}
			// дни бригады считаются один раз, даже если в один день у неё две работы
			if f, ok1 := parseDay(w.Start); ok1 {
				if t, ok2 := parseDay(w.End); ok2 {
					for _, d := range workDays(f, t, p.RestDay) {
						a.plan[d] = true
					}
				}
			}
			if fs, fe, ok := factSpan(w, today); ok {
				f, _ := parseDay(fs)
				t, _ := parseDay(fe)
				for _, d := range workDays(f, t, p.RestDay) {
					a.fact[d] = true
				}
			}
		}
		for _, id := range order {
			a := accs[id]
			a.row.PlanDays = len(a.plan)
			a.row.FactDays = len(a.fact)
			a.row.PlanHours = float64(a.row.PlanDays * a.row.People * shiftHours)
			a.row.FactHours = float64(a.row.FactDays * a.row.People * shiftHours)
			obj.PlanHours += a.row.PlanHours
			obj.FactHours += a.row.FactHours
			obj.Brigades = append(obj.Brigades, a.row)
		}
		sort.SliceStable(obj.Brigades, func(i, j int) bool { return obj.Brigades[i].PlanHours > obj.Brigades[j].PlanHours })
		out.PlanHours += obj.PlanHours
		out.FactHours += obj.FactHours
		out.Works += obj.Works
		out.Done += obj.Done
		out.Overdue += obj.Overdue
		out.Objects = append(out.Objects, obj)
	}
	return out
}

// ── Ответ ──

type analystOverview struct {
	GeneratedAt string                   `json:"generatedAt"`
	Today       string                   `json:"today"`
	Leads       leadsBlock               `json:"leads"`
	Money       moneyBlock               `json:"money"`
	Materials   materialsBlock           `json:"materials"`
	Brigades    brigadesBlock            `json:"brigades"`
	Closeouts   closeoutsBlock           `json:"closeouts"` // учёт по сданным заявкам и закрытие
	Orders      []*database.AnalystOrder `json:"orders"`
	Site        struct {
		Visits30   int `json:"visits30"`
		Visitors30 int `json:"visitors30"`
	} `json:"site"`
	Errors []string `json:"errors,omitempty"` // какие источники не прочитались
}

func loadVips() ([]vipView, error) {
	list, err := database.ListVipProjectsFull()
	if err != nil {
		return nil, err
	}
	out := []vipView{}
	for _, p := range list {
		v := vipView{ID: p.ID, Name: p.Name}
		if len(p.Data) > 0 && json.Unmarshal(p.Data, &v.P) != nil {
			continue
		}
		if v.Name == "" {
			v.Name = v.P.Name
		}
		out = append(out, v)
	}
	return out, nil
}

// Overview — GET /api/v1/analytics/overview (аналитик и администратор)
func (h *AnalystHandler) Overview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "Метод не поддерживается")
		return
	}
	now := h.now()
	today := now.Format("2006-01-02")
	res := analystOverview{GeneratedAt: now.Format(time.RFC3339), Today: today}
	fail := func(what string, err error) {
		if err != nil {
			res.Errors = append(res.Errors, what)
		}
	}

	evts, err := database.GetAllCRMEvents()
	fail("лиды", err)
	orders, err := database.ListOrdersForAnalyst()
	fail("заказы", err)
	bookings, err := database.ListBookings("", "")
	fail("аренда техники", err)
	txs, err := database.ListAllTransactions()
	fail("операции", err)
	vips, err := loadVips()
	fail("VIP-объекты", err)
	crm, err := database.GetAllBrigades()
	fail("бригады", err)

	res.Leads = buildLeads(evts, database.UserNames())
	res.Money = buildMoney(orders, bookings, txs, vips)
	res.Materials = buildMaterials(orders)
	res.Brigades = buildHours(vips, today)
	res.Closeouts = buildCloseouts(evts)
	if crm == nil {
		crm = []*models.Brigade{}
	}
	res.Brigades.Crm = crm
	res.Orders = orders
	if res.Orders == nil {
		res.Orders = []*database.AnalystOrder{}
	}
	res.Site.Visits30, res.Site.Visitors30 = database.CountVisitsSince(now.AddDate(0, 0, -30).Format("2006-01-02"))
	writeJSON(w, http.StatusOK, res)
}
