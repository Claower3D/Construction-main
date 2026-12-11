// Расчёты для двух общих видов календаря — «Таймлайн» и «Список».
// Календари сайта хранят события по-разному; сюда они приходят в одном виде:
// { id, title, start, end, tone, group, sub, time, done, raw }, даты — 'ГГГГ-ММ-ДД'.

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WD_FULL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

export const isIso = (s) => ISO.test(String(s || ''));

export function isoOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

const dayNo = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const weekday = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

/** Понедельник недели, в которую попадает день */
export function mondayOf(iso) {
  return addDays(iso, -((weekday(iso) + 6) % 7));
}

/** Дни окна: { iso, day, wd, rest, today } */
export function windowDays(from, count, today, restDay = 0) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const iso = addDays(from, i);
    const wd = weekday(iso);
    out.push({ iso, day: Number(iso.slice(8)), wd: WD[wd], rest: wd === restDay, today: iso === today });
  }
  return out;
}

/** «16–30 ноября», «24 ноября — 7 декабря» */
export function rangeLabel(from, to) {
  const [, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${MON[m2 - 1]} ${y2}` : `${d1} ${MON[m1 - 1]} — ${d2} ${MON[m2 - 1]} ${y2}`;
}

/** «понедельник, 30 ноября» */
export function dayLabel(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${WD_FULL[weekday(iso)]}, ${d} ${MON[m - 1]}`;
}

/** Приводит событие к виду с корректными датами; без даты начала события нет */
export function normalize(items) {
  const out = [];
  for (const it of items || []) {
    if (!it || !isIso(it.start)) continue;
    const end = isIso(it.end) && it.end >= it.start ? it.end : it.start;
    out.push({ ...it, end, title: String(it.title || 'Без названия'), group: String(it.group || '').trim() || 'Без объекта' });
  }
  return out;
}

/**
 * Таймлайн: строки — группы (объекты), в строке полосы событий, попавших в окно.
 * Полосы, которые пересекаются по дням, расходятся по дорожкам (lane), чтобы не наезжать.
 * Полоса обрезается по краям окна; cutL / cutR показывают, что событие шире окна.
 */
export function timelineRows(items, from, count) {
  const to = addDays(from, count - 1);
  const base = dayNo(from);
  const groups = new Map();
  for (const it of normalize(items)) {
    if (it.end < from || it.start > to) continue;
    const s = it.start < from ? from : it.start;
    const e = it.end > to ? to : it.end;
    const bar = { item: it, col: dayNo(s) - base, span: dayNo(e) - dayNo(s) + 1, cutL: it.start < from, cutR: it.end > to, lane: 0 };
    // у однодневной полосы подпись не помещается внутри — выносим её вправо и держим под неё место
    bar.short = bar.span === 1 && bar.col <= count - 3;
    if (!groups.has(it.group)) groups.set(it.group, []);
    groups.get(it.group).push(bar);
  }
  const rows = [];
  for (const [name, bars] of groups) {
    bars.sort((a, b) => a.col - b.col || b.span - a.span);
    const laneEnd = []; // до какого столбца занята каждая дорожка
    for (const b of bars) {
      let lane = laneEnd.findIndex((end) => end <= b.col);
      if (lane < 0) { lane = laneEnd.length; laneEnd.push(0); }
      laneEnd[lane] = b.col + (b.short ? 3 : b.span);
      b.lane = lane;
    }
    rows.push({ name, bars, lanes: Math.max(1, laneEnd.length) });
  }
  rows.sort((a, b) => b.bars.length - a.bars.length || a.name.localeCompare(b.name, 'ru'));
  return rows;
}

/**
 * Список: события по дням окна. Многодневное событие показывается в день начала
 * (или в первый день окна, если началось раньше) с отметкой, до какого числа идёт.
 */
export function agendaDays(items, from, count) {
  const to = addDays(from, count - 1);
  const byDay = new Map();
  for (const it of normalize(items)) {
    if (it.end < from || it.start > to) continue;
    const day = it.start < from ? from : it.start;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ item: it, carried: it.start < from });
  }
  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([iso, list]) => ({ iso, list: list.sort((a, b) => String(a.item.time || '99').localeCompare(String(b.item.time || '99')) || a.item.title.localeCompare(b.item.title, 'ru')) }));
}

/**
 * «Полотно»: сплошная лента недель (пн–вс). В каждой неделе — полосы событий,
 * многодневные тянутся через дни и переносятся на следующую неделю; пересекающиеся
 * расходятся по дорожкам. Неделя: { monday, days: [{ iso, day, month, first, rest, today }], bars, lanes }.
 */
export function canvasWeeks(items, from, weeks, today, restDay = 0) {
  const all = normalize(items);
  const out = [];
  let monday = mondayOf(from);
  for (let w = 0; w < weeks; w += 1) {
    const sunday = addDays(monday, 6);
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const iso = addDays(monday, i);
      const day = Number(iso.slice(8));
      days.push({ iso, day, month: Number(iso.slice(5, 7)) - 1, first: day === 1, rest: weekday(iso) === restDay, today: iso === today });
    }
    const base = dayNo(monday);
    const bars = [];
    for (const it of all) {
      if (it.end < monday || it.start > sunday) continue;
      const s = it.start < monday ? monday : it.start;
      const e = it.end > sunday ? sunday : it.end;
      bars.push({ item: it, col: dayNo(s) - base, span: dayNo(e) - dayNo(s) + 1, cutL: it.start < monday, cutR: it.end > sunday, lane: 0 });
    }
    // длинные раньше, потом по началу и времени: так полосы меньше перескакивают между дорожками
    bars.sort((a, b) => a.col - b.col || b.span - a.span || String(a.item.time || '99').localeCompare(String(b.item.time || '99')) || a.item.title.localeCompare(b.item.title, 'ru'));
    const laneEnd = [];
    for (const b of bars) {
      let lane = laneEnd.findIndex((end) => end <= b.col);
      if (lane < 0) { lane = laneEnd.length; laneEnd.push(0); }
      laneEnd[lane] = b.col + b.span;
      b.lane = lane;
    }
    out.push({ monday, days, bars, lanes: laneEnd.length });
    monday = addDays(monday, 7);
  }
  return out;
}

/**
 * Сколько недель показать на «Полотне»: всегда с января 2023 года (раньше — если есть
 * более старые события, но не раньше 2020-го) и минимум на год вперёд от сегодня.
 */
export const CANVAS_FROM = '2023-01-01';
const CANVAS_FLOOR = '2020-01-01';
export function canvasRange(items, today) {
  const all = normalize(items);
  let from = CANVAS_FROM;
  let to = addDays(today, 365);
  for (const it of all) {
    if (it.start < from) from = it.start;
    if (it.end > to) to = it.end;
  }
  const maxTo = addDays(today, 3 * 365);
  if (from < CANVAS_FLOOR) from = CANVAS_FLOOR;
  if (to > maxTo) to = maxTo;
  const start = mondayOf(from);
  const weeks = Math.ceil((dayNo(to) - dayNo(start) + 1) / 7);
  return { from: start, weeks };
}

export const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
