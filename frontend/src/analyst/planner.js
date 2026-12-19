// Планер, календарь, задачи и команда кабинета «Студия» — чистая логика (node --test).
// Документ кабинета: { v, people, sessions, tasks, events }. Хранится на сервере (/api/v1/studio/doc).
import { weekDays, addDays, daysBetween, isoOf, isLost, isScheduleWork, stageId, columnOf } from './studio.js';

export const DAY_FROM = 8 * 60;
export const DAY_TO = 19 * 60;
export const SNAP = 15;

export const KINDS = [
  { id: 'work', label: 'Работы' }, { id: 'site', label: 'Выезд' }, { id: 'review', label: 'Проверка' },
  { id: 'call', label: 'Созвон' }, { id: 'meet', label: 'Встреча' },
];
export const STATES = [{ id: 'booked', label: 'Назначено' }, { id: 'pencilled', label: 'Под вопросом' }, { id: 'done', label: 'Сделано' }];
export const TASK_COLS = [{ id: 'todo', title: 'К началу' }, { id: 'doing', title: 'В работе' }, { id: 'review', title: 'На проверке' }, { id: 'done', title: 'Готово' }];

export const toMin = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v <= 1440 && Number(m[2]) < 60 ? v : null;
};
export const fromMin = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

/** Приводит документ к рабочему виду: лишнее и битое отбрасывается, поля получают значения по умолчанию. */
export function normalizeDoc(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const people = arr(d.people).filter((p) => p && p.id && str(p.name)).map((p) => ({ id: String(p.id), name: str(p.name, 80), role: str(p.role, 80), group: str(p.group, 40) || 'Команда' }));
  const ids = new Set(people.map((p) => p.id));
  const sessions = arr(d.sessions).filter((s) => s && s.id && isoOf(s.date) && toMin(s.start) != null && toMin(s.end) != null && toMin(s.end) > toMin(s.start)).map((s) => ({
    id: String(s.id), title: str(s.title, 120) || 'Без названия', who: ids.has(String(s.who)) ? String(s.who) : '',
    date: isoOf(s.date), dateEnd: isoOf(s.dateEnd) && isoOf(s.dateEnd) > isoOf(s.date) ? isoOf(s.dateEnd) : '',
    start: fromMin(toMin(s.start)), end: fromMin(toMin(s.end)),
    kind: KINDS.some((k) => k.id === s.kind) ? s.kind : 'work', state: STATES.some((k) => k.id === s.state) ? s.state : 'booked',
    follows: s.follows ? String(s.follows) : '', dealId: s.dealId ? String(s.dealId) : '', note: str(s.note, 500),
  }));
  const sIds = new Set(sessions.map((s) => s.id));
  // сессия может идти следом и за работой завода (её номер начинается с «fw:»)
  sessions.forEach((s) => { if ((!sIds.has(s.follows) && !s.follows.startsWith('fw:')) || s.follows === s.id) s.follows = ''; });
  // связи работ завода: «работа → за кем идёт следом» (сами работы живут в графике завода)
  const workLinks = {};
  Object.entries(d.workLinks && typeof d.workLinks === 'object' ? d.workLinks : {}).slice(0, 500).forEach(([k, v]) => {
    const to = String(v || '');
    if (k.startsWith('fw:') && to && to !== k && (to.startsWith('fw:') || sIds.has(to))) workLinks[k] = to;
  });
  const tasks = arr(d.tasks).filter((t) => t && t.id && str(t.title)).map((t) => ({
    id: String(t.id), title: str(t.title, 160), project: str(t.project, 120), who: ids.has(String(t.who)) ? String(t.who) : '',
    due: isoOf(t.due), col: TASK_COLS.some((c) => c.id === t.col) ? t.col : 'todo', urgent: !!t.urgent,
  }));
  const events = arr(d.events).filter((e) => e && e.id && str(e.title) && isoOf(e.date)).map((e) => ({ id: String(e.id), title: str(e.title, 120), date: isoOf(e.date), time: toMin(e.time) != null ? fromMin(toMin(e.time)) : '' }));
  return { v: 1, people, sessions, tasks, events, workLinks };
}
export const EMPTY_DOC = normalizeDoc(null);

/** Почему сессию нельзя сохранить; '' — можно. */
export function sessionError(s) {
  if (!str(s.title)) return 'Напишите, что за сессия.';
  if (!isoOf(s.date)) return 'Укажите дату.';
  if (s.dateEnd && isoOf(s.dateEnd) < isoOf(s.date)) return 'Дата окончания раньше даты начала.';
  const a = toMin(s.start); const b = toMin(s.end);
  if (a == null || b == null) return 'Укажите время начала и конца.';
  if (b <= a) return 'Конец должен быть позже начала.';
  if (b - a < SNAP) return 'Сессия короче 15 минут.';
  return '';
}

export const lastDay = (s) => s.dateEnd || s.date;
export const sessionsOn = (doc, date) => doc.sessions.filter((s) => s.date <= date && lastDay(s) >= date);
export const hoursOf = (s) => (toMin(s.end) - toMin(s.start)) / 60;

/** Сколько часов занято у человека в указанные дни (под вопросом — не в счёт). */
export function bookedHours(doc, who, dates) {
  let h = 0;
  dates.forEach((d) => sessionsOn(doc, d).forEach((s) => { if (s.who === who && s.state !== 'pencilled') h += hoursOf(s); }));
  return Math.round(h * 10) / 10;
}

/** Все, кто идёт следом за сессией (и следом за ними), без неё самой. */
export function followersOf(doc, id) {
  const out = []; const seen = new Set([id]); let wave = [id];
  while (wave.length) {
    const next = doc.sessions.filter((s) => wave.includes(s.follows) && !seen.has(s.id));
    next.forEach((s) => { seen.add(s.id); out.push(s.id); });
    wave = next.map((s) => s.id);
  }
  return out;
}
/** Замкнётся ли цепочка, если сессия id пойдёт следом за followsId. */
export const wouldCycle = (doc, id, followsId) => !!followsId && (followsId === id || followersOf(doc, id).includes(followsId));

/**
 * Сдвигает сессию и всех, кто идёт следом: minutes — по времени, days — по датам.
 * Сдвиг по времени урезается так, чтобы никто не вышел за сутки. Возвращает { doc, moved, minutes, days }.
 */
export function moveSession(doc, id, { minutes = 0, days = 0 } = {}) {
  const ids = [id, ...followersOf(doc, id)];
  const set = doc.sessions.filter((s) => ids.includes(s.id));
  if (!set.length) return { doc, moved: 0, minutes: 0, days: 0 };
  let dm = Math.round(minutes / SNAP) * SNAP;
  if (dm > 0) dm = Math.min(dm, ...set.map((s) => 1440 - toMin(s.end)));
  if (dm < 0) dm = Math.max(dm, ...set.map((s) => -toMin(s.start)));
  const dd = Math.round(days);
  if (!dm && !dd) return { doc, moved: 0, minutes: 0, days: 0 };
  const sessions = doc.sessions.map((s) => (ids.includes(s.id) ? {
    ...s, start: fromMin(toMin(s.start) + dm), end: fromMin(toMin(s.end) + dm),
    date: dd ? addDays(s.date, dd) : s.date, dateEnd: dd && s.dateEnd ? addDays(s.dateEnd, dd) : s.dateEnd,
  } : s));
  return { doc: { ...doc, sessions }, moved: ids.length - 1, minutes: dm, days: dd };
}

/**
 * Меняет длину сессии за край: edge 'l' — начало, 'r' — конец; minutes — в шкале дня, days — в неделе и месяце.
 * Короче 15 минут или одного дня не станет. Если сдвинулся конец, все, кто идёт следом, сдвигаются на столько же.
 */
export function resizeSession(doc, id, edge, { minutes = 0, days = 0 } = {}) {
  const s = doc.sessions.find((x) => x.id === id);
  if (!s) return { doc, minutes: 0, days: 0, moved: 0 };
  let dm = Math.round(minutes / SNAP) * SNAP; let dd = Math.round(days);
  const a = toMin(s.start); const b = toMin(s.end); const span = daysBetween(s.date, lastDay(s));
  if (edge === 'r') { dm = Math.max(a + SNAP - b, Math.min(1440 - b, dm)); dd = Math.max(-span, dd); } else { dm = Math.min(b - SNAP - a, Math.max(-a, dm)); dd = Math.min(span, dd); }
  if (!dm && !dd) return { doc, minutes: 0, days: 0, moved: 0 };
  const next = { ...s };
  if (edge === 'r') { next.end = fromMin(b + dm); const end = addDays(lastDay(s), dd); next.dateEnd = end > s.date ? end : ''; } else { next.start = fromMin(a + dm); next.date = addDays(s.date, dd); next.dateEnd = lastDay(s) > next.date ? lastDay(s) : ''; }
  let out = { ...doc, sessions: doc.sessions.map((x) => (x.id === id ? next : x)) };
  let moved = 0;
  if (edge === 'r') {
    out.sessions.filter((x) => x.follows === id).forEach((f) => { const r = moveSession(out, f.id, { minutes: dm, days: dd }); out = r.doc; if (r.minutes || r.days) moved += 1 + r.moved; });
  }
  return { doc: out, minutes: dm, days: dd, moved };
}

/** Жест на шкале: перенос ('move') или смена длины за край ('l', 'r'). */
export const gesture = (doc, g) => (g.mode === 'move' ? moveSession(doc, g.id, g) : resizeSession(doc, g.id, g.mode, g));

/** Какие сессии изменились между двумя документами (по датам, времени и исполнителю). */
export function changedSessions(before, after) {
  const old = new Map(before.sessions.map((s) => [s.id, s]));
  return after.sessions.filter((s) => { const o = old.get(s.id); return o && (o.date !== s.date || o.dateEnd !== s.dateEnd || o.start !== s.start || o.end !== s.end || o.who !== s.who); });
}

/**
 * Тестовый день «Установка септика»: три исполнителя (Тест 1–3) и связанные сессии на дату date.
 * Всё тестовое помечено номерами «demo-…» — убирается одной кнопкой (removeDemo). Повторный вызов переносит день на новую дату.
 */
export function demoDay(doc, date) {
  const base = removeDemo(doc);
  const people = [
    { id: 'demo-p1', name: 'Тест 1', role: 'бригада монтажа, 3 чел.', group: 'Тест' },
    { id: 'demo-p2', name: 'Тест 2', role: 'экскаватор-погрузчик', group: 'Тест' },
    { id: 'demo-p3', name: 'Тест 3', role: 'манипулятор 5 т', group: 'Тест' },
  ];
  const S = (n, who, start, end, title, extra = {}) => ({ id: `demo-s${n}`, title, who: `demo-p${who}`, date, dateEnd: '', start, end, kind: 'work', state: 'booked', follows: '', dealId: 'test-septic-1', note: 'Тестовая сессия: установка септика', ...extra });
  const sessions = [
    S(1, 1, '08:30', '09:30', 'Разметка площадки', { state: 'done' }),
    S(2, 2, '09:30', '12:00', 'Копка котлована', { follows: 'demo-s1' }),
    S(3, 3, '10:00', '11:30', 'Доставка колец ЖБ', { kind: 'site' }),
    S(4, 3, '12:00', '14:00', 'Подача колец в котлован', { follows: 'demo-s2' }),
    S(5, 1, '12:00', '14:30', 'Монтаж колец и днища', { follows: 'demo-s2' }),
    S(6, 1, '15:00', '16:30', 'Обвязка и подключение труб', { follows: 'demo-s5' }),
    S(7, 2, '16:30', '18:00', 'Обратная засыпка', { follows: 'demo-s6' }),
    S(8, 1, '18:00', '18:45', 'Приёмка инженером', { kind: 'review', state: 'pencilled', follows: 'demo-s7' }),
  ];
  return { ...base, people: [...base.people, ...people], sessions: [...base.sessions, ...sessions] };
}
export const hasDemo = (doc) => doc.people.some((p) => p.id.startsWith('demo-')) || doc.sessions.some((s) => s.id.startsWith('demo-'));
export function removeDemo(doc) {
  return { ...doc, people: doc.people.filter((p) => !p.id.startsWith('demo-')), sessions: doc.sessions.filter((s) => !s.id.startsWith('demo-')).map((s) => (s.follows.startsWith('demo-') ? { ...s, follows: '' } : s)) };
}

/** Дни шкалы: неделя (пн–вс) или весь месяц даты. */
export function scaleDays(scale, date) {
  if (scale === 'week') return weekDays(date);
  if (scale === 'month') {
    const first = `${date.slice(0, 8)}01`;
    const n = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
    return Array.from({ length: n }, (_, i) => addDays(first, i));
  }
  return [date];
}
/** Шаг листания шкалы: следующая или предыдущая дата-якорь. */
export function stepDate(scale, date, dir) {
  if (scale === 'week') return addDays(date, 7 * dir);
  if (scale === 'month') {
    const y = Number(date.slice(0, 4)); const m = Number(date.slice(5, 7)) - 1 + dir;
    const d = new Date(Date.UTC(y, m, 1));
    return d.toISOString().slice(0, 10);
  }
  return addDays(date, dir);
}

/** Раскладка по дорожкам: отрезки [a, b) одной строки не накладываются. Проставляет lane, возвращает число дорожек. */
export function layLanes(items) {
  const ends = [];
  [...items].sort((x, y) => x.a - y.a || x.b - y.b).forEach((it) => {
    let lane = ends.findIndex((e) => e <= it.a);
    if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = it.b; it.lane = lane;
  });
  return Math.max(1, ends.length);
}

/**
 * Строки планера: по людям (плюс «Не назначено», если такие сессии есть).
 * День: left/width в процентах окна DAY_FROM…DAY_TO. Неделя и месяц: в долях числа дней.
 */
export function plannerRows(doc, scale, date, group = '') {
  const days = scaleDays(scale, date);
  const people = doc.people.filter((p) => !group || p.group === group);
  const rows = people.map((p) => ({ who: p.id, person: p, items: [] }));
  const loose = { who: '', person: { id: '', name: 'Не назначено', role: '', group: '' }, items: [] };
  const byWho = new Map(rows.map((r) => [r.who, r]));
  doc.sessions.forEach((s) => {
    const row = byWho.get(s.who) || (s.who === '' || !doc.people.some((p) => p.id === s.who) ? loose : null);
    if (!row) return;
    if (scale === 'day') {
      if (!(s.date <= date && lastDay(s) >= date)) return;
      const a = Math.max(DAY_FROM, toMin(s.start)); const b = Math.min(DAY_TO, toMin(s.end));
      if (b <= a) { row.items.push({ s, a: toMin(s.start) < DAY_FROM ? 0 : 100, b: toMin(s.start) < DAY_FROM ? 0 : 100, off: true }); return; }
      row.items.push({ s, a: ((a - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100, b: ((b - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100 });
    } else {
      const end = lastDay(s);
      if (end < days[0] || s.date > days[days.length - 1]) return;
      const from = Math.max(0, daysBetween(days[0], s.date)); const to = Math.min(days.length - 1, daysBetween(days[0], end));
      row.items.push({ s, a: (from / days.length) * 100, b: ((to + 1) / days.length) * 100, before: s.date < days[0], after: end > days[days.length - 1] });
    }
  });
  const all = loose.items.length ? [...rows, loose] : rows;
  all.forEach((r) => { r.items = r.items.filter((it) => !it.off); r.lanes = layLanes(r.items); r.hours = r.who ? bookedHours(doc, r.who, days) : 0; });
  return { days, rows: all };
}

/** Итоги дня или периода: занято часов, вместимость (8 ч на человека в день), число сессий по видам. */
export function plannerStats(doc, days) {
  let hours = 0; let count = 0; let site = 0; let review = 0; let pencilled = 0;
  days.forEach((d) => sessionsOn(doc, d).forEach((s) => {
    count += 1;
    if (s.state === 'pencilled') pencilled += 1; else hours += hoursOf(s);
    if (s.kind === 'site') site += 1;
    if (s.kind === 'review') review += 1;
  }));
  const capacity = doc.people.length * 8 * days.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0).length;
  return { hours: Math.round(hours * 10) / 10, capacity, share: capacity ? Math.round((hours / capacity) * 100) : 0, count, site, review, pencilled };
}

/** Свободные часы людей за дни (8 ч в рабочий день, без воскресений): кто свободнее — выше; over — перегруз. */
export function freeHours(doc, days) {
  const cap = 8 * days.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0).length;
  return doc.people.map((p) => {
    const booked = bookedHours(doc, p.id, days);
    const free = Math.round((cap - booked) * 10) / 10;
    return { id: p.id, name: p.name, booked, cap, free: Math.max(0, free), over: free < 0 ? -free : 0, share: cap ? Math.max(0, Math.min(1, free / cap)) : 0 };
  }).sort((a, b) => (b.free - b.over) - (a.free - a.over) || a.name.localeCompare(b.name, 'ru'));
}

/** Ближайшая сессия дня, которая ещё не началась (или идёт сейчас). */
export function nextSession(doc, date, nowMin) {
  const list = sessionsOn(doc, date).filter((s) => s.state !== 'done' && toMin(s.end) > nowMin).sort((a, b) => toMin(a.start) - toMin(b.start));
  return list[0] || null;
}

/** Повестка: сессии дней списком по времени, с именем исполнителя. */
export function agenda(doc, days) {
  const name = new Map(doc.people.map((p) => [p.id, p.name]));
  return days.flatMap((d) => sessionsOn(doc, d).map((s) => ({ ...s, day: d, whoName: name.get(s.who) || 'не назначено' })).sort((a, b) => Number(!!b.ro) - Number(!!a.ro) || toMin(a.start) - toMin(b.start) || a.title.localeCompare(b.title, 'ru')));
}

/** Сетка месяца для календаря: шесть недель с понедельника, inMonth — день своего месяца. */
export function monthGrid(date) {
  const first = `${date.slice(0, 8)}01`;
  const start = weekDays(first)[0];
  return Array.from({ length: 42 }, (_, i) => { const d = addDays(start, i); return { date: d, inMonth: d.slice(0, 7) === date.slice(0, 7) }; });
}

/** Что показать в клетке календаря: сессии, события и сроки заявок на эту дату. */
export function dayItems(doc, crmEvents, date) {
  const out = [];
  doc.events.filter((e) => e.date === date).forEach((e) => out.push({ type: 'event', id: e.id, title: e.title, time: e.time }));
  sessionsOn(doc, date).forEach((s) => out.push({ type: 'session', id: s.id, title: s.title, time: s.start, state: s.state }));
  (crmEvents || []).forEach((e) => {
    if (isLost(e) || isScheduleWork(e) || stageId(e.status) === 'closed') return;
    if ((isoOf(e.dateEnd) || isoOf(e.date)) === date) out.push({ type: 'deal', id: String(e.id), title: e.title || 'Заявка', time: '', raw: e });
  });
  const key = (x) => x.time || (x.type === 'event' ? '00' : '99'); // событие на весь день — первым, срок заявки — последним
  return out.sort((a, b) => key(a).localeCompare(key(b)));
}

/** Переносит задачу в колонку (в конец или перед задачей beforeId). */
export function moveTask(doc, id, col, beforeId = '') {
  const task = doc.tasks.find((t) => t.id === id);
  if (!task || !TASK_COLS.some((c) => c.id === col)) return doc;
  const rest = doc.tasks.filter((t) => t.id !== id);
  const moved = { ...task, col };
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
  if (at >= 0) rest.splice(at, 0, moved); else rest.push(moved);
  return { ...doc, tasks: rest };
}
export function taskStats(doc, today) {
  const open = doc.tasks.filter((t) => t.col !== 'done');
  return { open: open.length, review: open.filter((t) => t.col === 'review').length, late: open.filter((t) => t.due && t.due < today).length };
}

/** Черновики сессий из заявок, у которых даты попадают в дни шкалы и сессии ещё нет. */
export function sessionsFromDeals(doc, crmEvents, days) {
  const linked = new Set(doc.sessions.map((s) => s.dealId).filter(Boolean));
  return (crmEvents || []).filter((e) => !isLost(e) && !isScheduleWork(e) && stageId(e.status) !== 'closed' && !linked.has(String(e.id))).map((e) => {
    const start = isoOf(e.date); const end = isoOf(e.dateEnd) && isoOf(e.dateEnd) > start ? isoOf(e.dateEnd) : '';
    if (!start || (end || start) < days[0] || start > days[days.length - 1]) return null;
    const a = toMin(e.time) ?? 9 * 60; const from = Math.min(Math.max(a, 0), 1440 - 120);
    return { id: newId('s'), title: e.title || 'Заявка', who: '', date: start, dateEnd: end, start: fromMin(from), end: fromMin(from + 120), kind: stageId(e.status) === 'engineer_visit' ? 'site' : 'work', state: columnOf(e) === 'work' && stageId(e.status) !== 'in_progress' ? 'pencilled' : 'booked', follows: '', dealId: String(e.id), note: '' };
  }).filter(Boolean);
}

/** Поиск для окна «Ctrl+K»: страницы, заявки, сессии, задачи и люди. Не больше limit в группе. */
export function paletteItems(query, { pages = [], deals = [], doc = EMPTY_DOC } = {}, limit = 5) {
  const q = String(query || '').trim().toLowerCase();
  const hit = (...vals) => !q || vals.some((v) => String(v || '').toLowerCase().includes(q));
  const groups = [
    { title: 'Заявки', items: deals.filter((e) => !isScheduleWork(e) && hit(e.title, e.contractor, e.clientName, e.location, e.id)).slice(0, limit).map((e) => ({ type: 'deal', id: String(e.id), title: e.title || 'Заявка', sub: [e.contractor || e.clientName, e.status].filter(Boolean).join(' · '), raw: e })) },
    { title: 'Сессии', items: (q ? doc.sessions.filter((s) => hit(s.title, s.note)) : []).slice(0, limit).map((s) => ({ type: 'session', id: s.id, title: s.title, sub: `${s.date} · ${s.start}–${s.end}` })) },
    { title: 'Задачи', items: (q ? doc.tasks.filter((t) => hit(t.title, t.project)) : []).slice(0, limit).map((t) => ({ type: 'task', id: t.id, title: t.title, sub: t.project })) },
    { title: 'Команда', items: (q ? doc.people.filter((p) => hit(p.name, p.role, p.group)) : []).slice(0, limit).map((p) => ({ type: 'person', id: p.id, title: p.name, sub: [p.role, p.group].filter(Boolean).join(' · ') })) },
    { title: 'Перейти', items: pages.filter((p) => hit(p.label)).map((p) => ({ type: 'page', id: p.id, title: p.label, sub: 'Раздел' })) },
  ];
  return groups.filter((g) => g.items.length);
}

/** Уведомления: заявки ждут закрытия, просроченные задачи, сессии сегодня в ближайший час. */
export function notices(doc, crmEvents, today, nowMin) {
  const out = [];
  const waiting = (crmEvents || []).filter((e) => !isScheduleWork(e) && !isLost(e) && columnOf(e) === 'analyst');
  if (waiting.length) out.push({ id: 'wait', view: 'board', title: `Ждут вашего закрытия: ${waiting.length}`, sub: waiting.slice(0, 2).map((e) => e.title).join(', ') });
  const late = doc.tasks.filter((t) => t.col !== 'done' && t.due && t.due < today);
  if (late.length) out.push({ id: 'late', view: 'tasks', title: `Просроченные задачи: ${late.length}`, sub: late.slice(0, 2).map((t) => t.title).join(', ') });
  sessionsOn(doc, today).filter((s) => s.state !== 'done' && toMin(s.start) >= nowMin && toMin(s.start) - nowMin <= 60)
    .forEach((s) => out.push({ id: `s:${s.id}`, view: 'planner', title: `Через ${toMin(s.start) - nowMin} мин: ${s.title}`, sub: `${s.start}–${s.end}` }));
  return out;
}
