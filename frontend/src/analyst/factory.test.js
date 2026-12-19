import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFactory, workSpan, workMoves, performers, performerId, factorySessions, withFactory, weekLoad, factoryTiles, nextWork, factoryProgress,
  factorySections, recentFiles, fileSize, factoryDayItems, factoryTasks, factorySearch, projectClock, shortName, workWeek, sectionCards, factoryNotices, factoryReport,
} from './factory.js';
import { normalizeDoc, plannerRows, moveSession, resizeSession, gesture, changedSessions } from './planner.js';

const TODAY = '2026-12-19'; // суббота; неделя 14–20 декабря

const RAW = {
  id: 'fac1', name: 'Завод Qaragandy Power Silicon', address: 'Караганда', startDate: '2026-10-16', endDate: '2027-01-20', budget: 1000, restDay: 0, staff: 6, machines: 2,
  companies: [{ id: 'own', name: 'ИП QAZGOST', color: '#f6c667' }, { id: 'dhhi', name: 'Китайцы', color: '#5ec8f2' }, { id: 'empty', name: 'Без работ', color: 'red' }],
  brigades: [{ id: 'b1', name: 'Сварщики', people: 2, members: ['Ахметов — сварщик'], equipment: [] }, { id: 'b2', name: 'Монтажники', people: 3, members: [], equipment: ['Автокран · 517'] }, { id: 'b9', name: 'Без работ' }],
  works: [
    { id: 'w1', title: 'Сварка узлов', place: 'Раздел Г', start: '2026-12-02', end: '2026-12-09', status: 'done', brigadeId: 'b1', company: 'own', factStart: '2026-12-02', factEnd: '2026-12-12', cost: 300, paid: 300 },
    { id: 'w2', title: 'Монтаж ферм', place: 'Раздел Г', start: '2026-12-12', end: '2026-12-20', status: 'progress', brigadeId: 'b2', company: 'own', factStart: '2026-12-14', cost: 500, paid: 100, photos: 2 },
    { id: 'w3', title: 'Сварка связей', place: 'Раздел Г', start: '2026-12-16', end: '2026-12-22', status: 'progress', brigadeId: 'b1', company: 'own', factStart: '2026-12-17' },
    { id: 'w4', title: 'Кровля', place: 'Раздел Г', start: '2026-12-22', end: '2026-12-30', status: 'plan', brigadeId: 'b2', company: 'own', check: 'Нет поставки профлиста' },
    { id: 'w5', title: 'Аспирация', place: 'Раздел I', start: '2026-12-01', end: '2026-12-10', status: 'progress', company: 'dhhi' },
    { id: 'w6', title: 'Кабельные лотки', place: 'Раздел I', start: '2026-12-21', end: '2026-12-27', status: 'plan', company: 'dhhi' },
    { id: 'w7', title: 'Подготовка', place: '', start: '2026-10-18', end: '2026-10-19', status: 'done', company: 'dhhi' },
    { id: 'w8', title: 'Без бригады и компании', start: '2026-12-25', end: '2026-12-24', status: 'странный', brigadeId: 'нет', company: 'нет' },
    { id: 'w9', title: 'Без даты', start: '' },
  ],
  files: [
    { type: 'photo', name: 'fermy.jpg', url: '/uploads/vip/a.jpg', size: 3100000, date: '2026-12-19', addedAt: '2026-12-19T03:30:00Z', addedBy: 'Инженер', work: 'Монтаж ферм', workId: 'w2' },
    { type: 'doc', title: 'Смета', kind: 'смета', name: 'smeta.xlsx', url: '/uploads/vip/b.xlsx', size: 860000, date: '2026-12-16', addedAt: '2026-12-16T08:00:00Z' },
    { type: 'doc', title: 'Акт', name: 'akt.pdf', size: 640000, date: '2026-11-28' },
    { type: 'чужой', name: '' },
  ],
  filesAll: 3,
};
const F = normalizeFactory(RAW);

test('normalizeFactory: чистит работы, компании и файлы', () => {
  assert.equal(normalizeFactory(null), null);
  assert.equal(normalizeFactory({ name: 'без номера' }), null);
  assert.equal(F.works.length, 8); // работа без даты отброшена
  const w8 = F.works.find((w) => w.id === 'w8');
  assert.deepEqual([w8.status, w8.brigadeId, w8.company, w8.end], ['plan', '', 'own', '2026-12-25']);
  assert.equal(F.companies[2].color, ''); // «red» — не цвет в виде #rrggbb
  assert.equal(F.files.length, 3);
  assert.equal(shortName(F), 'Qaragandy Power Silicon');
});

test('workSpan: начатая работа стоит по факту, просрочка считается в днях', () => {
  const span = (id) => workSpan(F.works.find((w) => w.id === id), TODAY);
  assert.deepEqual(span('w1'), { from: '2026-12-02', to: '2026-12-12', tone: 'done', lateDays: 0 });
  assert.deepEqual(span('w2'), { from: '2026-12-14', to: '2026-12-20', tone: 'now', lateDays: 0 });
  assert.deepEqual(span('w5'), { from: '2026-12-01', to: TODAY, tone: 'late', lateDays: 9 }); // идёт, срок прошёл — тянется до сегодня
  assert.deepEqual(span('w4'), { from: '2026-12-22', to: '2026-12-30', tone: 'plan', lateDays: 0 });
  assert.equal(workSpan({ status: 'plan', start: '2026-12-01', end: '2026-12-05' }, TODAY).tone, 'late'); // не начали, а срок прошёл
  assert.equal(workSpan({ status: 'hold', start: '2026-12-01', end: '2026-12-05' }, TODAY).tone, 'hold');
});

test('performers: бригада, а без неё — компания; пустые не показываются', () => {
  const list = performers(F);
  assert.deepEqual(list.map((p) => p.id), ['fb:b1', 'fb:b2', 'fc:own', 'fc:dhhi']);
  assert.equal(list[1].role, 'бригада · 3 чел.');
  assert.equal(list[3].role, 'подрядчик');
  assert.ok(list.every((p) => p.ro && p.group === 'Завод'));
  assert.equal(performerId(F.works[4]), 'fc:dhhi');
  assert.deepEqual(performers(null), []);
});

test('factorySessions и withFactory: работы встают в планер, свой документ не меняется', () => {
  const doc = normalizeDoc({ people: [{ id: 'p1', name: 'Аналитик' }], sessions: [{ id: 's1', title: 'Сверка', who: 'p1', date: TODAY, start: '10:00', end: '11:00' }] });
  const view = withFactory(doc, F, TODAY);
  assert.equal(doc.people.length, 1);
  assert.equal(view.people.length, 5);
  assert.equal(view.sessions.length, 9);
  const ses = factorySessions(F, TODAY);
  const w5 = ses.find((s) => s.id === 'fw:w5');
  assert.deepEqual([w5.who, w5.date, w5.dateEnd, w5.state, w5.tone, w5.ro], ['fc:dhhi', '2026-12-01', '2026-12-10', 'booked', 'late', true]); // на шкале — плановые даты
  assert.equal(ses.find((s) => s.id === 'fw:w4').state, 'pencilled');
  // строки недели: у монтажников работа w2 по плану с 12-го по воскресенье 20-го
  const { rows } = plannerRows(view, 'week', TODAY);
  const b2 = rows.find((r) => r.who === 'fb:b2');
  assert.equal(b2.items.length, 1);
  assert.deepEqual([Math.round(b2.items[0].a), Math.round(b2.items[0].b)], [0, 100]);
  assert.equal(withFactory(doc, null, TODAY), doc);
});

test('weekLoad и плитки: занятые дни, открытые работы, файлы недели, деньги', () => {
  assert.deepEqual(workWeek(F, TODAY), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']); // без воскресенья
  const load = weekLoad(F, TODAY);
  const by = Object.fromEntries(load.map((p) => [p.id, p]));
  assert.deepEqual([by['fb:b2'].busy, by['fb:b2'].capacity, by['fb:b2'].works], [6, 6, 1]);
  assert.equal(by['fb:b1'].busy, 3); // сварка связей по факту с 17-го: чт, пт, сб
  assert.equal(by['fc:dhhi'].busy, 6);
  assert.equal(by['fc:own'].busy, 0);
  assert.equal(load[0].busy, 6);
  const t = factoryTiles(F, TODAY);
  assert.deepEqual(t.week, { busy: 15, capacity: 24, share: 63, spark: t.week.spark });
  assert.equal(t.week.spark.length, 21);
  assert.equal(t.week.spark[10], 3); // сегодня идут w2, w3, w5
  assert.deepEqual(t.works, { total: 8, open: 6, running: 3, check: 1, late: 1 });
  assert.deepEqual(t.files, { week: 2, bytes: 3960000, all: 3 });
  assert.deepEqual(t.money, { known: true, paid: 400, total: 1000, left: 600 });
  assert.equal(factoryTiles(normalizeFactory({ id: 'x', works: [] }), TODAY).money.known, false);
});

test('nextWork: главная — та, что идёт и ближе к сроку; дальше — по плану', () => {
  const n = nextWork(F, TODAY);
  assert.equal(n.main.work.id, 'w2');
  assert.deepEqual([n.isRunning, n.running, n.late, n.main.left, n.main.performer.name], [true, 3, 1, 1, 'Монтажники']);
  assert.deepEqual(n.rest.map((x) => x.work.id), ['w6', 'w4', 'w8']);
  const onlyLate = normalizeFactory({ id: 'x', works: [{ id: 'a', title: 'A', start: '2026-12-01', end: '2026-12-05', status: 'progress' }, { id: 'b', title: 'B', start: '2026-12-01', end: '2026-12-10', status: 'progress' }] });
  assert.equal(nextWork(onlyLate, TODAY).main.work.id, 'b'); // все просрочены — самая свежая просрочка
  const none = nextWork(normalizeFactory({ id: 'x', works: [{ id: 'a', title: 'A', start: '2026-12-25', end: '2026-12-26', status: 'plan' }] }), TODAY);
  assert.deepEqual([none.isRunning, none.main.work.id, none.rest.length], [false, 'a', 0]);
  assert.equal(nextWork(normalizeFactory({ id: 'x', works: [] }), TODAY).main, null);
});

test('factoryProgress: доля сделанного, по компаниям и ход по неделям', () => {
  const p = factoryProgress(F, TODAY);
  assert.deepEqual([p.share, p.done, p.total], [25, 2, 8]);
  assert.deepEqual(p.byCompany.map((c) => [c.id, c.done, c.total, c.share]), [['own', 1, 5, 20], ['dhhi', 1, 3, 33.3]]);
  assert.equal(p.chart.labels[0], '2026-10-12'); // понедельник недели первой работы
  assert.equal(p.chart.labels[p.chart.now], '2026-12-14');
  assert.equal(p.chart.plan[p.chart.plan.length - 1], 8);
  assert.equal(p.chart.fact[p.chart.now], 2);
  assert.equal(p.chart.fact[p.chart.now + 1], null); // факт дальше текущей недели не рисуем
  assert.deepEqual([p.chart.fact[0], p.chart.fact[1]], [0, 1]); // «Подготовка» сдана 19 октября — это уже вторая неделя
  assert.equal(factoryProgress(F, TODAY, 4).chart.labels.length, 4);
  assert.deepEqual(factoryProgress(normalizeFactory({ id: 'x' }), TODAY).chart.labels, []);
});

test('factorySections: открытые разделы первыми по сроку, закрытые — в конце', () => {
  const s = factorySections(F, TODAY);
  // срок раздела — когда закончится последняя его открытая работа: 25, 27 и 30 декабря
  assert.deepEqual(s.map((x) => [x.name, x.due]), [['Без раздела', '2026-12-25'], ['Раздел I', '2026-12-27'], ['Раздел Г', '2026-12-30']]);
  const g = s[2];
  assert.deepEqual([g.total, g.done, g.running, g.late, g.share, g.closed], [4, 1, 2, 0, 25, false]);
  assert.deepEqual(s[1].companies, ['Китайцы']);
  assert.equal(s[1].late, 1);
  assert.equal(s[0].total, 2); // «Подготовка» сделана, «Без бригады и компании» впереди
  const closed = factorySections(normalizeFactory({ id: 'x', works: [{ id: 'a', title: 'A', place: 'Сдан', start: '2026-10-01', end: '2026-10-02', status: 'done' }, { id: 'b', title: 'B', place: 'Идёт', start: '2026-12-01', end: '2027-02-01', status: 'plan' }] }), TODAY);
  assert.deepEqual(closed.map((x) => [x.name, x.closed, x.due]), [['Идёт', false, '2027-02-01'], ['Сдан', true, '']]);
});

test('файлы: расширение, картинка, размер словами', () => {
  const list = recentFiles(F, 2);
  assert.deepEqual(list.map((x) => [x.ext, x.isImage, x.when, x.label, x.context]), [['jpg', true, '2026-12-19', 'fermy.jpg', 'Монтаж ферм'], ['xlsx', false, '2026-12-16', 'Смета', 'смета']]);
  assert.deepEqual([fileSize(860000), fileSize(12900000), fileSize(3000000), fileSize(0), fileSize(512)], ['860 КБ', '12,9 МБ', '3 МБ', '', '512 Б']);
  assert.deepEqual(recentFiles(null), []);
});

test('календарь, задачи, поиск и счётчик дней', () => {
  assert.deepEqual(factoryDayItems(F, '2026-12-22', TODAY).map((x) => [x.id, x.mark]), [['fw:w3', 'due'], ['fw:w4', 'start']]);
  assert.equal(factoryDayItems(F, '2026-12-25', TODAY)[0].mark, 'day');
  assert.deepEqual(factoryDayItems(F, '2026-12-23', TODAY), []);
  const tasks = factoryTasks(F, TODAY, 1);
  const col = Object.fromEntries(tasks.map((t) => [t.id, t.col]));
  assert.deepEqual([col['fw:w2'], col['fw:w4'], col['fw:w6'], col['fw:w1']], ['doing', 'review', 'todo', 'done']);
  assert.equal(tasks.filter((t) => t.col === 'done').length, 1);
  assert.equal(tasks.find((t) => t.id === 'fw:w5').urgent, true);
  assert.ok(tasks.every((t) => t.ro));
  assert.deepEqual(factorySearch(F, 'ферм').map((x) => x.id), ['fw:w2']);
  assert.deepEqual(factorySearch(F, ''), []);
  assert.deepEqual(projectClock(F, TODAY), { day: 65, left: 32 });
  assert.equal(projectClock(normalizeFactory({ id: 'x' }), TODAY), null);
});

test('sectionCards и уведомления по заводу', () => {
  const cards = sectionCards(F, TODAY);
  const g = cards.find((c) => c.title === 'Раздел Г');
  assert.deepEqual([g.id, g.kind, g.stageLabel, g.steps, g.progress, g.sum, g.due, g.overdue, g.closed, g.works.length], ['sec:Раздел Г', 'section', '1 из 4 работ', 4, 25, 800, '2026-12-30', 0, false, 4]);
  assert.deepEqual(sectionCards(null, TODAY), []);
  assert.deepEqual(factoryNotices(F, TODAY).map((n) => [n.id, n.view, n.title]), [['f-late', 'tasks', 'Завод: просрочено работ — 1'], ['f-check', 'tasks', 'Завод: нужно уточнить — 1']]);
  assert.deepEqual(factoryNotices(normalizeFactory({ id: 'x' }), TODAY), []);
});

test('перенос и длина: работы завода двигаются вместе со связанными, свои сессии — тоже', () => {
  const doc = normalizeDoc({
    people: [{ id: 'p1', name: 'Аналитик' }],
    sessions: [{ id: 's1', title: 'Приёмка ферм', who: 'p1', date: '2026-12-21', start: '10:00', end: '11:00', follows: 'fw:w2' }, { id: 's2', title: 'Чужая связь', who: 'p1', date: '2026-12-21', start: '12:00', end: '13:00', follows: 'нет' }],
    workLinks: { 'fw:w4': 'fw:w2', 'fw:w6': 's1', 'fw:w3': 'fw:w3', 'x': 'fw:w2', 'fw:w1': 'пропал' },
  });
  assert.deepEqual(doc.workLinks, { 'fw:w4': 'fw:w2', 'fw:w6': 's1' });
  assert.deepEqual(doc.sessions.map((s) => s.follows), ['fw:w2', '']);
  const view = withFactory(doc, F, TODAY);
  assert.equal(view.sessions.find((s) => s.id === 'fw:w4').follows, 'fw:w2');
  // фермы на 2 дня позже: за ними кровля (w4), приёмка (s1) и лотки (w6, следом за приёмкой)
  const moved = moveSession(view, 'fw:w2', { days: 2 });
  assert.equal(moved.moved, 3);
  assert.deepEqual(workMoves(F, moved.doc.sessions), [{ id: 'w2', start: '2026-12-14', end: '2026-12-22' }, { id: 'w4', start: '2026-12-24', end: '2027-01-01' }, { id: 'w6', start: '2026-12-23', end: '2026-12-29' }]);
  assert.deepEqual(changedSessions(view, moved.doc).filter((s) => !s.ro).map((s) => [s.id, s.date]), [['s1', '2026-12-23']]);
  // конец ферм на 3 дня дальше: начало на месте, связанные уезжают на 3 дня
  const longer = resizeSession(view, 'fw:w2', 'r', { days: 3 });
  assert.deepEqual([longer.days, longer.moved], [3, 3]);
  assert.deepEqual(workMoves(F, longer.doc.sessions).map((m) => [m.id, m.start, m.end]), [['w2', '2026-12-12', '2026-12-23'], ['w4', '2026-12-25', '2027-01-02'], ['w6', '2026-12-24', '2026-12-30']]);
  // начало позже конца не уедет; короче одного дня не станет
  assert.deepEqual(workMoves(F, resizeSession(view, 'fw:w2', 'l', { days: 30 }).doc.sessions), [{ id: 'w2', start: '2026-12-20', end: '2026-12-20' }]);
  assert.deepEqual(workMoves(F, resizeSession(view, 'fw:w2', 'r', { days: -30 }).doc.sessions).find((m) => m.id === 'w2'), { id: 'w2', start: '2026-12-12', end: '2026-12-12' });
  // своя сессия по минутам: конец +30 мин, начало не раньше 15 минут до конца
  const s = resizeSession(view, 's1', 'r', { minutes: 34 }).doc.sessions.find((x) => x.id === 's1');
  assert.deepEqual([s.start, s.end], ['10:00', '11:30']);
  assert.equal(resizeSession(view, 's1', 'l', { minutes: 500 }).doc.sessions.find((x) => x.id === 's1').start, '10:45');
  assert.equal(gesture(view, { id: 's1', mode: 'l', minutes: -60 }).doc.sessions.find((x) => x.id === 's1').start, '09:00');
  assert.equal(gesture(view, { id: 's1', mode: 'move', days: 1 }).days, 1);
  assert.deepEqual(resizeSession(view, 'нет', 'r', { days: 1 }).days, 0);
});

test('factoryReport: закрыто по неделям, план, накопленный итог и разделы', () => {
  const r = factoryReport(F, TODAY, 6);
  assert.deepEqual(r.starts, ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
  assert.deepEqual(r.fact, [0, 0, 0, 0, 1, 0]); // сварку узлов сдали 12 декабря
  assert.deepEqual(r.plan, [0, 0, 0, 0, 2, 1]); // по плану: w1 и w5 на неделе 7–13, w2 на неделе 14–20
  assert.deepEqual([r.factTotal[5], r.planTotal[5], r.gap], [2, 4, 2]);
  assert.deepEqual([r.total, r.delta, r.best, r.latest.count, r.average], [1, null, { week: '2026-12-07', count: 1 }, 0, 0.2]);
  const g = r.rows.find((x) => x.name === 'Раздел Г');
  assert.deepEqual([g.stage, g.share, g.cost, g.paid, g.left, g.paidShare, g.ahead], ['идёт', 25, 800, 400, 400, 50, true]);
  assert.equal(r.rows.find((x) => x.name === 'Раздел I').paidShare, null);
  assert.equal(factoryReport(F, TODAY).starts.length, 12);
});
