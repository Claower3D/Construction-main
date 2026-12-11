import test from 'node:test';
import assert from 'node:assert/strict';
import { reportGaps, reportTotals, reportFromEstimate, cleanReport, statementNumber, statementHtml } from './closeReport.js';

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
