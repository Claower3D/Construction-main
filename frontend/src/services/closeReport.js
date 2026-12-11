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
