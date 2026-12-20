// Проверка книги сметчика. Запуск: node --test src/components/smeta/normBook.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, normBookSheets, canSeeNormBook, normBookFileName } from './normBook.js';

const book = {
  priceDate: 'ноябрь 2026', baseCity: 'Алматы', ref: { area: 20, perimeter: 18, height: 2.7, doors: 1, windows: 1 },
  rates: [
    { key: 'w.floor.laminate', name: 'Укладка ламината', unit: 'м²', price: 2500, kind: 'work', source: 'Прайс', url: 'https://example.kz', verified: true, tier: 'эконом, стандарт' },
    { key: 'm.sand', name: 'Песок', unit: 'м³', price: 9000, kind: 'material', source: 'Оценка QazGost', verified: false, note: 'нет прайса', pack: 1 },
  ],
  maps: [
    { id: 'floors', title: 'Полы', group: 'Отделка', base: 'Контур пола', params: [{ key: 'cover', label: 'Покрытие', default: 0, min: 0, max: 1, options: [{ value: 0, label: 'Ламинат' }, { value: 1, label: 'Керамогранит' }] }, { key: 'screed', label: 'Толщина стяжки', unit: 'мм', default: 50, min: 30, max: 100 }],
      lines: [{ stage: 'Покрытие', key: 'w.floor.laminate', name: 'Укладка ламината', unit: 'м²', kind: 'work', qty: 20, perM2: 1, price: 2500, why: 'площадь 20 м²', scenarios: ['стандарт', 'эконом'] },
        { stage: 'Стяжка', key: 'm.sand', name: 'Песок', unit: 'м³', kind: 'material', qty: 1.1, perM2: 0.055, price: 9000, why: 'раствор 1 м³ × 1,1', scenarios: ['стандарт', 'эконом', 'премиум'], condition: 'Стяжка: Да' }] },
    { id: 'other', title: 'Прочее', group: 'Разное', params: [], lines: [] },
  ],
  regions: { Шымкент: 0.92, Алматы: 1, Астана: 1.05 },
};

test('CSV с «;», кавычками и переносом внутри ячейки', () => {
  assert.deepEqual(parseCsv('\uFEFFКод;Имя\r\na;"Труба ""ПНД""; 32 мм"\r\nb;"две\nстроки"\r\n'), [['Код', 'Имя'], ['a', 'Труба "ПНД"; 32 мм'], ['b', 'две\nстроки']]);
  assert.deepEqual(parseCsv(''), []);
});

test('книга сметчика: расценки, нормы, параметры, регионы и большая база', () => {
  const base = parseCsv('Код;Наименование;Ед.;Цена, ₸ (Алматы);Вид;Раздел;Источник;Отметка проверки;Новая цена;Комментарий сметчика\r\nx1;Бетон В25;м³;26850,5;материал;concrete;satu;;;\r\n');
  const sheets = normBookSheets(book, base, new Date(2026, 11, 20));
  assert.deepEqual(sheets.map((s) => s.name), ['Как пользоваться', 'Расценки', 'Нормы', 'Параметры', 'Регионы', 'База цен']);
  sheets.forEach((s) => { assert.ok(s.name.length <= 31); s.rows.forEach((r) => assert.ok(r.length <= s.widths.length, s.name)); });
  const by = Object.fromEntries(sheets.map((s) => [s.name, s.rows]));
  assert.deepEqual(by['Расценки'][1].slice(0, 8), ['w.floor.laminate', 'Укладка ламината', 'м²', 'работа', 2500, '', 'эконом, стандарт', 'да']);
  assert.equal(by['Расценки'][2][7], 'оценка');
  assert.deepEqual(by['Расценки'][0].slice(-3), ['Новая цена', 'Источник новой цены', 'Комментарий']); // графы для сметчика пустые
  assert.deepEqual(by['Расценки'][1].slice(-3), ['', '', '']);
  assert.deepEqual(by['Нормы'][1].slice(0, 12), ['Полы', 'Покрытие', 'w.floor.laminate', 'Укладка ламината', 'работа', 'м²', 20, 1, 'площадь 20 м²', 'стандарт, эконом', '', 2500]);
  assert.equal(by['Нормы'][2][9], 'все');
  assert.equal(by['Нормы'][2][10], 'Стяжка: Да');
  assert.equal(by['Параметры'][1][4], 'Ламинат (по умолчанию) / Керамогранит');
  assert.equal(by['Параметры'][2][4], 'по умолчанию 50 мм, от 30 до 100');
  assert.equal(by['Параметры'][3][3], '— параметров нет —');
  assert.deepEqual(by['Регионы'].slice(1).map((r) => r[0]), ['Алматы', 'Астана', 'Шымкент']);
  assert.equal(by['База цен'][1][3], 26850.5); // цена — число, а не текст
  assert.ok(by['Как пользоваться'].some((r) => String(r[1] || r[0]).includes('2 расценок') || String(r[1]).includes('Все 2')));
  // без большой базы книга тоже собирается
  assert.equal(normBookSheets(book, null).length, 5);
});

test('выгрузку видят только сотрудники', () => {
  assert.ok(canSeeNormBook({ role: 'engineer' }) && canSeeNormBook({ role: 'Admin' }) && canSeeNormBook({ role: 'analyst' }));
  assert.ok(!canSeeNormBook({ role: 'customer' }) && !canSeeNormBook(null) && !canSeeNormBook({ role: 'executor' }));
  assert.match(normBookFileName(new Date('2026-12-20T10:00:00Z')), /^QazGost_сметные_нормы_и_цены_2026-12-20\.xlsx$/);
});
