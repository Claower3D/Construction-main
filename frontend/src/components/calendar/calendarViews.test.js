import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, mondayOf, windowDays, rangeLabel, dayLabel, timelineRows, agendaDays, normalize } from './calendarViews.js';

test('окно дней и подписи', () => {
  assert.equal(mondayOf('2026-11-28'), '2026-11-23');
  assert.equal(mondayOf('2026-11-23'), '2026-11-23');
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  const days = windowDays('2026-11-16', 15, '2026-11-28', 0);
  assert.equal(days.length, 15);
  assert.equal(days[0].wd, 'Пн');
  assert.equal(days[12].today, true);
  assert.equal(days[6].rest, true); // 22 ноября — воскресенье
  assert.equal(rangeLabel('2026-11-16', '2026-11-30'), '16–30 ноября 2026');
  assert.equal(rangeLabel('2026-11-24', '2026-12-07'), '24 ноября — 7 декабря 2026');
  assert.equal(dayLabel('2026-11-30'), 'понедельник, 30 ноября');
});

test('событие без даты отбрасывается, конец раньше начала выравнивается', () => {
  const n = normalize([{ id: 1, title: 'A', start: '2026-11-05', end: '2026-11-01' }, { id: 2, title: 'B' }, { id: 3, start: '2026-11-02', group: ' ' }]);
  assert.equal(n.length, 2);
  assert.equal(n[0].end, '2026-11-05');
  assert.equal(n[1].group, 'Без объекта');
  assert.equal(n[1].title, 'Без названия');
});

test('таймлайн: группы, обрезка по окну и дорожки без наложений', () => {
  const items = [
    { id: 1, title: 'Фундамент', start: '2026-11-18', end: '2026-11-21', group: 'Береке' },
    { id: 2, title: 'Проверка', start: '2026-11-20', end: '2026-11-24', group: 'Береке' }, // пересекается с первой
    { id: 3, title: 'Перекрытие', start: '2026-11-26', end: '2026-12-05', group: 'Береке' }, // уходит за окно
    { id: 4, title: 'Кровля', start: '2026-11-10', end: '2026-11-17', group: 'Самал' }, // началась до окна
    { id: 5, title: 'Мимо', start: '2026-12-10', end: '2026-12-12', group: 'Самал' },
  ];
  const rows = timelineRows(items, '2026-11-16', 15);
  assert.deepEqual(rows.map((r) => [r.name, r.bars.length, r.lanes]), [['Береке', 3, 2], ['Самал', 1, 1]]);
  const [b1, b2, b3] = rows[0].bars;
  assert.deepEqual([b1.col, b1.span, b1.lane], [2, 4, 0]);
  assert.deepEqual([b2.col, b2.span, b2.lane], [4, 5, 1]);
  assert.deepEqual([b3.col, b3.span, b3.lane, b3.cutR], [10, 5, 0, true]);
  const k = rows[1].bars[0];
  assert.deepEqual([k.col, k.span, k.cutL], [0, 2, true]);
});

test('список: событие стоит в день начала, начатое раньше — в первый день окна', () => {
  const items = [
    { id: 1, title: 'Б', start: '2026-11-28', time: '16:00' },
    { id: 2, title: 'А', start: '2026-11-28', time: '07:30' },
    { id: 3, title: 'Давно идёт', start: '2026-11-20', end: '2026-11-29' },
    { id: 4, title: 'Позже', start: '2026-12-20' },
  ];
  const days = agendaDays(items, '2026-11-27', 7);
  assert.deepEqual(days.map((d) => [d.iso, d.list.map((x) => x.item.id)]), [['2026-11-27', [3]], ['2026-11-28', [2, 1]]]);
  assert.equal(days[0].list[0].carried, true);
});
