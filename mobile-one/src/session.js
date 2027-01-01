import { getAuthToken, jwtExpiry } from '@site/services/platformUtils';
import { claimDevice } from '@site/services/deviceOwner';

// Сессия хранится под теми же именами, что на сайте: модули берут её оттуда сами.
export function readUser() {
  try {
    const u = JSON.parse(localStorage.getItem('app_currentUser') || 'null');
    const exp = jwtExpiry(getAuthToken() || '');
    if (!u || typeof u !== 'object' || !getAuthToken() || (exp && exp * 1000 <= Date.now())) return null;
    claimDevice(u);
    return u;
  } catch { return null; }
}
export function writeUser(u) {
  claimDevice(u);
  localStorage.setItem('app_currentUser', JSON.stringify(u));
}
export function clearUser(why) {
  ['auth_token', 'app_currentUser', 'app_role', 'qazgost_current_user', 'qazgost_user_openai_key', 'qazgost_user_openai_account'].forEach((k) => localStorage.removeItem(k));
  if (why) sessionStorage.setItem('qazgost_session_expired', why);
}
/** Спрашивает сервер: { ok } — сессия жива (user — свежие данные), { ok: false, why } — закрыта. Нет связи — считаем живой. */
export async function checkSession() {
  const token = getAuthToken();
  if (!token) return { ok: false, why: '1' };
  const exp = jwtExpiry(token);
  if (exp && exp * 1000 <= Date.now()) return { ok: false, why: '1' };
  try {
    const res = await fetch('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    if (getAuthToken() !== token) return { ok: true };
    if (res.status === 401) {
      const code = await res.json().then((d) => d.code, () => '');
      return { ok: false, why: code === 'session_revoked' ? 'replaced' : '1' };
    }
    return { ok: true, user: res.ok ? await res.json().then((d) => d.user, () => null) : null };
  } catch { return { ok: true }; }
}
