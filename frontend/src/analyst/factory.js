// Завод (проект модуля «Строительство зданий и сооружений») в кабинете аналитика — чистая логика (node --test).
// Данные: GET /api/v1/analytics/factory — график работ, компании, бригады и файлы без личных данных.
// В кабинете завод только показывается: график ведут администратор и менеджер в своём модуле.
import { addDays, daysBetween, weekDays, isoOf } from './studio.js';

export const FACTORY_GROUP = 'Завод';
const STATUSES = ['plan', 'progress', 'done', 'hold'];
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => String(v ?? '').trim();
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const maxIso = (a, b) => (a > b ? a : b);
const minIso = (a, b) => (a < b ? a : b);

/** Приводит ответ сервера к рабочему виду; null — завода нет. Работы без даты начала отбрасываются. */
export function normalizeFactory(raw) {
  if (!raw || typeof raw !== 'object' || !str(raw.id)) return null;
  const companies = arr(raw.companies).filter((c) => c && str(c.id)).map((c) => ({ id: str(c.id), name: str(c.name) || 'Компания', color: /^#[0-9a-f]{6}$/i.test(str(c.color)) ? str(c.color) : '' }));
  const brigades = arr(raw.brigades).filter((b) => b && str(b.id)).map((b) => ({ id: str(b.id), name: str(b.name) || 'Бригада', people: num(b.people), members: arr(b.members).map(str).filter(Boolean), equipment: arr(b.equipment).map(str).filter(Boolean) }));
  const own = companies[0] ? companies[0].id : '';
  const works = arr(raw.works).filter((w) => w && str(w.id) && isoOf(w.start)).map((w) => {
    const start = isoOf(w.start);
    return {
      id: str(w.id), title: str(w.title) || 'Работа', place: str(w.place), volume: str(w.volume), start, end: isoOf(w.end) && isoOf(w.end) >= start ? isoOf(w.end) : start,
      status: STATUSES.includes(w.status) ? w.status : 'plan', brigadeId: brigades.some((b) => b.id === str(w.brigadeId)) ? str(w.brigadeId) : '',
      company: companies.some((c) => c.id === str(w.company)) ? str(w.company) : own, note: str(w.note), check: str(w.check),
      factStart: isoOf(w.factStart), factEnd: isoOf(w.factEnd), kind: str(w.kind), cost: num(w.cost), paid: num(w.paid), photos: num(w.photos), videos: num(w.videos),
    };
  });
  const files = arr(raw.files).filter((f) => f && (str(f.name) || str(f.title))).map((f) => ({
    type: ['doc', 'photo', 'video'].includes(f.type) ? f.type : 'doc', title: str(f.title), kind: str(f.kind), url: str(f.url), name: str(f.name) || str(f.title), size: num(f.size),
    date: isoOf(f.date), addedAt: str(f.addedAt), addedBy: str(f.addedBy), work: str(f.work), workId: str(f.workId),
  }));
  const restDay = Number.isInteger(raw.restDay) && raw.restDay >= 0 && raw.restDay <= 6 ? raw.restDay : 0;
  return {
    id: str(raw.id), name: str(raw.name) || 'Завод', address: str(raw.address), startDate: isoOf(raw.startDate), endDate: isoOf(raw.endDate), budget: num(raw.budget), restDay,
    version: num(raw.version), staff: num(raw.staff), machines: num(raw.machines), companies, brigades, works, files, filesAll: Math.max(files.length, num(raw.filesAll)),
  };
}

/** Короткое имя завода для подписей: без слова «Завод» в начале. */
export const shortName = (f) => (f ? f.name.replace(/^завод\s+/i, '') : '');

/**
 * Где работа стоит на шкале: начатая — по факту, не начатая — по плану.
 * tone: done — сделана, now — идёт в срок, late — срок прошёл, plan — впереди, hold — приостановлена.
 * lateDays — на сколько дней просрочена (0 — в срок).
 */
export function workSpan(w, today) {
  if (w.status === 'done') {
    const from = w.factStart || w.start;
    return { from, to: maxIso(w.factEnd || w.end, from), tone: 'done', lateDays: 0 };
  }
  const lateDays = w.end < today ? daysBetween(w.end, today) : 0;
  if (w.status === 'progress') {
    const from = minIso(w.factStart || w.start, today);
    return { from, to: maxIso(w.end, today), tone: lateDays ? 'late' : 'now', lateDays };
  }
  return { from: w.start, to: w.end, tone: w.status === 'hold' ? 'hold' : lateDays ? 'late' : 'plan', lateDays };
}

const isOpen = (w) => w.status !== 'done';
const dowJs = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 — воскресенье, как restDay проекта

export const performerId = (w) => (w.brigadeId ? `fb:${w.brigadeId}` : `fc:${w.company || 'own'}`);

/** Исполнители завода: бригада, а если у работы её нет — компания. Только те, у кого есть работы. */
export function performers(f) {
  if (!f) return [];
  const used = new Set(f.works.map(performerId));
  const out = [];
  f.brigades.forEach((b) => {
    if (used.has(`fb:${b.id}`)) out.push({ id: `fb:${b.id}`, name: b.name, role: b.people ? `бригада · ${b.people} чел.` : 'бригада', group: FACTORY_GROUP, color: '', kind: 'brigade', members: b.members, equipment: b.equipment, ro: true });
  });
  f.companies.forEach((c, i) => {
    if (used.has(`fc:${c.id}`)) out.push({ id: `fc:${c.id}`, name: c.name, role: i === 0 ? 'работы без бригады' : 'подрядчик', group: FACTORY_GROUP, color: c.color, kind: 'company', members: [], equipment: [], ro: true });
  });
  if (used.has('fc:own') && !out.some((p) => p.id === 'fc:own')) out.push({ id: 'fc:own', name: 'Наша компания', role: 'работы без бригады', group: FACTORY_GROUP, color: '', kind: 'company', members: [], equipment: [], ro: true });
  return out;
}

const STATE_BY_TONE = { done: 'done', now: 'booked', late: 'booked', plan: 'pencilled', hold: 'pencilled' };

/**
 * Работы завода как сессии планера: полоса на плановые дни работы (их и двигают на шкале).
 * links — связи «идёт следом» из документа кабинета ({ 'fw:работа': 'за кем' }).
 */
export function factorySessions(f, today, links = {}) {
  if (!f) return [];
  const ids = new Set(f.works.map((w) => `fw:${w.id}`));
  return f.works.map((w) => {
    const sp = workSpan(w, today);
    const to = links[`fw:${w.id}`] || '';
    return { id: `fw:${w.id}`, title: w.title, who: performerId(w), date: w.start, dateEnd: w.end > w.start ? w.end : '', start: '08:00', end: '19:00', kind: 'work', state: STATE_BY_TONE[sp.tone], follows: to && (!to.startsWith('fw:') || ids.has(to)) ? to : '', dealId: '', note: w.place, ro: true, tone: sp.tone, work: w };
  });
}

/** Новые плановые даты работ завода после жеста на шкале: [{ id, start, end }] — только те, что изменились. */
export function workMoves(f, sessions) {
  if (!f) return [];
  const byId = new Map(f.works.map((w) => [`fw:${w.id}`, w]));
  return sessions.filter((s) => byId.has(s.id)).map((s) => ({ id: byId.get(s.id).id, start: s.date, end: s.dateEnd || s.date })).filter((m) => { const w = byId.get(`fw:${m.id}`); return w.start !== m.start || w.end !== m.end; });
}

/** Документ кабинета для показа: свои люди и сессии плюс исполнители и работы завода. Сам документ не меняется. */
export function withFactory(doc, f, today) {
  if (!f) return doc;
  return { ...doc, people: [...doc.people, ...performers(f)], sessions: [...doc.sessions, ...factorySessions(f, today, doc.workLinks)] };
}

/** Рабочие дни недели, в которую попадает today (без выходного дня проекта). */
export const workWeek = (f, today) => weekDays(today).filter((d) => dowJs(d) !== (f ? f.restDay : 0));

const activeOn = (w, day, today) => { if (w.status === 'hold') return false; const sp = workSpan(w, today); return sp.from <= day && sp.to >= day; };

/** Загрузка исполнителей на этой неделе: занятые рабочие дни из всех рабочих. */
export function weekLoad(f, today) {
  if (!f) return [];
  const days = workWeek(f, today);
  return performers(f).map((p) => {
    const mine = f.works.filter((w) => performerId(w) === p.id);
    const busy = days.filter((d) => mine.some((w) => activeOn(w, d, today))).length;
    const works = mine.filter((w) => days.some((d) => activeOn(w, d, today))).length;
    return { id: p.id, name: p.name, color: p.color, kind: p.kind, busy, capacity: days.length, works };
  }).sort((a, b) => b.busy - a.busy || b.works - a.works);
}

/** Четыре плитки главного экрана. */
export function factoryTiles(f, today) {
  const load = weekLoad(f, today);
  const busy = load.reduce((s, p) => s + p.busy, 0);
  const capacity = load.reduce((s, p) => s + p.capacity, 0);
  const spark = Array.from({ length: 21 }, (_, i) => { const d = addDays(today, i - 10); return f.works.filter((w) => activeOn(w, d, today)).length; });
  const open = f.works.filter(isOpen);
  const weekAgo = addDays(today, -6);
  const fresh = f.files.filter((x) => { const d = isoOf(x.addedAt) || x.date; return d && d >= weekAgo && d <= today; });
  const cost = f.works.reduce((s, w) => s + w.cost, 0);
  const paid = f.works.reduce((s, w) => s + w.paid, 0);
  const total = Math.max(f.budget, cost);
  return {
    week: { busy, capacity, share: capacity ? Math.round((busy / capacity) * 100) : 0, spark },
    works: { total: f.works.length, open: open.length, running: open.filter((w) => w.status === 'progress').length, check: open.filter((w) => w.check).length, late: open.filter((w) => w.end < today).length },
    files: { week: fresh.length, bytes: fresh.reduce((s, x) => s + x.size, 0), all: f.filesAll },
    money: { known: total > 0 || paid > 0, paid, total, left: Math.max(0, total - paid) },
  };
}

/** «Дальше»: работа, которая идёт и ближе всех к сроку, и следующие по плану. */
export function nextWork(f, today, limit = 3) {
  const who = new Map(performers(f).map((p) => [p.id, p]));
  const wrap = (w) => { const span = workSpan(w, today); return { work: w, span, performer: who.get(performerId(w)) || null, left: daysBetween(today, w.end) }; };
  const running = f.works.filter((w) => w.status === 'progress').sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start));
  // сначала то, что ещё в срок и кончается раньше всех; если все просрочены — самая свежая просрочка
  const main = running.find((w) => w.end >= today) || running[running.length - 1] || null;
  const upcoming = f.works.filter((w) => (w.status === 'plan' || w.status === 'hold') && w.start >= today).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const first = main || upcoming[0] || null;
  return { main: first ? wrap(first) : null, isRunning: !!main, running: running.length, late: running.filter((w) => w.end < today).length, rest: upcoming.filter((w) => w !== first).slice(0, limit).map(wrap) };
}

const weekStart = (iso) => weekDays(iso)[0];

/**
 * Готовность завода: доля сделанных работ, то же по компаниям и ход по неделям —
 * сколько работ должно быть закрыто по плану и сколько закрыто по факту (факт — только до текущей недели).
 */
export function factoryProgress(f, today, maxWeeks = 16) {
  const share = (done, total) => (total ? Math.round((done / total) * 1000) / 10 : 0);
  const done = f.works.filter((w) => w.status === 'done').length;
  const byCompany = f.companies.map((c) => {
    const mine = f.works.filter((w) => w.company === c.id);
    const d = mine.filter((w) => w.status === 'done').length;
    return { id: c.id, name: c.name, color: c.color, done: d, total: mine.length, share: share(d, mine.length) };
  }).filter((c) => c.total > 0);
  const chart = { labels: [], plan: [], fact: [], now: -1 };
  if (f.works.length) {
    const first = weekStart(f.works.reduce((m, w) => minIso(m, minIso(w.start, w.factStart || w.start)), f.works[0].start));
    const last = weekStart(maxIso(today, f.works.reduce((m, w) => maxIso(m, w.end), f.works[0].end)));
    let weeks = daysBetween(first, last) / 7 + 1;
    let from = first;
    if (weeks > maxWeeks) { from = addDays(last, -7 * (maxWeeks - 1)); weeks = maxWeeks; }
    const thisWeek = weekStart(today);
    for (let i = 0; i < weeks; i += 1) {
      const start = addDays(from, i * 7); const end = addDays(start, 6);
      chart.labels.push(start);
      chart.plan.push(f.works.filter((w) => w.end <= end).length);
      chart.fact.push(start <= thisWeek ? f.works.filter((w) => w.status === 'done' && (w.factEnd || w.end) <= end).length : null);
      if (start === thisWeek) chart.now = i;
    }
  }
  return { share: share(done, f.works.length), done, total: f.works.length, byCompany, chart };
}

/** Разделы работ (по полю «место»): сколько сделано, что идёт, ближайший срок. Открытые — первыми, по сроку. */
export function factorySections(f, today) {
  const map = new Map();
  f.works.forEach((w) => {
    const name = w.place || 'Без раздела';
    if (!map.has(name)) map.set(name, { name, works: [] });
    map.get(name).works.push(w);
  });
  const companyName = (id) => f.companies.find((c) => c.id === id)?.name || '';
  return [...map.values()].map(({ name, works }) => {
    const open = works.filter(isOpen);
    const done = works.length - open.length;
    return {
      name, total: works.length, done, running: open.filter((w) => w.status === 'progress').length, late: open.filter((w) => w.end < today).length,
      share: Math.round((done / works.length) * 100), due: open.length ? open.reduce((m, w) => maxIso(m, w.end), open[0].end) : '', closed: open.length === 0,
      companies: [...new Set(works.map((w) => companyName(w.company)).filter(Boolean))], works,
    };
  }).sort((a, b) => Number(a.closed) - Number(b.closed) || (a.due || '9').localeCompare(b.due || '9') || b.total - a.total);
}

/** Разделы завода в виде карточек экрана «Объекты» (та же форма, что у objectCards). */
export function sectionCards(f, today) {
  if (!f) return [];
  return factorySections(f, today).map((s) => ({
    id: `sec:${s.name}`, kind: 'section', title: s.name, client: s.companies.join(', '), location: shortName(f),
    stage: s.done - 1, stageLabel: `${s.done} из ${s.total} работ`, steps: s.total, progress: s.share,
    sum: s.works.reduce((sum, w) => sum + w.cost, 0), due: s.due, timeUsed: null, lateDays: 0, overdue: s.late, closed: s.closed, running: s.running, works: s.works, raw: s,
  }));
}

/**
 * Отчёт по заводу за последние weeks недель (текущая — последняя):
 * сколько работ закрыли в каждую неделю, сколько должны были по плану, накопленный итог и строки по разделам.
 */
export function factoryReport(f, today, weeks = 12) {
  const last = weekDays(today)[0];
  const starts = Array.from({ length: weeks }, (_, i) => addDays(last, (i - weeks + 1) * 7));
  const doneAt = (w) => (w.status === 'done' ? w.factEnd || w.end : '');
  const inWeek = (d, start) => d && d >= start && d <= addDays(start, 6);
  const fact = starts.map((s) => f.works.filter((w) => inWeek(doneAt(w), s)).length);
  const plan = starts.map((s) => f.works.filter((w) => inWeek(w.end, s)).length);
  const factTotal = starts.map((s) => f.works.filter((w) => doneAt(w) && doneAt(w) <= addDays(s, 6)).length);
  const planTotal = starts.map((s) => f.works.filter((w) => w.end <= addDays(s, 6)).length);
  const total = fact.reduce((a, b) => a + b, 0);
  const prevFrom = addDays(starts[0], -7 * weeks);
  const before = f.works.filter((w) => doneAt(w) && doneAt(w) >= prevFrom && doneAt(w) < starts[0]).length;
  const best = fact.reduce((m, v, i) => (v > fact[m] ? i : m), 0);
  const rows = factorySections(f, today).map((s) => {
    const cost = s.works.reduce((sum, w) => sum + w.cost, 0); const paid = s.works.reduce((sum, w) => sum + w.paid, 0);
    const paidShare = cost > 0 ? Math.round((paid / cost) * 100) : null;
    return { name: s.name, stage: s.closed ? 'сдан' : s.running ? 'идёт' : s.done ? 'пауза' : 'не начат', companies: s.companies.join(', '), share: s.share, done: s.done, total: s.total, late: s.late, cost, paid, left: Math.max(0, cost - paid), paidShare, ahead: paidShare != null && paidShare > s.share };
  });
  return {
    starts, fact, plan, factTotal, planTotal, rows,
    total, delta: before >= 3 ? Math.round(((total - before) / before) * 100) : null,
    best: { week: starts[best], count: fact[best] }, latest: { week: last, count: fact[weeks - 1] },
    average: Math.round((total / weeks) * 10) / 10, gap: planTotal[weeks - 1] - factTotal[weeks - 1],
  };
}

/** Уведомления по заводу для колокольчика. */
export function factoryNotices(f, today) {
  if (!f) return [];
  const open = f.works.filter(isOpen);
  const late = open.filter((w) => w.end < today);
  const check = open.filter((w) => w.check);
  const out = [];
  if (late.length) out.push({ id: 'f-late', view: 'tasks', title: `Завод: просрочено работ — ${late.length}`, sub: late.slice(0, 2).map((w) => w.title).join(', ') });
  if (check.length) out.push({ id: 'f-check', view: 'tasks', title: `Завод: нужно уточнить — ${check.length}`, sub: check.slice(0, 2).map((w) => w.title).join(', ') });
  return out;
}

const EXT = (name) => (/\.([a-z0-9]{2,5})$/i.exec(name || '') || [])[1]?.toLowerCase() || '';
/** Файл для показа: расширение, картинка ли это, когда добавлен. */
export function fileView(x) {
  const ext = EXT(x.name) || EXT(x.url);
  return { ...x, ext, isImage: ['jpg', 'jpeg', 'png', 'webp'].includes(ext), when: isoOf(x.addedAt) || x.date, label: x.title || x.name, context: x.work || x.kind || (x.type === 'doc' ? 'документ' : '') };
}
export const recentFiles = (f, limit = 5) => (f ? f.files.slice(0, limit).map(fileView) : []);

/** Размер файла словами: 860 КБ, 12,9 МБ. */
export function fileSize(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '';
  if (b >= 1e9) return `${(b / 1e9).toFixed(1).replace('.', ',')} ГБ`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1).replace('.0', '').replace('.', ',')} МБ`;
  if (b >= 1e3) return `${Math.round(b / 1e3)} КБ`;
  return `${b} Б`;
}

/** Календарь: работы завода, которые в этот день начинаются или должны закончиться. */
export function factoryDayItems(f, date, today) {
  if (!f) return [];
  const out = [];
  f.works.forEach((w) => {
    const starts = w.start === date; const due = w.end === date;
    if (!starts && !due) return;
    out.push({ type: 'work', id: `fw:${w.id}`, title: w.title, time: '', mark: starts && due ? 'day' : starts ? 'start' : 'due', tone: workSpan(w, today).tone, work: w });
  });
  return out.sort((a, b) => (a.mark === 'due' ? 0 : 1) - (b.mark === 'due' ? 0 : 1) || a.title.localeCompare(b.title, 'ru'));
}

/** Доска задач: работы завода по колонкам (только чтение). Сделанных показываем последние doneLimit. */
export function factoryTasks(f, today, doneLimit = 8) {
  if (!f) return [];
  const card = (w) => ({
    id: `fw:${w.id}`, title: w.title, project: w.place || shortName(f), who: performerId(w), due: w.end, urgent: isOpen(w) && w.end < today, ro: true, work: w,
    col: w.status === 'done' ? 'done' : w.check ? 'review' : w.status === 'progress' ? 'doing' : 'todo',
  });
  const open = f.works.filter(isOpen).sort((a, b) => a.end.localeCompare(b.end)).map(card);
  const done = f.works.filter((w) => w.status === 'done').sort((a, b) => (b.factEnd || b.end).localeCompare(a.factEnd || a.end));
  return [...open, ...done.slice(0, doneLimit).map(card)];
}

/** Строки для поиска Ctrl+K. */
export function factorySearch(f, query, limit = 5) {
  const q = str(query).toLowerCase();
  if (!f || !q) return [];
  return f.works.filter((w) => [w.title, w.place, w.note].some((v) => v.toLowerCase().includes(q))).slice(0, limit).map((w) => ({ type: 'work', id: `fw:${w.id}`, title: w.title, sub: [w.place, `${w.start} — ${w.end}`].filter(Boolean).join(' · '), work: w }));
}

/** День стройки по счёту и сколько осталось до сдачи; null — дат в проекте нет. */
export function projectClock(f, today) {
  if (!f || !f.startDate) return null;
  const day = daysBetween(f.startDate, today) + 1;
  return { day: Math.max(0, day), left: f.endDate ? daysBetween(today, f.endDate) : null };
}
