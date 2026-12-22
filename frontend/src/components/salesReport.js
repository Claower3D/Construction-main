import { crmStatusBucket, parseMoney } from '../services/platformUtils.js';

// Отчёт по продажам: считается из настоящих заявок CRM. Работы графика стройки (vip-…) — не продажи.
export const SALES_BUCKETS = ['Новые', 'В работе', 'Дожим', 'Успешно', 'Отказ'];
const TYPES = { request_engineering: 'Инженерный выезд', active_project: 'Работы на объекте', deadline: 'Срок сдачи' };

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export function flattenEvents(grouped) {
  const seen = new Set(); const out = [];
  for (const [day, list] of Object.entries(grouped || {})) {
    for (const e of Array.isArray(list) ? list : []) {
      const id = String(e?.id || '');
      if (!id || id.startsWith('vip-') || seen.has(id)) continue;
      seen.add(id); out.push({ ...e, date: String(e.date || day).slice(0, 10) });
    }
  }
  return out;
}

export function salesReport(events, { from = '', to = '' } = {}) {
  const list = events.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  const buckets = Object.fromEntries(SALES_BUCKETS.map((b) => [b, { count: 0, sum: 0 }]));
  const months = {}; const types = {};
  let noBudget = 0; let wonPriced = 0;
  for (const e of list) {
    const b = crmStatusBucket(e.status); const sum = parseMoney(e.budget);
    buckets[b].count += 1; buckets[b].sum += sum;
    if (!sum) noBudget += 1;
    if (b === 'Успешно' && sum) wonPriced += 1;
    const type = TYPES[e.type] || String(e.workType || e.category || '').trim() || 'Без типа';
    for (const [map, key] of [[months, e.date.slice(0, 7)], [types, type]]) {
      const r = map[key] || (map[key] = { key, total: 0, won: 0, sum: 0 });
      r.total += 1;
      if (b === 'Успешно') { r.won += 1; r.sum += sum; }
    }
  }
  const won = buckets['Успешно']; const lost = buckets['Отказ'];
  return {
    total: list.length, buckets, noBudget,
    conversion: pct(won.count, list.length), winRate: pct(won.count, won.count + lost.count),
    wonSum: won.sum, avg: wonPriced ? Math.round(won.sum / wonPriced) : 0,
    pipeline: ['Новые', 'В работе', 'Дожим'].reduce((s, b) => s + buckets[b].sum, 0),
    months: Object.values(months).sort((a, b) => b.key.localeCompare(a.key)),
    types: Object.values(types).sort((a, b) => b.total - a.total || b.sum - a.sum),
  };
}
