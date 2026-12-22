// Очередь правок CRM, которые не дошли до сервера из-за обрыва связи. Раньше через 8 секунд после
// возвращения связи список с сервера затирал такую заявку, и она пропадала без следа.
import { authHeaders, getStoredCurrentUser, userKeyOf } from './platformUtils.js';
import { upsertCrmEvent } from './orderSyncService.js';

const KEY = 'qazgost_crm_outbox';
const me = () => String(userKeyOf(getStoredCurrentUser()) || '');

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => x && x.id) : []; } catch { return []; }
}
function write(list) {
  try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY); } catch { /* хранилище переполнено */ }
}
const put = (entry) => write([...read().filter((x) => !(x.id === entry.id && x.owner === entry.owner)), entry]);

export const queueDeal = (deal) => put({ id: String(deal.id), owner: me(), deal });
export const queueDelete = (id) => put({ id: String(id), owner: me(), del: true });
export const dropFromOutbox = (id) => { const list = read(); if (list.length) write(list.filter((x) => x.id !== String(id))); };

/** Список с сервера + свои неотправленные правки поверх него */
export function applyOutbox(grouped, list = read().filter((x) => x.owner === me())) {
  if (!list.length) return grouped;
  const mine = new Set(list.map((x) => x.id));
  const out = {};
  for (const d of Object.keys(grouped)) {
    const rest = (grouped[d] || []).filter((e) => !mine.has(String(e.id)));
    if (rest.length) out[d] = rest;
  }
  for (const x of list) if (!x.del && x.deal?.date) out[x.deal.date] = [...(out[x.deal.date] || []), x.deal];
  return out;
}

/** Досылает очередь. Возвращает, сколько ушло; при новом обрыве остальное остаётся в очереди. */
let running = false;
export async function flushOutbox() {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    for (const x of read().filter((e) => e.owner === me())) {
      let ok = true;
      if (x.del) {
        const res = await fetch(`/api/v1/crm/events?id=${encodeURIComponent(x.id)}`, { method: 'DELETE', headers: authHeaders() });
        if (res.status >= 500 || res.status === 401) break;
      } else {
        const r = await upsertCrmEvent(x.deal);
        if (r.retry) break;
        ok = r.ok; // отказ по правам или из-за ошибки в данных повторять бессмысленно
      }
      // пока отправляли, заявку могли поправить ещё раз — новую версию из очереди не выбрасываем
      write(read().filter((e) => JSON.stringify(e) !== JSON.stringify(x)));
      if (ok) sent += 1;
    }
  } catch { /* связи всё ещё нет */ } finally { running = false; }
  return sent;
}
