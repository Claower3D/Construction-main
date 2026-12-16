// Учёт по сданной заявке и выписка.
// Цепочка: исполнитель сдал работу → менеджер и инженер вносят материалы, технику (госномер, часы)
// и людей (кто, роль, часы) → инженер передаёт аналитику → аналитик дозаполняет и закрывает.
// Правила пробелов совпадают с сервером (go-backend/pkg/handlers/closeout.go, reportGaps).

export const CLOSE_STATUS = {
  report: 'Отчёт по объекту',
  analyst_review: 'У аналитика',
  closed: 'Закрыта',
};

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const blank = (s) => !String(s ?? '').trim();

export function emptyReport() {
  return { materials: [], equipment: [], people: [], workDays: 0, note: '' };
}

/** Черновик учёта из сметы: материалы и техника «по смете», дальше их правят по факту */
export function reportFromEstimate(items = []) {
  const r = emptyReport();
  for (const it of items || []) {
    if (!it || blank(it.name)) continue;
    const name = String(it.name).trim();
    const isMachine = it.source === 'equipment_marketplace' || /^аренда/i.test(name);
    const isLabor = it.source === 'labor' || /работ[аы]? бригад|монтажные работы/i.test(name);
    if (isLabor) continue;
    if (isMachine) {
      r.equipment.push({ name: name.replace(/^аренда:\s*/i, ''), plate: '', driver: '', hours: /смен/i.test(it.unit || '') ? num(it.qty) * 8 : 0 });
    } else {
      r.materials.push({ name, unit: it.unit || '', qty: num(it.qty), price: num(it.price) });
    }
  }
  return r;
}

/** Приводит учёт к чистому виду: числа — числами, пустые строки убраны */
export function cleanReport(r = {}) {
  const base = { ...emptyReport(), ...r };
  return {
    ...base,
    materials: (base.materials || []).filter((m) => !blank(m.name))
      .map((m) => ({ name: String(m.name).trim(), unit: String(m.unit || '').trim(), qty: num(m.qty), price: num(m.price) })),
    equipment: (base.equipment || []).filter((e) => !blank(e.name) || !blank(e.plate))
      .map((e) => ({ name: String(e.name || '').trim(), plate: String(e.plate || '').trim().toUpperCase(), driver: String(e.driver || '').trim(), hours: num(e.hours) })),
    people: (base.people || []).filter((p) => !blank(p.name) || num(p.hours))
      .map((p) => ({ name: String(p.name || '').trim(), role: String(p.role || '').trim(), hours: num(p.hours) })),
    workDays: num(base.workDays),
    note: String(base.note || ''),
  };
}

export function reportTotals(r) {
  const c = cleanReport(r || {});
  const materialsSum = c.materials.reduce((s, m) => s + m.qty * m.price, 0);
  const equipmentHours = c.equipment.reduce((s, e) => s + e.hours, 0);
  const manHours = c.people.reduce((s, p) => s + p.hours, 0);
  return {
    materialsSum: Math.round(materialsSum),
    materials: c.materials.length,
    equipment: c.equipment.length,
    equipmentHours: Math.round(equipmentHours * 100) / 100,
    people: c.people.length,
    manHours: Math.round(manHours * 100) / 100,
  };
}

/** Чего не хватает в учёте — список простых фраз (пусто — можно закрывать) */
export function reportGaps(r) {
  if (!r) return ['Учёт не заполнен'];
  const gaps = [];
  let mats = 0;
  for (const m of r.materials || []) {
    if (blank(m.name)) continue;
    mats += 1;
    if (!num(m.qty)) gaps.push(`Материал «${String(m.name).trim()}»: нет количества`);
  }
  if (!mats) gaps.push('Не указаны материалы');
  for (const e of r.equipment || []) {
    if (blank(e.name) && blank(e.plate)) continue;
    const name = String(e.name || '').trim() || String(e.plate).trim();
    if (blank(e.plate)) gaps.push(`Техника «${name}»: нет госномера`);
    if (!num(e.hours)) gaps.push(`Техника «${name}»: нет часов`);
  }
  let people = 0;
  for (const p of r.people || []) {
    if (blank(p.name) && !num(p.hours)) continue;
    people += 1;
    if (blank(p.name)) gaps.push('Работник без имени');
    else if (!num(p.hours)) gaps.push(`«${String(p.name).trim()}»: нет часов`);
  }
  if (!people) gaps.push('Не указано, кто работал');
  return gaps;
}

/** Номер выписки: QG-20261211-1234 */
export function statementNumber(dealId, date = new Date()) {
  const d = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const tail = String(dealId || '').replace(/\D/g, '').slice(-4) || String(Date.now()).slice(-4);
  return `QG-${d}-${tail}`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtMoney = (n) => `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₸`;
const fmtNum = (n) => String(Math.round((Number(n) || 0) * 100) / 100).replace('.', ',');

/** Выписка по закрытой заявке — готовая к печати страница (печать → «Сохранить как PDF») */
export function statementHtml(deal = {}, report = {}) {
  const r = cleanReport(report);
  const t = reportTotals(r);
  const number = report.number || statementNumber(deal.id);
  const closedAt = report.closedAt ? new Date(report.closedAt) : new Date();
  const dateStr = closedAt.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' });
  const rows = (list, cells) => list.map((x, i) => `<tr><td class="n">${i + 1}</td>${cells(x).map((c) => `<td${c.num ? ' class="r"' : ''}>${esc(c.v)}</td>`).join('')}</tr>`).join('');
  const empty = (cols) => `<tr><td colspan="${cols}" class="empty">не указано</td></tr>`;
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Выписка ${esc(number)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font: 11pt/1.45 Arial, sans-serif; color: #111; margin: 0 auto; max-width: 182mm; }
  h1 { font-size: 15pt; margin: 0 0 2mm; }
  h2 { font-size: 11.5pt; margin: 7mm 0 2mm; }
  .meta { display: grid; grid-template-columns: 38mm 1fr; gap: 1mm 4mm; margin-top: 4mm; }
  .meta b { font-weight: 600; color: #444; }
  table { width: 100%; border-collapse: collapse; font-size: 10pt; }
  th, td { border: 1px solid #999; padding: 1.6mm 2mm; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; font-weight: 600; }
  td.n { width: 7mm; text-align: center; color: #555; }
  td.r, th.r { text-align: right; white-space: nowrap; }
  td.empty { color: #888; text-align: center; }
  .totals { margin-top: 6mm; display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; }
  .totals div { border: 1px solid #999; padding: 2mm; }
  .totals span { display: block; font-size: 9pt; color: #555; }
  .totals strong { font-size: 12pt; }
  .sign { margin-top: 12mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; font-size: 10pt; }
  .sign div { border-top: 1px solid #333; padding-top: 1.5mm; }
  .note { margin-top: 4mm; white-space: pre-wrap; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 3mm; }
  .print { position: fixed; bottom: 14px; right: 14px; padding: 8px 14px; font: 600 13px Arial; cursor: pointer; }
  @media print { .print { display: none; } }
</style></head><body>
<button class="print" onclick="window.print()">Печать / PDF</button>
<div class="head"><div><h1>Выписка по заявке № ${esc(number)}</h1><div>Заявка закрыта ${esc(dateStr)}</div></div><div><strong>QazGost</strong><br>qazgost.kz</div></div>
<div class="meta">
  <b>Объект</b><span>${esc(deal.title || '—')}</span>
  <b>Адрес</b><span>${esc(deal.location || '—')}</span>
  <b>Заказчик</b><span>${esc(deal.clientName || deal.contractor || '—')}${deal.phone || deal.clientPhone ? `, ${esc(deal.phone || deal.clientPhone)}` : ''}</span>
  <b>Сроки работ</b><span>${esc(deal.date || '—')}${deal.dateEnd ? ` — ${esc(deal.dateEnd)}` : ''}${r.workDays ? ` (${fmtNum(r.workDays)} раб. дн.)` : ''}</span>
  <b>Сумма заявки</b><span>${esc(deal.budget || '—')}</span>
</div>
<h2>Материалы</h2>
<table><thead><tr><th>№</th><th>Наименование</th><th>Ед.</th><th class="r">Кол-во</th><th class="r">Цена</th><th class="r">Сумма</th></tr></thead><tbody>
${r.materials.length ? rows(r.materials, (m) => [{ v: m.name }, { v: m.unit }, { v: fmtNum(m.qty), num: 1 }, { v: fmtMoney(m.price), num: 1 }, { v: fmtMoney(m.qty * m.price), num: 1 }]) : empty(6)}
</tbody></table>
<h2>Техника</h2>
<table><thead><tr><th>№</th><th>Техника</th><th>Госномер</th><th>Водитель</th><th class="r">Часы</th></tr></thead><tbody>
${r.equipment.length ? rows(r.equipment, (e) => [{ v: e.name }, { v: e.plate }, { v: e.driver }, { v: fmtNum(e.hours), num: 1 }]) : empty(5)}
</tbody></table>
<h2>Люди на объекте</h2>
<table><thead><tr><th>№</th><th>ФИО</th><th>Роль</th><th class="r">Часы</th></tr></thead><tbody>
${r.people.length ? rows(r.people, (p) => [{ v: p.name }, { v: p.role }, { v: fmtNum(p.hours), num: 1 }]) : empty(4)}
</tbody></table>
<div class="totals">
  <div><span>Материалы</span><strong>${fmtMoney(t.materialsSum)}</strong></div>
  <div><span>Техника</span><strong>${fmtNum(t.equipmentHours)} ч</strong></div>
  <div><span>Работало людей</span><strong>${t.people}</strong></div>
  <div><span>Человеко-часы</span><strong>${fmtNum(t.manHours)}</strong></div>
</div>
${r.note ? `<h2>Примечание</h2><div class="note">${esc(r.note)}</div>` : ''}
<div class="sign">
  <div>Менеджер${report.filledBy ? `<br>${esc(report.filledBy)}` : ''}</div>
  <div>Инженер${report.sentBy ? `<br>${esc(report.sentBy)}` : ''}</div>
  <div>Аналитик${report.closedBy ? `<br>${esc(report.closedBy)}` : ''}</div>
</div>
</body></html>`;
}

/** Открывает выписку в новой вкладке (там же печать в PDF) */
export function openStatement(deal, report) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(statementHtml(deal, report));
  w.document.close();
  return true;
}

// ── Документы закрытия: акт выполненных работ (форма Р-1) и справка о работе техники ──
// Образцов от заказчика нет, поэтому акт собран по форме Р-1 (приложение 50 к приказу Министра финансов РК
// от 20.12.2012 № 562). Реквизиты сторон, которых нет в заявке, вписываются прямо на странице перед печатью;
// реквизиты исполнителя запоминаются в браузере и подставляются в следующие документы.

const moneyNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : 0;
  const m = String(v ?? '').replace(/\s/g, '').replace(',', '.').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
};
const fmtSum = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Строки акта: позиции сметы заявки; если сметы нет — одна строка на всю сумму заявки. */
export function actRows(deal = {}) {
  const rows = (deal.estimateItems || []).filter((it) => it && !blank(it.name)).map((it) => {
    const qty = num(it.qty);
    const price = num(it.price);
    const sum = num(it.sum) || Math.round(qty * price);
    return { name: String(it.name).trim(), unit: String(it.unit || '').trim(), qty, price, sum };
  }).filter((r) => r.sum > 0 || r.qty > 0);
  if (rows.length) return rows;
  const total = moneyNum(deal.totalSum) || moneyNum(deal.budget);
  return [{ name: String(deal.title || 'Работы по заявке').trim(), unit: 'услуга', qty: 1, price: total, sum: total }];
}

export const actTotal = (deal) => actRows(deal).reduce((s, r) => s + r.sum, 0);

const field = (key, hint, value = '') => `<span class="f" contenteditable="true" data-k="${esc(key)}" data-ph="${esc(hint)}">${esc(value)}</span>`;
const DOC_STYLE = `
  .doc { page-break-before: always; }
  .form { text-align: right; font-size: 8.5pt; color: #333; line-height: 1.3; }
  .parties { width: 100%; border-collapse: collapse; margin-top: 3mm; font-size: 10pt; }
  .parties td { border: 0; padding: 1mm 0; vertical-align: bottom; }
  .parties td.l { width: 38mm; white-space: nowrap; }
  table.act { table-layout: fixed; font-size: 9pt; }
  table.act th { font-size: 8pt; font-weight: 600; overflow-wrap: anywhere; }
  table.act td { overflow-wrap: anywhere; }
  .parties td.b { width: 42mm; padding-left: 3mm; }
  .f { display: inline-block; min-width: 30mm; min-height: 1.2em; border-bottom: 1px solid #333; padding: 0 1mm; outline: none; }
  .f.w { display: block; }
  .f:empty::before { content: attr(data-ph); color: #999; font-size: 8.5pt; }
  .f:focus { background: #fff8d6; }
  .cap { text-align: center; font-size: 12.5pt; font-weight: 700; margin: 6mm 0 1mm; }
  .capmeta { display: flex; justify-content: center; gap: 10mm; font-size: 10pt; margin-bottom: 4mm; }
  .small { font-size: 8.5pt; color: #333; }
  .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 9mm; font-size: 10pt; }
  .signs .line { display: grid; grid-template-columns: 1fr 1fr 1.4fr; gap: 3mm; margin-top: 7mm; }
  .signs .line span { border-top: 1px solid #333; padding-top: 1mm; font-size: 8pt; color: #444; text-align: center; }
  .hint { margin: 0 0 4mm; padding: 6px 10px; background: #fff8d6; border: 1px solid #e3c96a; font: 12px Arial; }
  @media print { .hint { display: none; } .f:empty::before { content: ''; } .f:focus { background: none; } }
`;
// Поля, вписанные на странице, сохраняются: реквизиты исполнителя — для всех документов, заказчика — для этой заявки.
const DOC_SCRIPT = `<script>(function(){var K='qazgost_doc_fields',d={};try{d=JSON.parse(localStorage.getItem(K)||'{}')||{}}catch(e){}
document.querySelectorAll('.f[data-k]').forEach(function(el){var k=el.getAttribute('data-k');if(d[k]&&!el.textContent)el.textContent=d[k];
el.addEventListener('input',function(){var v=el.textContent.trim();document.querySelectorAll('.f[data-k="'+k+'"]').forEach(function(o){if(o!==el)o.textContent=v});
if(v)d[k]=v;else delete d[k];try{localStorage.setItem(K,JSON.stringify(d))}catch(e){}})})})();<\/script>`;

function actBody(deal, report) {
  const r = cleanReport(report);
  const rows = actRows(deal);
  const total = rows.reduce((s, x) => s + x.sum, 0);
  const number = report.number || statementNumber(deal.id);
  const closedAt = report.closedAt ? new Date(report.closedAt) : new Date();
  const dateStr = closedAt.toLocaleDateString('ru-RU');
  const period = `${deal.date || ''}${deal.dateEnd ? ` — ${deal.dateEnd}` : ''}`.trim() || dateStr;
  const c = `c.${String(deal.id || number)}`;
  const client = [deal.clientName || deal.contractor, deal.location, deal.phone || deal.clientPhone].filter((x) => !blank(x)).join(', ');
  return `<section class="doc">
<div class="form">Приложение 50 к приказу Министра финансов<br>Республики Казахстан от 20 декабря 2012 года № 562<br>Форма Р-1</div>
<table class="parties">
  <tr><td class="l">Заказчик</td><td>${field(`${c}.name`, 'полное наименование, адрес, телефон', client).replace('class="f"', 'class="f w"')}</td><td class="b">ИИН/БИН ${field(`${c}.bin`, '12 цифр')}</td></tr>
  <tr><td class="l">Исполнитель</td><td>${field('org.name', 'полное наименование, адрес, телефон').replace('class="f"', 'class="f w"')}</td><td class="b">ИИН/БИН ${field('org.bin', '12 цифр')}</td></tr>
  <tr><td class="l">Договор (контракт)</td><td colspan="2">№ ${field(`${c}.contract`, 'номер')} от ${field(`${c}.contractDate`, 'дата')}</td></tr>
</table>
<div class="cap">АКТ ВЫПОЛНЕННЫХ РАБОТ (ОКАЗАННЫХ УСЛУГ)</div>
<div class="capmeta"><span>Номер документа: <b>${esc(number)}</b></span><span>Дата составления: <b>${esc(dateStr)}</b></span></div>
<table class="act"><colgroup><col style="width:9mm"><col><col style="width:23mm"><col style="width:25mm"><col style="width:17mm"><col style="width:19mm"><col style="width:22mm"><col style="width:25mm"></colgroup><thead>
<tr><th rowspan="2">№ п/п</th><th rowspan="2">Наименование работ (услуг)</th><th rowspan="2">Дата выполнения работ (оказания услуг)</th><th rowspan="2">Сведения об отчёте (дата, номер, количество страниц) — при наличии</th><th rowspan="2">Единица измерения</th><th colspan="3">Выполнено работ (оказано услуг)</th></tr>
<tr><th>количество</th><th>цена за единицу</th><th>стоимость</th></tr>
<tr>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<th style="text-align:center;font-weight:400">${n}</th>`).join('')}</tr>
</thead><tbody>
${rows.map((x, i) => `<tr><td class="n">${i + 1}</td><td>${esc(x.name)}</td><td>${esc(period)}</td><td></td><td>${esc(x.unit)}</td><td class="r">${fmtNum(x.qty)}</td><td class="r">${fmtSum(x.price)}</td><td class="r">${fmtSum(x.sum)}</td></tr>`).join('\n')}
<tr><td colspan="5" class="r"><b>Итого</b></td><td class="r">${fmtNum(rows.reduce((s, x) => s + x.qty, 0))}</td><td class="r">х</td><td class="r"><b>${fmtSum(total)}</b></td></tr>
</tbody></table>
<p class="small" style="margin-top:4mm">Сведения об использовании запасов, полученных от заказчика: ${field(`${c}.stock`, 'наименование, количество, стоимость — если были')}</p>
<p class="small">Приложение: перечень документации${r.equipment.length ? ' — справка о работе техники' : ''}, на ${field(`${c}.pages`, 'число')} страниц</p>
<div class="signs">
  <div><b>Сдал (Исполнитель)</b><div class="line"><span>должность</span><span>подпись</span><span>расшифровка подписи</span></div><div style="margin-top:5mm">М.П.</div></div>
  <div><b>Принял (Заказчик)</b><div class="line"><span>должность</span><span>подпись</span><span>расшифровка подписи</span></div><div style="margin-top:5mm">Дата подписания (принятия) работ (услуг) ____________ &nbsp; М.П.</div></div>
</div>
</section>`;
}

function machineryBody(deal, report) {
  const r = cleanReport(report);
  if (!r.equipment.length) return '';
  const number = report.number || statementNumber(deal.id);
  const closedAt = report.closedAt ? new Date(report.closedAt) : new Date();
  const hours = r.equipment.reduce((s, e) => s + e.hours, 0);
  const period = `${deal.date || ''}${deal.dateEnd ? ` — ${deal.dateEnd}` : ''}`.trim();
  return `<section class="doc">
<div class="cap">СПРАВКА О РАБОТЕ ТЕХНИКИ</div>
<div class="capmeta"><span>к акту № <b>${esc(number)}</b> от <b>${esc(closedAt.toLocaleDateString('ru-RU'))}</b></span></div>
<div class="meta">
  <b>Объект</b><span>${esc(deal.title || '—')}</span>
  <b>Адрес</b><span>${esc(deal.location || '—')}</span>
  <b>Заказчик</b><span>${esc(deal.clientName || deal.contractor || '—')}</span>
  <b>Период работ</b><span>${esc(period || '—')}${r.workDays ? ` (${fmtNum(r.workDays)} раб. дн.)` : ''}</span>
</div>
<table style="margin-top:5mm"><thead><tr><th>№</th><th>Техника</th><th>Госномер</th><th>Машинист (водитель)</th><th class="r">Отработано, ч</th></tr></thead><tbody>
${r.equipment.map((e, i) => `<tr><td class="n">${i + 1}</td><td>${esc(e.name)}</td><td>${esc(e.plate)}</td><td>${esc(e.driver)}</td><td class="r">${fmtNum(e.hours)}</td></tr>`).join('\n')}
<tr><td colspan="4" class="r"><b>Всего машино-часов</b></td><td class="r"><b>${fmtNum(hours)}</b></td></tr>
</tbody></table>
<div class="signs">
  <div><b>Исполнитель</b><div class="line"><span>должность</span><span>подпись</span><span>расшифровка подписи</span></div></div>
  <div><b>Заказчик</b><div class="line"><span>должность</span><span>подпись</span><span>расшифровка подписи</span></div></div>
</div>
</section>`;
}

/** Комплект документов закрытия одной страницей для печати: выписка, акт Р-1, справка о работе техники. */
export function closingDocsHtml(deal = {}, report = {}) {
  const base = statementHtml(deal, report);
  const style = base.split('<style>')[1].split('</style>')[0];
  const statement = base.split('<body>')[1].split('</body>')[0].replace(/<button class="print"[\s\S]*?<\/button>/, '');
  const number = report.number || statementNumber(deal.id);
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Документы по заявке ${esc(number)}</title>
<style>${style}${DOC_STYLE}</style></head><body>
<button class="print" onclick="window.print()">Печать / PDF</button>
<p class="hint">Три документа подряд: выписка, акт выполненных работ и справка о работе техники. Пустые поля (БИН, договор, реквизиты исполнителя) можно вписать прямо здесь — щёлкните по линии. Реквизиты исполнителя запомнятся для следующих документов.</p>
${statement}
${actBody(deal, report)}
${machineryBody(deal, report)}
${DOC_SCRIPT}
</body></html>`;
}

/** Открывает комплект документов в новой вкладке */
export function openClosingDocs(deal, report) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(closingDocsHtml(deal, report));
  w.document.close();
  return true;
}
