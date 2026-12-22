// На одном устройстве могут входить разные люди. Заявки, заказы и календарь лежат в браузере,
// и раньше следующий вошедший видел в календаре сделки предыдущего — с именами и телефонами клиентов.
import { userKeyOf } from './platformUtils.js';

const OWNER_KEY = 'qazgost_device_owner';
const PERSONAL_KEYS = [
  'qazgost_crm_calendar', 'qazgost_calendar_events', 'qazgost_calendar_events_engineer', 'qazgost_calendar_events_executor',
  'qazgost_orders_shared', 'qazgost_orders_customer', 'qazgost_orders_executor', 'qazgost_engineer_requests',
];

/** Вошёл другой человек — убираем из браузера личные данные прошлого. Возвращает true, если убрали. */
export function claimDevice(user, ls = globalThis.localStorage) {
  const me = user && typeof user === 'object' ? String(userKeyOf(user) || '') : '';
  if (!me || !ls) return false;
  try {
    const prev = ls.getItem(OWNER_KEY);
    if (prev === me) return false;
    if (prev) PERSONAL_KEYS.forEach((k) => ls.removeItem(k));
    ls.setItem(OWNER_KEY, me);
    return Boolean(prev);
  } catch { return false; }
}
