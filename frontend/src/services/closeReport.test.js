import test from 'node:test';
import assert from 'node:assert/strict';
import { reportGaps, reportTotals, reportFromEstimate, cleanReport, statementNumber, statementHtml, actRows, actTotal, closingDocsHtml } from './closeReport.js';

test('пробелы: те же правила, что на сервере', () => {
  assert.deepEqual(reportGaps(null), ['Учёт не заполнен']);
  const gaps = reportGaps({ materials: [], equipment: [{ name: 'Экскаватор', hours: 0 }], people: [{ name: 'Ержан', hours: 0 }] });
  assert.deepEqual(gaps, ['Не указаны материалы', 'Техника «Экскаватор»: нет госномера', 'Техника «Экскаватор»: нет часов', '«Ержан»: нет часов']);
  assert.deepEqual(reportGaps({
    materials: [{ name: 'Бетон', qty: 4 }], equipment: [{ name: 'Кран', plate: '123ABC09', hours: '6' }], people: [{ name: 'Ержан', hours: 8 }],
  }), []);
});

test('итоги учёта', () => {
  const t = reportTotals({
    materials: [{ name: 'Бетон', qty: 4, price: 25000 }, { name: '', qty: 9, price: 9 }],
    equipment: [{ name: 'Кран', plate: 'a', hours: 6 }, { name: 'Вышка', plate: 'b', hours: '2,5' }],
    people: [{ name: 'Ержан', hours: 16 }, { name: 'Данияр', hours: 8 }],
  });
  assert.deepEqual(t, { materialsSum: 100000, materials: 1, equipment: 2, equipmentHours: 8.5, people: 2, manHours: 24 });
});

test('черновик из сметы: материалы и техника отдельно, работы пропускаются', () => {
  const r = reportFromEstimate([
    { name: 'Бетон М350', unit: 'м³', qty: 24, price: 24500, source: 'materials_marketplace' },
    { name: 'Аренда: Автокран XCMG', unit: 'смена', qty: 3, price: 112000, source: 'equipment_marketplace' },
    { name: 'Строительно-монтажные работы бригады', unit: 'компл.', qty: 1, source: 'labor' },
  ]);
  assert.equal(r.materials.length, 1);
  assert.deepEqual(r.equipment, [{ name: 'Автокран XCMG', plate: '', driver: '', hours: 24 }]);
});

test('чистка: госномер заглавными, пустые строки убраны', () => {
  const c = cleanReport({ equipment: [{ name: 'Кран', plate: '123 abc 09', hours: '6' }, { name: '', plate: '' }], people: [{ name: '', hours: 0 }] });
  assert.equal(c.equipment.length, 1);
  assert.equal(c.equipment[0].plate, '123 ABC 09');
  assert.equal(c.equipment[0].hours, 6);
  assert.equal(c.people.length, 0);
});

test('выписка: номер и экранирование', () => {
  assert.equal(statementNumber('evt_1712345', new Date(2026, 11, 11)), 'QG-20261211-2345');
  const html = statementHtml({ id: '1', title: 'Склад <A>' }, { number: 'QG-1', materials: [{ name: 'Бетон', unit: 'м³', qty: 2, price: 1000 }] });
  assert.match(html, /Выписка по заявке № QG-1/);
  assert.match(html, /Склад &lt;A&gt;/);
  assert.match(html, /2 000 ₸/);
});

test('акт: строки из сметы заявки, без сметы — одна строка на сумму заявки', () => {
  const deal = { title: 'Монтаж колец', budget: '1 250 000 ₸', estimateItems: [
    { name: ' Кольцо КС 15-9 ', unit: 'шт', qty: 6, price: 28000 },
    { name: 'Работа манипулятора', unit: 'смена', qty: '1,5', price: 90000, sum: 135000 },
    { name: '', qty: 3, price: 10 },
  ] };
  const rows = actRows(deal);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { name: 'Кольцо КС 15-9', unit: 'шт', qty: 6, price: 28000, sum: 168000 });
  assert.equal(rows[1].qty, 1.5);
  assert.equal(actTotal(deal), 303000);
  assert.deepEqual(actRows({ title: 'Обследование', budget: '1 250 000 ₸' }), [{ name: 'Обследование', unit: 'услуга', qty: 1, price: 1250000, sum: 1250000 }]);
  assert.equal(actRows({}).length, 1);
});

test('комплект документов: выписка, акт Р-1 и справка о технике с госномерами', () => {
  const deal = { id: 'D-5521', title: 'Септик <под ключ>', clientName: 'ИП Ахметов', location: 'Караганда', date: '01.12.2026', dateEnd: '05.12.2026', estimateItems: [{ name: 'Монтаж септика', unit: 'компл', qty: 1, price: 450000 }] };
  const report = { number: 'QG-20261205-5521', closedAt: '2026-12-05T10:00:00Z', equipment: [{ name: 'Манипулятор', plate: '123abc09', driver: 'Сериков', hours: 6 }, { name: 'Экскаватор', plate: '777KZ09', driver: '', hours: '4,5' }], people: [], materials: [] };
  const html = closingDocsHtml(deal, report);
  assert.match(html, /Выписка по заявке № QG-20261205-5521/);
  assert.match(html, /АКТ ВЫПОЛНЕННЫХ РАБОТ \(ОКАЗАННЫХ УСЛУГ\)/);
  assert.match(html, /Форма Р-1/);
  assert.match(html, /Монтаж септика/);
  assert.match(html, /<b>450 000<\/b>/);
  assert.match(html, /СПРАВКА О РАБОТЕ ТЕХНИКИ/);
  assert.match(html, /123ABC09/);
  assert.match(html, /Всего машино-часов<\/b><\/td><td class="r"><b>10,5<\/b>/);
  assert.ok(!html.includes('<под ключ>'), 'название объекта экранировано');
  assert.equal((html.match(/<button class="print"/g) || []).length, 1);
  assert.ok(html.includes('data-k="org.bin"') && html.includes('data-k="c.D-5521.bin"'));
  // без техники справки нет, акт остаётся
  const noMach = closingDocsHtml(deal, { ...report, equipment: [] });
  assert.ok(!noMach.includes('СПРАВКА О РАБОТЕ ТЕХНИКИ'));
  assert.match(noMach, /Форма Р-1/);
});
