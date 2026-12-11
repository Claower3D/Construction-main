// Расчёты графика работ модуля «Строительство зданий и сооружений»: даты, сетка календаря,
// занятость бригад, проверка состава бригады. Без React и без обращения к серверу — проверяется тестами
// (npm run test:vip).

export const BRIGADE_PEOPLE = { min: 2, max: 4 };
export const BRIGADE_MACHINES = { min: 1, max: 2 };

export const STATUS = {
  plan: { label: 'Запланирована', short: 'План' },
  progress: { label: 'В работе', short: 'В работе' },
  done: { label: 'Выполнена', short: 'Готово' },
  hold: { label: 'Приостановлена', short: 'Пауза' },
};
export const STATUS_ORDER = ['plan', 'progress', 'done', 'hold'];

// ── Компании на объекте ──
// На одной площадке рядом работают несколько подрядчиков: свои бригады и, например,
// монтажники заказчика оборудования. Каждая работа принадлежит одной компании,
// и график можно смотреть по любой из них или по всем сразу.
export const COMPANY_COLORS = ['#f6c667', '#5ec8f2', '#9b8cf0', '#67d9a6', '#f0929a', '#f2a15e'];

/** Компании проекта. Если их не заводили, вся работа считается своей — одна компания. */
export function projectCompanies(project) {
  const seen = new Set();
  const out = [];
  for (const c of (project && project.companies) || []) {
    if (!c || !c.id || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push({ id: c.id, name: String(c.name || '').trim() || `Компания ${out.length + 1}`, color: c.color || COMPANY_COLORS[out.length % COMPANY_COLORS.length] });
  }
  if (out.length) return out;
  const own = String((project && project.contractor && project.contractor.name) || '').trim();
  return [{ id: 'own', name: own || 'Наша компания', color: COMPANY_COLORS[0] }];
}

/** Компания работы. Работа без отметки считается работой первой компании — своей. */
export function workCompany(project, work) {
  const list = projectCompanies(project);
  const id = work && work.company;
  return list.find((c) => c.id === id) || list[0];
}

/** Сколько работ у каждой компании и как они идут: для плашек над графиком */
export function companySummary(project, today) {
  const list = projectCompanies(project);
  const by = new Map(list.map((c) => [c.id, { company: c, total: 0, done: 0, progress: 0, overdue: 0 }]));
  for (const w of (project && project.works) || []) {
    const row = by.get(workCompany(project, w).id);
    if (!row) continue;
    row.total += 1;
    if (w.status === 'done') row.done += 1;
    if (w.status === 'progress') row.progress += 1;
    if (isOverdue(w, today)) row.overdue += 1;
  }
  return [...by.values()];
}

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

const pad = (n) => String(n).padStart(2, '0');

/** «2026-11-24» → число дней от начала эпохи (полдень по UTC, чтобы часовой пояс не сдвигал дату) */
export function dayNumber(iso) {
  if (!isIso(iso)) return NaN;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function isIso(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function isoFromDayNumber(n) {
  const t = new Date(n * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function addDays(iso, n) {
  return isoFromDayNumber(dayNumber(iso) + n);
}

/** Сегодняшняя дата по часам устройства (местная, не UTC) */
export function todayIso(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Сколько календарных дней длится работа, считая оба края */
export function durationDays(start, end) {
  const a = dayNumber(start), b = dayNumber(end);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  return b - a + 1;
}

/** «29 октября» / «29 окт» */
export function formatDay(iso, short = false) {
  if (!isIso(iso)) return '—';
  const [, m, d] = iso.split('-').map(Number);
  return short ? `${d} ${MONTHS_GEN[m - 1].slice(0, 3)}` : `${d} ${MONTHS_GEN[m - 1]}`;
}

/** «29 октября — 13 ноября», «10–20 ноября», «23 ноября» */
export function formatRange(start, end) {
  if (!isIso(start)) return '—';
  if (!isIso(end) || end === start) return formatDay(start);
  const [ys, ms] = start.split('-').map(Number);
  const [ye, me, de] = end.split('-').map(Number);
  if (ys === ye && ms === me) return `${Number(start.slice(8))}–${de} ${MONTHS_GEN[me - 1]}`;
  return `${formatDay(start)} — ${formatDay(end)}`;
}

/** Работа просрочена: срок вышел, а отметки «выполнена» нет */
export function isOverdue(work, today) {
  return work.status !== 'done' && work.status !== 'hold' && isIso(work.end) && work.end < today;
}

/** Статус, который подсказывают даты (для подсветки, сам статус ставит человек) */
export function suggestedStatus(work, today) {
  if (work.status === 'done' || work.status === 'hold') return work.status;
  if (!isIso(work.start) || !isIso(work.end)) return work.status || 'plan';
  if (today < work.start) return 'plan';
  return 'progress';
}

/**
 * Сетка графика: дни от начала проекта (или самой ранней работы) до самой поздней работы с запасом.
 * Возвращает { start, end, days: [{ iso, day, weekday, weekend, monthStart }], months: [{ key, label, span }] }.
 */
export function buildTimeline(project, today, pad_ = 3) {
  const works = (project.works || []).filter((w) => isIso(w.start) && isIso(w.end));
  const starts = works.map((w) => w.start);
  const ends = works.map((w) => w.end);
  for (const w of project.works || []) { if (isIso(w.factStart)) starts.push(w.factStart); if (isIso(w.factEnd)) ends.push(w.factEnd); }
  if (isIso(project.startDate)) starts.push(project.startDate);
  if (isIso(project.endDate)) ends.push(project.endDate);
  if (!starts.length) starts.push(today);
  if (!ends.length) ends.push(today);
  let start = starts.reduce((a, b) => (a < b ? a : b));
  let end = ends.reduce((a, b) => (a > b ? a : b));
  if (today >= start && today > end && dayNumber(today) - dayNumber(end) <= 31) end = today; // сегодняшний день виден
  end = addDays(end, pad_);
  // не длиннее двух лет: график из тысяч столбцов бесполезен и тормозит
  if (dayNumber(end) - dayNumber(start) > 730) end = addDays(start, 730);
  const restDay = restDayOf(project);
  const days = [];
  const months = [];
  for (let n = dayNumber(start); n <= dayNumber(end); n++) {
    const iso = isoFromDayNumber(n);
    const t = new Date(n * 86400000);
    const wd = t.getUTCDay();
    const key = iso.slice(0, 7);
    const last = months[months.length - 1];
    if (!last || last.key !== key) months.push({ key, label: `${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`, span: 1 });
    else last.span += 1;
    days.push({ iso, day: t.getUTCDate(), weekday: WEEKDAYS[wd], weekend: wd === 0 || wd === 6, rest: wd === restDay, monthStart: t.getUTCDate() === 1 });
  }
  return { start, end, days, months };
}

/** Положение полосы работы на графике: с какого столбца и сколько столбцов (обрезается по краям сетки) */
export function barPosition(work, timeline) {
  const t0 = dayNumber(timeline.start), t1 = dayNumber(timeline.end);
  const a = dayNumber(work.start), b = dayNumber(work.end);
  if (Number.isNaN(a) || Number.isNaN(b) || b < t0 || a > t1) return null;
  const from = Math.max(a, t0), to = Math.min(b, t1);
  return { offset: from - t0, span: to - from + 1, cutLeft: a < t0, cutRight: b > t1 };
}

const overlap = (a, b) => a.start <= b.end && b.start <= a.end;

/**
 * Пересечения по времени у одной бригады: Map(workId → [названия работ, с которыми она пересекается]).
 * Приостановленные работы не считаются.
 */
export function brigadeConflicts(project) {
  const out = new Map();
  const byBrigade = new Map();
  for (const w of project.works || []) {
    if (!w.brigadeId || w.status === 'hold' || !isIso(w.start) || !isIso(w.end)) continue;
    if (!byBrigade.has(w.brigadeId)) byBrigade.set(w.brigadeId, []);
    byBrigade.get(w.brigadeId).push(w);
  }
  for (const list of byBrigade.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (!overlap(list[i], list[j])) continue;
        out.set(list[i].id, [...(out.get(list[i].id) || []), list[j].title]);
        out.set(list[j].id, [...(out.get(list[j].id) || []), list[i].title]);
      }
    }
  }
  return out;
}

/** Замечания к составу бригады по правилу «2–4 человека, 1–2 единицы техники» */
export function brigadeIssues(brigade) {
  const issues = [];
  const people = (brigade.members || []).length;
  const machines = (brigade.equipment || []).length;
  if (people < BRIGADE_PEOPLE.min) issues.push(`мало людей: ${people} из ${BRIGADE_PEOPLE.min}–${BRIGADE_PEOPLE.max}`);
  if (people > BRIGADE_PEOPLE.max) issues.push(`много людей: ${people} при норме ${BRIGADE_PEOPLE.min}–${BRIGADE_PEOPLE.max}`);
  if (machines < BRIGADE_MACHINES.min) issues.push('нет техники');
  if (machines > BRIGADE_MACHINES.max) issues.push(`много техники: ${machines} при норме ${BRIGADE_MACHINES.min}–${BRIGADE_MACHINES.max}`);
  return issues;
}

/**
 * Кто где числится: люди и техника в нескольких бригадах сразу и не распределённые.
 * Возвращает { peopleTwice: [id], machinesTwice: [id], freePeople: [id], freeMachines: [id], brigadeOf: Map(personId → brigade), machineBrigade: Map }
 */
export function assignmentReport(project) {
  const count = new Map(), mcount = new Map();
  const brigadeOf = new Map(), machineBrigade = new Map();
  for (const b of project.brigades || []) {
    for (const id of b.members || []) { count.set(id, (count.get(id) || 0) + 1); if (!brigadeOf.has(id)) brigadeOf.set(id, b); }
    for (const id of b.equipment || []) { mcount.set(id, (mcount.get(id) || 0) + 1); if (!machineBrigade.has(id)) machineBrigade.set(id, b); }
  }
  return {
    peopleTwice: [...count].filter(([, n]) => n > 1).map(([id]) => id),
    machinesTwice: [...mcount].filter(([, n]) => n > 1).map(([id]) => id),
    freePeople: (project.staff || []).filter((p) => !count.has(p.id)).map((p) => p.id),
    freeMachines: (project.equipment || []).filter((m) => !mcount.has(m.id)).map((m) => m.id),
    brigadeOf,
    machineBrigade,
  };
}

/** Сводка проекта для шапки */
export function projectSummary(project, today) {
  const works = project.works || [];
  const by = { plan: 0, progress: 0, done: 0, hold: 0 };
  let overdue = 0, media = 0, check = 0;
  for (const w of works) {
    by[STATUS[w.status] ? w.status : 'plan'] += 1;
    if (isOverdue(w, today)) overdue += 1;
    if (w.check) check += 1;
    media += (w.media || []).length;
  }
  const dated = works.filter((w) => isIso(w.start) && isIso(w.end));
  return {
    total: works.length, ...by, overdue, media, check,
    first: dated.length ? dated.map((w) => w.start).reduce((a, b) => (a < b ? a : b)) : '',
    last: dated.length ? dated.map((w) => w.end).reduce((a, b) => (a > b ? a : b)) : '',
    donePct: works.length ? Math.round((by.done / works.length) * 100) : 0,
  };
}

// ── Виды календаря: месяц сеткой и загрузка бригад ──

/** «Ноябрь 2026» по строке «2026-11» */
export function monthTitle(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  const name = MONTHS[(m || 1) - 1] || '';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

/** Соседний месяц: shiftMonth('2026-12', 1) → '2027-01' */
export function shiftMonth(ym, delta) {
  const [y, m] = String(ym).split('-').map(Number);
  const n = y * 12 + (m - 1) + delta;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

/**
 * Сетка месяца: недели с понедельника по воскресенье. День чужого месяца помечен out,
 * выходной проекта — rest. Работы в сетку кладёт worksOnDay.
 */
export function monthGrid(ym, project, today) {
  const first = `${ym}-01`;
  const restDay = restDayOf(project);
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const next = `${shiftMonth(ym, 1)}-01`;
  let cur = addDays(first, -lead);
  const weeks = [];
  while (cur < next) {
    const week = [];
    for (let i = 0; i < 7; i += 1) {
      const wd = new Date(`${cur}T00:00:00Z`).getUTCDay();
      week.push({ iso: cur, day: Number(cur.slice(8)), out: cur.slice(0, 7) !== ym, rest: wd === restDay, today: cur === today });
      cur = addDays(cur, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** Работы, которые идут в этот день (по плановым датам), в порядке начала */
export function worksOnDay(works, iso) {
  return (works || [])
    .filter((w) => isIso(w.start) && isIso(w.end) && w.start <= iso && iso <= w.end)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/**
 * Загрузка по дням: строки — бригады (by = 'brigade') или компании (by = 'company'),
 * в ячейке — работы этой строки в этот день. Пустые строки не показываются,
 * работы без бригады собраны в строку «Без бригады».
 */
export function loadMatrix(project, works, days, by = 'brigade') {
  const rows = new Map();
  const row = (key, name, color) => {
    if (!rows.has(key)) rows.set(key, { key, name, color: color || '', total: 0, peak: 0, cells: days.map(() => []) });
    return rows.get(key);
  };
  if (by === 'company') projectCompanies(project).forEach((c) => row(c.id, c.name, c.color));
  else ((project && project.brigades) || []).forEach((b) => row(b.id, b.name || 'Бригада'));
  const known = new Set(rows.keys());
  for (const w of works || []) {
    if (!isIso(w.start) || !isIso(w.end)) continue;
    let r;
    if (by === 'company') r = rows.get(workCompany(project, w).id);
    else r = known.has(w.brigadeId) ? rows.get(w.brigadeId) : row('-', 'Без бригады');
    if (!r) continue;
    let hit = false;
    days.forEach((d, i) => { if (w.start <= d && d <= w.end) { r.cells[i].push(w.id); hit = true; } });
    if (hit) r.total += 1;
  }
  const out = [...rows.values()].filter((r) => r.total);
  out.forEach((r) => { r.peak = Math.max(0, ...r.cells.map((c) => c.length)); });
  return out;
}

// ── Аналитика ──
// Один и тот же набор цифр считается по любому разрезу: по компании, по бригаде,
// по разделу (месту работ). Так владелец видит и общую картину, и каждую бригаду отдельно.

function emptyGroup(key, name, color) {
  return { key, name, color: color || '', total: 0, done: 0, progress: 0, plan: 0, hold: 0, overdue: 0, days: 0, doneDays: 0, first: '', last: '', donePct: 0, works: [] };
}

function addToGroup(g, w, today) {
  const st = STATUS[w.status] ? w.status : 'plan';
  g.total += 1;
  g[st] += 1;
  if (isOverdue(w, today)) g.overdue += 1;
  const d = durationDays(w.start, w.end);
  g.days += d;
  if (st === 'done') g.doneDays += d;
  if (isIso(w.start) && (!g.first || w.start < g.first)) g.first = w.start;
  if (isIso(w.end) && (!g.last || w.end > g.last)) g.last = w.end;
  g.works.push(w.id);
}

function closeGroup(g) {
  g.donePct = g.total ? Math.round((g.done / g.total) * 100) : 0;
  return g;
}

/**
 * Аналитика проекта на сегодня.
 * total — общий итог; companies, brigades, places — те же цифры по разрезам;
 * weeks — сколько работ должно закончиться и сколько закончено по неделям (пн–вс);
 * soon — работы, срок которых истекает в ближайшие 7 дней и которые ещё не сданы.
 */
export function projectAnalytics(project, today) {
  const works = (project && project.works) || [];
  const total = emptyGroup('all', 'Все работы');
  const companies = new Map(projectCompanies(project).map((c) => [c.id, emptyGroup(c.id, c.name, c.color)]));
  const brigades = new Map(((project && project.brigades) || []).map((b) => [b.id, emptyGroup(b.id, b.name || 'Бригада')]));
  const noBrigade = emptyGroup('-', 'Без бригады');
  const places = new Map();
  const weeks = new Map();
  const soon = [];
  const limit = isIso(today) ? addDays(today, 7) : '';

  for (const w of works) {
    addToGroup(total, w, today);
    const co = companies.get(workCompany(project, w).id);
    if (co) addToGroup(co, w, today);
    addToGroup(brigades.get(w.brigadeId) || noBrigade, w, today);
    const place = String(w.place || '').trim() || 'Место не указано';
    if (!places.has(place)) places.set(place, emptyGroup(place, place));
    addToGroup(places.get(place), w, today);

    if (isIso(w.end)) {
      const monday = addDays(w.end, -((new Date(`${w.end}T00:00:00Z`).getUTCDay() + 6) % 7));
      if (!weeks.has(monday)) weeks.set(monday, { start: monday, due: 0, done: 0 });
      const wk = weeks.get(monday);
      wk.due += 1;
      if (w.status === 'done') wk.done += 1;
      if (limit && w.status !== 'done' && w.end >= today && w.end <= limit) soon.push(w.id);
    }
  }

  const list = (m) => [...m.values()].filter((g) => g.total).map(closeGroup);
  const brigadeList = list(brigades);
  if (noBrigade.total) brigadeList.push(closeGroup(noBrigade));
  return {
    total: closeGroup(total),
    companies: [...companies.values()].map(closeGroup),
    brigades: brigadeList,
    places: list(places),
    weeks: [...weeks.values()].sort((a, b) => (a.start < b.start ? -1 : 1)),
    soon,
  };
}

/** Короткое имя: «Барбашин Максим Владимирович» → «Барбашин М. В.» */
export function shortName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || '';
  return `${parts[0]} ${parts.slice(1).map((p) => `${p[0].toUpperCase()}.`).join(' ')}`;
}

/** Новый номер записи, не совпадающий с уже занятыми */
export function nextId(prefix, items) {
  const used = new Set((items || []).map((x) => x.id));
  let n = (items || []).length + 1;
  while (used.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

/** Пустой проект */
export function emptyProject(name, today) {
  return {
    name, object: '', address: '', startDate: today, endDate: '', note: '',
    client: { name: '' }, contractor: { name: '' }, invoice: { number: '', date: '', amount: 0 },
    staff: [], equipment: [], brigades: [], works: [],
  };
}

/** Проверка файла с работами перед добавлением в проект: понятная причина или пустая строка */
export function worksImportProblem(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'Файл не похож на список работ: ожидается объект с полем works';
  if (!Array.isArray(doc.works) || !doc.works.length) return 'В файле нет ни одной работы (поле works)';
  if (doc.companies != null && !Array.isArray(doc.companies)) return 'Поле companies в файле должно быть списком';
  for (const w of doc.works) {
    if (!String((w && w.title) || '').trim()) return 'В файле есть работа без названия';
    if (!isIso(w.start) || !isIso(w.end)) return `У работы «${w.title}» нет дат начала и окончания`;
    if (w.end < w.start) return `У работы «${w.title}» дата окончания раньше начала`;
  }
  return '';
}

/**
 * Добавляет работы из файла к проекту, не трогая то, что уже есть.
 * Компании из файла заводятся в проекте, если их там ещё нет; работам раздаются
 * свободные номера, чтобы не столкнуться с существующими.
 * Возвращает { project, added, companies } — новый проект и что в него попало.
 */
export function mergeWorks(project, doc) {
  const base = { ...project };
  const companies = [...(base.companies || [])];
  // если компаний ещё не было, а в файле они есть — первой записываем свою, чтобы
  // работы, которые уже лежат в проекте, остались за нами
  const incoming = (doc.companies || []).filter((c) => c && c.id);
  if (incoming.length && !companies.length) {
    companies.push({ id: 'own', name: String((base.contractor && base.contractor.name) || '').trim() || 'Наша компания', color: COMPANY_COLORS[0] });
  }
  let addedCompanies = 0;
  for (const c of incoming) {
    if (companies.some((x) => x.id === c.id)) continue;
    companies.push({ id: c.id, name: String(c.name || '').trim() || `Компания ${companies.length + 1}`, color: c.color || COMPANY_COLORS[companies.length % COMPANY_COLORS.length] });
    addedCompanies += 1;
  }
  const works = [...(base.works || [])];
  for (const w of doc.works) {
    const id = nextId('w', works);
    works.push({ ...w, id, media: Array.isArray(w.media) ? w.media : [] });
  }
  return { project: { ...base, works, companies }, added: doc.works.length, companies: addedCompanies };
}

/** Проверка файла проекта перед загрузкой на сервер: понятная причина или пустая строка */
export function importProblem(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'Файл не похож на проект: ожидается объект с полями name, works, staff';
  if (!String(doc.name || '').trim()) return 'В файле нет названия проекта (поле name)';
  for (const key of ['works', 'staff', 'equipment', 'brigades']) {
    if (doc[key] != null && !Array.isArray(doc[key])) return `Поле ${key} в файле должно быть списком`;
  }
  for (const w of doc.works || []) {
    if (!String(w.title || '').trim()) return 'В файле есть работа без названия';
    if (!isIso(w.start) || !isIso(w.end)) return `У работы «${w.title}» нет дат начала и окончания`;
    if (w.end < w.start) return `У работы «${w.title}» дата окончания раньше начала`;
  }
  return '';
}

// ── Выходной день ──
export const WEEKDAY_NAMES = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

/** Выходной день недели в проекте: 0 — воскресенье (по умолчанию) … 6 — суббота */
export function restDayOf(project) {
  const n = Number(project && project.restDay);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 0;
}

// ── Календарь по факту ──
/**
 * Фактические сроки работы: { start, end, running, shift }.
 * Начало — отметка «начали» или плановая дата; окончание — отметка «закончили», у идущей работы — сегодня,
 * у выполненной без отметки — плановая дата. Запланированные и приостановленные без отметок — null.
 * shift — на сколько дней окончание позже (+) или раньше (−) плана; у идущей считается только опоздание.
 */
export function factRange(work, today) {
  const started = isIso(work.factStart);
  if (!started && work.status !== 'progress' && work.status !== 'done') return null;
  let start = started ? work.factStart : work.start;
  if (!isIso(start)) return null;
  if (!started && start > today) start = today; // «в работе» раньше плановой даты
  const running = work.status !== 'done' && !isIso(work.factEnd);
  let end = isIso(work.factEnd) ? work.factEnd : running ? today : work.end;
  if (!isIso(end) || end < start) end = start;
  const diff = isIso(work.end) ? dayNumber(end) - dayNumber(work.end) : 0;
  return { start, end, running, shift: running ? Math.max(0, diff) : diff };
}

// ── Бюджет на строительство ──
/** { budget, planned, paid, doneCost, left, paidPct, unpriced } — суммы в тенге */
export function budgetSummary(project) {
  const works = project.works || [];
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const planned = works.reduce((s, w) => s + num(w.cost), 0);
  const paid = works.reduce((s, w) => s + num(w.paid), 0);
  const doneCost = works.filter((w) => w.status === 'done').reduce((s, w) => s + num(w.cost), 0);
  const budget = num(project.budget) || num(project.invoice && project.invoice.amount) || planned;
  return {
    budget, planned, paid, doneCost,
    left: budget - paid,
    paidPct: budget ? Math.min(100, Math.round((paid / budget) * 100)) : 0,
    donePct: budget ? Math.min(100, Math.round((doneCost / budget) * 100)) : 0,
    unpriced: works.filter((w) => !num(w.cost)).length,
  };
}

/** «12 500 000 ₸» */
export function money(n) {
  return `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₸`;
}

// ── Подгруппы техники ──
export const MACHINE_GROUPS = [
  { id: 'crane', label: 'Краны' },
  { id: 'manipulator', label: 'Манипуляторы' },
  { id: 'lift', label: 'Автовышки и подъёмники' },
  { id: 'truck', label: 'Автомобили' },
  { id: 'earth', label: 'Землеройная техника' },
  { id: 'other', label: 'Прочая техника' },
];
const MACHINE_RULES = [
  ['manipulator', /манипулятор|кму|борт.*кран|самопогруз/],
  ['lift', /вышк|подъ[её]мник|агп|люльк|ножнич|телескоп|jgk/],
  ['crane', /кран|\bqy\s?\d|xzj\d/],
  ['earth', /экскаватор|бульдозер|погрузчик|грейдер|каток|трактор|бобкэт|bobcat|jcb|мини-?погруз|ямобур|бур/],
  ['truck', /камаз|самосвал|газел|грузов|автомоб|машин|фургон|тягач|бортов|пикап|легков|микроавтобус|toyota|hyundai|isuzu|howo|shacman|зил|газ\b|уаз|лада|нива|subaru|mitsubishi|nissan|kia\b|lexus|ford|chevrolet|volkswagen|mercedes|bmw|audi|honda|mazda|renault|daewoo|dongfeng|faw\b|foton|jac\b/],
];

/** Подгруппа техники по названию (когда она не выбрана вручную) */
export function guessMachineGroup(name) {
  const s = String(name || '').toLowerCase();
  for (const [id, re] of MACHINE_RULES) if (re.test(s)) return id;
  return 'other';
}
export const machineGroup = (m) => (m && MACHINE_GROUPS.some((g) => g.id === m.group) ? m.group : guessMachineGroup(m && m.name));

// ── Виды работ (для картинки на графике) ──
export const WORK_KINDS = [
  { id: 'steel', label: 'Металлоконструкции' },
  { id: 'stairs', label: 'Лестницы и площадки' },
  { id: 'rails', label: 'Рельсы и пути' },
  { id: 'roof', label: 'Кровля' },
  { id: 'walls', label: 'Стены и панели' },
  { id: 'concrete', label: 'Бетон и фундамент' },
  { id: 'floor', label: 'Полы' },
  { id: 'earth', label: 'Земляные работы' },
  { id: 'drain', label: 'Вода, ливнёвка, канализация' },
  { id: 'electric', label: 'Электрика' },
  { id: 'heat', label: 'Отопление' },
  { id: 'vent', label: 'Вентиляция' },
  { id: 'cut', label: 'Резка и отверстия' },
  { id: 'weld', label: 'Сварка' },
  { id: 'paint', label: 'Покраска и отделка' },
  { id: 'doors', label: 'Ворота, двери, окна' },
  { id: 'lift', label: 'Подъём и монтаж краном' },
  { id: 'other', label: 'Другие работы' },
];
const WORK_RULES = [
  ['cut', /резк|отверст|алмазн|сверл|штроб/],
  ['drain', /ливн|канализ|септик|водопровод|водосток|водоотв|колод|дренаж|труб|сантех/],
  ['roof', /кровл|крыш|конёк|конек|мембран/],
  ['weld', /свар/],
  ['electric', /электр|кабел|освещ|щит|провод|заземл|молниезащ/],
  ['heat', /отоплен|радиатор|кот[её]л|теплов|теплотрасс/],
  ['vent', /вентил|воздуховод|кондицион|дымоуд/],
  ['stairs', /лестни|марш|перил|огражден/],
  ['rails', /рельс|подкранов/],
  ['doors', /ворот|двер|окн|витраж|остеклен/],
  ['walls', /сэндвич|сендвич|панел|профлист|стен|кладк|обшивк|фасад|перегород/],
  ['floor', /пол\b|полы|полов|стяжк|топпинг|покрыти/],
  ['concrete', /бетон|фундамент|опалуб|армир|залив|плит|ростверк|анкер/],
  ['earth', /грунт|котлован|землян|планировк|отсыпк|траншe|транше|засыпк/],
  ['steel', /металлоконстр|каркас|колонн|ферм|балк|прогон|связ|монтаж мк|\bмк\b|стальн|лестни|рельс/],
  ['paint', /покрас|окрас|грунтов|огнезащ|отделк|штукат|шпакл/],
  ['lift', /кран|подъ[её]м|разгруз|погруз|монтаж/],
];

/** Вид работ по названию (когда он не выбран вручную) */
export function guessWorkKind(title) {
  const s = String(title || '').toLowerCase();
  for (const [id, re] of WORK_RULES) if (re.test(s)) return id;
  return 'other';
}
export const workKind = (w) => (w && WORK_KINDS.some((k) => k.id === w.kind) ? w.kind : guessWorkKind(w && w.title));

/** Картинка работы на графике: последнее фото или null (тогда рисуется значок вида работ) */
export function workPicture(work) {
  const photos = (work.media || []).filter((m) => m.kind !== 'video' && m.url);
  return photos.length ? photos[photos.length - 1].url : null;
}

// ── Люди ──
/** Инициалы для кружка вместо фото: «Барбашин Максим Владимирович» → «БМ» */
export function initials(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}
/** Постоянный оттенок кружка по имени (0…359) */
export function nameHue(full) {
  let h = 0;
  for (const ch of String(full || '')) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

// ── Места на модели ангара 25 × 91 м ──
// Все координаты: x — метры от западного торца, где вход; z — метры от северной стены. Высоты — над полом.
export const HANGAR = {
  width: 25, length: 91, eave: 20, ridge: 23, bays: 13,
  // выступ пола вверх — плита в восточном конце здания (от конца ж/д тупика до торца), от стены до стены: на ней стоят
  // площадка грохота со своими маршами и этажерка. От какого метра по длине, длина, от какого метра поперёк,
  // ширина и высота над полом
  step: { from: 52, length: 39, z: 0, width: 25, height: 2 },
};
// Что стоит внутри здания — по фотографиям объекта. Высоты площадок — над тем полом, на котором стоит оборудование
// (на выступе пол выше). Оборудование идёт вдоль южной стены, по ходу от входа:
// будка в углу, двухэтажная лестница и дробилка (если смотреть изнутри на вход — слева от него), наклонный
// конвейер, площадка грохота с двумя маршами в середине, этажерка с бункерами у восточного торца. Сверху два мостовых крана.
export const HANGAR_PLANT = {
  booth: { x: 0.8, z: 19.6, l: 5.6, w: 4.6, h: 3.2 },
  crusherStair: { x: 6.8, z: 20.2, l: 5.2, w: 3.2, levels: [4.7, 9.4, 13.6] }, // три этажа: площадка дробилки, площадка питания и верхняя площадка под краном
  crusher: { x: 12, z: 18.8, l: 6, w: 5.5, h: 4.5, top: 9.4 },
  conveyor: { x1: 18, y1: 4.6, x2: 36.6, y2: 10.9, z: 22.6, w: 1.6 }, // y — над основным полом: поднимается к верхней площадке грохота
  screen: { x: 36, z: 18.5, l: 9.6, w: 5.6, levels: [5, 8.5], upper: { x: 36.4, l: 4.6 } },
  rack: { x: 56.5, z: 11.5, l: 12, w: 13, levels: [7, 10, 12.5] }, // отметки площадок — над основным полом
  rackStair: { x: 57, z: 8.1, l: 4.6, w: 3.2 }, // по фото: этажерка в восточном конце цеха, лестница сбоку — с северной стороны
  cranes: { rail: 14.5, at: [41, 66.5] }, // отметка подкрановых рельсов и где стоят мосты; у каждого крана своя будка
  // по фотографиям 12.12.2026:
  track: { z: 2.2, from: 60, trench: 4 }, // ж/д тупик: путь заходит через восточные ворота и кончается у фасовки (from) торцевой стенкой; идёт в выемке выступа вдоль северной стены
  carts: { z: 21.3, out: 11.5, at: [37.4, 40.4, 43.4] }, // тележки с ковшами: стоят под зонтами грохота (z), рельсы идут поперёк цеха до лебёдок (out)
  ladles: { x: 20, z: 19.4, n: 5, gap: 2.4 }, // ковши с кусковым материалом вдоль эстакады конвейера
  packers: { x: 59.6, z: [13.4, 16.4, 19.6, 22.6] }, // четыре места фасовки в биг-бэги под этажеркой
  filter: { x: 49, l: 12, out: 1.2, w: 5 }, // рукавный фильтр снаружи у южной стены: отступ от стены и ширина
  ktp: { x: -16, z: 2 }, // трансформаторная подстанция 1000 кВА у западного торца
};
/** На сколько метров пол в точке выше основного уровня (плита на дальней от входа половине здания) */
export function floorRise(x, z) {
  const s = HANGAR.step;
  if (!s || !(s.height > 0)) return 0;
  const inside = x >= s.from && x <= Math.min(HANGAR.length, s.from + s.length) && z >= s.z && z <= Math.min(HANGAR.width, s.z + s.width);
  return inside ? s.height : 0;
}
/** Что показать на плане здания под точками работ: [{ kind: 'step' | 'f2' | 'unit' | 'line', x, z, l, w, label }] */
export function hangarPlan() {
  const p = HANGAR_PLANT, s = HANGAR.step;
  const r = (o, label = '') => ({ kind: 'unit', x: o.x, z: o.z, l: o.l, w: o.w, label });
  return [
    { kind: 'step', x: s.from, z: s.z, l: Math.min(s.length, HANGAR.length - s.from), w: Math.min(s.width, HANGAR.width - s.z), label: `выступ +${s.height} м` },
    { kind: 'f2', x: p.rack.x, z: p.rack.z, l: p.rack.l, w: p.rack.w, label: '2 этаж' },
    r(p.rackStair), r(p.screen, 'Грохот'), r(p.crusher, 'Дробилка'), r(p.crusherStair), r(p.booth, 'Будка'),
    { kind: 'line', x: p.conveyor.x1, z: p.conveyor.z, l: p.conveyor.x2 - p.conveyor.x1, w: 0, label: '' },
  ];
}
export const HANGAR_ZONES = [
  { id: 'all', label: 'Всё здание' },
  { id: 'frame', label: 'Каркас' },
  { id: 'roof', label: 'Кровля' },
  { id: 'wall-n', label: 'Стена длинная, северная' },
  { id: 'wall-s', label: 'Стена длинная, южная' },
  { id: 'wall-w', label: 'Торец западный' },
  { id: 'wall-e', label: 'Торец восточный' },
  { id: 'floor', label: 'Пол' },
  { id: 'outside', label: 'Площадка вокруг' },
];
const KIND_ZONE = { roof: 'roof', steel: 'frame', stairs: 'frame', rails: 'floor', weld: 'frame', floor: 'floor', concrete: 'floor', earth: 'outside', drain: 'outside', walls: 'wall-s', doors: 'wall-w', lift: 'frame' };

/** Место работы на модели: выбранное вручную или подсказанное видом работ и текстом «места» */
export function workZone(work) {
  if (work && HANGAR_ZONES.some((z) => z.id === work.zone)) return work.zone;
  const s = `${(work && work.place) || ''} ${(work && work.title) || ''}`.toLowerCase();
  if (/кровл|крыш|конёк|конек/.test(s)) return 'roof';
  if (/торец/.test(s)) return /вост/.test(s) ? 'wall-e' : 'wall-w';
  if (/север/.test(s)) return 'wall-n';
  if (/юж/.test(s)) return 'wall-s';
  if (/\bпол\b|полы|стяжк/.test(s)) return 'floor';
  if (/снаружи|улиц|площадк|территор|ливн|колод|траншe|транше/.test(s)) return 'outside';
  return KIND_ZONE[workKind(work)] || 'all';
}

/**
 * Календарь по факту по дням: { 'ГГГГ-ММ-ДД': [{ work, fact, running, late }] }.
 * late — этот день позже планового окончания работы. Не длиннее двух лет на работу.
 */
export function buildFactDays(project, today) {
  const out = {};
  for (const work of (project && project.works) || []) {
    const fact = factRange(work, today);
    if (!fact) continue;
    const a = dayNumber(fact.start), b = Math.min(dayNumber(fact.end), a + 730);
    for (let n = a; n <= b; n++) {
      const iso = isoFromDayNumber(n);
      (out[iso] = out[iso] || []).push({ work, fact, running: fact.running, late: isIso(work.end) && iso > work.end });
    }
  }
  for (const list of Object.values(out)) list.sort((x, y) => Number(y.late) - Number(x.late) || String(x.work.start).localeCompare(String(y.work.start)));
  return out;
}

// ── Что и где показать на модели здания для каждой работы ──
// Второй этаж — первая площадка этажерки с бункерами, отметка +7 м.
export const HANGAR_INNER = {
  floor2: HANGAR_PLANT.rack.levels[0],
  mezzFrom: HANGAR_PLANT.rack.x, mezzTo: HANGAR_PLANT.rack.x + HANGAR_PLANT.rack.l,
  mezzZ: HANGAR_PLANT.rack.z, mezzW: HANGAR_PLANT.rack.w,
};

export const WORK_SHAPES = [
  { id: 'stairs', label: 'Лестничные марши' },
  { id: 'storm', label: 'Ливнёвка и колодец' },
  { id: 'sewer', label: 'Канализация и септик' },
  { id: 'sheet_roof', label: 'Кровля' },
  { id: 'sheet_wall', label: 'Обшивка стены' },
  { id: 'opening', label: 'Отверстие, проём' },
  { id: 'box', label: 'Короб, оборудование' },
  { id: 'rails', label: 'Рельсы' },
  { id: 'embeds', label: 'Закладные детали' },
  { id: 'heating', label: 'Отопление' },
  { id: 'frame', label: 'Каркас здания' },
  { id: 'pin', label: 'Отметка места' },
];
const SHAPE_RULES = [
  ['stairs', /лестни|марш/],
  ['storm', /ливн|водосток|водоотв/],
  ['sewer', /канализ|септик/],
  ['heating', /отоплен|радиатор|котельн|теплотрасс/],
  ['rails', /рельс/],
  ['embeds', /закладн|анкер/],
  ['opening', /отверст|про[её]м|сверл/],
  ['box', /короб|дробилк|бункер|оборудован|станок|будк/],
  ['sheet_roof', /кровл|крыш|конёк|конек/],
  ['sheet_wall', /профлист|сэндвич|сендвич|панел|обшивк|фасад/],
  ['frame', /каркас|колонн|ферм|балк|прогон|связ/],
];
/** Что нарисовать на модели, если это не выбрано вручную */
export function guessShape(work) {
  const s = `${(work && work.title) || ''}`.toLowerCase();
  for (const [id, re] of SHAPE_RULES) if (re.test(s)) return id;
  return /крыш|кровл/.test(String((work && work.place) || '').toLowerCase()) ? 'sheet_roof' : 'pin';
}
/** Этаж работы: выбранный вручную, либо из текста «2 этаж», либо 0 — не внутри по этажам */
export function workFloor(work) {
  const f = Number(work && work.floor);
  if (f === 1 || f === 2) return f;
  const m = `${(work && work.place) || ''} ${(work && work.title) || ''}`.match(/(\d)\s*-?\s*(?:й|ой)?\s*этаж/i);
  return m && (m[1] === '1' || m[1] === '2') ? Number(m[1]) : 0;
}
/** Сколько штук нарисовать: «2 лестничных маршей», «11 штук», «6 полос» */
export function workCount(work, fallback = 1) {
  const s = `${(work && work.title) || ''} ${(work && work.volume) || ''}`.toLowerCase();
  const m = s.match(/(\d{1,2})\s*(?:штук|шт\b|полос|лестни|марш|отверст|короб)/);
  const n = m ? Number(m[1]) : fallback;
  return Math.max(1, Math.min(24, n || fallback));
}
// точка по умолчанию [вдоль здания от западного торца, поперёк от северной стены], м
// Места по фотографиям объекта: марши — у площадки грохота, короб — под дробилкой, отверстия — у будки, второй этаж — на этажерке.
// Ни одна работа не должна лежать на краю выступа пола (52-й метр): рельсы — целиком на плите, закладные — на нижнем полу.
const SHAPE_SPOT = {
  stairs: [31.5, 19.4], storm: [74, 29], sewer: [-9, 8], sheet_roof: [35, 12.5], sheet_wall: [28, 25], opening: [2.4, 21.6],
  box: [15, 21.6], rails: [36, 12], embeds: [10, 5], heating: [35, 0.6], frame: [35, 12.5], pin: [35, 12.5],
};
const SHAPE_SPOT_F2 = { opening: [62.5, 21], embeds: [58.5, 15.5], box: [60.5, 18], pin: [60.5, 18], rails: [60.5, 18] }; // на площадке этажерки (она в восточном конце цеха)
// на сколько сдвигать следующую работу с той же фигурой, чтобы они не слились: [вдоль, поперёк]
const SHAPE_NEXT = { opening: [19.6, -3.1], box: [0, -8] };
// вторая лестница — двухэтажная, у входа: точка на плане — середина её клетки
const STAIR2 = [HANGAR_PLANT.crusherStair.x + HANGAR_PLANT.crusherStair.l / 2, HANGAR_PLANT.crusherStair.z + HANGAR_PLANT.crusherStair.w / 2];
const OUTSIDE = new Set(['storm', 'sewer']);

/**
 * Места всех работ проекта на модели: Map(id работы → { shape, floor, x, z, count, auto, label }).
 * x — метры от западного торца (0…91), z — от северной стены (0…25); снаружи здания значения выходят за эти пределы.
 * Работы с одинаковой фигурой на одном этаже, поставленные автоматически, раздвигаются, чтобы не слиться.
 */
export function projectPlaces(works) {
  const out = new Map();
  const taken = new Map();
  for (const w of works || []) {
    const shape = WORK_SHAPES.some((x) => x.id === w.shape) ? w.shape : guessShape(w);
    let floor = workFloor(w);
    if (!floor && ['opening', 'embeds', 'box', 'rails', 'pin', 'stairs'].includes(shape)) floor = 1;
    if (OUTSIDE.has(shape) || shape === 'sheet_roof' || shape === 'sheet_wall' || shape === 'heating' || shape === 'frame') floor = 0;
    const manual = w.pos && Number.isFinite(Number(w.pos.x)) && Number.isFinite(Number(w.pos.z));
    let [x, z] = (floor === 2 && SHAPE_SPOT_F2[shape]) || SHAPE_SPOT[shape];
    if (manual) { x = Number(w.pos.x); z = Number(w.pos.z); } else {
      const key = `${shape}:${floor}`;
      const n = taken.get(key) || 0;
      taken.set(key, n + 1);
      if (n && !['storm', 'sewer', 'heating', 'sheet_roof', 'frame'].includes(shape)) {
        if (floor === 2) {
          x += 4 * n;
        } else if (shape === 'box') {
          // раскладываем короба аккуратной сеткой внутри цеха (3 ряда поперёк, затем шаг вдоль)
          const row = n % 3;
          const col = Math.floor(n / 3);
          x = SHAPE_SPOT.box[0] + col * 10;
          z = SHAPE_SPOT.box[1] - row * 8;
        } else if (shape === 'stairs') {
          // у маршей длина ~15 м — сдвигаем внутри цеха, не выходя за восточную стену
          const col = n % 2;
          const row = Math.floor(n / 2);
          x = SHAPE_SPOT.stairs[0] + col * 14;
          z = SHAPE_SPOT.stairs[1] - row * 5;
        } else if (shape === 'pin') {
          // отметки мест раскладываем по рядам внутри ангара (не улетают за Восток)
          const col = n % 5;
          const row = Math.floor(n / 5);
          x = 12 + col * 13;
          z = 12.5 + ((row % 2 === 0 ? -1 : 1) * Math.ceil(row / 2) * 4.5);
        } else {
          const [dx, dz] = SHAPE_NEXT[shape] || [13, 0];
          x += dx * n; z += dz * n;
        }
      }
      if (floor === 2) { // второй этаж есть только на этажерке
        x = Math.max(HANGAR_INNER.mezzFrom + 1.5, Math.min(HANGAR_INNER.mezzTo - 1.5, x));
        z = Math.max(HANGAR_INNER.mezzZ + 1.5, Math.min(HANGAR_INNER.mezzZ + HANGAR_INNER.mezzW - 1.5, z));
      } else if (floor === 1 && !OUTSIDE.has(shape)) {
        // жёсткие границы внутри стен ангара, чтобы ни одна фигура не вылетала наружу
        const maxX = shape === 'stairs' ? HANGAR.length - 18 : shape === 'rails' ? HANGAR.length - 16 : HANGAR.length - 3.5;
        const minX = shape === 'rails' ? 16 : 2.2;
        const maxZ = shape === 'stairs' ? HANGAR.width - 4.5 : HANGAR.width - 2.5;
        const minZ = 2.5;
        // если шаг вдоль увёл за край — переносим в следующий ряд поперёк
        if (x > maxX && shape !== 'box' && shape !== 'stairs' && shape !== 'pin') {
          const span = Math.max(10, maxX - minX);
          const wrap = Math.floor((x - minX) / span);
          x = minX + ((x - minX) % span);
          z = Math.max(minZ, Math.min(maxZ, z - wrap * 4.5));
        }
        x = Math.max(minX, Math.min(maxX, x));
        z = Math.max(minZ, Math.min(maxZ, z));
      }
    }
    const where = shape === 'stairs' ? 'внутри здания' : floor ? `${floor} этаж` : OUTSIDE.has(shape) ? 'снаружи здания' : shape === 'sheet_roof' ? 'верх здания' : shape === 'sheet_wall' ? 'снаружи здания' : shape === 'heating' ? 'вдоль стен' : 'здание';
    // лестниц обычно две и стоят они в разных местах: первая — в середине здания, два марша у площадки грохота;
    // вторая — двухэтажная, у входа рядом с дробилкой (изнутри, лицом ко входу — слева); у каждой своя точка на плане
    const manual2 = w.pos2 && Number.isFinite(Number(w.pos2.x)) && Number.isFinite(Number(w.pos2.z));
    const second = shape === 'stairs' ? { x2: manual2 ? Number(w.pos2.x) : STAIR2[0], z2: manual2 ? Number(w.pos2.z) : STAIR2[1], auto2: !manual2 } : {};
    out.set(w.id, { ...second, shape, floor, x, z, count: workCount(w, shape === 'stairs' ? 2 : shape === 'rails' ? 6 : shape === 'embeds' ? 6 : 1), auto: !manual, label: where });
  }
  return out;
}
