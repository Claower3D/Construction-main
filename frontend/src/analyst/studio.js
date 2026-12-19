// Кабинет аналитика «Студия»: раскладка данных для обзора, доски заявок, объектов и отчётов.
// Чистые функции без React и браузера — проверяются node --test.
// Устройство экранов (плитки, неделя полосами, доска, карточки объектов со стадиями, отчёты с графиком)
// сделано по мотивам демо планировщика студии; код и оформление здесь свои.

export const STAGES = [
  { id: 'new', label: 'Заявка', who: 'менеджер' },
  { id: 'engineer_assigned', label: 'Инженер', who: 'менеджер' },
  { id: 'engineer_visit', label: 'Выезд', who: 'инженер' },
  { id: 'estimate_ready', label: 'Смета', who: 'инженер' },
  { id: 'pending_executor', label: 'Подрядчик', who: 'менеджер' },
  { id: 'in_progress', label: 'В работе', who: 'исполнитель' },
  { id: 'report', label: 'Учёт', who: 'менеджер и инженер' },
  { id: 'analyst_review', label: 'Аналитик', who: 'аналитик' },
  { id: 'closed', label: 'Закрыта', who: '' },
];

/** Статус заявки → стадия. Та же раскладка, что в карточке заявки (DealCardModal.normalizeStatus). */
export function stageId(status) {
  if (!status) return 'new';
  const s = String(status).toLowerCase();
  if (s.includes('нов') || s === 'new') return 'new';
  if (s.includes('закрыт') || s === 'closed') return 'closed';
  if (s.includes('аналитик') || s === 'analyst_review') return 'analyst_review';
  if (s.includes('отчёт') || s.includes('отчет') || s === 'report') return 'report';
  if (s.includes('инженер назначен') || s === 'engineer_assigned') return 'engineer_assigned';
  if (s.includes('выезд') || s.includes('проверке') || s === 'engineer_visit') return 'engineer_visit';
  if (s.includes('смет') || s === 'estimate_ready') return 'estimate_ready';
  if (s.includes('дожим') || s.includes('ждёт') || s.includes('поиск') || s === 'pending_executor') return 'pending_executor';
  if (s.includes('работ') || s.includes('процесс') || s === 'in_progress') return 'in_progress';
  if (s.includes('успеш') || s.includes('заверш') || s.includes('сдан') || s === 'completed') return 'closed';
  if (s.includes('отказ')) return 'new';
  return 'in_progress';
}
export const stageIndex = (status) => STAGES.findIndex((s) => s.id === stageId(status));
export const isLost = (e) => /отказ|rejected/i.test(String((e && e.status) || ''));
/** Работа из графика завода (попадает в CRM как событие, но заявкой не является). */
export const isScheduleWork = (e) => !!(e && e.vipWorkId);

export const COLUMNS = [
  { id: 'work', title: 'В работе', hint: 'до сдачи работ' },
  { id: 'report', title: 'Заполняют учёт', hint: 'менеджер и инженер' },
  { id: 'analyst', title: 'Ждут аналитика', hint: 'проверить и закрыть' },
  { id: 'closed', title: 'Закрыты', hint: 'документы готовы' },
];
export function columnOf(e) {
  const s = stageId(e && e.status);
  return s === 'closed' ? 'closed' : s === 'analyst_review' ? 'analyst' : s === 'report' ? 'report' : 'work';
}

export const moneyOf = (e) => {
  const raw = e && (e.totalSum ?? e.budget ?? e.amount);
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  const m = String(raw ?? '').replace(/\s/g, '').replace(',', '.').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
};

const ISO = /^\d{4}-\d{2}-\d{2}/;
export const isoOf = (v) => (ISO.test(String(v || '')) ? String(v).slice(0, 10) : '');
const dayNum = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const isoFromNum = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
export const addDays = (iso, n) => isoFromNum(dayNum(iso) + n);
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);

/** Семь дней недели (с понедельника), в которую попадает дата. */
export function weekDays(today) {
  const n = dayNum(today);
  const dow = (new Date(n * 86400000).getUTCDay() + 6) % 7; // 0 — понедельник
  return Array.from({ length: 7 }, (_, i) => isoFromNum(n - dow + i));
}

const dueOf = (e) => isoOf(e.dateEnd) || isoOf(e.date);

/**
 * Неделя полосами: строки — объекты (заказчик или завод), полосы — заявки и работы, попавшие в неделю.
 * from/to — номера дней 0…6; before/after — полоса начинается раньше или кончается позже недели.
 */
export function weekRows(events, days, today, limit = 8) {
  const first = days[0];
  const last = days[6];
  const rows = new Map();
  (events || []).forEach((e) => {
    if (isLost(e)) return;
    const start = isoOf(e.date);
    if (!start) return;
    const end = isoOf(e.dateEnd) && isoOf(e.dateEnd) >= start ? isoOf(e.dateEnd) : start;
    if (end < first || start > last) return;
    const name = String(e.contractor || e.clientName || e.company || 'Без заказчика').trim();
    if (!rows.has(name)) rows.set(name, { name, items: [] });
    const closed = stageId(e.status) === 'closed';
    rows.get(name).items.push({
      id: e.id, title: e.title || 'Без названия', raw: e,
      from: Math.max(0, daysBetween(first, start)), to: Math.min(6, daysBetween(first, end)),
      before: start < first, after: end > last,
      state: closed ? 'done' : (start <= today && end >= today) ? 'now' : end < today ? 'late' : 'plan',
    });
  });
  const list = [...rows.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, 'ru')).slice(0, limit);
  // раскладка по дорожкам: полосы одной строки не накладываются
  list.forEach((row) => {
    const lanes = [];
    row.items.sort((a, b) => a.from - b.from || a.to - b.to).forEach((it) => {
      let lane = lanes.findIndex((end) => end < it.from);
      if (lane < 0) { lane = lanes.length; lanes.push(-1); }
      lanes[lane] = it.to;
      it.lane = lane;
    });
    row.lanes = Math.max(1, lanes.length);
  });
  return list;
}

/** Доска заявок: четыре колонки, работы из графика завода и отказы не показываются. */
export function boardCards(events, query = '', closedLimit = 12) {
  const q = String(query || '').trim().toLowerCase();
  const out = { work: [], report: [], analyst: [], closed: [] };
  (events || []).filter((e) => !isScheduleWork(e) && !isLost(e)).forEach((e) => {
    if (q && ![e.title, e.contractor, e.clientName, e.location, e.id].some((v) => String(v || '').toLowerCase().includes(q))) return;
    out[columnOf(e)].push(e);
  });
  const byDate = (a, b) => (isoOf(b.date) || '').localeCompare(isoOf(a.date) || '');
  Object.values(out).forEach((list) => list.sort(byDate));
  out.analyst.reverse(); // кто ждёт дольше — выше
  out.closedTotal = out.closed.length;
  out.closed = out.closed.slice(0, closedLimit);
  return out;
}

/** «Дальше»: первая заявка, которая ждёт аналитика; если очередь пуста — ближайшее по сроку. */
export function nextUp(events, today) {
  const deals = (events || []).filter((e) => !isScheduleWork(e) && !isLost(e));
  const waiting = deals.filter((e) => columnOf(e) === 'analyst').sort((a, b) => (isoOf(a.date) || '9').localeCompare(isoOf(b.date) || '9'));
  const report = deals.filter((e) => columnOf(e) === 'report');
  const soon = (events || []).filter((e) => !isLost(e) && stageId(e.status) !== 'closed' && dueOf(e) && dueOf(e) >= today)
    .sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
  const queue = [...waiting, ...report, ...soon.filter((e) => !waiting.includes(e) && !report.includes(e))];
  const kindOf = (e) => (waiting.includes(e) ? 'analyst' : report.includes(e) ? 'report' : 'soon');
  return { main: queue[0] ? { event: queue[0], kind: kindOf(queue[0]) } : null, rest: queue.slice(1, 4).map((e) => ({ event: e, kind: kindOf(e) })), waiting: waiting.length };
}

/** Карточки объектов: заявки (прогресс по стадии) и объекты с графиком работ (прогресс по сделанным работам). */
export function objectCards(events, vipObjects, today) {
  const cards = (events || []).filter((e) => !isScheduleWork(e) && !isLost(e)).map((e) => {
    const idx = Math.max(0, stageIndex(e.status));
    const start = isoOf(e.date);
    const due = dueOf(e);
    const closed = idx === STAGES.length - 1;
    const span = start && due && due > start ? daysBetween(start, due) : 0;
    const timeUsed = span ? Math.max(0, Math.min(100, Math.round((daysBetween(start, today) / span) * 100))) : null;
    const lateDays = !closed && due && due < today ? daysBetween(due, today) : 0;
    return {
      id: String(e.id), kind: 'deal', title: e.title || 'Без названия', client: e.contractor || e.clientName || '', location: e.location || '',
      stage: idx, stageLabel: STAGES[idx].label, steps: STAGES.length, progress: Math.round((idx / (STAGES.length - 1)) * 100),
      sum: moneyOf(e), due, timeUsed, lateDays, closed, raw: e,
    };
  });
  (vipObjects || []).forEach((o) => {
    const works = Number(o.works) || 0;
    const done = Number(o.done) || 0;
    cards.push({
      id: `vip:${o.id}`, kind: 'vip', title: o.name || 'Объект', client: 'График работ', location: o.address || '',
      stage: done, stageLabel: `${done} из ${works} работ`, steps: works, progress: works ? Math.round((done / works) * 100) : 0,
      sum: 0, due: '', timeUsed: null, lateDays: 0, overdue: Number(o.overdue) || 0, closed: works > 0 && done >= works, raw: o,
    });
  });
  return cards;
}

export function sortCards(cards, by = 'due') {
  const list = [...cards];
  if (by === 'sum') return list.sort((a, b) => b.sum - a.sum);
  if (by === 'progress') return list.sort((a, b) => b.progress - a.progress);
  // срок: сначала открытые с ближайшим сроком, без срока — в конец, закрытые — последними
  const key = (c) => `${c.closed ? 1 : 0}${c.due || '9999-99-99'}`;
  return list.sort((a, b) => key(a).localeCompare(key(b)));
}

/** Рост к прошлому периоду в процентах; null — сравнивать не с чем. */
export const growth = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** Плавная линия и заливка для графика: значения → пути SVG в поле w×h. */
export function areaPath(values, w, h, padTop = 8) {
  const v = (values || []).map((x) => Number(x) || 0);
  if (!v.length) return { line: '', area: '', pts: [], max: 0 };
  const max = Math.max(1, ...v);
  const step = v.length > 1 ? w / (v.length - 1) : 0;
  const pts = v.map((val, i) => ({ x: Math.round((v.length > 1 ? i * step : w / 2) * 10) / 10, y: Math.round((padTop + (h - padTop) * (1 - val / max)) * 10) / 10, v: val }));
  let line = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i += 1) {
    const mx = Math.round(((pts[i - 1].x + pts[i].x) / 2) * 10) / 10;
    line += ` C${mx},${pts[i - 1].y} ${mx},${pts[i].y} ${pts[i].x},${pts[i].y}`;
  }
  const area = pts.length > 1 ? `${line} L${pts[pts.length - 1].x},${h} L${pts[0].x},${h} Z` : '';
  return { line, area, pts, max };
}

/** CSV для Excel: точка с запятой, кавычки удваиваются, первая строка — заголовки. */
export function toCsv(cols, rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => cell(c.title)).join(';'), ...(rows || []).map((r) => cols.map((c) => cell(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(';'))].join('\r\n');
}
