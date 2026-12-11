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

test('полотно: многодневная работа переносится на следующую неделю, дорожки не наезжают', async () => {
  const { canvasWeeks, canvasRange } = await import('./calendarViews.js');
  const items = [
    { id: 'a', title: 'Ступени', start: '2026-10-16', end: '2026-10-23' }, // пт → пт следующей недели
    { id: 'b', title: 'Подготовка', start: '2026-10-18', end: '2026-10-19' },
    { id: 'c', title: 'Разбивка осей', start: '2026-10-18', end: '2026-10-19' },
  ];
  const weeks = canvasWeeks(items, '2026-10-12', 2, '2026-10-20', 0);
  assert.equal(weeks[0].monday, '2026-10-12');
  const w1 = weeks[0].bars.find((b) => b.item.id === 'a');
  assert.deepEqual([w1.col, w1.span, w1.cutR], [4, 3, true]);
  const w2 = weeks[1].bars.find((b) => b.item.id === 'a');
  assert.deepEqual([w2.col, w2.span, w2.cutL, w2.cutR], [0, 5, true, false]);
  // во второй неделе три полосы пересекаются в понедельник → три дорожки
  assert.equal(weeks[1].lanes, 3);
  assert.equal(weeks[0].days[6].rest, true);
  assert.equal(weeks[1].days[1].today, true);
  const r = canvasRange(items, '2026-12-11');
  assert.equal(r.from, '2022-12-26'); // понедельник недели с 1 января 2023
  assert.ok(r.weeks >= 208); // до декабря 2027
  assert.equal(canvasRange([{ id: 'x', title: 'Старая', start: '2021-05-04' }], '2026-12-11').from, '2021-05-03');
  assert.equal(canvasRange([{ id: 'y', title: 'Очень старая', start: '2015-01-01' }], '2026-12-11').from, '2019-12-30');
});
