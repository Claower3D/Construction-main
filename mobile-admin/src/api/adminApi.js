// Связь приложения «QazGost Админ» с сервером.
// Вход — только существующим аккаунтом с ролью «администратор». Никакой автоматической
// регистрации (в отличие от старых приложений) и никаких вписанных паролей.

export const DEFAULT_SERVER = 'https://construction-main-production.up.railway.app';
const K_SERVER = 'qga_server';
const K_TOKEN = 'qga_token';
const K_USER = 'qga_user';

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* память недоступна */ } };

export function getServer() { return (read(K_SERVER) || DEFAULT_SERVER).replace(/\/+$/, ''); }
export function setServer(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  write(K_SERVER, clean && clean !== DEFAULT_SERVER ? clean : null);
}

export function getSession() {
  const token = read(K_TOKEN);
  if (!token) return null;
  try {
    const user = JSON.parse(read(K_USER) || 'null');
    // срок жизни токена — в нём самом (exp, секунды)
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp && payload.exp * 1000 < Date.now()) { clearSession(); return null; }
    return { token, user };
  } catch { clearSession(); return null; }
}
function saveSession(token, user) {
  write(K_TOKEN, token); write(K_USER, JSON.stringify(user));
  // очередь неотправленных изменений отправит только тот, кто их сделал
  const me = String(user?.email || '');
  if (loadOutbox().length && read(K_OUTBOX_OWNER) && read(K_OUTBOX_OWNER) !== me) clearOutbox();
  write(K_OUTBOX_OWNER, me);
}
/** Выход. Неотправленные изменения остаются на телефоне и уйдут после входа того же администратора. */
export function clearSession() { write(K_TOKEN, null); write(K_USER, null); clearCache(); }

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

// ── Состояние связи, кэш ответов и очередь отложенных изменений ──
// Каждый удачный GET сохраняется на телефоне. Изменения без сети складываются в очередь
// и автоматически отправляются при возврате подключения.
const CACHE_PREFIX = 'qga_cache:';
const K_OUTBOX = 'qga_outbox';
const K_OUTBOX_OWNER = 'qga_outbox_owner';
const netListeners = new Set();

function loadOutbox() {
  try { const a = JSON.parse(read(K_OUTBOX) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function saveOutbox(arr) {
  try { localStorage.setItem(K_OUTBOX, JSON.stringify(arr)); } catch { /* память недоступна */ }
  setNet({ pending: arr.length });
}
export function clearOutbox() {
  try { localStorage.removeItem(K_OUTBOX); } catch { /* */ }
  setNet({ pending: 0 });
}
export function pendingCount() { return loadOutbox().length; }

let netState = { online: true, lastOk: null, staleSince: null, pending: loadOutbox().length };
export function onNetState(fn) { netListeners.add(fn); fn(netState); return () => netListeners.delete(fn); }
function setNet(patch) { netState = { ...netState, ...patch }; netListeners.forEach((fn) => fn(netState)); }
function cacheGet(path) {
  try { const v = JSON.parse(read(CACHE_PREFIX + path) || 'null'); return v && v.t ? v : null; } catch { return null; }
}
function cachePut(path, data) {
  try {
    const raw = JSON.stringify({ t: Date.now(), data });
    if (raw.length < 1_500_000) localStorage.setItem(CACHE_PREFIX + path, raw);
  } catch { /* память телефона заполнена — просто не кэшируем */ }
}
function patchCachedPrefix(prefix, updater) {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX + prefix))
      .forEach((k) => {
        const entry = JSON.parse(localStorage.getItem(k) || 'null');
        if (!entry || entry.data == null) return;
        const nextData = updater(entry.data);
        if (nextData !== undefined) localStorage.setItem(k, JSON.stringify({ ...entry, data: nextData }));
      });
  } catch { /* */ }
}
function patchListField(data, targetId, patch) {
  const apply = (arr) => arr.map((x) => (String(x.id) === String(targetId) ? { ...x, ...patch, _dirty: true } : x));
  if (Array.isArray(data)) return apply(data);
  if (data && Array.isArray(data.items)) return { ...data, items: apply(data.items) };
  if (data && Array.isArray(data.users)) return { ...data, users: apply(data.users) };
  if (data && Array.isArray(data.orders)) return { ...data, orders: apply(data.orders) };
  if (data && Array.isArray(data.bookings)) return { ...data, bookings: apply(data.bookings) };
  return undefined;
}
export function clearCache() {
  try { Object.keys(localStorage).filter((k) => k.startsWith(CACHE_PREFIX)).forEach((k) => localStorage.removeItem(k)); } catch { /* */ }
}

async function request(path, { method = 'GET', body, auth = true, timeout = 20000 } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const s = getSession();
    if (!s) { onUnauthorized(); throw new ApiError('Сессия закончилась — войдите снова', 401); }
    headers.Authorization = `Bearer ${s.token}`;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(getServer() + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal });
  } catch (e) {
    const cached = method === 'GET' ? cacheGet(path) : null;
    setNet({ online: false, staleSince: cached ? cached.t : netState.staleSince });
    if (cached) return cached.data;
    throw new ApiError(e.name === 'AbortError' ? 'Сервер не ответил вовремя. Проверьте интернет.' : 'Нет связи с сервером. Проверьте интернет.', 0);
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const msg = (data && data.error) || `Сервер ответил ошибкой ${res.status}`;
    if (res.status === 401 && auth) { clearSession(); onUnauthorized(); }
    throw new ApiError(msg, res.status);
  }
  if (method === 'GET') cachePut(path, data);
  setNet({ online: true, lastOk: Date.now(), staleSince: null });
  return data;
}

export async function login(email, password) {
  const body = { email: email.trim().toLowerCase(), password };
  let data;
  try {
    data = await request('/api/v1/auth/login', { method: 'POST', body, auth: false });
  } catch (e) {
    // клавиатура телефона часто добавляет пробел после слова: пробуем ещё раз без пробелов по краям
    if (e.status !== 401 || password.trim() === password || !password.trim()) throw e;
    data = await request('/api/v1/auth/login', { method: 'POST', body: { ...body, password: password.trim() }, auth: false });
  }
  if (!data || !data.token || !data.user) throw new ApiError('Сервер вернул неполный ответ', 500);
  if (data.user.role !== 'admin') {
    throw new ApiError('Это приложение только для администраторов. У этого аккаунта роль «' + roleLabel(data.user.role) + '».', 403);
  }
  saveSession(data.token, data.user);
  return data.user;
}

async function mutateWithQueue(path, method, body, onOfflinePatch) {
  try {
    return await request(path, { method, body });
  } catch (e) {
    if (e && e.status === 0) {
      const box = loadOutbox();
      box.push({ id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, path, method, body, at: Date.now() });
      saveOutbox(box);
      if (onOfflinePatch) onOfflinePatch();
      return { _queued: true, ...(body || {}) };
    }
    throw e;
  }
}

let outboxFlushPromise = null;
export async function flushOutbox() {
  if (outboxFlushPromise) return outboxFlushPromise;
  outboxFlushPromise = (async () => {
    const box = loadOutbox();
    if (!box.length || !getSession()) return { sent: 0, left: box.length, dropped: [] };
    const done = new Set();
    const dropped = [];
    let sent = 0;
    for (let i = 0; i < box.length; i += 1) {
      const item = box[i];
      try {
        await request(item.path, { method: item.method, body: item.body });
        sent += 1;
      } catch (e) {
        const st = (e && e.status) || 0;
        // нет связи, сервер перезапускается, перегружен или закончилась сессия — попробуем позже
        if (!(st >= 400 && st < 500) || st === 401 || st === 408 || st === 429) break;
        dropped.push(e.message); // сервер отказал по существу: повторять бесполезно, но сказать нужно
      }
      done.add(item.id);
    }
    // пока отправляли, в очередь могли добавить новое — убираем только обработанное
    const rest = loadOutbox().filter((x) => !done.has(x.id));
    saveOutbox(rest);
    return { sent, left: rest.length, dropped };
  })().finally(() => { outboxFlushPromise = null; });
  return outboxFlushPromise;
}

export const api = {
  overview: (days) => request(`/api/v1/admin/overview?days=${days}`),
  users: ({ q = '', role = '', unverified = false, limit = 50, offset = 0 } = {}) => {
    const p = new URLSearchParams({ limit, offset });
    if (q) p.set('q', q);
    if (role) p.set('role', role);
    if (unverified) p.set('unverified', '1');
    return request(`/api/v1/admin/users?${p}`);
  },
  updateUser: (id, patch) => mutateWithQueue(`/api/v1/admin/users/${encodeURIComponent(id)}`, 'PATCH', patch, () => patchCachedPrefix('/api/v1/admin/users', (d) => patchListField(d, id, patch))),
  audit: () => request('/api/v1/admin/audit?limit=200'),
  orders: () => request('/api/v1/orders'),
  updateOrder: (id, patch) => mutateWithQueue(`/api/v1/orders/${id}`, 'PATCH', patch, () => patchCachedPrefix('/api/v1/orders', (d) => patchListField(d, id, patch))),
  disputes: () => request('/api/v1/disputes'),
  priceStats: () => request('/api/v1/prices/stats', { auth: false }),
  regions: () => request('/api/v1/prices/regions', { auth: false }),
  prices: ({ q = '', type = '', limit = 40 } = {}) => {
    const p = new URLSearchParams({ limit });
    if (q) p.set('q', q);
    if (type) p.set('type', type);
    return request(`/api/v1/prices?${p}`, { auth: false });
  },
  equipment: () => request('/api/v1/equipment', { auth: false }),
  materials: () => request('/api/v1/materials', { auth: false }),
  health: () => request('/health', { auth: false }),
  // CRM: сделки, клиенты, компании, бригады
  crmEvents: () => request('/api/v1/crm/events'),
  saveCrmEvent: (ev) => mutateWithQueue('/api/v1/crm/events', 'POST', ev, () => patchCachedPrefix('/api/v1/crm/events', (d) => patchListField(d, ev?.id, ev))),
  crmClients: () => request('/api/v1/crm/clients'),
  crmCompanies: () => request('/api/v1/crm/companies'),
  crmBrigades: () => request('/api/v1/crm/brigades'),
  // Брони техники всех пользователей (менеджер и администратор видят все)
  bookings: () => request('/api/v1/equipment-bookings?role=all'),
  updateBooking: (id, status) => mutateWithQueue(`/api/v1/equipment-bookings/${encodeURIComponent(id)}`, 'PATCH', { status }, () => patchCachedPrefix('/api/v1/equipment-bookings', (d) => patchListField(d, id, { status }))),
  // Переписка по заказам
  chat: (orderId) => request(`/api/v1/chat${orderId ? `?orderId=${encodeURIComponent(orderId)}` : ''}`),
  sendChat: (orderId, text, me) => mutateWithQueue('/api/v1/chat', 'POST', { orderId: String(orderId), text, senderName: me?.name || 'Администратор', senderRole: 'admin' }, () => {
    patchCachedPrefix('/api/v1/chat', (d) => {
      const msg = { id: `local_${Date.now()}`, orderId: String(orderId), text, senderName: me?.name || 'Администратор', senderRole: 'admin', createdAt: new Date().toISOString(), _dirty: true };
      if (Array.isArray(d)) return [...d, msg];
      if (d && Array.isArray(d.items)) return { ...d, items: [...d.items, msg] };
      return undefined;
    });
  }),
  changePassword: (currentPassword, newPassword) => request('/api/v1/auth/password', { method: 'POST', body: { currentPassword, newPassword } }),
};

export function updateStoredToken(token) {
  const s = getSession();
  if (s && token) saveSession(token, s.user);
}

// ── Подписи ──────────────────────────────────────────────
export const ROLES = [
  { id: 'customer', label: 'Заказчик', plural: 'Заказчики' },
  { id: 'executor', label: 'Исполнитель', plural: 'Исполнители' },
  { id: 'engineer', label: 'Инженер', plural: 'Инженеры' },
  { id: 'company', label: 'Компания', plural: 'Компании' },
  { id: 'manager', label: 'Менеджер', plural: 'Менеджеры' },
  { id: 'admin', label: 'Администратор', plural: 'Администраторы' },
];
const EXTRA_ROLES = { analyst: 'Аналитик', tester: 'Тестировщик' };
export function roleLabel(id) { return (ROLES.find((r) => r.id === id) || {}).label || EXTRA_ROLES[id] || id || 'без роли'; }

export const ORDER_STATUSES = ['Новые', 'Запланировано', 'В работе', 'Завершено', 'Отменено'];

export function formatMoney(v) { return `${Math.round(Number(v) || 0).toLocaleString('ru-RU')} ₸`; }
export function formatInt(v) { return Math.round(Number(v) || 0).toLocaleString('ru-RU'); }
export function formatDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', withTime
    ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100; const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
