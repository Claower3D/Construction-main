import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toMin, fromMin, normalizeDoc, sessionError, sessionsOn, bookedHours, followersOf, wouldCycle, moveSession, scaleDays, stepDate,
  layLanes, plannerRows, plannerStats, monthGrid, dayItems, moveTask, taskStats, sessionsFromDeals, paletteItems, notices, demoDay, hasDemo, removeDemo, freeHours, nextSession, agenda,
} from './planner.js';

const S = (id, who, start, end, extra = {}) => ({ id, title: `Сессия ${id}`, who, date: '2026-12-17', start, end, ...extra });
const docOf = (sessions, more = {}) => normalizeDoc({ people: [{ id: 'p1', name: 'Марат', group: 'Инженеры' }, { id: 'p2', name: 'Бригада №1', group: 'Бригады' }], sessions, ...more });

test('время: разбор и запись', () => {
  assert.equal(toMin('09:30'), 570);
  assert.equal(toMin('9:05'), 545);
  assert.equal(toMin('24:00'), 1440);
  assert.equal(toMin('25:00'), null);
  assert.equal(toMin('10:75'), null);
  assert.equal(toMin(''), null);
  assert.equal(fromMin(585), '09:45');
});

test('документ: битые записи отбрасываются, ссылки на удалённое очищаются', () => {
  const d = normalizeDoc({ people: [{ id: 'p1', name: ' Марат ' }, { id: 'p2' }], sessions: [S('a', 'p1', '09:00', '10:00', { follows: 'нет', kind: 'странный' }), S('b', 'нет', '10:00', '09:00'), S('c', 'ушёл', '11:00', '12:00', { dateEnd: '2026-12-10' })],
    tasks: [{ id: 't1', title: 'Смета', col: 'нет', who: 'p9' }, { id: 't2' }], events: [{ id: 'e1', title: 'Планёрка', date: '2026-12-17', time: '99:99' }, { id: 'e2', title: 'Без даты' }] });
  assert.deepEqual(d.people, [{ id: 'p1', name: 'Марат', role: '', group: 'Команда' }]);
  assert.deepEqual(d.sessions.map((s) => [s.id, s.who, s.follows, s.kind, s.dateEnd]), [['a', 'p1', '', 'work', ''], ['c', '', '', 'work', '']]);
  assert.deepEqual(d.tasks, [{ id: 't1', title: 'Смета', project: '', who: '', due: '', col: 'todo', urgent: false }]);
  assert.deepEqual(d.events, [{ id: 'e1', title: 'Планёрка', date: '2026-12-17', time: '' }]);
  assert.deepEqual(normalizeDoc('мусор'), { v: 1, people: [], sessions: [], tasks: [], events: [], workLinks: {} });
});

test('проверка сессии перед сохранением', () => {
  assert.equal(sessionError(S('a', 'p1', '09:00', '10:00')), '');
  assert.match(sessionError({ ...S('a', 'p1', '09:00', '10:00'), title: ' ' }), /что за сессия/);
  assert.match(sessionError(S('a', 'p1', '10:00', '10:00')), /позже начала/);
  assert.match(sessionError(S('a', 'p1', '10:00', '10:10')), /короче 15/);
  assert.match(sessionError(S('a', 'p1', '10:00', '11:00', { dateEnd: '2026-12-01' })), /раньше даты начала/);
});

test('часы: многодневная сессия считается каждый день, «под вопросом» не считается', () => {
  const d = docOf([S('a', 'p1', '09:00', '11:30'), S('b', 'p1', '13:00', '14:00', { state: 'pencilled' }), S('c', 'p1', '15:00', '17:00', { dateEnd: '2026-12-19' })]);
  assert.equal(sessionsOn(d, '2026-12-18').length, 1);
  assert.equal(bookedHours(d, 'p1', ['2026-12-17']), 4.5);
  assert.equal(bookedHours(d, 'p1', ['2026-12-17', '2026-12-18', '2026-12-19']), 8.5);
  assert.equal(bookedHours(d, 'p2', ['2026-12-17']), 0);
});

test('следом идущие: цепочка, ветвление и защита от кольца', () => {
  const d = docOf([S('a', 'p1', '09:00', '10:00'), S('b', 'p1', '10:00', '11:00', { follows: 'a' }), S('c', 'p2', '11:00', '12:00', { follows: 'b' }), S('d', 'p2', '13:00', '14:00', { follows: 'a' }), S('e', 'p2', '15:00', '16:00')]);
  assert.deepEqual(followersOf(d, 'a').sort(), ['b', 'c', 'd']);
  assert.deepEqual(followersOf(d, 'c'), []);
  assert.equal(wouldCycle(d, 'a', 'c'), true);
  assert.equal(wouldCycle(d, 'a', 'a'), true);
  assert.equal(wouldCycle(d, 'e', 'c'), false);
  assert.equal(wouldCycle(d, 'e', ''), false);
});

test('сдвиг: сессия тянет за собой всех следом, шаг 15 минут, за сутки никто не выходит', () => {
  const d = docOf([S('a', 'p1', '09:00', '10:00'), S('b', 'p1', '10:00', '11:00', { follows: 'a' }), S('c', 'p2', '22:00', '23:30', { follows: 'b' }), S('z', 'p2', '08:00', '09:00')]);
  const r = moveSession(d, 'a', { minutes: 22 });
  assert.deepEqual([r.moved, r.minutes], [2, 15]);
  assert.deepEqual(r.doc.sessions.map((s) => `${s.id} ${s.start}-${s.end}`), ['a 09:15-10:15', 'b 10:15-11:15', 'c 22:15-23:45', 'z 08:00-09:00']);
  assert.equal(moveSession(d, 'a', { minutes: 120 }).minutes, 30); // упирается в конец суток по «c»
  assert.equal(moveSession(d, 'z', { minutes: -600 }).doc.sessions.find((s) => s.id === 'z').start, '00:00');
  const byDay = moveSession(docOf([S('a', 'p1', '09:00', '10:00', { dateEnd: '2026-12-18' }), S('b', 'p1', '10:00', '11:00', { follows: 'a' })]), 'a', { days: 2 });
  assert.deepEqual(byDay.doc.sessions.map((s) => [s.date, s.dateEnd]), [['2026-12-19', '2026-12-20'], ['2026-12-19', '']]);
  assert.equal(moveSession(d, 'a', { minutes: 4 }).moved, 0);
  assert.equal(moveSession(d, 'нет', { minutes: 60 }).doc, d);
});

test('шкалы: неделя, месяц и листание', () => {
  assert.equal(scaleDays('day', '2026-12-17').length, 1);
  assert.deepEqual([scaleDays('week', '2026-12-17')[0], scaleDays('week', '2026-12-17')[6]], ['2026-12-14', '2026-12-20']);
  assert.equal(scaleDays('month', '2026-12-17').length, 31);
  assert.equal(scaleDays('month', '2027-02-10').length, 28);
  assert.equal(stepDate('day', '2026-12-31', 1), '2027-01-01');
  assert.equal(stepDate('week', '2026-12-17', -1), '2026-12-10');
  assert.equal(stepDate('month', '2026-12-17', 1), '2027-01-01');
  assert.equal(stepDate('month', '2026-01-31', 1), '2026-02-01');
});

test('дорожки: пересекающиеся отрезки расходятся, соседние остаются в одной', () => {
  const items = [{ a: 0, b: 10 }, { a: 5, b: 15 }, { a: 10, b: 20 }, { a: 12, b: 13 }];
  assert.equal(layLanes(items), 3);
  assert.deepEqual(items.map((i) => i.lane), [0, 1, 0, 2]);
  assert.equal(layLanes([]), 1);
});

test('строки планера: день в процентах окна 08–19, неделя в долях дней, «Не назначено» отдельной строкой', () => {
  const d = docOf([S('a', 'p1', '08:00', '13:30'), S('b', 'p1', '12:00', '14:00'), S('c', '', '18:00', '21:00'), S('n', 'p2', '05:00', '07:00'), S('w', 'p2', '09:00', '10:00', { date: '2026-12-12', dateEnd: '2026-12-15' })]);
  const day = plannerRows(d, 'day', '2026-12-17');
  assert.deepEqual(day.rows.map((r) => r.person.name), ['Марат', 'Бригада №1', 'Не назначено']);
  assert.deepEqual(day.rows[0].items.map((i) => [i.s.id, i.a, i.b, i.lane]), [['a', 0, 50, 0], ['b', (240 / 660) * 100, (360 / 660) * 100, 1]]);
  assert.equal(day.rows[0].lanes, 2);
  assert.equal(day.rows[0].hours, 7.5);
  assert.equal(day.rows[1].items.length, 0); // ночная сессия вне окна
  assert.deepEqual([day.rows[2].items[0].a > 90, day.rows[2].items[0].b], [true, 100]);
  const week = plannerRows(d, 'week', '2026-12-17');
  const w = week.rows[1].items.find((i) => i.s.id === 'w');
  assert.deepEqual([w.a, Math.round(w.b * 100) / 100, w.before], [0, 28.57, true]);
  assert.equal(plannerRows(d, 'day', '2026-12-17', 'Бригады').rows[0].person.name, 'Бригада №1');
});

test('итоги дня', () => {
  const d = docOf([S('a', 'p1', '09:00', '11:00'), S('b', 'p2', '11:00', '12:00', { kind: 'site' }), S('c', 'p2', '13:00', '15:00', { state: 'pencilled', kind: 'review' })]);
  assert.deepEqual(plannerStats(d, ['2026-12-17']), { hours: 3, capacity: 16, share: 19, count: 3, site: 1, review: 1, pencilled: 1 });
  assert.equal(plannerStats(d, ['2026-12-20']).capacity, 0); // воскресенье
});

test('календарь: сетка месяца и содержимое дня', () => {
  const g = monthGrid('2026-12-17');
  assert.equal(g.length, 42);
  assert.deepEqual([g[0].date, g[0].inMonth, g[1].inMonth], ['2026-11-30', false, true]);
  const d = docOf([S('a', 'p1', '14:00', '15:00')], { events: [{ id: 'e1', title: 'Планёрка', date: '2026-12-17', time: '09:00' }] });
  const items = dayItems(d, [{ id: 7, title: 'Септик', status: 'В работе', date: '2026-12-10', dateEnd: '2026-12-17' }, { id: 8, title: 'Закрытая', status: 'Закрыта', date: '2026-12-17' }], '2026-12-17');
  assert.deepEqual(items.map((i) => [i.type, i.title]), [['event', 'Планёрка'], ['session', 'Сессия a'], ['deal', 'Септик']]);
});

test('задачи: перенос между колонками и счётчики', () => {
  const d = normalizeDoc({ tasks: [{ id: 't1', title: 'А', col: 'todo', due: '2026-12-01' }, { id: 't2', title: 'Б', col: 'doing' }, { id: 't3', title: 'В', col: 'review' }, { id: 't4', title: 'Г', col: 'done', due: '2026-12-01' }] });
  const m = moveTask(d, 't1', 'review', 't3');
  assert.deepEqual(m.tasks.map((t) => `${t.id}:${t.col}`), ['t2:doing', 't1:review', 't3:review', 't4:done']);
  assert.equal(moveTask(d, 't1', 'нет'), d);
  assert.deepEqual(taskStats(d, '2026-12-17'), { open: 3, review: 1, late: 1 });
});

test('сессии из заявок: только открытые заявки недели, без повторов', () => {
  const d = docOf([S('a', 'p1', '09:00', '10:00', { dealId: '1' })]);
  const days = scaleDays('week', '2026-12-17');
  const got = sessionsFromDeals(d, [
    { id: 1, title: 'Уже есть', status: 'В работе', date: '2026-12-16' }, { id: 2, title: 'Кровля', status: 'Выезд инженера', date: '2026-12-18', dateEnd: '2026-12-19', time: '10:00' },
    { id: 3, title: 'Закрыта', status: 'Закрыта', date: '2026-12-16' }, { id: 4, title: 'Другая неделя', status: 'В работе', date: '2026-12-01' }, { id: 5, title: 'Завод', status: 'В работе', date: '2026-12-16', vipWorkId: 'k' },
    { id: 6, title: 'Идёт', status: 'В работе', date: '2026-12-15', time: '23:30' },
  ], days);
  assert.deepEqual(got.map((s) => [s.title, s.start, s.end, s.kind, s.state, s.dealId, s.dateEnd]), [['Кровля', '10:00', '12:00', 'site', 'pencilled', '2', '2026-12-19'], ['Идёт', '22:00', '24:00', 'work', 'booked', '6', '']]);
});

test('поиск Ctrl+K и уведомления', () => {
  const d = docOf([S('a', 'p1', '10:30', '11:00')], { tasks: [{ id: 't1', title: 'Смета фасада', col: 'todo', due: '2026-12-01' }] });
  const deals = [{ id: 1, title: 'Фасад школы', contractor: 'ТОО Клиент', status: 'У аналитика' }, { id: 2, title: 'Септик', status: 'В работе' }];
  const pages = [{ id: 'planner', label: 'Планер' }, { id: 'tasks', label: 'Задачи' }];
  assert.deepEqual(paletteItems('', { pages, deals, doc: d }).map((g) => [g.title, g.items.length]), [['Заявки', 2], ['Перейти', 2]]);
  assert.deepEqual(paletteItems('фасад', { pages, deals, doc: d }).map((g) => [g.title, g.items.map((i) => i.title)]), [['Заявки', ['Фасад школы']], ['Задачи', ['Смета фасада']]]);
  assert.deepEqual(paletteItems('марат', { pages, deals, doc: d }).map((g) => g.title), ['Команда']);
  const n = notices(d, deals, '2026-12-17', 10 * 60);
  assert.deepEqual(n.map((x) => x.id), ['wait', 'late', 's:a']);
  assert.match(n[2].title, /Через 30 мин/);
  assert.equal(notices(d, [], '2026-12-17', 12 * 60).length, 1);
});

test('тестовый день: три исполнителя, связанные сессии, убирается целиком', () => {
  const doc = normalizeDoc({ people: [{ id: 'p1', name: 'Свой' }], sessions: [{ id: 's1', title: 'Своя', who: 'p1', date: '2026-12-19', start: '09:00', end: '10:00' }] });
  const d = normalizeDoc(demoDay(doc, '2026-12-19'));
  assert.deepEqual(d.people.filter((p) => p.group === 'Тест').map((p) => p.name), ['Тест 1', 'Тест 2', 'Тест 3']);
  assert.equal(d.sessions.length, 9);
  assert.ok(d.sessions.filter((s) => s.id.startsWith('demo-')).every((s) => sessionError(s) === '' && s.who));
  assert.equal(followersOf(d, 'demo-s2').length, 5); // за копкой: подача, монтаж, обвязка, засыпка, приёмка
  const moved = moveSession(d, 'demo-s2', { minutes: 30 });
  assert.deepEqual([moved.minutes, moved.moved], [30, 5]);
  assert.equal(hasDemo(d), true);
  const again = normalizeDoc(demoDay(d, '2026-12-20'));
  assert.equal(again.sessions.filter((s) => s.id.startsWith('demo-')).length, 8);
  assert.ok(again.sessions.filter((s) => s.id.startsWith('demo-')).every((s) => s.date === '2026-12-20'));
  const clean = removeDemo(d);
  assert.deepEqual([clean.people.length, clean.sessions.length, hasDemo(clean)], [1, 1, false]);
});

test('свободные часы, ближайшая сессия и повестка дня', () => {
  const d = normalizeDoc(demoDay(normalizeDoc({ people: [{ id: 'p1', name: 'Свободный' }] }), '2026-12-19'));
  const free = freeHours(d, ['2026-12-19']);
  assert.deepEqual(free.map((x) => [x.name, x.booked, x.free, x.over]), [['Свободный', 0, 8, 0], ['Тест 3', 3.5, 4.5, 0], ['Тест 2', 4, 4, 0], ['Тест 1', 5, 3, 0]]); // «под вопросом» в занятость не идёт
  const heavy = normalizeDoc({ people: [{ id: 'p1', name: 'A' }], sessions: [{ id: 's', title: 'Долго', who: 'p1', date: '2026-12-19', start: '08:00', end: '18:00' }] });
  assert.deepEqual([freeHours(heavy, ['2026-12-19'])[0].free, freeHours(heavy, ['2026-12-19'])[0].over], [0, 2]);
  assert.equal(freeHours(heavy, ['2026-12-20'])[0].cap, 0); // воскресенье
  assert.equal(nextSession(d, '2026-12-19', 12 * 60 + 30).id, 'demo-s4'); // подача колец идёт с 12:00
  assert.equal(nextSession(d, '2026-12-19', 8 * 60).id, 'demo-s2'); // разметка уже сделана
  assert.equal(nextSession(d, '2026-12-19', 19 * 60), null);
  const list = agenda(d, ['2026-12-19']);
  assert.deepEqual([list.length, list[0].title, list[0].whoName, list[7].title], [8, 'Разметка площадки', 'Тест 1', 'Приёмка инженером']);
});
