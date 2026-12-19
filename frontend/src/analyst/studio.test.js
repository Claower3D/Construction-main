import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, stageId, stageIndex, columnOf, moneyOf, weekDays, weekRows, boardCards, nextUp, objectCards, sortCards, growth, areaPath, toCsv, addDays } from './studio.js';

const ev = (id, status, date, dateEnd, extra = {}) => ({ id, title: `Заявка ${id}`, status, date, dateEnd, contractor: 'ТОО Клиент', ...extra });

test('стадии: девять шагов, статусы раскладываются как в карточке заявки', () => {
  assert.equal(STAGES.length, 9);
  assert.equal(stageId('Новая'), 'new');
  assert.equal(stageId('report'), 'report');
  assert.equal(stageId('analyst_review'), 'analyst_review');
  assert.equal(stageId('Успешно'), 'closed');
  assert.equal(stageId('В работе'), 'in_progress');
  assert.equal(stageId('что-то своё'), 'in_progress');
  assert.equal(stageIndex('closed'), 8);
  assert.deepEqual(['in_progress', 'report', 'analyst_review', 'Закрыта'].map((s) => columnOf({ status: s })), ['work', 'report', 'analyst', 'closed']);
});

test('сумма заявки: число, строка с пробелами и знаком валюты, пусто', () => {
  assert.equal(moneyOf({ totalSum: 995186 }), 995186);
  assert.equal(moneyOf({ budget: '1 250 000 ₸' }), 1250000);
  assert.equal(moneyOf({ budget: '0 ₸' }), 0);
  assert.equal(moneyOf({}), 0);
});

test('неделя начинается с понедельника', () => {
  assert.deepEqual(weekDays('2026-12-19'), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  assert.equal(weekDays('2026-12-14')[0], '2026-12-14');
  assert.equal(weekDays('2026-12-20')[0], '2026-12-14');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('неделя полосами: обрезка по краям недели, дорожки без наложений, чужие недели не попадают', () => {
  const days = weekDays('2026-12-16');
  const rows = weekRows([
    ev('a', 'in_progress', '2026-12-10', '2026-12-15'),
    ev('b', 'in_progress', '2026-12-15', '2026-12-17'),
    ev('c', 'Успешно', '2026-12-18', '2026-12-25'),
    ev('d', 'in_progress', '2026-11-01', '2026-11-05'),
    ev('e', 'Отказ', '2026-12-16', '2026-12-16'),
    ev('f', 'new', 'скоро', ''),
    ev('g', 'new', '2026-12-16', '', { contractor: 'Завод' }),
  ], days, '2026-12-16');
  assert.deepEqual(rows.map((r) => r.name), ['ТОО Клиент', 'Завод']);
  const [a, b, c] = rows[0].items;
  assert.deepEqual({ from: a.from, to: a.to, before: a.before, state: a.state }, { from: 0, to: 1, before: true, state: 'late' });
  assert.deepEqual({ from: b.from, to: b.to, state: b.state, lane: b.lane }, { from: 1, to: 3, state: 'now', lane: 1 });
  assert.deepEqual({ from: c.from, to: c.to, after: c.after, state: c.state, lane: c.lane }, { from: 4, to: 6, after: true, state: 'done', lane: 0 });
  assert.equal(rows[0].lanes, 2);
  assert.deepEqual({ from: rows[1].items[0].from, to: rows[1].items[0].to }, { from: 2, to: 2 });
});

test('доска: колонки, поиск, работы завода и отказы не показываются', () => {
  const events = [ev(1, 'in_progress', '2026-12-01'), ev(2, 'report', '2026-12-02'), ev(3, 'analyst_review', '2026-12-05'), ev(4, 'analyst_review', '2026-12-03'),
    ev(5, 'Закрыта', '2026-11-01'), ev(6, 'Отказ', '2026-12-01'), ev(7, 'in_progress', '2026-12-01', '', { vipWorkId: 'k1' })];
  const b = boardCards(events);
  assert.deepEqual([b.work.length, b.report.length, b.analyst.length, b.closed.length], [1, 1, 2, 1]);
  assert.deepEqual(b.analyst.map((e) => e.id), [4, 3]); // кто ждёт дольше — выше
  assert.equal(boardCards(events, 'заявка 2').report.length, 1);
  assert.equal(boardCards(events, 'заявка 2').work.length, 0);
});

test('«дальше»: сначала те, кто ждёт аналитика, потом учёт, потом ближайшие сроки', () => {
  const events = [ev(1, 'in_progress', '2026-12-18', '2026-12-22'), ev(2, 'report', '2026-12-02'), ev(3, 'analyst_review', '2026-12-05'), ev(4, 'in_progress', '2026-12-01', '2026-12-10')];
  const n = nextUp(events, '2026-12-19');
  assert.equal(n.main.event.id, 3);
  assert.equal(n.main.kind, 'analyst');
  assert.deepEqual(n.rest.map((r) => [r.event.id, r.kind]), [[2, 'report'], [1, 'soon']]);
  assert.equal(n.waiting, 1);
  assert.equal(nextUp([], '2026-12-19').main, null);
});

test('карточки объектов: прогресс по стадии, срок, просрочка; объект с графиком — по работам', () => {
  const cards = objectCards([ev(1, 'in_progress', '2026-12-01', '2026-12-11', { budget: '500 000 ₸' }), ev(2, 'Закрыта', '2026-11-01', '2026-11-10'), ev(3, 'new', '', '')],
    [{ id: 'fac1', name: 'Завод', address: 'Караганда', works: 17, done: 13, overdue: 1 }], '2026-12-16');
  const c1 = cards.find((c) => c.id === '1');
  assert.deepEqual({ stage: c1.stage, progress: c1.progress, sum: c1.sum, timeUsed: c1.timeUsed, lateDays: c1.lateDays }, { stage: 5, progress: 63, sum: 500000, timeUsed: 100, lateDays: 5 });
  assert.equal(cards.find((c) => c.id === '2').closed, true);
  assert.equal(cards.find((c) => c.id === '2').lateDays, 0);
  const vip = cards.find((c) => c.id === 'vip:fac1');
  assert.deepEqual({ progress: vip.progress, stageLabel: vip.stageLabel, overdue: vip.overdue }, { progress: 76, stageLabel: '13 из 17 работ', overdue: 1 });
  assert.deepEqual(sortCards(cards, 'due').map((c) => c.id), ['1', '3', 'vip:fac1', '2']);
  assert.equal(sortCards(cards, 'sum')[0].id, '1');
});

test('рост, график и CSV', () => {
  assert.equal(growth(119, 100), 19);
  assert.equal(growth(5, 0), null);
  const p = areaPath([0, 10, 5], 200, 100, 0);
  assert.equal(p.pts.length, 3);
  assert.deepEqual([p.pts[0].y, p.pts[1].y, p.pts[2].y], [100, 0, 50]);
  assert.ok(p.line.startsWith('M0,100 C') && p.area.endsWith('Z'));
  assert.deepEqual(areaPath([], 10, 10), { line: '', area: '', pts: [], max: 0 });
  const csv = toCsv([{ title: 'Название', key: 'n' }, { title: 'Сумма', get: (r) => r.s * 2 }], [{ n: 'Плита; "ПК"', s: 5 }, { n: 'Песок', s: 1 }]);
  assert.equal(csv, 'Название;Сумма\r\n"Плита; ""ПК""";10\r\nПесок;2');
});
